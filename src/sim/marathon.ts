// The marathon (EVENTS_DESIGN.md §2; engine's design note docs/MARATHON_DESIGN.md), on sim/bigEvents.ts. Live for
// every player from `minPopulation` (owner, 2026-12-27).
//
//   OFFERED    At `minPopulation` the card offers it: the player draws the route on the map (sim/marathonDraw.ts) or
//              takes a suggested one, and bids from the drawing bar.
//   PREPARING  The bid pays and stores the drawn route as its tiles. `prepDays` to add a way round (a bypass, a
//              freeway, rail). A course the player breaks is mended by the quickest way round, or found again.
//   RUNNING    Two waves with a break. During a wave the course is closed SOFTLY (TrafficData.roadClosure): its
//              tiles stay roads, and a car entering one pays `closureCost` street tiles of time, so any short detour
//              is better, but nobody is ever cut off. The course is open in the break. From the first wave to the
//              end, what the race would unfairly change is held (TrafficData.trafficHeld): growth's accessibility and
//              congestion, late students, the goods shortage and traffic requests. The course's roads stay roads
//              until the race ends, and the finish's side roads during a wave, whatever the command (a bulldozer, a
//              building placed on one, an undo: commands/CommandHistory.ts checks every action against heldTiles).
//
//   THE FINISH (owner 2026-12-26, docs/MARATHON_DESIGN.md "the finish line is the puzzle"): most spectators
//              (`finishShare`) go to the doors round the finish arch, the rest along the course. The player drags
//              the arch along the course, free, while preparing and in the break (never during a wave), to one of
//              its finish spots. A wave's medal is that crowd's own jam round the finish, with spectators in as a
//              minimum; residents held up and traffic crossing the course are information only. A finish needs side
//              roads: a loop with no spot can't be bid for, the arch never moves during a wave, and a pass with no
//              finish door at all is judged as the worst jam (never as a free-flowing crowd).

import { registerBigEvent, bigEventDef, bigSessionOn, sessionSeats, visitorsShown, visitorsIn, type BigEventDef, type BigEventCause, type Medal, type SessionTally } from './bigEvents';
import { DAYS_PER_YEAR } from './established';
import { ROAD_NONE, ROAD_HIGHWAY, ZONE_R } from './constants';
import { setRoadClosure, setTrafficHold, setWalkVenues, trafficVolume, travelTime, roadCapacity, type TrafficData } from './TrafficData';
import { courseBusy, courseIntact, courseLoad, courseScenery, findMarathonRoutes, marathonOffers, mendCourse, routeContext, routeKey, ROUTE_SIZES, MARATHON_ROUTES, type MarathonRoute, type RouteSize } from './marathonRoutes';
import { clearDraft, draftFlash, drawnRoute, joinPoints, setFinishCheck, MARATHON_DRAW, type DrawnRoute } from './marathonDraw';
import { isAccessRoad } from './roadRules';
import { doorTile } from './lots';
import { hasPlatforms, stationPlatform } from './buildingShapes';
import { stationPeak } from './rail';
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
  /**
   * Spectators at the finish: the smaller of seatsScale × population^seatsPower (the fair's day-1 curve) and
   * `seatsShare` × the population (the owner, 2026-12-26: "make the crowd commensurate with the size of city"; the
   * share is the curve's at 235k, so cities from there up are unchanged and a 50k city has about half), at least
   * seatsMin, × each wave's `waveSize`. About 640 × 1.5 at 126k, 254 × 1.5 at 50k.
   */
  seatsMin: 50,
  seatsScale: 0.81,
  seatsPower: 0.59,
  seatsShare: 0.81 * Math.pow(235_000, 0.59 - 1),   // the curve's places per resident at 235k: about 0.51%
  waveSize: [1.5, 2],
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
   * A wave's medal: gold and silver need at least `fill` of the seatable spectators in and at most `jam` of the finish
   * crowd's travel jammed round the finish (both means over the judged passes). Bronze is anything else. `held` and
   * `cross` only scale the card's information lines (residents held up, traffic still crossing the course).
   */
  medals: {
    gold: { fill: 0.75, jam: 0.2, held: 0.005, cross: 0.15 },
    silver: { fill: 0.5, jam: 0.4, held: 0.02, cross: 0.35 },
  },
  /**
   * The finish crowd: `finishShare` of the places go to the finish doors, the rest spread along the course (1: all of
   * them, so the crowd is one place, as the fair's: at 0.8 the course's doors filled first and how many reached the
   * finish on the second try depended on which of them still had room, which nothing shown could tell). A finish
   * spot is a course tile with at least `finishDoorsMin` side roads meeting the course within `finishSpan` course tiles
   * either way of it; the `finishDoors` of those nearest the arch are its doors. Its jam is judged on the roads within
   * `finishRing` tiles of those doors. A drop snaps to the nearest spot within `finishSnap` tiles, or keeps the arch.
   */
  finishShare: 1,
  finishDoors: 4,
  finishDoorsMin: 2,
  finishSpan: 6,
  finishRing: 8,
  finishSnap: 8,
  /**
   * The finish's reach (finishReach): the share of the homes (by level) with a road to its doors. Below `fewReach`,
   * with no station in walking distance that a train calls at, few could reach it (the card and the arch warn, and
   * the default arch avoids it). With the whole crowd at the finish, distance is no limit in practice: in ENG3's
   * rail-free check (four cities, 41k-104k, every spot) none was turned back and 93-100% of the places filled; what
   * stops a crowd is a finish on a piece of road the homes can't get to.
   */
  fewReach: 0.25,
  /** The PC reward × the course's share of the city's road travel at the bid ÷ `loadPar`, kept within [loadMin, loadMax]. */
  loadPar: 0.015,
  loadMin: 0.75,
  loadMax: 1.5,
  /**
   * A drawn route's prize (2026-12-26): the load's multiplier × the length's (lengthMult.min at lengthMin up to
   * lengthMult.max at lengthMax, straight between) × (1 + scenery × the course's scenery, −1 to 1). The length's
   * part is 1 as shipped: in ENG3's races (five cities, 8 drawn routes each, 5 finish spots) a long route was no
   * harder than a short one, and the load already grows with length (PM: length is a choice, not the answer).
   */
  lengthMult: { min: 1, max: 1 },
  scenery: 0.3,
  /** …at most this: gold (30% of the PC cap) then pays at most 60% of the cap (PM, 2026-12-26). */
  prizeMax: 2,
  /**
   * The busy-roads part for a drawn route (from 2026-12-26 later): busyBase + busySlope × how busy its roads are per
   * tile against the city's average main road (courseBusy), within [loadMin, loadMax]: half as busy ×0.75, a typical
   * main road ×1, twice as busy ×1.5, at any city size. It replaced the share of all traffic, which read ×0.75 on
   * every route of a 154k city and ×1.5 on every one of a 20k.
   */
  busyBase: 0.5,
  busySlope: 0.5,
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
  sessions: Array.from({ length: M.waves }, (_, k) => ({ ticks: M.waveTicks, ramp: M.ramp, drain: M.drain, size: M.waveSize[k] ?? 1 })),
  breakTicks: M.breakTicks,
  venueKinds: [],
  seats: (world) => marathonSeats(world.stats.population),
  wantShare: 1.1,
  fanScale: 3,
  touristFans: 0,
  targets: (world) => [{ key: 'course', done: courseOf(world) !== null && courseIntact(world, courseOf(world)!) }],
  medals: { gold: { fill: M.medals.gold.fill, stuck: 1, jam: 1 }, silver: { fill: M.medals.silver.fill, stuck: 1, jam: 1 } },   // unused: medalOf decides
  jamRing: 0,
  rewards: {
    // `lasting`: for good, from the best medal (owner 2026-12-26): shops and visitors spend more across the city. Shop
    // tax is 8-18% of income in every city ENG3 tried, visitor spending 0-1.7%, so it is mostly the shops.
    gold: { pcShare: 0.3, spending: 1.5, lift: 0, lasting: { spending: 1.25, shops: 1.25, lift: 0 } },
    silver: { pcShare: 0.2, spending: 1.25, lift: 0, lasting: { spending: 1.15, shops: 1.15, lift: 0 } },
    bronze: { pcShare: 0.1, spending: 1.1, lift: 0, lasting: { spending: 1.07, shops: 1.07, lift: 0 } },
  },
  boostDays: M.boostDays,
  liftRadius: 0,
  doors: (world) => raceDoors(world),
  doorShares: (world, doors) => doorShares(world, doors),
  held: (world, i) => world.bigEvent?.phase === 'running' && courseSet(world).has(i),
  preparing: (world) => { keepCourse(world); keepFinish(world); },
  onBid: (world, state, choice) => {
    // A drawn route: { points } joined into a loop a route may take (refused otherwise).
    if (choice && typeof choice === 'object' && Array.isArray((choice as { points?: unknown }).points)) {
      const points = ((choice as { points: unknown[] }).points).filter((p): p is number => Number.isInteger(p));
      const drawn = joinPoints(world, points);
      if (!drawn.ok || !drawn.size) return false;
      state.course = { size: drawn.size, tiles: [...drawn.tiles], load: courseLoad(world, drawn.tiles), points, scenery: drawn.scenery, busy: courseBusy(world, drawn.tiles) };
      clearDraft(world);
      return true;
    }
    const size = typeof choice === 'string' && (ROUTE_SIZES as readonly string[]).includes(choice) ? choice as RouteSize : null;
    const route = marathonOffers(world).find((r) => r.size === size) ?? null;
    if (!route || !courseHasFinish(world, route.tiles)) return false;
    const c = routeContext(world);
    state.course = { size: route.size, tiles: [...route.tiles], load: courseLoad(world, route.tiles), scenery: c ? courseScenery(c, route.tiles).score : 0, busy: courseBusy(world, route.tiles) };
    return true;
  },
  onSessionStart: (world, k) => { if (k === 0) keepBefore(world); pinFinish(world); },
  judge: (world, tally) => judgeWave(world, tally),
  medalOf: (tally) => waveMedal(tally),
  causeOf: (tallies) => raceCause(tallies),
  pcMult: (_world, state) => coursePrize(state.course),
  // The course for the whole race (as `held`); the finish's side roads while a wave is on (editable in the break).
  heldTiles: (world) => [...(courseOf(world) ?? []), ...(waveOn(world) ? finishDoors(world) : [])],
};

/** The places over all the doors for a city of `pop` (before a wave's size). */
export function marathonSeats(pop: number): number {
  const p = Math.max(0, pop);
  return Math.max(M.seatsMin, Math.round(Math.min(M.seatsScale * Math.pow(p, M.seatsPower), M.seatsShare * p)));
}

/** The PC reward's multiplier for a course that carried `load` of the city's road travel at the bid. */
export function loadMult(load: number): number {
  return Math.max(M.loadMin, Math.min(M.loadMax, load / M.loadPar));
}

/** The busy-roads part for a course whose roads are `busy` × as busy per tile as the city's average main road. */
export function busyMult(busy: number): number {
  return Math.max(M.loadMin, Math.min(M.loadMax, M.busyBase + M.busySlope * busy));
}

/** The length's part of the prize: lengthMult.min at the shortest loop allowed, .max at the longest. */
export function lengthMult(len: number): number {
  const t = Math.max(0, Math.min(1, (len - MARATHON_DRAW.lengthMin) / (MARATHON_DRAW.lengthMax - MARATHON_DRAW.lengthMin)));
  return M.lengthMult.min + t * (M.lengthMult.max - M.lengthMult.min);
}

/** The scenery's part of the prize, for scenery from −1 (all beside industry) to 1 (all by sights or water). */
export function sceneryMult(scenery: number): number {
  return 1 + M.scenery * Math.max(-1, Math.min(1, scenery));
}

/**
 * A route's prize multiplier from its busy-roads part, length and scenery. The busy-roads part is busyMult(busy); a
 * course bid before `busy` keeps loadMult(load), and one bid before scenery its load alone.
 */
export function routePrize(load: number, len: number, scenery: number | undefined, busy?: number): number {
  if (scenery === undefined) return loadMult(load);
  const roads = busy === undefined ? loadMult(load) : busyMult(busy);
  return Math.min(M.prizeMax, roads * lengthMult(len) * sceneryMult(scenery));
}

function coursePrize(course: { tiles: readonly number[]; load?: number; scenery?: number; busy?: number } | undefined): number {
  return course ? routePrize(course.load ?? 0, course.tiles.length, course.scenery, course.busy) : loadMult(0);
}

/** The drawn route's prize as the card shows it: the three parts and the whole (null with no loop). */
export function drawnPrize(route: DrawnRoute | null): { load: number; length: number; scenery: number; total: number } | null {
  if (!route || route.tiles.length === 0) return null;
  const load = busyMult(route.busy), length = lengthMult(route.length), scenery = sceneryMult(route.scenery);
  return { load, length, scenery, total: Math.min(M.prizeMax, load * length * scenery) };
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
  if (c && c.tiles === tiles && c.edits === routeKey(world)) return c.doors;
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
  c = { tiles, edits: routeKey(world), doors };
  doorCache.set(world, c);
  return doors;
}

// ── The finish ───────────────────────────────────────────────────────────────

/** Side roads (not on the course, not highways) meeting course tile `t`. */
function sideRoads(world: World, t: number, on: Set<number>, out: number[]): void {
  const rc = world.layers.roadClass, W = world.grid.width, H = world.grid.height, x = t % W;
  for (const n of [x > 0 ? t - 1 : -1, x < W - 1 ? t + 1 : -1, t >= W ? t - W : -1, t < W * (H - 1) ? t + W : -1]) {
    if (n >= 0 && !on.has(n) && rc[n] !== ROAD_NONE && rc[n] !== ROAD_HIGHWAY && !out.includes(n)) out.push(n);
  }
}

/** The doors an arch at course index `k` would have: the side roads within finishSpan course tiles of it, nearest first. */
function doorsAtIndex(world: World, tiles: readonly number[], k: number, on: Set<number> = courseSet(world)): number[] {
  const n = tiles.length, W = world.grid.width, out: number[] = [];
  for (let d = -M.finishSpan; d <= M.finishSpan; d++) sideRoads(world, tiles[((k + d) % n + n) % n], on, out);
  const f = tiles[k], fx = f % W, fy = Math.floor(f / W);
  const away = (i: number) => Math.abs(i % W - fx) + Math.abs(Math.floor(i / W) - fy);
  return out.sort((a, b) => away(a) - away(b) || a - b).slice(0, M.finishDoors);
}

/** Whether a loop of `tiles` (a course, or one being drawn) has any spot for the finish arch. */
export function courseHasFinish(world: World, tiles: readonly number[]): boolean {
  const on = new Set(tiles);
  for (let k = 0; k < tiles.length; k++) if (doorsAtIndex(world, tiles, k, on).length >= M.finishDoorsMin) return true;
  return false;
}
// A drawn loop with no spot is refused before the bid (marathonDraw's 'noFinish').
setFinishCheck(courseHasFinish);

const spotCache = new WeakMap<World, { tiles: readonly number[]; edits: number; spots: number[] }>();

/** The course indices the arch may stand at: those with at least finishDoorsMin doors. */
export function finishSpots(world: World): number[] {
  const tiles = courseOf(world);
  if (!tiles) return [];
  let c = spotCache.get(world);
  if (c && c.tiles === tiles && c.edits === routeKey(world)) return c.spots;
  const spots: number[] = [];
  for (let k = 0; k < tiles.length; k++) if (doorsAtIndex(world, tiles, k).length >= M.finishDoorsMin) spots.push(k);
  c = { tiles, edits: routeKey(world), spots };
  spotCache.set(world, c);
  return spots;
}

/** The spot nearest map tile `tile` (Manhattan; the earlier on the course on a tie), within `within` tiles; −1 with none. */
function nearestSpot(world: World, tile: number, within = Infinity): number {
  const tiles = courseOf(world);
  if (!tiles) return -1;
  const W = world.grid.width, x = tile % W, y = Math.floor(tile / W);
  let best = -1, bestD = Infinity;
  for (const k of finishSpots(world)) {
    const d = Math.abs(tiles[k] % W - x) + Math.abs(Math.floor(tiles[k] / W) - y);
    if (d < bestD) { bestD = d; best = k; }
  }
  return bestD <= within ? best : -1;
}

/**
 * Where the arch stands (an index into the course), or −1 with no spot at all. The saved tile if it is still a spot;
 * else the spot nearest it (the course was mended under it); else, never placed, the default (defaultFinish).
 * During a wave the saved tile stands whatever became of its side roads: the arch never moves under the crowd.
 */
export function finishIndex(world: World): number {
  const tiles = courseOf(world), e = world.bigEvent;
  if (!tiles || !e) return -1;
  if (e.finish === undefined) return defaultFinish(world);
  const k = tiles.indexOf(e.finish);
  if (k >= 0 && ((e.phase === 'running' && !canMoveFinish(world)) || finishSpots(world).includes(k))) return k;   // not waveOn: it asks for the doors
  return nearestSpot(world, e.finish);
}

/** At each wave's gun: the arch's tile is saved where it stands, so nothing that changes during the wave moves it. */
function pinFinish(world: World): void {
  const e = world.bigEvent, tiles = courseOf(world);
  if (!e || !tiles) return;
  const k = finishIndex(world);
  if (k >= 0) e.finish = tiles[k];
}

/** The arch's map tile, or −1. */
export function finishTile(world: World): number {
  const k = finishIndex(world), tiles = courseOf(world);
  return k >= 0 && tiles ? tiles[k] : -1;
}

/**
 * The finish doors (where finishShare of the spectators go), nearest the arch first; none with no spot, or when the
 * arch (which stands through a wave whatever happens) has fewer than finishDoorsMin side roads left: no finish.
 */
export function finishDoors(world: World): number[] {
  const k = finishIndex(world), tiles = courseOf(world);
  const doors = k >= 0 && tiles ? finishDoorsAt(world, k) : [];
  return doors.length >= M.finishDoorsMin ? doors : NO_DOORS;
}
const NO_DOORS: number[] = [];

const finishDoorCache = new WeakMap<World, { tiles: readonly number[]; edits: number; k: number; doors: number[] }>();
function finishDoorsAt(world: World, k: number): number[] {
  const tiles = courseOf(world)!;
  const c = finishDoorCache.get(world);
  if (c && c.tiles === tiles && c.edits === routeKey(world) && c.k === k) return c.doors;
  const doors = doorsAtIndex(world, tiles, k);
  finishDoorCache.set(world, { tiles, edits: routeKey(world), k, doors });
  return doors;
}

/** All the race's doors: the finish's, then (with finishShare under 1) the course's others. */
function raceDoors(world: World): number[] {
  const fin = finishDoors(world), set = new Set(fin);
  if (M.finishShare >= 1 && fin.length > 0) return fin;
  return [...fin, ...courseDoors(world).filter((d) => !set.has(d))];
}

/**
 * The default arch: the course's start (the wide road nearest the middle of the population) if few could not reach
 * it, else the first spot round the course that enough could. Not the best spot: the player has something to find.
 */
function defaultFinish(world: World): number {
  const spots = finishSpots(world), tiles = courseOf(world);
  if (spots.length === 0 || !tiles) return -1;
  const c = defaultCache.get(world);
  if (c && c.tiles === tiles && c.edits === routeKey(world)) return c.k;
  let k = spots[0];
  for (const s of spots) if (!finishPreview(world, s)!.few) { k = s; break; }
  defaultCache.set(world, { tiles, edits: routeKey(world), k });
  return k;
}
const defaultCache = new WeakMap<World, { tiles: readonly number[]; edits: number; k: number }>();

/** Whether the arch may move now: preparing, or before a wave on race day (never during one). */
export function canMoveFinish(world: World): boolean {
  const e = world.bigEvent;
  if (!e || e.kind !== 'marathon' || !e.course) return false;
  if (e.phase === 'preparing') return true;
  return e.phase === 'running' && (e.tallies[e.session]?.start ?? 0) < 0;
}

/** Where a drop on map tile `tile` would put the arch (a course index), or −1: no spot near enough. */
export function snapFinish(world: World, tile: number): number {
  return nearestSpot(world, tile, M.finishSnap);
}

/**
 * Move the arch to the spot nearest `tile`. False (and the arch stays) if it may not move now or no spot is near
 * enough. Free. Doors and walking links follow on the next traffic pass, so a move in the break counts for wave 2.
 */
export function moveFinish(world: World, tile: number): boolean {
  if (!canMoveFinish(world)) return false;
  const k = snapFinish(world, tile), tiles = courseOf(world);
  if (k < 0 || !tiles) return false;
  world.bigEvent!.finish = tiles[k];
  return true;
}

/** While preparing: keep the saved arch on a spot (after the course is mended or found again). */
function keepFinish(world: World): void {
  const e = world.bigEvent, tiles = courseOf(world);
  if (!e || !tiles || e.finish === undefined) return;
  const k = finishIndex(world);
  if (k >= 0 && tiles[k] !== e.finish) e.finish = tiles[k];
}

/** Whether the city has any station at all (the card suggests one only then). */
export function cityHasStations(world: World): boolean {
  return world.buildings.some((b) => stationKinds(b.kind));
}

/** A station that walkers from it could use: one with a platform on its track (as TransitSystem links them). */
function stationKinds(kind: number): boolean {
  return hasPlatforms(kind) || stationPlatform(kind, 0).length > 0;
}

/**
 * Stations whose riders could walk to an arch at course index `k`: within leisure.event.walk.tiles of one of its doors
 * (the rule TransitSystem links walkers by, measured from the same doors). `carries` is false for one with no
 * riders at its platform on the last traffic pass, getting on, getting off or passing through (it is on no line, or on
 * one nobody uses). Boardings alone won't do: in a business street people mostly get off, and nobody may get on.
 */
export function finishStations(world: World, k = finishIndex(world)): { tx: number; ty: number; kind: number; carries: boolean }[] {
  const tiles = courseOf(world);
  if (!tiles || k < 0) return [];
  const doors = finishDoorsAt(world, k), W = world.grid.width, walk = BALANCE.leisure.event.walk.tiles;
  const known = new Set((world.traffic?.rail.stations ?? []).map((s) => s.anchor));   // one just built has had no pass yet: not called unused
  const out: { tx: number; ty: number; kind: number; carries: boolean }[] = [];
  for (const b of world.buildings) {
    if (!stationKinds(b.kind)) continue;
    if (!doors.some((d) => Math.abs(d % W - b.tx) + Math.abs(Math.floor(d / W) - b.ty) <= walk)) continue;
    const peak = stationPeak(world, b.tx, b.ty);
    out.push({ tx: b.tx, ty: b.ty, kind: b.kind, carries: !known.has(b.ty * W + b.tx) || (peak !== null && peak.riders > 0.01) });
  }
  return out;
}

const reachCache = new WeakMap<World, { tiles: readonly number[]; edits: number; at: Map<number, number> }>();

/**
 * The share of the homes (by level) with a road to an arch at course index `k` (the closed course is only slow). Riders walking in from a station are not counted (finishPreview weighs the stations). Cached
 * per spot until the roads change.
 */
export function finishReach(world: World, k: number): number {
  const tiles = courseOf(world);
  if (!tiles || k < 0) return 0;
  let c = reachCache.get(world);
  if (!c || c.tiles !== tiles || c.edits !== routeKey(world)) { c = { tiles, edits: routeKey(world), at: new Map() }; reachCache.set(world, c); }
  const kept = c.at.get(k);
  if (kept !== undefined) return kept;
  const share = reachShare(world, finishDoorsAt(world, k));
  c.at.set(k, share);
  return share;
}

/** A flood over the roads from `doors`: the share of the homes' weight whose lot has a road it reaches. */
function reachShare(world: World, doors: readonly number[]): number {
  const c = roadParts(world);
  const parts = new Set<number>();
  for (const d of doors) if (c.part[d] > 0) parts.add(c.part[d]);
  let caught = 0;
  for (const p of parts) caught += c.homes[p] ?? 0;
  return c.all > 0 ? Math.min(1, caught / c.all) : 0;
}

const partsCache = new WeakMap<World, { edits: number; part: Int32Array; homes: number[]; all: number }>();
/** The road network's connected pieces (numbered from 1), and the homes' weight on each (a home on its access roads' piece). Once per road edit. */
function roadParts(world: World): { part: Int32Array; homes: number[]; all: number } {
  const kept = partsCache.get(world);
  if (kept && kept.edits === routeKey(world)) return kept;
  const L = world.layers, rc = L.roadClass, W = world.grid.width, n = W * world.grid.height;
  const part = new Int32Array(n), stack: number[] = [];
  let next = 0;
  for (let s = 0; s < n; s++) {
    if (rc[s] === ROAD_NONE || part[s] !== 0) continue;
    part[s] = ++next; stack.push(s);
    while (stack.length > 0) {
      const t = stack.pop()!, x = t % W;
      for (const m of [x > 0 ? t - 1 : -1, x < W - 1 ? t + 1 : -1, t >= W ? t - W : -1, t < n - W ? t + W : -1]) {
        if (m >= 0 && rc[m] !== ROAD_NONE && part[m] === 0) { part[m] = next; stack.push(m); }
      }
    }
  }
  const homes: number[] = [];
  let all = 0;
  const { zoned, zonedCount } = world.index;
  for (let q = 0; q < zonedCount; q++) {
    const i = zoned[q];
    if (L.zone[i] !== ZONE_R || L.devLevel[i] === 0 || L.abandoned[i] !== 0) continue;
    const door = L.lot[i] !== 0 ? doorTile(world, i) : i, x = door % W, w = L.devLevel[i];
    all += w;
    const seen: number[] = [];
    for (const m of [x > 0 ? door - 1 : -1, x < W - 1 ? door + 1 : -1, door >= W ? door - W : -1, door < n - W ? door + W : -1]) {
      if (m >= 0 && isAccessRoad(rc[m]) && part[m] > 0 && !seen.includes(part[m])) { seen.push(part[m]); homes[part[m]] = (homes[part[m]] ?? 0) + w; }
    }
  }
  const c = { edits: routeKey(world), part, homes, all };
  partsCache.set(world, c);
  return c;
}

/** What the card shows for an arch at course index `k`: its stations, its reach by road and whether few could reach it. */
export interface FinishPreview { k: number; tile: number; doors: readonly number[]; stations: ReturnType<typeof finishStations>; reach: number; few: boolean }
export function finishPreview(world: World, k: number): FinishPreview | null {
  const tiles = courseOf(world);
  if (!tiles || k < 0 || k >= tiles.length) return null;
  const stations = finishStations(world, k), r = finishReach(world, k);
  return { k, tile: tiles[k], doors: finishDoorsAt(world, k), stations, reach: r, few: r < M.fewReach && !stations.some((s) => s.carries) };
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
// The finish: stations within walking distance of its doors (measured from the doors, as finishStations is) let
// spectators walk in, as at the fair.
setWalkVenues((world) => {
  const doors = world.bigEvent?.phase === 'running' ? finishDoors(world) : [];
  return doors.length > 0 ? [{ tiles: doors, gates: doors }] : [];
});

const keptAt = new WeakMap<World, number>();

/** While preparing: a course the player broke is mended by the quickest way round, or the route of its size found again. */
function keepCourse(world: World): void {
  const e = world.bigEvent;
  if (!e?.course || keptAt.get(world) === routeKey(world)) return;
  keptAt.set(world, routeKey(world));
  if (courseIntact(world, e.course.tiles)) return;
  const mended = mendCourse(world, e.course.tiles);
  if (mended && mended.length >= MARATHON_ROUTES.lengths[e.course.size] * MARATHON_ROUTES.minLen) { e.course = { ...e.course, tiles: mended }; return; }
  // On the piece of road the player chose first; the biggest one only if that piece holds no route.
  const onPiece = findMarathonRoutes(world, e.course.tiles);
  const again = onPiece.length > 0 ? onPiece : findMarathonRoutes(world);
  const same = again.find((r) => r.size === e.course!.size) ?? nearestLength(again, e.course.tiles.length);
  if (same) e.course = { ...e.course, size: same.size, tiles: [...same.tiles] };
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
    // Riders who walk in load no road, as at the fair, but they ride: the crowd's riders over the track's capacity
    // count as a jam too (a full line is no way round the roads).
    let crowdRail = 0, railOver = 0;
    for (let i = data.tiles; i < ev.length; i++) {
      const v = ev[i]; if (!(v > 0)) continue;
      const railCap = data.rail.capacity[i - data.tiles];
      if (railCap > 0) { crowdRail += v; railOver += Math.min(v, Math.max(0, trafficVolume(data, i) - railCap)); }
    }
    const roadJam = crowd > 0 ? jammed / crowd : 0, railJam = crowdRail > 0 ? railOver / crowdRail : 0;
    tally.crowdJamSum = (tally.crowdJamSum ?? 0) + roadJam * (1 - walkShare) + railJam * walkShare;
  } else {
    // No finish door at all (the side roads were taken away): never a free-flowing crowd. The worst jam.
    tally.crowdJamSum = (tally.crowdJamSum ?? 0) + 1;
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
  const fin = finishDoors(world), key = `${fin.join(',')}:${routeKey(world)}`;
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
  if (c && c.tiles === tiles && c.edits === routeKey(world)) return c.near;
  const on = courseSet(world), W = world.grid.width, H = world.grid.height, rc = world.layers.roadClass, seen = new Set<number>();
  for (const t of tiles) {
    const x = t % W, y = Math.floor(t / W);
    for (let dy = -STREET_RING; dy <= STREET_RING; dy++) for (let dx = -STREET_RING; dx <= STREET_RING; dx++) {
      const xx = x + dx, yy = y + dy, i = yy * W + xx;
      if (xx >= 0 && yy >= 0 && xx < W && yy < H && rc[i] !== ROAD_NONE && !on.has(i)) seen.add(i);
    }
  }
  c = { tiles, edits: routeKey(world), near: [...seen] };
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
  const jam = tallyCrowdJam(t), fill = tallyFill(t);
  const byJam: Medal = jam <= M.medals.gold.jam ? 'gold' : jam <= M.medals.silver.jam ? 'silver' : 'bronze';
  const byFill: Medal = fill >= M.medals.gold.fill ? 'gold' : fill >= M.medals.silver.fill ? 'silver' : 'bronze';
  return MEDAL_RANK[byJam] <= MEDAL_RANK[byFill] ? byJam : byFill;
}
const MEDAL_RANK: Record<Medal, number> = { bronze: 0, silver: 1, gold: 2 };

/** Whether the minimum (spectators in) cost a wave its medal: its jam alone would have earned more. */
export function fewReached(t: SessionTally): boolean {
  if (judgedPasses(t) === 0) return false;
  const jam = tallyCrowdJam(t), fill = tallyFill(t);
  const byJam = jam <= M.medals.gold.jam ? 2 : jam <= M.medals.silver.jam ? 1 : 0;
  const byFill = fill >= M.medals.gold.fill ? 2 : fill >= M.medals.silver.fill ? 1 : 0;
  return byFill < byJam;
}

/** What cost the most: few spectators reaching the finish (the minimum), or the finish crowd's jam. */
export function raceCause(tallies: readonly SessionTally[]): BigEventCause {
  return tallies.some(fewReached) ? 'reach' : 'way';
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
  /**
   * Choosing, while the player draws a route (routes is then empty). `points` the tapped points (map tiles, in order,
   * points[0] the start/finish); `loop` the course so far in running order (closed when `ok`: the last tile joins the
   * first; otherwise the legs joined up to the refused one); `refused` the tiles to mark where it isn't allowed (a
   * point, the stretch that would cross the loop, a thin loop's neck; empty when the whole loop is too short or long);
   * `scenic` the loop's tiles by a sight or water, `industrial` those beside industry. A tap the sim refused (no road
   * a route may use there) is in `refused` for a moment too. While a point is dragged, points and loop show it where
   * it is now. A new object whenever anything in it changes, the same otherwise.
   */
  draw?: { points: readonly number[]; loop: readonly number[]; ok: boolean; refused: readonly number[]; scenic: readonly number[]; industrial: readonly number[] };
  /** Race day: a wave is running (the course closed), or not (the break). */
  wave?: boolean;
  /**
   * Race day: spectators in ÷ places, 0–1, from the last whole traffic round. In the break, the last wave's (the
   * crowd waits through it; for the art only: the sim's crowd is 0 then).
   */
  crowd?: number;
  /**
   * From preparing on: the finish arch. `tile` the course tile it stands on (routes[0].tiles[at]: the course runs
   * through it from tiles[at − 1] to tiles[at + 1], wrapping, so the arch spans the road across that direction), `doors`
   * the side-road tiles where the finish crowd stands (finishShare of the spectators, nearest the arch first). While the
   * player drags it, `moving` is true and tile/at/doors are where a drop would put it now (`ok` false: no spot near the
   * pointer, so a drop leaves it where it was, which tile/at/doors then show). `hard` is true when few spectators
   * could reach that spot (the card's warning, finishPreview's `few`), whether placed or being dragged. `pointer`,
   * while dragging: the map tile under the pointer or finger (where a "can't drop here" badge goes).
   */
  finish?: { tile: number; at: number; doors: readonly number[]; moving?: boolean; ok?: boolean; hard?: boolean; pointer?: number };
}

/** What to draw, or null with no marathon (and none being chosen). */
export function marathonView(world: World): MarathonView | null {
  const e = world.bigEvent;
  if (!e || (e.kind !== 'marathon' && e.phase === 'done')) {   // another event that is over doesn't stop the next bid
    const c = choosing.get(world);
    if (!c?.open || !bigEventDef('marathon')) return null;
    // The route is drawn (2026-12-26): nothing on the map until the first point; the offers are gone.
    const draw = drawView(world);
    return { phase: 'choosing', routes: [], picked: -1, ...(draw ? { draw } : {}) };
  }
  if (e.kind !== 'marathon' || !e.course || e.phase === 'done') return null;
  const routes = [{ tiles: e.course.tiles, name: e.course.size, slot: ROUTE_SIZES.indexOf(e.course.size) }];
  const finish = finishView(world);
  if (e.phase === 'preparing') return { phase: 'preparing', routes, ...(finish ? { finish } : {}) };
  const on = waveOn(world), seats = on ? sessionSeats(world, MARATHON_DEF) : 0;
  let crowd = seats > 0 ? Math.min(1, visitorsShown(world) / seats) : 0;
  if (on) shownCrowd.set(world, crowd);
  else if (e.session > 0 && (e.tallies[e.session]?.start ?? 0) < 0) {
    // The break: the last wave's crowd waits (after a load mid-break, its spectators in instead).
    const prev = e.tallies[e.session - 1];
    crowd = shownCrowd.get(world) ?? (prev ? Math.min(1, tallyFill(prev)) : 0);
  }
  return { phase: 'race', routes, wave: on, crowd, ...(finish ? { finish } : {}) };
}
const shownCrowd = new WeakMap<World, number>();

const drawCache = new WeakMap<World, { route: DrawnRoute | null; flash: number; view: NonNullable<MarathonView['draw']> }>();
function drawView(world: World): MarathonView['draw'] | undefined {
  const route = drawnRoute(world), flash = draftFlash(world);
  if (!route && flash < 0) return undefined;
  const c = drawCache.get(world);
  if (c && c.route === route && c.flash === flash) return c.view;
  // A refused tap is marked with the loop's own refusal (the tile tapped, for a moment: the input clears it).
  const refused = [...(route?.refusedAt ?? []), ...(flash >= 0 ? [flash] : [])];
  const view = { points: route?.points ?? [], loop: route?.tiles ?? [], ok: route?.ok ?? false, refused, scenic: route?.scenic ?? [], industrial: route?.industrial ?? [] };
  drawCache.set(world, { route, flash, view });
  return view;
}

const dragging = new WeakMap<World, number>();
/** The input says the player is dragging the arch, the pointer over map tile `tile`; null when the drag ends. */
export function setFinishDrag(world: World, tile: number | null): void {
  if (tile === null || !canMoveFinish(world)) dragging.delete(world); else dragging.set(world, tile);
}
/** The course index a drop now would put the arch at (−1: none near), or null with no drag. */
export function finishDragAt(world: World): number | null {
  const tile = dragging.get(world);
  if (tile === undefined || !canMoveFinish(world)) return null;
  return snapFinish(world, tile);
}

const viewCache = new WeakMap<World, { k: number; tiles: readonly number[]; moving: boolean; ok: boolean; hard: boolean; pointer: number; doors: readonly number[]; view: NonNullable<MarathonView['finish']> }>();
function finishView(world: World): MarathonView['finish'] | undefined {
  const tiles = courseOf(world);
  if (!tiles) return undefined;
  const drag = finishDragAt(world), moving = drag !== null, ok = drag !== null && drag >= 0;
  const k = ok ? drag! : finishIndex(world);
  if (k < 0) return undefined;
  const doors = finishDoorsAt(world, k), c = viewCache.get(world);
  const hard = finishPreview(world, k)?.few ?? false;   // the catchment is cached per spot: one search per new spot
  // The same object while nothing in it changes, a new one when anything does (the art caches on it).
  const pointer = moving ? dragging.get(world) ?? -1 : -1;
  if (c && c.k === k && c.tiles === tiles && c.moving === moving && c.ok === ok && c.hard === hard && c.pointer === pointer && c.doors === doors) return c.view;
  const view = { tile: tiles[k], at: k, doors, ...(moving ? { moving: true, ok, pointer } : {}), ...(hard ? { hard: true } : {}) };
  viewCache.set(world, { k, tiles, moving, ok, hard, pointer, doors, view });
  return view;
}

export { marathonOffers };
