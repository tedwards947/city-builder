// The swimming in the aquatics center (render/clay/swimming.ts): it must look like people, not teleporting.

import { describe, it, expect } from 'vitest';
import { BATHERS, bathersAt, DIVE, diverAt, LANES, POOL_LENGTH, RACE, raceAt } from '../render/clay/swimming';

describe('the pool', () => {
  it('races stay in the pool, never jump, and swim at a believable speed', () => {
    const dt = 0.05, was = new Float64Array(LANES);
    let step = 0, swim = 0, out = 0;
    for (let k = 0; k <= RACE * 12 / dt; k++) raceAt(k * dt).forEach((s, i) => {
      if (s.x < -1 || s.x > POOL_LENGTH) out++;
      if (k) { const v = Math.abs(s.x - was[i]!) / dt; step = Math.max(step, v); if (s.is === 'swim') swim = Math.max(swim, v); }
      was[i] = s.x;
    });
    expect(out).toBe(0);
    expect(step).toBeLessThan(6);     // off the blocks
    expect(swim).toBeLessThan(4.5);
  });

  it('divers leave from their board, hit the water, and come up again', () => {
    const heights = [3.6, 6.8, 10], boards = new Set<number>();
    for (let n = 0; n < 30; n++) {
      let last = 99, splashed = false;
      for (let t = 0; t < DIVE; t += 0.05) {
        const d = diverAt(n * DIVE + t, heights);
        boards.add(d.board);
        if (d.is === 'walk') expect(d.up).toBe(heights[d.board]);
        if (d.is === 'fall') { if (last !== 99) expect(Math.abs(d.up - last)).toBeLessThan(0.7); last = d.up; }
        if (d.splash >= 0) splashed = true;
      }
      expect(splashed).toBe(true);
    }
    expect(boards.size).toBe(3);
  });

  it('bathers stay in the water and drift slowly', () => {
    const was = new Float64Array(BATHERS * 2);
    let fastest = 0, out = 0;
    for (let k = 0; k < 4000; k++) bathersAt(k * 0.1).forEach((b, i) => {
      if (b.x < 0.02 || b.x > 0.98 || b.y < 0.02 || b.y > 0.98) out++;
      if (k && b.is !== 'swim') fastest = Math.max(fastest, Math.abs(b.x - was[i * 2]!) + Math.abs(b.y - was[i * 2 + 1]!));
      was[i * 2] = b.x; was[i * 2 + 1] = b.y;
    });
    expect(out).toBe(0);
    expect(fastest * 10 * POOL_LENGTH).toBeLessThan(2);
  });
});
