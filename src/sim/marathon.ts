// The marathon (EVENTS_DESIGN.md §2; engine's design note docs/MARATHON_DESIGN.md), on sim/bigEvents.ts. DEBUG ONLY
// until the owner approves it (BigEventDef.debugOnly): offered and biddable only with ?debug=true, and one saved in
// a debug session is dropped on a load without it.
//
//   OFFERED    At `minPopulation` the card offers three routes (sim/marathonRoutes.ts): short, medium and long.
//   PREPARING  The bid pays and stores the chosen route as its tiles. `prepDays` to add a way round (a bypass, a
//              freeway, rail). A course the player breaks is mended by the quickest way round, or found again.
//   RUNNING    Two waves with a break. During a wave the course is closed SOFTLY (TrafficData.roadClosure): its
//              tiles stay roads, and a car entering one pays `closureCost` street tiles of time, so any short detour
//              is better, but nobody is ever cut off. The course is open in the break. From the first wave to the
//              end, what the race would unfairly change is held (TrafficData.trafficHeld): growth's accessibility and
//              congestion, late students, the goods shortage and traffic requests. The course can't be bulldozed.
//
// PR 1 of 3 (route finding, the choice, the closure and the holds). Spectators, the scoring and the scoreboard come
// in PR 2: until then the waves have no crowd (`seats` 0) and the medal is the shared system's placeholder.

import { registerBigEvent, bigEventDef, bigSessionOn, sessionSeats, visitorsShown, visitorsIn, type BigEventDef, type BigEventCause, type Medal, type SessionTally } from './bigEvents';
import { DAYS_PER_YEAR } from './established';
import { ROAD_NONE, ROAD_HIGHWAY, ZONE_R } from './constants';
import { setRoadClosure, setTrafficHold, setWalkVenues, trafficVolume, travelTime, roadCapacity, type TrafficData } from './TrafficData';
import { courseIntact, courseLoad, findMarathonRoutes, marathonOffers, mendCourse, ROUTE_SIZES, MARATHON_ROUTES, type MarathonRoute, type RouteSize } from './marathonRoutes';
import { isAccessRoad } from './roadRules';
import { doorTile } from './lots';
import { BALANCE } from '../data/balance';
import type { World } from './World';

export const MARATHON = {
  minPopulation: 50_000,
  bidMoneyMin: 75_000,
  bidMoneyPerResident: 1.5,
  bidPcShare: 0.1,
  prepDays: 60,             // 4 real minutes at 1×
  repeatDays: DAYS_PER_YEAR,
  repeatPcMult: 0.5,
  /** Two waves of `waveTicks` (2 min at 1×), `breakTicks` (1 min) apart. */
  waves: 2,
  waveTicks: 240,
  ramp: 20,
  drain: 20,
  breakTicks: 120,
  /** A car entering a course tile while a wave is on pays this many street tiles of time on top of the usual (placeholder). */
  closureCost: 24,
  /** …or this many at a marshalled crossing (a tuning trial: BigEventState.marshals, set by the runner only). */
  marshalCost: 6,
  /** Spectators' doors: a side road touching the course about every this many course tiles. */
  doorEvery: 6,
  /** Spectators over all the doors: seatsScale × population^seatsPower (at least seatsMin). About 620 at 126k. */
  seatsMin: 200,
  seatsScale: 0.6,
  seatsPower: 0.59,
  boostDays: 90,
  /** The first passes of a wave are traffic settling, not the result (engine's note, §6): not judged. */
  settlePasses: 2,
  /**
   * A home is held up on a pass when its quickest trip (to shops or jobs) takes longer than before the race by more
   * than what it took then or `heldMin` street tiles, whichever is more (now > before + max(before, heldMin)), or now
   * reaches the longest commute (transit.commuteMax) when it didn't before.
   */
  heldMin: 12,
  /**
   * A wave's medal: gold and silver need at least `fill` of the seatable spectators in, at most `held` of the residents
   * held up, and at most `cross` of the traffic the course carried before the race still crossing it (both means over
   * the judged passes). Bronze is anything else. Placeholders for part 3's tuning.
   */
  medals: {
    gold: { fill: 0.75, held: 0.005, cross: 0.15, jam: 0.2 },
    silver: { fill: 0.5, held: 0.02, cross: 0.35, jam: 0.4 },
  },
  /**
   * The finish-line crowd (a trial, off as shipped: `finishShare` 0). That share of the places goes to the
   * `finishDoors` doors nearest the finish (the start/finish tile); the rest stay spread along the course. With
   * `scoreBy` 'crowd' the medal is the fair's: the crowd's own jam within `finishRing` tiles of the finish (gold at most
   * `medals.*.jam`) and residents held up; spectators in a minimum, crossing only information.
   */
  finishShare: 0,
  finishDoors: 4,
  finishRing: 8,
  scoreBy: 'cross' as 'cross' | 'crowd',
  /** The PC reward × the course's share of the city's road travel at the bid ÷ `loadPar`, kept within [loadMin, loadMax]. */
  loadPar: 0.015,
  loadMin: 0.75,
  loadMax: 1.5,
};

const M = MARATHON;

export const MARATHON_DEF: BigEventDef = {
  kind: 'marathon',
  minPopulation: M.minPopulation,
  bidMoney: (world) => Math.round(Math.max(M.bidMoneyMin, M.bidMoneyPerResident * world.stats.population)),
  bidPcShare: M.bidPcShare,
  prepDays: M.prepDays,
  repeatDays: M.repeatDays,
  repeatPcMult: M.repeatPcMult,
  sessions: Array.from({ length: M.waves }, () => ({ ticks: M.waveTicks, ramp: M.ramp, drain: M.drain })),
  breakTicks: M.breakTicks,
  venueKinds: [],
  seats: (world) => Math.max(M.seatsMin, Math.round(M.seatsScale * Math.pow(Math.max(0, world.stats.population), M.seatsPower))),
  wantShare: 1.1,
  fanScale: 3,
  touristFans: 0,
  targets: (world) => [{ key: 'course', done: courseOf(world) !== null && courseIntact(world, courseOf(world)!) }],
  medals: { gold: { fill: M.medals.gold.fill, stuck: 1, jam: 1 }, silver: { fill: M.medals.silver.fill, stuck: 1, jam: 1 } },   // unused: medalOf decides
  jamRing: 0,
  rewards: {
    gold: { pcShare: 0.3, spending: 1.5, lift: 0 },
    silver: { pcShare: 0.2, spending: 1.25, lift: 0 },
    bronze: { pcShare: 0.1, spending: 1.1, lift: 0 },
  },
  boostDays: M.boostDays,
  liftRadius: 0,
  debugOnly: true,
  doors: (world) => courseDoors(world),
  doorShares: (world, doors) => doorShares(world, doors),
  held: (world, i) => world.bigEvent?.phase === 'running' && courseSet(world).has(i),
  preparing: (world) => keepCourse(world),
  onBid: (world, state, choice) => {
    const size = typeof choice === 'string' && (ROUTE_SIZES as readonly string[]).includes(choice) ? choice as RouteSize : null;
    const route = marathonOffers(world).find((r) => r.size === size) ?? null;
    if (!route) return false;
    state.course = { size: route.size, tiles: [...route.tiles], load: courseLoad(world, route.tiles) };
    return true;
  },
  onSessionStart: (world, k) => { if (k === 0) keepBefore(world); },
  judge: (world, tally) => judgeWave(world, tally),
  medalOf: (tally) => waveMedal(tally),
  causeOf: (tallies) => raceCause(tallies),
  pcMult: (_world, state) => loadMult(state.course?.load ?? 0),
};

/** The PC reward's multiplier for a course that carried `load` of the city's road travel at the bid. */
export function loadMult(load: number): number {
  return Math.max(M.loadMin, Math.min(M.loadMax, load / M.loadPar));
}

registerBigEvent(MARATHON_DEF);

/** The chosen course while a marathon is bid for or running, or null. */
export function courseOf(world: World): readonly number[] | null {
  const e = world.bigEvent;
  return e && e.kind === 'marathon' && e.phase !== 'done' && e.course ? e.course.tiles : null;
}

const setCache = new WeakMap<World, { tiles: readonly number[]; set: Set<number> }>();
function courseSet(world: World): Set<number> {
  const tiles = courseOf(world) ?? [];
  let c = setCache.get(world);
  if (!c || c.tiles !== tiles) { c = { tiles, set: new Set(tiles) }; setCache.set(world, c); }
  return c.set;
}

const doorCache = new WeakMap<World, { tiles: readonly number[]; edits: number; doors: number[] }>();

/**
 * The spectators' doors: the streets and avenues off the course that touch it, at a corner about every `doorEvery`
 * course tiles, on both sides (spectators stand at the corners and never drive onto the course or across it).
 */
export function courseDoors(world: World): number[] {
  const tiles = courseOf(world);
  if (!tiles) return [];
  let c = doorCache.get(world);
  if (c && c.tiles === tiles && c.edits === world.grid.edits) return c.doors;
  const on = courseSet(world), rc = world.layers.roadClass, W = world.grid.width, H = world.grid.height;
  const doors: number[] = [];
  const taken = new Set<number>();
  let since = M.doorEvery;
  for (const t of tiles) {
    since++;
    if (since < M.doorEvery) continue;
    const x = t % W;
    // Every side road meeting the course here, on either side: spectators never have to cross the course to their corner.
    for (const n of [x > 0 ? t - 1 : -1, x < W - 1 ? t + 1 : -1, t >= W ? t - W : -1, t < W * (H - 1) ? t + W : -1]) {
      if (n < 0 || on.has(n) || taken.has(n) || rc[n] === ROAD_NONE || rc[n] === ROAD_HIGHWAY) continue;
      doors.push(n); taken.add(n); since = 0;
    }
  }
  c = { tiles, edits: world.grid.edits, doors };
  doorCache.set(world, c);
  return doors;
}

/** The doors nearest the finish (the course's first tile), up to finishDoors. */
export function finishDoors(world: World): number[] {
  const tiles = courseOf(world), doors = courseDoors(world);
  if (!tiles || doors.length === 0 || !(M.finishShare > 0)) return [];
  const at = world.bigEvent?.finishAt ?? 0, W = world.grid.width, f = tiles[Math.max(0, Math.min(tiles.length - 1, at))], fx = f % W, fy = Math.floor(f / W);
  const away = (i: number) => Math.abs(i % W - fx) + Math.abs(Math.floor(i / W) - fy);
  return [...doors].sort((a, b) => away(a) - away(b) || a - b).slice(0, M.finishDoors);
}

/** Each door's share of the places: finishShare over the finish doors, the rest over the others (equal with no finish crowd). */
function doorShares(world: World, doors: readonly number[]): number[] {
  const finish = new Set(finishDoors(world));
  if (finish.size === 0 || finish.size === doors.length) return doors.map(() => 1 / doors.length);
  const rest = doors.length - finish.size;
  return doors.map((d) => (finish.has(d) ? M.finishShare / finish.size : (1 - M.finishShare) / rest));
}

/** Whether a wave is on: the course is closed. */
export function waveOn(world: World): boolean {
  return world.bigEvent?.kind === 'marathon' && bigSessionOn(world);
}

/** Whether results are held: from the first wave to the race's end (the break too: its traffic is still settling). */
export function marathonHolds(world: World): boolean {
  const e = world.bigEvent;
  return !!e && e.kind === 'marathon' && e.phase === 'running' && (e.tallies[0]?.start ?? -1) >= 0;
}

setRoadClosure((world) => {
  if (!waveOn(world)) return null;
  const tiles = courseOf(world);
  const marshals = world.bigEvent?.marshals;
  return tiles ? { tiles, cost: M.closureCost, ...(marshals && marshals.length ? { cheap: marshals, cheapCost: M.marshalCost } : {}) } : null;
});
setTrafficHold(marathonHolds);
// The finish-line crowd (a trial): stations within walking distance of the finish let spectators walk in, as at the fair.
setWalkVenues((world) => {
  const tiles = courseOf(world), doors = finishDoors(world);
  if (!tiles || doors.length === 0 || world.bigEvent?.phase !== 'running') return [];
  const at = world.bigEvent?.finishAt ?? 0;
  return [{ tiles: [tiles[Math.max(0, Math.min(tiles.length - 1, at))]], gates: doors }];
});

const keptAt = new WeakMap<World, number>();

/** While preparing: a course the player broke is mended by the quickest way round, or the route of its size found again. */
function keepCourse(world: World): void {
  const e = world.bigEvent;
  if (!e?.course || keptAt.get(world) === world.grid.edits) return;
  keptAt.set(world, world.grid.edits);
  if (courseIntact(world, e.course.tiles)) return;
  const mended = mendCourse(world, e.course.tiles);
  if (mended && mended.length >= MARATHON_ROUTES.lengths[e.course.size] * MARATHON_ROUTES.minLen) { e.course = { size: e.course.size, tiles: mended, load: e.course.load }; return; }
  const again = findMarathonRoutes(world);
  const same = again.find((r) => r.size === e.course!.size) ?? nearestLength(again, e.course.tiles.length);
  if (same) e.course = { size: same.size, tiles: [...same.tiles], load: e.course.load };
  // No route at all: the course stays as it is and the target shows it isn't ready; the deadline starts it anyway.
}

function nearestLength(routes: MarathonRoute[], len: number): MarathonRoute | undefined {
  return [...routes].sort((a, b) => Math.abs(a.tiles.length - len) - Math.abs(b.tiles.length - len))[0];
}

// ── Judging the waves ────────────────────────────────────────────────────────

const NONE = 255;

/** A home's quickest trip (to shops or jobs) in street tiles on a traffic pass; Infinity with none. */
function homeTime(world: World, data: TrafficData, i: number): number {
  const W = world.grid.width, H = world.grid.height, rc = world.layers.roadClass;
  const door = world.layers.lot[i] !== 0 ? doorTile(world, i) : i, x = door % W;
  let best = Infinity;
  for (const n of [x > 0 ? door - 1 : -1, x < W - 1 ? door + 1 : -1, door >= W ? door - W : -1, door < W * (H - 1) ? door + W : -1]) {
    if (n < 0 || !isAccessRoad(rc[n])) continue;
    best = Math.min(best, travelTime(data.toShops, n), travelTime(data.toJobs, n));
  }
  return best;
}

/** Whether every road a home is entered from is on the course: it pays the crossing just to leave, whatever the player builds. */
function onlyByCourse(world: World, i: number, on: Set<number>): boolean {
  const W = world.grid.width, H = world.grid.height, rc = world.layers.roadClass;
  const door = world.layers.lot[i] !== 0 ? doorTile(world, i) : i, x = door % W;
  let any = false;
  for (const n of [x > 0 ? door - 1 : -1, x < W - 1 ? door + 1 : -1, door >= W ? door - W : -1, door < W * (H - 1) ? door + W : -1]) {
    if (n < 0 || !isAccessRoad(rc[n])) continue;
    if (!on.has(n)) return false;
    any = true;
  }
  return any;
}

/** A time in quarter street tiles in a byte (up to 63.5); 255 = none. */
const toByte = (t: number) => (t < Infinity ? Math.min(254, Math.round(t * 4)) : NONE);
const fromByte = (b: number) => (b === NONE ? Infinity : b / 4);

/** Bytes to a short string for the save: runs of 255 (most of the map) as [255, run − 1], then base64. */
export function packTimes(bytes: Uint8Array): string {
  const out: number[] = [];
  for (let i = 0; i < bytes.length;) {
    if (bytes[i] !== NONE) { out.push(bytes[i++]); continue; }
    let run = 0;
    while (i < bytes.length && bytes[i] === NONE && run < 256) { run++; i++; }
    out.push(NONE, run - 1);
  }
  let bin = '';
  for (let k = 0; k < out.length; k += 4096) bin += String.fromCharCode(...out.slice(k, k + 4096));
  return btoa(bin);
}

/** packTimes undone, for a map of `n` tiles. */
export function unpackTimes(text: string, n: number): Uint8Array {
  const bin = atob(text), out = new Uint8Array(n).fill(NONE);
  let at = 0;
  for (let k = 0; k < bin.length && at < n; k++) {
    const b = bin.charCodeAt(k);
    if (b !== NONE) out[at++] = b;
    else at += bin.charCodeAt(++k) + 1;
  }
  return out;
}

const beforeCache = new WeakMap<World, { text: string; bytes: Uint8Array }>();
function beforeTimes(world: World): Uint8Array | null {
  const e = world.bigEvent;
  if (!e?.before) return null;
  let c = beforeCache.get(world);
  if (!c || c.text !== e.before) { c = { text: e.before, bytes: unpackTimes(e.before, world.grid.width * world.grid.height) }; beforeCache.set(world, c); }
  return c.bytes;
}

/** At the first wave's gun (the last pass is still the open city's): each home's quickest trip, and the course's traffic. */
function keepBefore(world: World): void {
  const e = world.bigEvent, data = world.traffic, tiles = courseOf(world);
  if (!e || !data || !tiles) return;
  const L = world.layers, bytes = new Uint8Array(world.grid.width * world.grid.height).fill(NONE), on = courseSet(world);
  const { zoned, zonedCount } = world.index;
  for (let q = 0; q < zonedCount; q++) {
    const i = zoned[q];
    // A home whose only road is the course gets no time: it is never counted held up (nothing the player builds helps it).
    if (L.zone[i] === ZONE_R && L.devLevel[i] > 0 && L.abandoned[i] === 0 && !onlyByCourse(world, i, on)) bytes[i] = toByte(homeTime(world, data, i));
  }
  e.before = packTimes(bytes);
  e.courseBefore = tiles.reduce((sum, i) => sum + trafficVolume(data, i), 0);
}

/** What holds the race back, for the card's Show on map: the busiest crossing, and the middle of the held-up homes. */
export interface RaceSpots { crossing: number; crossingCars: number; held: { x: number; y: number } | null }
const spots = new WeakMap<World, RaceSpots>();
/** The last judged pass's spots (kept through the break, so the player can fix them), or null. */
export function raceSpots(world: World): RaceSpots | null { return world.bigEvent?.kind === 'marathon' ? spots.get(world) ?? null : null; }

function judgeWave(world: World, tally: SessionTally): void {
  const data = world.traffic, tiles = courseOf(world), before = beforeTimes(world), e = world.bigEvent;
  if (!data || !tiles || !before || !e) return;
  tally.seen = (tally.seen ?? 0) + 1;
  // Settling: the first passes of each wave, and on the first wave the passes before the crowd is sized (its first
  // pass sets fanK; until then the full fanScale sets out and fills the corners).
  if (e.fanK !== undefined && tally.sizedAt === undefined) tally.sizedAt = tally.seen;
  const from = tally.sizedAt !== undefined ? Math.max(M.settlePasses, tally.sizedAt - 1 + M.settlePasses) : M.settlePasses;
  if (tally.seen <= from) { tally.skipped = tally.seen; return; }
  const L = world.layers, pp = BALANCE.growth.popPerLevel, max = BALANCE.transit.commuteMax, W = world.grid.width;
  let held = 0, hx = 0, hy = 0;
  const { zoned, zonedCount } = world.index;
  for (let q = 0; q < zonedCount; q++) {
    const i = zoned[q];
    if (L.zone[i] !== ZONE_R || L.devLevel[i] === 0 || L.abandoned[i] !== 0) continue;
    const was = fromByte(before[i]);
    if (!(was < max)) continue;   // out of reach before the race: the race changes nothing for it
    const now = homeTime(world, data, i);
    if (now > was + Math.max(was, M.heldMin) || now >= max) {
      const p = pp[L.devLevel[i]] ?? 0;
      held += p; hx += (i % W) * p; hy += Math.floor(i / W) * p;
    }
  }
  // The city's own traffic on the course: the spectators' cars (the event market) going to their corners don't count.
  let on = 0, crossing = -1, most = 0;
  const crowd = data.event.volume;
  for (const i of tiles) { const v = Math.max(0, trafficVolume(data, i) - crowd[i]); on += v; if (v > most) { most = v; crossing = i; } }
  const cross = (e.courseBefore ?? 0) > 0 ? Math.min(1, on / e.courseBefore!) : 0;
  // The streets round the course (within STREET_RING tiles, off it): their traffic over capacity, as a share of their
  // traffic. Measured for tuning (not in the medal yet).
  let near = 0, over = 0;
  const rc = L.roadClass;
  for (const i of streetsNear(world)) { const v = trafficVolume(data, i), cap = roadCapacity(rc[i]); if (!(v > 0) || !(cap > 0)) continue; near += v; over += Math.max(0, v - cap); }
  tally.streetJamSum = (tally.streetJamSum ?? 0) + (near > 0 ? over / near : 0);
  // The finish crowd's own jam (as the fair's tallyJam): its cars over the road's capacity, as a share of its travel,
  // on roads within finishRing tiles of the finish; the finish doors may take twice their capacity and weigh as one
  // tile; scaled by the share who drove (walkers load no road).
  const fin = finishDoors(world);
  if (fin.length > 0) {
    const ev = data.event.volume, gates = new Set(fin), ringTiles = finishRingTiles(world);
    let crowd = 0, jammed = 0, gateCrowd = 0, gateOver = 0;
    for (const i of ringTiles) {
      const v = ev[i]; if (!(v > 0)) continue;
      const cap = roadCapacity(rc[i]); if (!(cap > 0)) continue;
      const g = gates.has(i), o = Math.min(v, Math.max(0, trafficVolume(data, i) - cap * (g ? 2 : 1)));
      if (g) { gateCrowd += v; gateOver += o; } else { crowd += v; jammed += o; }
    }
    crowd += gateCrowd / gates.size; jammed += gateOver / gates.size;
    const walked = Math.max(0, data.rail.eventWalkIn ?? 0), setOut = Math.max(walked, data.event.field.demand);
    const walkShare = setOut > 0 ? walked / setOut : 0;
    tally.crowdJamSum = (tally.crowdJamSum ?? 0) + (crowd > 0 ? (jammed / crowd) * (1 - walkShare) : 0);
  }
  // Spectators in on this pass, against those who set out or were turned back, up to the places.
  const field = data.event.field, seatable = Math.min(field.demand + field.stranded, sessionSeats(world, MARATHON_DEF));
  tally.fillSum = (tally.fillSum ?? 0) + (seatable > 0 ? Math.min(1, visitorsIn(world) / seatable) : 1);
  tally.heldNow = held;
  tally.heldSum = (tally.heldSum ?? 0) + held;
  tally.crossNow = cross;
  tally.crossSum = (tally.crossSum ?? 0) + cross;
  spots.set(world, { crossing, crossingCars: most, held: held > 0 ? { x: hx / held, y: hy / held } : null });
}

const finishCache = new WeakMap<World, { key: string; tiles: number[] }>();
/** Road tiles within finishRing tiles of the finish doors. */
function finishRingTiles(world: World): number[] {
  const fin = finishDoors(world), key = `${fin.join(',')}:${world.grid.edits}`;
  const c = finishCache.get(world);
  if (c && c.key === key) return c.tiles;
  const W = world.grid.width, H = world.grid.height, rc = world.layers.roadClass, R = M.finishRing, out = new Set<number>();
  for (const d of fin) {
    const x = d % W, y = Math.floor(d / W);
    for (let yy = Math.max(0, y - R); yy <= Math.min(H - 1, y + R); yy++) for (let xx = Math.max(0, x - R); xx <= Math.min(W - 1, x + R); xx++) if (rc[yy * W + xx] !== ROAD_NONE) out.add(yy * W + xx);
  }
  const tiles = [...out];
  finishCache.set(world, { key, tiles });
  return tiles;
}

/** The finish crowd's mean jam over the judged passes (the fair's measure). */
export function tallyCrowdJam(t: SessionTally): number { const n = judgedPasses(t); return n > 0 ? (t.crowdJamSum ?? 0) / n : 0; }

/** Tiles: the streets this near the course count as round it. */
export const STREET_RING = 4;
const nearCache = new WeakMap<World, { tiles: readonly number[]; edits: number; near: number[] }>();
/** Road tiles at grade within STREET_RING tiles of the course, off it. */
function streetsNear(world: World): number[] {
  const tiles = courseOf(world) ?? [];
  let c = nearCache.get(world);
  if (c && c.tiles === tiles && c.edits === world.grid.edits) return c.near;
  const on = courseSet(world), W = world.grid.width, H = world.grid.height, rc = world.layers.roadClass, seen = new Set<number>();
  for (const t of tiles) {
    const x = t % W, y = Math.floor(t / W);
    for (let dy = -STREET_RING; dy <= STREET_RING; dy++) for (let dx = -STREET_RING; dx <= STREET_RING; dx++) {
      const xx = x + dx, yy = y + dy, i = yy * W + xx;
      if (xx >= 0 && yy >= 0 && xx < W && yy < H && rc[i] !== ROAD_NONE && !on.has(i)) seen.add(i);
    }
  }
  c = { tiles, edits: world.grid.edits, near: [...seen] };
  nearCache.set(world, c);
  return c.near;
}

/** The mean share of the traffic on the streets round the course that is over their capacity (measured, not judged yet). */
export function tallyStreetJam(t: SessionTally): number { const n = judgedPasses(t); return n > 0 ? (t.streetJamSum ?? 0) / n : 0; }

/** Passes judged in a wave (after the settling ones). */
const judgedPasses = (t: SessionTally) => Math.max(0, (t.seen ?? 0) - (t.skipped ?? M.settlePasses));
/** The mean share of the residents held up over a wave's judged passes. */
export function tallyHeld(t: SessionTally): number { const n = judgedPasses(t); return n > 0 && t.pop > 0 ? (t.heldSum ?? 0) / n / t.pop : 0; }
/** The mean share of the course's traffic from before the race still crossing it. */
export function tallyCross(t: SessionTally): number { const n = judgedPasses(t); return n > 0 ? (t.crossSum ?? 0) / n : 0; }
/** Spectators in, as a share of those who could be seated (as the fair's visitors). */
/** Spectators in, as a share of those who could have a place: the mean over the judged passes (not the best pass, which can be one before the crowd is sized). */
export function tallyFill(t: SessionTally): number {
  const n = judgedPasses(t);
  if (n > 0 && t.fillSum !== undefined) return t.fillSum / n;
  const seatable = Math.min(t.wanted, t.seats);
  return seatable > 0 ? Math.min(1, t.arrived / seatable) : 1;
}

/** A wave's medal so far. */
export function waveMedal(t: SessionTally): Medal {
  if (judgedPasses(t) === 0) return 'bronze';
  const fill = tallyFill(t), held = tallyHeld(t), cross = tallyCross(t), jam = tallyCrowdJam(t), crowd = M.scoreBy === 'crowd';
  const meets = (g: { fill: number; held: number; cross: number; jam: number }) => fill >= g.fill && held <= g.held && (crowd ? jam <= g.jam : cross <= g.cross);
  return meets(M.medals.gold) ? 'gold' : meets(M.medals.silver) ? 'silver' : 'bronze';
}

/** What cost the most: residents held up, or traffic still crossing the course (each against its silver limit). */
export function raceCause(tallies: readonly SessionTally[]): BigEventCause {
  const n = Math.max(1, tallies.length);
  const held = tallies.reduce((s, t) => s + tallyHeld(t), 0) / n / M.medals.silver.held;
  const cross = tallies.reduce((s, t) => s + tallyCross(t), 0) / n / M.medals.silver.cross;
  return held >= cross ? 'held' : 'crossed';
}

// ── For the card and the art (graphics: the course, the start/finish, race day) ──

const choosing = new WeakMap<World, { open: boolean; picked: number }>();
/** The card says whether the route choice is open (it shows the offers) and which one the pointer is on (−1: none). */
export function setMarathonChoosing(world: World, open: boolean, picked = -1): void {
  const was = choosing.get(world);
  choosing.set(world, { open, picked: open ? (picked >= 0 ? picked : was?.picked ?? -1) : -1 });
}
/** The route the pointer is on in the open card (−1 clears it). */
export function setMarathonPicked(world: World, picked: number): void {
  const was = choosing.get(world);
  if (was?.open) choosing.set(world, { open: true, picked });
}

/** The marathon as the art draws it (graphics' MarathonView, render/clay/marathonCourse.ts). */
export interface MarathonView {
  phase: 'choosing' | 'preparing' | 'race';
  /**
   * The routes on offer while choosing; the chosen one alone from preparing on. Each a loop in running order, the start
   * first (the same array from frame to frame: the art caches its layout on it). `name` is the size ('short', 'medium',
   * 'long'; the renderer words it), `slot` 0 short to 2 long (its colour).
   */
  routes: readonly { tiles: readonly number[]; name?: string; slot?: number }[];
  /** Choosing: the route the pointer is on (index into routes), or −1. */
  picked?: number;
  /** Race day: a wave is running (the course closed), or not (the break). */
  wave?: boolean;
  /** Race day: spectators in ÷ places, 0–1, from the last whole traffic round. */
  crowd?: number;
}

/** What to draw, or null with no marathon (and none being chosen). */
export function marathonView(world: World): MarathonView | null {
  const e = world.bigEvent;
  if (!e) {
    const c = choosing.get(world);
    if (!c?.open || !bigEventDef('marathon')) return null;
    return { phase: 'choosing', routes: marathonOffers(world).map((r) => ({ tiles: r.tiles, name: r.size, slot: ROUTE_SIZES.indexOf(r.size) })), picked: c.picked };
  }
  if (e.kind !== 'marathon' || !e.course || e.phase === 'done') return null;
  const routes = [{ tiles: e.course.tiles, name: e.course.size, slot: ROUTE_SIZES.indexOf(e.course.size) }];
  if (e.phase === 'preparing') return { phase: 'preparing', routes };
  const on = waveOn(world), seats = on ? sessionSeats(world, MARATHON_DEF) : 0;
  return { phase: 'race', routes, wave: on, crowd: seats > 0 ? Math.min(1, visitorsShown(world) / seats) : 0 };
}

export { marathonOffers };
