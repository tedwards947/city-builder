// The vibe style sets (VIBE_DESIGN.md "Mechanics" 1; owner's gate-1 picks 2026-12-10, review/styles): which building
// style family a home or shop lot draws from. Not wired to the sprites yet: the families' art is still to be made.
//
//   Family      The district's lean picks it: Green → Leafy, Industrial → Industrial-chic, Upscale → Upscale. A
//               district with another lean or none, and land in no district, keep today's sprites (null).
//   Edges       Within one patch of a border the two sides mix raggedly: a tile's share of its own district's family
//               rises from a half at the border to all of it a patch in, and the lot's fixed draw (lotDraw) picks a
//               side, so the handover never makes a straight line and a lot never flickers.
//   Dressing    Gardens, fences, trees and street furniture follow the tile's own vibe (lotDressing.ts), not this.

import type { World } from '../../sim/World';
import { districtAt, districtPatches, districts, type DistrictTrait } from '../../sim/districts';

export type StyleFamily = 'leafy' | 'chic' | 'upscale';

/** The family a district leaning to `lean` builds in, or null (today's sprites). */
export function familyForLean(lean: DistrictTrait | null): StyleFamily | null {
  return lean === 'green' ? 'leafy' : lean === 'industrial' ? 'chic' : lean === 'upscale' ? 'upscale' : null;
}

/** A tile's share of its own district's family, `dist` tiles in from a border with something else (P: a patch's size). */
export function ownShare(dist: number, P: number): number {
  return Math.min(1, 0.5 + 0.5 * Math.max(0, dist) / Math.max(1, P));
}

/**
 * The family the lot on tile (tx, ty) draws from, or null for today's sprites. `draw` is the lot's fixed draw in
 * [0, 1) (ClaySprites.lotDraw(tile, lotId)): below its tile's own share it takes its own district's family, else the
 * family across the nearest border within a patch.
 */
export function lotStyleFamily(world: World, tx: number, ty: number, draw: number): StyleFamily | null {
  const here = districtAt(world, tx, ty);
  const own = here ? familyForLean(here.lean) : null;
  const P = districtPatches(world);
  if (!P.own.length) return own;
  const S = P.size, px = Math.floor(tx / S), py = Math.floor(ty / S), mine = P.own[py * P.cols + px];
  // The nearest border with a different owner among the 8 patches round this one: how far in this tile is from it.
  let best = Infinity, other = -2;
  for (let dy = -1; dy <= 1; dy++) for (let dx = -1; dx <= 1; dx++) {
    if (!dx && !dy) continue;
    const qx = px + dx, qy = py + dy;
    if (qx < 0 || qy < 0 || qx >= P.cols || qy >= P.rows) continue;
    const k = P.own[qy * P.cols + qx];
    if (k === mine) continue;
    // Distance from the tile's centre to that patch's nearest edge, in tiles (0.5 for a tile on the border).
    const cx = tx + 0.5, cy = ty + 0.5;
    const ex = dx < 0 ? cx - px * S : dx > 0 ? (px + 1) * S - cx : 0, ey = dy < 0 ? cy - py * S : dy > 0 ? (py + 1) * S - cy : 0;
    const d = dx && dy ? Math.max(ex, ey) : dx ? ex : ey;
    if (d < best) { best = d; other = k; }
  }
  if (other === -2 || draw < ownShare(best - 0.5, S)) return own;
  const there = other >= 0 ? districts(world).find((d) => d.index === other) : undefined;
  return there ? familyForLean(there.lean) : null;
}
