// Track, trains and freeways are drawn after the lots, so a tall building standing in front of them (south of them) is
// redrawn on top, clipped to what was drawn over it (CanvasRenderer _noteInFront, _redrawInFront). This says where.

import type { World } from '../sim/World';
import { RAIL_ELEVATED, RAIL_GROUND } from '../sim/constants';
import { hasFreeway } from '../sim/freeway';
import { isFreewayPiece } from '../sim/freewayPieces';

/** How many rows behind a building its upper floors can reach on screen (a 26-floor tower rises about 2.4 tiles). */
export const IN_FRONT_ROWS = 3;
/** How far a freeway's shadow falls to the right of its tiles, in tiles (freewayArt.ts: 0.9 × its lift, rounded up). */
export const FREEWAY_SHADOW = 0.35;

/** How far up the page, in tiles, what is drawn after the lots on tile `i` reaches above that tile; 0 when there is nothing. */
export function lateRise(world: World, i: number): number {
  if (isFreewayPiece(world.layers.building[i])) return 1;     // the cloverleaf's bridge stands higher than a deck
  const m = world.layers.rail[i];
  // Far enough for a deck and its cars, or for a train on elevated track and the station canopy; less for a ground train.
  if (hasFreeway(world, i) || m & RAIL_ELEVATED) return 0.65;
  return m & RAIL_GROUND ? 0.3 : 0;
}

/** Whether tile `i` holds a freeway or a piece of one, so its shadow falls on the tile to its right. */
export function castsFreewayShadow(world: World, i: number): boolean {
  return hasFreeway(world, i) || isFreewayPiece(world.layers.building[i]);
}

/** Whether something drawn after the lots lies in the rows just behind a building x0..x1 wide whose back row is `row`. */
export function lateBehind(world: World, x0: number, x1: number, row: number): boolean {
  const W = world.grid.width;
  for (let r = Math.max(0, row - IN_FRONT_ROWS); r < row; r++) {
    if (x0 > 0 && castsFreewayShadow(world, r * W + x0 - 1)) return true;
    for (let x = Math.max(0, x0); x <= Math.min(W - 1, x1); x++) if (lateRise(world, r * W + x) > 0) return true;
  }
  return false;
}
