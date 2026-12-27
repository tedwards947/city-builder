// The first city's three tips: each said once, never in a tutorial city or behind the title.

import { describe, it, expect } from 'vitest';
import { World } from '../sim/World';
import { Tips, EVENT_TIPS_APART_MS, type TipId } from '../ui/Tips';
import { MARATHON } from '../sim/marathon';
import type { BigEventState } from '../sim/bigEvents';

const storage = (): Storage => {
  const items = new Map<string, string>();
  return { getItem: (k: string) => items.get(k) ?? null, setItem: (k: string, v: string) => { items.set(k, v); } } as unknown as Storage;
};

describe('tips', () => {
  it('each is said once, when it first happens', () => {
    const said: TipId[] = [];
    let playing = false;
    const tips = new Tips(storage(), (id) => said.push(id), () => playing);
    const w = new World(32, 32, 1);
    tips.setWorld(w);
    w.events.emit('pcAction', { delta: -3 });
    expect(said).toEqual([]);                       // behind the title
    playing = true;
    w.events.emit('pcAction', { delta: 2 });
    w.events.emit('pcAction', { delta: -3, undo: true });
    expect(said).toEqual([]);
    w.events.emit('pcAction', { delta: -3 });
    w.events.emit('pcAction', { delta: -3 });
    w.tutorial = { step: 0 };
    w.events.emit('requestOpened', {} as never);
    delete w.tutorial;
    w.events.emit('requestOpened', {} as never);
    w.setRoad(4, 4, 1);
    tips.update(10_000);
    w.layers.congestion[w.grid.idx(4, 4)] = 200;
    tips.update(20_000);
    tips.update(30_000);
    expect(said).toEqual(['charge', 'request', 'jam']);
  });

  it('says once that the city can bid for the fair, in a city that has not', () => {
    const said: TipId[] = [], store = storage();
    const w = new World(32, 32, 1);
    const tips = new Tips(store, (id) => said.push(id), () => true);
    tips.setWorld(w);
    w.stats.population = 19_999;
    tips.update(10_000);
    expect(said).toEqual([]);
    w.stats.population = 20_000;
    tips.update(20_000);
    tips.update(30_000);
    expect(said).toEqual(['fair']);
    const later = new Tips(store, (id) => said.push(id), () => true);      // the next visit
    later.setWorld(w);
    later.update(40_000);
    expect(said).toEqual(['fair']);
    const old = new Tips(storage(), (id) => said.push(id), () => true);    // a city that has held one needs no telling
    w.bigEventLog.fair = { tick: 1, medal: 'silver', held: 1 };
    old.setWorld(w);
    old.update(50_000);
    expect(said).toEqual(['fair']);
  });

  it('says once that the city can host a marathon, never together with the fair\'s, nor in a tutorial city', () => {
    const said: TipId[] = [], store = storage();
    const w = new World(32, 32, 1);
    const tips = new Tips(store, (id) => said.push(id), () => true);
    tips.setWorld(w);
    w.stats.population = MARATHON.minPopulation - 1;
    tips.update(10_000);
    expect(said).toEqual(['fair']);                                     // only the fair's below 50k
    w.stats.population = MARATHON.minPopulation;
    tips.update(20_000);
    expect(said).toEqual(['fair']);                                     // too soon after the fair's
    tips.update(10_000 + EVENT_TIPS_APART_MS);
    expect(said).toEqual(['fair', 'marathon']);
    tips.update(200_000);
    expect(said).toEqual(['fair', 'marathon']);                         // once

    // A big city's first load: the fair's first, the marathon's a minute later, never on the same check.
    const first: TipId[] = [];
    const big = new World(32, 32, 1);
    big.stats.population = 120_000;
    const t2 = new Tips(storage(), (id) => first.push(id), () => true);
    t2.setWorld(big);
    t2.update(5_000);
    expect(first).toEqual(['fair']);
    t2.update(5_000 + EVENT_TIPS_APART_MS - 2_500);   // (checks run 2 s apart)
    expect(first).toEqual(['fair']);
    t2.update(5_000 + EVENT_TIPS_APART_MS);
    expect(first).toEqual(['fair', 'marathon']);

    // Not while another event is under way (its offer would be blocked); a city that held one needs no telling.
    const busy: TipId[] = [];
    const b = new World(32, 32, 1);
    b.stats.population = 60_000;
    b.bigEventLog.fair = { tick: 1, medal: 'gold', held: 1 };
    b.bigEvent = { kind: 'fair', phase: 'running' } as unknown as BigEventState;
    const t3 = new Tips(storage(), (id) => busy.push(id), () => true);
    t3.setWorld(b);
    t3.update(100_000);
    expect(busy).toEqual([]);
    b.bigEvent = null;
    t3.update(110_000);
    expect(busy).toEqual(['marathon']);
    const held: TipId[] = [];
    b.bigEventLog.marathon = { tick: 1, medal: 'bronze', held: 1 };
    const t4 = new Tips(storage(), (id) => held.push(id), () => true);
    t4.setWorld(b);
    t4.update(100_000);
    expect(held).toEqual([]);

    // The practice town (a tutorial city) never hears of it.
    const practice: TipId[] = [];
    const p = new World(32, 32, 1);
    p.stats.population = 60_000;
    p.tutorial = { step: 0, v: 2 } as never;
    const t5 = new Tips(storage(), (id) => practice.push(id), () => true);
    t5.setWorld(p);
    t5.update(100_000);
    t5.update(300_000);
    expect(practice).toEqual([]);
  });
});
