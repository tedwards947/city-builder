// The night's shade (render/nightShade.ts): today's picture by day, golden then rose then blue, never a jump.
import { describe, it, expect } from 'vitest';
import { shadeColor, veilAlpha } from '../render/nightShade';

const at = (dark: number) => shadeColor({ dark, warm: 0 });

describe("the night's shade", () => {
  it('leaves the day alone', () => {
    expect(at(0)).toEqual([255, 255, 255]);
    expect(veilAlpha({ dark: 0, warm: 0 })).toBe(0);
  });

  it('turns golden, then rose, then blue', () => {
    const [gold, rose, night] = [at(0.25), at(0.5), at(1)];
    expect(gold[0]).toBeGreaterThan(gold[1]);
    expect(gold[1]).toBeGreaterThan(gold[2]);
    expect(rose[0] - rose[1]).toBeGreaterThan(gold[0] - gold[1]);
    expect(night[2]).toBeGreaterThan(night[1]);
    expect(night[1]).toBeGreaterThan(night[0]);
  });

  it('never jumps', () => {
    for (let d = 0; d < 1; d += 0.005) {
      const a = at(d), b = at(d + 0.005);
      for (let k = 0; k < 3; k++) expect(Math.abs(a[k] - b[k])).toBeLessThan(6);
    }
  });
});
