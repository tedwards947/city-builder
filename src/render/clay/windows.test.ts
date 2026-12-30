import { describe, expect, it } from 'vitest';
import { CLAY_SPRITE_DATA } from './claySpriteData';
import { WINDOW_DATA } from './windowData';
import { windowPanes } from './windows';

describe('window panes', () => {
  it('are for sprites that exist, and lie inside them', () => {
    for (const id of Object.keys(WINDOW_DATA)) {
      const m = CLAY_SPRITE_DATA[id];
      expect(m, id).toBeDefined();
      const panes = windowPanes(id);
      expect(panes.length, id).toBeGreaterThan(0);
      for (const [x, y, w, h] of panes.flat()) expect(x + w <= m.w && y + h <= m.bottom, `${id} ${x},${y} ${w}x${h}`).toBe(true);
    }
  });
  it('light homes, shops and offices, but not parks or empty buildings', () => {
    for (const id of ['res-1', 'res-2', 'res-3', 'com-1', 'com-2', 'com-3', 'lots/r-tower-a', 'lots/c-tower-a', 'landmarks/grand-hotel']) expect(windowPanes(id).length, id).toBeGreaterThan(2);
    for (const id of ['park', 'res-1-gritty', 'com-3-gritty']) expect(windowPanes(id), id).toEqual([]);
  });
});
