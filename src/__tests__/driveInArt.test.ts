// The drive-in's day (render/clay/driveInArt.ts): never empty, full whenever a film is on, and it lets a quiet city rest.

import { describe, it, expect } from 'vitest';
import { DRIVE_IN_ROUND, driveInAt, Fades } from '../render/clay/driveInArt';

describe('the drive-in', () => {
  it('always has cars, and is full whenever a film is on', () => {
    let films = 0, quiet = 0;
    for (let tick = 0; tick < DRIVE_IN_ROUND; tick++) {
      const [film, a, b, c] = driveInAt(tick);
      expect(a).toBe(true);
      if (film) { expect(b && c).toBe(true); films++; }
      if (!b && !c) quiet++;
    }
    expect(films / DRIVE_IN_ROUND).toBeGreaterThan(0.3);
    expect(quiet / DRIVE_IN_ROUND).toBeGreaterThan(0.3);
  });

  it('asks for frames only while something fades, and nothing pops while it is watched', () => {
    const f = new Fades(), rounds = 4;
    // Two ticks a second, a draw on every one, and 20 frames a second while it asks for them.
    let now = 0, moving = 0, step = 0, was: number[] | null = null;
    while (now < rounds * DRIVE_IN_ROUND * 500) {
      const shares = f.step(driveInAt(Math.floor(now / 500)), now), dt = f.moving ? 50 : 500 - now % 500;
      if (was) step = Math.max(step, ...shares.map((s, k) => Math.abs(s - was![k]!)));
      if (f.moving) moving += dt;
      was = shares; now += dt;
    }
    expect(moving / now).toBeGreaterThan(0);
    expect(moving / now).toBeLessThan(0.1);
    expect(step).toBeLessThan(0.1);
  });

  it('changes at once when nobody was looking', () => {
    const f = new Fades();
    f.step([false], 0);
    expect(f.step([true], 60_000)).toEqual([1]);
    expect(f.moving).toBe(false);
  });
});
