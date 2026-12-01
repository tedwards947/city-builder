// Freeway placeholder art (FREEWAY_DESIGN.md phase 5; owner, 2026-12-01): drawn in code, no images, so the
// freeway tool can be played before graphics paints the real art. Rudimentary on purpose.
//
// ALL of the freeway's drawing is in this file. Graphics can replace `drawFreewayPlaceholder` (one call in
// CanvasRenderer, after the elevated rail) with the real art and nothing in the sim has to change: it reads
// only the freeway layer through sim/freeway.ts's accessors.
//
// What it draws, per freeway tile (every tile of a pair or a corner block is deck):
//   - the deck: flat grey, lifted LIFT up the page (7 m on a 17 m tile, docs/SCALE.md), over any road, rail
//     or water under it, with a dark front face where the deck ends;
//   - a pale edge (the barrier) on every side the run does not continue through: the long sides and the ends;
//   - a dashed lane line between the two lines of the run (pair: the shared edge; corner: round the inner tile);
//   - a soft shadow on the ground, and square pillars every two tiles under the deck's front edge.
// Interchange pieces (ramp, trumpet; phase 3) are not here yet: they come in as `drawFreewayPiece` in this file.

import type { World } from '../sim/World';
import { hasFreeway, freewayLinks, freewayUnit, isFreewayLead, isFreewayCorner, freewaySide } from '../sim/freeway';
import { FREEWAY_QUAD_SHIFT, FREEWAY_SIDE_SHIFT } from '../sim/constants';

type Ctx = CanvasRenderingContext2D;

const LINK_N = 1, LINK_E = 2, LINK_S = 4, LINK_W = 8;
const LIFT = 7 / 17;       // deck height above the ground, in tiles (docs/SCALE.md: a tile is 17 m)
const FACE = 0.16;         // the deck's front face, in tiles
const COLOUR = {
  top: '#8b8e93', face: '#3d4045', edge: '#e6e8ea', lane: '#f4d95c', pillar: '#a3a29d', pillarDark: '#77766f', shadow: 'rgba(10,14,20,0.45)',
};

/**
 * The freeway over the tiles x0..x1, y0..y1 (the view), with the map's origin at screen (sx, sy) and `T` pixels a tile.
 * Drawn in three passes (shadows, pillars, decks, rows top to bottom) so a deck hides the one behind it.
 */
export function drawFreewayPlaceholder(ctx: Ctx, world: World, sx: number, sy: number, T: number, x0: number, y0: number, x1: number, y1: number): void {
  if (world.freewayVersion === 0) return;
  const { width, height } = world.grid;
  // A deck is lifted up the page, so the row below the view can show in it.
  const xa = Math.max(0, x0 - 1), xb = Math.min(width - 1, x1 + 1), ya = Math.max(0, y0), yb = Math.min(height - 1, y1 + 1);
  const tile = Math.ceil(T), lift = LIFT * T;
  const X = (tx: number): number => Math.floor(sx + tx * T), Y = (ty: number): number => Math.floor(sy + ty * T);
  let any = false;
  const tiles: number[] = [];
  for (let ty = ya; ty <= yb; ty++) for (let tx = xa; tx <= xb; tx++) if (hasFreeway(world, ty * width + tx)) { tiles.push(ty * width + tx); any = true; }
  if (!any) return;

  ctx.save();
  // 1. Shadows on the ground, thrown a little right and down.
  ctx.fillStyle = COLOUR.shadow;
  for (const i of tiles) ctx.fillRect(X(i % width) + 0.14 * T, Y((i / width) | 0), tile, tile);
  // 2. Pillars under the front edge of the deck (the tile has no deck to its south), every second column.
  const pw = Math.max(2, T * 0.14);
  for (const i of tiles) {
    const tx = i % width, ty = (i / width) | 0;
    if (tx % 2 !== 0 || (ty + 1 < height && hasFreeway(world, i + width))) continue;
    const gx = X(tx) + T / 2, gy = Y(ty) + T;
    const g = ctx.createLinearGradient(gx - pw / 2, 0, gx + pw / 2, 0);
    g.addColorStop(0, COLOUR.pillar); g.addColorStop(1, COLOUR.pillarDark);
    ctx.fillStyle = g;
    ctx.fillRect(gx - pw / 2, gy - lift, pw, lift);
  }
  // 3. Decks, north to south.
  for (const i of tiles) {
    const tx = i % width, ty = (i / width) | 0, px = X(tx), top = Y(ty) - lift;
    const south = ty + 1 < height && hasFreeway(world, i + width);
    ctx.fillStyle = COLOUR.face;
    if (!south) ctx.fillRect(px, top + tile - 1, tile, FACE * T + 1);
    ctx.fillStyle = COLOUR.top;
    ctx.fillRect(px, top, tile, tile);
    if (T < 8) continue;   // too small to read the detail
    const unit = freewayUnit(world, i), links = freewayLinks(world, i), e = Math.max(2, Math.round(T * 0.09));
    ctx.fillStyle = COLOUR.edge;
    // Edges: a side with no neighbour of the same unit and no join through it.
    for (const [dir, nx, ny] of [[LINK_N, tx, ty - 1], [LINK_E, tx + 1, ty], [LINK_S, tx, ty + 1], [LINK_W, tx - 1, ty]] as const) {
      const inUnit = world.grid.inBounds(nx, ny) && unit.includes(ny * width + nx);
      if (inUnit || (links & dir)) continue;
      if (dir === LINK_N) ctx.fillRect(px, top, tile, e);
      else if (dir === LINK_S) ctx.fillRect(px, top + tile - e, tile, e);
      else if (dir === LINK_W) ctx.fillRect(px, top, e, tile);
      else ctx.fillRect(px + tile - e, top, e, tile);
    }
    // Lane line: on the edges two tiles of one unit share. A pair has one; a corner has the two round its inner tile.
    ctx.fillStyle = COLOUR.lane;
    const inner = isFreewayCorner(world, i) ? (world.layers.freeway[i] >> FREEWAY_SIDE_SHIFT) & 3 : -1;
    const quad = (world.layers.freeway[i] >> FREEWAY_QUAD_SHIFT) & 3;
    const lane = Math.max(1, Math.round(T * 0.07)), dash = Math.max(2, Math.round(T * 0.18));
    const lineH = (y: number): void => { for (let d = 0; d < tile; d += 2 * dash) ctx.fillRect(px + d, y - lane / 2, Math.min(dash, tile - d), lane); };
    const lineV = (x: number): void => { for (let d = 0; d < tile; d += 2 * dash) ctx.fillRect(x - lane / 2, top + d, lane, Math.min(dash, tile - d)); };
    if (inner < 0) {
      // Each pair draws its centre line once, from its lead tile.
      if (isFreewayLead(world, i)) {
        const side = freewaySide(world, i);
        if (side === LINK_S) lineH(top + tile); else if (side === LINK_N) lineH(top);
        else if (side === LINK_E) lineV(px + tile); else if (side === LINK_W) lineV(px);
      }
    } else if (quad === inner) {
      // The inner tile: its two inward sides.
      lineH((inner >> 1) === 0 ? top + tile : top);
      lineV((inner & 1) === 0 ? px + tile : px);
    }
  }
  ctx.restore();
}

