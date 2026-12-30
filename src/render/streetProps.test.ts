import { afterEach, describe, expect, it, vi } from 'vitest';
import { World } from '../sim/World';
import { ROAD_AVENUE, ROAD_STREET, TERRAIN_GRASS, ZONE_C } from '../sim/constants';

let feel: { feel: string; strength: number } | null = null;
vi.mock('../sim/people', () => ({ feelAt: () => feel, FEELS: [], peopleMap: () => null }));
import { streetAt } from './streetProps';

describe('street props', () => {
  const w = new World(64, 64, 3);
  w.layers.terrain.fill(TERRAIN_GRASS);
  for (let x = 4; x < 40; x++) {
    w.setRoad(x, 10, ROAD_STREET); w.setRoad(x, 20, ROAD_AVENUE);
    const n = w.grid.idx(x, 9); w.layers.zone[n] = ZONE_C; w.layers.devLevel[n] = 3;
  }
  const along = (y: number) => Array.from({ length: 30 }, (_, k) => streetAt(w, 6 + k, y));
  afterEach(() => { feel = null; });

  it('has none where a place has no feel, or a feel with no street life yet', () => {
    expect(along(10).every((s) => s === null)).toBe(true);
    feel = { feel: 'everyday', strength: 1 }; expect(along(10).every((s) => s === null)).toBe(true);
  });
  it('puts more out where the feel is strong, and the same things every time', () => {
    feel = { feel: 'hipster', strength: 1 };
    const strong = along(10);
    expect(strong.every((s) => s?.back)).toBe(true);
    expect(along(10)).toEqual(strong);
    feel = { feel: 'hipster', strength: 0 };
    const weak = along(10).filter(Boolean).length;
    expect(weak).toBeGreaterThan(0); expect(weak).toBeLessThan(30);
  });
  it('leaves wide roads alone, and shop fronts only where there are shops or homes', () => {
    feel = { feel: 'nightlife', strength: 1 };
    expect(along(20).every((s) => s === null)).toBe(true);
    w.layers.devLevel[w.grid.idx(12, 9)] = 0;
    expect(streetAt(w, 12, 10)?.back).toBeNull();
  });
});
