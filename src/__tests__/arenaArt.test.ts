// The basketball in the Games' arena (render/clay/basketball.ts): it must look like people playing, not teleporting.

import { describe, it, expect } from 'vitest';
import { basketballAt, COURT_D, COURT_W, goesIn, TURN } from '../render/clay/basketball';

describe('basketballAt', () => {
  it('keeps everyone on the court at a human speed, and the ball never jumps', () => {
    const dt = 0.05, was = new Float32Array(23);
    let fastest = 0, ballStep = 0, out = 0;
    for (let k = 0; k <= TURN * 40 / dt; k++) {
      const m = basketballAt(k * dt);
      for (let i = 0; i < 10; i++) {
        const x = m.players[i * 2]!, y = m.players[i * 2 + 1]!;
        if (x < 0 || x > COURT_W || y < 0 || y > COURT_D) out++;
        if (k) fastest = Math.max(fastest, Math.hypot(x - was[i * 2]!, y - was[i * 2 + 1]!) / dt);
      }
      if (k) ballStep = Math.max(ballStep, Math.hypot(m.ball[0]! - was[20]!, m.ball[1]! - was[21]!, m.ball[2]! - was[22]!));
      was.set(m.players); was.set(m.ball, 20);
    }
    expect(out).toBe(0);
    expect(fastest).toBeLessThan(10);
    expect(ballStep).toBeLessThan(1.6);
  });

  it('ends some possessions with a basket and some without', () => {
    const made = Array.from({ length: 40 }, (_, n) => goesIn(n)).filter(Boolean).length;
    expect(made).toBeGreaterThan(12);
    expect(made).toBeLessThan(34);
  });
});
