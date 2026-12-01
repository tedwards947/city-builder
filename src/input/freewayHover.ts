// The outline the freeway tool shows under the pointer before a drag has a direction (the drag's own plan is
// input/freewayPlan.ts): a 2×2 block with the pointer's tile in its north-west corner, the smallest footprint a
// freeway can have (it is always 2 wide, and which way it runs is not known yet). Tiles off the map are left out.

import type { TilePos } from './dragPath';

export function freewayHoverTiles(at: TilePos, grid: { inBounds(x: number, y: number): boolean }): TilePos[] {
  const out: TilePos[] = [];
  for (let dy = 0; dy < 2; dy++) for (let dx = 0; dx < 2; dx++) if (grid.inBounds(at.tx + dx, at.ty + dy)) out.push({ tx: at.tx + dx, ty: at.ty + dy });
  return out;
}
