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
// Not yet: a landmark's residents take no school or hospital seats (seating is home tile by home tile, and a
// landmark is thousands of residents on one site: it needs its own rule), and are not in the services'
// per-resident running cost.
// Every number is read live; nothing is saved.

import type { World, BuildingEntity } from './World';
import { BALANCE, type BuildingTrafficRow, type LandmarkRow } from '../data/balance';
import { levelWeight } from './lots';
import { footprintTiles } from './buildingShapes';
import { setMarketScale } from './TrafficData';
import { landmarkRow, isLandmarkKind } from './landmarks';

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

/** The working landmarks of the city, with their rows. Empty for a city with none (the usual case: no cost). */
function working(world: World): { b: BuildingEntity; row: LandmarkRow }[] {
  let out: { b: BuildingEntity; row: LandmarkRow }[] | null = null;
  for (const b of world.buildings) {
    if (!isLandmarkKind(b.kind)) continue;
    if (!landmarkWorking(world, b)) continue;
    (out ??= []).push({ b, row: landmarkRow(b.kind)! });
  }
  return out ?? NONE;
}
const NONE: { b: BuildingEntity; row: LandmarkRow }[] = [];

/** Residents living in the city's working landmarks. */
export function landmarkResidents(world: World): number {
  let n = 0;
  for (const { row } of working(world)) n += Math.max(0, row.capacity.residents ?? 0);
  return n;
}

/** Levels the working landmarks add to each zone's tally for growth demand: homes to R, jobs and shops to the row's zone. */
export function landmarkDemandLevels(world: World): { R: number; C: number; I: number } {
  const out = { R: 0, C: 0, I: 0 };
  for (const { row } of working(world)) {
    const l = landmarkLevels(row);
    out.R += l.homes;
    if (row.zone === 'I') out.I += l.jobs + l.shops; else if (row.zone === 'C') out.C += l.jobs + l.shops;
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
  for (const { row } of working(world)) { const l = landmarkLevels(row); levels += l.homes + l.jobs + l.shops; }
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
  for (const { b, row } of list) {
    const l = landmarkLevels(row);
    const tiles = footprintTiles(width, height, b.tx, b.ty, b.kind, b.rot ?? 0) ?? [];
    let lv = 0;
    for (const i of tiles) lv += world.layers.landValue[i];
    const lvMult = floor + (1 - floor) * ((tiles.length > 0 ? lv / tiles.length : 128) / 128);
    tax += l.homes * taxRates.R * lvMult;
    const work = l.jobs + l.shops;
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

/** What industry's export trucks are multiplied by: the exportsMult of every working landmark (1 with none). */
export function landmarkExportsMult(world: World): number {
  let mult = 1;
  for (const { row } of working(world)) if (row.exportsMult !== undefined && row.exportsMult > 0) mult *= row.exportsMult;
  return mult;
}

setMarketScale('exports', landmarkExportsMult);
