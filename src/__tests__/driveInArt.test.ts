// The drive-in's day (render/clay/driveInArt.ts): never empty, and full whenever a film is on.

import { describe, it, expect } from 'vitest';
import { DRIVE_IN_ROUND, driveInAt } from '../render/clay/driveInArt';

describe('the drive-in', () => {
  it('always has cars, fills for the film, and nothing pops in or out', () => {
    let films = 0, quiet = 0, step = 0, was = driveInAt(0);
    const dt = 0.05, n = Math.round(DRIVE_IN_ROUND / dt);
    for (let k = 1; k <= 3 * n; k++) {
      const now = driveInAt(k * dt);
      expect(now.cars[0]).toBe(1);
      if (now.film > 0) { expect(now.cars).toEqual([1, 1, 1]); films++; }
      if (now.cars[1] === 0 && now.cars[2] === 0) quiet++;
      step = Math.max(step, Math.abs(now.film - was.film), ...now.cars.map((c, i) => Math.abs(c - was.cars[i]!)));
      was = now;
    }
    expect(films / (3 * n)).toBeGreaterThan(0.3);
    expect(quiet / (3 * n)).toBeGreaterThan(0.3);
    expect(step).toBeLessThan(0.1);
  });
});
