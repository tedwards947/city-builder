// The county fair's lasting prize (sim/countyFair.ts on sim/bigEvents.ts; owner 2026-12-26): from the city's best fair
// medal, political capital earned a day (the passive gain) +6 / +4 / +2% for good, and a small land value lift within
// 16 tiles of the fairground while it stands. With the shipped fair and marathon rules.

import { describe, it, expect } from 'vitest';
import type { World } from '../sim/World';
import { BUILDING_FAIRGROUND, ROAD_STREET, ZONE_C, ZONE_R } from '../sim/constants';
import { bigEventLift, bigEventPcMult, bigEventShopMult, bestMedal, lastingLiftAt, recordMedal } from '../sim/bigEvents';
import { FAIR_DEF } from '../sim/countyFair';
import '../sim/marathon';
import { regenPerTick, regenRate, pcCap } from '../sim/politics';
import { BALANCE } from '../data/balance';
import { BulldozeCommand } from '../commands/BulldozeCommand';
import { serialize, deserialize } from '../persistence/Serializer';
import { landWorld } from './pcTestWorld';
import { landValueFair } from '../ui/landValueInfo';
import { fairLastingLines } from '../ui/FairCard';

let w: World;
/** A street along y = 30, the fairground north of it at (20, 24), homes and shops along the street. */
function town(fairground = true): void {
  w = landWorld(96);
  for (let x = 2; x <= 93; x++) w.setRoad(x, 30, ROAD_STREET);
  if (fairground) expect(w.placeBuilding(20, 24, BUILDING_FAIRGROUND)).toBe(true);
  for (let x = 4; x < 60; x++) { const i = w.grid.idx(x, 31); w.layers.zone[i] = x % 2 ? ZONE_C : ZONE_R; w.layers.devLevel[i] = 2; }
  w.grid.markDirty(4, 31);
  w.stats.population = 20_000;
  w.tick = 1000;
}
const base = (sat: number) => regenRate(sat) * (pcCap(w) / BALANCE.politicalCapital.max);

describe('the county fair\'s lasting prize', () => {
  it('changes nothing with no fair ever won', () => {
    town();
    expect(bigEventPcMult(w)).toBe(1);
    expect(regenPerTick(w, 0.99)).toBe(base(0.99));
    expect(bigEventLift(w)).toBeNull();
  });

  it('raises the passive PC gain by its best medal, never a loss, and not the cap', () => {
    town();
    const cap = pcCap(w);
    for (const [medal, m] of [['bronze', 1.02], ['silver', 1.04], ['gold', 1.06]] as const) {
      w.bigEventLog = {};
      recordMedal(w, 'fair', medal);
      expect(bigEventPcMult(w)).toBeCloseTo(m);
      expect(regenPerTick(w, 0.99)).toBeCloseTo(base(0.99) * m);
    }
    expect(pcCap(w)).toBe(cap);
    const unhappy = 0.05;                                                    // below neutral: a loss, unchanged
    if (base(unhappy) < 0) expect(regenPerTick(w, unhappy)).toBe(base(unhappy));
  });

  it('keeps the best medal: bronze then gold is gold, gold then bronze stays gold, a call-off changes nothing', () => {
    town();
    recordMedal(w, 'fair', 'bronze');
    recordMedal(w, 'fair', 'gold');
    expect(bestMedal(w.bigEventLog.fair)).toBe('gold');
    recordMedal(w, 'fair', 'bronze');
    expect(bestMedal(w.bigEventLog.fair)).toBe('gold');
    expect(w.bigEventLog.fair!.medal).toBe('bronze');                        // the last one, for the card's history
    recordMedal(w, 'fair', null);
    expect(bestMedal(w.bigEventLog.fair)).toBe('gold');
    expect(bigEventPcMult(w)).toBeCloseTo(1.06);
    expect(w.bigEventLog.fair!.held).toBe(3);
    // A city whose only fair was called off gets nothing.
    w.bigEventLog = {};
    recordMedal(w, 'fair', null);
    expect(bigEventPcMult(w)).toBe(1);
    expect(bigEventLift(w)).toBeNull();
  });

  it('counts a finished fair in an old save from its last medal', () => {
    town();
    const old = serialize(w);
    old.bigEventLog = { fair: { tick: 500, medal: 'silver', held: 1 } };     // before lasting bonuses: no `best`
    const back = deserialize(old);
    expect(bigEventPcMult(back)).toBeCloseTo(1.04);
    expect(bigEventLift(back)!.amount).toBe(10);
  });

  it('lifts land value within 16 tiles of the fairground while it stands; the PC stays without it', () => {
    town();
    recordMedal(w, 'fair', 'gold');
    const lift = bigEventLift(w)!;
    expect(lift.amount).toBe(15);
    expect(lift.radius).toBe(16);
    expect(landValueFair(w, 22, 31)).toMatchObject({ medal: 'gold' });
    expect(landValueFair(w, 22, 31)!.points).toBeGreaterThan(5);
    expect(lastingLiftAt(w, 80, 31)).toBeNull();                             // out of reach
    new BulldozeCommand(20, 24).execute(w);
    expect(w.buildings.some((b) => b.kind === BUILDING_FAIRGROUND)).toBe(false);
    expect(bigEventLift(w)).toBeNull();
    expect(landValueFair(w, 22, 31)).toBeNull();
    expect(bigEventPcMult(w)).toBeCloseTo(1.06);                             // it belongs to the medal
    expect(w.placeBuilding(50, 24, BUILDING_FAIRGROUND)).toBe(true);        // rebuilt elsewhere: the lift is there
    expect(Math.abs(bigEventLift(w)!.x - 52.5)).toBeLessThan(2);
    expect(landValueFair(w, 52, 31)).not.toBeNull();
  });

  it('runs the 120-day boom first: the bigger lift counts, nobody gets less than before', () => {
    town();
    recordMedal(w, 'fair', 'gold');
    w.bigEventLog.fair!.payoff = { until: w.tick + 100, liftX: 22.5, liftY: 26.5, lift: true };
    expect(bigEventLift(w)!.amount).toBe(FAIR_DEF.rewards.gold.lift);         // 20 while the boom runs
    w.tick += 200;
    expect(bigEventLift(w)!.amount).toBe(15);
  });

  it('adds up with the marathon\'s, each its own kind of bonus', () => {
    town();
    recordMedal(w, 'fair', 'gold');
    recordMedal(w, 'marathon', 'silver');
    expect(bigEventPcMult(w)).toBeCloseTo(1.06);                             // the marathon's has no PC part
    expect(bigEventShopMult(w)).toBeCloseTo(1.15);                           // the fair's has no shop part
    const back = deserialize(serialize(w));
    expect(bigEventPcMult(back)).toBeCloseTo(1.06);
    expect(bigEventShopMult(back)).toBeCloseTo(1.15);
  });

  it('says on the card what the city has for good and what the next medal gives, or what each gives', () => {
    town();
    expect(fairLastingLines(w).join(' ')).toMatch(/\+6%.*\+4%.*\+2%/);
    recordMedal(w, 'fair', 'silver');
    const lines = fairLastingLines(w);
    expect(lines[0]).toMatch(/4%/);
    expect(lines[1]).toMatch(/\+6%/);
    recordMedal(w, 'fair', 'gold');
    expect(fairLastingLines(w).length).toBe(1);                              // gold: nothing higher to offer
  });
});
