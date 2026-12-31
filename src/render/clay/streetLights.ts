// The event streets at night, laid over the night's shade (render/nightLights.ts): a marathon's course and the car
// cruise's loop. As at the venues (clay/venueGlow.ts), a colour-dodge flood undoes some of the shade, so that runners,
// spectators and old cars show in their own colours where they are, and the pennants' strings carry bulbs.
//
// Two soft pictures and one of bulbs for each way a string hangs, made once; a course tile on screen lays one or two.

import type { ChunkLights } from '../nightChunk';
import { ROOF_COLS } from '../nightChunk';
import { CHUNK_SIZE } from '../../sim/Grid';
import { buntingPoles, type CruiseDay } from './cruiseArt';
import { alphaOf, ARCH, hasPennants, pennantPoles, type RaceDay } from './marathonArt';
import { archPlace } from './marathonCourse';
import { ROAD_WIDTH } from './roads';

export type EventStreets = RaceDay | CruiseDay;
type Ctx = CanvasRenderingContext2D;
type Spot = { x: number; y: number };

const kept = new Map<string, HTMLCanvasElement>();
export function freeStreetLights(): void { for (const c of kept.values()) c.width = c.height = 0; kept.clear(); }
function picture(key: string, w: number, h: number, paint: (c: Ctx) => void): HTMLCanvasElement {
  let im = kept.get(key);
  if (im) return im;
  im = document.createElement('canvas'); im.width = Math.ceil(w); im.height = Math.ceil(h);
  const c = im.getContext('2d');
  if (c) paint(c);
  kept.set(key, im);
  return im;
}

/** A soft round pool of light, as colour-dodge reads it. */
const pool = (key: string, rgb: string): HTMLCanvasElement => picture(key, 64, 64, (c) => {
  const g = c.createRadialGradient(32, 32, 0, 32, 32, 32);
  for (const [at, a] of [[0, 1], [0.35, 0.88], [0.6, 0.5], [0.82, 0.14], [1, 0]] as const) g.addColorStop(at, `rgba(${rgb},${a})`);
  c.fillStyle = g; c.fillRect(0, 0, 64, 64);
});

const PX = 96, RIM = 0.12, COLS = ['#ffd98a', '#ffd98a', '#ff8a6a', '#ffd98a', '#8fd0ff'];
/** Bulbs from `a` to `b` (tiles from `a`'s and `b`'s top-left corner), sagging as the pennants do. */
function string(a: Spot, b: Spot): HTMLCanvasElement {
  const w = Math.abs(a.x - b.x), h = Math.abs(a.y - b.y), n = Math.max(4, Math.round(Math.hypot(w, h) / 0.105));
  return picture(`${w.toFixed(3)}/${h.toFixed(3)}`, (w + 2 * RIM) * PX, (h + 2 * RIM + 0.1) * PX, (c) => {
    for (let k = 0; k <= n; k++) {
      const f = k / n, x = (RIM + w * f) * PX, y = (RIM + h * f + 4 * f * (1 - f) * 0.09) * PX, col = COLS[k % COLS.length]!;
      c.fillStyle = col;
      for (const [r, al] of [[0.085, 0.08], [0.055, 0.14], [0.034, 0.3], [0.019, 1]] as const) { c.globalAlpha = al; c.beginPath(); c.arc(x, y, r * PX, 0, 7); c.fill(); }
      c.fillStyle = '#fffbe8'; c.beginPath(); c.arc(x, y, 0.011 * PX, 0, 7); c.fill();
    }
  });
}

/** How far up a pennants' string hangs (marathonArt pennants). */
const UP = 0.36;

/** Onto the map, whose corner is at (ox, oy), in a view `vw` × `vh`. */
export function drawStreetLights(ctx: Ctx, d: EventStreets, ox: number, oy: number, ts: number, strength: number, vw: number, vh: number, lightsAt: (tx: number, ty: number) => ChunkLights | null | undefined): void {
  const race = 'wave' in d ? d : null, a = strength * alphaOf(ts) * ('shown' in d ? d.shown : 1), { course } = d;
  if (a <= 0) return;
  const was = ctx.globalAlpha, op = ctx.globalCompositeOperation, warm = pool('warm', '163,115,28'), white = pool('white', '173,145,82');
  const seen = (x: number, y: number): boolean => x > -1.2 * ts && y > -1.2 * ts && x < vw + 0.2 * ts && y < vh + 0.2 * ts;
  ctx.globalCompositeOperation = 'color-dodge';
  course.tiles.forEach((t, k) => {
    const x = ox + t.x * ts, y = oy + t.y * ts;
    if (!seen(x, y)) return;
    // Along a race more light towards the finish, where the crowd is.
    const far = race ? course.gather?.[k] ?? -1 : 0, r = 0.86 * ts;
    ctx.globalAlpha = was * a * (race ? (far >= 0 && far < 5 ? 0.62 - far * 0.05 : 0.36) : 0.4);
    ctx.drawImage(warm, x + ts / 2 - r, y + ts / 2 - r, 2 * r, 2 * r);
    if (race && k === course.start) {
      const p = archPlace(t);
      ctx.globalAlpha = was * a * 0.9;
      ctx.drawImage(white, x + (p.x - 1) * ts, y + (p.y - 1.05) * ts, 2 * ts, 1.7 * ts);
    }
  });
  ctx.globalCompositeOperation = 'source-over';
  ctx.globalAlpha = was * a;
  /** Bulbs between `p` and `q`, tiles from (x, y), `up` above them. */
  const hang = (x: number, y: number, p: Spot, q: Spot, up: number): void => {
    const im = string(p, q);
    ctx.drawImage(im, x + (Math.min(p.x, q.x) - RIM) * ts, y + (Math.min(p.y, q.y) - up - RIM) * ts, im.width / PX * ts, im.height / PX * ts);
  };
  course.tiles.forEach((t, k) => {
    const x = ox + t.x * ts, y = oy + t.y * ts;
    if (!seen(x, y)) return;
    const arch = race && k === course.start, poles = arch ? null : race ? (hasPennants(t, k, course.gather ? course.gather[k]! : -1, course.start) ? pennantPoles(t) : null) : buntingPoles(t);
    if (!poles && !arch) return;
    // A tower right in front stands over the street.
    const c = lightsAt(t.x, t.y);
    if (!c || t.y + 0.25 > c.roofs[((t.y - c.oy) * CHUNK_SIZE + t.x - c.ox) * ROOF_COLS + (ROOF_COLS >> 1)]!) return;
    if (poles) { hang(x, y, poles[0], poles[1], UP); return; }
    const p = archPlace(t), hw = ROAD_WIDTH[t.cls]! / 2 + 0.045;
    if (p.upright) hang(x, y, { x: p.x - hw, y: p.y }, { x: p.x + hw, y: p.y }, ARCH + 0.22); else hang(x, y, { x: p.x, y: p.y - hw }, { x: p.x, y: p.y + hw }, ARCH + 0.05);
  });
  ctx.globalAlpha = was; ctx.globalCompositeOperation = op;
}
