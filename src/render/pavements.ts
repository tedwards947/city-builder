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
export interface Pavements { at: Map<number, Stretch[]>; loops: number[]; zebras: Map<number, Zebra>; stops: Map<number, Zebra>; edits: number; tick: number }

/** People cross every CYCLE seconds. */
export const CYCLE = 17;
/** How fast people cross, in tiles a second. */
export const CROSS_SPEED = 0.2;

const known = new WeakMap<World, Pavements>();
export function pavements(world: World, tick: number): Pavements {
  const had = known.get(world);
  if (had && had.edits === world.grid.edits) return had;
  // While the city only grows by itself, once in a while is enough.
  if (had && tick >= had.tick && tick - had.tick < 40) return had;
  const p = work(world); p.tick = tick;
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

function work(world: World): Pavements {
  const { width: W, height: H } = world.grid, R = world.layers.roadClass, T = world.layers.terrain;
  const cls = new Map<number, number>(), arms = new Map<number, readonly number[]>();
  for (let i = 0; i < W * H; i++) if (R[i] !== ROAD_NONE) { const x = i % W, y = (i - x) / W; cls.set(i, drawnRoadAt(world, x, y)); arms.set(i, drawnRoadsAround(world, x, y).slice()); }
  const around = (x: number, y: number): number => {
    let v = 0;
    if (x < 0 || y < 0 || x >= W || y >= H) return 0;
    const i = y * W + x;
    if (R[i] !== ROAD_NONE) return 0.01;
    v = liveliness(world, i);
    return v;
  };
  // A stretch is named by its tile and the arm it comes in by: it keeps to that arm's clockwise side and leaves by the next arm.
  interface Raw { pts: number[]; next: number; busy: number; tile: number }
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
      let busy = 0;
      if (quarter === 1) busy = around(x + DX[k] + DX[n], y + DY[k] + DY[n]);
      else for (let q = 1; q < quarter; q++) busy = Math.max(busy, around(x + DX[(k + q) % 4], y + DY[(k + q) % 4]));
      // No pavement along a highway, and nobody lingers on a bridge.
      if (c === ROAD_HIGHWAY || a[k] === ROAD_HIGHWAY || a[n] === ROAD_HIGHWAY) busy = 0; else if (T[i] === TERRAIN_WATER) busy = 0.1;
      const X = x + DX[n], Y = y + DY[n];
      raw.set(i * 4 + k, { pts, next: X < 0 || Y < 0 || X >= W || Y >= H || R[Y * W + X] === ROAD_NONE ? -1 : (Y * W + X) * 4 + (n + 2) % 4, busy, tile: i });
    }
  }
  const at = new Map<number, Stretch[]>(), loops: number[] = [], done = new Set<number>();
  const into = new Set<number>();
  for (const r of raw.values()) into.add(r.next);
  const follow = (start: number): void => {
    const run: Raw[] = [];
    let e = start;
    while (e >= 0 && !done.has(e)) { const r = raw.get(e); if (!r) break; done.add(e); run.push(r); e = r.next; }
    const n = run.length, closed = e === start;
    if (n === 0) return;
    const get = (k: number): number => (closed ? run[(k + n) % n].busy : k < 0 || k >= n ? 0 : run[k].busy);
    const soft = run.map((_, k) => (run[k].busy === 0 ? 0 : (get(k - 1) + get(k) * 2 + get(k + 1)) / 4));
    const S = (k: number): number => (closed ? soft[(k + n) % n] : k < 0 || k >= n ? 0 : soft[k]);
    let from = 0;
    const id = loops.length;
    for (let k = 0; k < n; k++) {
      const p = run[k].pts;
      let len = 0;
      for (let q = 2; q < p.length; q += 2) len += Math.hypot(p[q] - p[q - 2], p[q + 1] - p[q - 1]);
      const edge = (a: number, b: number): number => (a === 0 || b === 0 ? 0 : (a + b) / 2);
      const s: Stretch = { loop: id, from, len, pts: p, busy0: edge(S(k - 1), S(k)), busy1: edge(S(k), S(k + 1)) };
      if (s.busy0 + s.busy1 > 0) { const l = at.get(run[k].tile); if (l) l.push(s); else at.set(run[k].tile, [s]); }
      from += len;
    }
    loops.push(from);
  };
  for (const e of raw.keys()) if (!into.has(e)) follow(e);
  for (const e of raw.keys()) if (!done.has(e)) follow(e);

  // Zebras: the liveliest junctions on straight roads, well apart along each road, so the queues never meet.
  const zebras = new Map<number, Zebra>(), stops = new Map<number, Zebra>(), offers: { v: number; i: number; axis: number }[] = [];
  for (const [i, c] of cls) {
    const a = arms.get(i)!, x = i % W, y = (i - x) / W;
    if (c === ROAD_HIGHWAY || T[i] === TERRAIN_WATER || a.filter((v) => v !== ROAD_NONE).length < 3) continue;
    let v = 0;
    for (const [dx, dy] of [[1, 1], [1, -1], [-1, 1], [-1, -1]]) v += around(x + dx, y + dy);
    if (v < 0.7) continue;
    for (const axis of [0, 1]) offers.push({ v: v + hash01(i * 2 + axis) * 0.1, i, axis });
  }
  offers.sort((p, q) => q.v - p.v);
  for (const o of offers) {
    const c = cls.get(o.i)!, d = o.axis === 0 ? 1 : W, window = ROAD_WIDTH[c] / CROSS_SPEED + 0.6, reach = Math.ceil(window * trafficSpeed(c, 0) * 2.25) + 1;
    let ok = !zebras.has(o.i);
    for (let k = -reach; ok && k <= reach; k++) { const j = o.i + d * k; if (cls.get(j) !== c || stops.has(j * 2 + o.axis) || Math.floor(j / W) !== Math.floor(o.i / W) && o.axis === 0) ok = false; }
    if (!ok) continue;
    const x = o.i % W, z: Zebra = { x, y: (o.i - x) / W, axis: o.axis, cls: c, arms: o.axis === 0 ? [1, 3] : [0, 2], seed: o.i, busy: Math.min(1, o.v / 2.2), window };
    zebras.set(o.i, z);
    for (let k = -reach; k <= reach; k++) stops.set((o.i + d * k) * 2 + o.axis, z);
  }
  return { at, loops, zebras, stops, edits: world.grid.edits, tick: 0 };
}

/** Seconds since people last had the crossing (it is theirs for `window` seconds), and which turn this is. */
export function zebraTurn(z: Zebra, time: number): { since: number; lap: number } {
  const t = time / CYCLE + hash01(z.seed + 17), lap = Math.floor(t);
  return { since: (t - lap) * CYCLE, lap };
}
