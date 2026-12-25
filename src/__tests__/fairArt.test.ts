// The fairground's look (render/clay/fairArt.ts) follows the county fair: a park, getting ready, open with a crowd
// that comes and goes, and a park again.

import { describe, it, expect } from 'vitest';
import { landWorld } from './pcTestWorld';
import { fairLook } from '../render/clay/fairArt';
import { COUNTY_FAIR, FAIR_DEF } from '../sim/countyFair';
import { bidBigEvent, registerBigEvent, startBigEvent, tickBigEvents } from '../sim/bigEvents';
import { BUILDING_FAIRGROUND, ROAD_STREET } from '../sim/constants';

describe('fairLook', () => {
  it('goes park → ready → open → park, with people only while a fair day is on', () => {
    registerBigEvent(FAIR_DEF);
    const w = landWorld(96);
    for (let x = 2; x <= 93; x++) w.setRoad(x, 30, ROAD_STREET);
    w.stats.population = COUNTY_FAIR.minPopulation;
    w.budget.money = 1_000_000; w.budget.politicalCapital = 1000; w.tick = 80;
    expect(w.placeBuilding(40, 24, BUILDING_FAIRGROUND)).toBe(true);
    expect(fairLook(w)).toEqual({ state: 'park', crowd: 0 });
    expect(bidBigEvent(w, 'fair')).toBe(true);
    expect(fairLook(w)).toEqual({ state: 'ready', crowd: 0 });
    expect(startBigEvent(w)).toBe(true);
    const run = (n: number): void => { for (let k = 0; k < n; k++) { w.tick++; tickBigEvents(w); } };
    run(1);
    run(COUNTY_FAIR.dayTicks >> 1);
    expect(fairLook(w)).toEqual({ state: 'open', crowd: 2 });
    run((COUNTY_FAIR.dayTicks >> 1) + (COUNTY_FAIR.breakTicks >> 1));   // the break after day 1
    expect(fairLook(w)).toEqual({ state: 'open', crowd: 0 });
    run(COUNTY_FAIR.days * (COUNTY_FAIR.dayTicks + COUNTY_FAIR.breakTicks));
    expect(w.bigEvent?.phase ?? 'done').toBe('done');
    expect(fairLook(w)).toEqual({ state: 'park', crowd: 0 });
  });
});
