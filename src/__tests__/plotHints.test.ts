import { describe, it, expect } from 'vitest';
import { World } from '../sim/World';
import { startAnnex, firstPlotAffordable, packAnnex, unpackAnnex, plots, plotBlocker, buyPlot } from '../sim/annex';
import { lockedMouthBeside } from '../sim/connections';
import { BALANCE } from '../data/balance';

function city(): World {
  const w = new World(128, 128, 5), before = BALANCE.annex.enabled;
  Object.assign(BALANCE.annex, { enabled: true });
  try { startAnnex(w); } finally { Object.assign(BALANCE.annex, { enabled: before }); }
  return w;
}

describe('telling a city it can afford a plot', () => {
  it('only with the money and the political capital, only before the first purchase, and remembers it was said', () => {
    const w = city();
    w.budget.money = 0; w.budget.politicalCapital = 1000;
    expect(firstPlotAffordable(w)).toBe(false);
    w.budget.money = 1e9; w.budget.politicalCapital = 0;
    expect(firstPlotAffordable(w)).toBe(false);
    w.budget.politicalCapital = 1000;
    expect(firstPlotAffordable(w)).toBe(true);
    const list = plots(w);
    buyPlot(w, list.find((p) => p.land > 0 && plotBlocker(w, p.id, list) === null)!.id);
    expect(firstPlotAffordable(w)).toBe(false);
    expect(unpackAnnex(w, packAnnex(w))!.toldAffordable).toBeUndefined();
    w.annex!.toldAffordable = true;
    expect(unpackAnnex(w, packAnnex(w))!.toldAffordable).toBe(true);
  });
});

describe('a street beside a locked freeway mouth', () => {
  it('is told when freeways open, and not once they have', () => {
    const w = new World(128, 128, 5);
    w.connections = [{ kind: 'freeway', tile: 10, edge: 0, unlockAt: 20000 }];
    expect(lockedMouthBeside(w, 10, 1)).toBe(20000);
    expect(lockedMouthBeside(w, 12, 0)).toBe(20000);   // beside the mouth's second tile
    expect(lockedMouthBeside(w, 20, 20)).toBe(0);
    w.stats.population = 20000;
    expect(lockedMouthBeside(w, 10, 1)).toBe(0);
  });
});
