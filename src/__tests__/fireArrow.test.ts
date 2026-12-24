import { describe, it, expect } from 'vitest';
import { World } from '../sim/World';
import { drillFireTile, fireArrowAt } from '../render/fireArrow';

describe('the arrow to the fire drill (render/fireArrow.ts)', () => {
  it('marks only the drill\'s own fire, and only while it burns', () => {
    const w = new World(16, 16);
    w.layers.fire[5] = 20;
    expect(drillFireTile(w)).toBe(-1);   // an ordinary fire
    w.tutorial = { step: 7, v: 2, fire: 5 };
    expect(drillFireTile(w)).toBe(5);
    w.layers.fire[5] = 0;
    expect(drillFireTile(w)).toBe(-1);
  });

  it('sits over a building in plain view, tip down', () => {
    const a = fireArrowAt(600, 400, 40, 1440, 810);
    expect(a).toMatchObject({ x: 620, over: true });
    expect(a.y).toBeLessThan(400);
    expect(a.angle).toBeCloseTo(Math.PI / 2);
  });

  it('shows the way from the middle of the map when it is off the screen or near the edge, at every size', () => {
    for (const [w, h] of [[1440, 810], [390, 760], [760, 390]]) {
      for (const [x, y, dx, dy] of [[-500, h / 2, -1, 0], [w + 500, h / 2, 1, 0], [w / 2, -500, 0, -1], [w / 2, h + 500, 0, 1], [w - 30, 20, 1, -1]]) {
        const a = fireArrowAt(x, y, 32, w, h);
        expect(a.over).toBe(false);
        expect(a.x > w * 0.15 && a.x < w * 0.75 && a.y > h * 0.2 && a.y < h * 0.65).toBe(true);
        if (dx) expect(Math.sign(Math.cos(a.angle))).toBe(dx);
        if (dy) expect(Math.sign(Math.sin(a.angle))).toBe(dy);
      }
    }
  });
});
