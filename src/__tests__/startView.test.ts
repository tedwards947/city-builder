import { describe, it, expect } from 'vitest';
import { startCentre } from '../render/startView';

describe('startCentre (a new city\'s camera)', () => {
  const viewport = { w: 375, h: 667 }, clear = { left: 16, top: 130, right: 190, bottom: 470 };
  const screenOf = (p: { x: number; y: number }, c: { x: number; y: number }, z: number) => ({ x: viewport.w / 2 + (p.x - c.x) * z, y: viewport.h / 2 + (p.y - c.y) * z });

  it('looks at the middle of the land when the road end is clear from there', () => {
    const c = startCentre({ x: 980, y: 1000 }, { x: 1030, y: 1010 }, viewport, clear, 2);
    expect(c).toEqual({ x: 1030, y: 1010 });
  });

  it('keeps the road end in the clear part however far the land reaches', () => {
    for (const land of [{ x: 5000, y: 5000 }, { x: -5000, y: -5000 }]) {
      const end = { x: 1000, y: 1000 }, s = screenOf(end, startCentre(end, land, viewport, clear, 1.875), 1.875);
      expect(s.x).toBeGreaterThanOrEqual(clear.left - 0.01); expect(s.x).toBeLessThanOrEqual(clear.right + 0.01);
      expect(s.y).toBeGreaterThanOrEqual(clear.top - 0.01); expect(s.y).toBeLessThanOrEqual(clear.bottom + 0.01);
    }
  });
});
