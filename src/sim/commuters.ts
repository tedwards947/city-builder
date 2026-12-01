// Commuters (CONNECTIONS_DESIGN.md Q2, option B; owner 2026-11-30): people
// from the next town who drive in through an open road entry point to fill
// jobs the city's own workers leave empty.
//
//   WHO        Up to `commuters.perEntry` a tick per open road entry point,
//              and no more than the job room the city's own workers left
//              empty on the last traffic pass (city-wide: every job door's
//              room, less the local job trips).
//   ENTRY      Commuters skip an entry whose road is already loaded: the
//              most they add at a point is the room left, below
//              `commuters.entryLoadMax` of capacity, on the worst tile of
//              their way in (the highway from the point and the first city
//              road it meets), counting the traffic without them.
//              So an entry that is already full gets none, and commuters
//              never push one over by themselves.
//   TRIPS      They start on the point's tile as job trips and go to work
//              like anyone else (the jobs market). The traffic pass is one
//              daily picture in which every job trip counts once, so the
//              morning wave in and the evening wave out are the same load
//              on the same road, as for local workers.
//   GROWTH     Each commuter counts as `commuters.workerWeight` workers in
//              the growth formula (LandValueSystem: more labour raises
//              industry demand and eases housing demand, as homes do), but
//              the counted outsiders never outnumber the local workers.
//
// Which points are road entries: open highway points today. When freeway
// entry points arrive (FREEWAY_DESIGN.md, phase 7a) they join here, in
// `roadEntries`; nothing else needs to know the kind.
//
// Worked out from the last traffic pass, once per pass (TrafficData.version),
// so every call within one pass gives the same answer. Nothing is saved: a
// loaded city has no commuters until its first traffic pass has run.

import type { World } from './World';
import { BALANCE } from '../data/balance';
import { addTripProvider, roadCapacity, trafficVolume, type TrafficData } from './TrafficData';
import { openHighways, type Connection } from './connections';
import { ROAD_NONE } from './constants';
import { isLimitedAccess } from './roadRules';

const C = () => BALANCE.connections.commuters;

/** The open points commuters can drive in by. Highway points today; freeway points when they exist. */
export function roadEntries(world: World): readonly Connection[] {
  return openHighways(world);
}

export interface Commuters {
  /** Commuters a tick arriving at each road entry point's tile. */
  byRoad: Map<number, number>;
  /** All commuters a tick. */
  total: number;
  /** Job room the local workers left empty on the last pass (trips a tick). */
  emptyJobs: number;
  /** Local job trips a tick on the last pass. */
  localWorkers: number;
}

const NONE: Commuters = { byRoad: new Map(), total: 0, emptyJobs: 0, localWorkers: 0 };
const cache = new WeakMap<World, { data: TrafficData; version: number; tuning: string; out: Commuters }>();

/** The commuters this traffic pass carries, decided from the last one. */
export function commuters(world: World): Commuters {
  const data = world.traffic;
  const cfg = C();
  if (!data || !(cfg.perEntry > 0)) return NONE;
  const tuning = `${cfg.perEntry},${cfg.workerWeight},${cfg.entryLoadMax}`;
  const had = cache.get(world);
  if (had && had.data === data && had.version === data.version && had.tuning === tuning) return had.out;
  const out = decide(world, data, had?.out ?? NONE);
  cache.set(world, { data, version: data.version, tuning, out });
  return out;
}

function decide(world: World, data: TrafficData, prev: Commuters): Commuters {
  const entries = roadEntries(world);
  if (entries.length === 0) return NONE;
  const cfg = C();
  const field = data.jobs.field;
  // City-wide: room at every job door, and the job trips the city's own homes put on the road.
  let room = 0;
  for (let q = 0; q < field.count; q++) { const cap = field.doorCap[field.order[q]]; if (cap > 0) room += cap; }
  const localWorkers = Math.max(0, field.demand - prev.total);
  const emptyJobs = Math.max(0, room - localWorkers);
  // Counted at `workerWeight` each, outsiders may not outnumber the local workers.
  const weight = Math.max(1, cfg.workerWeight);
  let left = Math.floor(Math.min(emptyJobs, localWorkers / weight));
  const byRoad = new Map<number, number>();
  let total = 0;
  for (const c of entries) {
    if (left <= 0) break;
    const n = Math.min(cfg.perEntry, left, entryRoom(world, data, c.tile, prev.byRoad.get(c.tile) ?? 0));
    if (n <= 0) continue;
    byRoad.set(c.tile, n);
    total += n;
    left -= n;
  }
  return { byRoad, total, emptyJobs, localWorkers };
}

/**
 * Whole commuters the entry at point tile `start` can take before its worst tile passes
 * `entryLoadMax` of capacity, counting the traffic without the `own` commuters it carried last pass.
 * The entry is the way commuters drive in (the jobs map's way toward the nearest job door): the
 * highway from the point and the first city road it meets. Past that their trips spread like anyone's.
 */
function entryRoom(world: World, data: TrafficData, start: number, own: number): number {
  const field = data.jobs.field, roadClass = world.layers.roadClass, tiles = data.tiles;
  const maxLoad = C().entryLoadMax;
  let room = Infinity;
  for (let node = start, steps = 0; node >= 0 && node < tiles && steps < tiles; node = field.parent[node], steps++) {
    const rc = roadClass[node];
    if (rc === ROAD_NONE) break;
    const base = Math.max(0, trafficVolume(data, node) - own);
    room = Math.min(room, roadCapacity(rc) * maxLoad - base);
    if (!isLimitedAccess(rc)) break;   // the first city road it meets is the end of the entry
  }
  return room === Infinity ? 0 : Math.max(0, Math.floor(room));
}

/** Workers the growth formula counts for the commuters, in home levels (a local home level sends `tripsRtoI` job trips). */
export function commuterWorkerLevels(world: World): number {
  const c = commuters(world);
  if (c.total <= 0) return 0;
  const perLevel = BALANCE.transit.tripsRtoI;
  return perLevel > 0 ? c.total * Math.max(1, C().workerWeight) / perLevel : 0;
}

// Commuters start at their entry point's tile as job trips.
addTripProvider((world, market, add) => {
  if (market !== 'jobs') return;
  const c = commuters(world);
  for (const [tile, n] of c.byRoad) add(tile, n);
});
