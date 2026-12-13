import { describe, it, expect } from 'vitest';
import { patchLoops, smoothLoop } from '../render/landOverlay';

const grid = (rows: string[]) => (x: number, y: number) => y >= 0 && y < rows.length && x >= 0 && x < rows[0].length && rows[y][x] === '#';

describe('land border shapes', () => {
  it('traces one loop round a solid shape, clockwise on screen', () => {
    const loops = patchLoops(3, 2, grid(['##.', '###']));
    expect(loops).toHaveLength(1);
    // Signed area (shoelace, y down): positive for clockwise on screen. The shape is 5 patches.
    const l = loops[0];
    let area = 0;
    for (let i = 0; i < l.length; i++) { const [ax, ay] = l[i], [bx, by] = l[(i + 1) % l.length]; area += ax * by - bx * ay; }
    expect(area / 2).toBe(5);
  });

  it('keeps two patches that only touch at a corner apart', () => {
    expect(patchLoops(2, 2, grid(['#.', '.#']))).toHaveLength(2);
  });

  it('traces a hole as its own loop', () => {
    expect(patchLoops(3, 3, grid(['###', '#.#', '###']))).toHaveLength(2);
  });

  it('rounds the corners off but stays inside the shape and keeps its straight sides', () => {
    const pts = smoothLoop([[0, 0], [4, 0], [4, 4], [0, 4]]);
    expect(pts.length).toBe(4 * 8);
    for (const [x, y] of pts) { expect(x).toBeGreaterThanOrEqual(0); expect(x).toBeLessThanOrEqual(4); expect(y).toBeGreaterThanOrEqual(0); expect(y).toBeLessThanOrEqual(4); }
    expect(pts.some(([x, y]) => y === 0 && x > 1 && x < 3)).toBe(true);   // the middle of the top side is still on it
    expect(pts.some(([x, y]) => x === 0 && y === 0)).toBe(false);           // the corner is cut
  });
});
