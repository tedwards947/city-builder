// Freeway art (FREEWAY_DESIGN.md phase 5), drawn in code in the clay look like the roads and the elevated rail.
// The owner's picks (2026-12-04, art/clay-set mock-up rounds 1–6): the Brutalist look, the deck 9 m up.
// Reads the sim only through sim/freeway.ts and sim/freewayPieces.ts.
//
// Geometry, in tiles (one tile is 17 m, docs/SCALE.md):
//   - a pair is 2 tiles wide: two carriageways of three lanes, a concrete barrier on the outer edges and down the
//     middle (the pair's shared edge);
//   - a corner block is a quarter disc of radius 2 round the block's corner on the inside of the bend, so the lanes
//     curve and line up with the pairs on both open faces;
//   - the deck is DECK_M metres up at 0.04 tile of screen a metre (the house style: 0.12 tile a 3 m floor);
//   - hammerhead piers stand under the deck's front edge, where they can be seen, never on a road or track;
//   - the deck's face shows board-marked concrete, its underside a band of shade in the gap above the ground.
// The END piece (2×2) ramps the run's two carriageways straight down onto the road beyond it. A RAMP (1×4) runs
// alongside the run: from a street-width foot at the road it climbs beside the deck and, at deck height, its outer
// barrier eases in on a curve to meet the freeway's (an acceleration lane).
// A run end that joins nothing, and a piece that joins nothing, read as unfinished: raw pale concrete, red-and-white
// barriers and no lane paint (rebar too, on a run's end). A piece that a freeway reaches is finished road, any arm or
// foot that meets nothing yet barriered off.

import { noteMotion, MOTION_FPS } from './frameReport';
import type { World } from '../sim/World';
import { isFreewayPiece, freewayPieceLinks, freewayPieceJoined, freewayPieceVolume, freewayPieceNumbers, freewayPieces, freewayPieceSeats } from '../sim/freewayPieces';
import { freewayNode, freewayVolume, freewayCapacity, freewayLeadFor } from '../sim/TrafficData';
import { CAR_COLOURS, TRUCK_LEN } from './clay/roads';
import { buildingShape } from '../sim/buildingShapes';
import { hasFreeway, freewayLinks, isFreewayLead, isFreewayCorner, freewaySide } from '../sim/freeway';
import { BUILDING_FREEWAY_RAMP, BUILDING_FREEWAY_END, BUILDING_FREEWAY_CLOVERLEAF, FREEWAY_QUAD_SHIFT, FREEWAY_SIDE_SHIFT } from '../sim/constants';

type Ctx = CanvasRenderingContext2D;
type Pt = [number, number, number];
const LINK_N = 1, LINK_E = 2, LINK_S = 4, LINK_W = 8;

/** The deck's height, in metres, and in tiles of screen (docs/SCALE.md). */
export const DECK_M = 9;
export const FREEWAY_LIFT = DECK_M * 0.04;

const C = {
  asphalt: '#66696d', lane: '#eeeee8', edgeLine: '#e9c94e',
  barrier: '#d3ccbf', barrierDark: '#a59e92',
  face: '#aaa397', faceDark: '#827b70', marks: 'rgba(70,62,52,0.2)',
  pier: '#b7b0a3', pierDark: '#837c71',
  raw: '#d9d3c4', underside: 'rgba(12,16,20,0.42)', shadow: 'rgba(15,20,25,0.22)',
  hazard: '#d2412f', hazardLight: '#f4f1ea', rebar: '#8a5a3c', giveWay: '#ece5d2',
  verge: '#4b6a45', vergeEdge: '#40603b',   // the mown grass a piece stands in
};
const FACE_H = 0.15;   // the deck's face, in tiles of screen
const ROAD_ASPHALT = ['', '#63676e', '#585c63', '#42464d'];   // street, avenue, highway (clay/roads.ts)

// Across one carriageway (1 tile), from its outer edge: barrier, edge line, two dashed lane lines, inner edge line.
const BAR = 0.07, EDGE_OUT = 0.14, DASH = [0.41, 0.68], EDGE_IN = 0.93;

interface Unit { bottom: number; draw: (pass: 'shadow' | 'pier' | 'deck') => void; cars?: () => void }

// ── Traffic ─────────────────────────────────────────────────────────────────
// Cars on the freeway, drawn like the road cars (clay/roads.ts): each lane is a row of slots moving along it, filled
// as the traffic's load says, so cars stream from tile to tile with no agents. Traffic keeps right. A jammed stretch
// (load over 1) crawls with its brake lights on.

/** This frame's traffic drawing (set by drawFreeway), or null when cars are not drawn. */
let flow: { ctx: Ctx; T: number; time: number; density: number } | null = null;
/** Told of each car as it is drawn, at night (render/carLights.ts): screen place, heading, lorry, braking. */
type CarSink = (x: number, y: number, ang: number, lorry: boolean, braking: boolean) => void;
let sink: CarSink | null = null;
export function noteFreewayCars(to: CarSink | null): void { sink = to; }
/** How busy a stretch is: trips ÷ capacity, and the share of them that is goods (vans and lorries). */
interface Busy { load: number; goods: number }
/** Lane centres across a carriageway, in tiles from its outer edge (between its edge lines). */
const LANE_AT = [0.27, 0.545, 0.81];
const SLOT = 0.36, FREE_SPEED = 1.8, JAM_SPEED = 0.25, FILL_AT_CAPACITY = 0.62;
const hash3 = (a: number, b: number, c: number): number => {
  let h = (Math.imul(a, 374761393) + Math.imul(b, 668265263) + Math.imul(c, 2147483647)) | 0;
  h = Math.imul(h ^ (h >>> 13), 1274126177);
  return ((h ^ (h >>> 16)) >>> 0) / 4294967296;
};

/** One car (or van, kind 1, or lorry, kind 2) centred at screen (x, y), heading `ang` radians on screen. */
function drawCar(ctx: Ctx, x: number, y: number, ang: number, kind: number, colour: number, braking: boolean, T: number): void {
  const len = (kind === 2 ? TRUCK_LEN : kind === 1 ? 0.3 : 0.25) * T, wid = (kind === 2 ? 0.17 : 0.15) * T, col = CAR_COLOURS[colour];
  ctx.save(); ctx.translate(x, y);
  ctx.save(); ctx.translate(T * 0.012, T * 0.028); ctx.rotate(ang);
  ctx.fillStyle = 'rgba(20,24,28,0.3)'; ctx.beginPath(); ctx.roundRect(-len / 2, -wid / 2, len, wid, wid * 0.4); ctx.fill();
  ctx.restore();
  ctx.rotate(ang);
  ctx.fillStyle = kind === 2 ? CAR_COLOURS[0] : col; ctx.beginPath(); ctx.roundRect(-len / 2, -wid / 2, len, wid, wid * 0.4); ctx.fill();
  if (kind === 2) {
    ctx.fillStyle = col; ctx.beginPath(); ctx.roundRect(len / 2 - len * 0.28, -wid / 2, len * 0.28, wid, wid * 0.35); ctx.fill();
  } else if (T >= 16) {
    ctx.fillStyle = 'rgba(30,40,55,0.8)'; ctx.beginPath(); ctx.roundRect(-len * 0.27, -wid * 0.37, len * 0.56, wid * 0.74, wid * 0.22); ctx.fill();
    ctx.fillStyle = col; ctx.fillRect(-len * (kind === 1 ? 0.24 : 0.17), -wid * 0.37, len * (kind === 1 ? 0.38 : 0.27), wid * 0.74);
  }
  if (braking) { ctx.fillStyle = '#ff4a3d'; ctx.fillRect(-len / 2, -wid * 0.42, len * 0.08, wid * 0.26); ctx.fillRect(-len / 2, wid * 0.16, len * 0.08, wid * 0.26); }
  ctx.restore();
}

/**
 * The cars in one lane: `scr(s)` is the screen point `s` tiles along it (0 to `len`), `base` where the lane starts in
 * a coordinate shared with the lanes it runs on from (so cars flow from tile to tile), `dir` +1 if traffic runs the way
 * `s` grows. `skip(s)` hides cars there (under a bridge).
 */
function laneCars(scr: (s: number) => [number, number], len: number, base: number, dir: number, key: number, busy: Busy, skip?: (s: number) => boolean): void {
  const f = flow;
  if (!f || !(busy.load > 0.04)) return;
  const fill = Math.min(1, busy.load * FILL_AT_CAPACITY) * f.density, braking = busy.load > 1;
  const shift = dir * FREE_SPEED * (braking ? JAM_SPEED : 1) * f.time;
  const k0 = Math.floor((base - shift - 0.3) / SLOT), k1 = Math.ceil((base + len - shift + 0.3) / SLOT);
  // A lorry (9 m, longer than a slot) takes its slot and the one behind it, as on the roads: only even slots hold
  // lorries, so they never chain, and it sits half a slot back.
  const lorry = (k: number): boolean => (k & 1) === 0 && hash3(k, key, 1) < fill && hash3(k, key, 3) < busy.goods * 0.3;
  for (let k = k0; k <= k1; k++) {
    if (hash3(k, key, 1) >= fill || lorry(k + dir)) continue;
    const isLorry = lorry(k), h = hash3(k, key, 3);
    const sAt = k * SLOT + shift + (hash3(k, key, 2) - 0.5) * 0.1 - base - (isLorry ? dir * SLOT / 2 : 0);
    if (sAt < 0 || sAt >= len || (skip && skip(sAt))) continue;
    const [x, y] = scr(sAt), [xa, ya] = scr(Math.max(0, sAt - 0.05)), [xb, yb] = scr(Math.min(len, sAt + 0.05));
    const ang = Math.atan2(yb - ya, xb - xa) + (dir < 0 ? Math.PI : 0);
    noteMotion(MOTION_FPS);
    drawCar(f.ctx, x, y, ang, isLorry ? 2 : h < busy.goods * 0.45 && h >= busy.goods * 0.3 ? 1 : 0, Math.floor(hash3(k, key, 4) * CAR_COLOURS.length), braking, f.T);
    sink?.(x, y, ang, isLorry, braking);
  }
}

/** A ramp's lane width and how far its merge runs, in tiles (owner, 2026-12-04: slim, one lane of 5 m; a long merge). */
const RAMP_W = 0.3, RAMP_MERGE = 2;

/**
 * Whether a freeway piece on tile (tx + ox, ty + oy) takes the run whose end pair is (tx, ty) and (tx + px, ty + py),
 * looking `dir` from it: a freeway end's or a cloverleaf's seat on that side is exactly this pair. A run's end merely
 * against a piece (a cloverleaf's corner, one row off its side) is not joined and keeps its pin (#813). A ramp has no
 * seats (it meets a run alongside): any end against one is left alone, as before.
 */
function pieceTakes(world: World, tx: number, ty: number, px: number, py: number, dir: number, ox: number, oy: number): boolean {
  const width = world.grid.width, x = tx + ox, y = ty + oy;
  if (!world.grid.inBounds(x, y)) return false;
  const i = y * width + x, kind = world.layers.building[i];
  if (!isFreewayPiece(kind)) return false;
  const anchor = world.buildingAnchorAt(i), ax = anchor % width, ay = (anchor - ax) / width;
  const seats = freewayPieceSeats(ax, ay, kind, world.buildingRot[anchor] ?? 0);
  if (seats.length === 0) return true;
  const on = (s: [number, number], u: number, v: number) => s[0] === u && s[1] === v;
  return seats.some(([a, b, d]) => d === dir && (on(a, tx, ty) || on(b, tx, ty)) && (on(a, tx + px, ty + py) || on(b, tx + px, ty + py)));
}

/** The freeway over the tiles x0..x1, y0..y1 (the view), with the map's origin at screen (sx, sy) and `T` pixels a tile. */
export function drawFreeway(ctx: Ctx, world: World, sx: number, sy: number, T: number, x0: number, y0: number, x1: number, y1: number, now = 0): void {
  const { width, height } = world.grid;
  const pieces = world.buildings.filter((b) => isFreewayPiece(b.kind));
  if (world.freewayVersion === 0 && pieces.length === 0) return;
  const L = FREEWAY_LIFT * T;
  // A deck is lifted up the page, so rows below the view can show in it.
  const xa = Math.max(0, x0 - 2), xb = Math.min(width - 1, x1 + 2), ya = Math.max(0, y0 - 1), yb = Math.min(height - 1, y1 + 2);
  const free = (tx: number, ty: number): boolean => { if (!world.grid.inBounds(tx, ty)) return false; const i = ty * width + tx; return world.layers.roadClass[i] === 0 && world.layers.rail[i] === 0; };
  const units: Unit[] = [];
  const seen = new Set<number>();
  const d = world.traffic;
  /** How busy the freeway over tile `i` is (its unit's lead line carries the traffic). */
  const busyAt = (i: number): Busy => {
    const vol = d ? freewayVolume(world, d, i) : 0, lead = d ? freewayLeadFor(world, i) : -1;
    return { load: vol / freewayCapacity(), goods: d && vol > 0 && lead >= 0 ? d.goods.volume[freewayNode(d, lead)] / vol : 0 };
  };
  for (let ty = ya; ty <= yb; ty++) for (let tx = xa; tx <= xb; tx++) {
    const i = ty * width + tx;
    if (!hasFreeway(world, i)) continue;
    if (isFreewayCorner(world, i)) {
      const q = (world.layers.freeway[i] >> FREEWAY_QUAD_SHIFT) & 3, bx = tx - (q & 1), by = ty - (q >> 1), key = by * width + bx;
      if (seen.has(key)) continue;
      seen.add(key);
      units.push(cornerUnit(ctx, sx, sy, T, L, bx, by, (world.layers.freeway[i] >> FREEWAY_SIDE_SHIFT) & 3, free, busyAt(i)));
    } else if (isFreewayLead(world, i)) {
      const side = freewaySide(world, i), links = freewayLinks(world, i);
      const px = side === LINK_E ? 1 : side === LINK_W ? -1 : 0, py = side === LINK_S ? 1 : side === LINK_N ? -1 : 0;
      const alongX = py !== 0;   // the run goes east–west when the partner is north or south
      // An end with no join is unfinished, unless a piece takes it or it runs off the map (a freeway point's mouth).
      const open = (dir: number, ox: number, oy: number): boolean => !(links & dir) && world.grid.inBounds(tx + ox, ty + oy) && !pieceTakes(world, tx, ty, px, py, dir, ox, oy);
      const ends = alongX ? { a: open(LINK_W, -1, 0), b: open(LINK_E, 1, 0) } : { a: open(LINK_N, 0, -1), b: open(LINK_S, 0, 1) };
      // A north–south run carrying on off the map's south edge into a freeway point's mouth: its deck runs on, no face.
      const offSouth = !alongX && Math.min(ty, ty + py) + 1 >= height;
      units.push(pairUnit(ctx, sx, sy, T, L, Math.min(tx, tx + px), Math.min(ty, ty + py), alongX, ends, (tx + ty) % 2 === 0, free, busyAt(i), offSouth));
    }
  }
  for (const b of pieces) {
    if (b.tx < x0 - 7 || b.tx > x1 + 7 || b.ty < y0 - 7 || b.ty > y1 + 8) continue;
    units.push(...pieceUnits(ctx, world, b.tx, b.ty, b.kind, b.rot ?? 0, sx, sy, T, L, free));
  }
  if (units.length === 0) return;
  units.sort((a, b) => a.bottom - b.bottom);
  ctx.save(); ctx.lineCap = 'butt'; ctx.lineJoin = 'miter';
  for (const u of units) u.draw('shadow');
  for (const u of units) u.draw('pier');
  for (const u of units) u.draw('deck');
  // Cars, over every deck (a car on a bridge's lower road hides itself under the span).
  if (d && T >= TRAFFIC_MIN_TILE) {
    flow = { ctx, T, time: now / 1000, density: T < TRAFFIC_FULL_TILE ? 0.5 : 1 };
    for (const u of units) u.cars?.();
    flow = null;
  }
  ctx.restore();
}
/** Tile sizes below which no cars are drawn, and below which they are thinned (as the road cars, CanvasRenderer). */
const TRAFFIC_MIN_TILE = 12, TRAFFIC_FULL_TILE = 20;

/**
 * A freeway point's mouth off the map (connections, render/clay/connectionStubs.ts): the deck carried on `tiles` tiles
 * beyond the edge from the point's two mouth tiles (the first at (tx, ty)), towards `edge` (0 N, 1 E, 2 S, 3 W). The map's
 * origin is at screen (sx, sy), `T` pixels a tile. LOCKED: raw concrete, no paint, barriered at the map's edge. OPEN (not
 * joined): a finished deck, barriered at the map's edge until a run meets it. JOINED: open, and cars stream off to the
 * region and back on the run's own lanes.
 */
export function drawFreewayStub(ctx: Ctx, world: World, edge: number, tx: number, ty: number, tiles: number, sx: number, sy: number, T: number, state: 'locked' | 'open' | 'joined', now = 0): void {
  const [dx, dy] = [[0, -1], [1, 0], [0, 1], [-1, 0]][edge];
  const L = FREEWAY_LIFT * T, alongX = dx !== 0, d = world.traffic, { width } = world.grid;
  // The run's traffic, from the lead tile on the mouth (either of its two tiles).
  let busy: Busy = { load: 0, goods: 0 };
  if (state === 'joined' && d) {
    const i0 = ty * width + tx, i1 = alongX ? i0 + width : i0 + 1, lead = isFreewayLead(world, i0) ? i0 : isFreewayLead(world, i1) ? i1 : -1;
    if (lead >= 0) { const vol = freewayVolume(world, d, lead); busy = { load: vol / freewayCapacity(), goods: vol > 0 ? d.goods.volume[freewayNode(d, lead)] / vol : 0 }; }
  }
  const units: Unit[] = [];
  for (let k = 1; k <= tiles; k++) {
    const ex = alongX ? tx + dx * k : tx, ey = alongX ? ty : ty + dy * k;
    units.push(pairUnit(ctx, sx, sy, T, L, ex, ey, alongX, { a: false, b: false }, (ex + ey) % 2 === 0, () => true, busy));
  }
  units.sort((a, b) => a.bottom - b.bottom);
  ctx.save(); ctx.lineCap = 'butt'; ctx.lineJoin = 'miter';
  for (const u of units) u.draw('shadow');
  for (const u of units) u.draw('pier');
  for (const u of units) u.draw('deck');
  // The deck's top, as a screen rectangle (the stub's tiles, lifted).
  const kx0 = alongX ? (dx > 0 ? tx + 1 : tx - tiles) : tx, ky0 = alongX ? ty : (dy > 0 ? ty + 1 : ty - tiles);
  const rx = sx + kx0 * T, ry = sy + ky0 * T - L, rw = (alongX ? tiles : 2) * T, rh = (alongX ? 2 : tiles) * T;
  if (state === 'locked') {
    // Not built yet: bare concrete, the paint and asphalt washed out.
    ctx.fillStyle = C.raw; ctx.globalAlpha = 0.82; ctx.fillRect(Math.floor(rx), Math.floor(ry), Math.ceil(rw), Math.ceil(rh)); ctx.globalAlpha = 1;
  }
  if (state === 'joined') {
    if (T >= TRAFFIC_MIN_TILE && d) { flow = { ctx, T, time: now / 1000, density: T < TRAFFIC_FULL_TILE ? 0.5 : 1 }; for (const u of units) u.cars?.(); flow = null; }
  } else {
    // Closed at the map's edge: red-and-white barriers across both carriageways.
    const t = Math.max(2, T * 0.09);
    if (alongX) hazard(ctx, dx > 0 ? rx : rx + rw - t, ry, t, rh, true);
    else hazard(ctx, rx, dy > 0 ? ry : ry + rh - t, rw, t, false);
  }
  ctx.restore();
}

/** How far ahead of an open end (or round a piece that joins nothing) another freeway counts as a near miss, in tiles. */
export const FREEWAY_NEAR_MISS = 4;

/**
 * A "not joined" spot: where its pin goes, in tiles from the map's corner at deck height. `near`: another freeway is
 * within FREEWAY_NEAR_MISS tiles (a run stopped a tile or two short of a cloverleaf, say), so the pin pulses; `gap`:
 * for a run end, the tiles between it and what it nearly meets (inclusive; absent when they touch), to mark.
 */
export interface FreewaySpot { x: number; y: number; near: boolean; gap?: { x0: number; y0: number; x1: number; y1: number } }

/**
 * Where a "not joined" pin goes (render/clay/problemPins.ts, kind 'freeway'): over each piece that joins nothing, and
 * at each run end that meets nothing (not a piece, not the map's edge: a freeway point's mouth carries it on). Worked
 * out again only when the freeway layer or the buildings change.
 */
export function freewayUnjoinedSpots(world: World): readonly FreewaySpot[] {
  const memo = spotsMemo;
  if (memo && memo.world === world && memo.fv === world.freewayVersion && memo.edits === world.grid.edits) return memo.spots;
  const { width, height } = world.grid, spots: FreewaySpot[] = [];
  const pieceAt = (tx: number, ty: number): boolean => world.grid.inBounds(tx, ty) && isFreewayPiece(world.layers.building[ty * width + tx]);
  const freewayAt = (tx: number, ty: number): boolean => world.grid.inBounds(tx, ty) && (hasFreeway(world, ty * width + tx) || pieceAt(tx, ty));
  for (const p of freewayPieces(world)) {
    if (freewayPieceJoined(p.links)) continue;
    const b = world.buildings.find((q) => q.ty * width + q.tx === p.anchor);
    let x0 = Infinity, y0 = Infinity, x1 = -Infinity, y1 = -Infinity;
    for (const [dx, dy] of buildingShape(p.kind, b?.rot ?? 0)) { x0 = Math.min(x0, dx); y0 = Math.min(y0, dy); x1 = Math.max(x1, dx); y1 = Math.max(y1, dy); }
    const ax = p.anchor % width, ay = (p.anchor - ax) / width;
    // A near miss: a run within reach of the piece's footprint (its own tiles are pieces, not runs).
    let near = false;
    const R = FREEWAY_NEAR_MISS;
    for (let ty = ay + y0 - R; ty <= ay + y1 + R && !near; ty++) for (let tx = ax + x0 - R; tx <= ax + x1 + R && !near; tx++) {
      if (world.grid.inBounds(tx, ty) && hasFreeway(world, ty * width + tx)) near = true;
    }
    spots.push({ x: ax + (x0 + x1 + 1) / 2, y: ay + (y0 + y1 + 1) / 2, near });
  }
  if (world.freewayVersion !== 0) {
    for (let i = 0; i < width * height; i++) {
      if (!hasFreeway(world, i) || isFreewayCorner(world, i) || !isFreewayLead(world, i)) continue;
      const tx = i % width, ty = (i - tx) / width, side = freewaySide(world, i), links = freewayLinks(world, i);
      const alongX = side === LINK_N || side === LINK_S, mid = side === LINK_S || side === LINK_E ? 1 : 0;
      const px = side === LINK_E ? 1 : side === LINK_W ? -1 : 0, py = side === LINK_S ? 1 : side === LINK_N ? -1 : 0;
      const ends: [number, number, number][] = alongX ? [[LINK_W, -1, 0], [LINK_E, 1, 0]] : [[LINK_N, 0, -1], [LINK_S, 0, 1]];
      for (const [dir, ox, oy] of ends) {
        if ((links & dir) || !world.grid.inBounds(tx + ox, ty + oy) || pieceTakes(world, tx, ty, px, py, dir, ox, oy)) continue;
        // Look on ahead of the open end, across the pair, for the freeway it nearly meets.
        let hit = 0;
        for (let k = 1; k <= FREEWAY_NEAR_MISS && !hit; k++) if (freewayAt(tx + ox * k, ty + oy * k) || freewayAt(tx + px + ox * k, ty + py + oy * k)) hit = k;
        const spot: FreewaySpot = alongX ? { x: tx + (ox > 0 ? 1 : 0), y: ty + mid, near: hit > 0 } : { x: tx + mid, y: ty + (oy > 0 ? 1 : 0), near: hit > 0 };
        if (hit > 1) {
          const ax = tx + ox, bx = tx + ox * (hit - 1), ay = ty + oy, by = ty + oy * (hit - 1);
          spot.gap = { x0: Math.min(ax, bx, ax + px, bx + px), y0: Math.min(ay, by, ay + py, by + py), x1: Math.max(ax, bx, ax + px, bx + px), y1: Math.max(ay, by, ay + py, by + py) };
        }
        spots.push(spot);
      }
    }
  }
  spotsMemo = { world, fv: world.freewayVersion, edits: world.grid.edits, spots };
  return spots;
}
let spotsMemo: { world: World; fv: number; edits: number; spots: FreewaySpot[] } | null = null;

/** The face under a deck outline: the outline again, a face's depth lower, with two board-mark lines across it. */
function face(ctx: Ctx, path: Path2D, T: number, marks: boolean): void {
  const h = FACE_H * T;
  ctx.save(); ctx.translate(0, h); ctx.fillStyle = C.face; ctx.fill(path); ctx.restore();
  ctx.save(); ctx.translate(0, h * 0.5); ctx.fillStyle = C.faceDark; ctx.globalAlpha = 0.3; ctx.fill(path); ctx.restore();
  if (marks && T >= 14) {
    ctx.strokeStyle = C.marks; ctx.lineWidth = 1;
    for (const f of [0.38, 0.72]) { ctx.save(); ctx.translate(0, h * f); ctx.stroke(path); ctx.restore(); }
  }
}

/** A hammerhead pier standing at ground point (gx, gy), up to the deck's underside. */
function pier(ctx: Ctx, gx: number, gy: number, T: number, L: number): void {
  const top = gy - L + FACE_H * T * 0.9;
  if (gy - top < 1) return;
  const w = T * 0.24, g = ctx.createLinearGradient(gx - w / 2, 0, gx + w / 2, 0);
  g.addColorStop(0, C.pier); g.addColorStop(1, C.pierDark); ctx.fillStyle = g;
  ctx.fillRect(gx - w / 2, top, w, gy - top);
  const cap = Math.min(T * 0.1, (gy - top) * 0.5);
  ctx.fillStyle = C.pierDark; ctx.beginPath();
  ctx.moveTo(gx - T * 0.36, top); ctx.lineTo(gx + T * 0.36, top); ctx.lineTo(gx + T * 0.12, top + cap); ctx.lineTo(gx - T * 0.12, top + cap); ctx.fill();
}

/** Red-and-white barrier blocks filling (x, y, w, h), striped along its length. */
function hazard(ctx: Ctx, x: number, y: number, w: number, h: number, vertical: boolean): void {
  ctx.save(); ctx.beginPath(); ctx.rect(x, y, w, h); ctx.clip();
  ctx.fillStyle = C.hazardLight; ctx.fillRect(x, y, w, h);
  ctx.fillStyle = C.hazard;
  const n = Math.max(2, Math.round((vertical ? h : w) / Math.max(3, Math.min(w, h) * 1.4)));
  for (let k = 0; k < n; k += 2) { if (vertical) ctx.fillRect(x, y + (k * h) / n, w, h / n); else ctx.fillRect(x + (k * w) / n, y, w / n, h); }
  ctx.restore();
}

function rebar(ctx: Ctx, x: number, y: number, len: number, vertical: boolean, dir: number, T: number): void {
  if (T < 10) return;
  ctx.strokeStyle = C.rebar; ctx.lineWidth = Math.max(1, T * 0.02); ctx.beginPath();
  for (let k = 1; k < 8; k++) {
    const p = (k / 8) * len;
    if (vertical) { ctx.moveTo(x, y + p); ctx.lineTo(x + dir * T * 0.12, y + p - T * 0.02); } else { ctx.moveTo(x + p, y); ctx.lineTo(x + p + T * 0.02, y + dir * T * 0.12); }
  }
  ctx.stroke();
}

/** A straight pair: (ex, ey) its top-left tile, `alongX` an east–west run (2 tiles deep), else north–south (2 wide). */
function pairUnit(ctx: Ctx, sx: number, sy: number, T: number, L: number, ex: number, ey: number, alongX: boolean, ends: { a: boolean; b: boolean }, legs: boolean, free: (tx: number, ty: number) => boolean, busy: Busy, noFace = false): Unit {
  const X = (u: number): number => sx + u * T, Y = (v: number): number => sy + v * T;
  const w = alongX ? 1 : 2, d = alongX ? 2 : 1;
  const x0 = X(ex), y0 = Y(ey) - L, pw = w * T, ph = d * T;
  const rect = new Path2D(); rect.rect(Math.floor(x0), Math.floor(y0), Math.ceil(pw), Math.ceil(ph));
  return {
    bottom: ey + d,
    cars: () => {
      // Three lanes each way. East–west: the north carriageway runs west, the south east; north–south: the west
      // carriageway runs south, the east north (traffic keeps right).
      for (let lane = 0; lane < 3; lane++) for (const cw of [0, 1]) {
        const o = cw === 0 ? LANE_AT[lane] : 2 - LANE_AT[lane], key = (alongX ? ey : ex) * 8 + lane * 2 + cw;
        if (alongX) laneCars((s) => [X(ex + s), Y(ey + o) - L], 1, ex, cw === 0 ? -1 : 1, key, busy);
        else laneCars((s) => [X(ex + o), Y(ey + s) - L], 1, ey, cw === 0 ? 1 : -1, key, busy);
      }
    },
    draw: (pass) => {
      // Carrying on off the map, its shadow and underside would fall on the mouth's deck (drawn before it): skip them.
      if (pass === 'shadow') {
        if (!noFace) { ctx.fillStyle = C.shadow; ctx.fillRect(Math.floor(x0 + L * 0.9), Math.floor(Y(ey) + 0.05 * T), Math.ceil(pw), Math.ceil(ph)); }
        return;
      }
      if (pass === 'pier') {
        // The deck's underside in its own shade, seen in the gap under the front edge; then the piers.
        if (!noFace) { ctx.fillStyle = C.underside; ctx.fillRect(Math.floor(x0), Math.floor(Y(ey)), Math.ceil(pw), Math.ceil(ph)); }
        if (alongX && legs && free(ex, ey + 1)) pier(ctx, X(ex + 0.5), Y(ey + 2), T, L);
        if (!alongX && ends.b) for (const k of [0, 1]) if (free(ex + k, ey)) pier(ctx, X(ex + k + 0.5), Y(ey + 1), T, L);
        return;
      }
      if (!noFace) face(ctx, rect, T, true);
      ctx.fillStyle = C.asphalt; ctx.fill(rect);
      if (T < 6) return;
      // Lanes across the run: offsets from the pair's first edge, mirrored for the second carriageway.
      const off = (k: number): number[] => [k, 2 - k];
      ctx.save(); ctx.beginPath(); ctx.rect(x0, y0, pw, ph); ctx.clip();
      const line = (o: number, colour: string, wpx: number, dash: number[] = []): void => {
        ctx.strokeStyle = colour; ctx.lineWidth = wpx; ctx.setLineDash(dash); ctx.beginPath();
        if (alongX) { ctx.moveTo(x0 - 1, y0 + o * T); ctx.lineTo(x0 + pw + 1, y0 + o * T); } else { ctx.moveTo(x0 + o * T, y0 - 1); ctx.lineTo(x0 + o * T, y0 + ph + 1); }
        ctx.stroke(); ctx.setLineDash([]);
      };
      if (T >= 10) {
        const lw = Math.max(1, T * 0.03), dash = [T * 0.22, T * 0.28];
        for (const o of [...off(EDGE_OUT), ...off(EDGE_IN)]) line(o, C.edgeLine, lw);
        for (const k of DASH) for (const o of off(k)) line(o, C.lane, lw, dash);
      }
      for (const o of [BAR / 2, 2 - BAR / 2]) line(o, C.barrier, BAR * T);
      line(1, C.barrier, BAR * 1.2 * T);
      if (T >= 14) for (const o of [BAR, 2 - BAR]) line(o, C.barrierDark, Math.max(1, T * 0.015));
      ctx.restore();
      // An open end: red-and-white barriers across it and rebar sticking out.
      const t = Math.max(2, T * 0.09);
      for (const [isOpen, far] of [[ends.a, false], [ends.b, true]] as const) {
        if (!isOpen) continue;
        if (alongX) { hazard(ctx, far ? x0 + pw - t : x0, y0, t, ph, true); rebar(ctx, far ? x0 + pw : x0, y0, ph, true, far ? 1 : -1, T); }
        else { hazard(ctx, x0, far ? y0 + ph - t : y0, pw, t, false); rebar(ctx, x0, far ? y0 + ph : y0, pw, false, far ? 1 : -1, T); }
      }
    },
  };
}

/** A corner block: (bx, by) its north-west tile, `inner` the quarter on the inside of the bend (0 NW, 1 NE, 2 SW, 3 SE). */
function cornerUnit(ctx: Ctx, sx: number, sy: number, T: number, L: number, bx: number, by: number, inner: number, free: (tx: number, ty: number) => boolean, busy: Busy): Unit {
  const cxT = bx + ((inner & 1) ? 2 : 0), cyT = by + ((inner >> 1) ? 2 : 0);
  const a0 = [0, Math.PI / 2, -Math.PI / 2, Math.PI][inner], a1 = a0 + Math.PI / 2;
  const cx = sx + cxT * T, cyG = sy + cyT * T, cy = cyG - L;
  const disc = (lifted: boolean): Path2D => { const p = new Path2D(); const y = lifted ? cy : cyG; p.moveTo(cx, y); p.arc(cx, y, 2 * T, a0, a1); p.closePath(); return p; };
  const deck = disc(true);
  return {
    bottom: by + 2,
    cars: () => {
      // Round the bend: going the way the angle grows, the right-hand side is the inside, so the inner carriageway
      // runs that way and the outer one back.
      for (let lane = 0; lane < 3; lane++) for (const cw of [0, 1]) {
        const r = cw === 0 ? LANE_AT[lane] : 2 - LANE_AT[lane];
        laneCars((s) => { const th = a0 + s / r; return [cx + r * T * Math.cos(th), cy + r * T * Math.sin(th)]; }, r * Math.PI / 2, 0, cw === 0 ? 1 : -1, bx * 131 + by * 17 + lane * 2 + cw, busy);
      }
    },
    draw: (pass) => {
      if (pass === 'shadow') { ctx.save(); ctx.translate(L * 0.9, 0.05 * T); ctx.fillStyle = C.shadow; ctx.fill(disc(false)); ctx.restore(); return; }
      if (pass === 'pier') {
        ctx.fillStyle = C.underside; ctx.fill(disc(false));
        // Piers under the south-facing part of the arc.
        for (const f of [0.25, 0.5, 0.75]) {
          const a = a0 + f * (a1 - a0);
          if (Math.sin(a) < 0.3) continue;
          const gx = cxT + Math.cos(a) * 1.85, gy = cyT + Math.sin(a) * 1.85;
          if (free(Math.floor(gx), Math.floor(gy - 0.01))) pier(ctx, sx + gx * T, sy + gy * T, T, L);
        }
        return;
      }
      face(ctx, deck, T, false);
      ctx.fillStyle = C.asphalt; ctx.fill(deck);
      if (T < 6) return;
      const arc = (r: number, colour: string, w: number, dash: number[] = []): void => {
        ctx.strokeStyle = colour; ctx.lineWidth = w; ctx.setLineDash(dash); ctx.beginPath(); ctx.arc(cx, cy, r * T, a0, a1); ctx.stroke(); ctx.setLineDash([]);
      };
      ctx.save(); ctx.clip(deck);
      if (T >= 10) {
        const lw = Math.max(1, T * 0.03), dash = [T * 0.22, T * 0.28];
        for (const r of [EDGE_OUT, EDGE_IN, 2 - EDGE_OUT, 2 - EDGE_IN]) arc(r, C.edgeLine, lw);
        for (const k of DASH) { arc(k, C.lane, lw, dash); arc(2 - k, C.lane, lw, dash); }
      }
      arc(2 - BAR / 2, C.barrier, BAR * T); arc(1, C.barrier, BAR * 1.2 * T);
      ctx.fillStyle = C.barrier; ctx.beginPath(); ctx.arc(cx, cy, BAR * T, 0, Math.PI * 2); ctx.fill();
      ctx.restore();
    },
  };
}

/**
 * One interchange piece anchored at (tx, ty), turned `rot`. Local coordinates (u, v, h) are in tiles at rotation 0
 * from the anchor tile's top-left corner, h a share of the deck's height; they turn about the anchor tile's centre as
 * building shapes do (sim/buildingShapes.ts).
 */
function pieceUnits(ctx: Ctx, world: World, tx: number, ty: number, kind: number, rot: number, sx: number, sy: number, T: number, L: number, free: (tx: number, ty: number) => boolean): Unit[] {
  const links = freewayPieceLinks(world, tx, ty, kind, rot);
  // A piece looks finished as soon as a freeway reaches it (owner, 2026-12-07), though it carries no traffic (and
  // keeps its "not joined" pin) until the sim's rule, freewayPieceJoined, is met. One touching only a road stays raw.
  // A ramp's or end's foot that meets no road yet is closed with barriers.
  const joined = links.reach > 0, carries = freewayPieceJoined(links);
  const footOpen = joined && links.roads.length === 0 && kind !== BUILDING_FREEWAY_CLOVERLEAF;
  const traffic = world.traffic, vol = traffic ? freewayPieceVolume(traffic, ty * world.grid.width + tx) : 0;
  const busy: Busy = { load: vol / freewayPieceNumbers(kind).capacity, goods: traffic && vol > 0 ? traffic.goods.volume[freewayNode(traffic, ty * world.grid.width + tx)] / vol : 0 };
  const keyBase = (ty * world.grid.width + tx) * 64;
  const r = rot & 3, { width } = world.grid;
  const turn = (a: number, b: number): [number, number] => (r === 0 ? [a, b] : r === 1 ? [-b, a] : r === 2 ? [-a, -b] : [b, -a]);
  const pt = ([u, v, h]: Pt): [number, number] => { const [ra, rb] = turn(u - 0.5, v - 0.5); return [sx + (tx + 0.5 + ra) * T, sy + (ty + 0.5 + rb) * T - h * L]; };
  /** The map tile under local tile (cu, cv). */
  const tileAt = (cu: number, cv: number): [number, number] => { const [a, b] = turn(cu, cv); return [tx + a, ty + b]; };
  const path = (pts: Pt[]): Path2D => { const p = new Path2D(); pts.forEach((q, k) => { const [x, y] = pt(q); if (k === 0) p.moveTo(x, y); else p.lineTo(x, y); }); p.closePath(); return p; };
  const seg = (a: Pt, b: Pt, colour: string, w: number, dash: number[] = []): void => {
    const [x0, y0] = pt(a), [x1, y1] = pt(b); ctx.strokeStyle = colour; ctx.lineWidth = w; ctx.setLineDash(dash); ctx.beginPath(); ctx.moveTo(x0, y0); ctx.lineTo(x1, y1); ctx.stroke(); ctx.setLineDash([]);
  };
  const line = (pts: Pt[], colour: string, w: number, dash: number[] = []): void => {
    if (pts.length < 2) return;
    ctx.strokeStyle = colour; ctx.lineWidth = w; ctx.lineJoin = 'round'; ctx.lineCap = dash.length ? 'butt' : 'round'; ctx.setLineDash(dash);
    const p = new Path2D(); pts.forEach((q, k) => { const [x, y] = pt(q); if (k === 0) p.moveTo(x, y); else p.lineTo(x, y); }); ctx.stroke(p);
    ctx.setLineDash([]); ctx.lineCap = 'butt';
  };
  /** A path through local points: its length (on the ground, in tiles) and the screen point `s` tiles along it. */
  const along = (pts: Pt[]): { len: number; at: (s: number) => [number, number] } => {
    const cum = [0];
    for (let k = 1; k < pts.length; k++) cum.push(cum[k - 1] + Math.hypot(pts[k][0] - pts[k - 1][0], pts[k][1] - pts[k - 1][1]));
    const len = cum[cum.length - 1];
    return {
      len,
      at: (sv: number): [number, number] => {
        let k = 1;
        while (k < cum.length - 1 && cum[k] < sv) k++;
        const f = Math.min(1, Math.max(0, (sv - cum[k - 1]) / ((cum[k] - cum[k - 1]) || 1))), a = pts[k - 1], b = pts[k];
        return pt([a[0] + (b[0] - a[0]) * f, a[1] + (b[1] - a[1]) * f, a[2] + (b[2] - a[2]) * f]);
      },
    };
  };
  /** Whether the local direction (du, dv) points down the screen: a wall facing it is seen. */
  const facesViewer = (du: number, dv: number): boolean => turn(du, dv)[1] > 0.5;
  const top = joined ? C.asphalt : C.raw;
  const unfinished = (u: number, a: number, b: number): void => {
    const [x, y0] = pt([u, a, 1]), [x2, y1] = pt([u, b, 1]), vertical = Math.abs(y1 - y0) > Math.abs(x2 - x);
    const t = T * 0.09;
    hazard(ctx, Math.min(x, x2) - (vertical ? t / 2 : 0), Math.min(y0, y1) - (vertical ? 0 : t / 2), vertical ? t : Math.abs(x2 - x), vertical ? Math.abs(y1 - y0) : t, vertical);
  };
  /** Red-and-white barriers across a foot that meets no road yet, from local point `a` to `b`. */
  const closedFoot = (a: Pt, b: Pt): void => {
    const [x0, y0] = pt(a), [x1, y1] = pt(b), t = Math.max(2, T * 0.09), vertical = Math.abs(y1 - y0) > Math.abs(x1 - x0);
    hazard(ctx, vertical ? (x0 + x1) / 2 - t / 2 : Math.min(x0, x1), vertical ? Math.min(y0, y1) : (y0 + y1) / 2 - t / 2, vertical ? t : Math.abs(x1 - x0), vertical ? Math.abs(y1 - y0) : t, vertical);
  };
  const rowOf = (cells: [number, number][]): number => Math.max(...cells.map(([cu, cv]) => tileAt(cu, cv)[1]));
  const verge = (cells: [number, number][]): void => {
    for (const [cu, cv] of cells) {
      const [wx, wy] = tileAt(cu, cv), px = Math.floor(sx + wx * T), py = Math.floor(sy + wy * T), s2 = Math.ceil(T);
      ctx.fillStyle = C.vergeEdge; ctx.fillRect(px, py, s2, s2);
      ctx.fillStyle = C.verge; ctx.fillRect(px + 1, py + 1, s2 - 2, s2 - 2);
    }
  };

  /**
   * A ramp alongside the run, in local coordinates: its foot is the tile in column `fc`, row `rw`, at the road's side
   * (towards −`dir` along u); it climbs towards `dir` and merges over the last two tiles. `into` (+1 or −1) is the side
   * the freeway is on, across v. At the foot it narrows evenly from the street's width to one lane; it climbs over
   * the next tiles and merges into the freeway's outer lane over the last two, and on screen its line is one smooth S.
   */
  const slip = (fc: number, rw: number, dir: 1 | -1, into: 1 | -1): Unit[] => {
    const W = RAMP_W, MERGE = RAMP_MERGE, cells: [number, number][] = [0, 1, 2, 3].map((k) => [fc + dir * k, rw]);
    const u0 = fc + (dir > 0 ? 0 : 1), ce = 4 - MERGE;               // the foot's edge; where the climb ends (along u)
    const edge = into > 0 ? rw + 1 : rw, v0 = rw + 0.5, vEnd = edge + into * W / 2;
    const ease = (f: number): number => { const t = Math.min(1, Math.max(0, f)); return t * t * (3 - 2 * t); };
    const N = 64, cen: Pt[] = [], widths: number[] = [];
    // Its line on screen is one smooth S from the foot to the end of the merge, level at both ends. Height pushes a
    // point up the screen, so where local v runs up and down the screen (sv ±1) the sideways position is worked out
    // from that screen line and the height; where v runs across the screen (sv 0) the two don't meet and v just eases.
    const sv = turn(0, 1)[1], LT = FREEWAY_LIFT;
    const Y0 = v0 * sv, Y3 = vEnd * sv - LT;
    for (let k = 0; k <= N; k++) {
      const a = 4 * (k / N), u = u0 + dir * a, h = ease((a - 0.35) / (ce - 0.35)), s2 = ease(a / 4);
      const v = sv !== 0 ? (Y0 + (Y3 - Y0) * s2 + h * LT) / sv : v0 + (vEnd - v0) * s2;
      cen.push([u, v, h]);
      widths.push(W + (0.5 - W) * (1 - ease(a / 0.8)));
    }
    const side = (sgn: number): Pt[] => cen.map(([u, v, h], k) => {
      const [u1, v1] = cen[Math.min(N, k + 1)], [ua, va] = cen[Math.max(0, k - 1)];
      const du = u1 - ua, dv = v1 - va, l = Math.hypot(du, dv) || 1;
      return [u - (dv / l) * sgn * widths[k] / 2, v + (du / l) * sgn * widths[k] / 2, h];
    });
    const sOut = (dir > 0 ? -1 : 1) * into;                            // the normal's sign on the side away from the freeway
    const out = side(sOut), inn = side(-sOut);
    const kw = 0.07 * T;
    const kerbOf = (pts: Pt[]): Pt[] => pts.map(([u, v, h], k) => { const c = cen[k]; const du = u - c[0], dv = v - c[1], l = Math.hypot(du, dv) || 1; return [u + (du / l) * (kw / T / 2), v + (dv / l) * (kw / T / 2), h]; });
    const outK = kerbOf(out), innK = kerbOf(inn), vBar = edge + into * BAR / 2;
    // The nose: where the ramp's inner edge reaches the freeway's edge; from there it is part of the freeway.
    const kmRaw = inn.findIndex(([, v, h]) => h > 0.99 && (into > 0 ? v >= edge : v <= edge)), km = kmRaw < 0 ? N : kmRaw;
    const kf = Math.max(0, cen.findIndex(([, , h]) => h > 0.995));
    const outerSeen = facesViewer(0, -into);
    const stop = edge + into * (EDGE_OUT + 0.03);
    const clampIn = (pts: Pt[]): Pt[] => pts.map(([u, v, h]) => [u, into > 0 ? Math.min(v, stop) : Math.max(v, stop), h]);
    const band = (from: number, to: number): void => {
      const pts = [...out.slice(from, to + 1), ...clampIn(inn.slice(from, to + 1)).reverse()];
      if (!joined) { ctx.fillStyle = C.raw; ctx.fill(path(pts)); return; }
      const g = ctx.createLinearGradient(...pt(cen[0]), ...pt(cen[Math.round(N * 0.25)]));
      g.addColorStop(0, ROAD_ASPHALT[1]); g.addColorStop(1, C.asphalt);
      ctx.fillStyle = from > 0 ? C.asphalt : g; ctx.fill(path(pts));
    };
    // Which way it runs: traffic keeps right, so the carriageway beside it runs along (n.y, −n.x), n pointing from the
    // freeway to the ramp: an on-ramp climbs from the street, an off-ramp comes down to it (with a give-way line).
    const [nx, ny] = turn(0, -into), [ax, ay] = turn(dir, 0), onRamp = ax * ny + ay * -nx > 0;
    const marks = (): void => {
      if (!joined || T < 10) return;
      const k0 = Math.round(N * 0.16), [x0, y0] = pt(cen[k0]), [x1, y1] = pt(cen[k0 + 3]);
      const ang = Math.atan2(y1 - y0, x1 - x0) + (onRamp ? 0 : Math.PI), al = 0.18 * T, aw = 0.08 * T;
      ctx.save(); ctx.translate(x0, y0); ctx.rotate(ang); ctx.fillStyle = C.lane; ctx.beginPath();
      ctx.moveTo(al / 2, 0); ctx.lineTo(al / 2 - aw, -aw * 0.8); ctx.lineTo(al / 2 - aw, -aw * 0.3); ctx.lineTo(-al / 2, -aw * 0.3);
      ctx.lineTo(-al / 2, aw * 0.3); ctx.lineTo(al / 2 - aw, aw * 0.3); ctx.lineTo(al / 2 - aw, aw * 0.8); ctx.closePath(); ctx.fill(); ctx.restore();
      if (!onRamp && !footOpen) line([[u0 + dir * 0.05, inn[0][1], 0], [u0 + dir * 0.05, out[0][1], 0]], C.giveWay, Math.max(2, T * 0.04), [T * 0.06, T * 0.05]);
    };
    const main: Unit = {
      bottom: rowOf(cells) + 1,
      draw: (pass) => {
        if (pass === 'shadow') {
          ctx.save(); ctx.translate(L * 0.6, 0); ctx.fillStyle = C.shadow;
          ctx.fill(path([...out.slice(0, kf + 1).map(([u, v]) => [u, v, 0] as Pt), ...inn.slice(0, kf + 1).map(([u, v]) => [u, v, 0] as Pt).reverse()])); ctx.restore();
          return;
        }
        if (pass === 'pier') {
          if (outerSeen) for (let k = 14; k < kf; k += 14) {
            const [u, v, h] = out[k], [wx, wy] = tileAt(Math.floor(u), Math.floor(v));
            if (h > 0.3 && free(wx, wy)) { const [gx, gy] = pt([u, v, 0]); pier(ctx, gx, gy, T, h * L); }
          }
          return;
        }
        if (outerSeen) { ctx.fillStyle = C.face; ctx.fill(path([...outK.slice(0, kf + 1), ...outK.slice(0, kf + 1).map(([u, v]) => [u, v, 0] as Pt).reverse()])); }
        band(0, kf);
        line(outK.slice(0, kf + 1), C.barrier, kw); line(innK.slice(0, Math.min(kf, km) + 1), C.barrier, kw);
        marks();
        if (footOpen) closedFoot([u0 + dir * 0.05, inn[0][1], 0.01], [u0 + dir * 0.05, out[0][1], 0.01]);
      },
    };
    // After the deck: the stretch at deck height, its merge across into the outer lane, the nose and the merge line.
    const path1 = along(cen);
    const merge: Unit = {
      bottom: rowOf(cells) + 3,
      cars: () => { if (carries) laneCars(path1.at, path1.len, 0, onRamp ? 1 : -1, keyBase + fc * 4 + rw, busy); },
      draw: (pass) => {
        if (pass !== 'deck') return;
        band(kf, N);
        if (km < N) line(cen.slice(km).map(([u, , h]) => [u, vBar, h] as Pt), top, BAR * T * 1.3);
        line(outK.slice(kf), C.barrier, kw);
        if (kf < km) line(innK.slice(kf, km + 1), C.barrier, kw);
        if (km < N) {
          if (joined && T >= 10) {
            const lv = cen.slice(km).map(([u, , h]) => [u, edge + into * EDGE_OUT, h] as Pt);
            line(lv, C.asphalt, Math.max(2, T * 0.05)); line(lv, C.lane, Math.max(1, T * 0.03), [T * 0.12, T * 0.12]);
          }
          const [x, y] = pt([inn[km][0], vBar, 1]); ctx.fillStyle = C.barrier; ctx.beginPath(); ctx.arc(x, y, kw * 0.8, 0, Math.PI * 2); ctx.fill();
        }
        if (!joined) unfinished(cen[N][0] - dir * 0.05, edge - into * 0.6, edge);
      },
    };
    return [main, merge];
  };
  /** Which side of a ramp's strip (local v +1 or −1) the freeway is on: where links found it, else where a pair stands. */
  const rampSide = (): 1 | -1 => {
    for (const s of [1, -1] as const) { const [wx, wy] = tileAt(3, s); if (world.grid.inBounds(wx, wy) && hasFreeway(world, wy * width + wx)) return s; }
    return 1;
  };

  if (kind === BUILDING_FREEWAY_RAMP) return slip(0, 0, 1, rampSide());

  let maxDy = 0; for (const [, dy] of buildingShape(kind, rot)) maxDy = Math.max(maxDy, dy);
  const cells = buildingShape(kind, 0) as [number, number][];
  /**
   * The END: the run's two carriageways come in at the block's east side (u 2, deck height) and ramp straight down to
   * the ground at its west side (u 0), where each meets the road beyond it at a junction (the road code draws it).
   */
  const drawEnd = (): void => {
    for (const [v, dv] of [[0, -1], [2, 1]] as const) if (facesViewer(0, dv)) { ctx.fillStyle = C.face; ctx.fill(path([[0, v, 0], [2, v, 0], [2, v, 1]])); }
    ctx.fillStyle = top; ctx.fill(path([[0, 0, 0], [2, 0, 1], [2, 2, 1], [0, 2, 0]]));
    if (joined && T >= 10) {
      const lw = Math.max(1, T * 0.03), dash = [T * 0.22, T * 0.28];
      for (const k of [EDGE_OUT, EDGE_IN, 2 - EDGE_OUT, 2 - EDGE_IN]) seg([0, k, 0], [2, k, 1], C.edgeLine, lw);
      for (const k of DASH) { seg([0, k, 0], [2, k, 1], C.lane, lw, dash); seg([0, 2 - k, 0], [2, 2 - k, 1], C.lane, lw, dash); }
      // A give-way line across the carriageway coming down (traffic keeps right: the one on v 0–1).
      if (!footOpen) seg([0.06, 0.1, 0.03], [0.06, 0.94, 0.03], C.giveWay, Math.max(2, T * 0.05), [T * 0.06, T * 0.05]);
    }
    seg([0, 1, 0], [2, 1, 1], C.barrier, BAR * 1.2 * T);
    for (const k of [BAR / 2, 2 - BAR / 2]) seg([0, k, 0], [2, k, 1], C.barrier, BAR * T);
    if (!joined) unfinished(1.95, 0.05, 1.95);   // across the high end, where the run should come in
    if (footOpen) closedFoot([0.05, 0.05, 0.025], [0.05, 1.95, 0.025]);   // across the foot, where the road should meet it
  };
  /** A raised road along `cen` (local u, v, h), `w` tiles wide: its face, top, barriers and lane marks. */
  const road = (cen: Pt[], w: number, freeway: boolean, pass: 'shadow' | 'pier' | 'deck'): void => {
    const n = cen.length - 1;
    const at = (o: number): Pt[] => cen.map(([u, v, h], k) => {
      const [u1, v1] = cen[Math.min(n, k + 1)], [ua, va] = cen[Math.max(0, k - 1)];
      const du = u1 - ua, dv = v1 - va, l = Math.hypot(du, dv) || 1;
      return [u - (dv / l) * (o - w / 2), v + (du / l) * (o - w / 2), h];
    });
    const left = at(0), right = at(w), poly = [...left, ...right.slice().reverse()];
    if (pass === 'shadow') { ctx.save(); ctx.translate(L * 0.6, 0); ctx.fillStyle = C.shadow; ctx.fill(path(poly.map(([u, v]) => [u, v, 0] as Pt))); ctx.restore(); return; }
    if (pass === 'pier') {
      const step = Math.max(1, Math.round(n / Math.max(1, Math.hypot(cen[n][0] - cen[0][0], cen[n][1] - cen[0][1]) / 1.2)));
      for (let k = Math.round(step / 2); k < n; k += step) { const [u, v, h] = cen[k]; if (h > 0.3) { const [gx, gy] = pt([u, v, 0]); pier(ctx, gx, gy, T, h * L); } }
      return;
    }
    const top2 = path(poly);
    ctx.save(); ctx.translate(0, FACE_H * T); ctx.fillStyle = C.face; ctx.fill(top2); ctx.restore();
    ctx.fillStyle = top; ctx.fill(top2);
    if (T < 8) return;
    const ln = (pts: Pt[], colour: string, wpx: number, dash: number[] = []): void => line(pts, colour, wpx, dash);
    if (freeway && joined && T >= 10) {
      const lw = Math.max(1, T * 0.03), dash = [T * 0.22, T * 0.28];
      for (const o of [EDGE_OUT, EDGE_IN, w - EDGE_OUT, w - EDGE_IN]) ln(at(o), C.edgeLine, lw);
      for (const k of DASH) { ln(at(k), C.lane, lw, dash); ln(at(w - k), C.lane, lw, dash); }
    } else if (!freeway && joined && T >= 10 && w > 0.7) ln(at(w / 2), C.lane, Math.max(1, T * 0.03), [T * 0.18, T * 0.2]);
    ln(at(BAR / 2), C.barrier, BAR * T); ln(at(w - BAR / 2), C.barrier, BAR * T);
    if (freeway) ln(at(w / 2), C.barrier, BAR * 1.2 * T);
  };
  const sample = (f: (t: number) => Pt, n = 40): Pt[] => Array.from({ length: n + 1 }, (_, k) => f(k / n));
  const easeT = (x: number): number => { const t = Math.min(1, Math.max(0, x)); return t * t * (3 - 2 * t); };
  /** The north–south arm humps over the east–west one, up to 13 m, only where it crosses it, so the loops join both at deck height. */
  const humpH = (v: number): number => 1 + (13 / DECK_M - 1) * easeT((v - 2) / 0.9) * easeT((4 - v) / 0.9);
  // Snug loops (owner, 2026-12-05: the first draft's shape, not a longer taper): short straight legs along each
  // arm's edge, tucked against it, and a 270° loop between them.
  // The legs lie right against the decks (their outer kerbs on the decks' barriers), and the whole loop is at deck
  // height, so its two legs meet level and its eye has one clean outline.
  const LW = 0.42, loopR = 0.72, e = 2 - LW / 2, c0 = e - loopR;
  const n1 = 12, n2 = 72, n3 = 12;
  const nw: Pt[] = [
    ...sample((t) => [2.0 - (2.0 - c0) * t, e, 1], n1),
    ...sample((t) => { const th = Math.PI / 2 + t * 1.5 * Math.PI; return [c0 + loopR * Math.cos(th), c0 + loopR * Math.sin(th), 1]; }, n2).slice(1),
    ...sample((t) => [e, c0 + (2.0 - c0) * t, 1], n3).slice(1),
  ];
  const N = nw.length - 1;
  const loops = ([[false, false], [true, false], [false, true], [true, true]] as const).map(([fu, fv]) => nw.map(([u, v, h]) => [fu ? 6 - u : u, fv ? 6 - v : v, h] as Pt));
  /**
   * The cloverleaf (owner's pick, 2026-12-05: the classic): the east–west arm straight through at deck height, the
   * north–south arm humping over it, and a snug loop in each quarter for the left turns (in the north-west quarter:
   * off the east–west arm going west, three quarters round, onto the north–south arm going south), at deck height,
   * its legs right against the decks. Their sides show only over open ground; piers stand under them on open ground.
   */
  /** Which of the cloverleaf's arms meet a freeway or a highway beyond its side: east, west, south, north. */
  const armJoined = (kind === BUILDING_FREEWAY_CLOVERLEAF ? [[6, 2], [-1, 2], [2, 6], [2, -1]] : []).map(([cu, cv]) => {
    const near = [[cu, cv], cu === 2 ? [3, cv] : [cu, 3]].map(([a, b]) => (world.grid.inBounds(tx + a, ty + b) ? (ty + b) * width + tx + a : -1));
    // A freeway end squarely against the side counts too (its own foot shows whether it has a road).
    return near.some((i) => i >= 0 && (links.leads.includes(i) || links.roads.includes(i) || (isFreewayPiece(world.layers.building[i]) && links.pieces.includes(world.buildingAnchorAt(i)))));
  });
  const cloverleaf = (pass: 'shadow' | 'pier' | 'deck'): void => {
    const ew = sample((t) => [6 * t, 3, 1], 12);
    const ns = sample((t) => [3, 6 * t, humpH(6 * t)], 48);
    /** Whether a point lies on the deck a loop end merges into: the east–west deck at its start, the north–south at its end. */
    const onDeck = (k: number, [u, v]: Pt): boolean => (k <= n1 ? v > 2.1 && v < 3.9 : k >= N - n3 ? u > 2.1 && u < 3.9 : false);
    /** Whether a kerb point lies inside the loop's other leg: the legs overlap in the loop's inner corner. */
    const inLeg = ([u, v]: Pt): boolean => {
      const a = u > 3 ? 6 - u : u, b = v > 3 ? 6 - v : v, lo = e - LW / 2 + 0.01, hi = e + LW / 2 + 0.01;
      return (a > lo && a < hi && b >= c0 + 0.02 && b <= 2.02) || (b > lo && b < hi && a >= c0 + 0.02 && a <= 2.02)
        || (b > 1.97 && a >= c0 - 0.01 && a <= 2.02) || (a > 1.97 && b >= c0 - 0.01 && b <= 2.02);   // the deck side: it merges there
    };
    const edges = (cen: Pt[]): [Pt[], Pt[]] => {
      const at = (o: number): Pt[] => cen.map(([u, v, h], k) => {
        const [u1, v1] = cen[Math.min(N, k + 1)], [ua, va] = cen[Math.max(0, k - 1)];
        const du = u1 - ua, dv = v1 - va, l = Math.hypot(du, dv) || 1;
        return [u - (dv / l) * o, v + (du / l) * o, h];
      });
      return [at(-LW / 2), at(LW / 2)];
    };
    const kw = 0.07 * T;
    const loop = (cen: Pt[], from: number, to = N): void => {
      const [a, b] = edges(cen);
      const poly = [...a.slice(from, to + 1), ...b.slice(from, to + 1).reverse()];
      if (pass === 'shadow') { ctx.save(); ctx.translate(L * 0.6, 0); ctx.fillStyle = C.shadow; ctx.fill(path(poly.map(([u, v]) => [u, v, 0] as Pt))); ctx.restore(); return; }
      if (pass === 'pier') {
        for (let k = n1 + 6; k < N - n3; k += 15) {
          const [u, v, h] = cen[k], [wx, wy] = tileAt(Math.floor(u), Math.floor(v));
          if (!(u > 1.9 && u < 4.1) && !(v > 1.9 && v < 4.1) && free(wx, wy)) { const [gx, gy] = pt([u, v, 0]); pier(ctx, gx, gy, T, h * L); }
        }
        return;
      }
      if (from === 0 && to === N) {
        // The face only where the loop stands over open ground, not where it lies on a deck.
        const off: number[] = []; for (let k = 0; k <= N; k++) if (!onDeck(k, cen[k])) off.push(k);
        const k0 = off[0], k1 = off[off.length - 1];
        ctx.save(); ctx.translate(0, FACE_H * T); ctx.fillStyle = C.face; ctx.fill(path([...a.slice(k0, k1 + 1), ...b.slice(k0, k1 + 1).reverse()])); ctx.restore();
      }
      ctx.fillStyle = top; ctx.fill(path(poly));
      if (T < 8) return;
      // Barriers in runs, stopping where they reach the deck they merge into; a rounded nose where each run ends on it.
      for (const side of [a, b]) {
        let run: Pt[] = [];
        const flush = (): void => { if (run.length > 1) line(run, C.barrier, kw); run = []; };
        for (let k = from; k <= to; k++) {
          if (onDeck(k, side[k])) {
            if (run.length > 1) { const [x, y] = pt(run[run.length - 1]); ctx.fillStyle = C.barrier; ctx.beginPath(); ctx.arc(x, y, kw * 0.8, 0, Math.PI * 2); ctx.fill(); }
            flush();
          } else if (inLeg(side[k])) flush();
          else run.push(side[k]);
        }
        flush();
      }
      if (joined && T >= 10 && from === 0 && to === N) line(cen.slice(n1, N - n3 + 1), C.lane, Math.max(1, T * 0.03), [T * 0.16, T * 0.18]);
    };
    // Back to front: the north loops (the east–west deck hides their sides), the deck, the south loops, then the
    // north–south arm over everything.
    const [north, south] = [loops.filter((c) => c[N >> 1][1] < 3), loops.filter((c) => c[N >> 1][1] > 3)];
    for (const c of north) loop(c, 0);
    road(ew, 2, true, pass);
    for (const c of south) loop(c, 0);
    if (pass === 'deck') {
      // The north–south arm is a bridge over the east–west one: its shadow falls across the lower deck (to the right,
      // like every shadow in the game), clipped to that deck.
      ctx.save();
      ctx.clip(path([[0, 2, 1], [6, 2, 1], [6, 4, 1], [0, 4, 1]]));
      ctx.fillStyle = 'rgba(15,20,25,0.32)';
      const sh = 0.32, sv = 0.06;
      ctx.fill(path([[2 + sh, 2 + sv, 1], [4 + sh, 2 + sv, 1], [4 + sh, 4 + sv, 1], [2 + sh, 4 + sv, 1]]));
      ctx.restore();
    }
    road(ns, 2, true, pass);
    if (pass === 'deck' && T >= 8) {
      // Heavier parapets on the bridge span, where it crosses the lower deck.
      const span = (o: number): Pt[] => sample((t) => { const v = 2.04 + 1.92 * t; return [o, v, humpH(v)]; }, 16);
      for (const o of [2 + BAR / 2, 4 - BAR / 2]) { line(span(o), C.barrierDark, BAR * T * 1.9); line(span(o), C.barrier, BAR * T * 1.3); }
    }
    if (pass === 'deck' && joined) {
      // An arm that meets nothing yet is closed with red-and-white barriers across its end, as a freeway point's open
      // mouth is (drawFreewayStub): finished road, waiting for a run.
      const t = Math.max(2, T * 0.09);
      armJoined.forEach((ok, s) => {
        if (ok) return;
        const [ax, ay] = pt(s < 2 ? [s === 0 ? 6 : 0, 2, 1] : [2, s === 2 ? 6 : 0, 1]), [bx, by] = pt(s < 2 ? [s === 0 ? 6 : 0, 4, 1] : [4, s === 2 ? 6 : 0, 1]);
        if (s < 2) hazard(ctx, s === 0 ? ax - t : ax, Math.min(ay, by), t, Math.abs(by - ay), true);
        else hazard(ctx, Math.min(ax, bx), s === 2 ? ay - t : ay, Math.abs(bx - ax), t, false);
      });
    }
    if (pass !== 'deck' || T < 8) return;
    // The merges, as on the ramps: beside each leg the deck's barrier opens, a dashed merge line takes the place of
    // its edge line, and a rounded nose ends the barrier where the loop leaves it (worked out in the north-west
    // quarter, mirrored into the others).
    const kw2 = 0.07 * T;
    for (const [fu, fv] of [[false, false], [true, false], [false, true], [true, true]] as const) {
      const m = ([u, v, h]: Pt): Pt => [fu ? 6 - u : u, fv ? 6 - v : v, h];
      // Leg A along the east–west deck's edge (v 2), leg B along the north–south deck's (u 2), from the loop to the crossing.
      for (const along of [(o: number, x: number): Pt => [x, 2 + o, 1], (o: number, x: number): Pt => [2 + o, x, 1]]) {
        const span = (o: number): Pt[] => [m(along(o, c0)), m(along(o, 2.0))];
        line(span(BAR / 2), top, BAR * T * 1.4);
        if (joined && T >= 10) {
          line(span(EDGE_OUT), top, Math.max(2, T * 0.05));
          line(span(EDGE_OUT), C.lane, Math.max(1, T * 0.03), [T * 0.12, T * 0.12]);
        }
        const [x, y] = pt(m(along(BAR / 2, c0))); ctx.fillStyle = C.barrier; ctx.beginPath(); ctx.arc(x, y, kw2 * 0.85, 0, Math.PI * 2); ctx.fill();
      }
    }
  };
  const end: Unit = {
    bottom: ty + maxDy + 1,
    cars: () => {
      if (!joined) return;
      if (kind === BUILDING_FREEWAY_END) {
        if (!carries) return;
        // The carriageway on v 0–1 comes down to the road (west at rotation 0), the other climbs from it.
        for (let lane = 0; lane < 3; lane++) {
          const c = LANE_AT[lane];
          laneCars((sv) => pt([2 - sv, c, (2 - sv) / 2]), 2, 0, 1, keyBase + lane, busy);
          laneCars((sv) => pt([sv, 2 - c, sv / 2]), 2, 0, 1, keyBase + 8 + lane, busy);
        }
      } else if (kind === BUILDING_FREEWAY_CLOVERLEAF) {
        // The arms carry on the runs' lanes (sharing their coordinate, so cars flow through); the east–west arm's cars
        // hide under the bridge. Each loop runs off the east–west arm and onto the north–south one (mirrored loops
        // run the other way round, as traffic keeps right).
        // Only on an arm that meets something at one end at least.
        const ewOn = armJoined[0] || armJoined[1], nsOn = armJoined[2] || armJoined[3];
        for (let lane = 0; lane < 3; lane++) for (const cw of [0, 1]) {
          const c = LANE_AT[lane];
          const v = cw === 0 ? 2 + c : 4 - c, u = cw === 0 ? 2 + c : 4 - c;
          if (ewOn) laneCars((sv) => pt([sv, v, 1]), 6, tx, cw === 0 ? -1 : 1, keyBase + 16 + lane * 2 + cw, busy, (sv) => sv > 2 && sv < 4);
          if (nsOn) laneCars((sv) => pt([u, sv, humpH(sv)]), 6, ty, cw === 0 ? 1 : -1, keyBase + 24 + lane * 2 + cw, busy);
        }
        if (ewOn && nsOn) loops.forEach((c, n) => { const p2 = along(c); laneCars(p2.at, p2.len, 0, n === 1 || n === 2 ? -1 : 1, keyBase + 40 + n, busy); });
      }
    },
    draw: (pass) => {
      if (kind === BUILDING_FREEWAY_CLOVERLEAF) {
        // No mown verge: the map's own ground (chunkPainter.ts gives a freeway piece's tiles no slab) shows round the
        // loops, so the cloverleaf sits in the land around it rather than on a pasted-on square (owner, TODO ii).
        cloverleaf(pass);
        return;
      }
      if (pass !== 'deck') return;
      verge(cells);
      if (kind === BUILDING_FREEWAY_END) drawEnd();
    },
  };
  return [end];
}
