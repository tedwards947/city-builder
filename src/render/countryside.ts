// The countryside on land the city does not own (sim/countryside.ts; owner's picks 2026-12-13, review/countryside):
//
//   Desert     A · dry scrub: pale sand with soft mottling and sage bushes, its edge rounded like the land border.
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

/** Per tile: 0 nothing, 1 a field, 2 a farm lane (track), 3 a farmstead's yard, 4 a field cut off from the roads. */
export const C_NONE = 0, C_FIELD = 1, C_LANE = 2, C_YARD = 3, C_DULL = 4;

export interface Countryside {
  state: AnnexState; version: number; edits: number; buildings: number;
  /** Per tile, what the farms make of it (C_…). */
  farm: Uint8Array;
  /** The countryside's farmsteads (land not owned), by their yard's north-west tile. */
  steads: { x: number; y: number }[];
  /** The desert's outline in tiles (rounded), for an even-odd clip. */
  desert: Path2D | null;
}

const memo = new WeakMap<World, Countryside>();
const sameArray = (p: Uint8Array, q: Uint8Array) => p.length === q.length && p.every((v, k) => v === q[k]);

/** The countryside of land not owned, worked out once per change of ownership. Null with no annexing. */
export function countryside(world: World): Countryside | null {
  const a = world.annex;
  if (!a) return null;
  const hit = memo.get(world);
  if (hit && hit.state === a && hit.version === a.version && hit.edits === world.grid.edits && hit.buildings === world.buildings.length) return hit;
  const { width: W, height: H } = world.grid, L = world.layers, S = a.size;
  const owned = (tx: number, ty: number) => a.owned[a.plotOf[Math.floor(ty / S) * a.cols + Math.floor(tx / S)]] === 1;
  const ground = (tx: number, ty: number) => a.ground[Math.floor(ty / S) * a.cols + Math.floor(tx / S)];
  const open = (tx: number, ty: number) => {
    const i = ty * W + tx;
    // A stray tree stands in the field (it is drawn over it), rather than punching a hole in it.
    return L.terrain[i] === TERRAIN_GRASS && L.roadClass[i] === 0 && L.building[i] === 0 && L.rail[i] === 0;
  };
  const lane = (tx: number, ty: number) => tx % FIELD === 0 || ty % FIELD === 0;
  const farmable = (tx: number, ty: number) => tx >= 0 && ty >= 0 && tx < W && ty < H && !owned(tx, ty) && ground(tx, ty) === GROUND_FARMLAND && open(tx, ty);
  // How much of each cell is open farmland (lanes aside).
  const cols = Math.ceil(W / FIELD), rows = Math.ceil(H / FIELD), share = new Float32Array(cols * rows);
  for (let cy = 0; cy < rows; cy++) for (let cx = 0; cx < cols; cx++) {
    let n = 0;
    for (let ty = cy * FIELD + 1; ty < Math.min(H, (cy + 1) * FIELD); ty++) for (let tx = cx * FIELD + 1; tx < Math.min(W, (cx + 1) * FIELD); tx++) if (farmable(tx, ty)) n++;
    share[cy * cols + cx] = n / ((FIELD - 1) * (FIELD - 1));
  }
  const farm = new Uint8Array(W * H), steads: Countryside['steads'] = [];
  const fs = farmStatus(world);
  // The city's own fields, and the yards of its farmsteads (the building is drawn over its yard).
  if (fs.any) for (let i = 0; i < W * H; i++) if (fs.state[i]) farm[i] = fs.state[i] === 2 ? C_FIELD : C_DULL;
  for (const b of world.buildings) if (b.kind === BUILDING_FARMSTEAD) for (let dy = 0; dy < 2; dy++) for (let dx = 0; dx < 2; dx++) if (b.tx + dx < W && b.ty + dy < H) farm[(b.ty + dy) * W + b.tx + dx] = C_YARD;
  if (a.farmsteads && a.farmsteads.length) {
    // The engine's countryside farmsteads and their would-be fields.
    if (fs.any) for (let i = 0; i < W * H; i++) if (fs.country[i] && !farm[i]) farm[i] = C_FIELD;
    for (const s of a.farmsteads) {
      steads.push({ x: s.x, y: s.y });
      for (let dy = 0; dy < 2; dy++) for (let dx = 0; dx < 2; dx++) if (s.x + dx < W && s.y + dy < H) farm[(s.y + dy) * W + s.x + dx] = C_YARD;
    }
  } else {
    // Worked out here until the engine places them: corners where two or more of the four cells are mostly
    // farmland, no cell worked twice.
    const worked = new Uint8Array(cols * rows);
    for (let gy = 1; gy < rows; gy++) for (let gx = 1; gx < cols; gx++) {
      const round = [[gx - 1, gy - 1], [gx, gy - 1], [gx - 1, gy], [gx, gy]];
      if (round.some(([x, y]) => worked[y * cols + x])) continue;
      const yard = [[gx * FIELD - 1, gy * FIELD - 1], [gx * FIELD, gy * FIELD - 1], [gx * FIELD - 1, gy * FIELD], [gx * FIELD, gy * FIELD]];
      if (!yard.every(([x, y]) => farmable(x, y))) continue;
      if (round.filter(([x, y]) => share[y * cols + x] > 0.5).length < 2) continue;
      steads.push({ x: gx * FIELD - 1, y: gy * FIELD - 1 });
      for (const [x, y] of yard) farm[y * W + x] = C_YARD;
      for (const [cx, cy] of round) {
        if (share[cy * cols + cx] <= 0.5) continue;
        worked[cy * cols + cx] = 1;
        for (let ty = cy * FIELD; ty < Math.min(H, (cy + 1) * FIELD); ty++) for (let tx = cx * FIELD; tx < Math.min(W, (cx + 1) * FIELD); tx++) {
          if (farm[ty * W + tx] || !farmable(tx, ty) || lane(tx, ty)) continue;
          farm[ty * W + tx] = C_FIELD;
        }
      }
    }
  }
  // A tree in a worked cell stands in its field (it is drawn over it) rather than punching a hole in it.
  for (let cy = 0; cy < rows; cy++) for (let cx = 0; cx < cols; cx++) {
    let kind = 0, mine = false;
    for (let ty = cy * FIELD; ty < Math.min(H, (cy + 1) * FIELD) && !kind; ty++) for (let tx = cx * FIELD; tx < Math.min(W, (cx + 1) * FIELD); tx++) { const v = farm[ty * W + tx]; if (v === C_FIELD || v === C_DULL) { kind = v; mine = owned(tx, ty); break; } }
    if (!kind) continue;
    for (let ty = cy * FIELD; ty < Math.min(H, (cy + 1) * FIELD); ty++) for (let tx = cx * FIELD; tx < Math.min(W, (cx + 1) * FIELD); tx++) {
      const i = ty * W + tx;
      if (!farm[i] && L.vegetation[i] !== 0 && open(tx, ty) && !lane(tx, ty) && owned(tx, ty) === mine) farm[i] = kind;
    }
  }
  // Tracks: the lanes (sim/farmland.ts isFarmTrack) that are open ground beside a field or a yard.
  for (let ty = 0; ty < H; ty++) for (let tx = 0; tx < W; tx++) {
    if (farm[ty * W + tx] || !isFarmTrack(tx, ty) || !open(tx, ty)) continue;
    const by = (x: number, y: number) => { if (x < 0 || y < 0 || x >= W || y >= H) return false; const v = farm[y * W + x]; return v === C_FIELD || v === C_DULL || v === C_YARD; };
    if (by(tx - 1, ty) || by(tx + 1, ty) || by(tx, ty - 1) || by(tx, ty + 1)) farm[ty * W + tx] = C_LANE;
  }
  // The desert: its patches on land not owned, rounded off.
  let desert: Path2D | null = null;
  const desertPatch = (x: number, y: number) => x >= 0 && y >= 0 && x < a.cols && y < a.rows && a.owned[a.plotOf[y * a.cols + x]] !== 1 && a.ground[y * a.cols + x] === GROUND_DESERT;
  const loops = patchLoops(a.cols, a.rows, desertPatch);
  if (loops.length) {
    desert = new Path2D();
    for (const loop of loops) {
      const pts = smoothLoop(loop.map(([x, y]): [number, number] => [Math.min(W, x * S), Math.min(H, y * S)]));
      desert.moveTo(pts[0][0], pts[0][1]);
      for (let k = 1; k < pts.length; k++) desert.lineTo(pts[k][0], pts[k][1]);
      desert.closePath();
    }
  }
  const out: Countryside = { state: a, version: a.version, edits: world.grid.edits, buildings: world.buildings.length, farm, steads, desert };
  // The fields changed: have the chunks look again (the change can reach 16 tiles from the edit that made it).
  if (hit && !sameArray(hit.farm, farm)) world.grid.markAllDirty();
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
const SAND: RGB = [218, 198, 150], SAND_LIGHT: RGB = [232, 216, 172], SAND_DARK: RGB = [196, 172, 124];
const SAGE: RGB = [132, 150, 96], SAGE_DARK: RGB = [112, 128, 80], TRACK: RGB = [180, 154, 110];

/**
 * Paints the countryside ground of the chunk whose north-west tile is (x0, y0), `n` × `m` tiles at `ts` px a tile,
 * into `ctx` (the chunk's own canvas, its origin at that tile). Nothing on land the city owns.
 */
export function paintCountryside(ctx: CanvasRenderingContext2D, world: World, x0: number, y0: number, n: number, m: number, ts: number): void {
  const c = countryside(world);
  if (!c) return;
  const { width: W, height: H } = world.grid, L = world.layers;
  const X = (tx: number) => (tx - x0) * ts, Y = (ty: number) => (ty - y0) * ts;
  const detail = ts >= 6;
  // Desert: inside its rounded outline, less any tile that is not open ground (the highway, water).
  if (c.desert) {
    ctx.save();
    const inside = new Path2D();
    inside.addPath(c.desert, new DOMMatrix([ts, 0, 0, ts, -x0 * ts, -y0 * ts]));
    ctx.clip(inside);
    // Less any tile that is not open ground: a second clip, the canvas with those tiles cut out (two clips intersect).
    const open = new Path2D();
    open.rect(-ts, -ts, ctx.canvas.width + 2 * ts, ctx.canvas.height + 2 * ts);
    for (let ty = y0; ty < y0 + m; ty++) for (let tx = x0; tx < x0 + n; tx++) {
      const i = ty * W + tx;
      if (L.terrain[i] !== TERRAIN_GRASS || L.roadClass[i] !== 0 || L.rail[i] !== 0 || L.building[i] !== 0) open.rect(X(tx), Y(ty), ts, ts);
    }
    ctx.clip(open, 'evenodd');
    // The whole canvas (it can be a pixel wider than n × ts): a strip left as grass shows as a seam between chunks.
    ctx.fillStyle = rgb(SAND); ctx.fillRect(0, 0, ctx.canvas.width, ctx.canvas.height);
    // Mottling: soft blotches 25–60 m across, from 4 × 4-tile spots near the chunk too, so they cross its edge.
    for (let ty = Math.floor((y0 - 4) / 4) * 4; ty < y0 + m + 4; ty += 4) for (let tx = Math.floor((x0 - 4) / 4) * 4; tx < x0 + n + 4; tx += 4) {
      const r = hash(tx, ty, 1), cx = X(tx + hash(tx, ty, 2) * 4), cy = Y(ty + hash(tx, ty, 3) * 4), rad = ts * (1.5 + r * 2);
      const col = r < 0.5 ? SAND_LIGHT : SAND_DARK, g = ctx.createRadialGradient(cx, cy, 0, cx, cy, rad);
      g.addColorStop(0, `rgba(${col.join(',')},0.55)`); g.addColorStop(1, `rgba(${col.join(',')},0)`);
      ctx.fillStyle = g; ctx.fillRect(cx - rad, cy - rad, rad * 2, rad * 2);
    }
    if (detail) for (let ty = y0 - 1; ty <= y0 + m; ty++) for (let tx = x0 - 1; tx <= x0 + n; tx++) {
      for (let k = 0; k < 2; k++) if (hash(tx, ty, 70 + k) < 0.45) ball(ctx, X(tx + hash(tx, ty, 80 + k)), Y(ty + hash(ty, tx, 90 + k)), ts * (0.11 + 0.08 * hash(tx, ty, 95 + k)), hash(tx, ty, 99 + k) < 0.5 ? SAGE : SAGE_DARK);
      if (hash(tx, ty, 130) < 0.06) ball(ctx, X(tx + hash(tx, ty, 131)), Y(ty + hash(tx, ty, 132)), ts * 0.1, [186, 180, 168], 0.3);
    }
    // A pale dry rim just inside the edge, so it fades into the grass.
    ctx.strokeStyle = `rgba(${SAND_LIGHT.join(',')},0.5)`; ctx.lineWidth = ts * 0.7;
    const rim = new Path2D(); rim.addPath(c.desert, new DOMMatrix([ts, 0, 0, ts, -x0 * ts, -y0 * ts])); ctx.stroke(rim);
    ctx.restore();
  }
  // Farms: each cell's field, then the lanes' tracks, then the yards' dirt.
  const f = c.farm;
  const at = (tx: number, ty: number) => (tx >= 0 && ty >= 0 && tx < W && ty < H ? f[ty * W + tx] : C_NONE);
  for (let cy = Math.floor(y0 / FIELD); cy * FIELD < y0 + m; cy++) for (let cx = Math.floor(x0 / FIELD); cx * FIELD < x0 + n; cx++) {
    // The field: the cell's field tiles, rounded at the outline's corners (a whole cell is a square).
    const path = new Path2D();
    let any = false;
    // One farm works a cell, so its field is all alive or all cut off.
    let kind = C_NONE;
    for (let ty = cy * FIELD; ty < cy * FIELD + FIELD && !kind; ty++) for (let tx = cx * FIELD; tx < cx * FIELD + FIELD; tx++) { const v = at(tx, ty); if (v === C_FIELD || v === C_DULL) { kind = v; break; } }
    if (!kind) continue;
    const dull = kind === C_DULL;
    for (const loop of patchLoops(FIELD, FIELD, (x, y) => x >= 0 && y >= 0 && x < FIELD && y < FIELD && at(cx * FIELD + x, cy * FIELD + y) === kind)) {
      any = true;
      const pts: [number, number][] = [];
      for (let k = 0; k < loop.length; k++) {
        const p = loop[(k + loop.length - 1) % loop.length], q = loop[k], r = loop[(k + 1) % loop.length];
        if ((q[0] - p[0]) * (r[1] - q[1]) - (q[1] - p[1]) * (r[0] - q[0]) !== 0) pts.push([X(cx * FIELD + q[0]), Y(cy * FIELD + q[1])]);
      }
      const mid = (k: number): [number, number] => [(pts[k][0] + pts[(k + 1) % pts.length][0]) / 2, (pts[k][1] + pts[(k + 1) % pts.length][1]) / 2];
      path.moveTo(...mid(pts.length - 1));
      for (let k = 0; k < pts.length; k++) { const q = pts[k], nx = mid(k); path.arcTo(q[0], q[1], nx[0], nx[1], Math.min(ts * 0.9, Math.hypot(nx[0] - q[0], nx[1] - q[1]))); }
      path.closePath();
    }
    if (!any) continue;
    const crop0 = CROPS[Math.floor(hash(cx, cy, 3) * CROPS.length)], across = hash(cx, cy, 5) < 0.5;
    // Cut off from the roads: the same crop gone dull and weedy.
    const fade = (c: RGB): RGB => [c[0] * 0.45 + 82, c[1] * 0.45 + 74, c[2] * 0.45 + 58];
    const crop = dull ? { base: fade(crop0.base), row: fade(crop0.row) } : crop0;
    const fx = X(cx * FIELD), fy = Y(cy * FIELD), w = FIELD * ts;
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
    // Clay light across the field: lighter top-left, darker bottom-right.
    const g = ctx.createLinearGradient(fx, fy, fx + w, fy + w);
    g.addColorStop(0, 'rgba(255,250,230,0.12)'); g.addColorStop(0.5, 'rgba(255,255,255,0)'); g.addColorStop(1, 'rgba(40,30,10,0.12)');
    ctx.fillStyle = g; ctx.fillRect(fx, fy, w, w);
    ctx.restore();
    ctx.strokeStyle = 'rgba(60,50,30,0.3)'; ctx.lineWidth = 1; ctx.stroke(path);
  }
  // Tracks: a 7.5 m strip of dirt down each lane tile (both ways where lanes cross), ruts when close enough.
  const tw = ts * 0.45;
  for (let ty = y0; ty < y0 + m; ty++) for (let tx = x0; tx < x0 + n; tx++) {
    const v = at(tx, ty);
    if (v === C_YARD) { ctx.fillStyle = rgb([196, 172, 128]); ctx.fillRect(X(tx), Y(ty), ts + 0.5, ts + 0.5); continue; }
    if (v !== C_LANE) continue;
    const vert = tx % FIELD === 0, horiz = ty % FIELD === 0;
    ctx.fillStyle = rgb(TRACK);
    const cxm = X(tx) + ts / 2, cym = Y(ty) + ts / 2;
    // Run the strip to the tile's edges where the lane carries on (or meets a yard), else stop at its middle.
    const go = (dx: number, dy: number) => { const u = at(tx + dx, ty + dy); return u === C_LANE || u === C_YARD; };
    if (vert) { const a0 = go(0, -1) ? Y(ty) : cym - tw / 2, a1 = go(0, 1) ? Y(ty + 1) : cym + tw / 2; ctx.fillRect(cxm - tw / 2, a0, tw, a1 - a0); }
    if (horiz) { const a0 = go(-1, 0) ? X(tx) : cxm - tw / 2, a1 = go(1, 0) ? X(tx + 1) : cxm + tw / 2; ctx.fillRect(a0, cym - tw / 2, a1 - a0, tw); }
    if (detail && ts >= 10) {
      ctx.fillStyle = rgb(TRACK, 0.84);
      const o = tw * 0.22, rw = Math.max(1, ts * 0.04);
      if (vert && !horiz) { ctx.fillRect(cxm - o - rw / 2, Y(ty), rw, ts); ctx.fillRect(cxm + o - rw / 2, Y(ty), rw, ts); }
      if (horiz && !vert) { ctx.fillRect(X(tx), cym - o - rw / 2, ts, rw); ctx.fillRect(X(tx), cym + o - rw / 2, ts, rw); }
    }
  }
}

/** Mixed into chunk (cx, cy)'s signature: ownership, and what the farms make of the chunk's tiles. */
export function countrysideSignature(world: World, cx: number, cy: number, size: number): number {
  const c = countryside(world);
  if (!c) return 0;
  const W = world.grid.width, H = world.grid.height;
  let h = (c.version * 2654435761 + 1) | 0;
  for (let ty = cy * size; ty < Math.min(H, (cy + 1) * size); ty++) for (let tx = cx * size; tx < Math.min(W, (cx + 1) * size); tx++) h = (Math.imul(h, 31) + c.farm[ty * W + tx]) | 0;
  return h;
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
