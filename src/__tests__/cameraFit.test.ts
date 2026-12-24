import { describe, it, expect } from 'vitest';
import { Camera } from '../render/Camera';

describe('Camera.fitInto (the Land view)', () => {
  const area = { left: 8, top: 120, right: 367, bottom: 560 };

  it('goes below the usual zoom limit to fit, and centres in the area', () => {
    const c = new Camera(375, 667);
    c.fitInto(0, 0, 300, 200, area);
    expect(c.zoom).toBeLessThan(0.25);
    expect(c.minZoom).toBe(c.zoom);
    expect(c.worldToScreenX(150 * 16)).toBeCloseTo((area.left + area.right) / 2);
    expect(c.worldToScreenY(100 * 16)).toBeCloseTo((area.top + area.bottom) / 2);
    c.zoomAt(100, 100, 2);   // zooming in works as usual
    expect(c.zoom).toBeGreaterThan(c.minZoom);
    c.zoomFloor = 0.25;
    expect(c.minZoom).toBe(0.25);
  });

  it('never zooms in, and leaves the limit alone when not needed', () => {
    const c = new Camera(375, 667);
    c.zoom = 0.3;
    c.fitInto(0, 0, 4, 4, area);
    expect(c.zoom).toBe(0.3);
    expect(c.minZoom).toBe(0.25);
  });
});
