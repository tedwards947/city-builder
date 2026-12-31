// Headlights and tail lights: one small baked picture a car, laid over the night's shade (render/nightLights.ts). The
// cars are noted as they are drawn, by day not at all.

import type { TrafficCar } from './clay/roads';
import { TRUCK_LEN } from './clay/roads';
import { CHUNK_SIZE } from '../sim/Grid';
import { FREEWAY_LIFT } from './freewayArt';
import type { ChunkLights } from './nightChunk';
import { ROOF_COLS } from './nightChunk';

/** On; `?headlights=0` on the page address turns them off. They only show where night does (?debug=true). */
export const CAR_LIGHTS_ON = typeof location !== 'undefined' && new URLSearchParams(location.search).get('headlights') !== '0';
/** From this size on, px a tile, and fully there from the second on: the zoom alone decides, so every car has its lights or none has (owner, 2026-12-30). Smaller, a car is a few pixels and its lights none. */
export const CAR_LIGHTS_FROM = 30, CAR_LIGHTS_FULL = 42;
/** How far a beam reaches ahead of the car, and how wide it gets, in tiles. */
const BEAM = 0.42, WIDE = 0.3;
/** Pictures are made no larger than this (px a tile). */
const MAX_PX = 72;
/** Numbers kept per car: x, y (tiles), heading in radians, what it looks like, 1 on a deck. */
const N = 5;
/** Looks: a lorry, and a car in a jam. That one has its lamps and brake lights but no beam: the car ahead is in the way. */
const LORRY = 1, JAM = 2, LOOKS = 4;

/** Bumper to bumper, tiles. */
const lengthOf = (lorry: number): number => (lorry ? TRUCK_LEN : 0.27);

/** Every light of one car is one small picture from one canvas, and nothing else changes between cars: the cheapest there is, so no car goes without. */
export class CarLights {
  private list = new Float32Array(1024 * N);
  count = 0;
  private atlas: Atlas | null = null;

  /** One car, `x`, `y` in tiles on the map. `jam`: its road is over capacity. */
  add(x: number, y: number, ang: number, lorry: boolean, jam: boolean, deck: boolean): void {
    const at = this.count++ * N;
    if (at + N > this.list.length) { const l = new Float32Array(this.list.length * 2); l.set(this.list); this.list = l; }
    const l = this.list;
    l[at] = x; l[at + 1] = y; l[at + 2] = ang; l[at + 3] = (lorry ? LORRY : 0) + (jam ? JAM : 0); l[at + 4] = deck ? 1 : 0;
  }

  /** The cars of road tile (tx, ty). `jam`: the road's, not the car's own `braking`, or a beam would blink as someone crosses in front of it. */
  addAll(tx: number, ty: number, cars: readonly TrafficCar[], count: number, jam: boolean): void {
    for (let k = 0; k < count; k++) { const c = cars[k]; this.add(tx + c.x, ty + c.y, Math.atan2(c.dy, c.dx), c.kind === 2, jam, false); }
  }

  free(): void { this.count = 0; if (this.atlas) { this.atlas.canvas.width = this.atlas.canvas.height = 0; this.atlas = null; } }

  /** Onto the map, whose corner is at (ox, oy), in a view `vw` × `vh`. A car behind a roof shows no light. */
  draw(ctx: CanvasRenderingContext2D, ox: number, oy: number, ts: number, strength: number, vw: number, vh: number, lightsAt: (tx: number, ty: number) => ChunkLights | null | undefined): void {
    const alpha = strength * Math.max(0, Math.min(1, (ts - CAR_LIGHTS_FROM) / (CAR_LIGHTS_FULL - CAR_LIGHTS_FROM)));
    if (this.count === 0 || alpha <= 0) return;
    const at = ctx.getTransform(), px = Math.min(MAX_PX, Math.ceil(ts * at.a / 8) * 8);
    if (this.atlas?.px !== px) { const n = this.count; this.free(); this.count = n; this.atlas = bake(px); }
    const { canvas, cell, part } = this.atlas!, k = ts / px, half = cell * k / 2, l = this.list, was = ctx.globalAlpha, op = ctx.globalCompositeOperation;
    // Tiles on screen, and a little more for what reaches in.
    const x0 = -ox / ts - 0.8, x1 = (vw - ox) / ts + 0.8, y0 = -oy / ts - 0.8, y1 = (vh - oy) / ts + 0.8;
    // (Cars come a tile at a time: the piece of map looked up last is mostly the next one's too.)
    let cx = -1, cy = -1, c: ChunkLights | null | undefined = null;
    ctx.globalCompositeOperation = 'lighter';
    ctx.globalAlpha = was * alpha;
    for (let q = 0, e = this.count * N; q < e; q += N) {
      const x = l[q], y = l[q + 1];
      if (x < x0 || x > x1 || y < y0 || y > y1) continue;
      const ang = l[q + 2], look = l[q + 3], deck = l[q + 4] === 1, tx = Math.floor(x), ty = Math.floor(deck ? y + FREEWAY_LIFT : y);
      const u = (tx / CHUNK_SIZE) | 0, v = (ty / CHUNK_SIZE) | 0;
      if (u !== cx || v !== cy) { cx = u; cy = v; c = lightsAt(tx, ty); }
      if (!c) continue;
      if (y + 0.06 > (deck ? c.deckRoofs : c.roofs)[((ty - c.oy) * CHUNK_SIZE + tx - c.ox) * ROOF_COLS + Math.floor((x - tx) * ROOF_COLS)]) continue;
      const turn = ang / (Math.PI / 2), way = Math.round(turn);
      if (Math.abs(turn - way) < 0.02) {   // the four headings of the roads: baked, for turning the canvas costs more than drawing
        const h = (way + 4) & 3, p = (look * 4 + h) * 4, a = part[p], b = part[p + 1], w = part[p + 2], t = part[p + 3];
        ctx.drawImage(canvas, h * cell + a, look * cell + b, w, t, ox + x * ts - half + a * k, oy + y * ts - half + b * k, w * k, t * k);
        continue;
      }
      const cos = Math.cos(ang), sin = Math.sin(ang);
      ctx.setTransform(at.a * cos, at.a * sin, -at.a * sin, at.a * cos, at.a * (ox + x * ts) + at.e, at.a * (oy + y * ts) + at.f);
      const p = look * 16;
      ctx.drawImage(canvas, part[p], look * cell + part[p + 1], part[p + 2], part[p + 3], part[p] * k - half, part[p + 1] * k - half, part[p + 2] * k, part[p + 3] * k);
      ctx.setTransform(at);
    }
    ctx.globalAlpha = was; ctx.globalCompositeOperation = op;
  }
}

/** `part`: for each look and heading, the part of its cell with something in it (x, y, w, h). */
interface Atlas { canvas: HTMLCanvasElement; px: number; cell: number; part: Int32Array }

/** The four looks, one above another, each heading east, south, west and north, its car's middle in the middle. */
function bake(px: number): Atlas {
  const cell = Math.ceil((TRUCK_LEN + 2 * BEAM) * px), canvas = document.createElement('canvas'), part = new Int32Array(LOOKS * 16);
  canvas.width = canvas.height = cell * 4;
  const x = canvas.getContext('2d')!;
  // Two lamps an eye can tell apart at this size, or one bar of light.
  const dot = Math.max(0.032, 1.3 / px);
  for (let look = 0; look < LOOKS; look++) for (let way = 0; way < 4; way++) {
    const lorry = look & LORRY, jam = (look & JAM) !== 0, half = lengthOf(lorry) / 2, wid = lorry ? 0.17 : 0.15, ahead = jam ? 0.05 : BEAM, wide = jam ? wid / 2 + 0.03 : WIDE / 2 + 0.01;
    x.save();
    x.translate((way + 0.5) * cell, (look + 0.5) * cell); x.scale(px, px); x.rotate(way * Math.PI / 2);
    if (!jam) {   // the beam: one soft cone, wider and fainter as it goes
      const g = x.createRadialGradient(half, 0, 0, half, 0, BEAM);
      g.addColorStop(0, 'rgba(255,226,170,0.42)'); g.addColorStop(0.4, 'rgba(255,214,150,0.18)'); g.addColorStop(1, 'rgba(255,205,140,0)');
      x.fillStyle = g;
      x.beginPath(); x.moveTo(half - 0.01, -wid * 0.42); x.lineTo(half + BEAM, -WIDE / 2); x.lineTo(half + BEAM, WIDE / 2); x.lineTo(half - 0.01, wid * 0.42); x.closePath(); x.fill();
    }
    for (const s of [-1, 1]) {
      x.fillStyle = 'rgba(255,240,205,0.95)'; x.fillRect(half - 0.025, s * wid * 0.31 - dot / 2, 0.026, dot);
      x.fillStyle = jam ? 'rgba(255,60,40,0.95)' : 'rgba(200,34,24,0.7)'; x.fillRect(-half, s * wid * 0.31 - dot / 2, 0.022, dot);
    }
    x.restore();
    // From the tail lights to the end of the beam, turned with the car.
    const back = -half - 0.02, front = half + ahead, [a, b, c, d] = way === 0 ? [back, -wide, front, wide] : way === 1 ? [-wide, back, wide, front] : way === 2 ? [-front, -wide, -back, wide] : [-wide, -front, wide, -back];
    const at = (v: number): number => Math.max(0, Math.floor(cell / 2 + v * px)), to = (v: number): number => Math.min(cell, Math.ceil(cell / 2 + v * px));
    part.set([at(a), at(b), to(c) - at(a), to(d) - at(b)], (look * 4 + way) * 4);
  }
  return { canvas, px, cell, part };
}
