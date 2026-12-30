// The car cruise's loop marked on the map (render/loopMark.ts): the road tinted between two lines, inside its own tiles.

import { describe, it, expect } from 'vitest';
import { drawLoopMark } from '../render/loopMark';

const W = 20, at = (x: number, y: number): number => y * W + x;
/** A 5 × 4 ring from (3, 2), clockwise, or the other way round. */
const ring = (back: boolean): number[] => {
  const t: number[] = [];
  for (let x = 3; x < 8; x++) t.push(at(x, 2));
  for (let y = 3; y < 6; y++) t.push(at(7, y));
  for (let x = 6; x >= 3; x--) t.push(at(x, 5));
  for (let y = 4; y > 2; y--) t.push(at(3, y));
  return back ? t.reverse() : t;
};
function draw(tiles: number[], alpha = 1) {
  const pts: [number, number][] = [], calls: string[] = [];
  const ctx = { save() {}, restore() {}, beginPath() {}, closePath() {}, moveTo: (x: number, y: number) => { pts.push([x, y]); }, lineTo: (x: number, y: number) => { pts.push([x, y]); }, fill: (r: string) => { calls.push('fill ' + r); }, stroke: () => { calls.push('stroke'); } };
  drawLoopMark(ctx as unknown as CanvasRenderingContext2D, tiles, W, 0, 0, 10, alpha);
  return { pts, calls };
}

describe('the cruise loop on the map', () => {
  it('has a line along each side of the road, inside its tiles, whichever way round the loop runs', () => {
    for (const back of [false, true]) {
      const { pts, calls } = draw(ring(back)), outer = pts.slice(0, 4), inner = pts.slice(4);
      expect(calls).toEqual(['fill evenodd', 'stroke', 'stroke']);
      const box = (p: [number, number][]) => [Math.min(...p.map((a) => a[0])), Math.max(...p.map((a) => a[0])), Math.min(...p.map((a) => a[1])), Math.max(...p.map((a) => a[1]))];
      const [a, b, c, d] = box(outer), [e, f, g, h] = box(inner);
      expect(a).toBeGreaterThanOrEqual(30); expect(b).toBeLessThanOrEqual(80); expect(c).toBeGreaterThanOrEqual(20); expect(d).toBeLessThanOrEqual(60);
      expect(e).toBeLessThanOrEqual(40); expect(f).toBeGreaterThanOrEqual(70); expect(g).toBeLessThanOrEqual(30); expect(h).toBeGreaterThanOrEqual(50);
      expect(e).toBeGreaterThan(a); expect(f).toBeLessThan(b);
    }
  });

  it('draws nothing once it has faded', () => { expect(draw(ring(false), 0).calls).toEqual([]); });
});
