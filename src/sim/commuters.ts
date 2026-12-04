// Commuters (CONNECTIONS_DESIGN.md Q2, options B and C; owner 2026-11-30):
// people from the next town who come in by an open rail point or drive in
// through an open road entry point to fill jobs the city's own workers leave
// empty.
//
//   WHO        Up to `commuters.rail` a tick by each open rail point, then
//              up to `commuters.perEntry` a tick per open road entry point,
//              and all together no more than the job room the city's own
//              workers left empty on the last traffic pass (city-wide: every
//              job door's room, less the local job trips).
//   BY RAIL    (Option C.) Rail goes first: it takes no road. Commuters share
//              the rail point's room (`connections.rail.visitors`) with the
//              tourists and day-trippers, who come first, and ride in from
//              the point's track like them, getting off at whichever station
//              suits them. So they are riders: the transit view and the
//              stations count them. They pay no fare, as rail visitors.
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
//              industry demand), but the counted outsiders never outnumber
//              the local workers. Housing demand is left alone (owner
//              2026-11-30: joining the region is a boost).
//
// Which points are road entries: open highway points (`perEntry` each), and
// open, joined freeway points (`perFreeway` each, FREEWAY_DESIGN.md §8). A
// freeway point's commuters start on the freeway over the lead tile of the pair
// on its mouth, and its room is measured along the freeway and through the piece
// that lets them off (a ramp, a diamond), so they never jam the way in themselves.
//
// Worked out from the last traffic pass, once per pass (TrafficData.version),
// so every call within one pass gives the same answer. Nothing is saved: a
// loaded city has no commuters until its first traffic pass has run.

import type { World } from './World';
import { BALANCE } from '../data/balance';
import { addTripProvider, roadCapacity, trafficVolume, freewayCapacity, freewayNode, ON_FREEWAY, FREEWAY_SLOT, type TrafficData } from './TrafficData';
import { openHighways, openFreeways, freewayEntryLead, type Connection } from './connections';
import { freewayPieces, freewayPieceNumbers } from './freewayPieces';

import { openRails } from './connectionRail';
import { visitorsArrivingAt } from './connectionTraffic';
import { RAIL_GROUND, ROAD_NONE } from './constants';
import { isLimitedAccess } from './roadRules';

const C = () => BALANCE.connections.commuters;

/** The open points commuters can drive in by. Highway points today; freeway points when they exist. */
export function roadEntries(world: World): readonly Connection[] {
  return openHighways(world);
}

export interface Commuters {
  /** Commuters a tick arriving at each road entry point's tile. */
  byRoad: Map<number, number>;
  /** Commuters a tick riding in at each rail point's tile. */
  byRail: Map<number, number>;
  /** Commuters a tick driving in at each open freeway point, by the point's tile (they start at its lead tile). */
  byFreeway: Map<number, number>;
  /** All commuters a tick. */
  total: number;
  /** Job room the local workers left empty on the last pass (trips a tick). */
  emptyJobs: number;
  /** Local job trips a tick on the last pass. */
  localWorkers: number;
}

const NONE: Commuters = { byRoad: new Map(), byRail: new Map(), byFreeway: new Map(), total: 0, emptyJobs: 0, localWorkers: 0 };
const cache = new WeakMap<World, { data: TrafficData; version: number; tuning: string; out: Commuters }>();

/** The commuters this traffic pass carries, decided from the last one. */
export function commuters(world: World): Commuters {
  const data = world.traffic;
  const cfg = C();
  if (!data || !(cfg.perEntry > 0 || cfg.rail > 0 || cfg.perFreeway > 0)) return NONE;
  const tuning = `${cfg.perEntry},${cfg.rail},${cfg.perFreeway},${cfg.workerWeight},${cfg.entryLoadMax},${BALANCE.connections.rail.visitors}`;
  const had = cache.get(world);
  if (had && had.data === data && had.version === data.version && had.tuning === tuning) return had.out;
  const out = decide(world, data, had?.out ?? NONE);
  cache.set(world, { data, version: data.version, tuning, out });
  return out;
}

function decide(world: World, data: TrafficData, prev: Commuters): Commuters {
  const entries = C().perEntry > 0 ? roadEntries(world) : [];
  const rails = C().rail > 0 ? openRails(world) : [];
  const freeways = C().perFreeway > 0 ? openFreeways(world) : [];
  if (entries.length === 0 && rails.length === 0 && freeways.length === 0) return NONE;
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
  const byRoad = new Map<number, number>(), byRail = new Map<number, number>(), byFreeway = new Map<number, number>();
  let total = 0;
  // By rail first: no road to jam. Each point's room left after the visitors it brings.
  for (const c of rails) {
    if (left <= 0) break;
    const room = Math.floor(Math.max(0, BALANCE.connections.rail.visitors) - visitorsArrivingAt(world, c));
    const n = Math.min(cfg.rail, left, room);
    if (n <= 0) continue;
    byRail.set(c.tile, n);
    total += n;
    left -= n;
  }
  // Then by freeway, built for it, before the highway points.
  if (freeways.length > 0) {
    const pieces = new Map(freewayPieces(world).map((p) => [p.anchor, p.kind]));
    for (const c of freeways) {
      if (left <= 0) break;
      const lead = freewayEntryLead(world, c);
      const n = Math.min(cfg.perFreeway, left, freewayEntryRoom(world, data, lead, pieces, prev.byFreeway.get(c.tile) ?? 0));
      if (n <= 0) continue;
      byFreeway.set(c.tile, n);
      total += n;
      left -= n;
    }
  }
  for (const c of entries) {
    if (left <= 0) break;
    const n = Math.min(cfg.perEntry, left, entryRoom(world, data, c.tile, prev.byRoad.get(c.tile) ?? 0));
    if (n <= 0) continue;
    byRoad.set(c.tile, n);
    total += n;
    left -= n;
  }
  return { byRoad, byRail, byFreeway, total, emptyJobs, localWorkers };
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

/**
 * As entryRoom, for a freeway point whose pair's lead tile is `lead`: along the freeway (its capacity), through
 * the piece that lets them off (that piece's capacity: `pieces` maps anchor tile → kind), then any highway, up to
 * and including the first city road.
 */
function freewayEntryRoom(world: World, data: TrafficData, lead: number, pieces: ReadonlyMap<number, number>, own: number): number {
  const field = data.jobs.field, roadClass = world.layers.roadClass, tiles = data.tiles;
  const maxLoad = C().entryLoadMax, deck = FREEWAY_SLOT * tiles;
  let room = Infinity;
  for (let node = freewayNode(data, lead), steps = 0; node >= 0 && steps < tiles; node = field.parent[node], steps++) {
    const base = Math.max(0, trafficVolume(data, node) - own);
    if (node >= deck) {
      const kind = pieces.get(node - deck);
      room = Math.min(room, (kind !== undefined ? freewayPieceNumbers(kind).capacity : freewayCapacity()) * maxLoad - base);
      continue;
    }
    if (node >= tiles) break;          // track: not a way cars come in
    const rc = roadClass[node];
    if (rc === ROAD_NONE) break;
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

// Commuters start at their entry point's tile as job trips: on the road, or on a rail point's track.
addTripProvider((world, market, add) => {
  if (market !== 'jobs') return;
  const c = commuters(world);
  for (const [tile, n] of c.byRoad) add(tile, n);
  for (const [tile, n] of c.byRail) add(tile, n, RAIL_GROUND);
  for (const [tile, n] of c.byFreeway) {
    const p = world.connections.find((k) => k.tile === tile && k.kind === 'freeway');
    const lead = p ? freewayEntryLead(world, p) : -1;
    if (lead >= 0) add(lead, n, ON_FREEWAY);
  }
});
