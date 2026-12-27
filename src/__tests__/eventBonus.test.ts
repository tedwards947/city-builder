// Lasting big-event bonuses (sim/bigEvents.ts; owner 2026-12-26): the city's BEST medal in each kind sets a bonus for
// good. The short boom runs first and the bigger counts while it does; repeats never stack or lower it; different
// kinds add up; a called-off event changes nothing; the lift belongs to the venue standing now. Tested with stand-in
// kinds hosted at the stadium (the county fair and the marathon have their own tests).

import { describe, it, expect, beforeEach } from 'vitest';
import type { World } from '../sim/World';
import { BUILDING_STADIUM_SMALL, ROAD_STREET, ZONE_C, ZONE_R } from '../sim/constants';
import { BALANCE } from '../data/balance';
import { registerBigEvent, bigEventSpendingMult, bigEventShopMult, bigEventLift, bestMedal, lastingBonus, eventShopTax, type BigEventDef } from '../sim/bigEvents';
import { EconomySystem } from '../sim/systems/EconomySystem';
import { budgetLines } from '../ui/EconPanel';
import { visitorSpendingIncome } from '../sim/connectionTraffic';
import { BulldozeCommand } from '../commands/BulldozeCommand';
import { serialize, deserialize } from '../persistence/Serializer';
import { landWorld } from './pcTestWorld';

const base = (kind: 'fair' | 'marathon', lasting: { spending: number; lift: number; shops?: number }[]): BigEventDef => ({
  kind, minPopulation: 0, bidMoney: () => 1000, bidPcShare: 0.1, prepDays: 10, repeatDays: 30, repeatPcMult: 0.5,
  sessions: [{ ticks: 64, ramp: 16, drain: 16 }], breakTicks: 32,
  venueKinds: [BUILDING_STADIUM_SMALL], seats: () => 300, fanScale: 1, wantShare: 1.1, touristFans: 0,
  targets: () => [], medals: { gold: { fill: 0.75, stuck: 0.005, jam: 0.15 }, silver: { fill: 0.5, stuck: 0.02, jam: 0.35 } },
  jamRing: 4,
  rewards: {
    gold: { pcShare: 0.3, spending: 1.5, lift: 20, lasting: lasting[0] },
    silver: { pcShare: 0.2, spending: 1.25, lift: 12, lasting: lasting[1] },
    bronze: { pcShare: 0.1, spending: 1.1, lift: 0, lasting: lasting[2] },
  },
  boostDays: 5, liftRadius: 10,
});
const FAIR = base('fair', [{ spending: 1, lift: 10 }, { spending: 1, lift: 6 }, { spending: 1, lift: 3 }]);
const RACE = base('marathon', [{ spending: 1.2, lift: 0, shops: 1.25 }, { spending: 1.12, lift: 0, shops: 1.15 }, { spending: 1.06, lift: 0, shops: 1.07 }]);

let w: World;
function town(): void {
  w = landWorld(96);
  for (let x = 2; x <= 93; x++) w.setRoad(x, 30, ROAD_STREET);
  expect(w.placeBuilding(60, 25, BUILDING_STADIUM_SMALL)).toBe(true);
  w.tick = 1000;
}
beforeEach(() => { registerBigEvent(FAIR); registerBigEvent(RACE); });

describe('lasting event bonuses', () => {
  it('give exactly nothing with no event ever won', () => {
    town();
    expect(bigEventSpendingMult(w)).toBe(1);
    expect(bigEventLift(w)).toBeNull();
    w.bigEventLog.fair = { tick: 0, medal: null, held: 0 };                 // called off: nothing
    expect(bigEventSpendingMult(w)).toBe(1);
    expect(bigEventLift(w)).toBeNull();
  });

  it('come from the best medal, kept by a worse one and by a called-off one; an old save counts its last medal', () => {
    town();
    w.bigEventLog.marathon = { tick: 0, medal: 'silver', held: 1 };        // a save from before: no `best`
    expect(bestMedal(w.bigEventLog.marathon)).toBe('silver');
    expect(bigEventSpendingMult(w)).toBeCloseTo(1.12);
    w.bigEventLog.marathon = { tick: 0, medal: 'bronze', held: 2, best: 'gold' };
    expect(lastingBonus(w, 'marathon')).toMatchObject({ medal: 'gold', spending: 1.2 });
    expect(bigEventSpendingMult(w)).toBeCloseTo(1.2);
    w.bigEventLog.marathon = { tick: 0, medal: null, held: 2, best: 'gold' };
    expect(bigEventSpendingMult(w)).toBeCloseTo(1.2);
  });

  it('add up across kinds, never within one; the boom counts while it is bigger', () => {
    town();
    w.bigEventLog.marathon = { tick: 0, medal: 'gold', held: 1, best: 'gold' };
    w.bigEventLog.fair = { tick: 0, medal: 'gold', held: 1, best: 'gold' };
    expect(bigEventSpendingMult(w)).toBeCloseTo(1.2);                        // the fair's lasting spending is 1
    // The fair's boom (×1.5) runs on: the bigger of it and the fair's lasting level, plus the marathon's.
    w.bigEventLog.fair.payoff = { until: w.tick + 100, liftX: 60, liftY: 25, lift: true };
    expect(bigEventSpendingMult(w)).toBeCloseTo(1 + 0.5 + 0.2);
    expect(bigEventLift(w)!.amount).toBe(20);                                // the boom's lift, the bigger
    w.tick += 200;                                                           // the boom is over: the lasting level
    expect(bigEventSpendingMult(w)).toBeCloseTo(1.2);
    expect(bigEventLift(w)!.amount).toBe(10);
  });

  it('lift land value round the venue standing now: gone with it, back where it is rebuilt', () => {
    town();
    w.bigEventLog.fair = { tick: 0, medal: 'silver', held: 1, best: 'silver' };
    const at = bigEventLift(w)!;
    expect(at.amount).toBe(6);
    expect(Math.abs(at.x - 61)).toBeLessThan(3);
    new BulldozeCommand(60, 25).execute(w);
    expect(w.buildings.some((b) => b.kind === BUILDING_STADIUM_SMALL)).toBe(false);
    expect(bigEventLift(w)).toBeNull();
    expect(w.placeBuilding(20, 25, BUILDING_STADIUM_SMALL)).toBe(true);
    const again = bigEventLift(w)!;
    expect(again.amount).toBe(6);
    expect(Math.abs(again.x - 21)).toBeLessThan(3);
  });

  it('raise tax from shops (on top of the ordinances), shown on a line of its own that keeps the sum', () => {
    town();
    for (let x = 4; x < 40; x++) { const i = w.grid.idx(x, 31); w.layers.zone[i] = x % 2 ? ZONE_C : ZONE_R; w.layers.devLevel[i] = 2; w.layers.landValue[i] = 128; }
    w.grid.markDirty(4, 31);                                                 // the zoned tiles into the index
    const eco = new EconomySystem();
    expect(bigEventShopMult(w)).toBe(1);
    eco.update(w);
    const plain = w.budget.income;
    expect(eventShopTax(w)).toBe(0);
    w.bigEventLog.marathon = { tick: 0, medal: 'gold', held: 1, best: 'gold' };
    expect(bigEventShopMult(w)).toBeCloseTo(1.25);
    eco.update(w);
    const extra = w.budget.income - plain;
    expect(extra).toBeGreaterThan(0);
    expect(eventShopTax(w)).toBeGreaterThan(0);
    const lines = budgetLines(w);
    expect(lines.events).toBeCloseTo(extra, 6);                              // the line is what the bonus adds
    expect(lines.tax + lines.visitors + lines.events + lines.farms + lines.other - lines.upkeep - lines.sprawl - lines.running - lines.ordinances).toBeCloseTo(lines.net, 6);
  });

  it('show a fair-only city\'s short boom on the events line too, with no shop bonus and the sum kept', () => {
    town();
    for (let x = 4; x < 40; x++) { const i = w.grid.idx(x, 31); w.layers.zone[i] = x % 2 ? ZONE_C : ZONE_R; w.layers.devLevel[i] = 2; w.layers.landValue[i] = 128; }
    w.grid.markDirty(4, 31);
    // A fair won with gold and its boom still running; no marathon.
    w.bigEventLog.fair = { tick: 0, medal: 'gold', held: 1, best: 'gold', payoff: { until: w.tick + 100, liftX: 60, liftY: 25, lift: true } };
    const eco = new EconomySystem();
    eco.update(w);
    expect(bigEventShopMult(w)).toBe(1);                                     // the fair's lasting prize has no shop part
    expect(eventShopTax(w)).toBe(0);
    expect(bigEventSpendingMult(w)).toBeCloseTo(1.5);                        // the boom
    const lines = budgetLines(w);
    expect(lines.events).toBeCloseTo(Math.max(0, visitorSpendingIncome(w) * 0.5), 6);
    expect(lines.tax + lines.visitors + lines.events + lines.farms + lines.other - lines.upkeep - lines.sprawl - lines.running - lines.ordinances).toBeCloseTo(lines.net, 6);
  });

  it('keep the best medal through a save', () => {
    town();
    w.bigEventLog.marathon = { tick: 0, medal: 'bronze', held: 3, best: 'gold' };
    const back = deserialize(serialize(w));
    expect(back.bigEventLog.marathon).toEqual(w.bigEventLog.marathon);
    expect(bigEventSpendingMult(back)).toBeCloseTo(1.2);
    void BALANCE;
  });
});
