// The county fair's fairground (6×6), the owner's pick B "country show" (2026-12-25): two barns and a show ring.
// Drawn in code by art/clay-set/fair (no painted art), into one picture for each state:
//   ready   the bid is won and the fair is being put up
//   open    the fair is on: tents, stalls, and the Ferris wheel, which turns
//   park    between fairs: a playing field, an orchard and garden beds
//
// PEOPLE are two pictures of their own laid over `open`, so FAIR_PEOPLE switches them off without touching the rest.
// They come and go with each fair day's crowd, stay inside the plot (owner: no fans on the streets, they would clash
// with the traffic), and are left out when zoomed out, where a person is under a pixel or two (docs/SCALE.md).
//
// The pictures load the first time a fairground is drawn, so a city without one never fetches them.

import type { World } from '../../sim/World';
import { sessionIntensity } from '../../sim/bigEvents';
import { artImage, noteMotion, MOTION_FPS } from '../frameReport';
import { drawClaySprite, plainClaySprite, type ClaySprite } from './ClaySprites';
import { keepFairPin } from './fairPin';
import { FAIR_META, FAIR_WHEEL } from './fairData';

/** Whether the fair's visitors are drawn. */
const FAIR_PEOPLE = true;
/** Tile sizes (px) between which the people fade in as the player zooms in. */
const PEOPLE_FROM = 14, PEOPLE_FULL = 20;
/** Seconds the wheel takes to turn once. */
const TURN_SECONDS = 48;
const CABINS = 20;
export const WHEEL_CABINS = CABINS;

export type FairState = 'ready' | 'open' | 'park';
export interface FairLook { state: FairState; /** How much of the crowd is in: 0 none, 1 some, 2 all. */ crowd: 0 | 1 | 2 }

/** What the fairground shows now: getting ready from the bid, open while the fair runs, otherwise a park. */
export function fairLook(world: World): FairLook {
  const e = world.bigEvent;
  if (e?.kind !== 'fair' || e.phase === 'done') return { state: 'park', crowd: 0 };
  if (e.phase === 'preparing') return { state: 'ready', crowd: 0 };
  const full = sessionIntensity(world);
  return { state: 'open', crowd: full > 0.6 ? 2 : full > 0.1 ? 1 : 0 };
}

const sprites = new Map<string, ClaySprite>();
let wheelFront: HTMLImageElement | null = null, cabins: HTMLImageElement | null = null;
let loading = false;
function load(): void {
  if (loading || typeof Image === 'undefined') return;
  loading = true;
  const get = (name: string, done: (img: HTMLImageElement) => void): void => {
    const img = artImage();
    img.onload = () => done(img);
    img.src = `${import.meta.env.BASE_URL}sprites/clay/fair/${name}.png`;
  };
  for (const name of ['ready', 'open', 'park', 'crowd-a', 'crowd-b']) get(name, (img) => sprites.set(name, plainClaySprite('fair/' + name, img, FAIR_META)));
  get('wheel-front', (img) => { wheelFront = img; });
  get('cabins', (img) => { cabins = img; });
}

/**
 * Draws the fairground with its plot's top-left at (L, T), `tile` px a tile. False (nothing drawn) while its art loads,
 * so the stand-in shows. `now` in ms.
 */
export function drawFairground(ctx: CanvasRenderingContext2D, world: World, L: number, T: number, tile: number, now: number): boolean {
  load();
  const look = fairLook(world), ground = sprites.get(look.state);
  if (!ground) return false;
  const side = 6 * tile;
  keepFairPin(world, L + side / 2, T - tile * 0.1, tile);
  drawClaySprite(ctx, ground, L, T, side);
  if (look.state !== 'open') return true;
  if (FAIR_PEOPLE && look.crowd > 0 && tile > PEOPLE_FROM) {
    const was = ctx.globalAlpha;
    ctx.globalAlpha = was * Math.min(1, (tile - PEOPLE_FROM) / (PEOPLE_FULL - PEOPLE_FROM));
    for (const name of look.crowd === 2 ? ['crowd-a', 'crowd-b'] : ['crowd-a']) {
      const people = sprites.get(name);
      if (people) drawClaySprite(ctx, people, L, T, side);
    }
    ctx.globalAlpha = was;
  }
  drawWheel(ctx, L, T, tile, now);
  return true;
}

// ── The Ferris wheel ────────────────────────────────────────────────────────
const reduced = typeof matchMedia === 'function' ? matchMedia('(prefers-reduced-motion: reduce)') : null;

/** The cabins and front legs at the current size, so a small wheel stays clean: remade only when the size changes. */
let parts: { canvas: HTMLCanvasElement; size: number } | null = null;
function wheelParts(size: number): HTMLCanvasElement | null {
  if (!wheelFront || !cabins) return null;
  if (parts?.size === size) return parts.canvas;
  const canvas = parts?.canvas ?? document.createElement('canvas'), { cabin, front } = FAIR_WHEEL;
  const cw = Math.ceil(cabin.w * size), ch = Math.ceil(cabin.h * size), fw = Math.ceil(front.w * size), fh = Math.ceil(front.h * size);
  canvas.width = Math.max(cw * cabin.n, fw); canvas.height = ch + fh;
  const c = canvas.getContext('2d');
  if (!c) return null;
  c.imageSmoothingQuality = 'high';
  for (let k = 0; k < cabin.n; k++) c.drawImage(cabins, k * cabin.px, 0, cabin.px, cabin.py, k * cw, 0, cw, ch);
  c.drawImage(wheelFront, 0, ch, fw, fh);
  parts = { canvas, size };
  return canvas;
}

/** One rim with its spokes, centred on (x, y): `a` its turn. */
function rim(ctx: CanvasRenderingContext2D, x: number, y: number, r: number, a: number, colour: string): void {
  ctx.strokeStyle = colour;
  ctx.lineWidth = r * 0.034;
  ctx.beginPath();
  for (let k = 0; k < CABINS; k++) { const t = a + k / CABINS * Math.PI * 2; ctx.moveTo(x, y); ctx.lineTo(x + r * Math.cos(t), y + r * Math.sin(t)); }
  ctx.moveTo(x + r * 0.72, y); ctx.arc(x, y, r * 0.72, 0, Math.PI * 2);
  ctx.stroke();
  ctx.lineWidth = r * 0.068;
  ctx.beginPath(); ctx.arc(x, y, r, 0, Math.PI * 2); ctx.stroke();
}

/** How far round the wheel is at `now` (ms), in radians. */
export const wheelTurn = (now: number): number => (reduced?.matches ? 0 : (now / 1000 / TURN_SECONDS % 1) * Math.PI * 2);

function drawWheel(ctx: CanvasRenderingContext2D, L: number, T: number, tile: number, now: number): void {
  const still = reduced?.matches ?? false;
  const scale = ctx.getTransform().a || 1, art = wheelParts(tile * scale);
  if (!art) return;
  const a = wheelTurn(now);
  const { cabin, front } = FAIR_WHEEL, x = L + FAIR_WHEEL.x * tile, y = T + FAIR_WHEEL.y * tile, r = FAIR_WHEEL.r * tile, gap = 0.047 * tile;
  const cw = Math.ceil(cabin.w * tile * scale), ch = Math.ceil(cabin.h * tile * scale), fw = Math.ceil(front.w * tile * scale), fh = Math.ceil(front.h * tile * scale);
  rim(ctx, x, y - gap, r, a, '#bdb7a8');
  for (let k = 0; k < CABINS; k++) {
    const t = a + k / CABINS * Math.PI * 2;
    ctx.drawImage(art, k % cabin.n * cw, 0, cw, ch, x + r * Math.cos(t) + cabin.x * tile, y + r * Math.sin(t) + cabin.y * tile, cabin.w * tile, cabin.h * tile);
  }
  rim(ctx, x, y + gap, r, a, '#efeadd');
  ctx.drawImage(art, 0, ch, fw, fh, L + front.x * tile, T + front.y * tile, front.w * tile, front.h * tile);
  if (!still) noteMotion(MOTION_FPS);
}
