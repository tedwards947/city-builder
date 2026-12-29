// The car cruise (render/clay/cruise.ts): the cars stay on their loop, turn its corners without a jump, keep apart, and
// the lowrider hops now and then, on left-to-right streets only.

import { describe, it, expect } from 'vitest';
import { cruiseAt, cruiseCars, cruisePlace, CRUISE_PACE, hopLift } from '../render/clay/cruise';
import { layCourse } from '../render/clay/marathonCourse';

const W = 64;
/** A loop w×h tiles with its top left at (10, 10), clockwise; `cls(x, y)` its roads. */
const loop = (w: number, h: number, cls: (x: number, y: number) => number = () => 1) => {
  const t: number[] = [], at = (x: number, y: number): void => { t.push((10 + y) * W + 10 + x); };
  for (let x = 0; x < w - 1; x++) at(x, 0);
  for (let y = 0; y < h - 1; y++) at(w - 1, y);
  for (let x = w - 1; x > 0; x--) at(x, h - 1);
  for (let y = h - 1; y > 0; y--) at(0, y);
  return layCourse(t, W, (x, y) => (t.includes(y * W + x) ? cls(x, y) : 0));
};

describe('the car cruise', () => {
  it('goes round without a jump, streets and avenues alike', () => {
    for (const c of [loop(5, 7), loop(4, 6, (_, y) => (y === 10 ? 2 : 1))]) {
      const n = c.tiles.length, dt = 0.02;
      let step = 0, turn = 0, was: { x: number; y: number; a: number } | null = null;
      for (let sec = 0; sec < n / CRUISE_PACE + 2; sec += dt) {
        const p = cruisePlace(c, cruiseAt(c, 0, sec)), t = c.tiles[p.k]!, now = { x: t.x + p.x, y: t.y + p.y, a: p.a };
        if (was) { step = Math.max(step, Math.hypot(now.x - was.x, now.y - was.y)); turn = Math.max(turn, Math.abs(Math.atan2(Math.sin(now.a - was.a), Math.cos(now.a - was.a)))); }
        was = now;
      }
      expect(step).toBeLessThan(CRUISE_PACE * dt * 1.8);
      expect(turn).toBeLessThan(0.05);
    }
  });

  it('keeps the cars apart', () => {
    const c = loop(5, 7), n = c.tiles.length, at = Array.from({ length: cruiseCars(c) }, (_, q) => cruiseAt(c, q, 33)).sort((a, b) => a - b);
    at.forEach((s, i) => expect((at[(i + 1) % at.length]! - s + n) % n).toBeGreaterThan(0.9));
  });

  it('the lowrider hops now and then, and only on left-to-right streets', () => {
    for (const c of [loop(5, 7), loop(9, 3), loop(4, 10)]) {
      let up = 0, all = 0, hops = 0, was = 0;
      for (let sec = 0; sec < 1200; sec += 0.02) {
        const l = hopLift(c, sec), t = c.tiles[Math.floor(cruiseAt(c, 0, sec))]!;
        if (l > 0) { up++; expect(t.from % 2 === 1 && t.to % 2 === 1).toBe(true); }
        if (l > 0.9 && was <= 0.9) hops++;
        was = l; all++;
      }
      expect(hops).toBeGreaterThan(10);       // in twenty minutes
      expect(up / all).toBeLessThan(0.2);
    }
  });
});
