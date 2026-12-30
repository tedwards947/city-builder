// What glows at night: windows, street lamps and the light they throw. Drawn after the night's shade over the map
// (render/nightShade.ts) and before pins, badges, previews and guides; called only when `dark` > 0.
//
// Two pictures per 16×16 chunk, neither of them part of the map's own cached chunks:
//   windows  at the map's size. Each light has a second it goes on and one it goes off (nightClock.ts), so as time passes
//            only the ones that change are painted or rubbed out: nothing is redrawn whole through a sunset.
//   ground   pools of light, soft, so eight pixels a tile will do; added over the map, brighter as it gets dark.
// By day (sleep) it holds nothing and does nothing.

import type { World } from '../sim/World';
import type { Camera, TileBounds } from './Camera';
import { CHUNK_SIZE } from '../sim/Grid';
import { isLargeBuilding } from '../sim/buildingShapes';
import { TILE_SIZE } from './Projection';
import { CLAY_SPRITE_DATA } from './clay/claySpriteData';
import { clayArtEpoch, noteSprites } from './clay/ClaySprites';
import { shapeBox } from './clay/bigBuildings';
import { nightDesign, TONES } from './clay/nightDesigns';
import { chunkLights, lightsSignature, type ChunkLights, type Placed } from './nightChunk';
import { eveningTime } from './nightClock';
import { noteSettling } from './frameReport';

const PLOT_ASPECT = 0.905;
/** Window pictures are made no larger than this (px a tile), and stretched beyond it. */
const MAX_TILE = 48;
/** Ground light, px a tile. */
const GROUND_TILE = 8;
/** Time for making pictures, ms a frame. */
const BUDGET_MS = 1.2;
/** Seconds between a chunk's changes; chunks take turns. */
const STEP = 1.5;
/** Chunks kept that are off screen. */
const KEEP = 120;

interface Chunk {
  lights: ChunkLights | null; stale: boolean; sig: number;
  windows: HTMLCanvasElement | null; ts: number; at: number; lit: number;
  ground: HTMLCanvasElement | null; groundStale: boolean;
  seen: number;
}

let glow: { warm: HTMLCanvasElement; cool: HTMLCanvasElement } | null = null;
function glows(): NonNullable<typeof glow> {
  if (glow) return glow;
  const make = (rgb: string): HTMLCanvasElement => {
    const c = document.createElement('canvas'); c.width = c.height = 64;
    const x = c.getContext('2d')!, g = x.createRadialGradient(32, 32, 0, 32, 32, 32);
    for (const [at, a] of [[0, 0.62], [0.25, 0.42], [0.55, 0.15], [0.8, 0.035], [1, 0]]) g.addColorStop(at, `rgba(${rgb},${a})`);
    x.fillStyle = g; x.fillRect(0, 0, 64, 64);
    return c;
  };
  return (glow = { warm: make('255,186,104'), cool: make('214,214,226') });
}

export class NightLights {
  private world: World | null = null;
  private readonly chunks = new Map<number, Chunk>();
  /** Big buildings by anchor: where each put its sprite when last drawn, and the kind and art it was then. */
  private readonly big = new Map<number, { key: number; placed: Placed | null }>();
  private epoch = -1;
  private low = false;
  private frame = 0;
  private looked = 0;

  /** Daylight: let everything go. */
  sleep(): void {
    if (this.world === null) return;
    this.world = null;
    for (const c of this.chunks.values()) free(c);
    this.chunks.clear(); this.big.clear();
  }

  /** What stands in chunk `id` was drawn again: its lights may have changed. */
  markStale(id: number): void { const c = this.chunks.get(id); if (c) c.stale = true; }

  /** Around the drawing of a big building, at night only: learns where its picture goes. Null when that is known. */
  learn(world: World, anchor: number, kind: number, sx: number, sy: number, ts: number): (() => void) | null {
    const key = kind * 65536 + (clayArtEpoch() & 65535);
    if (this.world !== world || this.big.get(anchor)?.key === key) return null;
    const W = world.grid.width, ax = anchor % W, ay = (anchor - ax) / W, box = shapeBox(kind, world.buildingRotAt(anchor));
    let placed: Placed | null = null;
    noteSprites((id, x, y, tile) => {
      if (!placed && nightDesign(id)) placed = { id, x: ax + (x - sx) / ts, y: ay + (y - sy) / ts, side: tile / ts, at: anchor + box.drawDx + box.drawDy * W, seed: anchor, whole: false, dark: world.layers.abandoned[anchor] !== 0 };
    });
    return () => {
      noteSprites(null);
      this.big.set(anchor, { key, placed });
      const cols = world.grid.chunkCols;
      for (let cy = ((ay + box.minY - 5) / CHUNK_SIZE) | 0; cy <= (ay + box.maxY + 2) / CHUNK_SIZE; cy++) for (let cx = ((ax + box.minX - 3) / CHUNK_SIZE) | 0; cx <= (ax + box.maxX + 3) / CHUNK_SIZE; cx++) this.markStale(cy * cols + cx);
    };
  }

  draw(ctx: CanvasRenderingContext2D, world: World, camera: Camera, bounds: TileBounds, dark: number, low: boolean): void {
    const e = eveningTime();
    if (e < 0) return;
    if (this.world !== world) { this.sleep(); this.world = world; }
    const epoch = clayArtEpoch();
    if (epoch !== this.epoch || low !== this.low) { this.epoch = epoch; this.low = low; for (const c of this.chunks.values()) c.stale = true; }
    const ts = TILE_SIZE * camera.zoom, size = Math.min(ts, MAX_TILE), cols = world.grid.chunkCols, start = performance.now(), frame = ++this.frame;
    const cx0 = (bounds.x0 / CHUNK_SIZE) | 0, cy0 = (bounds.y0 / CHUNK_SIZE) | 0, cx1 = Math.min(cols - 1, (bounds.x1 / CHUNK_SIZE) | 0), cy1 = Math.min(world.grid.chunkRows - 1, (bounds.y1 / CHUNK_SIZE) | 0);
    const inView: [number, number, Chunk][] = [];
    for (let cy = cy0; cy <= cy1; cy++) for (let cx = cx0; cx <= cx1; cx++) {
      const id = cy * cols + cx;
      let c = this.chunks.get(id);
      if (!c) { c = { lights: null, stale: true, sig: 0, windows: null, ts: 0, at: -1, lit: 0, ground: null, groundStale: true, seen: 0 }; this.chunks.set(id, c); }
      c.seen = frame;
      inView.push([cx, cy, c]);
    }
    // A road, a fire or a power cut marks nothing here: look at one chunk a frame, in turn.
    if (inView.length) { const [cx, cy, c] = inView[this.looked++ % inView.length]; if (c.lights && !c.stale && lightsSignature(world, cx, cy) !== c.sig) c.stale = true; }

    let late = false;
    for (const [cx, cy, c] of inView) {
      const id = cy * cols + cx, spent = performance.now() - start > BUDGET_MS;
      if (c.stale && !spent) {
        c.lights = chunkLights(world, cx, cy, this.bigNear(cx, cy), low);
        c.sig = lightsSignature(world, cx, cy);
        c.stale = false; c.ts = 0; c.groundStale = true;
      } else if (c.stale) late = true;
      if (!c.lights) continue;
      if (c.groundStale) { if (spent) late = true; else { paintGround(c); c.groundStale = false; } }
      const due = Math.floor((e + (id * 0.618 % 1) * STEP) / STEP) * STEP;
      if (c.ts !== size) { if (spent && c.windows) late = true; else if (spent) late = true; else paintWindows(c, size, due, true); }
      else if (c.at !== due) paintWindows(c, size, due, due < c.at || due - c.at > 12);
    }
    if (late) noteSettling();

    const smooth = ctx.imageSmoothingEnabled, op = ctx.globalCompositeOperation, alpha = ctx.globalAlpha, side = CHUNK_SIZE * ts;
    ctx.imageSmoothingEnabled = true;
    const strength = Math.max(0, Math.min(1, (dark - 0.35) / 0.55));
    if (strength > 0) {
      ctx.globalCompositeOperation = 'lighter';
      ctx.globalAlpha = strength;
      for (const [cx, cy, c] of inView) if (c.ground) ctx.drawImage(c.ground, 1, 1, CHUNK_SIZE * GROUND_TILE, CHUNK_SIZE * GROUND_TILE, camera.worldToScreenX(cx * CHUNK_SIZE * TILE_SIZE), camera.worldToScreenY(cy * CHUNK_SIZE * TILE_SIZE), side, side);
      ctx.globalCompositeOperation = op;
      ctx.globalAlpha = alpha;
    }
    for (const [cx, cy, c] of inView) {
      if (!c.windows || c.lit <= 0) continue;
      const x = Math.floor(camera.worldToScreenX(cx * CHUNK_SIZE * TILE_SIZE)), y = Math.floor(camera.worldToScreenY(cy * CHUNK_SIZE * TILE_SIZE)), k = ts / c.ts;
      ctx.imageSmoothingEnabled = k !== 1;
      ctx.drawImage(c.windows, x, y, c.windows.width * k, c.windows.height * k);
    }
    ctx.imageSmoothingEnabled = smooth;

    if (this.chunks.size > inView.length + KEEP) for (const [id, c] of this.chunks) {   // the longest kept first
      if (c.seen === frame) continue;
      free(c); this.chunks.delete(id);
      if (this.chunks.size <= inView.length + KEEP) break;
    }
  }

  private bigNear(cx: number, cy: number): Placed[] {
    const out: Placed[] = [], world = this.world!, x = cx * CHUNK_SIZE, y = cy * CHUNK_SIZE;
    for (const b of world.buildings) {
      if (!isLargeBuilding(b.kind) || b.tx > x + 32 || b.tx < x - 16 || b.ty > y + 32 || b.ty < y - 16) continue;
      const p = this.big.get(b.ty * world.grid.width + b.tx)?.placed;
      if (p && p.x < x + CHUNK_SIZE + 2 && p.x + p.side > x - 2 && p.y + p.side > y - 1 && p.y - 5 < y + CHUNK_SIZE + 6) out.push(p);
    }
    return out;
  }
}

function free(c: Chunk): void { for (const k of [c.windows, c.ground]) if (k) k.width = k.height = 0; }

function paintGround(c: Chunk): void {
  const T = GROUND_TILE, n = CHUNK_SIZE * T + 2, canvas = (c.ground ??= document.createElement('canvas'));
  canvas.width = n; canvas.height = n;
  const x = canvas.getContext('2d')!, g = glows();
  x.translate(1, 1);
  for (const p of c.lights!.ground) {
    if ('rx' in p) {
      x.globalCompositeOperation = 'lighter';
      x.globalAlpha = p.strength;
      x.drawImage(p.cool ? g.cool : g.warm, (p.x - p.rx) * T, (p.y - p.ry) * T, p.rx * 2 * T, p.ry * 2 * T);
    } else {
      x.globalCompositeOperation = 'destination-out';
      x.globalAlpha = 0.85;
      x.fillRect(p.x0 * T, p.top * T, (p.x1 - p.x0) * T, (p.bottom - p.top) * T);
    }
  }
}

/** Brings the chunk's windows to second `to`: only what changed since, or all of them (`whole`). */
function paintWindows(c: Chunk, ts: number, to: number, whole: boolean): void {
  const l = c.lights!, n = l.item.length;
  const canvas = (c.windows ??= document.createElement('canvas')), px = Math.ceil(CHUNK_SIZE * ts) + 1;
  const x = canvas.getContext('2d')!;
  if (canvas.width !== px) { canvas.width = canvas.height = px; whole = true; }
  else if (whole) x.clearRect(0, 0, px, px);
  if (whole) c.lit = 0;
  const from = whole ? -1 : c.at;
  c.at = to; c.ts = ts;
  const org = l.items.length ? originOf(l, ts) : null;
  let tone = -1;
  for (let q = 0; q < n; q++) {
    const was = from >= l.on[q] && from < l.off[q], is = to >= l.on[q] && to < l.off[q];
    if (was === is) continue;
    c.lit += is ? 1 : -1;
    if (is && l.tone[q] !== tone) { tone = l.tone[q]; x.fillStyle = TONES[tone]; }
    if (l.item[q] < 0) {
      if (ts < 8) continue;
      const r = Math.max(1, Math.round(ts * 0.07)), a = Math.round(l.lamps[l.pane[q] * 2] * ts - r / 2), b = Math.round(l.lamps[l.pane[q] * 2 + 1] * ts - r / 2);
      if (is) x.fillRect(a, b, r, r); else x.clearRect(a, b, r, r);
      continue;
    }
    const o = l.item[q] * 4, L = org![o], T = org![o + 1], kx = org![o + 2], ky = org![o + 3], panes = nightDesign(l.items[l.item[q]].id)!.panes[l.pane[q]];
    const [, , w0, h0] = panes[0], area = w0 * kx * h0 * ky;
    // Far out a window is a fraction of a pixel: that share of them shows, a pixel each.
    if (area < 0.8 && l.draw[q] > area * 380) continue;
    for (const [a, b, w, h] of panes) {
      const xa = Math.round(L + a * kx), ya = Math.round(T + b * ky), xb = Math.max(xa + 1, Math.round(L + (a + w) * kx)), yb = Math.max(ya + 1, Math.round(T + (b + h) * ky));
      if (is) x.fillRect(xa, ya, xb - xa, yb - ya); else x.clearRect(xa, ya, xb - xa, yb - ya);
      if (area < 0.8) break;
    }
  }
}

/** Per item: its sprite's left and top on the chunk's picture and its pixels per sprite pixel, exactly as drawClaySprite places it. */
function originOf(l: ChunkLights, ts: number): Float64Array {
  const out = new Float64Array(l.items.length * 4);
  l.items.forEach((p, i) => {
    const m = CLAY_SPRITE_DATA[p.id], plot = m.right - m.left + 1, tile = p.whole ? Math.ceil(ts) : p.side * ts, kx = tile / plot, ky = kx / PLOT_ASPECT;
    out[i * 4] = Math.floor((p.x - l.ox) * ts) - Math.round(m.left * kx);
    out[i * 4 + 1] = Math.floor((p.y - l.oy) * ts) - Math.round((m.bottom + 1 - plot * PLOT_ASPECT) * ky);
    out[i * 4 + 2] = kx; out[i * 4 + 3] = ky;
  });
  return out;
}
