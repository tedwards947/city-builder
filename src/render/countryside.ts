// The countryside on land the city does not own (sim/countryside.ts; owner's picks 2026-12-13, review/countryside):
//
//   Desert     A · dry scrub: flat sand tile by tile, a shade off from tile to tile, scrub clumps and dry tufts.
//   Roads      Country roads on land not owned (annex.roads: scenery until the plot is bought): packed gravel.
//   Farmland   C · farmsteads: fields on one map-wide grid of 16 × 16-tile cells. A farmstead (barn, silo, house on a
//              2 × 2 yard) sits at a grid corner and works the four cells round it; each cell's field is one crop in
//              rows, and a dirt track runs down the one-tile lane on each worked cell's west and north edge (the
//              lanes: x % 16 = 0 or y % 16 = 0). Farmland no farmstead works stays grass.
//   Forest     A · as it is: the map's own trees.
//
// The ground is baked into the map's chunks (chunkPainter.ts paintChunk), so it costs nothing a frame; the
// farmsteads stand up out of the ground and are drawn each frame (render/landOverlay.ts), few at a time.
// Small things (bushes) are drawn about three times life size, as the wild trees are; fields, tracks and buildings
// are true size (17 m a tile, 0.04 tile of height a metre: docs/SCALE.md).
//
// The fields come from the engine (sim/farmland.ts farmStatus): the city's own (`state`: 1 cut off from the roads, drawn
// faded; 2 alive), worked by its farmstead buildings (BUILDING_FARMSTEAD), and the countryside's would-be fields
// (`country`) round annex.farmsteads. Until the engine places those countryside farmsteads they are worked out here:
// corners where at least two of the four cells round are mostly open farmland.

import type { World } from '../sim/World';
import type { AnnexState } from '../sim/annex';
import { GROUND_FARMLAND, GROUND_DESERT } from '../sim/countryside';
import { patchLoops, smoothLoop } from './landOverlay';
import { TERRAIN_GRASS, BUILDING_FARMSTEAD } from '../sim/constants';
import { farmStatus, isFarmTrack } from '../sim/farmland';
import { BALANCE } from '../data/balance';

export const FIELD = 16;

// ── Small helpers ────────────────────────────────────────────────────────────────────────────────────────────────

/** A fixed draw in [0, 1) for (x, y, k): the same everywhere, so chunks meet without seams. */
export function hash(x: number, y: number, k = 0): number {
  let h = (x * 374761393 + y * 668265263 + k * 2147483647) | 0;
  h = Math.imul(h ^ (h >>> 13), 1274126177);
  return ((h ^ (h >>> 16)) >>> 0) / 4294967296;
}
type RGB = readonly [number, number, number];
const rgb = (c: RGB, f = 1): string => `rgb(${Math.min(255, Math.round(c[0] * f))},${Math.min(255, Math.round(c[1] * f))},${Math.min(255, Math.round(c[2] * f))})`;

/** A soft clay ball: lit top-left, a dark rim, a shadow down-right on the ground. */
function ball(ctx: CanvasRenderingContext2D, x: number, y: number, r: number, c: RGB, shadow = 0.25): void {
  ctx.fillStyle = `rgba(30,40,20,${shadow})`;
  ctx.beginPath(); ctx.ellipse(x + r * 0.45, y + r * 0.55, r * 1.05, r * 0.7, 0, 0, Math.PI * 2); ctx.fill();
  const g = ctx.createRadialGradient(x - r * 0.35, y - r * 0.4, r * 0.1, x, y, r);
  g.addColorStop(0, rgb(c, 1.22)); g.addColorStop(0.65, rgb(c)); g.addColorStop(1, rgb(c, 0.78));
  ctx.fillStyle = g; ctx.beginPath(); ctx.arc(x, y, r, 0, Math.PI * 2); ctx.fill();
}

// ── What the countryside holds ───────────────────────────────────────────────────────────────────────────────────

/**
 * Per tile: 0 nothing, 1 a field, 2 a farm lane (track), 3 a farmstead's yard, 4 a field cut off from the roads,
 * 5 desert sand, 6 a country road (scenery on land not owned: annex.roads).
 */
export const C_NONE = 0, C_FIELD = 1, C_LANE = 2, C_YARD = 3, C_DULL = 4, C_SAND = 5, C_ROAD = 6;

export interface Countryside {
  state: AnnexState; version: number; farms: number; layout: number; fields: number;
  /** The farming season it was drawn for (SEASONS index); fields are redrawn when it turns. */
  season: number;
  /** Per tile, what the countryside makes of it (C_…). */
  tiles: Uint8Array;
  /** Per 16-tile cell: how its farm uses it (ROLE_…). */
  roles: Uint8Array;
  /** Per cell: its farm's type (FARM_KINDS index), or 255 for none. */
  kinds: Uint8Array;
  /** The countryside's farmsteads (land not owned), by their yard's north-west tile. */
  steads: { x: number; y: number }[];
}

const memo = new WeakMap<World, Countryside>();

// ── Farm types and seasons (owner's picks, 2026-12-14: review/farms) ─────────────────────────────────────────────
/** What a farm keeps. Picked from its farmstead's tile, so it never changes (and a countryside farm keeps its type when bought). */
export const FARM_KINDS = ['crops', 'dairy', 'beef', 'pigs', 'sheep'] as const;
export type FarmKind = typeof FARM_KINDS[number];
/** Half the farms grow crops; the rest keep one kind of livestock. */
export function farmKindAt(tx: number, ty: number): FarmKind {
  const r = hash(tx, ty, 77);
  return r < 0.5 ? 'crops' : FARM_KINDS[1 + Math.floor((r - 0.5) * 8)];
}
/** How a farm uses a cell: crops, pasture, a beef feedlot, pig pens. */
export const ROLE_NONE = 0, ROLE_CROP = 1, ROLE_PASTURE = 2, ROLE_FEEDLOT = 3, ROLE_PENS = 4;
/** The farming seasons (no snow: owner, 2026-12-14). A 360-day year of 30-day months: Dec–Feb winter, Mar–Apr spring, May–Jul summer, Aug–Sep harvest, Oct–Nov autumn. */
export const SEASONS = ['winter', 'spring', 'summer', 'harvest', 'autumn'] as const;
const SEASON_OF_MONTH = [0, 0, 1, 1, 2, 2, 2, 3, 3, 4, 4, 0];
export function farmSeason(world: World): number {
  const day = Math.floor(world.tick / BALANCE.ticksPerDay) % 360;
  return SEASON_OF_MONTH[Math.floor(day / 30)];
}
const sameArray = (p: Uint8Array, q: Uint8Array) => p.length === q.length && p.every((v, k) => v === q[k]);

/**
 * What the countryside makes of each tile, worked out again only when ownership, the farms (farmStatus version), the
 * layout or the fields' ground change. Null with no annexing.
 */
export function countryside(world: World): Countryside | null {
  const a = world.annex;
  if (!a) return null;
  const fs = farmStatus(world), hit = memo.get(world), season = farmSeason(world);
  if (hit && hit.state === a && hit.version === a.version && hit.farms === fs.version && hit.layout === world.layoutVersion && hit.fields === world.fieldVersion) {
    // A season's turn: the fields look different, so the chunks look again (once).
    if (hit.season !== season) { hit.season = season; world.grid.markAllDirty(); }
    return hit;
  }
  const { width: W, height: H } = world.grid, L = world.layers, S = a.size;
  const owned = (tx: number, ty: number) => a.owned[a.plotOf[Math.floor(ty / S) * a.cols + Math.floor(tx / S)]] === 1;
  const ground = (tx: number, ty: number) => a.ground[Math.floor(ty / S) * a.cols + Math.floor(tx / S)];
  const roads = a.roads;
  const open = (tx: number, ty: number) => {
    const i = ty * W + tx;
    return L.terrain[i] === TERRAIN_GRASS && L.roadClass[i] === 0 && L.building[i] === 0 && L.rail[i] === 0 && !(roads && roads[i]);
  };
  const lane = (tx: number, ty: number) => tx % FIELD === 0 || ty % FIELD === 0;
  const farmable = (tx: number, ty: number) => tx >= 0 && ty >= 0 && tx < W && ty < H && !owned(tx, ty) && ground(tx, ty) === GROUND_FARMLAND && open(tx, ty);
  const cols = Math.ceil(W / FIELD), rows = Math.ceil(H / FIELD);
  const tiles = new Uint8Array(W * H), steads: Countryside['steads'] = [];
  // The city's own fields, and the yards of its farmsteads (the building is drawn over its yard).
  if (fs.any) for (let i = 0; i < W * H; i++) if (fs.state[i]) tiles[i] = fs.state[i] === 2 ? C_FIELD : C_DULL;
  // A farmstead's driveway (FarmStatus.drive): a dirt track, the engine's placeholder until graphics paints its own.
  if (fs.any) for (let i = 0; i < W * H; i++) if (fs.drive[i]) tiles[i] = C_LANE;
  for (const b of world.buildings) if (b.kind === BUILDING_FARMSTEAD) for (let dy = 0; dy < 2; dy++) for (let dx = 0; dx < 2; dx++) if (b.tx + dx < W && b.ty + dy < H) tiles[(b.ty + dy) * W + b.tx + dx] = C_YARD;
  if (a.farmsteads && a.farmsteads.length) {
    // The engine's countryside farmsteads and their would-be fields.
    if (fs.any) for (let i = 0; i < W * H; i++) if (fs.country[i] && !tiles[i]) tiles[i] = C_FIELD;
    for (const s of a.farmsteads) {
      steads.push({ x: s.x, y: s.y });
      for (let dy = 0; dy < 2; dy++) for (let dx = 0; dx < 2; dx++) if (s.x + dx < W && s.y + dy < H) tiles[(s.y + dy) * W + s.x + dx] = C_YARD;
    }
  } else {
    // An older map with no countryside farmsteads: worked out here, at corners where two or more of the four cells
    // are mostly farmland, no cell worked twice.
    const share = new Float32Array(cols * rows);
    for (let cy = 0; cy < rows; cy++) for (let cx = 0; cx < cols; cx++) {
      let n = 0;
      for (let ty = cy * FIELD + 1; ty < Math.min(H, (cy + 1) * FIELD); ty++) for (let tx = cx * FIELD + 1; tx < Math.min(W, (cx + 1) * FIELD); tx++) if (farmable(tx, ty)) n++;
      share[cy * cols + cx] = n / ((FIELD - 1) * (FIELD - 1));
    }
    const worked = new Uint8Array(cols * rows);
    for (let gy = 1; gy < rows; gy++) for (let gx = 1; gx < cols; gx++) {
      const round = [[gx - 1, gy - 1], [gx, gy - 1], [gx - 1, gy], [gx, gy]];
      if (round.some(([x, y]) => worked[y * cols + x])) continue;
      const yard = [[gx * FIELD + 1, gy * FIELD + 1], [gx * FIELD + 2, gy * FIELD + 1], [gx * FIELD + 1, gy * FIELD + 2], [gx * FIELD + 2, gy * FIELD + 2]];
      if (!yard.every(([x, y]) => farmable(x, y))) continue;
      if (round.filter(([x, y]) => share[y * cols + x] > 0.5).length < 2) continue;
      steads.push({ x: gx * FIELD + 1, y: gy * FIELD + 1 });
      for (const [cx, cy] of round) {
        if (share[cy * cols + cx] <= 0.5) continue;
        worked[cy * cols + cx] = 1;
        for (let ty = cy * FIELD; ty < Math.min(H, (cy + 1) * FIELD); ty++) for (let tx = cx * FIELD; tx < Math.min(W, (cx + 1) * FIELD); tx++) {
          if (tiles[ty * W + tx] || !farmable(tx, ty) || lane(tx, ty)) continue;
          tiles[ty * W + tx] = C_FIELD;
        }
      }
      for (const [x, y] of yard) tiles[y * W + x] = C_YARD;
    }
  }
  // No confetti (owner, 2026-12-14: a farm in woodland was "way too gorey"): a field tile with fewer than two field
  // tiles beside it is left as plain ground. The simulation now drops such crumbs itself and keeps fields to whole
  // cells, never split by a plot border (sim/farmland.ts, #891), so this is a guard that finds little to do.
  for (let pass = 0; pass < 3; pass++) {
    const drop: number[] = [];
    for (let ty = 0; ty < H; ty++) for (let tx = 0; tx < W; tx++) {
      const i = ty * W + tx, v = tiles[i];
      if (v !== C_FIELD && v !== C_DULL) continue;
      let k = 0;
      if (tx > 0 && tiles[i - 1] === v) k++;
      if (tx < W - 1 && tiles[i + 1] === v) k++;
      if (ty > 0 && tiles[i - W] === v) k++;
      if (ty < H - 1 && tiles[i + W] === v) k++;
      if (k < 2) drop.push(i);
    }
    if (!drop.length) break;
    for (const i of drop) tiles[i] = C_NONE;
  }
  // Tracks: the lanes (sim/farmland.ts isFarmTrack) that are open ground beside a field or a yard.
  for (let ty = 0; ty < H; ty++) for (let tx = 0; tx < W; tx++) {
    if (tiles[ty * W + tx] || !isFarmTrack(tx, ty) || !open(tx, ty)) continue;
    const by = (x: number, y: number) => { if (x < 0 || y < 0 || x >= W || y >= H) return false; const v = tiles[y * W + x]; return v === C_FIELD || v === C_DULL || v === C_YARD; };
    if (by(tx - 1, ty) || by(tx + 1, ty) || by(tx, ty - 1) || by(tx, ty + 1)) tiles[ty * W + tx] = C_LANE;
  }
  // Country roads, and the desert: open ground in desert patches on land not owned, tile by tile.
  for (let ty = 0; ty < H; ty++) for (let tx = 0; tx < W; tx++) {
    const i = ty * W + tx;
    if (roads && roads[i] && !owned(tx, ty)) tiles[i] = C_ROAD;
    else if (!tiles[i] && !owned(tx, ty) && ground(tx, ty) === GROUND_DESERT && open(tx, ty)) tiles[i] = C_SAND;
  }
  // Each worked cell's farm (the farmstead working it), that farm's type, and how it uses the cell: dairy and sheep
  // graze all their cells; beef keeps a feedlot in its first cell (north-west first), pigs their pens; the rest crops.
  const kinds = new Uint8Array(cols * rows).fill(255), roles = new Uint8Array(cols * rows), byFarm = new Map<number, number[]>();
  for (let cy = 0; cy < rows; cy++) for (let cx = 0; cx < cols; cx++) {
    let first = -1;
    for (let ty = cy * FIELD; ty < Math.min(H, (cy + 1) * FIELD) && first < 0; ty++) for (let tx = cx * FIELD; tx < Math.min(W, (cx + 1) * FIELD); tx++) { const v = tiles[ty * W + tx]; if (v === C_FIELD || v === C_DULL) { first = ty * W + tx; break; } }
    if (first < 0) continue;
    let anchor = fs.any && fs.owner.length && fs.owner[first] > 0 ? fs.owner[first] - 1 : -1;
    if (anchor < 0) {   // a countryside cell: the nearest countryside farmstead
      let best = Infinity;
      for (const st of steads) { const d = Math.abs(st.x + 1 - (cx * FIELD + 8)) + Math.abs(st.y + 1 - (cy * FIELD + 8)); if (d < best) { best = d; anchor = st.y * W + st.x; } }
    }
    if (anchor < 0) continue;
    const k = cy * cols + cx;
    kinds[k] = FARM_KINDS.indexOf(farmKindAt(anchor % W, Math.floor(anchor / W)));
    (byFarm.get(anchor) ?? byFarm.set(anchor, []).get(anchor)!).push(k);
  }
  for (const cells of byFarm.values()) {
    cells.sort((p, q) => p - q);
    cells.forEach((k, n) => {
      const kind = FARM_KINDS[kinds[k]];
      roles[k] = kind === 'dairy' || kind === 'sheep' ? ROLE_PASTURE : kind === 'beef' ? (n === 0 ? ROLE_FEEDLOT : ROLE_PASTURE) : kind === 'pigs' && n === 0 ? ROLE_PENS : ROLE_CROP;
    });
  }
  const out: Countryside = { state: a, version: a.version, farms: fs.version, layout: world.layoutVersion, fields: world.fieldVersion, season, tiles, roles, kinds, steads };
  // It changed: have the chunks look again (a farm's change can reach 16 tiles from the edit that made it).
  if (hit && !sameArray(hit.tiles, tiles)) world.grid.markAllDirty();
  memo.set(world, out);
  return out;
}

// ── Painting the ground (into a chunk) ───────────────────────────────────────────────────────────────────────────

const CROPS: readonly { base: RGB; row: RGB }[] = [
  { base: [214, 186, 104], row: [192, 160, 80] },    // wheat
  { base: [146, 180, 100], row: [118, 152, 78] },    // greens
  { base: [160, 122, 84], row: [128, 94, 62] },      // tilled
  { base: [204, 200, 140], row: [182, 176, 116] },   // fallow
  { base: [218, 204, 96], row: [194, 180, 74] },     // rapeseed
];
const SAND: RGB = [218, 198, 150], SAGE: RGB = [132, 150, 96], SAGE_DARK: RGB = [112, 128, 80], DRY: RGB = [182, 162, 112];
const TRACK: RGB = [180, 154, 110], DIRT_ROAD: RGB = [166, 144, 106];

/**
 * Paints the countryside ground of the chunk whose north-west tile is (x0, y0), `n` × `m` tiles at `ts` px a tile,
 * into `ctx` (the chunk's own canvas, its origin at that tile). Everything is square to the tiles, like the rest of
 * the map (owner, 2026-12-14).
 */
export function paintCountryside(ctx: CanvasRenderingContext2D, world: World, x0: number, y0: number, n: number, m: number, ts: number): void {
  const c = countryside(world);
  if (!c) return;
  const { width: W, height: H } = world.grid, L = world.layers, t = c.tiles;
  // The chunk's far edge is the canvas's edge (it is a pixel or two wider than n × ts): stopping short leaves a seam.
  const X = (tx: number) => (tx >= x0 + n ? ctx.canvas.width : Math.floor((tx - x0) * ts)), Y = (ty: number) => (ty >= y0 + m ? ctx.canvas.height : Math.floor((ty - y0) * ts));
  const at = (tx: number, ty: number) => (tx >= 0 && ty >= 0 && tx < W && ty < H ? t[ty * W + tx] : C_NONE);
  const detail = ts >= 6;
  // Desert, tile by tile: flat sand, each tile a shade off its neighbours, a scrub clump or dry tufts on some.
  for (let ty = y0; ty < y0 + m; ty++) for (let tx = x0; tx < x0 + n; tx++) {
    if (at(tx, ty) !== C_SAND) continue;
    const x = X(tx), y = Y(ty), w = X(tx + 1) - x, h = Y(ty + 1) - y, f = 0.97 + 0.06 * hash(tx, ty, 1);
    ctx.fillStyle = rgb(SAND, f); ctx.fillRect(x, y, w, h);
    if (!detail) continue;
    const r = hash(tx, ty, 2);
    if (r < 0.3) {
      // A clump of sagebrush, kept inside its tile.
      const cx = x + w * (0.3 + 0.4 * hash(tx, ty, 3)), cy = y + h * (0.3 + 0.4 * hash(tx, ty, 4)), k = ts * 0.1;
      ball(ctx, cx - k, cy + k * 0.3, k, SAGE_DARK); ball(ctx, cx + k * 0.6, cy + k * 0.5, k * 0.85, SAGE); ball(ctx, cx, cy - k * 0.4, k * 1.1, SAGE);
    } else if (r < 0.55) {
      ctx.strokeStyle = rgb(DRY); ctx.lineWidth = Math.max(1, ts * 0.04); ctx.beginPath();
      for (let k = 0; k < 4; k++) { const gx = x + w * (0.2 + 0.6 * hash(tx, ty, 10 + k)), gy = y + h * (0.3 + 0.6 * hash(ty, tx, 20 + k)); ctx.moveTo(gx, gy); ctx.lineTo(gx + ts * 0.04, gy - ts * 0.12); }
      ctx.stroke();
    } else if (r > 0.96) ball(ctx, x + w * 0.5, y + h * 0.55, ts * 0.08, [186, 180, 168], 0.3);   // a rock
  }
  // Fields: each cell's field tiles as one square-cornered shape, one crop in rows.
  for (let cy = Math.floor(y0 / FIELD); cy * FIELD < y0 + m; cy++) for (let cx = Math.floor(x0 / FIELD); cx * FIELD < x0 + n; cx++) {
    // One farm works a cell, so its field is all alive or all cut off.
    let kind = C_NONE;
    for (let ty = cy * FIELD; ty < cy * FIELD + FIELD && !kind; ty++) for (let tx = cx * FIELD; tx < cx * FIELD + FIELD; tx++) { const v = at(tx, ty); if (v === C_FIELD || v === C_DULL) { kind = v; break; } }
    if (!kind) continue;
    const path = new Path2D();
    for (const loop of patchLoops(FIELD, FIELD, (x, y) => x >= 0 && y >= 0 && x < FIELD && y < FIELD && at(cx * FIELD + x, cy * FIELD + y) === kind)) {
      const pts = smoothLoop(loop, 0);
      path.moveTo(X(cx * FIELD + pts[0][0]), Y(cy * FIELD + pts[0][1]));
      for (let k = 1; k < pts.length; k++) path.lineTo(X(cx * FIELD + pts[k][0]), Y(cy * FIELD + pts[k][1]));
      path.closePath();
    }
    const dull = kind === C_DULL, crop0 = CROPS[Math.floor(hash(cx, cy, 3) * CROPS.length)], across = hash(cx, cy, 5) < 0.5;
    // Cut off from the roads: the same crop gone dull and weedy.
    const fade = (q: RGB): RGB => [q[0] * 0.45 + 82, q[1] * 0.45 + 74, q[2] * 0.45 + 58];
    const crop = dull ? { base: fade(crop0.base), row: fade(crop0.row) } : crop0;
    const fx = X(cx * FIELD), fy = Y(cy * FIELD), w = X((cx + 1) * FIELD) - fx;
    ctx.save(); ctx.clip(path);
    ctx.fillStyle = rgb(crop.base); ctx.fillRect(fx, fy, w, w);
    if (detail) {
      ctx.strokeStyle = rgb(crop.row); ctx.lineWidth = Math.max(1, ts * 0.1);
      const step = Math.max(2.5, ts * 0.32);
      ctx.beginPath();
      if (across) for (let x = fx + step / 2; x < fx + w; x += step) { ctx.moveTo(x, fy); ctx.lineTo(x, fy + w); }
      else for (let y = fy + step / 2; y < fy + w; y += step) { ctx.moveTo(fx, y); ctx.lineTo(fx + w, y); }
      ctx.stroke();
      if (dull) { ctx.fillStyle = 'rgba(110,120,70,0.55)'; for (let k = 0; k < 90; k++) ctx.fillRect(fx + hash(cx, cy, 200 + k) * w, fy + hash(cy, cx, 300 + k) * w, ts * 0.12, ts * 0.12); }
    }
    ctx.restore();
    ctx.strokeStyle = 'rgba(60,50,30,0.35)'; ctx.lineWidth = 1; ctx.stroke(path);
  }
  // Lanes, yards and country roads: square strips joined to their neighbours, like the game's own roads.
  for (let ty = y0; ty < y0 + m; ty++) for (let tx = x0; tx < x0 + n; tx++) {
    const v = at(tx, ty);
    const x = X(tx), y = Y(ty), w = X(tx + 1) - x, h = Y(ty + 1) - y;
    if (v === C_YARD) { ctx.fillStyle = rgb([196, 172, 128]); ctx.fillRect(x, y, w, h); continue; }
    if (v !== C_LANE && v !== C_ROAD) continue;
    // A farm track is 7.5 m of dirt down its lane; a country road 8.5 m of packed gravel (a street's width).
    const road = v === C_ROAD, sw = Math.round(ts * (road ? 0.5 : 0.42)), col = road ? DIRT_ROAD : TRACK;
    const joins = (dx: number, dy: number) => {
      const u = at(tx + dx, ty + dy);
      if (road) return u === C_ROAD || (tx + dx >= 0 && ty + dy >= 0 && tx + dx < W && ty + dy < H && L.roadClass[(ty + dy) * W + tx + dx] !== 0);
      return u === C_LANE || u === C_YARD || u === C_ROAD;
    };
    const ox = x + Math.round((w - sw) / 2), oy = y + Math.round((h - sw) / 2);
    ctx.fillStyle = rgb(col);
    ctx.fillRect(ox, oy, sw, sw);
    if (joins(0, -1)) ctx.fillRect(ox, y, sw, oy - y);
    if (joins(0, 1)) ctx.fillRect(ox, oy + sw, sw, y + h - oy - sw);
    if (joins(-1, 0)) ctx.fillRect(x, oy, ox - x, sw);
    if (joins(1, 0)) ctx.fillRect(ox + sw, oy, x + w - ox - sw, sw);
    if (road && detail) {
      // Darker edges, so it reads as a made road rather than a track.
      ctx.fillStyle = rgb(col, 0.82);
      const e = Math.max(1, Math.round(ts * 0.04)), ns = joins(0, -1) || joins(0, 1), ew = joins(-1, 0) || joins(1, 0);
      if (ns && !ew) { ctx.fillRect(ox, y, e, h); ctx.fillRect(ox + sw - e, y, e, h); }
      if (ew && !ns) { ctx.fillRect(x, oy, w, e); ctx.fillRect(x, oy + sw - e, w, e); }
    }
  }
}

/** Mixed into chunk (cx, cy)'s signature: ownership, and what the farms make of the chunk's tiles. */
export function countrysideSignature(world: World, cx: number, cy: number, size: number): number {
  const c = countryside(world);
  if (!c) return 0;
  const W = world.grid.width, H = world.grid.height;
  let h = (c.version * 2654435761 + 1) | 0, farm = false;
  for (let ty = cy * size; ty < Math.min(H, (cy + 1) * size); ty++) for (let tx = cx * size; tx < Math.min(W, (cx + 1) * size); tx++) { const v = c.tiles[ty * W + tx]; h = (Math.imul(h, 31) + v) | 0; if (v === C_FIELD || v === C_DULL) farm = true; }
  // A chunk with fields changes with the season; one without does not.
  return farm ? (Math.imul(h, 31) + c.season + 1) | 0 : h;
}

// ── Farmsteads (drawn each frame) ────────────────────────────────────────────────────────────────────────────────

/**
 * A farmstead on its 2 × 2 yard, north-west corner at tile (tx, ty), `T` px a tile, `X`/`Y` a tile's screen
 * corner: a red barn (20 × 12 m, 9 m high) with a grey gable roof, a silo (6 m across, 18 m), a white farmhouse
 * (10 × 8 m, two storeys) and a tractor. `dull`: its farm is cut off from the roads.
 */
export function drawFarmstead(ctx: CanvasRenderingContext2D, tx: number, ty: number, T: number, X: (tx: number) => number, Y: (ty: number) => number, dull = false): void {
  const tone = (c: RGB): RGB => (dull ? [c[0] * 0.55 + 70, c[1] * 0.55 + 62, c[2] * 0.55 + 50] : c);
  const x = X(tx), y = Y(ty), H = T * 0.04;
  // The barn along the yard's north side.
  const bx = x + T * 0.12, by = y + T * 0.2, bw = T * 1.2, bd = T * 0.7, bh = 9 * H;
  ctx.fillStyle = 'rgba(30,24,16,0.3)'; ctx.fillRect(bx + T * 0.12, by + bd - bh * 0.2, bw, bh * 0.5 + T * 0.08);
  ctx.fillStyle = rgb(tone([178, 74, 56])); ctx.fillRect(bx, by + bd - bh, bw, bh);
  ctx.fillStyle = rgb(tone([236, 228, 212])); ctx.fillRect(bx + bw * 0.38, by + bd - bh * 0.85, bw * 0.24, bh * 0.85);
  ctx.fillStyle = rgb(tone([118, 112, 106])); ctx.fillRect(bx, by - bh, bw, bd / 2);
  ctx.fillStyle = rgb(tone([146, 138, 130])); ctx.fillRect(bx, by - bh + bd / 2, bw, bd / 2);
  ctx.strokeStyle = 'rgba(40,30,20,0.35)'; ctx.lineWidth = 1; ctx.strokeRect(bx + 0.5, by - bh + 0.5, bw - 1, bd + bh - 1);
  // The silo, east of the barn.
  const sx = x + T * 1.62, sr = T * 0.18, sb = y + T * 0.95, sh = 18 * H;
  ctx.fillStyle = 'rgba(30,24,16,0.3)'; ctx.beginPath(); ctx.ellipse(sx + sr * 0.8, sb + sr * 0.3, sr * 1.6, sr * 0.6, 0, 0, Math.PI * 2); ctx.fill();
  const g = ctx.createLinearGradient(sx - sr, 0, sx + sr, 0); g.addColorStop(0, rgb(tone([226, 228, 230]))); g.addColorStop(1, rgb(tone([160, 164, 170])));
  ctx.fillStyle = g; ctx.fillRect(sx - sr, sb - sh, sr * 2, sh); ctx.beginPath(); ctx.ellipse(sx, sb, sr, sr * 0.45, 0, 0, Math.PI); ctx.fill();
  ctx.fillStyle = rgb(tone([200, 204, 210])); ctx.beginPath(); ctx.ellipse(sx, sb - sh, sr, sr * 0.6, 0, 0, Math.PI * 2); ctx.fill();
  // The farmhouse, south-west.
  const hx = x + T * 0.2, hy = y + T * 1.3, hw = T * 0.6, hd = T * 0.45, hh = 6 * H;
  ctx.fillStyle = 'rgba(30,24,16,0.28)'; ctx.fillRect(hx + T * 0.08, hy + hd - hh * 0.2, hw, hh * 0.4 + T * 0.06);
  ctx.fillStyle = rgb(tone([238, 232, 220])); ctx.fillRect(hx, hy + hd - hh, hw, hh);
  ctx.fillStyle = rgb(tone([132, 88, 64])); ctx.fillRect(hx, hy - hh, hw, hd);
  ctx.fillStyle = rgb(tone([60, 70, 84])); for (let k = 0; k < 2; k++) ctx.fillRect(hx + hw * (0.2 + 0.45 * k), hy + hd - hh * 0.7, hw * 0.16, hh * 0.3);
  // The tractor.
  if (!dull) {
    ctx.fillStyle = rgb([84, 140, 70]); ctx.fillRect(x + T * 1.2, y + T * 1.55, T * 0.3, T * 0.18);
    ctx.fillStyle = rgb([40, 40, 40]); ctx.fillRect(x + T * 1.2, y + T * 1.7, T * 0.09, T * 0.08); ctx.fillRect(x + T * 1.41, y + T * 1.7, T * 0.09, T * 0.08);
  }
}

/** The countryside's farmsteads in view, each frame (from tile size 4: below it they are specks). */
export function drawCountryFarmsteads(ctx: CanvasRenderingContext2D, world: World, T: number, X: (tx: number) => number, Y: (ty: number) => number, x0: number, y0: number, x1: number, y1: number): void {
  const c = countryside(world);
  if (!c || T < 4) return;
  for (const s of c.steads) {
    const tx = s.x, ty = s.y;
    if (tx > x1 + 1 || ty > y1 + 2 || tx + 2 < x0 || ty + 2 < y0) continue;
    drawFarmstead(ctx, tx, ty, T, X, Y);
  }
}
