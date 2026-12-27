// Where people walk: the pavements of streets and avenues joined into loops round the blocks, how busy each stretch is
// (from what stands beside it), and the zebra crossings where people cross and the cars stop for them. Worked out from
// the map, and again only after an edit or as the city grows.

import type { World } from '../sim/World';
import { BUILDING_NONE, ROAD_HIGHWAY, ROAD_NONE, ROAD_STREET, TERRAIN_WATER, ZONE_C, ZONE_I, ZONE_R } from '../sim/constants';
import { isFreewayPieceKind } from '../sim/constants';
import { drawnRoadAt, drawnRoadsAround } from './drawnRoads';
import { ROAD_WIDTH, trafficSpeed } from './clay/roads';
import { hash01 } from './waterMap';

/** N, E, S, W. */
const DX = [0, 1, 0, -1], DY = [-1, 0, 1, 0];
/** The middle of the pavement, in tiles from the road's centre line. */
const pavementOf = (cls: number): number => (cls === ROAD_STREET ? 0.3 : 0.455);

/** One tile's stretch of a loop: its points in map tiles, where it starts along the loop, and how busy it is at each end (0–1). */
export interface Stretch { loop: number; from: number; len: number; pts: number[]; busy0: number; busy1: number }
/** A place where people cross road axis `axis` (0: east-west cars stop, 1: north-south) at junction tile (x, y). */
export interface Zebra { x: number; y: number; axis: number; cls: number; arms: number[]; seed: number; busy: number; window: number }
export interface Pavements { at: Map<number, Stretch[]>; loops: number[]; zebras: Map<number, Zebra>; stops: Map<number, Zebra>; tick: number; edits: number; built: Built }
/** What only the roads decide, kept while they stay as they are: the loops' pieces, and the junctions. */
interface Built { runs: { closed: boolean; pieces: Piece[] }[]; cls: Map<number, number>; junctions: number[]; roads: Uint8Array; buildings: number }
/** One piece of a loop: the tiles it runs beside (or how busy it always is), and its stretch. */
interface Piece { beside: number[]; fixed: number; busy: number; stretch: Stretch }

/** People cross every CYCLE seconds. */
export const CYCLE = 17;
/** How fast people cross, in tiles a second. */
export const CROSS_SPEED = 0.2;

const known = new WeakMap<World, Pavements>();
export function pavements(world: World, tick: number): Pavements {
  const had = known.get(world);
  if (had && had.edits === world.grid.edits) return had;
  if (had) {
    had.edits = world.grid.edits;
    const R = world.layers.roadClass, old = had.built.roads;
    let same = had.built.buildings === world.buildings.length;
    for (let i = 0; same && i < R.length; i++) if (R[i] !== old[i]) same = false;
    if (same) {
      // Only what stands beside the roads changed: once in a while is enough.
      if (tick < had.tick || tick - had.tick >= 40) { liven(world, had); had.tick = tick; }
      return had;
    }
  }
  const p = build(world);
  liven(world, p); p.tick = tick;
  known.set(world, p);
  return p;
}

function liveliness(world: World, i: number): number {
  const L = world.layers, b = L.building[i];
  if (L.abandoned[i] !== 0) return 0.01;
  if (b !== BUILDING_NONE) return isFreewayPieceKind(b) ? 0 : 0.42;
  const dev = L.devLevel[i];
  if (dev === 0) return 0.01;
  switch (L.zone[i]) {
    case ZONE_C: return 0.34 + dev * 0.2;
    case ZONE_R: return 0.05 + dev * 0.075;
    case ZONE_I: return 0.1;
    default: return 0.01;
  }
}

function build(world: World): Pavements {
  const { width: W, height: H } = world.grid, R = world.layers.roadClass, T = world.layers.terrain;
  const cls = new Map<number, number>(), arms = new Map<number, readonly number[]>(), junctions: number[] = [];
  for (let i = 0; i < W * H; i++) if (R[i] !== ROAD_NONE) { const x = i % W, y = (i - x) / W; cls.set(i, drawnRoadAt(world, x, y)); arms.set(i, drawnRoadsAround(world, x, y).slice()); }
  const tileAt = (x: number, y: number): number => (x < 0 || y < 0 || x >= W || y >= H ? -1 : y * W + x);
  // A stretch is named by its tile and the arm it comes in by: it keeps to that arm's clockwise side and leaves by the next arm.
  interface Raw { pts: number[]; next: number; beside: number[]; fixed: number; tile: number }
  const raw = new Map<number, Raw>();
  for (const [i, c] of cls) {
    const a = arms.get(i)!, x = i % W, y = (i - x) / W, cx = x + 0.5, cy = y + 0.5;
    const has = [0, 1, 2, 3].filter((k) => a[k] !== ROAD_NONE);
    for (const k of has) {
      let n = (k + 1) % 4, quarter = 1;
      while (a[n] === ROAD_NONE) { n = (n + 1) % 4; quarter++; }
      const pk = pavementOf(Math.min(c, a[k])), pn = pavementOf(Math.min(c, a[n])), pts: number[] = [];
      const sk = (k + 1) % 4, sn = (n + 3) % 4;   // the side of arm k we walk on, and of arm n
      const bend = (s: number, ps: number, e: number, pe: number): void => {
        for (const [cs, ce] of [[0, 0.24], [0.07, 0.07], [0.24, 0]]) pts.push(cx + DX[s] * (ps - cs) + DX[e] * (pe - ce), cy + DY[s] * (ps - cs) + DY[e] * (pe - ce));
      };
      pts.push(cx + DX[k] * 0.5 + DX[sk] * pk, cy + DY[k] * 0.5 + DY[sk] * pk);
      if (quarter === 1) pts.push(cx + DX[k] * pn + DX[sk] * pk, cy + DY[k] * pn + DY[sk] * pk);
      // Round the outside of a bend, and of a dead end, whose corners are rounded.
      else if (quarter === 3) bend(sk, pk, sn, pn);
      else if (quarter === 4) { const back = (k + 2) % 4; bend(sk, pk, back, pk); bend(back, pk, (k + 3) % 4, pk); }
      pts.push(cx + DX[n] * 0.5 + DX[sn] * pn, cy + DY[n] * 0.5 + DY[sn] * pn);
      const beside: number[] = [];
      if (quarter === 1) beside.push(tileAt(x + DX[k] + DX[n], y + DY[k] + DY[n]));
      else for (let q = 1; q < quarter; q++) beside.push(tileAt(x + DX[(k + q) % 4], y + DY[(k + q) % 4]));
      // No pavement along a highway, and nobody lingers on a bridge.
      const fixed = c === ROAD_HIGHWAY || a[k] === ROAD_HIGHWAY || a[n] === ROAD_HIGHWAY ? 0 : T[i] === TERRAIN_WATER ? 0.1 : -1;
      const X = x + DX[n], Y = y + DY[n];
      raw.set(i * 4 + k, { pts, next: X < 0 || Y < 0 || X >= W || Y >= H || R[Y * W + X] === ROAD_NONE ? -1 : (Y * W + X) * 4 + (n + 2) % 4, beside, fixed, tile: i });
    }
    if (c !== ROAD_HIGHWAY && T[i] !== TERRAIN_WATER && has.length >= 3) junctions.push(i);
  }
  const at = new Map<number, Stretch[]>(), loops: number[] = [], runs: Built['runs'] = [], done = new Set<number>();
  const into = new Set<number>();
  for (const r of raw.values()) into.add(r.next);
  const follow = (start: number): void => {
    const run: Raw[] = [];
    let e = start;
    while (e >= 0 && !done.has(e)) { const r = raw.get(e); if (!r) break; done.add(e); run.push(r); e = r.next; }
    const n = run.length, closed = e === start;
    if (n === 0) return;
    let from = 0;
    const pieces: Piece[] = [];
    for (const { pts, beside, fixed, tile } of run) {
      let len = 0;
      for (let q = 2; q < pts.length; q += 2) len += Math.hypot(pts[q] - pts[q - 2], pts[q + 1] - pts[q - 1]);
      const stretch: Stretch = { loop: loops.length, from, len, pts, busy0: 0, busy1: 0 };
      if (fixed !== 0) { const l = at.get(tile); if (l) l.push(stretch); else at.set(tile, [stretch]); }
      pieces.push({ beside, fixed, busy: 0, stretch });
      from += len;
    }
    loops.push(from); runs.push({ closed, pieces });
  };
  for (const e of raw.keys()) if (!into.has(e)) follow(e);
  for (const e of raw.keys()) if (!done.has(e)) follow(e);

  return { at, loops, zebras: new Map(), stops: new Map(), edits: world.grid.edits, tick: 0, built: { runs, cls, junctions, roads: R.slice() as Uint8Array, buildings: world.buildings.length } };
}

/** How busy each stretch is now, and which junctions have a crossing in use. */
function liven(world: World, p: Pavements): void {
  const { width: W, height: H } = world.grid, R = world.layers.roadClass, { cls, junctions, runs } = p.built;
  const around = (i: number): number => (i < 0 ? 0 : R[i] !== ROAD_NONE ? 0.01 : liveliness(world, i));
  for (const { closed, pieces } of runs) {
    const n = pieces.length;
    for (const q of pieces) { q.busy = q.fixed; if (q.fixed < 0) { q.busy = 0.001; for (const i of q.beside) q.busy = Math.max(q.busy, around(i)); } }
    const get = (k: number): number => (closed ? pieces[(k + n) % n].busy : k < 0 || k >= n ? 0 : pieces[k].busy);
    const soft = pieces.map((q, k) => (q.busy === 0 ? 0 : (get(k - 1) + get(k) * 2 + get(k + 1)) / 4));
    const S = (k: number): number => (closed ? soft[(k + n) % n] : k < 0 || k >= n ? 0 : soft[k]);
    const edge = (a: number, b: number): number => (a === 0 || b === 0 ? 0 : (a + b) / 2);
    for (let k = 0; k < n; k++) { const s = pieces[k].stretch; s.busy0 = edge(S(k - 1), S(k)); s.busy1 = edge(S(k), S(k + 1)); }
  }
  // Zebras: the liveliest junctions on straight roads, well apart along each road, so the queues never meet. One in use
  // stays while its corner is lively, so cars never jump.
  const had = p.zebras, offers: { v: number; i: number; axis: number }[] = [];
  p.zebras = new Map(); p.stops = new Map();
  for (const i of junctions) {
    const x = i % W, y = (i - x) / W;
    let v = 0;
    for (const [dx, dy] of [[1, 1], [1, -1], [-1, 1], [-1, -1]]) if (x + dx >= 0 && y + dy >= 0 && x + dx < W && y + dy < H) v += around((y + dy) * W + x + dx);
    if (v < 0.7) continue;
    for (const axis of [0, 1]) offers.push({ v: v + hash01(i * 2 + axis) * 0.1 + (had.get(i)?.axis === axis ? 10 : 0), i, axis });
  }
  offers.sort((a, b) => b.v - a.v);
  for (const o of offers) {
    const c = cls.get(o.i)!, d = o.axis === 0 ? 1 : W, window = ROAD_WIDTH[c] / CROSS_SPEED + 0.6, reach = Math.ceil(window * trafficSpeed(c, 0) * 2.25) + 1;
    let ok = !p.zebras.has(o.i);
    for (let k = -reach; ok && k <= reach; k++) { const j = o.i + d * k; if (cls.get(j) !== c || p.stops.has(j * 2 + o.axis) || (o.axis === 0 && Math.floor(j / W) !== Math.floor(o.i / W))) ok = false; }
    if (!ok) continue;
    const x = o.i % W, z: Zebra = { x, y: (o.i - x) / W, axis: o.axis, cls: c, arms: o.axis === 0 ? [1, 3] : [0, 2], seed: o.i, busy: Math.min(1, (o.v % 10) / 2.2), window };
    p.zebras.set(o.i, z);
    for (let k = -reach; k <= reach; k++) p.stops.set((o.i + d * k) * 2 + o.axis, z);
  }
}

/** Seconds since people last had the crossing (it is theirs for `window` seconds), and which turn this is. */
export function zebraTurn(z: Zebra, time: number): { since: number; lap: number } {
  const t = time / CYCLE + hash01(z.seed + 17), lap = Math.floor(t);
  return { since: (t - lap) * CYCLE, lap };
}
