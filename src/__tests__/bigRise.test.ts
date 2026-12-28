// How far big buildings rise, when they fade, and what hides a marathon's barriers (render/bigRise.ts, clay/marathonArt.ts).

import { describe, it, expect } from 'vitest';
import { columnRises, hidesRoad, standsOver } from '../render/bigRise';
import { drawRaceTile, type RaceDay } from '../render/clay/marathonArt';
import { LateDraws } from '../render/lateDraws';
import { layCourse } from '../render/clay/marathonCourse';
import { ROAD_STREET } from '../sim/constants';

const HOTEL = 46, T = 20;   // 3×3

describe('the rise measured from a picture', () => {
  // Four rows of tiles above the back edge; column 1 solid from 38 px up, column 2 only a thin mast and steam.
  const alpha = (x: number, y: number): number => {
    const up = 80 - y;
    if (x < 20) return up <= 4 ? 255 : 0;
    if (x < 40) return up <= 38 ? 255 : 0;
    return x === 50 ? 255 : 90;
  };
  it('is the highest solid row of each column, in tiles', () => { expect(columnRises(alpha, 3, T)).toEqual([0.2, 1.9, 0]); });
});

describe('a building fades', () => {
  const rises = [0.8, 1.9, 0.1], over = (tx: number, ty: number, r: number[] = rises): boolean => standsOver(HOTEL, 0, 10, 10, r, tx, ty);
  it('while the pointer is on a tile it stands in front of', () => {
    expect(over(11, 9)).toBe(true);
    expect(over(11, 8)).toBe(true);
    expect(over(11, 7)).toBe(false);
    expect(over(10, 9)).toBe(true);
    expect(over(10, 8)).toBe(false);
  });
  it('but not from its own ground, from in front, from beside it, or behind a low wing', () => {
    for (const [x, y] of [[11, 10], [11, 12], [11, 13], [9, 9], [13, 9], [12, 9]]) expect(over(x, y)).toBe(false);
  });
  it('and never when all of it is low', () => { expect(over(11, 9, [0.7, 0.75, 0.7])).toBe(false); });
});

it('a flat roof goes under the near pavement of the road behind; anything higher hides it', () => {
  expect(hidesRoad([0.2, 0.34, 0.1])).toBe(false);
  expect(hidesRoad([0.1, 0.53])).toBe(true);
});

describe('race day', () => {
  // A stand-in canvas that notes each drawing; the near pavement is the second picture of a tile.
  const g = globalThis as { document?: unknown };
  const ctx = (log: string[]): CanvasRenderingContext2D => new Proxy({ canvas: {} } as Record<string, unknown>, {
    get: (o, k) => (k in o ? o[k as string] : k === 'globalAlpha' ? 1 : (...a: unknown[]) => { if (k === 'drawImage') log.push(String(a.length)); return { data: [], addColorStop: () => {} }; }),
    set: (o, k, v) => { o[k as string] = v; return true; },
  }) as unknown as CanvasRenderingContext2D;
  const W = 20, loop: number[] = [];
  for (let x = 3; x < 12; x++) loop.push(3 * W + x);
  for (let y = 4; y < 9; y++) loop.push(y * W + 11);
  for (let x = 10; x >= 3; x--) loop.push(8 * W + x);
  for (let y = 7; y > 3; y--) loop.push(y * W + 3);
  const at = new Set(loop), course = layCourse(loop, W, (x, y) => (at.has(y * W + x) ? ROAD_STREET : 0));
  const race: RaceDay = { course, wave: false, crowd: 0, sec: 0, tile: 32, dpr: 1 };
  const draws = (after: number | null): number[] => {
    const was = g.document, log: string[] = [], c = ctx(log), out: number[] = [], late = new LateDraws();
    g.document = { createElement: () => ({ width: 0, height: 0, getContext: () => ctx([]) }) };
    try {
      drawRaceTile(c, race, 3 * W + 5, 0, 0, 0, after === null ? null : (draw) => late.add(after, draw)); out.push(log.length);
      for (const row of [3, 4, 5, Infinity]) { late.flush(c, row); out.push(log.length); }
    } finally { g.document = was; }
    return out;
  };
  it('draws the near pavement once, after the row it waits for, so what stands further forward covers it', () => {
    expect(draws(4)).toEqual([1, 1, 2, 2, 2]);
    expect(draws(5)).toEqual([1, 1, 1, 2, 2]);
  });
  it('draws it at once behind something tall', () => { expect(draws(null)).toEqual([2, 2, 2, 2, 2]); });
});
