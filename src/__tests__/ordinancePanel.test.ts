import './pcOffBaseline';
import { describe, it, expect } from 'vitest';
import { ordinancePrice, ordinanceUpkeep, gainLine, gainChangeText } from '../ui/OrdinancePanel';
import { pcGainWith, pcOutlook, pcGainChange } from '../ui/ordinanceGain';
import { pcTooltip } from '../ui/pcTooltip';
import { pcCap, regenPerTick } from '../sim/politics';
import { BALANCE } from '../data/balance';
import type { World } from '../sim/World';
import { ORDINANCES, enactOrdinance } from '../sim/ordinances';
import type { OrdinanceDef } from '../sim/ordinances';
import { landWorld } from './pcTestWorld';
import indexHtml from '../../index.html?raw';
import panelSource from '../ui/OrdinancePanel.ts?raw';

/** Set an ordinance's numbers for one test; returns a function that puts them back. */
function withNumbers(id: number, numbers: Partial<OrdinanceDef['numbers']>): () => void {
  const target = ORDINANCES[id].numbers as OrdinanceDef['numbers'];
  const was = { ...target };
  Object.assign(target, numbers);
  return () => { Object.assign(target, was); };
}

describe('ordinance panel', () => {
  it('prices an ordinance: what it costs to enact and to keep', () => {
    const w = landWorld();   // cap 100: upkeep is charged as the table says
    let undo = withNumbers(0, { enactCost: 20, dailyUpkeep: 0.3 });
    try { expect(ordinancePrice(w, ORDINANCES[0])).toEqual({ enact: '◆ 20', keep: '◆ 0.3 / day' }); } finally { undo(); }
    undo = withNumbers(0, { enactCost: 15, dailyUpkeep: 0.2, dailyMoney: 40 });
    try { expect(ordinancePrice(w, ORDINANCES[0])).toEqual({ enact: '◆ 15', keep: '◆ 0.2 + $40 / day' }); } finally { undo(); }
    undo = withNumbers(0, { enactCost: 10 });
    try { expect(ordinancePrice(w, ORDINANCES[0])).toEqual({ enact: '◆ 10', keep: '' }); } finally { undo(); }
  });

  it('adds up the upkeep of active ordinances, leaving out suspended ones', () => {
    const w = landWorld();
    expect(ordinanceUpkeep(w)).toBe(0);
    const [a, b] = ORDINANCES;
    const numbers = a.numbers as { dailyUpkeep: number }, numbersB = b.numbers as { dailyUpkeep: number };
    const was = [numbers.dailyUpkeep, numbersB.dailyUpkeep];
    numbers.dailyUpkeep = 0.3; numbersB.dailyUpkeep = 0.5;
    try {
      expect(enactOrdinance(w, a.id)).toBe(true);
      expect(enactOrdinance(w, b.id)).toBe(true);
      expect(ordinanceUpkeep(w)).toBeCloseTo(0.8);
      w.politics.ordinances.suspended.push(b.id);
      expect(ordinanceUpkeep(w)).toBeCloseTo(0.3);
    } finally {
      numbers.dailyUpkeep = was[0]; numbersB.dailyUpkeep = was[1];
    }
  });
});

describe('political capital gained after upkeep', () => {
  const [a, b] = ORDINANCES;
  /** A city gaining `gross` a day with no ordinances, half its cap banked; ordinance a costs 9.5 a day and b 3, both free to enact. */
  function run(test: (w: World, gross: number) => void): void {
    const P = BALANCE.politicalCapital as { baseRegen: number; satisfactionRegenBonus: number }, was = { baseRegen: P.baseRegen, bonus: P.satisfactionRegenBonus };
    P.baseRegen = 10 / BALANCE.ticksPerDay; P.satisfactionRegenBonus = 0;
    const undo = [withNumbers(0, { enactCost: 0, dailyUpkeep: 9.5, modifiers: {} }), withNumbers(1, { enactCost: 0, dailyUpkeep: 3, modifiers: {} })];
    try {
      const w = landWorld();
      w.budget.politicalCapital = pcCap(w) / 2;
      test(w, regenPerTick(w, w.stats.satisfaction) * BALANCE.ticksPerDay);
    } finally { undo.forEach((f) => f()); P.baseRegen = was.baseRegen; P.satisfactionRegenBonus = was.bonus; }
  }

  it('shows the gain after upkeep, and what one more or one fewer would make it', () => run((w, gross) => {
    expect(gross).toBeCloseTo(10);
    expect(gainLine(w)).toEqual({ text: 'Political capital: +10.0 a day', warn: false });
    expect(gainChangeText(w, b.id)).toEqual({ text: 'Political capital: +10.0 → +7.0 a day.', warning: '' });
    enactOrdinance(w, b.id);
    expect(gainLine(w)).toEqual({ text: 'Political capital: +7.0 a day', warn: false });
    expect(gainChangeText(w, b.id)).toEqual({ text: 'Political capital: +7.0 → +10.0 a day.', warning: '' });
  }));

  it('warns when little would be left, and when it would fall', () => run((w) => {
    expect(gainChangeText(w, a.id)).toEqual({ text: 'Political capital: +10.0 → +0.5 a day.', warning: 'Political capital would hardly grow.' });
    enactOrdinance(w, b.id);
    expect(gainChangeText(w, a.id).text).toBe('Political capital: +7.0 → −2.5 a day.');
    expect(gainChangeText(w, a.id).warning).toContain('fall to 0');
    enactOrdinance(w, a.id);
    expect(gainLine(w)).toEqual({ text: 'Political capital: −2.5 a day', warn: true });
    expect(gainChangeText(w, b.id).warning).toBe('');   // repealing only helps
  }));

  it('says full at the cap, but not while upkeep eats into it', () => run((w) => {
    enactOrdinance(w, b.id);
    w.budget.politicalCapital = pcCap(w);
    expect(gainLine(w).text).toBe('Political capital: full (+7.0 a day below the cap)');
    enactOrdinance(w, a.id);
    expect(gainLine(w).text).toBe('Political capital: −2.5 a day');
  }));

  it('gives the stats box the same figure, split into gain and upkeep', () => run((w) => {
    expect(pcTooltip(w)).toBe(gainLine(w).text);
    enactOrdinance(w, a.id);
    expect(pcTooltip(w)).toBe('Political capital: +0.5 a day\n+10.0 before upkeep, −9.5 ordinance upkeep');
    const P = BALANCE.politicalCapital as { overCapFadePerDay: number }, was = P.overCapFadePerDay;
    P.overCapFadePerDay = 0.1;
    try {
      w.budget.politicalCapital = pcCap(w) + 10;
      expect(pcTooltip(w).split('\n')).toEqual(['Political capital: full (+0.5 a day below the cap)', '+10.0 before upkeep, −9.5 ordinance upkeep', 'Above the cap: −10.5/day']);
    } finally { P.overCapFadePerDay = was; }
    w.budget.politicalCapital = -5;
    expect(pcTooltip(w).split('\n')[0]).toBe('in debt');
  }));

  it('leaves suspended upkeep out of today and says what comes back', () => run((w) => {
    enactOrdinance(w, b.id);
    w.budget.politicalCapital = 0;
    w.politics.ordinances.suspended.push(b.id);
    expect(pcOutlook(w)).toMatchObject({ full: false, level: 'fine' });
    expect(gainLine(w).text).toBe('Political capital: +10.0 a day · +7.0 once your ordinances resume');
    expect(pcGainChange(w, b.id)).toMatchObject({ from: expect.closeTo(7), to: expect.closeTo(10) });
  }));

  it('counts what an ordinance does to satisfaction, both ways, and the drain while in the red', () => run((w) => {
    (BALANCE.politicalCapital as { satisfactionRegenBonus: number }).satisfactionRegenBonus = 1;
    const undo = withNumbers(0, { dailyUpkeep: 0, modifiers: { satisfaction: 0.8 } });
    try {
      w.stats.satisfaction = 0.9;
      const before = pcGainWith(w, []), after = pcGainWith(w, [a.id]);
      expect(before - after).toBeCloseTo(0.9 * 0.2 * BALANCE.ticksPerDay);
      enactOrdinance(w, a.id);
      w.stats.satisfaction = 0.72;   // as the next tick would have it
      expect(pcGainWith(w, [a.id])).toBeCloseTo(after);
      expect(pcGainWith(w, [])).toBeCloseTo(before);
      const B = BALANCE.budget as { debtPcDrainPerDay: number }, was = B.debtPcDrainPerDay;
      B.debtPcDrainPerDay = 2;
      try { w.budget.money = -1; expect(pcGainWith(w, [])).toBeCloseTo(before - 2); } finally { B.debtPcDrainPerDay = was; }
    } finally { undo(); }
  }));
});

describe('ordinance panel layout', () => {
  it('keeps the switches clear of the list scrollbar, and the row is a click target', () => {
    const css = indexHtml;
    const list = css.match(/\.ord-list \{[^}]*\}/)![0];
    expect(list).toContain('scrollbar-gutter: stable');
    expect(list).toMatch(/padding-right: \d+px/);
    expect(css).toMatch(/\.ord-row\.clickable \{ cursor: pointer; \}/);
    expect(panelSource).toMatch(/row\.addEventListener\('click'/);
  });
});
