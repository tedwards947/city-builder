// What a landmark's capacity does (sim/landmarks.ts; BALANCE.landmarks.kinds[kind].capacity). A landmark works
// while a street or avenue touches it; one with no road does nothing (as every building in traffic).
//
// Its capacity is turned into LEVELS, the unit the city's zones are counted in (a level-3 home tile is 3 levels
// and houses popPerLevel[3] residents), so a landmark joins the same sums as zoned land:
//
//   residents   homes: residents ÷ (residents a level)                       → R levels
//   jobs        work for that many residents: × demand.jobsPerResident       → C levels (zone C) or I levels (zone I)
//   shoppers    shopping for that many residents: ÷ demand.residentsPerCommerce → C levels
//
// and from the levels, as a zone tile of that many levels would:
//   - population (residents) and tax (EconomySystem), at the land value under it;
//   - growth demand (LandValueSystem): its homes are residents looking for work and shops, its jobs and shops
//     are capacity the city no longer has to zone;
//   - traffic (sim/buildingTraffic.ts reads landmarkTrafficRows): its residents set out to shop and to work
//     from its roads, and its jobs and shops are doors there. So a big one is a traffic magnet.
//   visitors    trips from the homes of the city that it draws (the `visitors` market, as the airport's
//               passengers), each paying landmarks.visitorIncome: visitors ÷ landmarks.visitorsPerTrip a tick.
//   exportsMult multiplies the trucks industry sends to export, while it works (the logistics hub).
//
//   utilities   it draws power, water and sewage as that many levels of zoned land do (landmarkUtilityLevels),
//               and so is in the per-unit running cost of the utilities.
//
// NEEDS AND OCCUPANCY (owner 2026-12-12: "behave very similar to real residences and shops"). A landmark is
// judged on its footprint as a merged lot is on its tiles: a need is met if any tile has it (pollution: the
// worst tile). The needs are the ones a lot of its zone grows on (sim/systems/ZoneGrowthSystem.ts):
//   BASIC   a street or avenue, power, water. A lot without them never develops: the landmark stands EMPTY (0).
//   UPPER   sewage and service cover (every zone); a school and a hospital in reach (R); pollution under the
//           growth threshold and police cover (R and C). A lot short of one is held at level 2, so the landmark
//           runs at a level-2 lot's share of a full one (levelWeight(2) ÷ levelWeight(maxLevel): 2/3).
//   All met: full capacity. Landmark tiles are not zoned, so they carry no crime, education or sickness of
//   their own: police, school and hospital cover stand for them (what lowers those on a lot).
//   SEATS: a residential landmark takes seats at schools, hospitals and police and fire stations as homes do,
//   split over the buildings around it (sim/landmarkSeats.ts). Its police, school and hospital needs are met
//   when every resident has a place, as a home's are when it is seated; until ServiceSystem has seated the city
//   once, reach alone decides. It asks for seats for its whole capacity once it has a road, power and water.
// The occupancy scales everything above: residents, tax, demand, traffic and the utilities it draws.
//
//   running cost   its residents (× occupancy) are in the services' per-resident running cost
//                  (sim/runningCost.ts headcountCost): for a kind with seats, the share that has a place;
//                  for the rest, all of them if the kind's cover reaches its footprint.
//
// Every number is read live; nothing is saved.

import type { World, BuildingEntity } from './World';
import { BALANCE, type BuildingTrafficRow, type LandmarkRow } from '../data/balance';
import { levelWeight } from './lots';
import { footprintTiles } from './buildingShapes';
import { setMarketScale } from './TrafficData';
import { landmarkRow, isLandmarkKind } from './landmarks';
import { ZONE_R, ZONE_C, ZONE_I, BUILDING_POLICE, BUILDING_FIRE, BUILDING_SCHOOL, BUILDING_HOSPITAL } from './constants';
import { landmarkSeats, type SeatGroup } from './landmarkSeats';

/** Residents one level of homes stands for (a level-3 tile's, per level). */
function residentsPerLevel(): number {
  const w = levelWeight(3);
  return w > 0 ? (BALANCE.growth.popPerLevel[3] ?? 0) / w : 0;
}

/** A landmark row's capacity as levels of homes, of jobs and of shops. */
export function landmarkLevels(row: LandmarkRow): { homes: number; jobs: number; shops: number } {
  const per = residentsPerLevel();
  if (!(per > 0)) return { homes: 0, jobs: 0, shops: 0 };
  const c = row.capacity;
  return {
    homes: Math.max(0, c.residents ?? 0) / per,
    jobs: Math.max(0, c.jobs ?? 0) / per * BALANCE.demand.jobsPerResident,
    shops: Math.max(0, c.shoppers ?? 0) / per / Math.max(1e-9, BALANCE.demand.residentsPerCommerce),
  };
}

/** Whether the landmark has a street or avenue to it: it works. */
export function landmarkWorking(world: World, b: BuildingEntity): boolean {
  return world.buildingAccessRoads(b.tx, b.ty).length > 0;
}

/** A need of a landmark's (see the top of the file): whether it is met, and whether it is a BASIC one. */
export type LandmarkNeedKey = 'road' | 'power' | 'water' | 'sewage' | 'services' | 'school' | 'hospital' | 'pollution' | 'police';
export interface LandmarkNeeds {
  /** The needs its zone has, in this order, each met or not. */
  needs: { key: LandmarkNeedKey; met: boolean; basic: boolean }[];
  /** 0 (a basic need unmet), a level-2 lot's share (an upper one unmet) or 1. */
  occupancy: number;
  /** Shown, not needs: fire cover, the worst pollution and the mean land value on its footprint. */
  fire: boolean; pollution: number; landValue: number;
  /** Per kind with seats (police, fire, school, hospital), its residents with a place: empty until the city is seated, or with no residents. */
  seats: { kind: number; seated: number; residents: number }[];
}

/** The kinds a landmark's residents take seats at (each only while it has a capacity: landmarkSeats says). */
const SEAT_KINDS = [BUILDING_POLICE, BUILDING_FIRE, BUILDING_SCHOOL, BUILDING_HOSPITAL] as const;

/** Whether a landmark has the BASIC needs (a street or avenue, power, water) on its footprint. */
function basicNeedsMet(world: World, b: BuildingEntity, tiles: readonly number[]): boolean {
  if (!landmarkWorking(world, b)) return false;
  const L = world.layers;
  let power = false, water = false;
  for (const i of tiles) { power ||= L.power[i] !== 0; water ||= L.water[i] !== 0; }
  return power && water;
}

/**
 * The residential landmarks as seating groups (sim/landmarkSeats.ts): those with the basic needs, asking for
 * a place for their whole capacity. Empty for a city with none (the usual case: the seating is as before).
 */
export function landmarkSeatGroups(world: World): SeatGroup[] {
  let out: SeatGroup[] | null = null;
  const { width, height } = world.grid;
  for (const b of world.buildings) {
    const row = landmarkRow(b.kind);
    const residents = row ? Math.max(0, row.capacity.residents ?? 0) : 0;
    if (residents <= 0) continue;
    const tiles = footprintTiles(width, height, b.tx, b.ty, b.kind, b.rot ?? 0) ?? [];
    if (basicNeedsMet(world, b, tiles)) (out ??= []).push({ anchor: b.ty * width + b.tx, tiles, residents });
  }
  return out ?? NO_GROUPS;
}
const NO_GROUPS: SeatGroup[] = [];

/** The share of landmark `b`'s residents with a place at a `kind` building, or null when reach decides (see the top). */
export function landmarkSeatShare(world: World, b: BuildingEntity, kind: number): number | null {
  const s = landmarkSeats(world, b.ty * world.grid.width + b.tx, kind);
  return s ? s.seated / s.residents : null;
}

/** The share of a full landmark that runs with an upper need unmet: a level-2 lot's against a full one. */
export function landmarkPartialOccupancy(): number {
  const full = levelWeight(BALANCE.growth.maxLevel);
  return full > 0 ? levelWeight(2) / full : 0;
}

/** What landmark `b` has of its needs, and the occupancy that gives (see the top of the file). */
export function landmarkNeeds(
  world: World, b: BuildingEntity, row: LandmarkRow = landmarkRow(b.kind)!,
  seatsOf: (kind: number) => { seated: number; residents: number } | null = (kind) => landmarkSeats(world, b.ty * world.grid.width + b.tx, kind),
): LandmarkNeeds {
  const L = world.layers, { width, height } = world.grid;
  const tiles = footprintTiles(width, height, b.tx, b.ty, b.kind, b.rot ?? 0) ?? [];
  let power = false, water = false, sewage = false, services = false, school = false, hospital = false, police = false, fire = false;
  let pollution = 0, lv = 0;
  for (const i of tiles) {
    power ||= L.power[i] !== 0; water ||= L.water[i] !== 0; sewage ||= L.sewage[i] !== 0; services ||= L.services[i] !== 0;
    school ||= L.school[i] !== 0; hospital ||= L.hospital[i] !== 0; police ||= L.police[i] !== 0; fire ||= L.fireStation[i] !== 0;
    if (L.pollution[i] > pollution) pollution = L.pollution[i];
    lv += L.landValue[i];
  }
  // A kind with seats: every resident has a place; otherwise (no seating yet, no residents) reach.
  const seats: LandmarkNeeds['seats'] = [];
  for (const kind of SEAT_KINDS) { const s = seatsOf(kind); if (s) seats.push({ kind, ...s }); }
  const seated = (kind: number, reach: boolean) => { const s = seats.find((x) => x.kind === kind); return s ? s.seated >= s.residents - 1e-6 : reach; };
  school = seated(BUILDING_SCHOOL, school); hospital = seated(BUILDING_HOSPITAL, hospital); police = seated(BUILDING_POLICE, police); fire = seated(BUILDING_FIRE, fire);
  const zone = row.zone === 'R' ? ZONE_R : row.zone === 'C' ? ZONE_C : ZONE_I;
  const needs: LandmarkNeeds['needs'] = [
    { key: 'road', met: landmarkWorking(world, b), basic: true },
    { key: 'power', met: power, basic: true },
    { key: 'water', met: water, basic: true },
    { key: 'sewage', met: sewage, basic: false },
    { key: 'services', met: services, basic: false },
  ];
  if (zone === ZONE_R) needs.push({ key: 'school', met: school, basic: false }, { key: 'hospital', met: hospital, basic: false });
  if (zone !== ZONE_I) needs.push({ key: 'pollution', met: pollution <= BALANCE.pollution.growthThreshold, basic: false }, { key: 'police', met: police, basic: false });
  const occupancy = needs.some((n) => n.basic && !n.met) ? 0 : needs.some((n) => !n.met) ? landmarkPartialOccupancy() : 1;
  return { needs, occupancy, fire, pollution, landValue: tiles.length > 0 ? Math.round(lv / tiles.length) : 0, seats };
}

/** The share of its capacity landmark `b` runs at now (0–1). 1 for any building that is not a landmark. */
export function landmarkOccupancy(world: World, b: BuildingEntity): number {
  const row = landmarkRow(b.kind);
  return row ? landmarkNeeds(world, b, row).occupancy : 1;
}

/** The landmarks of the city that are running (occupancy above 0), with their rows and occupancy. Empty for a city with none (the usual case: no cost). */
function working(world: World): { b: BuildingEntity; row: LandmarkRow; occ: number }[] {
  let out: { b: BuildingEntity; row: LandmarkRow; occ: number }[] | null = null;
  for (const b of world.buildings) {
    if (!isLandmarkKind(b.kind)) continue;
    const row = landmarkRow(b.kind)!;
    const occ = landmarkNeeds(world, b, row).occupancy;
    if (occ > 0) (out ??= []).push({ b, row, occ });
  }
  return out ?? NONE;
}
const NONE: { b: BuildingEntity; row: LandmarkRow; occ: number }[] = [];

/** Residents living in the city's working landmarks (each at its occupancy). */
export function landmarkResidents(world: World): number {
  let n = 0;
  for (const { row, occ } of working(world)) n += Math.round(Math.max(0, row.capacity.residents ?? 0) * occ);
  return n;
}

/**
 * Each working landmark's residents (at its occupancy), the tiles of its footprint, and per seat kind the share
 * of them with a place (null where reach decides): for the per-resident running cost.
 */
export function landmarkHomes(world: World): { residents: number; tiles: number[]; seatShare: (kind: number) => number | null }[] {
  const out: { residents: number; tiles: number[]; seatShare: (kind: number) => number | null }[] = [];
  const { width, height } = world.grid;
  for (const { b, row, occ } of working(world)) {
    const residents = Math.round(Math.max(0, row.capacity.residents ?? 0) * occ);
    if (residents > 0) out.push({ residents, tiles: footprintTiles(width, height, b.tx, b.ty, b.kind, b.rot ?? 0) ?? [], seatShare: (kind) => landmarkSeatShare(world, b, kind) });
  }
  return out;
}

/** Levels the working landmarks add to each zone's tally for growth demand: homes to R, jobs and shops to the row's zone. */
export function landmarkDemandLevels(world: World): { R: number; C: number; I: number } {
  const out = { R: 0, C: 0, I: 0 };
  for (const { row, occ } of working(world)) {
    const l = landmarkLevels(row);
    out.R += l.homes * occ;
    if (row.zone === 'I') out.I += (l.jobs + l.shops) * occ; else if (row.zone === 'C') out.C += (l.jobs + l.shops) * occ;
  }
  return out;
}

/**
 * Levels of zoned land the working landmarks stand for, all told (homes, jobs and shops): what they draw of
 * power, water and sewage, level for level as zoned land does (PowerSystem, WaterSystem, SewageSystem add it to
 * their demand). 0 with none.
 */
export function landmarkUtilityLevels(world: World): number {
  let levels = 0;
  for (const { row, occ } of working(world)) { const l = landmarkLevels(row); levels += (l.homes + l.jobs + l.shops) * occ; }
  return levels;
}

/**
 * Tax a tick from the working landmarks, before the city's tax level: each one's levels at its zone's rate,
 * as zoned tiles pay (homes and shops by the land value under it, industry by the fixed multiplier).
 * `shopIncome` and `industryIncome` are EconomySystem's multipliers for shops and industry. 0 with none.
 */
export function landmarkTax(world: World, shopIncome: number, industryIncome: number): number {
  const list = working(world);
  if (list.length === 0) return 0;
  const { width, height } = world.grid;
  const { taxRates } = world.budget;
  const floor = BALANCE.tax.landValueFloor;
  let tax = 0;
  for (const { b, row, occ } of list) {
    const l = landmarkLevels(row);
    const tiles = footprintTiles(width, height, b.tx, b.ty, b.kind, b.rot ?? 0) ?? [];
    let lv = 0;
    for (const i of tiles) lv += world.layers.landValue[i];
    const lvMult = floor + (1 - floor) * ((tiles.length > 0 ? lv / tiles.length : 128) / 128);
    tax += l.homes * occ * taxRates.R * lvMult;
    const work = (l.jobs + l.shops) * occ;
    if (row.zone === 'C') tax += work * taxRates.C * lvMult * shopIncome;
    else if (row.zone === 'I') tax += work * taxRates.I * BALANCE.tax.industryLandValueMult * industryIncome;
  }
  return tax;
}

/** What a landmark kind does in traffic, from its row: see the top of the file. Undefined if it does nothing there. */
export function landmarkTrafficRow(row: LandmarkRow): BuildingTrafficRow | undefined {
  const l = landmarkLevels(row);
  const T = BALANCE.transit;
  const sends: BuildingTrafficRow['sends'] = {}, takes: BuildingTrafficRow['takes'] = {}, incomePerTrip: BuildingTrafficRow['incomePerTrip'] = {};
  if (l.homes > 0) { sends.shopping = l.homes * T.tripsRtoC; sends.jobs = l.homes * T.tripsRtoI; }
  if (l.shops > 0) takes.shopping = l.shops * T.shopCapacity;
  if (l.jobs > 0) takes.jobs = l.jobs * T.jobCapacity;
  const visitors = Math.max(0, row.capacity.visitors ?? 0);
  if (visitors > 0 && BALANCE.landmarks.visitorsPerTrip > 0) {
    takes.visitors = visitors / BALANCE.landmarks.visitorsPerTrip;
    if (BALANCE.landmarks.visitorIncome > 0) incomePerTrip.visitors = BALANCE.landmarks.visitorIncome;
  }
  const out: BuildingTrafficRow = {};
  if (Object.keys(sends).length > 0) out.sends = sends;
  if (Object.keys(takes).length > 0) out.takes = takes;
  if (Object.keys(incomePerTrip).length > 0) out.incomePerTrip = incomePerTrip;
  return Object.keys(out).length > 0 ? out : undefined;
}

/** The traffic rows of every landmark kind (stubs too: only a standing one counts), by kind. */
export function landmarkTrafficRows(): Record<number, BuildingTrafficRow> {
  const out: Record<number, BuildingTrafficRow> = {};
  for (const kind in BALANCE.landmarks.kinds) {
    const row = landmarkTrafficRow(BALANCE.landmarks.kinds[kind]);
    if (row) out[kind] = row;
  }
  return out;
}

/** What industry's export trucks are multiplied by: the exportsMult of every working landmark, scaled toward 1 by its occupancy (1 with none). */
export function landmarkExportsMult(world: World): number {
  let mult = 1;
  for (const { row, occ } of working(world)) if (row.exportsMult !== undefined && row.exportsMult > 0) mult *= 1 + (row.exportsMult - 1) * occ;
  return mult;
}

setMarketScale('exports', landmarkExportsMult);
