// The city's lights at their cheapest, for far zooms while the map moves: one pixel a tile, by what stands there, with no
// list of windows and no sprites looked up. It fills a place just come into view until the map stops and its own lights
// are made (render/nightLights.ts), and is as bright as those are on average, tile for tile.

import type { World } from '../sim/World';
import { ROAD_NONE, ZONE_NONE, ZONE_R, ZONE_C, BUILDING_NONE } from '../sim/constants';

/** Tiles a side of one picture. */
export const AREA = 64;
/** Pictures kept. */
const KEEP = 60;
/** The city changes: a picture this old is made again when there is nothing else to do, ms. */
const OLD_MS = 12000;

/** What a tile can be. */
export const KINDS = ['none', 'road', 'lamp', 'home', 'tower', 'shop', 'offices', 'civic'] as const;
type Colors = Record<(typeof KINDS)[number], readonly [number, number, number]>;
/** What each adds to the picture, red, green and blue of 255: measured from the real lights, averaged over such tiles of golden-1 and a 150k city, at zoom 0.75 and at 0.4 (the street lamps fade back, the buildings glow). */
const NEAR: Colors = { none: [0, 0, 0], road: [6, 3.7, 1.5], lamp: [46, 28, 12], home: [19, 12, 4.6], tower: [25, 16, 6], shop: [58, 38, 14], offices: [33, 24, 14], civic: [6, 4, 1.7] };
const FAR: Colors = { none: [0, 0, 0], road: [3, 2, 1], lamp: [14, 9, 4], home: [29, 18, 7], tower: [46, 29, 11], shop: [86, 56, 21], offices: [62, 47, 30], civic: [7, 5, 2] };
/** Below this size, px a tile, the far one. */
const FAR_FROM = 9;
const table = (of: Colors): number[][] => KINDS.map((k) => { const [r, g, b] = of[k], a = Math.max(r, g, b, 1); return [r * 255 / a, g * 255 / a, b * 255 / a, a]; });
const TABLES = [table(NEAR), table(FAR)];

/** Which of KINDS tile `i` is, by number. */
export function kindAt(world: World, tx: number, ty: number): number {
  const { width: W, height: H } = world.grid, L = world.layers;
  if (tx < 0 || ty < 0 || tx >= W || ty >= H) return 0;
  const i = ty * W + tx;
  if (L.roadClass[i] !== ROAD_NONE) {
    const ns = (ty > 0 && L.roadClass[i - W] !== ROAD_NONE) || (ty < H - 1 && L.roadClass[i + W] !== ROAD_NONE), ew = (tx > 0 && L.roadClass[i - 1] !== ROAD_NONE) || (tx < W - 1 && L.roadClass[i + 1] !== ROAD_NONE);
    return (ns && ew) || (ew ? tx : ty) % 2 !== 0 ? 1 : 2;
  }
  if (L.building[i] !== BUILDING_NONE) return 7;
  if (L.zone[i] === ZONE_NONE || L.devLevel[i] === 0 || L.power[i] === 0 || L.abandoned[i] !== 0) return 0;
  const big = L.lot[i] !== 0;
  return L.zone[i] === ZONE_R ? (big ? 4 : 3) : L.zone[i] === ZONE_C ? (big ? 6 : 5) : 0;
}

interface Area { canvas: HTMLCanvasElement; made: number; seen: number }

export class CoarseLights {
  private readonly areas = new Map<number, Area>();
  private frame = 0;
  /** Which look the pictures have: 0 near, 1 far. */
  private look = 0;

  free(): void { for (const a of this.areas.values()) a.canvas.width = a.canvas.height = 0; this.areas.clear(); }

  /** Makes one picture at most: the first missing in the view (tiles x0..x1, y0..y1), then around it, then (`idle`) one that is old. True if some in view is still missing. */
  prepare(world: World, x0: number, y0: number, x1: number, y1: number, ts: number, now: number, idle: boolean): boolean {
    this.look = ts < FAR_FROM ? 1 : 0;
    const a = Math.floor(x0 / AREA), b = Math.floor(y0 / AREA), c = Math.floor(x1 / AREA), d = Math.floor(y1 / AREA), f = ++this.frame;
    const cols = Math.ceil(world.grid.width / AREA), rows = Math.ceil(world.grid.height / AREA);
    let todo = -1, inView = false, missing = 0, old = -1;
    for (let row = Math.max(0, b - 1); row <= Math.min(rows - 1, d + 1); row++) for (let col = Math.max(0, a - 1); col <= Math.min(cols - 1, c + 1); col++) {
      const key = this.key(col, row), had = this.areas.get(key), seen = row >= b && row <= d && col >= a && col <= c;
      if (had) { had.seen = f; if (now - had.made > OLD_MS) old = key; continue; }
      if (seen) missing++;
      if (todo < 0 || (seen && !inView)) { todo = key; inView = seen; }
    }
    if (todo < 0 && idle) todo = old;
    if (todo >= 0) { this.make(world, todo, now, f); if (inView) missing--; }
    if (this.areas.size > KEEP) for (const [key, v] of this.areas) if (v.seen !== f) { v.canvas.width = v.canvas.height = 0; this.areas.delete(key); break; }
    return missing > 0;
  }

  private key(col: number, row: number): number { return (row * 4096 + col) * 2 + this.look; }

  private make(world: World, key: number, now: number, frame: number): void {
    const had = this.areas.get(key), n = AREA + 2, at = key >> 1, x0 = (at % 4096) * AREA - 1, y0 = Math.floor(at / 4096) * AREA - 1, colors = TABLES[key & 1];
    const canvas = had?.canvas ?? document.createElement('canvas');
    if (!had) canvas.width = canvas.height = n;
    const x = canvas.getContext('2d');
    if (!x) return;
    const im = x.createImageData(n, n), px = im.data;
    // (With a rim of the tiles next door, so that stretched pictures meet without a seam.)
    for (let y = 0, q = 0; y < n; y++) for (let k = 0; k < n; k++, q += 4) {
      const t = colors[kindAt(world, x0 + k, y0 + y)];
      px[q] = t[0]; px[q + 1] = t[1]; px[q + 2] = t[2]; px[q + 3] = t[3];
    }
    x.putImageData(im, 0, 0);
    this.areas.set(key, { canvas, made: now, seen: frame });
  }

  /** Lays tiles (tx, ty) to (tx + n, ty + n), all in one area, at (sx, sy), `ts` px a tile. */
  draw(ctx: CanvasRenderingContext2D, tx: number, ty: number, n: number, sx: number, sy: number, ts: number): void {
    const col = Math.floor(tx / AREA), row = Math.floor(ty / AREA), a = this.areas.get(this.key(col, row));
    if (a) ctx.drawImage(a.canvas, tx - col * AREA + 1, ty - row * AREA + 1, n, n, sx, sy, n * ts, n * ts);
  }
}
