// The festival prototype (sim/festival.ts): nothing happens without a bid; the bid's gates and costs; the
// three targets; success and shortfall and their payoffs.

import { describe, it, expect, beforeEach } from 'vitest';
import type { World } from '../sim/World';
import { BUILDING_STADIUM, BUILDING_PARK, ROAD_STREET } from '../sim/constants';
import { BALANCE } from '../data/balance';
import { FESTIVAL, bidBlocker, bidFestival, bidPcCost, festivalTargets, tickFestival, festivalSpendingMult, festivalLift, liftAt } from '../sim/festival';
import { tickEvents, type EventResult } from '../sim/eventDays';
import { landWorld } from './pcTestWorld';

const D = BALANCE.ticksPerDay;

function city(): World {
  const w = landWorld(64);
  w.budget.money = 1e6;
  w.budget.politicalCapital = 1e4;
  w.stats.population = FESTIVAL.minPopulation;
  for (let x = 2; x <= 60; x++) w.setRoad(x, 20, ROAD_STREET);
  return w;
}

function smoothEvent(w: World, smooth = true): void {
  w.lastEvent = { tick: w.tick, tx: 0, ty: 0, wanted: 100, arrived: 100, seats: 100, stuckResidents: 0, pc: 0, declined: 0, smooth, reward: 0 } as EventResult;
}

function addParks(w: World, n: number, near: { x: number; y: number }): number {
  let placed = 0;
  for (let y = near.y; y < near.y + 8 && placed < n; y++) for (let x = near.x; x < near.x + 8 && placed < n; x++) if (w.placeBuilding(x, y, BUILDING_PARK)) placed++;
  return placed;
}

describe('festival', () => {
  let w: World;
  beforeEach(() => { w = city(); });

  it('without a bid nothing happens: ×1 spending, no lift, no state', () => {
    for (let k = 0; k < 50; k++) { w.tick++; tickFestival(w); }
    expect(w.festival).toBeNull();
    expect(festivalSpendingMult(w)).toBe(1);
    expect(festivalLift(w)).toBeNull();
    expect(festivalTargets(w)).toBeNull();
  });

  it('a bid needs the population, the money and the PC, and costs them', () => {
    w.stats.population = FESTIVAL.minPopulation - 1;
    expect(bidBlocker(w)).toBe('population');
    expect(bidFestival(w)).toBe(false);
    expect(bidBlocker(w, 0)).toBeNull();          // the debug panel lowers the gate
    w.stats.population = FESTIVAL.minPopulation;
    w.budget.money = FESTIVAL.bidMoney - 1;
    expect(bidBlocker(w)).toBe('money');
    w.budget.money = 1e6;
    w.budget.politicalCapital = bidPcCost(w) - 1;
    expect(bidBlocker(w)).toBe('pc');
    w.budget.politicalCapital = 1e4;
    const pc = w.budget.politicalCapital, cost = bidPcCost(w);
    expect(bidFestival(w)).toBe(true);
    expect(w.budget.money).toBe(1e6 - FESTIVAL.bidMoney);
    expect(w.budget.politicalCapital).toBe(pc - cost);
    expect(w.festival!.deadlineTick).toBe(w.tick + FESTIVAL.days * D);
    expect(bidBlocker(w)).toBe('running');
  });

  it('is held, well, the moment the stadium, the parks and the smooth events are all there', () => {
    const held: unknown[] = [];
    w.events.on('festivalHeld', (p) => held.push(p));
    bidFestival(w);
    expect(festivalTargets(w)).toMatchObject({ stadium: false, parks: 0, smooth: 0 });
    expect(w.placeBuilding(10, 21, BUILDING_STADIUM)).toBe(true);
    expect(addParks(w, FESTIVAL.parkTiles, { x: 16, y: 21 })).toBe(FESTIVAL.parkTiles);
    w.tick++; tickFestival(w);
    expect(festivalTargets(w)).toMatchObject({ stadium: true, parks: FESTIVAL.parkTiles, smooth: 0 });
    smoothEvent(w, false); w.tick++; tickFestival(w);            // a jammed event does not count
    for (let k = 0; k < FESTIVAL.smoothEvents - 1; k++) { w.tick++; smoothEvent(w); tickFestival(w); }
    expect(w.festival!.phase).toBe('bid');
    const pc = w.budget.politicalCapital;
    w.tick++; smoothEvent(w); tickFestival(w);
    expect(w.festival!.phase).toBe('held');
    expect(w.festival!.success).toBe(true);
    expect(held).toHaveLength(1);
    expect(w.budget.politicalCapital).toBeGreaterThan(pc);
    expect(festivalSpendingMult(w)).toBe(FESTIVAL.success.spending);
    const lift = festivalLift(w)!;
    expect(liftAt(lift, lift.x, lift.y)).toBe(FESTIVAL.success.lift);
    expect(liftAt(lift, lift.x + FESTIVAL.liftRadius, lift.y)).toBe(0);
    // The payoff runs out.
    w.tick += FESTIVAL.success.boostDays * D;
    expect(festivalSpendingMult(w)).toBe(1);
    expect(festivalLift(w)).toBeNull();
  });

  it('a bid brings the next event day into the year', () => {
    expect(w.placeBuilding(10, 21, BUILDING_STADIUM)).toBe(true);
    w.tick++; tickEvents(w);                                       // the events clock starts with the stadium
    w.eventClock!.start = w.tick + 400 * D;                        // the next event far off, past the year
    bidFestival(w);
    expect(w.eventClock!.start).toBe(w.tick + FESTIVAL.eventWithinDays * D);
    const soon = w.tick + 10 * D;
    w.festival = null; w.eventClock!.start = soon;                 // one already due sooner stays
    bidFestival(w);
    expect(w.eventClock!.start).toBe(soon);
  });

  it('falls short when the year runs out first: the smaller payoff', () => {
    const held: { success: boolean }[] = [];
    w.events.on('festivalHeld', (p) => held.push(p as { success: boolean }));
    bidFestival(w);
    expect(w.placeBuilding(10, 21, BUILDING_STADIUM)).toBe(true);
    w.tick = w.festival!.deadlineTick - 1; tickFestival(w);
    expect(w.festival!.phase).toBe('bid');
    w.tick++; tickFestival(w);
    expect(w.festival!.phase).toBe('held');
    expect(held).toEqual([expect.objectContaining({ success: false })]);
    expect(festivalSpendingMult(w)).toBe(FESTIVAL.shortfall.spending);
    expect(festivalLift(w)).toBeNull();                          // the shortfall lifts no land
  });
});
