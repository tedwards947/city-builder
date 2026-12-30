import { afterEach, describe, expect, it } from 'vitest';
import { housePoint, houseToScale, setHouseScale } from './houseScale';
import { drawnPanes, windowPanes } from './windows';
import { CLAY_SPRITE_DATA } from './claySpriteData';
import type { ClaySprite } from './ClaySprites';

describe('detached houses at their true size', () => {
  afterEach(() => setHouseScale(1));
  it('changes nothing until it is switched on', () => {
    const s = { id: 'res-1' } as ClaySprite;
    expect(houseToScale(s)).toBe(s);
    expect(drawnPanes('res-1')).toBe(windowPanes('res-1'));
  });
  it('knows every level-1 home, so two sizes never stand side by side', () => {
    setHouseScale(0.66);
    for (const id of Object.keys(CLAY_SPRITE_DATA)) if (id.startsWith('res-1')) expect(housePoint(id, 0, 0), id).not.toEqual([0, 0]);
    expect(housePoint('res-3', 5, 6)).toEqual([5, 6]);
  });
  it('moves the lit windows with the house', () => {
    setHouseScale(0.66);
    const [a] = windowPanes('res-1')[0], [b] = drawnPanes('res-1')[0];
    expect(b[2]).toBeCloseTo(a[2] * 0.66);
    expect([b[0], b[1]]).toEqual(housePoint('res-1', a[0], a[1]));
  });
});
