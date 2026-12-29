import { describe, it, expect } from 'vitest';
import { placeTag, type Box } from '../render/tagPlace';

const VW = 1200, VH = 800, W = 180, H = 44;
const tileAt = (x: number, y: number, ts = 32): Box => ({ x0: x, y0: y, x1: x + ts, y1: y + ts });
const around = (t: Box, r: number, ts = 32): Box => ({ x0: t.x0 - r * ts, y0: t.y0 - r * ts, x1: t.x1 + r * ts, y1: t.y1 + r * ts });
const hits = (p: { x: number; y: number }, b: Box): boolean => p.x < b.x1 && p.x + W > b.x0 && p.y < b.y1 && p.y + H > b.y0;

describe('the label by the pointer', () => {
  it('RULE: never covers what is being placed, and stays on screen, wherever the pointer is', () => {
    for (const touch of [false, true]) for (const r of [0, 1, 2, 3]) for (let x = 0; x < VW - 32; x += 37) for (let y = 0; y < VH - 32; y += 41) {
      const tile = tileAt(x, y), box = around(tile, r), p = placeTag(box, tile, W, H, VW, VH, touch);
      expect(hits(p, box), `${touch} ${r} ${x},${y}`).toBe(false);
      expect(p.x >= 0 && p.y >= 0 && p.x + W <= VW && p.y + H <= VH).toBe(true);
    }
  });

  it('goes to the right, and to the left at the right-hand edge of the screen', () => {
    const mid = tileAt(500, 400);
    expect(placeTag(around(mid, 1), mid, W, H, VW, VH).x).toBeGreaterThan(around(mid, 1).x1);
    const edge = tileAt(1100, 400);
    expect(placeTag(around(edge, 1), edge, W, H, VW, VH).x + W).toBeLessThan(around(edge, 1).x0);
  });

  it('stays by the pointer in a long drag to the left, not at the far end', () => {
    const tile = tileAt(300, 400);
    expect(placeTag({ x0: 300, y0: 400, x1: 900, y1: 432 }, tile, W, H, VW, VH).x).toBeLessThan(300);
  });

  it('sits above the finger on a touch screen', () => {
    const tile = tileAt(500, 400);
    expect(placeTag(tile, tile, W, H, VW, VH, true).y + H).toBeLessThanOrEqual(tile.y0 - 36);
  });

  it('a shape that fills the screen has it beside the pointer, still on screen', () => {
    const tile = tileAt(500, 400), p = placeTag({ x0: -500, y0: -500, x1: 2000, y1: 2000 }, tile, W, H, VW, VH);
    expect(hits(p, tile)).toBe(false);
    expect(Math.abs(p.x - tile.x1)).toBeLessThan(20);
  });
});
