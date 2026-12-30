import { describe, expect, it } from 'vitest';
import { doorAt, HOUSE_KIND, standOf } from './wideHouses';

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
