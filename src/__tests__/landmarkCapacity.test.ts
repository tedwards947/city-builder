// What a landmark's capacity does (sim/landmarkCapacity.ts): residents, tax, growth demand, traffic, exports.

import './pcOffBaseline';
import { describe, it, expect, afterEach } from 'vitest';
import type { World } from '../sim/World';
import { BALANCE } from '../data/balance';
import { landmarkKinds, landmarkRow } from '../sim/landmarks';
import {
  landmarkLevels, landmarkResidents, landmarkDemandLevels, landmarkTax, landmarkTrafficRow, landmarkTrafficRows,
  landmarkExportsMult, landmarkWorking, landmarkUtilityLevels,
} from '../sim/landmarkCapacity';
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
afterEach(() => { for (const [k, json] of saved) BALANCE.landmarks.kinds[k] = JSON.parse(json); saved.clear(); });
function change(kind: number, patch: object): void {
  if (!saved.has(kind)) saved.set(kind, JSON.stringify(BALANCE.landmarks.kinds[kind]));
  Object.assign(BALANCE.landmarks.kinds[kind], patch);
}

/** A 60k city. The garden tower's need (full services at its site; landmarks.test.ts) is set aside here. */
function bigCity(): World {
  const w = landWorld(64);
  w.politics.peakPopulation = 60_000;
  w.budget.money = 1e9;
  w.budget.politicalCapital = 1000;
  change(GARDEN, { needs: undefined });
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
    expect(shoppingIn).toBeCloseTo(landmarkTrafficRow(landmarkRow(MARKET)!)!.takes!.shopping!, 6);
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
    const before = demand(w);
    place(w, GARDEN, 10, 10, false);
    expect(demand(w)).toEqual(before);                   // no road: it draws nothing
    w.setRoad(10, 9, 1);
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
