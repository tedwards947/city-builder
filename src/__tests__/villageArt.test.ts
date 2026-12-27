// The people on the move in the athletes' village (render/clay/villageArt.ts): on their paths, at a believable speed.

import { describe, it, expect } from 'vitest';
import { walkersAt, type VillageUse } from '../render/clay/villageArt';
import { VILLAGE_PLACE } from '../render/clay/villageData';

describe('the village', () => {
  it.each<[VillageUse, number]>([['games', 0.25], ['home', 0.1]])('%s: people keep to the paths and only jump when they start over', (use, top) => {
    const { x0, x1, y0, y1 } = VILLAGE_PLACE.walk, dt = 0.1, was = new Map<number, [number, number]>();
    let out = 0, jumps = 0, fastest = 0;
    for (let k = 0; k < 3000; k++) for (const w of walkersAt(use, k * dt)) {
      if (w.dy ? w.x < x0 || w.x > x1 || w.y < y0 || w.y > y1 : w.x < 0 || w.x > 8 || w.y < 4 || w.y > 5) out++;
      const p = was.get(w.i);
      if (p) { const v = Math.hypot(w.x - p[0], w.y - p[1]) / dt; if (v > 5) jumps++; else fastest = Math.max(fastest, v); }
      was.set(w.i, [w.x, w.y]);
    }
    expect(out).toBe(0);
    expect(fastest).toBeLessThan(top);
    expect(jumps).toBeLessThan(12 * 25);
  });
});
