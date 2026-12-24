// Showing the practice town's marked grid above the card (render/startView.ts fitView).

import { describe, it, expect } from 'vitest';
import { fitView } from '../render/startView';

const box = { left: 100, top: 100, right: 300, bottom: 200 };
const clear = { left: 8, top: 120, right: 367, bottom: 440 };

describe('fitView', () => {
  it('leaves a view that already shows the box', () => {
    expect(fitView(box, clear, { x: 50, y: 0, zoom: 1.3 }, 1)).toBeNull();
  });

  it('centres the box in the clear part, zooming out only as far as needed', () => {
    const v = fitView(box, clear, { x: 0, y: 0, zoom: 2 }, 1)!;
    expect(v.zoom).toBeCloseTo(359 / 200);
    expect((box.left - v.x) * v.zoom).toBeCloseTo(clear.left);
    expect((box.right - v.x) * v.zoom).toBeCloseTo(clear.right);
    expect(((box.top + box.bottom) / 2 - v.y) * v.zoom).toBeCloseTo(280);
    expect(fitView(box, clear, { x: 500, y: 0, zoom: 1.5 }, 1)!.zoom).toBe(1.5);
  });

  it('never zooms out past the minimum', () => {
    expect(fitView({ left: 0, top: 0, right: 1000, bottom: 100 }, clear, { x: 0, y: 0, zoom: 2 }, 1.5)!.zoom).toBe(1.5);
  });
});
