// The basketball in the Games' arena (render/clay/basketball.ts): it must look like people playing, not teleporting.

import { describe, it, expect } from 'vitest';
import { basketballAt, COURT_D, COURT_W, goesIn, TURN } from '../render/clay/basketball';
import { sceneAt } from '../render/clay/arenaArt';
import { showAt, SHOW_DAYS, SHOWS, SmoothDays } from '../render/clay/arenaShows';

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

describe('what is on once the Games are over', () => {
  it('goes round in order, each show for its days, and only changes the floor when nobody is in', () => {
    const dt = 1 / 40, seen: string[] = [];
    let was = showAt(0, 0);
    for (let d = 0; d < SHOW_DAYS * 9; d += dt) {
      const s = showAt(d, 0);
      if (seen.at(-1) !== s.use) { if (seen.length) { expect(s.use).toBe(was.next); expect(was.turn).toBeGreaterThan(0.97); } seen.push(s.use); }
      if (s.turn > 0) expect(s.full + s.act).toBe(0);
      expect(Math.abs(s.full - was.full)).toBeLessThan(0.08);
      expect(Math.abs(s.act - was.act)).toBeLessThan(0.16);
      was = s;
    }
    expect(seen.slice(0, 5)).toEqual([...SHOWS, SHOWS[0]]);
  });

  it('two arenas are not in step, and an empty one stays empty', () => {
    expect(showAt(12, 5000)).not.toEqual(showAt(12, 5004));
    for (let d = 0; d < 20; d += 0.1) { const s = showAt(d, 0); if (s.use === 'quiet') expect(s.full).toBe(0); }
  });

  it('runs smoothly between ticks, never backwards, and stops while paused', () => {
    const c = new SmoothDays(8);
    let last = c.at(100, 0, 1);
    for (let now = 16; now < 3000; now += 16) { const d = c.at(100 + Math.floor(now / 500), now, 1); expect(d).toBeGreaterThanOrEqual(last); expect(d - last).toBeLessThan(0.02); last = d; }
    expect(c.at(105, 9000, 0)).toBe(last);
    expect(c.at(105, 9016, 1) - last).toBeLessThan(0.02);
  });

  it('the duellists stay on the stage, apart, and never jump', () => {
    let was = sceneAt(0);
    for (let s = 0.05; s < 60; s += 0.05) {
      const m = sceneAt(s);
      expect(m.left).toBeGreaterThan(0.2); expect(m.right).toBeLessThan(0.9); expect(m.right - m.left).toBeGreaterThan(0.1);
      expect(Math.abs(m.left - was.left)).toBeLessThan(0.02);
      was = m;
    }
  });
});
