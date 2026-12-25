// The cards for newly unlocked capstones and landmarks (ui/unlockNews.ts), and what the toolbar lists (owner 2026-12-25).

import { describe, it, expect, beforeEach, afterEach } from 'vitest';
import type { World } from '../sim/World';
import { UnlockNews, unlockedBetween, unlockText } from '../ui/unlockNews';
import { TOOLBAR, capstoneLocks, onePerCity, type ToolbarItem } from '../ui/Toolbar';
import { payMilestones } from '../sim/politics';
import { landWorld } from './pcTestWorld';

let w: World, news: UnlockNews;
const grow = (n: number) => { w.stats.population = n; payMilestones(w); };
beforeEach(() => { w = landWorld(16); news = new UnlockNews(); news.setWorld(w); });

describe('unlock cards', () => {
  it('tells each capstone once, as the city first reaches it', () => {
    grow(9999); expect(news.check()).toEqual([]);
    grow(10000); expect(news.check()).toEqual([{ kind: 'capstones', tools: ['sewageWorks'] }]);
    expect(news.check()).toEqual([]);
    w.stats.population = 5000; payMilestones(w); grow(10001);
    expect(news.check()).toEqual([]);
    grow(12500); expect(news.check()).toEqual([{ kind: 'capstones', tools: ['waterworks'] }]);
  });
  it('tells the landmarks with the first rung that has a released one, and never again', () => {
    expect(unlockedBetween(49999, 50000)).toEqual([{ kind: 'landmarks' }]);
    expect(unlockedBetween(50000, 1e7)).toEqual([]);
  });
  it('leaves to a milestone or a rung what unlocks at its population', () => {
    grow(9000); news.check();
    w.events.on('populationMilestone', (e) => { expect(news.at((e as unknown as { population: number }).population)).toEqual({ kind: 'capstones', tools: ['sewageWorks'] }); });
    grow(12600);
    expect(news.check()).toEqual([{ kind: 'capstones', tools: ['waterworks'] }]);
  });
  it('says nothing for what a loaded city had already passed', () => {
    w.politics.peakPopulation = 60000; w.stats.population = 60000;
    news.setWorld(w);
    expect(news.check()).toEqual([]);
    grow(60001); expect(news.check()).toEqual([]);
  });
  it('says nothing in the practice town', () => {
    w.tutorial = { v: 2 } as unknown as World['tutorial'];
    expect(news.at(10000)).toBeNull();
    grow(10000); expect(news.check()).toEqual([]);
  });
  it('has words for every one', () => {
    for (const u of unlockedBetween(0, 1e7)) {
      if (u.kind === 'landmarks') { expect(unlockText(u).what).not.toContain('ui.'); continue; }
      expect(u.tools).toHaveLength(7);
      for (const tool of u.tools) { const { title, what } = unlockText({ kind: 'capstones', tools: [tool] }); expect(title + what).not.toMatch(/ui\.|\{/); }
    }
  });
});

describe('capstones on the toolbar', () => {
  const list = (TOOLBAR.find((e) => e !== 'sep' && 'family' in e && e.family === 'capstones') as { items: ToolbarItem[] }).items;
  const listed = () => list.filter((i) => i.shown!()).map((i) => i.key);
  const { need, showLocked } = capstoneLocks, { built } = onePerCity;
  afterEach(() => { capstoneLocks.need = need; capstoneLocks.showLocked = showLocked; onePerCity.built = built; });

  it('lists only the unlocked and the built; with debug, all', () => {
    capstoneLocks.need = () => 1;
    expect(listed()).toEqual([]);
    capstoneLocks.need = (tool) => (tool === 'sewageWorks' ? 0 : 1);
    onePerCity.built = (tool) => tool === 'policeHq';
    expect(listed()).toEqual(['sewageWorks', 'policeHq']);
    capstoneLocks.showLocked = true;
    expect(listed()).toHaveLength(7);
  });
});
