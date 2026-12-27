import { describe, it, expect } from 'vitest';
import { buildLivingCity } from './fixtures/testCity';
import { CROSS_SPEED, pavements } from '../render/pavements';
import { ROAD_WIDTH, roadTrafficCars, TRUCK_LEN, type TrafficCar } from '../render/clay/roads';
import { ROAD_AVENUE, ROAD_HIGHWAY, ROAD_NONE, ROAD_STREET } from '../sim/constants';

describe('pavements', () => {
  it('people walk beside the road, never on it or away from it, along unbroken loops', () => {
    const { world } = buildLivingCity(), W = world.grid.width, p = pavements(world, 0);
    expect(p.at.size).toBeGreaterThan(0);
    const ends = new Map<string, number[]>();
    for (const [i, list] of p.at) for (const s of list) {
      expect(world.layers.roadClass[i]).not.toBe(ROAD_NONE);
      const cx = i % W + 0.5, cy = Math.floor(i / W) + 0.5;
      for (let k = 0; k < s.pts.length; k += 2) {
        const off = Math.max(Math.abs(s.pts[k] - cx), Math.abs(s.pts[k + 1] - cy));
        expect(off).toBeLessThanOrEqual(0.5001);
        expect(Math.max(Math.abs(s.pts[k] - cx), Math.abs(s.pts[k + 1] - cy))).toBeGreaterThanOrEqual(ROAD_WIDTH[ROAD_STREET] / 2 - 0.05);
      }
      ends.set(s.loop + ':' + s.from.toFixed(3), s.pts.slice(0, 2));
    }
    for (const list of p.at.values()) for (const s of list) {
      const next = ends.get(s.loop + ':' + (s.from + s.len).toFixed(3));
      if (next) { expect(next[0]).toBeCloseTo(s.pts[s.pts.length - 2], 4); expect(next[1]).toBeCloseTo(s.pts[s.pts.length - 1], 4); }
    }
  });
});

describe('cars at a crossing in use', () => {
  const window = ROAD_WIDTH[ROAD_AVENUE] / CROSS_SPEED + 0.6, EW = [ROAD_NONE, ROAD_AVENUE, ROAD_NONE, ROAD_AVENUE], out: TrafficCar[] = [];
  const cars = (since: number, time: number) => {
    const all: { x: number; y: number; dx: number; kind: number }[] = [];
    for (let tx = 0; tx < 30; tx++) { const n = roadTrafficCars(tx, 7, ROAD_AVENUE, EW, 0.8, 0.3, time, out, 1, { axis: 0, at: 15.5, since, window }); for (let k = 0; k < n; k++) all.push({ x: tx + out[k].x, y: out[k].y, dx: out[k].dx, kind: out[k].kind }); }
    return all;
  };
  it('the zebras are clear once those already on them have gone, until people are across', () => {
    for (let turn = 0; turn < 40; turn++) for (let s = 1.9; s < window; s += 0.3) for (const c of cars(s, 100 + turn * 17 + s)) {
      const half = c.kind === 2 ? TRUCK_LEN / 2 : 0.15, u = Math.abs(c.x - 15.5);
      expect(u - half).toBeGreaterThan(0.36);
    }
  });
  it('waiting cars do not stand in each other, and all have caught up before the next turn', () => {
    for (let turn = 0; turn < 40; turn++) {
      const list = cars(window - 0.1, 100 + turn * 17 + window).filter((c) => c.dx > 0);
      for (const y of new Set(list.map((c) => c.y))) { const xs = list.filter((c) => c.y === y && c.kind !== 2).map((c) => c.x).sort((a, b) => a - b); for (let k = 1; k < xs.length; k++) expect(xs[k] - xs[k - 1]).toBeGreaterThan(0.2); }
      const time = 100 + turn * 17 + 16.9, free: number[] = [];
      for (let tx = 0; tx < 30; tx++) { const n = roadTrafficCars(tx, 7, ROAD_AVENUE, EW, 0.8, 0.3, time, out); for (let k = 0; k < n; k++) free.push(tx + out[k].x); }
      cars(16.9, time).forEach((c, k) => expect(c.x).toBeCloseTo(free[k], 3));
    }
  });
  it('without a crossing nothing changes', () => {
    const n = roadTrafficCars(5, 7, ROAD_HIGHWAY, [0, 3, 0, 3], 0.8, 0.3, 50, out), a = out.slice(0, n).map((c) => c.x);
    const m = roadTrafficCars(5, 7, ROAD_HIGHWAY, [0, 3, 0, 3], 0.8, 0.3, 50, out, 1, null);
    expect(out.slice(0, m).map((c) => c.x)).toEqual(a);
  });
});
