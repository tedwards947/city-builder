import { describe, it, expect } from 'vitest';
import { choosePlace, type Box } from '../ui/cardPlacement';

const box = (left: number, top: number, right: number, bottom: number): Box => ({ left, top, right, bottom });
const bottom = box(0, 500, 375, 667), top = box(0, 50, 375, 217);

describe('where the tutorial card goes on a phone', () => {
  it('stays at home unless it would cover something', () => {
    expect(choosePlace([bottom, top], [])).toBe(0);
    expect(choosePlace([bottom, top], [box(10, 300, 100, 340)])).toBe(0);
  });
  it('moves off a panel or a button under it', () => {
    expect(choosePlace([bottom, top], [box(0, 360, 375, 660)])).toBe(1);
  });
  it('with something in every place, covers the least', () => {
    expect(choosePlace([bottom, top], [box(0, 500, 375, 520), box(0, 60, 375, 200)])).toBe(0);
  });
});
