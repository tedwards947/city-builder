// The marathon live for every player (owner, 2026-12-27): no ?debug=true anywhere. Its card from 50k as the fair's
// from 20k, never in the practice town; saves made in debug keep their medal and its bonus; a save from before big
// events loads with none.

import { describe, it, expect, beforeEach } from 'vitest';
import { World } from '../sim/World';
import { bigEventDebug, bigEventShopMult, cleanLoadedBigEvent, lastingBonus, setBigEventDebug } from '../sim/bigEvents';
import { MARATHON, MARATHON_DEF } from '../sim/marathon';
import { COUNTY_FAIR } from '../sim/countyFair';
import { marathonCardShown, marathonCardSig } from '../ui/MarathonCard';
import { fairCardShown } from '../ui/FairCard';
import { serialize, deserialize } from '../persistence/Serializer';

beforeEach(() => setBigEventDebug(false));

describe('the marathon, live', () => {
  it('needs no debug', () => {
    expect(bigEventDebug()).toBe(false);
    expect(MARATHON_DEF.debugOnly).toBeFalsy();
  });

  it('shows its card from 50k and hides it below again, as the fair does at 20k', () => {
    const w = new World(32, 32, 1);
    for (const [pop, fair, mara] of [
      [COUNTY_FAIR.minPopulation - 1, false, false], [COUNTY_FAIR.minPopulation, true, false],
      [MARATHON.minPopulation - 1, true, false], [MARATHON.minPopulation, true, true], [MARATHON.minPopulation - 1, true, false],
    ] as const) {
      w.stats.population = pop;
      expect(fairCardShown(w)).toBe(fair);
      expect(marathonCardShown(w)).toBe(mara);
      expect(marathonCardSig(w) !== '').toBe(mara);
    }
  });

  it('never shows in the practice town', () => {
    const w = new World(32, 32, 1);
    w.stats.population = 200_000;
    w.tutorial = { step: 0, v: 2 } as never;
    expect(marathonCardShown(w)).toBe(false);
  });

  it('a save made in debug with a medal keeps it and its bonus without debug', () => {
    const w = new World(32, 32, 1);
    w.bigEventLog.marathon = { tick: 5, medal: 'silver', held: 1, best: 'gold' };
    setBigEventDebug(true);
    const text = JSON.stringify(serialize(w));
    setBigEventDebug(false);
    const back = deserialize(JSON.parse(text));
    expect(back.bigEventLog.marathon).toEqual(w.bigEventLog.marathon);
    expect(lastingBonus(back, 'marathon')?.medal).toBe('gold');
    expect(bigEventShopMult(back)).toBeCloseTo(MARATHON_DEF.rewards.gold.lasting!.shops!);
  });

  it('a save from before big events loads with none, and nothing to clean', () => {
    const w = new World(32, 32, 1);
    const save = JSON.parse(JSON.stringify(serialize(w))) as Record<string, unknown>;   // as read from an old file
    for (const k of Object.keys(save)) if (/bigEvent/i.test(k)) delete save[k];
    const back = deserialize(save as unknown as ReturnType<typeof serialize>);
    expect(back.bigEvent).toBeNull();
    expect(back.bigEventLog).toEqual({});
    cleanLoadedBigEvent(back);
    expect(lastingBonus(back, 'marathon')).toBeNull();
    expect(bigEventShopMult(back)).toBe(1);
  });
});
