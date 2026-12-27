// What the moving water needs to know about the map's water (render/waterArt.ts): how far each tile is from land, which
// water is open, river or pond, how rough it is, which way each river runs, and the coast as smooth lines. Worked out from the terrain
// alone, and again only when the terrain changes.

import type { World } from '../sim/World';
import { TERRAIN_SAND, TERRAIN_WATER } from '../sim/constants';

export const LAND = 0, SEA = 1, RIVER = 2, POND = 3;
/**
 * How rough a lake is (owner, 2026-12-27): up to LAKE_CALM tiles it has no waves at all, then they grow with it, up to
 * LAKE_ROUGH of the sea's at LAKE_BIG tiles. The sea is water that runs off the map.
 */
export const LAKE_CALM = 90, LAKE_BIG = 900, LAKE_ROUGH = 0.55;
/** How far from land the sea stops getting deeper, in tiles. */
export const DEEP = 6;
/** Water this far from land is open; what lies within OPEN_REACH of it belongs to the sea too. */
const OPEN = 4, OPEN_REACH = 6;
/** A river must run at least this far, in tiles: shorter inlets are part of the sea. */
const RIVER_MIN = 7;

/** One streak's way down a river: points a third of a tile apart. */
export interface Streak { pts: Float32Array; n: number; seed: number }
/** A stretch of coast: x, y (hugging the tiles), the same line eased (fx, fy) for waves still out at sea, and the way inland (nx, ny) of each point; `s` along it; the water and the land tile beside it; whether the land is sand; how strong the surf is (0 for rivers and ponds). */
export interface Coast { n: number; x: Float32Array; y: Float32Array; fx: Float32Array; fy: Float32Array; nx: Float32Array; ny: Float32Array; s: Float32Array; tile: Int32Array; land: Int32Array; sand: Uint8Array; surf: Float32Array; closed: boolean; x0: number; y0: number; x1: number; y1: number }
export interface WaterMap { kind: Uint8Array; depth: Uint8Array; shade: Float32Array; rough: Float32Array; streaks: Map<number, Streak[]>; coasts: Coast[]; terrain: Uint8Array; edits: number; version: number }

export const hash01 = (n: number): number => { let h = Math.imul(n ^ 0x9e3779b9, 0x85ebca6b); h ^= h >>> 13; h = Math.imul(h, 0xc2b2ae35); return ((h ^ (h >>> 16)) >>> 0) / 4294967296; };

const maps = new WeakMap<World, WaterMap>();

export function waterMap(world: World): WaterMap {
  const had = maps.get(world), T = world.layers.terrain;
  if (had) {
    if (had.edits === world.grid.edits) return had;
    had.edits = world.grid.edits;
    let same = had.terrain.length === T.length;
    for (let i = 0; same && i < T.length; i++) if (T[i] !== had.terrain[i]) same = false;
    if (same) return had;
  }
  const m = analyse(T as Uint8Array, world.grid.width, world.grid.height, world.grid.edits, (had?.version ?? 0) + 1);
  maps.set(world, m);
  return m;
}

export function analyse(T: Uint8Array, W: number, H: number, edits = 0, version = 1): WaterMap {
  const N = W * H, wet = (i: number): boolean => T[i] === TERRAIN_WATER;
  const spread = (start: number[], max: number, ok: (i: number) => boolean): Int16Array => {
    const d = new Int16Array(N).fill(-1), q = start.slice();
    for (const i of q) d[i] = 0;
    for (let h = 0; h < q.length; h++) {
      const i = q[h], x = i % W, y = (i - x) / W;
      if (d[i] >= max) continue;
      for (let dy = -1; dy <= 1; dy++) for (let dx = -1; dx <= 1; dx++) {
        const X = x + dx, Y = y + dy, j = Y * W + X;
        if (X < 0 || Y < 0 || X >= W || Y >= H || d[j] >= 0 || !ok(j)) continue;
        d[j] = d[i] + 1; q.push(j);
      }
    }
    return d;
  };
  const land: number[] = [];
  for (let i = 0; i < N; i++) if (!wet(i)) land.push(i);
  const fromLand = spread(land, DEEP, wet), depth = new Uint8Array(N), kind = new Uint8Array(N);
  const open: number[] = [];
  for (let i = 0; i < N; i++) if (wet(i)) { depth[i] = fromLand[i] < 0 ? DEEP : fromLand[i]; if (depth[i] >= OPEN) open.push(i); }
  const near = spread(open, OPEN_REACH, wet);
  for (let i = 0; i < N; i++) if (wet(i)) kind[i] = near[i] >= 0 ? SEA : POND;

  // Bodies of water: how rough each is.
  const rough = new Float32Array(N), body = new Uint8Array(N);
  for (let i = 0; i < N; i++) {
    if (!wet(i) || body[i]) continue;
    const q = [i]; body[i] = 1; let edge = false;
    for (let h = 0; h < q.length; h++) {
      const a = q[h], x = a % W, y = (a - x) / W;
      if (x === 0 || y === 0 || x === W - 1 || y === H - 1) edge = true;
      for (const j of [x > 0 ? a - 1 : -1, x < W - 1 ? a + 1 : -1, a - W, a + W]) if (j >= 0 && j < N && !body[j] && wet(j)) { body[j] = 1; q.push(j); }
    }
    const n = q.length, r = n <= LAKE_CALM ? 0 : edge ? 1 : 0.15 + (LAKE_ROUGH - 0.15) * Math.min(1, (n - LAKE_CALM) / (LAKE_BIG - LAKE_CALM));
    for (const a of q) { rough[a] = r; if (kind[a] === SEA && r === 0) kind[a] = POND; }
  }

  // Rivers: narrow water joined to the sea, or to the map's edge. `down` counts the tiles left to run.
  const mouths: number[] = [];
  for (let i = 0; i < N; i++) if (near[i] === OPEN_REACH && kind[i] === SEA) mouths.push(i);
  let down = spread(mouths, 32000, (i) => kind[i] === POND);
  const edge: number[] = [];
  for (let i = 0; i < N; i++) { const x = i % W, y = (i - x) / W; if (kind[i] === POND && down[i] < 0 && y === H - 1) edge.push(i); }
  if (edge.length) { const e = spread(edge, 32000, (i) => kind[i] === POND && down[i] < 0); down = down.map((v, i) => (v >= 0 ? v : e[i])); }
  const seen = new Uint8Array(N);
  for (let i = 0; i < N; i++) {
    if (kind[i] !== POND || down[i] < 0 || seen[i]) continue;
    const q = [i]; seen[i] = 1; let far = 0;
    for (let h = 0; h < q.length; h++) {
      const a = q[h], x = a % W; far = Math.max(far, down[a]);
      for (const j of [x > 0 ? a - 1 : -1, x < W - 1 ? a + 1 : -1, a - W, a + W]) if (j >= 0 && j < N && !seen[j] && kind[j] === POND && down[j] >= 0) { seen[j] = 1; q.push(j); }
    }
    for (const a of q) kind[a] = far >= RIVER_MIN ? RIVER : rough[a] > 0 ? SEA : POND;
  }

  // The way each river tile runs: down the slope of `down`, evened out so streaks take the bends smoothly.
  let fx = new Float32Array(N), fy = new Float32Array(N);
  const flows = (i: number): boolean => kind[i] === RIVER || (kind[i] === SEA && down[i] === 0);
  for (let i = 0; i < N; i++) if (kind[i] === RIVER) {
    const x = i % W, y = (i - x) / W;
    let gx = 0, gy = 0;
    for (let dy = -2; dy <= 2; dy++) for (let dx = -2; dx <= 2; dx++) {
      const X = x + dx, Y = y + dy, j = Y * W + X;
      if ((!dx && !dy) || X < 0 || Y < 0 || X >= W || Y >= H || !flows(j)) continue;
      const w = (down[i] - down[j]) / (dx * dx + dy * dy); gx += dx * w; gy += dy * w;
    }
    const l = Math.hypot(gx, gy) || 1; fx[i] = gx / l; fy[i] = gy / l;
  }
  for (let pass = 0; pass < 3; pass++) {
    const ax = new Float32Array(N), ay = new Float32Array(N);
    for (let i = 0; i < N; i++) if (kind[i] === RIVER) {
      const x = i % W; let gx = fx[i] * 2, gy = fy[i] * 2;
      for (const j of [x > 0 ? i - 1 : -1, x < W - 1 ? i + 1 : -1, i - W, i + W]) if (j >= 0 && j < N && kind[j] === RIVER) { gx += fx[j]; gy += fy[j]; }
      const l = Math.hypot(gx, gy) || 1; ax[i] = gx / l; ay[i] = gy / l;
    }
    fx = ax; fy = ay;
  }
  const streaks = new Map<number, Streak[]>();
  for (let i = 0; i < N; i++) if (kind[i] === RIVER) {
    const tx = i % W, ty = (i - tx) / W, list: Streak[] = [];
    for (let k = 0; k < 3; k++) {
      const seed = i * 7 + k, pts = new Float32Array(20);
      let x = tx + (k + 0.15 + hash01(seed) * 0.7) / 3, y = ty + hash01(seed + 991), n = 0;
      let dx = fx[i], dy = fy[i];
      for (; n < 10; n++) {
        const X = Math.floor(x), Y = Math.floor(y), j = Y * W + X;
        if (X < 0 || Y < 0 || X >= W || Y >= H || !wet(j)) break;
        pts[n * 2] = x; pts[n * 2 + 1] = y;
        if (kind[j] === RIVER) { dx = dx * 0.5 + fx[j] * 0.5; dy = dy * 0.5 + fy[j] * 0.5; }
        x += dx * 0.33; y += dy * 0.33;
      }
      if (n >= 4) list.push({ pts, n, seed });
    }
    if (list.length) streaks.set(i, list);
  }
  return { kind, depth, shade: shades(kind, W, H), rough, streaks, coasts: coastLines(T, kind, rough, W, H), terrain: T.slice(), edits, version };
}

/** How far from land the sea's colour goes on deepening, in tiles. */
export const SHADE_REACH = 9;
/** How deep each tile's water looks, 0 (the shallows) to 1, evened out so no step shows. Land has its shore's. */
function shades(kind: Uint8Array, W: number, H: number): Float32Array {
  const N = W * H, R = SHADE_REACH + 1, far = R * R;
  // The true distance to the nearest land: along each row first, then the best of the rows above and below.
  const row = new Float32Array(N).fill(R);
  for (let y = 0; y < H; y++) {
    for (let x = 0, d = R; x < W; x++) { const i = y * W + x; d = kind[i] === LAND ? 0 : Math.min(R, d + 1); row[i] = d; }
    for (let x = W - 1, d = R; x >= 0; x--) { const i = y * W + x; d = kind[i] === LAND ? 0 : Math.min(R, d + 1); row[i] = Math.min(row[i], d); }
  }
  let v = new Float32Array(N);
  for (let y = 0; y < H; y++) for (let x = 0; x < W; x++) {
    const i = y * W + x;
    if (kind[i] === LAND) {
      if ((x > 0 && kind[i - 1] === RIVER) || (x < W - 1 && kind[i + 1] === RIVER) || (y > 0 && kind[i - W] === RIVER) || (y < H - 1 && kind[i + W] === RIVER)) v[i] = 0.3;
      continue;
    }
    let best = far;
    for (let dy = -Math.min(R, y); dy <= R && y + dy < H; dy++) { const a = row[i + dy * W]; if (a < R) best = Math.min(best, a * a + dy * dy); }
    const t = Math.min(1, Math.max(0, Math.sqrt(best) - 0.5) / SHADE_REACH), f = t * (2 - t);
    v[i] = kind[i] === RIVER ? 0.3 + 0.7 * f : f;
  }
  const at = (a: Float32Array, i: number, j: number, ok: boolean): number => a[ok ? j : i];
  for (let pass = 0; pass < 2; pass++) for (const step of [1, W]) {
    const o = new Float32Array(N);
    for (let i = 0; i < N; i++) {
      const x = i % W, lo = step === 1 ? x > 0 : i >= W, hi = step === 1 ? x < W - 1 : i < N - W;
      o[i] = (at(v, i, i - step, lo) + v[i] * 2 + at(v, i, i + step, hi)) / 4;
    }
    v = o;
  }
  return v;
}

/** The edges between sea and land joined into lines with the water on their left, corner by corner. */
function coastLines(T: Uint8Array, kind: Uint8Array, rough: Float32Array, W: number, H: number): Coast[] {
  // An edge: from a corner going E, S, W or N (0-3), sea on its left-hand side, land on its right.
  const DX = [1, 0, -1, 0], DY = [0, 1, 0, -1], C = W + 1, edges = new Map<number, number>();
  const sea = (x: number, y: number): boolean => x >= 0 && y >= 0 && x < W && y < H && kind[y * W + x] !== LAND;
  const dry = (x: number, y: number): boolean => x >= 0 && y >= 0 && x < W && y < H && T[y * W + x] !== TERRAIN_WATER;
  const add = (x: number, y: number, d: number, water: number): void => { edges.set((y * C + x) * 4 + d, water); };
  for (let y = 0; y < H; y++) for (let x = 0; x < W; x++) if (sea(x, y)) {
    const i = y * W + x;
    if (dry(x, y + 1)) add(x, y + 1, 0, i);
    if (dry(x, y - 1)) add(x + 1, y, 2, i);
    if (dry(x + 1, y)) add(x + 1, y + 1, 3, i);
    if (dry(x - 1, y)) add(x, y, 1, i);
  }
  const next = (e: number): number => {
    const d = e & 3, at = (e >> 2) + DX[d] + DY[d] * C;
    for (const t of [(d + 3) & 3, d, (d + 1) & 3]) if (edges.has(at * 4 + t)) return at * 4 + t;
    return -1;
  };
  const into = new Set<number>();
  for (const e of edges.keys()) { const n = next(e); if (n >= 0) into.add(n); }
  const done = new Set<number>(), out: Coast[] = [];
  const walk = (from: number): void => {
    const run: number[] = [];
    let e = from;
    while (e >= 0 && !done.has(e)) { done.add(e); run.push(e); e = next(e); }
    const closed = e === from, px: number[] = [], py: number[] = [], pt: number[] = [], pl: number[] = [], ps: number[] = [];
    for (const g of run) {
      const d = g & 3, c = g >> 2, x = c % C, y = (c - x) / C, w = edges.get(g)!, wx = w % W, wy = (w - wx) / W;
      // The land is on the right of the way we go.
      const lx = wx - DY[d], ly = wy + DX[d], sand = T[ly * W + lx] === TERRAIN_SAND ? 1 : 0;
      for (const f of [0, 0.2, 0.4, 0.6, 0.8]) { px.push(x + DX[d] * f); py.push(y + DY[d] * f); pt.push(w); pl.push(ly * W + lx); ps.push(sand); }
    }
    const n = px.length;
    if (n < 6) return;
    const at = (k: number): number => (closed ? (k + n * 2) % n : Math.max(0, Math.min(n - 1, k)));
    let X = Float32Array.from(px), Y = Float32Array.from(py);
    const hugX = X, hugY = Y;
    const nx = new Float32Array(n), ny = new Float32Array(n), s = new Float32Array(n);
    for (let pass = 0; pass < 5; pass++) {
      const ax = new Float32Array(n), ay = new Float32Array(n);
      for (let k = 0; k < n; k++) { ax[k] = (X[at(k - 1)] + X[k] * 2 + X[at(k + 1)]) / 4; ay[k] = (Y[at(k - 1)] + Y[k] * 2 + Y[at(k + 1)]) / 4; }
      X = ax; Y = ay;
    }
    const fx = X, fy = Y;
    X = hugX; Y = hugY;
    for (let k = 0; k < n; k++) if (kind[pt[k]] !== SEA) { fx[k] = X[k]; fy[k] = Y[k]; }
    let x0 = Infinity, y0 = Infinity, x1 = -Infinity, y1 = -Infinity;
    for (let k = 0; k < n; k++) {
      const a = at(k - 3), b = at(k + 3), dx = X[b] - X[a], dy = Y[b] - Y[a], l = Math.hypot(dx, dy) || 1;
      nx[k] = -dy / l; ny[k] = dx / l;
      s[k] = k === 0 ? 0 : s[k - 1] + Math.hypot(X[k] - X[k - 1], Y[k] - Y[k - 1]);
      x0 = Math.min(x0, X[k]); y0 = Math.min(y0, Y[k]); x1 = Math.max(x1, X[k]); y1 = Math.max(y1, Y[k]);
    }
    out.push({ n, x: X, y: Y, fx, fy, nx, ny, s, tile: Int32Array.from(pt), land: Int32Array.from(pl), sand: Uint8Array.from(ps), surf: Float32Array.from(pt, (i) => (kind[i] === SEA ? rough[i] : 0)), closed, x0, y0, x1, y1 });
  };
  for (const e of edges.keys()) if (!into.has(e)) walk(e);
  for (const e of edges.keys()) if (!done.has(e)) walk(e);
  return out;
}
