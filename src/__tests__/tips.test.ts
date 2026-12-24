// The first city's three tips: each said once, never in a tutorial city or behind the title.

import { describe, it, expect } from 'vitest';
import { World } from '../sim/World';
import { Tips, type TipId } from '../ui/Tips';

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
});
