// What shines on a nightlife or hipster shop at night, painted over the night's shade (render/nightLights.ts): neon, string
// lights, a food truck's hatch, and the forecourt in their light. Where each one is comes from shopProps.ts, so the
// lights sit on the props. One picture per dressing and size, made once; the light on the ground is `pools`.

import type { World } from '../../sim/World';
import { ZONE_C } from '../../sim/constants';
import { PLOT_ASPECT } from './ClaySprites';
import { CLAY_SPRITE_DATA } from './claySpriteData';
import { feelLookAt } from './feelLook';
import { awakeShop, frontLights, lotPoint, mergedFrontPicture, readDressed, shopVariant, signs, signTubes, type ShopFeel, type Tube } from './shopProps';
import { swagBulbs } from './propKit';
import type { Pool } from '../nightChunk';
import type { VenueFrame } from './venueGlow';

/** A glow picture reaches this far past the lot's corner and sides, in tiles; `CUT` columns a tile can be cut off separately. */
const UP = 0.5, DOWN = 1.05, SIDE = 0.25, REACH = { up: UP, down: DOWN, side: SIDE };
export const CUT = 8;

export interface ShopGlow {
  key: string; feel: ShopFeel; w: number;
  /** How far its picture reaches: tiles above the corner, below it, and to each side. */
  up: number; down: number; side: number;
  /** Paints it, for lights that are not a shop's (landmarkGlow.ts): tiles from the corner. */
  paint?: (c: CanvasRenderingContext2D, S: number) => void;
  /** Draws it itself each frame, for a venue whose lights follow what is on (venueGlow.ts). */
  live?: (f: VenueFrame) => void;
  /** Shown from this size on, px a tile. */
  from: number;
  /** The dressed sprite whose forecourt is lit; none by the club, where the line of people is drawn live. */
  lit: string | null;
  v: number;
  tubes: Tube[]; bulbs: { x: number; y: number; col: string }[]; truck: [number, number] | null;
  /** Its light on the ground, in tiles from the lot's corner. */
  pools: Pool[];
}

const rgb = (hex: string): string => [1, 3, 5].map((k) => parseInt(hex.slice(k, k + 2), 16)).join(',');
const known = new Map<string, ShopGlow | null>();

/** The lights of the one-tile shop drawn as sprite `id`, or null. `byClub`: whether the club's line may stand on this lot. */
export function shopGlow(id: string, byClub: () => boolean): ShopGlow | null {
  if (!id.startsWith('com-')) return null;
  const d = readDressed(id);
  if (!d) return null;
  const live = d.feel === 'nightlife' && (d.design === 'com-2-d' || byClub()), name = id.replace(/z$/, ''), key = live ? `${name}+` : name, had = known.get(key);
  if (had !== undefined) return had;
  const meta = CLAY_SPRITE_DATA[d.design], pools: Pool[] = [], tubes: Tube[] = [];
  const pool = (x: number, y: number, rx: number, ry: number, col: string, strength: number, layer: 'front' | 'far' = 'front'): void => { pools.push({ x, y, rx, ry, strength, cool: false, layer, tint: rgb(col) }); };
  if (d.feel === 'nightlife' && meta) {
    const s = signs({ id: d.design, meta }, d.v);
    tubes.push(...s.tubes);
    for (const q of s.signs) {
      tubes.push(...signTubes(q));
      const [x, y] = q.at, mid = q.how === 'blade' ? y - q.size / 2 : y;
      pool(x, mid, q.how === 'front' ? 0.5 : 0.42, q.how === 'blade' ? 0.5 : 0.36, q.a, q.how === 'hang' ? 0.25 : 0.38);
      pool(x, 0.98, 0.65, 0.34, q.a, 0.5);
    }
    for (const t of s.tubes) pool(0.5, 0.92, 0.75, 0.32, t.col, 0.32);
    if (d.design === 'com-2-d') { pool(0.5, 0.95, 1.2, 0.6, '#c040ff', 0.6); pool(...lotPoint({ meta }, 64, 76), 0.3, 0.24, '#ffb060', 0.8); }
    pool(0.5, 0.6, 0.95, 0.75, s.signs[0]?.a ?? s.tubes[0]?.col ?? '#ff70b0', 0.85, 'far');
  }
  const front = frontLights(d.design, d.feel, d.v, d.truck);
  finish(pools, front, 1);
  const g: ShopGlow | null = tubes.length || front.bulbs.length || front.truck ? { key, feel: d.feel, w: 1, ...REACH, from: 11, lit: live ? null : name, v: d.v, tubes, ...front, pools } : null;
  known.set(key, g);
  return g;
}

/** The lights along the front of the merged lot anchored at `i`, `w` tiles wide, or null. */
export function mergedGlow(world: World, i: number, w: number): ShopGlow | null {
  if (world.layers.zone[i] !== ZONE_C || world.layers.abandoned[i] !== 0) return null;
  const feel = feelLookAt(world, i);
  if (feel !== 'nightlife' && feel !== 'hipster') return null;
  const v = shopVariant(i), key = `merged/${feel}/${w}/${v}`, had = known.get(key);
  if (had !== undefined) return had;
  const front = frontLights('', feel, v, -1, w), pools: Pool[] = [];
  finish(pools, front, w);
  const g: ShopGlow = { key, feel, w, ...REACH, from: 12, lit: key, v, tubes: [], ...front, pools };
  known.set(key, g);
  return g;
}

let swag: ShopGlow | null = null;
/** The bulbs strung over the pavement of a plain street (streetProps.ts 'n-swag' and 'h-swag'). */
export function swagGlow(): ShopGlow {
  return (swag ??= {
    key: 'swag', feel: 'hipster', w: 1, ...REACH, from: 22, lit: null, v: 0, tubes: [], truck: null,
    bulbs: swagBulbs(0, 1, 0.145, 2).map((b) => ({ ...b, col: '#ffe08a' })),
    pools: [{ x: 0.5, y: 0.1, rx: 0.7, ry: 0.26, strength: 0.4, cool: false, layer: 'front', tint: WARM }],
  });
}

const WARM = '255,170,80';
function finish(pools: Pool[], front: { bulbs: unknown[]; truck: [number, number] | null }, w: number): void {
  const warm = (x: number, y: number, rx: number, ry: number, strength: number, layer: 'front' | 'far' = 'front'): void => { pools.push({ x, y, rx, ry, strength, cool: false, layer, tint: WARM }); };
  if (front.bulbs.length) for (let k = 0; k < w; k++) { warm(k + 0.5, 0.95, 0.65, 0.3, 0.32); warm(k + 0.5, 0.9, 0.6, 0.45, 0.45, 'far'); }
  if (front.truck) warm(front.truck[0] + 0.16, front.truck[1], 0.42, 0.28, 0.5);
}

interface Picture { canvas: HTMLCanvasElement; fresh: boolean }
const SIZES = [40, 80, 128];
const pictures = new Map<string, Picture>();
let size = 0;
export function freeGlows(): void { for (const p of pictures.values()) p.canvas.width = p.canvas.height = 0; pictures.clear(); }

/** The glow, for `px` screen pixels a tile; 'later' if it must first be painted and `may` is false. `fresh`: painted just now. */
export function glowPicture(g: ShopGlow, px: number, may: boolean): Picture | 'later' {
  const step = SIZES.find((q) => q >= px * 0.8) ?? SIZES[SIZES.length - 1];
  if (step !== size) { freeGlows(); size = step; }
  // (A landmark's art has no more than 64 px a tile, and its picture is large.)
  const S = g.paint ? Math.min(step, 80) : step;
  const had = pictures.get(g.key);
  if (had) { had.fresh = false; return had; }
  if (!may) return 'later';
  const canvas = document.createElement('canvas');
  canvas.width = Math.ceil((g.w + 2 * g.side) * S); canvas.height = Math.ceil((g.up + g.down) * S);
  const c = canvas.getContext('2d')!;
  c.setTransform(S, 0, 0, S, g.side * S, g.up * S);
  g.paint?.(c, S);
  forecourt(c, g, S);
  if (g.truck) hatch(c, ...g.truck);
  c.lineCap = c.lineJoin = 'round';
  // Tubes: a wide soft halo in ever narrower strokes, the colour, and a pale core.
  const stroke = (t: Tube, col: string, w: number, a: number): void => { c.globalAlpha = a; c.strokeStyle = col; c.lineWidth = w; c.beginPath(); for (let i = 0; i < t.pts.length; i += 2) c.lineTo(t.pts[i], t.pts[i + 1]); c.stroke(); };
  for (const [wide, a] of [[0.15, 0.05], [0.11, 0.06], [0.075, 0.09], [0.045, 0.16]]) for (const t of g.tubes) stroke(t, t.col, t.w + wide, a);
  for (const t of g.tubes) { const w = Math.max(t.w, 1.1 / S); stroke(t, t.col, w * 1.15, 1); stroke(t, '#ffffff', w * 0.45, 0.65); }
  const disc = (x: number, y: number, r: number, col: string, a: number): void => { c.globalAlpha = a; c.fillStyle = col; c.beginPath(); c.arc(x, y, r, 0, 7); c.fill(); };
  for (const b of g.bulbs) for (const [r, a] of [[0.075, 0.08], [0.052, 0.13], [0.036, 0.25]]) disc(b.x, b.y, r, b.col, a);
  for (const b of g.bulbs) { disc(b.x, b.y, 0.021, b.col, 1); disc(b.x, b.y, 0.011, '#fffbe8', 1); }
  const made = { canvas, fresh: true };
  pictures.set(g.key, made);
  return made;
}

/** The people, tables and truck on the forecourt in their true colours, a little warmer, fading out up the building. */
function forecourt(c: CanvasRenderingContext2D, g: ShopGlow, S: number): void {
  if (!g.lit || (!g.bulbs.length && !g.truck && !g.tubes.length)) return;
  const top = 0.66, w = Math.ceil(g.w * S), h = Math.ceil((1 - top) * S), strip = document.createElement('canvas');
  strip.width = w; strip.height = h;
  const x = strip.getContext('2d')!;
  x.imageSmoothingEnabled = true; x.imageSmoothingQuality = 'high';
  x.setTransform(S, 0, 0, S, 0, -top * S);
  let from = top;
  if (g.key.startsWith('merged/')) {
    const im = mergedFrontPicture(g.feel, g.w, g.v, true, S);
    if (!im) return;
    x.drawImage(im, 0, -0.1, g.w, 1.1);
  } else {
    const s = awakeShop(g.lit);
    if (!s) return;
    const m = s.meta, plot = m.right - m.left + 1, k = 1 / plot, ky = k / PLOT_ASPECT;
    x.drawImage(s.image, -m.left * k, 1 - (m.bottom + 1) * ky, m.w * k, m.h * ky);
    from = 0.7;
  }
  x.globalCompositeOperation = 'source-atop'; x.fillStyle = 'rgba(255,150,70,0.24)'; x.fillRect(0, 0, g.w, 1);
  x.globalCompositeOperation = 'destination-in';
  const f = x.createLinearGradient(0, from, 0, 1); f.addColorStop(0, 'rgba(0,0,0,0)'); f.addColorStop(0.35, 'rgba(0,0,0,0.55)'); f.addColorStop(1, 'rgba(0,0,0,0.55)');
  x.fillStyle = f; x.fillRect(0, 0, g.w, 1);
  c.drawImage(strip, 0, top, g.w, h / S);
}

/** The food truck's lit hatch (Painter.foodTruck's own place for it). */
function hatch(c: CanvasRenderingContext2D, x: number, y: number): void {
  for (const [by, a] of [[0.05, 0.1], [0.03, 0.16], [0.014, 0.3]]) { c.globalAlpha = a; c.fillStyle = '#ffc060'; c.beginPath(); c.roundRect(x + 0.06 - by, y - 0.14 - by, 0.2 + 2 * by, 0.06 + 2 * by, by); c.fill(); }
  c.globalAlpha = 1; c.fillStyle = '#ffe6a8'; c.fillRect(x + 0.06, y - 0.137, 0.2, 0.057);
}
