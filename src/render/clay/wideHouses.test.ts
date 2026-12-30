import { describe, expect, it } from 'vitest';
import { doorAt, HOUSE_KIND, standOf, wideHousePanes } from './wideHouses';

describe('wide suburb houses', () => {
  const kinds = Object.values(HOUSE_KIND);
  it('gives every painted suburb design a kind of its own', () => { expect(new Set(kinds).size).toBe(5); });
  it('does not line the houses up: sides and setbacks vary, on the lot', () => {
    for (const k of kinds) {
      const all = [0, 1, 2, 3, 4, 5].map((v) => standOf(k, 3, v));
      expect(new Set(all.map((s) => s.foot)).size).toBeGreaterThan(3);
      expect(new Set(all.map((s) => s.mirror)).size).toBe(2);
      for (let v = 0; v < 6; v++) { const d = doorAt(k, 3, v); expect(d).toBeGreaterThan(0.2); expect(d).toBeLessThan(0.8); }
    }
  });
  it('keeps the drive on the same side as the house goes up', () => { for (const k of kinds) for (let v = 0; v < 6; v++) expect(standOf(k, 1, v).mirror).toBe(standOf(k, 3, v).mirror); });
});

describe('window panes of the wide houses', () => {
  it('lie on the lot, above the foot of the house, and turn round with it', () => {
    for (const k of Object.values(HOUSE_KIND)) for (const step of [1, 2, 3] as const) for (let v = 0; v < 6; v++) {
      const all = wideHousePanes(k, step, v), s = standOf(k, step, v), at = doorAt(k, step, v);
      expect(all.length).toBeGreaterThan(2);
      for (const [x, y, w, h] of all) { expect(x).toBeGreaterThan(0); expect(x + w).toBeLessThan(1); expect(y).toBeGreaterThan(0); expect(y + h).toBeLessThan(s.foot / 90.5 + 0.08); }
      expect(at).toBeCloseTo(s.mirror ? 1 - s.door / 100 : s.door / 100);
    }
  });
});
