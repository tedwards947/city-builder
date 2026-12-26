// The glint on the monument's dome (render/clay/monumentArt.ts): now and then, once across, never a flicker.

import { describe, it, expect } from 'vitest';
import { glintAt } from '../render/clay/monumentArt';

describe('glintAt', () => {
  it('crosses the dome once at a time, with a long rest between', () => {
    let on = 0, starts = 0, was = -1;
    for (let k = 0; k < 9000; k++) {
      const g = glintAt(k / 100);
      expect(g).toBeLessThan(1);
      if (g >= 0) { on++; if (was < 0) starts++; else expect(g).toBeGreaterThan(was); }
      was = g;
    }
    expect(starts).toBe(10);
    expect(on / 9000).toBeLessThan(0.25);
  });
});
