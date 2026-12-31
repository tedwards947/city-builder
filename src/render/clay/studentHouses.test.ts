import { describe, expect, it } from 'vitest';
import { lettersAt, studentKind } from './studentHouses';

describe('student houses', () => {
  it('about one in nine has letters, both kinds, always on the house with the long porch', () => {
    const all = Array.from({ length: 20_000 }, (_, i) => lettersAt(i)), share = (n: number): number => all.filter((k) => k === n).length / all.length;
    for (const n of [0, 1]) { expect(share(n)).toBeGreaterThan(0.045); expect(share(n)).toBeLessThan(0.065); }
    expect(studentKind('res-1', 0)).toBe('twofloor');
    expect(studentKind('res-1', -1)).toBe('ell');
  });
});
