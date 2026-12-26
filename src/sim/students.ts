// Students in traffic (owner 2026-12-07, TODO dd option B). PROTOTYPE: on only with ?debug=true
// (BALANCE.students.enabled, set in main.ts), like the road hierarchy. Off, nothing here adds anything:
// both markets hold nothing and cost nothing, and education is as before.
//
//   SCHOOLS     The `students` market: every home sends `perLevel` trips a level weight to the nearest
//               school (its access roads are the doors, `schoolSeats` room between them). The market is
//               limited, so a full school's students go on to the next school with room, and what still
//               does not fit stays home. A school still takes its 1 job trip (BALANCE.transit.buildings).
//   UNIVERSITY  The `campus` market: every home sends `campusPerLevel` trips a level weight to the
//               university, from anywhere in the city (no reach). Students from outside fill the room
//               the city's own leave (`campusSeats`), as commuters fill empty jobs: by each open rail
//               point first, then each open freeway point, then each open highway point, up to `regional`
//               a point. That is their own allowance, on top of the point's visitors and commuters (on
//               fullcity those already fill a rail point's room, 113 + 87 of 200), so rail and freeways
//               get another job; the track and the roads in carry them, and slow when full, as anyone.
//   THE HOOK    A home's students take the travel time on the students map (jams and trains
//               included; the campus map too while a university runs, whichever is quicker). From
//               `lateAt` street tiles some miss the start of school, and at `lostAt` all of them do.
//               The share late holds the home's education below full: at most `maxLoss` below
//               (EducationSystem). So a jammed district loses some education, never all, and gets
//               it back once a second school or a better road brings the time down. A full school
//               with no other in reach is the seat rule already (sim/serviceCapacity.ts): those
//               homes have no school coverage at all.
//
// Everything is worked out from the last traffic pass and the map: nothing is saved.

import type { World, BuildingEntity } from './World';
import { BALANCE } from '../data/balance';
import { BUILDING_SCHOOL, BUILDING_UNIVERSITY, RAIL_GROUND, ZONE_R } from './constants';
import { MARKET_DEFS, addDoorProvider, addTripProvider, bestAccessRoad, marketWeight, servedAtDoors, ON_FREEWAY, type MarketKey, type TrafficData, trafficHeld } from './TrafficData';
import { openHighways, openFreeways, freewayEntryLead } from './connections';
import { openRails } from './connectionRail';

const S = () => BALANCE.students;

/** Whether students are in traffic (the prototype is switched on). */
export function studentsOn(): boolean {
  return S().enabled === true;
}

const roadCache = new WeakMap<World, { edits: number; byAnchor: Map<number, number[]> }>();

function accessRoads(world: World, b: BuildingEntity): number[] {
  let cached = roadCache.get(world);
  if (!cached || cached.edits !== world.grid.edits) { cached = { edits: world.grid.edits, byAnchor: new Map() }; roadCache.set(world, cached); }
  const anchor = b.ty * world.grid.width + b.tx;
  let roads = cached.byAnchor.get(anchor);
  if (!roads) { roads = world.buildingAccessRoads(b.tx, b.ty); cached.byAnchor.set(anchor, roads); }
  return roads;
}

/** Students a `kind` building takes: a school's or the university's seats, 0 for anything else. */
export function studentSeats(kind: number): number {
  if (kind === BUILDING_SCHOOL) return Math.max(0, S().schoolSeats);
  if (kind === BUILDING_UNIVERSITY) return Math.max(0, S().campusSeats);
  return 0;
}

/** Road units per student in `market` (a university student takes up less road than a car). Door room and volumes are in road units. */
function weightOf(market: MarketKey): number {
  const def = MARKET_DEFS.find((m) => m.key === market);
  return def ? marketWeight(def) : 1;
}

addDoorProvider((world, market, add) => {
  if (!studentsOn() || (market !== 'students' && market !== 'campus')) return;
  const kind = market === 'students' ? BUILDING_SCHOOL : BUILDING_UNIVERSITY;
  const seats = studentSeats(kind) * weightOf(market);
  if (!(seats > 0)) return;
  for (const b of world.buildings) {
    if (b.kind !== kind) continue;
    const roads = accessRoads(world, b);
    for (const ri of roads) add(ri, seats / roads.length);
  }
});

// ── Students from outside ───────────────────────────────────────────────────

export interface RegionalStudents {
  byRail: Map<number, number>;
  byFreeway: Map<number, number>;
  byRoad: Map<number, number>;
  total: number;
  /** The university's room the city's own students left on the last pass. */
  room: number;
}

const NONE: RegionalStudents = { byRail: new Map(), byFreeway: new Map(), byRoad: new Map(), total: 0, room: 0 };
const regionalCache = new WeakMap<World, { data: TrafficData; version: number; tuning: string; out: RegionalStudents }>();

/** The students from outside this traffic pass carries, decided from the last one. */
export function regionalStudents(world: World): RegionalStudents {
  const data = world.traffic;
  const cfg = S();
  if (!data || !studentsOn()) return NONE;
  const tuning = `${cfg.campusSeats},${cfg.regional.rail},${cfg.regional.perFreeway},${cfg.regional.perEntry},${cfg.campusWeight}`;
  const had = regionalCache.get(world);
  if (had && had.data === data && had.version === data.version && had.tuning === tuning) return had.out;
  const out = decideRegional(world, data, had?.out ?? NONE);
  regionalCache.set(world, { data, version: data.version, tuning, out });
  return out;
}

function decideRegional(world: World, data: TrafficData, prev: RegionalStudents): RegionalStudents {
  const field = data.campus.field, weight = weightOf('campus');
  let seats = 0;
  for (let q = 0; q < field.count; q++) { const cap = field.doorCap[field.order[q]]; if (cap > 0) seats += cap / weight; }
  if (!(seats > 0)) return NONE;
  const local = Math.max(0, field.demand / weight - prev.total);
  const room = Math.max(0, seats - local);
  let left = Math.floor(room);
  const cfg = S().regional;
  const byRail = new Map<number, number>(), byFreeway = new Map<number, number>(), byRoad = new Map<number, number>();
  let total = 0;
  const take = (map: Map<number, number>, tile: number, n: number): void => {
    n = Math.floor(Math.min(n, left));
    if (n <= 0) return;
    map.set(tile, n); total += n; left -= n;
  };
  if (cfg.rail > 0) for (const c of openRails(world)) { if (left <= 0) break; take(byRail, c.tile, cfg.rail); }
  if (cfg.perFreeway > 0) for (const c of openFreeways(world)) { if (left <= 0) break; take(byFreeway, c.tile, cfg.perFreeway); }
  if (cfg.perEntry > 0) for (const c of openHighways(world)) { if (left <= 0) break; take(byRoad, c.tile, cfg.perEntry); }
  return { byRail, byFreeway, byRoad, total, room };
}

addTripProvider((world, market, add) => {
  if (market !== 'campus' || !studentsOn()) return;
  const r = regionalStudents(world);
  if (r.total <= 0) return;
  for (const [tile, n] of r.byRail) add(tile, n, RAIL_GROUND);
  for (const [tile, n] of r.byRoad) add(tile, n);
  for (const [tile, n] of r.byFreeway) {
    const p = world.connections.find((k) => k.tile === tile && k.kind === 'freeway');
    const lead = p ? freewayEntryLead(world, p) : -1;
    if (lead >= 0) add(lead, n, ON_FREEWAY);
  }
});

// ── The hook: late students ─────────────────────────────────────────────────

/** The share (0–1) of a home's students who miss the start of school, from their travel time. */
export function lateShare(time: number): number {
  const { lateAt, lostAt } = S();
  if (!(time < Infinity)) return 1;
  if (time <= lateAt) return 0;
  return Math.min(1, (time - lateAt) / Math.max(1e-6, lostAt - lateAt));
}

/** A home's students' travel time to school, from the last traffic pass (Infinity: no way to any). */
export function studentTime(world: World, i: number): number {
  const d = world.traffic;
  if (!d) return Infinity;
  const road = bestAccessRoad(world, i, d.students.field);
  let time = road >= 0 ? d.students.field.dist[road] : Infinity;
  if (d.campus.field.count > 0) {
    const r2 = bestAccessRoad(world, i, d.campus.field);
    if (r2 >= 0 && d.campus.field.dist[r2] < time) time = d.campus.field.dist[r2];
  }
  return time;
}

const lateCache = new WeakMap<World, { data: TrafficData; version: number; tuning: string; late: Uint8Array }>();

/**
 * Per tile, the share of a home's students who are late, 0–255, from the last traffic pass; null while
 * students are off or no pass has run (then education is as before). Only homes with school coverage
 * have a value: the rest have no school to be late for.
 */
export function lateStudents(world: World): Uint8Array | null {
  if (trafficHeld(world)) return null;   // a marathon: students held up by the course aren't marked late
  const d = world.traffic;
  if (!studentsOn() || !d || d.students.field.count === 0) return null;
  const cfg = S();
  const tuning = `${cfg.lateAt},${cfg.lostAt}`;
  const had = lateCache.get(world);
  if (had && had.data === d && had.version === d.version && had.tuning === tuning && had.late.length === d.tiles) return had.late;
  const late = had && had.late.length === d.tiles ? had.late : new Uint8Array(d.tiles);
  late.fill(0);
  const { zone, school } = world.layers;
  const { zoned, zonedCount } = world.index;
  for (let q = 0; q < zonedCount; q++) {
    const i = zoned[q];
    if (zone[i] !== ZONE_R || school[i] !== 1) continue;
    late[i] = Math.round(255 * lateShare(studentTime(world, i)));
  }
  lateCache.set(world, { data: d, version: d.version, tuning, late });
  return late;
}

/** The education a home with school coverage can reach: full, less `maxLoss` × the share of its students late. */
export function educationCap(late: number): number {
  return Math.round(255 * (1 - Math.max(0, Math.min(1, S().maxLoss)) * late / 255));
}

// ── Inspect (debug) ─────────────────────────────────────────────────────────

/** A school's or the university's students on the last pass: arriving (up to its room), and its seats. */
export function studentsAt(world: World, tx: number, ty: number): { arriving: number; seats: number; university: boolean } | null {
  if (!studentsOn()) return null;
  const b = world.buildingAt(tx, ty);
  if (!b) return null;
  const seats = studentSeats(b.kind);
  if (!(seats > 0)) return null;
  const university = b.kind === BUILDING_UNIVERSITY;
  const field = university ? world.traffic?.campus.field : world.traffic?.students.field;
  const w = weightOf(university ? 'campus' : 'students');
  return { arriving: servedAtDoors(accessRoads(world, b), field, seats * w) / w, seats, university };
}

/** Students living on home tile `i` who miss the start of school (a whole number for Inspect), and their travel time. */
export function lateAtHome(world: World, i: number): { late: number; time: number } | null {
  const late = lateStudents(world);
  if (!late || late[i] === 0) return null;
  const residents = BALANCE.growth.popPerLevel[world.layers.devLevel[i]] ?? 0;
  return { late: Math.max(1, Math.round(residents * S().share * late[i] / 255)), time: studentTime(world, i) };
}
