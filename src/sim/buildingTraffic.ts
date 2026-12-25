// How buildings join the traffic system: BALANCE.transit.buildings has a row
// per building kind saying what it does in each market (see
// BuildingTrafficRow in data/balance.ts):
//
//   takes          It is a destination: its access roads become doors, like a
//                  zone's (people working at a school, visitors to a landmark).
//   sends          It is an origin: trips start from its access roads
//                  (arrivals at an airport looking for shops or jobs).
//   incomePerTrip  The city earns this for every trip it takes.
//   demandMult     City-wide growth demand is multiplied while one of the
//                  kind stands with a road to it.
//
// A building's access roads are the streets and avenues touching its
// footprint (World.buildingAccessRoads); what it takes or sends is shared
// evenly between them, so a long building on one road has a door at every
// tile of that road it touches. A building with no access road does nothing.
// A landmark takes and sends at its occupancy (sim/landmarkCapacity.ts); every
// other building at its full row.
//
// A new building needs only a row in the table. The seaport is the exception:
// its trade depends on open water, so it has its own rules (sim/seaport.ts).
//
// Numbers are read live. Everything here is derived from the map and the last
// traffic pass: nothing is saved.

import type { World, BuildingEntity } from './World';
import { BALANCE, type BuildingTrafficRow } from '../data/balance';
import { landmarkTrafficRows, landmarkOccupancy } from './landmarkCapacity';
import { isLandmarkKind } from './landmarks';
import { MARKET_DEFS, addDoorProvider, addTripProvider, marketWeight, roadCapacity, type MarketKey } from './TrafficData';

// The landmarks' rows are worked out from their capacity (sim/landmarkCapacity.ts), not listed in the table.
const table = (): Record<number, BuildingTrafficRow> => ({ ...BALANCE.transit.buildings, ...landmarkTrafficRows() });

const roadCache = new WeakMap<World, { edits: number; byAnchor: Map<number, number[]> }>();

/** The building's access roads, remembered until the map next changes. */
function accessRoads(world: World, b: BuildingEntity): number[] {
  let cached = roadCache.get(world);
  if (!cached || cached.edits !== world.grid.edits) { cached = { edits: world.grid.edits, byAnchor: new Map() }; roadCache.set(world, cached); }
  const anchor = b.ty * world.grid.width + b.tx;
  let roads = cached.byAnchor.get(anchor);
  if (!roads) { roads = world.buildingAccessRoads(b.tx, b.ty); cached.byAnchor.set(anchor, roads); }
  return roads;
}

/** Call `fn` for every building whose kind has a row, that a street or avenue reaches and that is running, with the share of its row it runs at (a landmark's occupancy; 1 for the rest). */
function eachConnected(world: World, fn: (row: BuildingTrafficRow, roads: number[], scale: number, kind: number) => void): void {
  const rows = table();
  for (const b of world.buildings) {
    const row = rows[b.kind];
    if (!row) continue;
    const roads = accessRoads(world, b);
    if (roads.length === 0) continue;
    const scale = landmarkOccupancy(world, b);
    if (scale > 0) fn(row, roads, scale, b.kind);
  }
}

/** The markets a landmark pulls trips in (BALANCE.landmarks.pull) and is limited at its doors in (doorLimit). */
const pulls = (market: MarketKey): boolean => market === 'jobs' || market === 'shopping';

/**
 * The room at each of a building's doors for `room` trips of `market`: an even share each. A landmark's jobs and
 * shops take no more at a door than BALANCE.landmarks.doorLimit × what the road there carries (a street 20, an
 * avenue 80), so a full landmark cannot ask more of its roads than any road the player can build would carry
 * (owner's city 2026-12-24: the Office Tower's 900 trips over 6 avenue doors was 150 a door). 0 = no limit.
 */
function doorRooms(world: World, roads: readonly number[], room: number, kind: number, market: MarketKey): number[] {
  const share = room / roads.length;
  const limit = BALANCE.landmarks.doorLimit;
  if (!(limit > 0) || !pulls(market) || !isLandmarkKind(kind)) return roads.map(() => share);
  const roadClass = world.layers.roadClass;   // a row's room is in road units already (TrafficData servedAtDoors)
  return roads.map((ri) => Math.min(share, limit * roadCapacity(roadClass[ri])));
}

/** The trips of a market's last pass that came to a building's doors, given the room it has at each (doorRooms). */
function servedAt(roads: readonly number[], rooms: readonly number[], field: { doorLoad: Float32Array; doorCap: Float32Array } | undefined): number {
  if (!field) return 0;
  let trips = 0;
  for (let k = 0; k < roads.length; k++) {
    const cap = field.doorCap[roads[k]];
    if (!(cap > 0) || !(rooms[k] > 0)) continue;
    // A door may be shared (two buildings on one road, or one beside a zone): take this building's part of it.
    trips += Math.min(field.doorLoad[roads[k]], cap) * Math.min(1, rooms[k] / cap);
  }
  return trips;
}

/** Whether any row has a number above 0 under `part`: lets a pass with nothing to do skip the buildings. */
function anyRow(part: 'takes' | 'sends' | 'incomePerTrip', market?: MarketKey): boolean {
  const rows = table();
  for (const kind in rows) {
    const amounts = rows[kind][part];
    if (!amounts) continue;
    if (market !== undefined) { if (amounts[market]! > 0) return true; continue; }
    for (const k in amounts) if (amounts[k as MarketKey]! > 0) return true;
  }
  return false;
}

addDoorProvider((world, market, add) => {
  if (!anyRow('takes', market)) return;
  // A landmark's jobs and shops pull from further than a zone's (BALANCE.landmarks.pull, in street tiles; 0 = off).
  const pull = pulls(market) ? BALANCE.landmarks.pull : 0;
  eachConnected(world, (row, roads, scale, kind) => {
    const capacity = row.takes?.[market];
    if (!(capacity! > 0)) return;
    const head = pull > 0 && isLandmarkKind(kind) ? pull : 0;
    const rooms = doorRooms(world, roads, capacity! * scale, kind, market);
    for (let k = 0; k < roads.length; k++) add(roads[k], rooms[k], 0, head);
  });
});

addTripProvider((world, market, add) => {
  if (!anyRow('sends', market)) return;
  eachConnected(world, (row, roads, scale) => {
    const trips = row.sends?.[market];
    if (!(trips! > 0)) return;
    for (const ri of roads) add(ri, trips! * scale / roads.length);
  });
});

/**
 * Money per tick the city's buildings earn from the trips they take
 * (incomePerTrip, for each trip they have room for), from the last traffic
 * pass. 0 with no such building or no traffic pass yet.
 */
export function buildingTripIncome(world: World): number {
  const traffic = world.traffic;
  if (!traffic || !anyRow('incomePerTrip')) return 0;
  let income = 0;
  eachConnected(world, (row, roads, scale, kind) => {
    if (!row.incomePerTrip || !row.takes) return;
    for (const def of MARKET_DEFS) {
      const perTrip = row.incomePerTrip[def.key], capacity = row.takes[def.key];
      if (!(perTrip! > 0) || !(capacity! > 0)) continue;
      income += servedAt(roads, doorRooms(world, roads, capacity! * scale, kind, def.key), traffic[def.key].field) / marketWeight(def) * perTrip!;
    }
  });
  return income;
}

/**
 * What growth demand for a zone type is multiplied by: the demandMult of
 * every building kind that stands with a road to it, each kind counted once
 * however many of it there are. 1 with no such building.
 */
export function buildingDemandMult(world: World, zone: 'R' | 'C' | 'I'): number {
  const rows = table();
  let any = false;
  for (const kind in rows) { const m = rows[kind].demandMult?.[zone]; if (m !== undefined && m !== 1) { any = true; break; } }
  if (!any) return 1;
  let mult = 1;
  const counted = new Set<BuildingTrafficRow>();
  eachConnected(world, (row) => {
    const m = row.demandMult?.[zone];
    if (m === undefined || counted.has(row)) return;
    counted.add(row);
    mult *= m;
  });
  return mult;
}

/** What one building is doing in traffic, from the last pass. Trips are per tick. */
export interface BuildingTrips {
  /** Whether a street or avenue reaches it. */
  connected: boolean;
  /** Per market it takes trips in: the trips arriving that it has room for, and the most it can take. */
  takes: { market: MarketKey; trips: number; capacity: number }[];
  /** Per market it sends trips in: the trips it puts on the road (0 while no road reaches it). */
  sends: { market: MarketKey; trips: number }[];
  /** Money its trips earn per tick. */
  income: number;
}

/** What the building at (tx, ty) (any of its tiles) is doing in traffic, or null if its kind has no row. */
export function buildingTripsAt(world: World, tx: number, ty: number): BuildingTrips | null {
  const b = world.buildingAt(tx, ty);
  const row = b ? table()[b.kind] : undefined;
  if (!b || !row) return null;
  const roads = accessRoads(world, b);
  const out: BuildingTrips = { connected: roads.length > 0, takes: [], sends: [], income: 0 };
  const scale = landmarkOccupancy(world, b);
  for (const def of MARKET_DEFS) {
    const capacity = row.takes?.[def.key];
    if (capacity! > 0) {
      // Its room is what its doors can take (doorRooms: a landmark's jobs and shops are limited by the roads at them).
      const rooms = roads.length > 0 ? doorRooms(world, roads, capacity! * scale, b.kind, def.key) : [];
      let room = capacity! * scale;
      if (rooms.length > 0) { room = 0; for (const r of rooms) room += r; }
      const trips = room > 0 ? servedAt(roads, rooms, world.traffic?.[def.key].field) / marketWeight(def) : 0;
      out.takes.push({ market: def.key, trips, capacity: room });
      const perTrip = row.incomePerTrip?.[def.key];
      if (perTrip! > 0) out.income += trips * perTrip!;
    }
    const sent = row.sends?.[def.key];
    if (sent! > 0) out.sends.push({ market: def.key, trips: roads.length > 0 ? sent! * scale : 0 });
  }
  return out;
}
