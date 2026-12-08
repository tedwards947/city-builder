// Waterfront land value (owner 2026-12-06). PROTOTYPE behind BALANCE.waterfront.enabled (on with ?debug=true,
// beside the road hierarchy, so the owner judges both together).
//
//   WHO        Homes and shops (offices are shops). Industry gets nothing.
//   HOW FAR    By Chebyshev distance to the nearest qualifying water tile (a diagonal counts as beside it):
//              `bonus[d − 1]` land value at distance d (16, 10, 4: gone past 3 tiles). The nearest water only: two
//              canals do not add up, so the bonus is capped at bonus[0] whatever is dug.
//   A VIEW     Right on the water, each water tile beside a home or shop counts as `view` (½) of a developed
//              neighbour (landValue.neighborBonus, × the share; at most 3, a straight shore). Without it the shore row
//              scored below the row behind it: water is not a neighbour that adds land value.
//   WHICH WATER  Any water body (4-connected water tiles: sea, lake, river, a dug canal) of at least `minBody` (12)
//              tiles; one smaller than `fullBody` (60) gives size / fullBody of the bonus. A one-tile pond does
//              nothing and a dug 12-tile pond a fifth (compact ponds have the most shore for their price, so they would
//              be the money printer); the sea, a river, a big lake and a canal joined to any of them give it all.
//
// Rebuilt when the water changes (a checksum of the water tiles, checked each land value run); not saved.

import type { World } from './World';
import { BALANCE } from '../data/balance';
import { TERRAIN_WATER, ZONE_R, ZONE_C } from './constants';

const W = () => BALANCE.waterfront;

export function waterfrontOn(): boolean { return W().enabled === true; }

const cache = new WeakMap<World, { key: string; dist: Uint8Array; share: Float32Array }>();
/**
 * How many times the map has been scanned to check the cache (tests: a land value pass scans once, not once per tile).
 * ENGINEER 3, 2026-12-08: waterfrontLandValue looked the share up per tile, and every lookup scanned all the map's
 * tiles to check the cache: 1.6–1.9 s a land value pass at 250k–1M residents, +30 ms on golden-1 (docs/SCALE_LAB.md).
 */
export let shoreScans = 0;

/** Per tile: Chebyshev distance to the nearest water of a qualifying body, 1…reach; 0 = none in reach (or water itself). */
export function waterDistance(world: World): Uint8Array {
  return shoreLayers(world).dist;
}

/** Per tile within reach: the share of the bonus its nearest qualifying body gives (size / fullBody, at most 1). */
export function waterShare(world: World): Float32Array {
  return shoreLayers(world).share;
}

function shoreLayers(world: World): { dist: Uint8Array; share: Float32Array } {
  const { width, height } = world.grid, n = width * height, terrain = world.layers.terrain;
  const cfg = W(), reach = cfg.bonus.length;
  let sum = 0, count = 0;
  shoreScans++;
  for (let i = 0; i < n; i++) if (terrain[i] === TERRAIN_WATER) { count++; sum = (sum + Math.imul(i + 1, 2654435761)) | 0; }
  const key = `${n}|${count}|${sum}|${cfg.minBody}|${cfg.fullBody}|${reach}`;
  const had = cache.get(world);
  if (had && had.key === key) return had;
  const dist = had && had.dist.length === n ? had.dist.fill(0) : new Uint8Array(n);
  const share = had && had.share.length === n ? had.share.fill(0) : new Float32Array(n);
  // Water bodies: label 4-connected components, keep those of at least minBody tiles.
  const body = new Int32Array(n).fill(-1);
  const sizes: number[] = [];
  const stack: number[] = [];
  for (let s = 0; s < n; s++) {
    if (terrain[s] !== TERRAIN_WATER || body[s] >= 0) continue;
    const id = sizes.length;
    let size = 0;
    body[s] = id; stack.push(s);
    while (stack.length) {
      const i = stack.pop()!;
      size++;
      const x = i % width;
      if (x > 0 && terrain[i - 1] === TERRAIN_WATER && body[i - 1] < 0) { body[i - 1] = id; stack.push(i - 1); }
      if (x < width - 1 && terrain[i + 1] === TERRAIN_WATER && body[i + 1] < 0) { body[i + 1] = id; stack.push(i + 1); }
      if (i >= width && terrain[i - width] === TERRAIN_WATER && body[i - width] < 0) { body[i - width] = id; stack.push(i - width); }
      if (i + width < n && terrain[i + width] === TERRAIN_WATER && body[i + width] < 0) { body[i + width] = id; stack.push(i + width); }
    }
    sizes.push(size);
  }
  // From each qualifying shore tile (water with land beside it), mark the land within reach.
  for (let i = 0; i < n; i++) {
    if (body[i] < 0 || sizes[body[i]] < cfg.minBody) continue;
    const x = i % width, y = (i - x) / width;
    const shore = (x > 0 && terrain[i - 1] !== TERRAIN_WATER) || (x < width - 1 && terrain[i + 1] !== TERRAIN_WATER)
      || (y > 0 && terrain[i - width] !== TERRAIN_WATER) || (y < height - 1 && terrain[i + width] !== TERRAIN_WATER)
      || (x > 0 && y > 0 && terrain[i - width - 1] !== TERRAIN_WATER) || (x < width - 1 && y > 0 && terrain[i - width + 1] !== TERRAIN_WATER)
      || (x > 0 && y < height - 1 && terrain[i + width - 1] !== TERRAIN_WATER) || (x < width - 1 && y < height - 1 && terrain[i + width + 1] !== TERRAIN_WATER);
    if (!shore) continue;
    const part = Math.min(1, sizes[body[i]] / Math.max(1, cfg.fullBody));
    for (let yy = Math.max(0, y - reach); yy <= Math.min(height - 1, y + reach); yy++) {
      for (let xx = Math.max(0, x - reach); xx <= Math.min(width - 1, x + reach); xx++) {
        const j = yy * width + xx;
        if (terrain[j] === TERRAIN_WATER) continue;
        const d = Math.max(Math.abs(xx - x), Math.abs(yy - y));
        // The nearest water; at the same distance, the bigger body.
        if (dist[j] === 0 || d < dist[j] || (d === dist[j] && part > share[j])) { dist[j] = d; share[j] = part; }
      }
    }
  }
  const out = { key, dist, share };
  cache.set(world, out);
  return out;
}

/**
 * Land value tile `i` gets for being near water (0 off, past reach, or not a home or shop). `dist` from waterDistance;
 * `shares` from waterShare, fetched once by a caller that scores many tiles (LandValueSystem), since each fetch scans the map.
 */
export function waterfrontLandValue(world: World, dist: Uint8Array, i: number, shares?: Float32Array): number {
  const d = dist[i];
  if (d === 0) return 0;
  const z = world.layers.zone[i];
  if (z !== ZONE_R && z !== ZONE_C) return 0;
  const share = (shares ?? waterShare(world))[i];
  let v = (W().bonus[d - 1] ?? 0) * share;
  // A view counts as a neighbour: right on the water, each water tile beside it adds what a developed neighbour does
  // (landValue.neighborBonus), or a home on the shore would score below the row behind it. At most 3, what a straight
  // shore gives: a peninsula is not worth more than a waterfront row.
  if (d === 1) v += Math.min(3, waterNeighbours(world, i)) * W().view * BALANCE.landValue.neighborBonus * share;
  return v;
}

/** Water tiles among the 8 around tile `i`. */
export function waterNeighbours(world: World, i: number): number {
  const { width, height } = world.grid, t = world.layers.terrain;
  const x = i % width, y = (i - x) / width;
  let n = 0;
  for (let dy = -1; dy <= 1; dy++) for (let dx = -1; dx <= 1; dx++) {
    if (dx === 0 && dy === 0) continue;
    const xx = x + dx, yy = y + dy;
    if (xx >= 0 && yy >= 0 && xx < width && yy < height && t[yy * width + xx] === TERRAIN_WATER) n++;
  }
  return n;
}

/** The layer while waterfront is on, else null (for Inspect). */
export function waterDistanceIfOn(world: World): Uint8Array | null {
  return waterfrontOn() ? waterDistance(world) : null;
}
