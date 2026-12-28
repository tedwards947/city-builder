// How far the picture of a building on several tiles rises above its back edge, measured from what it draws (so a new
// building needs no entry anywhere). CanvasRenderer uses it to fade a tall one while the pointer is behind it, and to
// know which ones hide a marathon's barriers.

import { shapeBox } from './clay/bigBuildings';

/** A building whose highest part rises less than this (tiles) never fades: low, wide ones would flicker as the pointer moves round them. (Office tower 2.6, nuclear plant 2.4, riverside lofts 2.3, Grand Hotel 1.9, brewery 1.7, the hospital's middle 1.3, film studio 0.9; airport and market hall 0.5-0.75, garden tower 0.1.) */
export const TALL_RISE = 0.8;
/** A part that rises less than this hides little of the tile behind it: a low wing doesn't fade the tower beside it. As a whole building, its roof goes under what stands on the near pavement of the road behind (a one-tile roof is 0.21). */
export const HIDES_RISE = 0.4;
/** How many rows above the back edge are measured. */
export const RISE_ROWS = 4;

/**
 * The rise of each tile column, in tiles, from the pixels above the back edge: `alpha(x, y)` is 0–255, `tile` px a tile,
 * the back edge at the bottom row. A row of pixels counts when a fifth of the column is solid there: not a mast or steam.
 */
export function columnRises(alpha: (x: number, y: number) => number, cols: number, tile: number): number[] {
  const h = Math.round(RISE_ROWS * tile), out: number[] = [];
  for (let c = 0; c < cols; c++) {
    const x0 = Math.round(c * tile), x1 = Math.round((c + 1) * tile);
    let rise = 0;
    for (let y = 0; y < h && rise === 0; y++) {
      let solid = 0;
      for (let x = x0; x < x1; x++) if (alpha(x, y) > 160) solid++;
      if (solid >= (x1 - x0) / 5) rise = (h - y) / tile;
    }
    out.push(rise);
  }
  return out;
}

/** Whether a building with these rises hides the near pavement of the road behind it. */
export const hidesRoad = (rises: readonly number[]): boolean => rises.some((r) => r >= HIDES_RISE);

/** Whether a tall `kind` building anchored at (ax, ay) stands in front of map tile (tx, ty), so it fades while the pointer is there: the same reach as a merged tower's. */
export function standsOver(kind: number, rot: number, ax: number, ay: number, rises: readonly number[], tx: number, ty: number): boolean {
  const box = shapeBox(kind, rot), rise = rises[tx - ax - box.minX] ?? 0, back = ay + box.minY;
  return rises.some((r) => r >= TALL_RISE) && rise >= HIDES_RISE && ty < back && ty >= back - Math.ceil(rise);
}
