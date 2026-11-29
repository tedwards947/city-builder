// The felt tax (owner 2026-11-29: "that's a quarter"): growth follows the mean of the tax level sampled once
// a day over the last BALANCE.tax.level.feltDays (90) days, one-sided: a rise is felt at once, a cut eases
// over the quarter. Income follows the level at once. Samples are kept only while the felt tax differs from
// the level, so normal play and old saves store nothing.

import { describe, it, expect } from 'vitest';
import { World } from '../sim/World';
import { EconomySystem } from '../sim/systems/EconomySystem';
import { feltTax, feltTaxDaysToMatch, sampleTax, setTaxLevel, taxEffect, taxIncomeMult } from '../sim/tax';
import { serialize, deserialize } from '../persistence/Serializer';
import { BALANCE } from '../data/balance';

const DAYS = BALANCE.tax.level.feltDays;
const days = (w: World, n: number) => { for (let k = 0; k < n; k++) sampleTax(w); };
/** A city that has been at `level` for a long time. */
const cityAt = (level: number) => { const w = new World(16, 16, 1); w.budget.taxLevel = level; return w; };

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

  it('a rise is felt at once', () => {
    const w = new World(16, 16, 1);
    setTaxLevel(w, 19);
    expect(feltTax(w)).toBe(19);
    expect(feltTaxDaysToMatch(w)).toBe(0);
    expect(w.budget.taxSamples).toBeUndefined();
  });

  it('a cut eases a ninetieth of the step a day, and matches after a quarter', () => {
    const w = cityAt(19);
    setTaxLevel(w, 10);
    expect(feltTax(w)).toBe(19);                     // nothing eased until the first day's sample
    expect(feltTaxDaysToMatch(w)).toBe(DAYS);
    days(w, 30);
    expect(feltTax(w)).toBeCloseTo(19 - 9 * 30 / DAYS);
    expect(feltTaxDaysToMatch(w)).toBe(DAYS - 30);
    expect(taxEffect(w).feltDaysToMatch).toBe(DAYS - 30);
    days(w, DAYS - 30);
    expect(feltTax(w)).toBe(10);
    expect(w.budget.taxSamples).toBeUndefined();     // full at the level again: nothing kept
    expect(taxEffect(w).feltLevel).toBe(10);
  });

  it('a short spell at a high rate is felt in full, then eases for a quarter after the cut', () => {
    const w = new World(16, 16, 1);
    setTaxLevel(w, 20);
    days(w, 10);
    setTaxLevel(w, 10);
    expect(feltTax(w)).toBe(20);
    days(w, 45);
    expect(feltTax(w)).toBeCloseTo(15);
  });

  it('a rise during the easing is felt at once and eases from there', () => {
    const w = cityAt(20);
    setTaxLevel(w, 10);
    days(w, 60);                                     // felt 20 − 10 × 60/90 ≈ 13.3
    setTaxLevel(w, 15);
    expect(feltTax(w)).toBeCloseTo((30 * 20 + 60 * 15) / DAYS);   // the days below 15 count as 15
    expect(feltTax(w)).toBeGreaterThanOrEqual(15);
    days(w, 30);
    expect(feltTax(w)).toBe(15);
  });

  it('never feels less than the level', () => {
    const w = cityAt(20);
    const path = [12, 18, 8, 14, 20, 10, 16, 5];
    for (const level of path) {
      setTaxLevel(w, level);
      for (let d = 0; d < 17; d++) { sampleTax(w); expect(feltTax(w)).toBeGreaterThanOrEqual(level); }
    }
  });

  it('income follows the level at once', () => {
    const w = cityAt(15);
    const eco = new EconomySystem();
    setTaxLevel(w, 10);
    w.tick = 1; eco.update(w);
    expect(feltTax(w)).toBe(15);
    expect(taxIncomeMult(w.budget.taxLevel)).toBe(1);
  });

  it('EconomySystem takes the sample once a day', () => {
    const w = cityAt(14);
    const eco = new EconomySystem();
    setTaxLevel(w, 10);
    for (let t = 1; t <= BALANCE.ticksPerDay * 3; t++) { w.tick = t; eco.update(w); }
    expect(w.budget.taxSamples!.length).toBe(DAYS);
    expect(feltTax(w)).toBeCloseTo(14 - 4 * 3 / DAYS);
  });

  it('saves and loads, and an old save without samples starts full at its level', () => {
    const w = cityAt(18);
    setTaxLevel(w, 10);
    days(w, 20);
    const back = deserialize(serialize(w));
    expect(feltTax(back)).toBeCloseTo(feltTax(w));
    expect(feltTaxDaysToMatch(back)).toBe(DAYS - 20);

    const old = cityAt(16);                          // saved before the felt tax existed
    const loaded = deserialize(serialize(old));
    expect(loaded.budget.taxSamples).toBeUndefined();
    expect(feltTax(loaded)).toBe(16);
  });
});
