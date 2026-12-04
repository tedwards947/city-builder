// How a road tile is drawn depends on its neighbours (see clay/roads.ts).
// These look the neighbours up in the world for the two places that draw
// roads: the chunk layer and the per-frame traffic cars.

import type { World } from '../sim/World';
import { ROAD_NONE, ROAD_STREET } from '../sim/constants';
import { drawnRoadClass } from './clay/roads';
import { freewayFeet } from '../sim/freewayPieces';

// The LINK_ direction bits (sim/rail.ts) of the way from a N, E, S or W neighbour back to the tile.
const BACK = [4, 8, 1, 2];
/**
 * A neighbour with no road that is the foot of a freeway piece facing this tile (sim/freewayPieces.ts) counts
 * as a street, so the road draws a junction to it. `raw` is the N, E, S, W classes of the tile at (tx, ty).
 */
function withFeet(world: World, tx: number, ty: number, raw: number[]): void {
  const feet = freewayFeet(world);
  if (feet.size === 0) return;
  const { width, height } = world.grid, i = ty * width + tx;
  if (raw[0] === ROAD_NONE && ty > 0 && ((feet.get(i - width) ?? 0) & BACK[0])) raw[0] = ROAD_STREET;
  if (raw[1] === ROAD_NONE && tx < width - 1 && ((feet.get(i + 1) ?? 0) & BACK[1])) raw[1] = ROAD_STREET;
  if (raw[2] === ROAD_NONE && ty < height - 1 && ((feet.get(i + width) ?? 0) & BACK[2])) raw[2] = ROAD_STREET;
  if (raw[3] === ROAD_NONE && tx > 0 && ((feet.get(i - 1) ?? 0) & BACK[3])) raw[3] = ROAD_STREET;
}

const rawAround: number[] = [0, 0, 0, 0];
const around: number[] = [0, 0, 0, 0];

/** The class the road tile at (tx, ty) is drawn as (ROAD_NONE off the map or where there is no road). */
export function drawnRoadAt(world: World, tx: number, ty: number): number {
  const R = world.layers.roadClass, { width, height } = world.grid;
  if (tx < 0 || ty < 0 || tx >= width || ty >= height) return ROAD_NONE;
  const cls = R[ty * width + tx];
  if (cls === ROAD_NONE) return ROAD_NONE;
  const raw = rawAround;
  raw[0] = ty > 0 ? R[(ty - 1) * width + tx] : ROAD_NONE;
  raw[1] = tx < width - 1 ? R[ty * width + tx + 1] : ROAD_NONE;
  raw[2] = ty < height - 1 ? R[(ty + 1) * width + tx] : ROAD_NONE;
  raw[3] = tx > 0 ? R[ty * width + tx - 1] : ROAD_NONE;
  withFeet(world, tx, ty, raw);
  return drawnRoadClass(cls, raw);
}

/** Drawn road classes of the N, E, S and W neighbours. The array is reused. */
export function drawnRoadsAround(world: World, tx: number, ty: number): number[] {
  const out = around;
  out[0] = drawnRoadAt(world, tx, ty - 1);
  out[1] = drawnRoadAt(world, tx + 1, ty);
  out[2] = drawnRoadAt(world, tx, ty + 1);
  out[3] = drawnRoadAt(world, tx - 1, ty);
  if (world.grid.inBounds(tx, ty)) withFeet(world, tx, ty, out);
  return out;
}
