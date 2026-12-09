// The growth ladder (sim/growthLadder.ts): the city's title by its largest population so far, announced once a
// rung, and the real cities it grows past in between.

import { describe, it, expect } from 'vitest';
import { World } from '../sim/World';
import { BALANCE } from '../data/balance';
import { payMilestones } from '../sim/politics';
import { cityRung, nextRung, hasReachedRung, rungAt, rungs } from '../sim/growthLadder';
import { serialize, deserialize } from '../persistence/Serializer';
import { rungText, biggerThanText } from '../ui/MilestoneBanner';
import { en } from '../i18n/locales/en';

function city() {
  const w = new World(16, 16, 1);
  const news: string[] = [];
  w.events.on('cityRung', (p) => news.push('rung:' + (p as { id: string }).id));
  w.events.on('biggerThan', (p) => news.push('bigger:' + (p as { id: string }).id));
  const grow = (population: number) => { w.stats.population = population; payMilestones(w); };
  return { w, news, grow };
}

describe('the growth ladder', () => {
  it("has the owner's rungs", () => {
    expect(rungs().map((r) => [r.id, r.population])).toEqual([
      ['town', 5000], ['city', 20000], ['bigCity', 50000], ['metropolis', 100000], ['megacity', 250000], ['worldCity', 500000],
    ]);
    expect(rungAt(4999)).toBe(null);
    expect(rungAt(5000)?.id).toBe('town');
    expect(rungAt(260_000)?.id).toBe('megacity');
  });

  it('announces each rung once, as the city first reaches it, and keeps the title when the city shrinks', () => {
    const { w, news, grow } = city();
    grow(4000);
    expect(cityRung(w)).toBe(null);
    expect(nextRung(w)?.id).toBe('town');
    grow(5200);
    expect(news).toEqual(['rung:town']);
    expect(cityRung(w)?.id).toBe('town');
    grow(3000);                                          // half the town leaves
    grow(5300);
    expect(news).toEqual(['rung:town']);
    expect(cityRung(w)?.id).toBe('town');
    expect(hasReachedRung(w, 'town')).toBe(true);
    expect(hasReachedRung(w, 'city')).toBe(false);
    expect(hasReachedRung(w, 'nope')).toBe(false);
    w.stats.population = 100;
    expect(cityRung(w)?.id).toBe('town');
  });

  it('says which real city was passed between rungs: one piece of news a step, the rung first', () => {
    const { news, grow } = city();
    grow(5100); grow(9000);
    expect(news).toEqual(['rung:town', 'bigger:banff']);
    grow(19_000);                                        // past Tórshavn
    grow(45_000);                                        // past the City rung and two real cities at once: the rung only
    expect(news).toEqual(['rung:town', 'bigger:banff', 'bigger:torshavn', 'rung:city']);
    grow(49_000);
    expect(news.length).toBe(4);                         // Juneau and Monaco were passed in that jump: not brought up again
    grow(130_000);                                       // two rungs at once: the higher
    expect(news[4]).toBe('rung:metropolis');
    grow(180_000);                                       // two real cities at once: the larger
    expect(news[5]).toBe('bigger:kamakura');
  });

  it('a rung at a milestone carries its reward', () => {
    const { w, grow } = city();
    let reward = -1;
    w.events.on('cityRung', (p) => { reward = (p as { reward: number }).reward; });
    w.stats.population = 5000;
    payMilestones(w, [{ population: 5000, reward: 80 }, { population: 2500, reward: 60 }]);
    expect(reward).toBe(80);
    grow(20_000);
    expect(reward).toBe(BALANCE.politicalCapital.milestones.find((m) => m.population === 20_000)?.reward ?? 0);
  });

  it('the title is saved with the city (its peak population), and a loaded city announces nothing it had passed', () => {
    const { w, grow } = city();
    grow(60_000);
    w.stats.population = 20;
    const loaded = deserialize(JSON.parse(JSON.stringify(serialize(w))));
    expect(cityRung(loaded)?.id).toBe('bigCity');
    const news: string[] = [];
    loaded.events.on('cityRung', () => news.push('rung'));
    loaded.events.on('biggerThan', () => news.push('bigger'));
    loaded.stats.population = 59_000;
    payMilestones(loaded);
    expect(news).toEqual([]);
  });

  it('every rung and real city has its strings, and the real cities keep clear of the rungs and each other', () => {
    for (const r of BALANCE.growthLadder.rungs) {
      expect(en.ui.ladder.titles[r.id as 'town']).toBeTruthy();
      expect(en.ui.ladder.reached[r.id as 'town']).toBeTruthy();
    }
    const all = [...BALANCE.growthLadder.rungs, ...BALANCE.growthLadder.biggerThan].sort((a, b) => a.population - b.population);
    for (const c of BALANCE.growthLadder.biggerThan) expect(en.ui.ladder.cities[c.id as 'banff']).toBeTruthy();
    for (let k = 1; k < all.length; k++) expect(all[k].population / all[k - 1].population).toBeGreaterThan(1.05);
    expect(BALANCE.growthLadder.biggerThan.length).toBeGreaterThanOrEqual(15);
    expect(rungText({ id: 'city', population: 20000, reward: 0 })).toEqual({ title: 'Your town is now a City', body: '20,000 residents' });
    expect(biggerThanText({ id: 'reykjavik', population: 140000 })).toEqual({ title: 'Bigger than Reykjavík', body: 'Your city has passed Reykjavík (about 140,000 residents).' });
  });
});
