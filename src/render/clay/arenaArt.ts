// The Herculean Games' arena, 4×4 (the owner's pick G, 2026-12-25): a ring of marble arches with a striped awning.
// Drawn in code by art/clay-set/games (no painted art), a picture for each use:
//   sport     the Games: a basketball court, with a game on it (clay/basketball.ts) while there is a crowd
//   concert   what the city keeps: a stage, with a band and moving lights while there is a crowd
//
// The people are pictures of their own laid over it (half the crowd, then the rest), so a quiet arena is empty. People,
// players and lights show from close enough only, stand still while the game is paused and with reduced motion.
//
// NOT IN THE GAME YET: the engine adds the building with the Games. The pictures load when an arena is first drawn.

import { artImage, noteMotion, MOTION_FPS } from '../frameReport';
import { ARENA_META, ARENA_PLACE } from './arenaData';
import { basketballAt, COURT_D, COURT_W, SIDE } from './basketball';
import { drawClaySprite, plainClaySprite, type ClaySprite } from './ClaySprites';

export type ArenaUse = 'sport' | 'concert';
export interface ArenaLook { use: ArenaUse; /** How much of the crowd is in: 0 none (and nothing on), 1 some, 2 all. */ crowd: 0 | 1 | 2 }

/** Tile sizes (px) between which the people fade in. */
const FROM = 14, FULL = 20;
const TILES = 4;

const sprites = new Map<string, ClaySprite>();
let loading = false;
function load(): void {
  if (loading || typeof Image === 'undefined') return;
  loading = true;
  for (const name of ['sport', 'sport-a', 'sport-b', 'concert', 'concert-a', 'concert-b']) {
    const img = artImage();
    img.onload = () => { sprites.set(name, plainClaySprite('arena/' + name, img, ARENA_META)); };
    img.src = `${import.meta.env.BASE_URL}sprites/clay/arena/${name}.png`;
  }
}

const reduced = typeof matchMedia === 'function' ? matchMedia('(prefers-reduced-motion: reduce)') : null;

/**
 * Draws the arena with its plot's top-left at (L, T), `tile` px a tile. `sec`: the game clock (stadiumField.ts);
 * `moving`: it runs. False (nothing drawn) while the art loads, so the stand-in shows.
 */
export function drawArena(ctx: CanvasRenderingContext2D, look: ArenaLook, L: number, T: number, tile: number, sec: number, moving: boolean): boolean {
  load();
  const base = sprites.get(look.use);
  if (!base) return false;
  const side = TILES * tile;
  drawClaySprite(ctx, base, L, T, side);
  if (look.crowd === 0 || tile <= FROM) return true;
  const still = reduced?.matches ?? false, s = still ? 6 : sec, was = ctx.globalAlpha, alpha = was * Math.min(1, (tile - FROM) / (FULL - FROM));
  const game = look.use === 'sport' ? basketballAt(s) : null, eye = ARENA_PLACE.eye;
  ctx.globalAlpha = alpha;
  for (const half of look.crowd === 2 ? [0, 1] : [0]) {
    const people = sprites.get(look.use + (half ? '-b' : '-a'));
    if (!people) continue;
    drawClaySprite(ctx, people, L, T, side);
    // Up out of the seats at a basket; to the beat at a concert. Only those inside, by the awning's opening.
    const up = still ? 0 : game ? (game.scored < 2.4 ? Math.abs(Math.sin(game.scored * 5 + half * 1.2)) * (1 - game.scored / 2.4) : 0) : Math.max(0, Math.sin(s * 6.2 + half * Math.PI)) * 0.6;
    if (up < 0.05) continue;
    ctx.save();
    ctx.beginPath(); ctx.arc(L + eye.x * tile, T + eye.y * tile, eye.r * tile, 0, Math.PI * 2); ctx.clip();
    drawClaySprite(ctx, people, L, T - up * 0.045 * tile, side);
    ctx.restore();
  }
  ctx.save();
  ctx.beginPath(); ctx.arc(L + eye.x * tile, T + eye.y * tile, eye.r * tile, 0, Math.PI * 2); ctx.clip();
  if (game) drawGame(ctx, game, L, T, tile); else drawBand(ctx, L, T, tile, s, alpha);
  ctx.restore();
  ctx.globalAlpha = was;
  if (moving && !still) noteMotion(MOTION_FPS);
  return true;
}

/** A person standing at (x, y), `h` px tall: legs, shirt and head. `swing` −1–1 moves the legs; `arms` 0–1 lifts them. */
function person(ctx: CanvasRenderingContext2D, x: number, y: number, h: number, shirt: string, legs: string, head: string, swing: number, arms: number): void {
  const w = h * 0.42;
  ctx.fillStyle = 'rgba(30,20,10,0.28)'; ctx.fillRect(x - w * 0.45, y - h * 0.06, w * 1.4, h * 0.16);
  ctx.fillStyle = legs;
  ctx.fillRect(x - w * 0.42 + swing * h * 0.1, y - h * 0.36, w * 0.34, h * 0.36); ctx.fillRect(x + w * 0.08 - swing * h * 0.1, y - h * 0.36, w * 0.34, h * 0.36);
  ctx.fillStyle = shirt; ctx.fillRect(x - w * 0.5, y - h * 0.76, w, h * 0.46);
  if (arms > 0) { ctx.fillStyle = head; ctx.fillRect(x - w * 0.62, y - h * (0.7 + 0.42 * arms), w * 0.22, h * 0.4); ctx.fillRect(x + w * 0.4, y - h * (0.7 + 0.42 * arms), w * 0.22, h * 0.4); }
  ctx.fillStyle = head; ctx.beginPath(); ctx.arc(x, y - h * 0.86, h * 0.16, 0, Math.PI * 2); ctx.fill();
}

// White against navy: apart from each other and from the orange floor.
const SHIRT = ['#ffffff', '#1f2f63'], SHORTS = ['#d8483e', '#f2c53d'], SKIN = ['#e8b993', '#8c5f42', '#c99069', '#6d4630', '#dba67e'];
const HEIGHT = 0.125;
const order = Array.from({ length: SIDE * 2 }, (_, i) => i);

function drawGame(ctx: CanvasRenderingContext2D, m: ReturnType<typeof basketballAt>, L: number, T: number, tile: number): void {
  const c = ARENA_PLACE.court, X = (x: number): number => L + (c.x0 + x / COURT_W * (c.x1 - c.x0)) * tile, Y = (y: number): number => T + (c.y0 + y / COURT_D * (c.y1 - c.y0)) * tile;
  const h = HEIGHT * tile, p = m.players, metre = (c.x1 - c.x0) / COURT_W * tile;
  order.sort((a, b) => p[a * 2 + 1]! - p[b * 2 + 1]!);
  for (const i of order) {
    const x = p[i * 2]!, y = p[i * 2 + 1]!, side = i < SIDE ? 0 : 1, shoots = m.shooter === i;
    // The legs swing with the ground covered, so they stop when the player does.
    person(ctx, X(x), Y(y) - (shoots ? h * 0.18 : 0), h, SHIRT[side]!, SHORTS[side]!, SKIN[i * 3 % 5]!, Math.sin((x + y) * 2.6 + i), shoots ? 1 : 0);
  }
  const bx = X(m.ball[0]!), by = Y(m.ball[1]!), up = m.ball[2]! * metre * 0.9;
  if (m.ball[2]! > 1.5) { ctx.fillStyle = 'rgba(30,20,10,0.25)'; ctx.beginPath(); ctx.ellipse(bx, by, h * 0.13, h * 0.06, 0, 0, Math.PI * 2); ctx.fill(); }
  ctx.fillStyle = '#5a2408'; ctx.beginPath(); ctx.arc(bx, by - up, h * 0.16, 0, Math.PI * 2); ctx.fill();
  ctx.fillStyle = '#ff9436'; ctx.beginPath(); ctx.arc(bx, by - up, h * 0.12, 0, Math.PI * 2); ctx.fill();
}

const LIGHTS = ['#ff4f8b', '#ffd24a', '#45d6ff', '#a56bff', '#45d6ff', '#ffd24a', '#ff4f8b'];
/** The band, the screen behind it and the lights. The lights sweep slowly and never flash. */
function drawBand(ctx: CanvasRenderingContext2D, L: number, T: number, tile: number, sec: number, alpha: number): void {
  const { stage, screen, rig } = ARENA_PLACE, h = HEIGHT * 1.1 * tile, sw = stage.x1 - stage.x0;
  const X = (k: number): number => L + (stage.x0 + sw * k) * tile, Y = (k: number): number => T + (stage.y0 + (stage.y1 - stage.y0) * k) * tile;
  const bars = 12, bw = screen.w / bars, tall = screen.h * 0.76;   // the rig hides the foot of the screen
  for (let i = 0; i < bars; i++) {
    const v = 0.35 + 0.3 * Math.sin(sec * 3.1 + i * 0.9) * Math.sin(sec * 1.3 + i * 2.1) + 0.25 * Math.sin(sec * 6.2) * (i % 2 ? 1 : -1) * 0.5;
    ctx.fillStyle = LIGHTS[i % 4]!;
    ctx.fillRect(L + (screen.x + bw * (i + 0.18)) * tile, T + (screen.y + tall * (1 - v)) * tile, bw * 0.64 * tile, tall * v * tile);
  }
  const beat = Math.abs(Math.sin(sec * 6.2 / 2));
  person(ctx, X(0.5), Y(0.36) - h * 0.1, h, '#e98a3a', '#2a2c33', SKIN[1]!, 0, beat * 0.8);
  person(ctx, X(0.25), Y(0.52), h, '#5fc7a6', '#2a2c33', SKIN[2]!, 0, 0);
  const guitar = (k: number, body: string, shirt: string, phase: number): void => {
    const x = X(k) + Math.sin(sec * 1.1 + phase) * h * 0.35, y = Y(0.82) - Math.max(0, Math.sin(sec * 6.2 + phase)) * h * 0.08;
    person(ctx, x, y, h, shirt, '#2a2c33', SKIN[phase % 5]!, 0, 0);
    ctx.fillStyle = body; ctx.fillRect(x - h * 0.24, y - h * 0.54, h * 0.32, h * 0.2);
    ctx.fillStyle = '#d9b98a'; ctx.fillRect(x + h * 0.06, y - h * 0.52, h * 0.36, h * 0.07);
  };
  guitar(0.36, '#c8453c', '#f4f0e6', 3); guitar(0.68, '#3f78c4', '#d8483e', 0);
  const sing = X(0.52) + Math.sin(sec * 0.7) * h * 0.9;
  person(ctx, sing, Y(0.95), h * 1.08, '#ffd24a', '#3a2a55', SKIN[4]!, Math.sin(sec * 3.1) * 0.6, 0.35 + 0.35 * Math.sin(sec * 1.4));
  // The beams, from the lamps on the rig to a pool on the crowd.
  ctx.globalCompositeOperation = 'lighter';
  for (let i = 0; i < LIGHTS.length; i++) {
    const x = L + (rig.x0 + (rig.x1 - rig.x0) * i / (LIGHTS.length - 1)) * tile, y = T + rig.y * tile;
    const tx = x + Math.sin(sec * 0.8 + i * 0.9) * 0.42 * tile, ty = T + (1.72 + 0.16 * Math.sin(sec * 0.6 + i * 1.7)) * tile, r = 0.13 * tile;
    ctx.globalAlpha = alpha * 0.13; ctx.fillStyle = LIGHTS[i]!;
    ctx.beginPath(); ctx.moveTo(x - 0.015 * tile, y); ctx.lineTo(x + 0.015 * tile, y); ctx.lineTo(tx + r, ty); ctx.ellipse(tx, ty, r, r * 0.5, 0, 0, Math.PI); ctx.closePath(); ctx.fill();
    // Its pool fades out to the edge.
    const pool = ctx.createRadialGradient(tx, ty, 0, tx, ty, r * 1.7);
    pool.addColorStop(0, LIGHTS[i]!); pool.addColorStop(1, LIGHTS[i]! + '00');
    ctx.globalAlpha = alpha * 0.36; ctx.fillStyle = pool; ctx.fillRect(tx - r * 1.7, ty - r * 1.7, r * 3.4, r * 3.4);
    ctx.fillStyle = LIGHTS[i]!;
    ctx.globalAlpha = alpha; ctx.beginPath(); ctx.arc(x, y, 0.018 * tile, 0, Math.PI * 2); ctx.fill();
  }
  ctx.globalCompositeOperation = 'source-over';
  ctx.globalAlpha = alpha;
}
