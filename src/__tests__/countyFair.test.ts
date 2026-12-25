// The county fair (sim/countyFair.ts on sim/bigEvents.ts): its price grows with the city, the fairground is a
// 6×6 park with its targets, and a whole fair runs in a small town: three days, a medal, the rewards.

import { describe, it, expect, beforeEach, afterEach } from 'vitest';
import type { World } from '../sim/World';
import { TransitSystem } from '../sim/systems/TransitSystem';
import { BUILDING_FAIRGROUND, ROAD_STREET, ZONE_R } from '../sim/constants';
import { BALANCE } from '../data/balance';
import { COUNTY_FAIR, FAIR_DEF } from '../sim/countyFair';
import { registerBigEvent, bidBigEvent, bidBlocker, startBigEvent, tickBigEvents, bigEventTargets, readyToStart, bigSessionOn, visitorsIn } from '../sim/bigEvents';
import { footprintTiles } from '../sim/buildingShapes';
import { countsAsPark } from '../sim/leisure';
import { landWorld } from './pcTestWorld';
import { pcCap } from '../sim/politics';

const LE = BALANCE.leisure as unknown as { gateways: Record<number, number> };
const shippedGateways = { ...LE.gateways };
let w: World;
let transit: TransitSystem;

/** A street along y = 30, `n` level-3 homes south of it, a city of `pop` (the fair's minimum by default). */
function town(n: number, pop = COUNTY_FAIR.minPopulation): void {
  w = landWorld(96);
  for (let x = 2; x <= 93; x++) w.setRoad(x, 30, ROAD_STREET);
  for (let k = 0; k < n; k++) { const i = w.grid.idx(10 + k, 31); w.layers.zone[i] = ZONE_R; w.layers.devLevel[i] = 3; }
  w.stats.population = pop;
  w.budget.money = 1_000_000;
  w.budget.politicalCapital = 1000;
  w.tick = 80;
  transit = new TransitSystem();
}
function run(n: number): void { for (let k = 0; k < n; k++) { w.tick++; transit.update(w); tickBigEvents(w); } }

beforeEach(() => { registerBigEvent(FAIR_DEF); LE.gateways = {}; });
afterEach(() => { LE.gateways = { ...shippedGateways }; });

describe('county fair', () => {
  it('unlocks at 20k; costs $25k or $1.50 a resident, whichever is more, and 10% of the PC cap', () => {
    town(10, 19_999);
    expect(bidBlocker(w, 'fair')).toBe('population');
    w.stats.population = 20_000;
    expect(FAIR_DEF.bidMoney(w)).toBe(30_000);
    w.stats.population = 50_000;
    expect(FAIR_DEF.bidMoney(w)).toBe(75_000);
    w.stats.population = 10_000;
    expect(FAIR_DEF.bidMoney(w)).toBe(25_000);
    w.stats.population = 20_000;
    const pc = w.budget.politicalCapital;
    expect(bidBigEvent(w, 'fair')).toBe(true);
    expect(pc - w.budget.politicalCapital).toBe(Math.round(0.1 * pcCap(w)));
  });

  it('the fairground is a 6×6 park, one per city; the targets are it and a road beside it', () => {
    town(10);
    expect(footprintTiles(96, 96, 40, 23, BUILDING_FAIRGROUND, 0)?.length).toBe(36);
    expect(countsAsPark(BUILDING_FAIRGROUND)).toBe(true);
    bidBigEvent(w, 'fair');
    expect(bigEventTargets(w)!.map((x) => x.done)).toEqual([false, false]);
    expect(w.placeBuilding(40, 10, BUILDING_FAIRGROUND)).toBe(true);     // away from the street
    expect(bigEventTargets(w)!.map((x) => x.done)).toEqual([true, false]);
    expect(readyToStart(w)).toBe(false);
    expect(w.placeBuilding(60, 10, BUILDING_FAIRGROUND)).toBe(false);    // one per city
  });

  it('a whole fair in a quiet town: three days with breaks, then gold and its rewards', () => {
    town(8);                                                              // a crowd one street carries
    expect(w.placeBuilding(40, 24, BUILDING_FAIRGROUND)).toBe(true);     // its south edge on the street
    bidBigEvent(w, 'fair');
    expect(readyToStart(w)).toBe(true);
    expect(startBigEvent(w)).toBe(true);
    let on = 0, seen = 0;
    const total = COUNTY_FAIR.days * COUNTY_FAIR.dayTicks + (COUNTY_FAIR.days - 1) * COUNTY_FAIR.breakTicks;
    for (let k = 0; k < total + 2; k++) { run(1); if (bigSessionOn(w)) { on++; seen = Math.max(seen, visitorsIn(w)); } }
    expect(on).toBe(COUNTY_FAIR.days * COUNTY_FAIR.dayTicks);
    expect(seen).toBeGreaterThan(0);
    expect(w.bigEvent!.phase).toBe('done');
    expect(w.bigEvent!.medal).toBe('gold');
    expect(w.bigEvent!.pcReward).toBeCloseTo(0.3 * pcCap(w), 0);
  });

  it('a crowd bigger than its one street can carry: stuck homes and jam time give bronze', () => {
    town(30, 600);                                                        // the town's own 600 residents
    registerBigEvent({ ...FAIR_DEF, minPopulation: 0 });
    expect(w.placeBuilding(40, 24, BUILDING_FAIRGROUND)).toBe(true);
    bidBigEvent(w, 'fair'); startBigEvent(w);
    run(COUNTY_FAIR.days * COUNTY_FAIR.dayTicks + (COUNTY_FAIR.days - 1) * COUNTY_FAIR.breakTicks + 2);
    expect(w.bigEvent!.tallies.every((t) => t.jamSum > 0 && t.stuckSum / t.judged / t.pop > 0.02)).toBe(true);
    expect(w.bigEvent!.medal).toBe('bronze');
  });
});
