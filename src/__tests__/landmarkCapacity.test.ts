// What a landmark's capacity does (sim/landmarkCapacity.ts): residents, tax, growth demand, traffic, exports; and its
// needs: the share of its capacity it runs at (occupancy) and the per-resident running cost of its residents.

import './pcOffBaseline';
import { describe, it, expect, beforeEach, afterEach } from 'vitest';
import type { World } from '../sim/World';
import { BALANCE } from '../data/balance';
import { landmarkKinds, landmarkRow } from '../sim/landmarks';
import {
  landmarkLevels, landmarkResidents, landmarkDemandLevels, landmarkTax, landmarkTrafficRow, landmarkTrafficRows,
  landmarkExportsMult, landmarkWorking, landmarkUtilityLevels, landmarkNeeds, landmarkOccupancy, landmarkPartialOccupancy,
} from '../sim/landmarkCapacity';
import { headcountCost } from '../sim/runningCost';
import { tileInfoHtml } from '../ui/TileInfoPanel';
import { BUILDING_POWER_PLANT, BUILDING_WATER_TOWER, BUILDING_SEWAGE_PLANT, BUILDING_SCHOOL } from '../sim/constants';
import { marketScale, extraDoors, extraTrips } from '../sim/TrafficData';
import '../sim/buildingTraffic';
import { EconomySystem } from '../sim/systems/EconomySystem';
import { LandValueSystem } from '../sim/systems/LandValueSystem';
import { NetworkSystem } from '../sim/systems/NetworkSystem';
import { PowerSystem } from '../sim/systems/PowerSystem';
import { WaterSystem } from '../sim/systems/WaterSystem';
import { SewageSystem } from '../sim/systems/SewageSystem';
import { PlaceBuildingCommand } from '../commands/PlaceBuildingCommand';
import { landWorld, homes } from './pcTestWorld';

const byId = (id: string): number => landmarkKinds().find((k) => landmarkRow(k)!.id === id)!;
const GARDEN = byId('gardenTower'), MARKET = byId('marketHall'), OFFICE = byId('officeTower'), BREWERY = byId('brewery'), HUB = byId('logisticsHub');

const saved = new Map<number, string>();
// The mechanics, at a door limit of the road's whole capacity; the shipped limit is lower.
const LIMIT = BALANCE.landmarks as { doorLimit: number }, shippedLimit = LIMIT.doorLimit;
beforeEach(() => { LIMIT.doorLimit = 1; });
afterEach(() => { for (const [k, json] of saved) BALANCE.landmarks.kinds[k] = JSON.parse(json); saved.clear(); LIMIT.doorLimit = shippedLimit; });
function change(kind: number, patch: object): void {
  if (!saved.has(kind)) saved.set(kind, JSON.stringify(BALANCE.landmarks.kinds[kind]));
  Object.assign(BALANCE.landmarks.kinds[kind], patch);
}

/** Every cover a lot can have, on every tile: what the systems would give a well-served city. */
function serve(w: World): void {
  const L = w.layers;
  for (const layer of [L.power, L.water, L.sewage, L.services, L.school, L.hospital, L.police, L.fireStation]) layer.fill(1);
}

/** A 60k city with every cover (serve). The garden tower's need (full services at its site; landmarks.test.ts) is set aside here. */
function bigCity(): World {
  const w = landWorld(64);
  w.politics.peakPopulation = 60_000;
  w.budget.money = 1e9;
  w.budget.politicalCapital = 1000;
  change(GARDEN, { needs: undefined });
  serve(w);
  return w;
}
/** Place `kind` at (x, y) with a street along its top side. */
function place(w: World, kind: number, x: number, y: number, road = true): void {
  if (road) for (let dx = 0; dx < landmarkRow(kind)!.size[0]; dx++) w.setRoad(x + dx, y - 1, 1);
  if (!new PlaceBuildingCommand(x, y, kind).execute(w)) throw new Error('not placed: ' + w.placeBlocker(x, y, kind));
}

describe("a landmark's capacity as levels", () => {
  it('residents, jobs and shoppers become levels by the same ratios the zones use', () => {
    const per = BALANCE.growth.popPerLevel[3] / BALANCE.growth.levelWeight[3];   // residents a level of homes
    const garden = landmarkLevels(landmarkRow(GARDEN)!);
    expect(garden.homes).toBeCloseTo(landmarkRow(GARDEN)!.capacity.residents! / per, 9);
    expect(garden.jobs + garden.shops).toBe(0);
    const office = landmarkLevels(landmarkRow(OFFICE)!);
    expect(office.jobs).toBeCloseTo(landmarkRow(OFFICE)!.capacity.jobs! / per * BALANCE.demand.jobsPerResident, 9);
    const market = landmarkLevels(landmarkRow(MARKET)!);
    expect(market.shops).toBeCloseTo(landmarkRow(MARKET)!.capacity.shoppers! / per / BALANCE.demand.residentsPerCommerce, 9);
  });

  it('in traffic: homes send shoppers and workers, shops and jobs are doors, visitors pay', () => {
    const T = BALANCE.transit;
    const g = landmarkLevels(landmarkRow(GARDEN)!);
    expect(landmarkTrafficRow(landmarkRow(GARDEN)!)).toEqual({ sends: { shopping: g.homes * T.tripsRtoC, jobs: g.homes * T.tripsRtoI } });
    const m = landmarkLevels(landmarkRow(MARKET)!);
    expect(landmarkTrafficRow(landmarkRow(MARKET)!)).toEqual({
      takes: { shopping: m.shops * T.shopCapacity, visitors: landmarkRow(MARKET)!.capacity.visitors! / BALANCE.landmarks.visitorsPerTrip },
      incomePerTrip: { visitors: BALANCE.landmarks.visitorIncome },
    });
    const b = landmarkLevels(landmarkRow(BREWERY)!);
    expect(landmarkTrafficRow(landmarkRow(BREWERY)!)).toEqual({ takes: { jobs: b.jobs * T.jobCapacity } });
    expect(Object.keys(landmarkTrafficRows()).length).toBe(landmarkKinds().length);
  });
});

describe('a landmark in the city', () => {
  it('does nothing without a road, and works with one', () => {
    const w = bigCity();
    place(w, GARDEN, 10, 10, false);
    expect(landmarkWorking(w, w.buildings[0])).toBe(false);
    expect(landmarkResidents(w)).toBe(0);
    expect(landmarkDemandLevels(w)).toEqual({ R: 0, C: 0, I: 0 });
    expect(landmarkTax(w, 1, 1)).toBe(0);
    w.setRoad(10, 9, 1);
    expect(landmarkWorking(w, w.buildings[0])).toBe(true);
    expect(landmarkResidents(w)).toBe(landmarkRow(GARDEN)!.capacity.residents);
  });

  it('its residents are in the population and pay tax; its shops and jobs pay tax too', () => {
    const run = (kind: number | null) => {
      const w = bigCity();
      homes(w, 40, 40, 44, 44);
      if (kind !== null) place(w, kind, 10, 10);
      const money = w.budget.money;
      new EconomySystem().update(w);
      return { population: w.stats.population, earned: w.budget.money - money, income: w.budget.income };
    };
    const none = run(null), garden = run(GARDEN), office = run(OFFICE);
    expect(garden.population - none.population).toBe(landmarkRow(GARDEN)!.capacity.residents);
    expect(garden.income).toBeGreaterThan(none.income);
    expect(office.population).toBe(none.population);
    expect(office.income).toBeGreaterThan(none.income);
    // The tax is that of as many levels of zoned land at the same land value.
    const w = bigCity();
    place(w, GARDEN, 10, 10);
    const lv = BALANCE.landValue.base, floor = BALANCE.tax.landValueFloor;
    expect(landmarkTax(w, 1, 1)).toBeCloseTo(landmarkLevels(landmarkRow(GARDEN)!).homes * w.budget.taxRates.R * (floor + (1 - floor) * lv / 128), 6);
  });

  it('moves growth demand as zoned land of its capacity would', () => {
    const demand = (kind: number | null) => {
      const w = bigCity();
      homes(w, 40, 40, 47, 47);
      if (kind !== null) place(w, kind, 10, 10);
      w.tick = BALANCE.growth.tickInterval;
      new LandValueSystem().update(w);
      return { r: w.stats.rDemand, c: w.stats.cDemand, i: w.stats.iDemand };
    };
    const none = demand(null), garden = demand(GARDEN), office = demand(OFFICE), brewery = demand(BREWERY);
    expect(garden.r).toBeLessThanOrEqual(none.r);        // homes for thousands: less call for more
    expect(garden.c).toBeGreaterThanOrEqual(none.c);     // and they want shops
    expect(office.c).toBeLessThan(none.c);               // jobs and commerce the city no longer has to zone
    expect(brewery.i).toBeLessThan(none.i);
    expect(office.r).toBeGreaterThanOrEqual(none.r);     // work draws residents
  });

  it('is a door and a source of trips at its roads', () => {
    const w = bigCity();
    place(w, GARDEN, 10, 10);
    place(w, MARKET, 30, 10);
    let shoppingOut = 0, shoppingIn = 0, visitorsIn = 0;
    extraTrips(w, 'shopping', (_ri, trips) => { shoppingOut += trips; });
    extraDoors(w, 'shopping', (_ri, cap) => { shoppingIn += cap; });
    extraDoors(w, 'visitors', (_ri, cap) => { visitorsIn += cap; });
    expect(shoppingOut).toBeCloseTo(landmarkTrafficRow(landmarkRow(GARDEN)!)!.sends!.shopping!, 6);
    // Its shops are limited by the road at each door (BALANCE.landmarks.doorLimit): streets here, 20 a door.
    let roadRoom = 0; extraDoors(w, 'shopping', (ri) => { roadRoom += BALANCE.roadClasses[w.layers.roadClass[ri]].capacity; });
    expect(roadRoom).toBeLessThan(landmarkTrafficRow(landmarkRow(MARKET)!)!.takes!.shopping!);
    expect(shoppingIn).toBeCloseTo(roadRoom, 6);
    expect(visitorsIn).toBeCloseTo(landmarkRow(MARKET)!.capacity.visitors! / BALANCE.landmarks.visitorsPerTrip, 6);
  });

  it('draws power, water and sewage as zoned land of its capacity does, once it has a road', () => {
    const demand = (w: World) => {
      w.tick++;
      for (const sys of [new NetworkSystem(), new PowerSystem(), new WaterSystem(), new SewageSystem()]) sys.update(w);
      return [w.stats.powerDemand, w.stats.waterDemand, w.stats.sewageDemand];
    };
    const w = bigCity();
    homes(w, 40, 40, 44, 44);
    // Plants on a street, so the systems below give real power, water and sewage cover (they redraw those layers).
    for (let x = 14; x <= 40; x++) w.setRoad(x, 9, 1);
    for (const [x, kind] of [[16, BUILDING_POWER_PLANT], [18, BUILDING_WATER_TOWER], [20, BUILDING_SEWAGE_PLANT]] as const) {
      if (!new PlaceBuildingCommand(x, 8, kind).execute(w)) throw new Error('plant not placed');
    }
    const before = demand(w);
    place(w, GARDEN, 10, 10, false);
    expect(demand(w)).toEqual(before);                   // no road: it draws nothing
    for (let x = 10; x <= 13; x++) w.setRoad(x, 9, 1);
    demand(w);                                           // cover reaches it along the street
    expect(landmarkOccupancy(w, w.buildings.find((b) => b.kind === GARDEN)!)).toBe(1);
    const l = landmarkLevels(landmarkRow(GARDEN)!);
    expect(landmarkUtilityLevels(w)).toBeCloseTo(l.homes, 9);
    const after = demand(w);
    expect(after[0] - before[0]).toBe(Math.round(l.homes * BALANCE.power.perDevLevel));
    expect(after[1] - before[1]).toBe(Math.round(l.homes * BALANCE.water.perDevLevel));
    expect(after[2] - before[2]).toBe(Math.round(l.homes * BALANCE.sewage.perDevLevel));
    place(w, OFFICE, 30, 10);                            // jobs draw too
    expect(landmarkUtilityLevels(w)).toBeCloseTo(l.homes + landmarkLevels(landmarkRow(OFFICE)!).jobs, 9);
  });

  it('the logistics hub multiplies export trucks while it works', () => {
    const w = bigCity();
    expect(marketScale(w, 'exports')).toBe(1);
    change(HUB, { needs: {} });
    place(w, HUB, 10, 10, false);
    expect(landmarkExportsMult(w)).toBe(1);              // no road yet
    w.setRoad(10, 9, 1);
    expect(marketScale(w, 'exports')).toBe(landmarkRow(HUB)!.exportsMult);
  });
});

describe("a landmark's needs", () => {
  const garden = (w: World) => w.buildings.find((b) => b.kind === GARDEN)!;
  const tiles = (w: World, kind: number) => { const b = w.buildings.find((x) => x.kind === kind)!; const out: number[] = []; const [sx, sy] = landmarkRow(kind)!.size; for (let y = 0; y < sy; y++) for (let x = 0; x < sx; x++) out.push(w.grid.idx(b.tx + x, b.ty + y)); return out; };
  const partial = landmarkPartialOccupancy();

  it('runs full with every need met, at a level-2 lot\'s share short of an upper one, empty short of a basic one', () => {
    expect(partial).toBeCloseTo(BALANCE.growth.levelWeight[2] / BALANCE.growth.levelWeight[BALANCE.growth.maxLevel], 9);
    expect(partial).toBeGreaterThan(0);
    expect(partial).toBeLessThan(1);
    const w = bigCity();
    place(w, GARDEN, 10, 10);
    const cap = landmarkRow(GARDEN)!.capacity.residents!;
    expect(landmarkNeeds(w, garden(w)).occupancy).toBe(1);
    expect(landmarkResidents(w)).toBe(cap);
    // No school in reach of any of its tiles: held at a level-2 lot's share.
    for (const i of tiles(w, GARDEN)) w.layers.school[i] = 0;
    expect(landmarkNeeds(w, garden(w)).needs.find((n) => n.key === 'school')!.met).toBe(false);
    expect(landmarkOccupancy(w, garden(w))).toBeCloseTo(partial, 9);
    expect(landmarkResidents(w)).toBe(Math.round(cap * partial));
    // Cover on one tile of the footprint is enough (as a merged lot's).
    w.layers.school[tiles(w, GARDEN)[4]] = 1;
    expect(landmarkOccupancy(w, garden(w))).toBe(1);
    // Pollution is judged at the worst tile.
    w.layers.pollution[tiles(w, GARDEN)[0]] = BALANCE.pollution.growthThreshold + 1;
    expect(landmarkOccupancy(w, garden(w))).toBeCloseTo(partial, 9);
    w.layers.pollution[tiles(w, GARDEN)[0]] = 0;
    // No power: it stands empty, and does nothing at all.
    for (const i of tiles(w, GARDEN)) w.layers.power[i] = 0;
    expect(landmarkOccupancy(w, garden(w))).toBe(0);
    expect(landmarkResidents(w)).toBe(0);
    expect(landmarkTax(w, 1, 1)).toBe(0);
    expect(landmarkUtilityLevels(w)).toBe(0);
    let trips = 0;
    extraTrips(w, 'shopping', (_ri, n) => { trips += n; });
    expect(trips).toBe(0);
  });

  it('each zone has the needs its lots grow on: no school or police for industry', () => {
    const w = bigCity();
    place(w, GARDEN, 10, 10);
    place(w, MARKET, 20, 10);
    place(w, BREWERY, 30, 10);
    const keys = (kind: number) => landmarkNeeds(w, w.buildings.find((b) => b.kind === kind)!).needs.map((n) => n.key);
    expect(keys(GARDEN)).toEqual(['road', 'power', 'water', 'sewage', 'services', 'school', 'hospital', 'pollution', 'police']);
    expect(keys(MARKET)).toEqual(['road', 'power', 'water', 'sewage', 'services', 'pollution', 'police']);
    expect(keys(BREWERY)).toEqual(['road', 'power', 'water', 'sewage', 'services']);
    w.layers.police.fill(0);
    expect(landmarkOccupancy(w, w.buildings.find((b) => b.kind === BREWERY)!)).toBe(1);
    expect(landmarkOccupancy(w, w.buildings.find((b) => b.kind === MARKET)!)).toBeCloseTo(partial, 9);
  });

  it('scales its trips by its occupancy', () => {
    const w = bigCity();
    place(w, GARDEN, 10, 10);
    const full = landmarkTrafficRow(landmarkRow(GARDEN)!)!.sends!.shopping!;
    for (const i of tiles(w, GARDEN)) w.layers.hospital[i] = 0;
    let trips = 0;
    extraTrips(w, 'shopping', (_ri, n) => { trips += n; });
    expect(trips).toBeCloseTo(full * partial, 6);
  });

  it('its residents are in the per-resident running cost of the services that reach it', () => {
    const w = bigCity();
    homes(w, 40, 40, 44, 44);
    const before = headcountCost(w);
    place(w, GARDEN, 10, 10);
    const after = headcountCost(w);
    const cap = landmarkRow(GARDEN)!.capacity.residents!;
    expect(after.residents[BUILDING_SCHOOL] - before.residents[BUILDING_SCHOOL]).toBe(cap);
    expect(after.total).toBeGreaterThan(before.total);
    for (const i of tiles(w, GARDEN)) w.layers.school[i] = 0;
    const noSchool = headcountCost(w);
    expect(noSchool.residents[BUILDING_SCHOOL]).toBe(before.residents[BUILDING_SCHOOL]);
  });

  it('Inspect shows its occupancy and what it is short of', () => {
    const w = bigCity();
    place(w, GARDEN, 10, 10);
    expect(tileInfoHtml(w, 11, 11)).toContain('Running at 100% of capacity');
    for (const i of tiles(w, GARDEN)) w.layers.school[i] = 0;
    const html = tileInfoHtml(w, 11, 11);
    expect(html).toContain(`Running at ${Math.round(partial * 100)}% of capacity`);
    expect(html).toContain('A school in reach');
  });
});
