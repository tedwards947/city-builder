import { describe, it, expect } from 'vitest';
import { underBars } from '../ui/underBars';

const box = (left: number, right: number, bottom: number) => ({ left, right, bottom, width: right - left });

describe('underBars', () => {
  const stats = box(180, 365, 150), speed = box(10, 160, 44);

  it('is below the tallest bar over the pane', () => {
    expect(underBars(box(8, 215, 0), [stats, speed])).toBe(158);
  });

  it('ignores a bar off to one side, and one that is not shown', () => {
    expect(underBars(box(8, 170, 0), [stats, speed])).toBe(52);
    expect(underBars(box(8, 215, 0), [box(0, 0, 0), null])).toBe(0);
  });
});
