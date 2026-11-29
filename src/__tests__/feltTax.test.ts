// The felt tax (owner 2026-11-29: "that's a quarter"): growth follows the mean of the tax level sampled once
// a day over the last BALANCE.tax.level.feltDays (90) days; income follows the level at once. Samples are
// kept only while the felt tax differs from the level, so normal play and old saves store nothing.

import { describe, it, expect } from 'vitest';
import { World } from '../sim/World';
import { EconomySystem } from '../sim/systems/EconomySystem';
import { feltTax, feltTaxDaysToMatch, sampleTax, setTaxLevel, taxEffect, taxIncomeMult } from '../sim/tax';
import { serialize, deserialize } from '../persistence/Serializer';
import { BALANCE } from '../data/balance';

const DAYS = BALANCE.tax.level.feltDays;
const days = (w: World, n: number) => { for (let k = 0; k < n; k++) sampleTax(w); };

describe('the felt tax', () => {
  it('is a quarter long', () => {
    expect(DAYS).toBe(90);
  });

  it('is the level itself in normal play, with nothing stored', () => {
    const w = new World(16, 16, 1);
    expect(feltTax(w)).toBe(BALANCE.tax.level.neutral);
    days(w, 200);
    expect(w.budget.taxSamples).toBeUndefined();
    expect(feltTaxDaysToMatch(w)).toBe(0);
  });

  it('moves a ninetieth of the step a day after a change, and matches after a quarter', () => {
    const w = new World(16, 16, 1);
    setTaxLevel(w, 19);
    expect(feltTax(w)).toBe(10);                     // nothing felt until the first day's sample
    expect(feltTaxDaysToMatch(w)).toBe(DAYS);
    days(w, 30);
    expect(feltTax(w)).toBeCloseTo(10 + 9 * 30 / DAYS);
    expect(feltTaxDaysToMatch(w)).toBe(DAYS - 30);
    days(w, DAYS - 30);
    expect(feltTax(w)).toBe(19);
    expect(w.budget.taxSamples).toBeUndefined();     // full at the level again: nothing kept
    expect(taxEffect(w).feltLevel).toBe(19);
  });

  it('a high rate for a while still weighs on growth for a quarter after going back to neutral', () => {
    const w = new World(16, 16, 1);
    setTaxLevel(w, 20);
    days(w, 150);
    setTaxLevel(w, 10);
    expect(feltTax(w)).toBe(20);
    days(w, 45);
    expect(feltTax(w)).toBeCloseTo(15);
    expect(feltTaxDaysToMatch(w)).toBe(DAYS - 45);
    expect(taxEffect(w).feltDaysToMatch).toBe(DAYS - 45);
  });

  it('income follows the level at once', () => {
    const w = new World(16, 16, 1);
    const eco = new EconomySystem();
    setTaxLevel(w, 15);
    w.tick = 1; eco.update(w);
    expect(feltTax(w)).toBe(10);
    expect(taxIncomeMult(w.budget.taxLevel)).toBe(1.5);
  });

  it('EconomySystem takes the sample once a day', () => {
    const w = new World(16, 16, 1);
    const eco = new EconomySystem();
    setTaxLevel(w, 14);
    for (let t = 1; t <= BALANCE.ticksPerDay * 3; t++) { w.tick = t; eco.update(w); }
    expect(w.budget.taxSamples!.length).toBe(DAYS);
    expect(feltTax(w)).toBeCloseTo(10 + 4 * 3 / DAYS);
  });

  it('saves and loads, and an old save without samples starts full at its level', () => {
    const w = new World(16, 16, 1);
    setTaxLevel(w, 18);
    days(w, 20);
    const back = deserialize(serialize(w));
    expect(feltTax(back)).toBeCloseTo(feltTax(w));
    expect(feltTaxDaysToMatch(back)).toBe(DAYS - 20);

    const old = new World(16, 16, 1);
    old.budget.taxLevel = 16;                        // saved before the felt tax existed
    const loaded = deserialize(serialize(old));
    expect(loaded.budget.taxSamples).toBeUndefined();
    expect(feltTax(loaded)).toBe(16);
  });
});
