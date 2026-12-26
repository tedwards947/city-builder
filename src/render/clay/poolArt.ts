// The Herculean Games' aquatics center, 5×4 (the owner's pick D, 2026-12-25): an open court of pools in a colonnade.
// Drawn in code by art/clay-set/games (no painted art), a picture for each use:
//   race     the Games: races in eight lanes and dives from the boards (clay/swimming.ts) while there is a crowd
//   public   what the city keeps: a public pool with loungers, umbrellas and bathers
//
// The people are pictures of their own laid over it (half the crowd, then the rest), so a quiet pool is empty. People
// show from close enough only, stand still while the game is paused and with reduced motion.
//
// NOT IN THE GAME YET: the engine adds the building with the Games. The pictures load when a pool is first drawn.

import { artImage, noteMotion, MOTION_FPS } from '../frameReport';
import { drawClaySprite, plainClaySprite, type ClaySprite } from './ClaySprites';
import { POOL_META, POOL_PLACE } from './poolData';
import { bathersAt, cheerAt, diverAt, LANES, POOL_LENGTH, raceAt } from './swimming';

export type PoolUse = 'race' | 'public';
export interface PoolLook { use: PoolUse; /** How much of the crowd is in: 0 none (and nobody in the water), 1 some, 2 all. */ crowd: 0 | 1 | 2 }

/** Tile sizes (px) between which the people fade in. */
const FROM = 14, FULL = 20;
const WIDE = 5, DEEP = 4;

const sprites = new Map<string, ClaySprite>();
let loading = false;
function load(): void {
  if (loading || typeof Image === 'undefined') return;
  loading = true;
  for (const name of ['race', 'race-a', 'race-b', 'public', 'public-a', 'public-b']) {
    const img = artImage();
    img.onload = () => { sprites.set(name, plainClaySprite('pool/' + name, img, POOL_META)); };
    img.src = `${import.meta.env.BASE_URL}sprites/clay/pool/${name}.png`;
  }
}

const reduced = typeof matchMedia === 'function' ? matchMedia('(prefers-reduced-motion: reduce)') : null;
/** A moment that shows well standing still: mid-race. */
const STILL = 22;

/**
 * Draws the aquatics center with its plot's top-left at (L, T), `tile` px a tile. `sec`: the game clock (stadiumField.ts);
 * `moving`: it runs. False (nothing drawn) while the art loads, so the stand-in shows.
 */
export function drawPool(ctx: CanvasRenderingContext2D, look: PoolLook, L: number, T: number, tile: number, sec: number, moving: boolean): boolean {
  load();
  const base = sprites.get(look.use);
  if (!base) return false;
  // As a shop pair: the sprite's plot is drawn as if square and WIDE tiles a side, its foot on the plot's.
  const side = WIDE * tile, top = T + (DEEP - WIDE) * tile;
  drawClaySprite(ctx, base, L, top, side);
  if (look.crowd === 0 || tile <= FROM) return true;
  const still = reduced?.matches ?? false, s = still ? STILL : sec, was = ctx.globalAlpha, race = look.use === 'race', p = POOL_PLACE;
  ctx.globalAlpha = was * Math.min(1, (tile - FROM) / (FULL - FROM));
  const cheer = race && !still ? cheerAt(s) : 0;
  for (const half of look.crowd === 2 ? [0, 1] : [0]) {
    const people = sprites.get(look.use + (half ? '-b' : '-a'));
    if (!people) continue;
    drawClaySprite(ctx, people, L, top, side);
    // Up out of their seats as the race comes home: only the stand, which is all above the water.
    const up = cheer * Math.max(0, Math.sin(s * 8 + half * 2.4));
    if (up < 0.05) continue;
    ctx.save();
    ctx.beginPath(); ctx.rect(L, T, side, (p.race.y0 - 0.12) * tile); ctx.clip();
    drawClaySprite(ctx, people, L, top - up * 0.045 * tile, side);
    ctx.restore();
  }
  glints(ctx, L, T, tile, s);
  const h = 0.125 * tile, w = (p.race.x1 - p.race.x0) * tile, d = (p.race.y1 - p.race.y0) * tile, x0 = L + p.race.x0 * tile, y0 = T + p.race.y0 * tile;
  if (race) {
    const metre = w / POOL_LENGTH;
    raceAt(s).forEach((r, i) => {
      if (look.crowd === 1 && i % 7 === 0) return;   // a quieter heat leaves the outer lanes empty
      const x = x0 + r.x * metre, y = y0 + (i + 0.5) / LANES * d;
      if (r.is === 'swim') swimmer(ctx, x, y, h, r.dir, CAPS[i]!, SKIN[i % 5]!, s * 7 + i, true);
      else if (r.is === 'rest') head(ctx, x, y, h, CAPS[i]!, SKIN[i % 5]!);
      else if (r.is === 'stand') bather(ctx, x, y - r.up * metre * 0.68, h * 0.72, SUITS[i % 5]!, CAPS[i]!, SKIN[i % 5]!);   // crouched, ready to go
      else flat(ctx, x, y - r.up * metre * 0.68, h, 0.15, SUITS[i % 5]!, CAPS[i]!, SKIN[i % 5]!);
    });
  } else {
    bathersAt(s).forEach((b, i) => {
      if (look.crowd === 1 && i % 2) return;
      const x = x0 + b.x * w, y = y0 + b.y * d;
      if (b.is === 'swim') { swimmer(ctx, x, y, h, b.dir, CAPS[i % 8]!, SKIN[i % 5]!, s * 4.5 + i, false); return; }
      if (b.is === 'ring') {
        ctx.fillStyle = 'rgba(16,70,110,0.25)'; ctx.beginPath(); ctx.ellipse(x + h * 0.08, y + h * 0.12, h * 0.42, h * 0.32, 0, 0, Math.PI * 2); ctx.fill();
        ctx.strokeStyle = SUITS[i / 5 % 5 | 0]!; ctx.lineWidth = h * 0.2; ctx.beginPath(); ctx.ellipse(x, y, h * 0.34, h * 0.26, 0, 0, Math.PI * 2); ctx.stroke();
      } else ripple(ctx, x, y, h * (0.42 + 0.08 * Math.sin(s * 2 + i)));
      head(ctx, x, y - h * 0.06, h, HAIR[i % 4]!, SKIN[i % 5]!);
    });
  }
  drawDiver(ctx, L, T, tile, h, s);
  ctx.globalAlpha = was;
  if (moving && !still) noteMotion(MOTION_FPS);
  return true;
}

const CAPS = ['#ffffff', '#ffd23f', '#e4473a', '#20262e', '#ff8a1e', '#ffffff', '#b04fd0', '#ffd23f'], HAIR = ['#3a2a20', '#6b4526', '#d9a441', '#20262e'];
const SUITS = ['#d8483e', '#1f2f63', '#2f8f8a', '#f2c53d', '#8e5aa8'], SKIN = ['#e8b993', '#8c5f42', '#c99069', '#6d4630', '#dba67e'];

/** A head in the water, with its cap or hair. */
function head(ctx: CanvasRenderingContext2D, x: number, y: number, h: number, cap: string, skin: string): void {
  ctx.fillStyle = skin; ctx.beginPath(); ctx.arc(x, y, h * 0.19, 0, Math.PI * 2); ctx.fill();
  ctx.fillStyle = cap; ctx.beginPath(); ctx.arc(x, y - h * 0.03, h * 0.19, Math.PI, Math.PI * 2); ctx.fill();
}
function ripple(ctx: CanvasRenderingContext2D, x: number, y: number, r: number): void {
  ctx.strokeStyle = 'rgba(255,255,255,0.5)'; ctx.lineWidth = Math.max(0.5, r * 0.14);
  ctx.beginPath(); ctx.ellipse(x, y + r * 0.2, r, r * 0.55, 0, 0, Math.PI * 2); ctx.stroke();
}
/** Someone swimming front crawl towards `dir`: head, back, one arm forward at a time, and white water behind. */
function swimmer(ctx: CanvasRenderingContext2D, x: number, y: number, h: number, dir: 1 | -1, cap: string, skin: string, stroke: number, fast: boolean): void {
  const arm = Math.sin(stroke);
  ctx.fillStyle = `rgba(255,255,255,${fast ? 0.75 : 0.45})`;
  for (let k = 0; k < (fast ? 4 : 2); k++) { const r = h * (0.13 - k * 0.018) * (1 + 0.25 * Math.sin(stroke * 1.7 + k * 2)); ctx.beginPath(); ctx.arc(x - dir * h * (0.85 + k * 0.24), y + h * 0.09 * Math.sin(stroke * 1.3 + k * 1.9), r, 0, Math.PI * 2); ctx.fill(); }
  ctx.fillStyle = skin;
  ctx.beginPath(); ctx.ellipse(x - dir * h * 0.4, y, h * 0.42, h * 0.13, 0, 0, Math.PI * 2); ctx.fill();
  ctx.fillRect(dir > 0 ? x : x - h * 0.42, y + (arm > 0 ? -h * 0.2 : h * 0.12), h * 0.42 * Math.abs(arm), h * 0.09);
  head(ctx, x, y, h, cap, skin);
}
/** Someone in a swimsuit on their feet at (x, y). */
function bather(ctx: CanvasRenderingContext2D, x: number, y: number, h: number, suit: string, cap: string, skin: string): void {
  const w = h * 0.36;
  ctx.fillStyle = 'rgba(30,20,10,0.25)'; ctx.fillRect(x - w * 0.4, y - h * 0.05, w * 1.3, h * 0.13);
  ctx.fillStyle = skin; ctx.fillRect(x - w * 0.42, y - h * 0.76, w * 0.84, h * 0.76);
  ctx.fillStyle = suit; ctx.fillRect(x - w * 0.46, y - h * 0.62, w * 0.92, h * 0.32);
  head(ctx, x, y - h * 0.86, h, cap, skin);
}
/** Someone stretched out in the air, turned by `a`. */
function flat(ctx: CanvasRenderingContext2D, x: number, y: number, h: number, a: number, suit: string, cap: string, skin: string): void {
  ctx.save(); ctx.translate(x, y); ctx.rotate(a);
  ctx.fillStyle = skin; ctx.fillRect(-h * 0.55, -h * 0.1, h * 1.1, h * 0.2);
  ctx.fillStyle = suit; ctx.fillRect(-h * 0.2, -h * 0.12, h * 0.34, h * 0.24);
  ctx.fillStyle = cap; ctx.beginPath(); ctx.arc(h * 0.5, 0, h * 0.18, 0, Math.PI * 2); ctx.fill();
  ctx.restore();
}

/** Metres above the water of each board, as it is drawn. */
const BOARDS = POOL_PLACE.boards.map((b) => (POOL_PLACE.foot - b.y) * 17 / 0.68);
function drawDiver(ctx: CanvasRenderingContext2D, L: number, T: number, tile: number, h: number, sec: number): void {
  const d = diverAt(sec, BOARDS), board = POOL_PLACE.boards[d.board]!, metre = tile / 17;
  const x = L + board.x * tile - d.out * metre, water = T + POOL_PLACE.foot * tile, y = water - Math.max(0, d.up) * 0.68 * metre;
  if (d.splash >= 0 && d.splash < 1.6) {
    const k = d.splash / 1.6, sx = L + board.x * tile - 2.8 * metre, was = ctx.globalAlpha;
    ctx.globalAlpha = was * (1 - k);
    ripple(ctx, sx, water, h * (0.3 + 1.3 * k)); ripple(ctx, sx, water, h * (0.15 + 0.8 * k));
    ctx.fillStyle = '#ffffff';
    if (d.splash < 0.7) for (let i = 0; i < 7; i++) { const u = d.splash / 0.7, a = (i / 6 - 0.5) * 2; ctx.beginPath(); ctx.arc(sx + a * h * 0.7 * u, water - h * (1.5 - Math.abs(a) * 0.6) * 4 * u * (1 - u) * 0.8, h * 0.09, 0, Math.PI * 2); ctx.fill(); }
    ctx.globalAlpha = was;
  }
  if (d.is === 'walk') bather(ctx, x, y, h, SUITS[d.board]!, CAPS[d.board + 1]!, SKIN[d.board]!);
  else if (d.is === 'fall') {
    ctx.fillStyle = 'rgba(16,70,110,0.28)'; ctx.beginPath(); ctx.ellipse(x, water, h * 0.3, h * 0.12, 0, 0, Math.PI * 2); ctx.fill();
    flat(ctx, x, y - h * 0.4, h, -Math.PI / 2 - d.turn * Math.PI * 2, SUITS[d.board]!, CAPS[d.board + 1]!, SKIN[d.board]!);
  } else if (d.is === 'swim') swimmer(ctx, x, water, h, -1, CAPS[d.board + 1]!, SKIN[d.board]!, sec * 5, false);
}

/** Light on the water: short pale strokes that drift and fade. */
function glints(ctx: CanvasRenderingContext2D, L: number, T: number, tile: number, sec: number): void {
  ctx.lineWidth = Math.max(0.5, tile * 0.009);
  for (const [r, n] of [[POOL_PLACE.race, 26], [POOL_PLACE.dive, 8]] as const) {
    const w = r.x1 - r.x0 - 0.24, d = r.y1 - r.y0 - 0.16;
    for (let i = 0; i < n; i++) {
      const a = 0.5 + 0.5 * Math.sin(sec * 0.9 + i * 2.4);
      if (a < 0.1) continue;
      const x = L + (r.x0 + 0.05 + w * ((i * 0.618 + sec * 0.004) % 1)) * tile, y = T + (r.y0 + 0.1 + d * ((i * 0.377) % 1)) * tile;
      ctx.strokeStyle = `rgba(255,255,255,${(0.34 * a).toFixed(2)})`;
      ctx.beginPath(); ctx.moveTo(x, y); ctx.quadraticCurveTo(x + tile * 0.04, y - tile * 0.02, x + tile * 0.08, y); ctx.quadraticCurveTo(x + tile * 0.12, y + tile * 0.02, x + tile * 0.15, y); ctx.stroke();
    }
  }
}
