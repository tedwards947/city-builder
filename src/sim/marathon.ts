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

import { registerBigEvent, bigEventDef, bigSessionOn, type BigEventDef } from './bigEvents';
import { DAYS_PER_YEAR } from './established';
import { ROAD_NONE, ROAD_HIGHWAY } from './constants';
import { setRoadClosure, setTrafficHold } from './TrafficData';
import { courseIntact, findMarathonRoutes, marathonOffers, mendCourse, ROUTE_SIZES, MARATHON_ROUTES, type MarathonRoute, type RouteSize } from './marathonRoutes';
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
  /** Spectators' doors: a side road touching the course about every this many course tiles. */
  doorEvery: 6,
  boostDays: 90,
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
  seats: () => 0,             // PR 2: spectators
  wantShare: 1.1,
  fanScale: 3,
  touristFans: 0,
  targets: (world) => [{ key: 'course', done: courseOf(world) !== null && courseIntact(world, courseOf(world)!) }],
  medals: { gold: { fill: 0.75, stuck: 0.005, jam: 0.2 }, silver: { fill: 0.5, stuck: 0.02, jam: 0.4 } },   // PR 2: its own scoring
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
  held: (world, i) => world.bigEvent?.phase === 'running' && courseSet(world).has(i),
  preparing: (world) => keepCourse(world),
  onBid: (world, state, choice) => {
    const size = typeof choice === 'string' && (ROUTE_SIZES as readonly string[]).includes(choice) ? choice as RouteSize : null;
    const route = marathonOffers(world).find((r) => r.size === size) ?? null;
    if (!route) return false;
    state.course = { size: route.size, tiles: [...route.tiles] };
    return true;
  },
};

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
 * The spectators' doors: a street or avenue off the course that touches it, about one every `doorEvery` course
 * tiles (spectators stand at the corners and never drive onto the course).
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
    for (const n of [x > 0 ? t - 1 : -1, x < W - 1 ? t + 1 : -1, t >= W ? t - W : -1, t < W * (H - 1) ? t + W : -1]) {
      if (n < 0 || on.has(n) || taken.has(n) || rc[n] === ROAD_NONE || rc[n] === ROAD_HIGHWAY) continue;
      doors.push(n); taken.add(n); since = 0;
      break;
    }
  }
  c = { tiles, edits: world.grid.edits, doors };
  doorCache.set(world, c);
  return doors;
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
  return tiles ? { tiles, cost: M.closureCost } : null;
});
setTrafficHold(marathonHolds);

const keptAt = new WeakMap<World, number>();

/** While preparing: a course the player broke is mended by the quickest way round, or the route of its size found again. */
function keepCourse(world: World): void {
  const e = world.bigEvent;
  if (!e?.course || keptAt.get(world) === world.grid.edits) return;
  keptAt.set(world, world.grid.edits);
  if (courseIntact(world, e.course.tiles)) return;
  const mended = mendCourse(world, e.course.tiles);
  if (mended && mended.length >= MARATHON_ROUTES.lengths[e.course.size] * MARATHON_ROUTES.minLen) { e.course = { size: e.course.size, tiles: mended }; return; }
  const again = findMarathonRoutes(world);
  const same = again.find((r) => r.size === e.course!.size) ?? nearestLength(again, e.course.tiles.length);
  if (same) e.course = { size: same.size, tiles: [...same.tiles] };
  // No route at all: the course stays as it is and the target shows it isn't ready; the deadline starts it anyway.
}

function nearestLength(routes: MarathonRoute[], len: number): MarathonRoute | undefined {
  return [...routes].sort((a, b) => Math.abs(a.tiles.length - len) - Math.abs(b.tiles.length - len))[0];
}

// ── For the card and the art (graphics: the course, the start/finish, race day) ──

const choosing = new WeakMap<World, boolean>();
/** The card says whether the route choice is open (it shows the three offers); the art draws them while it is. */
export function setMarathonChoosing(world: World, open: boolean): void { choosing.set(world, open); }

export interface MarathonView {
  phase: 'choosing' | 'preparing' | 'race';
  /** The chosen course in running order (tiles[0] = start/finish); empty while choosing. */
  tiles: readonly number[];
  start: number;
  /** Race day: 'on' while a wave runs (the course closed), 'break' between them; null otherwise. */
  wave: 'on' | 'break' | null;
  /** Spectators in ÷ places, 0–1, from a whole traffic round (0 until PR 2 brings spectators). */
  crowd: number;
}

/** What to draw, or null with no marathon (and none being chosen). */
export function marathonView(world: World): MarathonView | null {
  const e = world.bigEvent;
  if (!e) return choosing.get(world) && bigEventDef('marathon') ? { phase: 'choosing', tiles: [], start: -1, wave: null, crowd: 0 } : null;
  if (e.kind !== 'marathon' || !e.course || e.phase === 'done') return null;
  const tiles = e.course.tiles;
  if (e.phase === 'preparing') return { phase: 'preparing', tiles, start: tiles[0] ?? -1, wave: null, crowd: 0 };
  return { phase: 'race', tiles, start: tiles[0] ?? -1, wave: waveOn(world) ? 'on' : 'break', crowd: 0 };
}

export { marathonOffers };
