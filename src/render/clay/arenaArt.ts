// The Herculean Games' arena, 4×4 (the owner's pick G, 2026-12-25): a ring of marble arches with a striped awning.
// Drawn in code by art/clay-set/games (no painted art), a picture for each use:
//   sport     the Games: a basketball court, with a game on it (clay/basketball.ts) while there is a crowd
//   concert   what the city keeps: a stage, with a band and moving lights while there is a crowd
//   theatre   the same with a play on; match: the court again, in the city's awning; quiet: nothing on, two cleaners
// Which of the city's four is on, and the change from one to the next, is clay/arenaShows.ts (`drawArenaShow`).
//
// The people are pictures of their own laid over it (half the crowd, then the rest), so a quiet arena is empty. People,
// players and lights show from close enough only, stand still while the game is paused and with reduced motion.
//
// NOT IN THE GAME YET: the engine adds the building with the Games. The pictures load when an arena is first drawn.

import { artImage, noteMotion, MOTION_FPS } from '../frameReport';
import { ARENA_META, ARENA_PLACE } from './arenaData';
import type { ShowNow } from './arenaShows';
import { basketballAt, COURT_D, COURT_W, SIDE } from './basketball';
import { drawClaySprite, plainClaySprite, type ClaySprite } from './ClaySprites';

export type ArenaUse = 'sport' | 'concert' | 'theatre' | 'match' | 'quiet';
export interface ArenaLook { use: ArenaUse; /** How much of the crowd is in: 0 none (and nothing on), 1 some, 2 all. */ crowd: 0 | 1 | 2 }

/** Tile sizes (px) between which the people fade in. */
const FROM = 14, FULL = 20;
const TILES = 4;

const sprites = new Map<string, ClaySprite>();
let loading = false;
function load(): void {
  if (loading || typeof Image === 'undefined') return;
  loading = true;
  for (const name of ['sport', 'sport-a', 'sport-b', 'concert', 'concert-a', 'concert-b', 'theatre', 'theatre-a', 'theatre-b', 'match', 'quiet']) {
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
  return draw(ctx, look.use, look.crowd / 2, look.crowd ? 1 : 0, null, 0, L, T, tile, sec, moving);
}

/** The same once the Games are over: whatever is on now (arenaShows.ts), or the change to the next. */
export function drawArenaShow(ctx: CanvasRenderingContext2D, show: ShowNow, L: number, T: number, tile: number, sec: number, moving: boolean): boolean {
  return draw(ctx, show.use, show.full, show.act, show.next, show.turn, L, T, tile, sec, moving);
}

function draw(ctx: CanvasRenderingContext2D, use: ArenaUse, full: number, act: number, next: ArenaUse | null, turn: number, L: number, T: number, tile: number, sec: number, moving: boolean): boolean {
  load();
  const base = sprites.get(use);
  if (!base) return false;
  const side = TILES * tile, after = turn > 0 && next ? sprites.get(next) : undefined;
  drawClaySprite(ctx, base, L, T, side);
  if (after) {
    // Only the floor differs, so only the awning's opening is drawn again.
    const e = ARENA_PLACE.eye;
    ctx.save(); ctx.globalAlpha *= turn; ctx.beginPath(); ctx.arc(L + e.x * tile, T + e.y * tile, e.r * tile, 0, Math.PI * 2); ctx.clip();
    drawClaySprite(ctx, after, L, T, side); ctx.restore();
  }
  if (full + act + turn === 0 || tile <= FROM) return true;
  const still = reduced?.matches ?? false, s = still ? 6 : sec, was = ctx.globalAlpha, alpha = was * Math.min(1, (tile - FROM) / (FULL - FROM));
  const game = use === 'sport' || use === 'match' ? basketballAt(s) : null, eye = ARENA_PLACE.eye;
  for (const half of [0, 1]) {
    // The first half are in before the second start to come.
    const there = Math.min(1, full * 2 - half), people = there > 0 ? sprites.get((use === 'match' ? 'sport' : use) + (half ? '-b' : '-a')) : undefined;
    if (!people) continue;
    ctx.globalAlpha = alpha * there;
    drawClaySprite(ctx, people, L, T, side);
    // Up out of the seats at a basket; to the beat at a concert. Only those inside, by the awning's opening.
    const up = still ? 0 : use === 'theatre' ? (sceneAt(s).bow ? Math.abs(Math.sin(s * 7 + half * 1.4)) * 0.45 : 0) : game ? (game.scored < 2.4 ? Math.abs(Math.sin(game.scored * 5 + half * 1.2)) * (1 - game.scored / 2.4) : 0) : Math.max(0, Math.sin(s * 6.2 + half * Math.PI)) * 0.6;
    if (up * act < 0.05) continue;
    ctx.save();
    ctx.beginPath(); ctx.arc(L + eye.x * tile, T + eye.y * tile, eye.r * tile, 0, Math.PI * 2); ctx.clip();
    drawClaySprite(ctx, people, L, T - up * act * 0.045 * tile, side);
    ctx.restore();
  }
  ctx.save();
  ctx.globalAlpha = alpha * act;
  ctx.beginPath(); ctx.arc(L + eye.x * tile, T + eye.y * tile, eye.r * tile, 0, Math.PI * 2); ctx.clip();
  if (act <= 0) { /* nobody on */ } else if (game) drawGame(ctx, game, L, T, tile);
  else if (use === 'theatre') drawPlay(ctx, L, T, tile, s, alpha * act);
  else if (use === 'quiet') drawCleaners(ctx, L, T, tile, s);
  else drawBand(ctx, L, T, tile, s, alpha * act);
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

/** Seconds of the play before it starts again: a duel under the balcony, then the bow. */
const PLAY = 22, BOW = 17;
export interface Scene { bow: boolean; /** The two duellists, across the stage 0–1. */ left: number; right: number; /** How high each sword is, −1–1. */ a: number; b: number }
export function sceneAt(sec: number): Scene {
  const t = ((sec % PLAY) + PLAY) % PLAY, bow = t > BOW && t < PLAY - 0.8;
  // They end the duel, and start it, where they take the bow.
  const on = Math.min(1, Math.max(0, Math.min(t / 1.2, (BOW - t) / 1.2))), mid = 0.55 + 0.12 * Math.sin(t * 0.75) * on, gap = 0.2 + on * (0.03 + 0.045 * Math.sin(t * 2.6));
  return { bow, left: mid - gap / 2, right: mid + gap / 2, a: on * Math.sin(t * 5.2), b: on * Math.sin(t * 5.2 + 2.2) };
}

/** The play: two duellists, somebody on the balcony, and warm light on them. */
function drawPlay(ctx: CanvasRenderingContext2D, L: number, T: number, tile: number, sec: number, alpha: number): void {
  const { stage, balcony } = ARENA_PLACE, h = HEIGHT * 1.15 * tile, m = sceneAt(sec), y = T + (stage.y0 + (stage.y1 - stage.y0) * 0.8) * tile, X = (k: number): number => L + (stage.x0 + (stage.x1 - stage.x0) * k) * tile;
  ctx.globalCompositeOperation = 'lighter';
  for (const [x, foot, r] of [[(X(m.left) + X(m.right)) / 2, y, 0.3], [L + balcony.x * tile, T + balcony.y * tile, 0.15]] as const) {
    const g = ctx.createRadialGradient(x, foot, 0, x, foot, r * tile);
    g.addColorStop(0, 'rgba(255,214,140,0.42)'); g.addColorStop(1, 'rgba(255,214,140,0)');
    ctx.fillStyle = g; ctx.fillRect(x - r * tile, foot - r * tile, 2 * r * tile, 2 * r * tile);
  }
  ctx.globalCompositeOperation = 'source-over'; ctx.globalAlpha = alpha;
  person(ctx, L + balcony.x * tile + Math.sin(sec * 0.9) * h * 0.15, T + balcony.y * tile, h * 0.95, '#f4e6ee', '#f4e6ee', SKIN[2]!, 0, m.bow ? 1 : 0.3 + 0.3 * Math.sin(sec * 1.7));
  for (const side of [-1, 1]) {
    const x = X(side < 0 ? m.left : m.right), lift = side < 0 ? m.a : m.b, step = Math.sin((side < 0 ? m.left : m.right) * 60);
    // A cape behind them, then the player, then the sword.
    ctx.fillStyle = side < 0 ? '#7d2f3a' : '#2c4a7c'; ctx.beginPath(); ctx.moveTo(x, y - h * 0.78); ctx.lineTo(x + side * h * (0.42 + 0.06 * step), y - h * 0.12); ctx.lineTo(x + side * h * 0.05, y - h * 0.1); ctx.closePath(); ctx.fill();
    person(ctx, x, y, h * (m.bow ? 0.88 : 1), side < 0 ? '#c8453c' : '#4f86c8', '#2f2a30', SKIN[side < 0 ? 0 : 1]!, step, m.bow ? 0.9 : 0);
    if (m.bow) continue;
    const hx = x - side * h * 0.24, hy = y - h * 0.52, a = 0.45 + 0.5 * lift;
    ctx.strokeStyle = '#f2f4f7'; ctx.lineWidth = Math.max(0.8, h * 0.07); ctx.lineCap = 'round';
    ctx.beginPath(); ctx.moveTo(hx, hy); ctx.lineTo(hx - side * Math.cos(a) * h * 0.62, hy - Math.sin(a) * h * 0.62); ctx.stroke();
  }
}

/** Nothing on: two people sweeping the floor, up one board and down the next. */
function drawCleaners(ctx: CanvasRenderingContext2D, L: number, T: number, tile: number, sec: number): void {
  const h = HEIGHT * tile, { eye } = ARENA_PLACE;
  for (const i of [0, 1]) {
    const t = sec * 0.16 + i * 2.6, dir = Math.cos(t) > 0 ? 1 : -1, x = L + (eye.x + 0.55 * Math.sin(t)) * tile, y = T + (1.62 + i * 0.3 + 0.03 * Math.sin(t * 0.7)) * tile, push = Math.sin(sec * 3 + i * 2), bx = x + dir * h * (0.55 + 0.14 * push);
    ctx.strokeStyle = '#e2c98f'; ctx.lineWidth = Math.max(0.7, h * 0.06); ctx.beginPath(); ctx.moveTo(x + dir * h * 0.1, y - h * 0.62); ctx.lineTo(bx, y - h * 0.04); ctx.stroke();
    ctx.fillStyle = '#c8453c'; ctx.fillRect(bx - h * 0.14, y - h * 0.08, h * 0.28, h * 0.12);
    person(ctx, x, y, h, '#4f8fb0', '#39506a', SKIN[i * 3]!, Math.sin(t * 34) * Math.min(1, Math.abs(Math.cos(t)) * 2), 0);
  }
}
