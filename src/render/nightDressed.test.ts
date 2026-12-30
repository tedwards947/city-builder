import { afterEach, describe, expect, it } from 'vitest';
import { nightDesign, plainDesign } from './clay/nightDesigns';
import { houseScale, setHouseScale } from './clay/houseScale';
import { windowPanes } from './clay/windows';

describe('night lights on dressed lots', () => {
  const was = houseScale();
  afterEach(() => setHouseScale(was));

  it('finds the design under a garden or a shop front, and leaves every other name alone', () => {
    expect(plainDesign('res-1/2/0/0.8')).toBe('res-1');
    expect(plainDesign('com-3-c-wealthy/nightlife-3t1z')).toBe('com-3-c-wealthy');
    for (const id of ['com-3-g', 'lots/r-slab-a', 'pairs/c-wide-d', 'power-large']) expect(plainDesign(id)).toBe(id);
    for (const id of ['res-1/3/1/0.8', 'com-3-g/nightlife-0']) expect(nightDesign(plainDesign(id))!.panes.length).toBeGreaterThan(0);
  });

  it('puts the windows of a smaller house where they are drawn', () => {
    setHouseScale(0.8);
    const [x, , w] = nightDesign('res-1-b')!.panes[0][0], [X, , W] = windowPanes('res-1-b')[0][0];
    expect(w).toBeCloseTo(W * 0.8);
    expect(x).not.toBe(X);
  });
});
