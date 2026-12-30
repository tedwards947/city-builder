// Headlights and tail lights: one small baked picture a car, laid over the night's shade (render/nightLights.ts). The
// cars are noted as they are drawn, by day not at all.

import type { TrafficCar } from './clay/roads';
import { TRUCK_LEN } from './clay/roads';
import { CHUNK_SIZE } from '../sim/Grid';
import { FREEWAY_LIFT } from './freewayArt';
import type { ChunkLights } from './nightChunk';
import { ROOF_COLS } from './nightChunk';

/** Off unless the page is opened with `?headlights=1`, until all cars have lights or none do (owner: fading out in heavy traffic "looks broken"). */
export const CAR_LIGHTS_ON = typeof location !== 'undefined' && new URLSearchParams(location.search).get('headlights') === '1';
/** From this size on, px a tile; fully there a few px later. Smaller, a car is a few pixels and its lights none. */
export const CAR_LIGHTS_FROM = 20;
/** How far a beam reaches ahead of the car, and how wide it gets, in tiles. */
const BEAM = 0.42, WIDE = 0.3;
/** With more cars than this in view the lights fade, and with `NONE_AT` there are none: what they cost has a ceiling. */
export const FULL_TO = 400, NONE_AT = 700;
/** Pictures are made no larger than this (px a tile). */
const MAX_PX = 72;
/** Numbers kept per car: x, y (tiles), heading in radians, what it looks like, 1 on a deck. */
const N = 5;

/** Bumper to bumper, tiles. */
const lengthOf = (lorry: number): number => (lorry ? TRUCK_LEN : 0.27);

export class CarLights {
  private readonly list = new Float32Array(NONE_AT * N);
  count = 0;
  private atlas: { canvas: HTMLCanvasElement; px: number; cell: number } | null = null;

  /** One car, `x`, `y` in tiles on the map. */
  add(x: number, y: number, ang: number, lorry: boolean, braking: boolean, deck: boolean): void {
    if (this.count >= NONE_AT) return;
    const at = this.count++ * N, l = this.list;
    l[at] = x; l[at + 1] = y; l[at + 2] = ang; l[at + 3] = (lorry ? 2 : 0) + (braking ? 1 : 0); l[at + 4] = deck ? 1 : 0;
  }

  /** The first `count` cars of road tile (tx, ty). */
  addAll(tx: number, ty: number, cars: readonly TrafficCar[], count: number): void {
    for (let k = 0; k < count && this.count < NONE_AT; k++) { const c = cars[k]; this.add(tx + c.x, ty + c.y, Math.atan2(c.dy, c.dx), c.kind === 2, c.braking, false); }
  }

  free(): void { this.count = 0; if (this.atlas) { this.atlas.canvas.width = this.atlas.canvas.height = 0; this.atlas = null; } }

  /** Onto the map, whose corner is at (ox, oy). A car behind a roof shows no light. */
  draw(ctx: CanvasRenderingContext2D, ox: number, oy: number, ts: number, strength: number, lightsAt: (tx: number, ty: number) => ChunkLights | null | undefined): void {
    const alpha = strength * Math.min(1, (ts - CAR_LIGHTS_FROM) / 6) * Math.min(1, (NONE_AT - this.count) / (NONE_AT - FULL_TO));
    if (this.count === 0 || alpha <= 0) return;
    const at = ctx.getTransform(), px = Math.min(MAX_PX, Math.ceil(ts * at.a / 8) * 8);
    if (this.atlas?.px !== px) { this.free0(); this.atlas = bake(px); }
    const { canvas, cell } = this.atlas, k = ts / px, half = cell * k / 2, l = this.list, was = ctx.globalAlpha, op = ctx.globalCompositeOperation;
    ctx.globalCompositeOperation = 'lighter';
    ctx.globalAlpha = was * alpha;
    for (let q = 0, e = this.count * N; q < e; q += N) {
      const x = l[q], y = l[q + 1], ang = l[q + 2], look = l[q + 3], deck = l[q + 4] === 1;
      const tx = Math.floor(x), ty = Math.floor(deck ? y + FREEWAY_LIFT : y), c = lightsAt(tx, ty);
      if (!c) continue;
      const roof = (deck ? c.deckRoofs : c.roofs)[((ty - c.oy) * CHUNK_SIZE + tx - c.ox) * ROOF_COLS + Math.floor((x - tx) * ROOF_COLS)];
      if (y + 0.06 > roof) continue;
      const turn = ang / (Math.PI / 2), way = Math.round(turn);
      if (Math.abs(turn - way) < 0.02) {   // the four headings of the roads: baked, for turning the canvas costs more than drawing
        const h = (way + 4) & 3;
        // Only the strip with something on it: from the tail lights to the end of the beam.
        const tail = Math.floor(cell / 2 - ((look >> 1 ? TRUCK_LEN : 0.27) / 2 + 0.02) * px), side = Math.floor(cell / 2 - (WIDE / 2 + 0.01) * px);
        const u = h === 0 ? tail : h === 2 ? 0 : side, v = h === 1 ? tail : h === 3 ? 0 : side, long = cell - tail, wide = cell - 2 * side;
        const w = h & 1 ? wide : long, t = h & 1 ? long : wide;
        ctx.drawImage(canvas, h * cell + u, look * cell + v, w, t, ox + x * ts - half + u * k, oy + y * ts - half + v * k, w * k, t * k);
        continue;
      }
      const cos = Math.cos(ang), sin = Math.sin(ang);
      ctx.setTransform(at.a * cos, at.a * sin, -at.a * sin, at.a * cos, at.a * (ox + x * ts) + at.e, at.a * (oy + y * ts) + at.f);
      ctx.drawImage(canvas, 0, look * cell, cell, cell, -half, -half, cell * k, cell * k);
      ctx.setTransform(at);
    }
    ctx.globalAlpha = was; ctx.globalCompositeOperation = op;
  }

  private free0(): void { const n = this.count; this.free(); this.count = n; }
}

/** The four looks, one above another, each heading east, south, west and north, its car's middle in the middle. */
function bake(px: number): { canvas: HTMLCanvasElement; px: number; cell: number } {
  const cell = Math.ceil((TRUCK_LEN + 2 * BEAM) * px), canvas = document.createElement('canvas');
  canvas.width = canvas.height = cell * 4;
  const x = canvas.getContext('2d')!;
  for (let look = 0; look < 4; look++) for (let way = 0; way < 4; way++) {
    const lorry = look >> 1, half = lengthOf(lorry) / 2, wid = lorry ? 0.17 : 0.15;
    x.save();
    x.translate((way + 0.5) * cell, (look + 0.5) * cell); x.scale(px, px); x.rotate(way * Math.PI / 2);
    // The beam: one soft cone, wider and fainter as it goes.
    const g = x.createRadialGradient(half, 0, 0, half, 0, BEAM);
    g.addColorStop(0, 'rgba(255,226,170,0.42)'); g.addColorStop(0.4, 'rgba(255,214,150,0.18)'); g.addColorStop(1, 'rgba(255,205,140,0)');
    x.fillStyle = g;
    x.beginPath(); x.moveTo(half - 0.01, -wid * 0.42); x.lineTo(half + BEAM, -WIDE / 2); x.lineTo(half + BEAM, WIDE / 2); x.lineTo(half - 0.01, wid * 0.42); x.closePath(); x.fill();
    for (const s of [-1, 1]) {
      x.fillStyle = 'rgba(255,240,205,0.95)'; x.fillRect(half - 0.025, s * wid * 0.31 - 0.016, 0.026, 0.032);
      x.fillStyle = look & 1 ? 'rgba(255,60,40,0.95)' : 'rgba(200,34,24,0.7)'; x.fillRect(-half, s * wid * 0.31 - 0.016, 0.022, 0.032);
    }
    x.restore();
  }
  return { canvas, px, cell };
}
