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
// Interchange pieces (sim/freewayPieces.ts) are drawn here too, by `drawFreewayPiece`: the RAMP is a wedge rising
// from the street to the deck's height, the TRUMPET a descending slab with a loop road at its foot, the DIAMOND four corner ramps either side of the crossing road, the CLOVERLEAF a cross of two raised arms over four corner loops. Both stand on
// the ground (no deck tile in the layer) and are drawn from their `buildingShape`, turned by `rot`; one that joins
// nothing yet (`freewayPieceJoined`) is drawn rust-coloured.
// The DIAMOND is four corner ramps either side of the crossing road; the CLOVERLEAF a cross of two raised arms
// with a loop road in each corner.

import type { World } from '../sim/World';
import { isFreewayPiece, freewayPieceLinks, freewayPieceJoined } from '../sim/freewayPieces';
import { buildingShape } from '../sim/buildingShapes';
import { hasFreeway, freewayLinks, freewayUnit, isFreewayLead, isFreewayCorner, freewaySide } from '../sim/freeway';
import { BUILDING_FREEWAY_RAMP, BUILDING_FREEWAY_TRUMPET, BUILDING_FREEWAY_DIAMOND, BUILDING_FREEWAY_CLOVERLEAF, FREEWAY_QUAD_SHIFT, FREEWAY_SIDE_SHIFT } from '../sim/constants';

type Ctx = CanvasRenderingContext2D;

const LINK_N = 1, LINK_E = 2, LINK_S = 4, LINK_W = 8;
const LIFT = 7 / 17;       // deck height above the ground, in tiles (docs/SCALE.md: a tile is 17 m)
const FACE = 0.16;         // the deck's front face, in tiles
const COLOUR = {
  top: '#8b8e93', topOpen: '#a58a72', pad: '#6d7075', face: '#3d4045', edge: '#e6e8ea', lane: '#f4d95c', pillar: '#a3a29d', pillarDark: '#77766f', shadow: 'rgba(10,14,20,0.45)',
};

/**
 * The freeway over the tiles x0..x1, y0..y1 (the view), with the map's origin at screen (sx, sy) and `T` pixels a tile.
 * Drawn in three passes (shadows, pillars, decks, rows top to bottom) so a deck hides the one behind it.
 */
export function drawFreewayPlaceholder(ctx: Ctx, world: World, sx: number, sy: number, T: number, x0: number, y0: number, x1: number, y1: number): void {
  const { width, height } = world.grid;
  const pieces = world.buildings.filter((b) => isFreewayPiece(b.kind));
  if (world.freewayVersion === 0 && pieces.length === 0) return;
  // A deck is lifted up the page, so the row below the view can show in it.
  const xa = Math.max(0, x0 - 1), xb = Math.min(width - 1, x1 + 1), ya = Math.max(0, y0), yb = Math.min(height - 1, y1 + 1);
  const tile = Math.ceil(T), lift = LIFT * T;
  const X = (tx: number): number => Math.floor(sx + tx * T), Y = (ty: number): number => Math.floor(sy + ty * T);
  let any = false;
  const tiles: number[] = [];
  for (let ty = ya; ty <= yb; ty++) for (let tx = xa; tx <= xb; tx++) if (hasFreeway(world, ty * width + tx)) { tiles.push(ty * width + tx); any = true; }
  if (!any && pieces.length === 0) return;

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
  // 2b. The pieces, on the ground and rising to the deck (a ramp reaches deck height at its high end).
  for (const b of pieces) {
    if (b.tx < x0 - 4 || b.tx > x1 + 4 || b.ty < y0 - 4 || b.ty > y1 + 5) continue;
    drawFreewayPiece(ctx, world, b.tx, b.ty, b.kind, b.rot ?? 0, sx, sy, T);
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


type Pt = [number, number, number];

/**
 * One interchange piece: `kind` (a ramp or a trumpet) anchored at (tx, ty) and turned `rot`, with the map's origin at
 * screen (sx, sy) and `T` pixels a tile. Local coordinates (u, v, h) are in tiles at rotation 0, from the anchor
 * tile's top-left corner, h up from the ground; they are turned about the anchor tile's centre as building shapes are.
 */
export function drawFreewayPiece(ctx: Ctx, world: World, tx: number, ty: number, kind: number, rot: number, sx: number, sy: number, T: number): void {
  const joined = freewayPieceJoined(freewayPieceLinks(world, tx, ty, kind, rot));
  const r = rot & 3;
  const pt = (u: number, v: number, h = 0): [number, number] => {
    const a = u - 0.5, b = v - 0.5;
    const [ra, rb] = r === 0 ? [a, b] : r === 1 ? [-b, a] : r === 2 ? [-a, -b] : [b, -a];
    return [sx + (tx + 0.5 + ra) * T, sy + (ty + 0.5 + rb - h * LIFT) * T];
  };
  const poly = (pts: Pt[], fill: string): void => {
    ctx.fillStyle = fill; ctx.beginPath();
    pts.forEach(([u, v, h], k) => { const [x, y] = pt(u, v, h); if (k === 0) ctx.moveTo(x, y); else ctx.lineTo(x, y); });
    ctx.closePath(); ctx.fill();
  };
  const top = joined ? COLOUR.top : COLOUR.topOpen;
  const tiles = buildingShape(kind, rot);
  ctx.save();
  // Every tile of the piece is paved at the ground.
  ctx.fillStyle = COLOUR.pad;
  for (const [dx, dy] of tiles) ctx.fillRect(Math.floor(sx + (tx + dx) * T), Math.floor(sy + (ty + dy) * T), Math.ceil(T), Math.ceil(T));
  if (kind === BUILDING_FREEWAY_RAMP) {
    // From the street (the anchor's far edge, ground) up to the high end's far edge, deck height. Walls first, then the surface.
    const a = 0.12, b = 0.88;
    poly([[0, a, 0], [2, a, 1], [2, a, 0], [0, a, 0]], COLOUR.face);
    poly([[0, b, 0], [2, b, 1], [2, b, 0], [0, b, 0]], COLOUR.face);
    poly([[0, a, 0], [2, a, 1], [2, b, 1], [0, b, 0]], top);
    if (T >= 8) {
      const edge = (v: number): void => { ctx.strokeStyle = COLOUR.edge; ctx.lineWidth = Math.max(2, T * 0.07); const [x0, y0] = pt(0, v, 0), [x1, y1] = pt(2, v, 1); ctx.beginPath(); ctx.moveTo(x0, y0); ctx.lineTo(x1, y1); ctx.stroke(); };
      edge(a); edge(b);
      ctx.strokeStyle = COLOUR.lane; ctx.lineWidth = Math.max(1, T * 0.06); ctx.setLineDash([T * 0.2, T * 0.2]);
      const [x0, y0] = pt(0, 0.5, 0), [x1, y1] = pt(2, 0.5, 1); ctx.beginPath(); ctx.moveTo(x0, y0); ctx.lineTo(x1, y1); ctx.stroke(); ctx.setLineDash([]);
    }
  } else if (kind === BUILDING_FREEWAY_TRUMPET) {
    // A slab two tiles wide down from the run's end (east, deck height) to the middle of the block, and a loop road
    // at its foot that takes the traffic round and out to the highway on the west.
    poly([[1, 0.08, 0], [2, 0.08, 1], [2, 0.08, 0], [1, 0.08, 0]], COLOUR.face);
    poly([[1, 1.92, 0], [2, 1.92, 1], [2, 1.92, 0], [1, 1.92, 0]], COLOUR.face);
    poly([[1, 0.08, 0], [2, 0.08, 1], [2, 1.92, 1], [1, 1.92, 0]], top);
    const loop = (width: number, colour: string, dash: number[]): void => {
      ctx.strokeStyle = colour; ctx.lineWidth = width; ctx.setLineDash(dash); ctx.lineCap = 'butt'; ctx.beginPath();
      for (let k = 0; k <= 24; k++) { const th = Math.PI * 0.5 + (k / 24) * Math.PI * 1.75, [x, y] = pt(0.62 + 0.4 * Math.cos(th), 1.0 + 0.78 * Math.sin(th) * 0.9, 0); if (k === 0) ctx.moveTo(x, y); else ctx.lineTo(x, y); }
      ctx.stroke(); ctx.setLineDash([]);
    };
    loop(T * 0.34, top, []);
    if (T >= 8) { loop(T * 0.05, COLOUR.lane, [T * 0.16, T * 0.16]); }
    // The way out west, along the middle of the block.
    ctx.strokeStyle = top; ctx.lineWidth = T * 0.34; ctx.beginPath(); { const [x0, y0] = pt(0, 1, 0), [x1, y1] = pt(0.3, 1, 0); ctx.moveTo(x0, y0); ctx.lineTo(x1, y1); } ctx.stroke();
  } else if (kind === BUILDING_FREEWAY_DIAMOND) {
    // Four single-tile ramps at the corners, each rising from the outside edge to the deck's edge (rows 1–2 at rotation 0).
    for (const [dx, dy] of [[0, 0], [2, 0], [0, 3], [2, 3]] as const) {
      const [v0, v1] = dy === 0 ? [dy, dy + 1] : [dy + 1, dy];   // towards the deck: south from the top pair, north from the bottom pair
      poly([[dx + 0.12, v0, 0], [dx + 0.12, v1, 1], [dx + 0.12, v1, 0], [dx + 0.12, v0, 0]], COLOUR.face);
      poly([[dx + 0.88, v0, 0], [dx + 0.88, v1, 1], [dx + 0.88, v1, 0], [dx + 0.88, v0, 0]], COLOUR.face);
      poly([[dx + 0.12, v0, 0], [dx + 0.12, v1, 1], [dx + 0.88, v1, 1], [dx + 0.88, v0, 0]], top);
      if (T >= 8) {
        ctx.strokeStyle = COLOUR.lane; ctx.lineWidth = Math.max(1, T * 0.06); ctx.setLineDash([T * 0.18, T * 0.18]);
        const [x0, y0] = pt(dx + 0.5, v0, 0), [x1, y1] = pt(dx + 0.5, v1, 1);
        ctx.beginPath(); ctx.moveTo(x0, y0); ctx.lineTo(x1, y1); ctx.stroke(); ctx.setLineDash([]);
      }
    }
  } else if (kind === BUILDING_FREEWAY_CLOVERLEAF) {
    // A loop road in each corner, on the ground; then the two raised arms crossing in the middle.
    const n = 6;
    for (const [cu, cv] of [[1.5, 1.5], [n - 1.5, 1.5], [1.5, n - 1.5], [n - 1.5, n - 1.5]] as const) {
      const ring = (w: number, colour: string, dash: number[]): void => {
        ctx.strokeStyle = colour; ctx.lineWidth = w; ctx.setLineDash(dash); ctx.beginPath();
        for (let k = 0; k <= 32; k++) { const th = (k / 32) * Math.PI * 2, [x, y] = pt(cu + 0.95 * Math.cos(th), cv + 0.95 * Math.sin(th), 0); if (k === 0) ctx.moveTo(x, y); else ctx.lineTo(x, y); }
        ctx.stroke(); ctx.setLineDash([]);
      };
      ring(T * 0.34, top, []);
      if (T >= 8) ring(T * 0.05, COLOUR.lane, [T * 0.16, T * 0.16]);
    }
    const slab = (u0: number, v0: number, u1: number, v1: number): void => {
      const corners: Pt[] = [[u0, v0, 1], [u1, v0, 1], [u1, v1, 1], [u0, v1, 1]];
      ctx.save(); ctx.translate(0, FACE * T); poly(corners, COLOUR.face); ctx.restore();
      poly(corners, top);
      if (T < 8) return;
      ctx.strokeStyle = COLOUR.edge; ctx.lineWidth = Math.max(2, T * 0.07);
      const e = (a: Pt, b: Pt): void => { const [x0, y0] = pt(...a), [x1, y1] = pt(...b); ctx.beginPath(); ctx.moveTo(x0, y0); ctx.lineTo(x1, y1); ctx.stroke(); };
      if (u1 - u0 > v1 - v0) { e([u0, v0, 1], [u1, v0, 1]); e([u0, v1, 1], [u1, v1, 1]); } else { e([u0, v0, 1], [u0, v1, 1]); e([u1, v0, 1], [u1, v1, 1]); }
    };
    slab(2, 0, 4, n); slab(0, 2, n, 4);
  }
  ctx.restore();
}
