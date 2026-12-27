// The Herculean Games' athletes' village, 8×6 (the owner's pick K, 2026-12-25): six stepped blocks of flats, a colonnaded
// walk and a round of steps with a fountain. Drawn in code by art/clay-set/games (no painted art), a picture for each use:
//   games   the athletes' homes: banners, flags and tents, a fire burning in a bronze bowl over the fountain (a bowl, never
//           a torch: EVENTS_DESIGN.md), runners out training
//   home    what the city keeps: a neighborhood with roof gardens, shops, a playground and a market
//
// The people are pictures of their own laid over it (half of them, then the rest), so an empty village is empty. They
// show from close enough only, and stand still while the game is paused and with reduced motion.
//
// NOT IN THE GAME YET: the engine adds the building with the Games. The pictures load when a village is first drawn.

import { artImage, noteMotion, MOTION_FPS } from '../frameReport';
import { drawClaySprite, plainClaySprite, type ClaySprite } from './ClaySprites';
import { VILLAGE_META, VILLAGE_PLACE } from './villageData';

export type VillageUse = 'games' | 'home';
export interface VillageLook { use: VillageUse; /** How many of its people are about: 0 none, 1 some, 2 all. */ crowd: 0 | 1 | 2 }

/** Tile sizes (px) between which the people fade in. */
const FROM = 14, FULL = 20;
const WIDE = 8, DEEP = 6;

const sprites = new Map<string, ClaySprite>();
let loading = false;
function load(): void {
  if (loading || typeof Image === 'undefined') return;
  loading = true;
  for (const name of ['games', 'games-a', 'games-b', 'home', 'home-a', 'home-b']) {
    const img = artImage();
    img.onload = () => { sprites.set(name, plainClaySprite('village/' + name, img, VILLAGE_META)); };
    img.src = `${import.meta.env.BASE_URL}sprites/clay/village/${name}.png`;
  }
}

const reduced = typeof matchMedia === 'function' ? matchMedia('(prefers-reduced-motion: reduce)') : null;

/**
 * Draws the village with its plot's top-left at (L, T), `tile` px a tile. `sec`: the game clock (stadiumField.ts);
 * `moving`: it runs. False (nothing drawn) while the art loads, so the stand-in shows.
 */
export function drawVillage(ctx: CanvasRenderingContext2D, look: VillageLook, L: number, T: number, tile: number, sec: number, moving: boolean): boolean {
  load();
  const base = sprites.get(look.use);
  if (!base) return false;
  // As a shop pair: the sprite's plot is drawn as if square and WIDE tiles a side, its foot on the plot's.
  const side = WIDE * tile, top = T + (DEEP - WIDE) * tile, still = reduced?.matches ?? false, s = still ? 0 : sec;
  drawClaySprite(ctx, base, L, top, side);
  if (look.use === 'games') flags(ctx, L, T, tile, s);
  if (tile <= FROM) { if (look.use === 'games') fire(ctx, L, T, tile, s); return true; }
  const was = ctx.globalAlpha;
  ctx.globalAlpha = was * Math.min(1, (tile - FROM) / (FULL - FROM));
  if (look.use === 'home') fountain(ctx, L, T, tile, s); else jets(ctx, L, T, tile, s);
  for (const half of look.crowd === 2 ? ['-a', '-b'] : look.crowd ? ['-a'] : []) {
    const people = sprites.get(look.use + half);
    if (people) drawClaySprite(ctx, people, L, top, side);
  }
  if (look.crowd > 0) for (const w of walkersAt(look.use, s)) if (look.crowd === 2 || w.i % 2 === 0) walker(ctx, L + w.x * tile, T + w.y * tile, tile, w, look.use === 'games');
  ctx.globalAlpha = was;
  if (look.use === 'games') fire(ctx, L, T, tile, s);
  if (moving && !still) noteMotion(MOTION_FPS);
  return true;
}

export interface Walker { i: number; x: number; y: number; /** Which way they face: right, left, towards us or away. */ dx: number; dy: number; step: number }

/** Everyone on the move at `sec`, back to front: up and down the walk, and along the front path. In tiles from the plot's corner. */
export function walkersAt(use: VillageUse, sec: number): Walker[] {
  const out: Walker[] = [], games = use === 'games', pace = games ? 0.17 : 0.062, { x0, x1, y0, y1 } = VILLAGE_PLACE.walk;
  for (let i = 0; i < 12; i++) {
    // They come in twos: side by side in training, a little apart on a stroll.
    const pair = i >> 1, across = pair % 3 === 2, dir = pair % 2 ? 1 : -1, v = pace * (0.88 + 0.06 * (pair % 5));
    const len = across ? 2.6 : y1 - y0 - 0.1, at = ((sec * v + pair * 1.37 + (i % 2) * (games ? 0.03 : 0.05)) % len + len) % len, f = dir > 0 ? at : len - at;
    const lane = (i % 2) * 0.085;
    if (across) out.push({ i, x: (pair % 4 < 2 ? 0.45 : 4.95) + f, y: 4.4 + lane, dx: dir, dy: 0, step: sec * (games ? 9 : 4.5) + i * 1.9 });
    else out.push({ i, x: dir > 0 ? x0 + 0.07 + lane : x1 - 0.07 - lane, y: y0 + 0.1 + f, dx: 0, dy: dir, step: sec * (games ? 9 : 4.5) + i * 1.9 });
  }
  return out.sort((a, b) => a.y - b.y);
}

const VEST = ['#c8453c', '#3f78c4', '#d9a93a', '#3f8f6a', '#8e5aa8', '#e98a3a'], COAT = ['#6b7f94', '#a8604a', '#d8cdb4', '#4f6f5a', '#8a6a8e', '#c79a4e'];
const SKIN = ['#e8b993', '#8c5f42', '#c99069', '#6d4630', '#dba67e'], HAIR = ['#3a2a20', '#6b4526', '#d9a441', '#20262e'];

/** Someone walking, or running (`fast`), their feet at (x, y). */
function walker(ctx: CanvasRenderingContext2D, x: number, y: number, tile: number, w: Walker, fast: boolean): void {
  const h = tile * 0.115, b = h * 0.42, swing = Math.sin(w.step), hop = fast ? Math.abs(swing) * h * 0.07 : 0, skin = SKIN[w.i % 5]!, side = w.dx !== 0;
  ctx.fillStyle = 'rgba(30,28,24,0.25)'; ctx.beginPath(); ctx.ellipse(x + b * 0.3, y, b * 0.8, b * 0.3, 0, 0, Math.PI * 2); ctx.fill();
  ctx.strokeStyle = fast ? skin : '#3d424c'; ctx.lineCap = 'round'; ctx.lineWidth = Math.max(0.7, h * 0.14);
  ctx.beginPath();
  for (const s of [1, -1]) { ctx.moveTo(x, y - h * 0.38 - hop); if (side) ctx.lineTo(x + s * swing * h * (fast ? 0.28 : 0.17), y); else ctx.lineTo(x + s * b * 0.28, y - Math.max(0, s * swing) * h * (fast ? 0.18 : 0.09)); }
  ctx.stroke();
  ctx.fillStyle = (fast ? VEST : COAT)[(w.i >> 1) % 6]!; ctx.beginPath(); ctx.roundRect(x - b / 2, y - h * 0.76 - hop, b, h * (fast ? 0.4 : 0.48), b * 0.3); ctx.fill();
  ctx.fillStyle = skin; ctx.beginPath(); ctx.arc(x + w.dx * h * 0.04, y - h * 0.88 - hop, h * 0.17, 0, Math.PI * 2); ctx.fill();
  ctx.fillStyle = HAIR[w.i % 4]!; ctx.beginPath(); ctx.arc(x + w.dx * h * 0.04, y - h * 0.9 - hop, h * 0.175, w.dy < 0 ? 0 : Math.PI, Math.PI * 2 + (w.dy < 0 ? 0.01 : 0)); ctx.fill();
}

/** Made-up flags, two or three stripes each. */
const FLAGS = [['#c8453c', '#f4ecd8', '#c8453c'], ['#41699f', '#cfa23c'], ['#3b807c', '#f4ecd8', '#cfa23c'], ['#7d5a94', '#f4ecd8'], ['#cf7f3f', '#41699f', '#cf7f3f']];

/** The Games' flags in a light wind. */
function flags(ctx: CanvasRenderingContext2D, L: number, T: number, tile: number, sec: number): void {
  const n = tile < 24 ? 1 : 7, w = 0.2 * tile / n, h = 0.115 * tile, y = T + (VILLAGE_PLACE.flags.y + 0.005) * tile;
  VILLAGE_PLACE.flags.x.forEach((fx, i) => {
    const stripes = FLAGS[i % 5]!;
    for (let k = 0; k < n; k++) {
      const bend = n === 1 ? 0 : Math.sin(sec * 4.2 - k * 0.95 + i * 1.3) * (k + 0.4) / n, x = L + fx * tile + k * w, dy = bend * tile * 0.016;
      stripes.forEach((c, q) => { ctx.fillStyle = c; ctx.fillRect(x, y + dy + h * q / stripes.length, w + 0.5, h / stripes.length + 0.3); });
      if (n > 1) { const shade = Math.cos(sec * 4.2 - k * 0.95 + i * 1.3); ctx.fillStyle = shade > 0 ? `rgba(255,255,255,${(shade * 0.13).toFixed(2)})` : `rgba(0,0,0,${(-shade * 0.15).toFixed(2)})`; ctx.fillRect(x, y + dy, w + 0.5, h); }
    }
  });
}

/** Water rising from the fountain's bowl and falling into the basin, and rings where it lands. */
function fountain(ctx: CanvasRenderingContext2D, L: number, T: number, tile: number, sec: number): void {
  const f = VILLAGE_PLACE.fountain, x = L + f.x * tile, y = T + f.bowl * tile, base = T + (f.y - 0.035) * tile, was = ctx.globalAlpha;
  ctx.strokeStyle = 'rgba(255,255,255,0.4)'; ctx.lineWidth = Math.max(0.5, tile * 0.008);
  for (let k = 0; k < 3; k++) { const u = (sec * 0.45 + k / 3) % 1; ctx.globalAlpha = was * (1 - u); ctx.beginPath(); ctx.ellipse(x, base, tile * (0.14 + 0.11 * u), tile * (0.125 + 0.1 * u), 0, 0, Math.PI * 2); ctx.stroke(); }
  ctx.fillStyle = '#eef7fa';
  for (let i = 0; i < 40; i++) {
    const u = (sec * 0.8 + i * 0.7549) % 1, a = i * 0.5698 * Math.PI * 2, out = 0.19 * u * tile;
    ctx.globalAlpha = was * 0.8 * (1 - u * 0.5);
    ctx.beginPath(); ctx.arc(x + Math.cos(a) * out, y + Math.sin(a) * out * 0.9 - (0.62 * u * (1 - u) - 0.11 * u * u) * tile, tile * (0.011 + 0.006 * (1 - u)), 0, Math.PI * 2); ctx.fill();
  }
  ctx.globalAlpha = was;
}

/** The Games' fountain: low jets around the basin's edge, leaning in to the fire bowl's column. */
function jets(ctx: CanvasRenderingContext2D, L: number, T: number, tile: number, sec: number): void {
  const { fountain: f, fire: b } = VILLAGE_PLACE, x = L + f.x * tile, y = T + (f.y - 0.035) * tile, bowlY = T + b.y * tile, was = ctx.globalAlpha;
  ctx.fillStyle = '#eef7fa';
  for (let j = 0; j < 10; j++) {
    const a = (j + 0.5) / 10 * Math.PI * 2;
    for (let i = 0; i < 6; i++) {
      const u = (sec * 0.9 + i / 6 + j * 0.37) % 1, r = (0.235 - 0.12 * u) * tile;
      const dx = Math.cos(a) * r, dy = Math.sin(a) * r * 0.95 - 0.5 * u * (1 - u) * tile;
      if (Math.hypot(dx, y + dy - bowlY) < b.r * 1.12 * tile) continue; // behind the bowl
      ctx.globalAlpha = was * 0.8 * (1 - u * 0.5);
      ctx.beginPath(); ctx.arc(x + dx, y + dy, tile * 0.012, 0, Math.PI * 2); ctx.fill();
    }
  }
  ctx.globalAlpha = was;
}

/** The fire's tongues, back to front: [across the bowl −1…1, height, width, colour]. */
const TONGUES = [[-0.42, 0.72, 0.5, '#e8701c'], [0.44, 0.78, 0.5, '#e8701c'], [0, 1, 0.66, '#ee8424'], [-0.62, 0.48, 0.36, '#f09a2c'], [0.64, 0.46, 0.36, '#f09a2c'], [-0.2, 0.68, 0.42, '#f6b23a'], [0.24, 0.62, 0.4, '#f6b23a'], [0.02, 0.44, 0.34, '#fbdc74']] as const;

/** The fire in the bronze bowl, with a few sparks from close enough. */
function fire(ctx: CanvasRenderingContext2D, L: number, T: number, tile: number, sec: number): void {
  const b = VILLAGE_PLACE.fire, x = L + b.x * tile, y = T + (b.y + 0.03) * tile, r = b.r * tile, was = ctx.globalAlpha;
  if (tile > FROM) {
    const glow = ctx.createRadialGradient(x, y - r, 0, x, y - r, r * 3.2);
    glow.addColorStop(0, `rgba(255,176,70,${(0.3 + 0.05 * Math.sin(sec * 7)).toFixed(3)})`); glow.addColorStop(1, 'rgba(255,176,70,0)');
    ctx.fillStyle = glow; ctx.fillRect(x - r * 3.2, y - r * 4.2, r * 6.4, r * 6.4);
  }
  TONGUES.forEach(([at, high, wide, colour], i) => {
    const h = r * 2.7 * high * (1 + 0.13 * Math.sin(sec * 8.3 + i * 2.1) + 0.07 * Math.sin(sec * 13.7 + i * 4.4)), w = r * wide * 0.72, fx = x + at * r * 0.8, foot = y + (1 - Math.abs(at)) * r * 0.32;
    const lean = r * (0.2 * Math.sin(sec * 5.1 + i * 1.7) - at * 0.35);
    ctx.fillStyle = colour; ctx.beginPath(); ctx.moveTo(fx, foot);
    ctx.bezierCurveTo(fx - w * 1.5, foot - h * 0.12, fx - w * 0.75, foot - h * 0.55, fx + lean, foot - h);
    ctx.bezierCurveTo(fx + w * 0.7, foot - h * 0.6, fx + w * 1.5, foot - h * 0.12, fx, foot); ctx.fill();
  });
  if (tile > 40) {
    ctx.fillStyle = '#ffc65a';
    for (let i = 0; i < 6; i++) { const u = (sec * 0.55 + i * 0.7549) % 1; ctx.globalAlpha = was * (1 - u); ctx.beginPath(); ctx.arc(x + Math.sin(i * 2.4 + u * 5) * r * 0.7, y - r * (1.8 + 2.6 * u), Math.max(0.6, r * 0.05), 0, Math.PI * 2); ctx.fill(); }
    ctx.globalAlpha = was;
  }
}
