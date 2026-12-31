// The drive-in cinema, 3×3 (the owner's pick, 2026-12-29): a 1950s screen tower, a snack bar and a garden round the bays.
// Drawn in code by art/clay-set/drivein (no painted art but the game's own trees), as layers over the empty lot: the film
// on the screen, and the cars in three lots.
//
// A few cars are there all day, so it is never an empty car park. Every so often it fills up, a film is on, and they
// go home again. That follows the city's ticks: still while the game is paused, nothing in the save. Each layer fades in
// and out, and only then does it ask for frames, so a quiet city can rest (render/frameReport.ts).
// With Reduce animation it stays as it is mid-film. Without a road nobody can get in.
// Each showing is the next of four films (driveInFilms.ts); after dark they run one after another till morning.

import { ambientMoves } from '../ambient';
import { daylight } from '../daylight';
import { MOTION_FPS, noteMotion } from '../frameReport';
import { drawClaySprite, PLOT_ASPECT } from './ClaySprites';
import { DRIVE_IN_META } from './driveInData';
import { FILM_FPS, FILM_REEL, filmLight, filmPicture, type FilmLight } from './driveInFilms';
import { gameClockNow } from './stadiumField';
import { venueSprites } from './venueSprites';

/** In ticks (two a second at 1×): the quiet day, the cars arriving, the film, the cars leaving. */
const DAY = 68, ARRIVE = 24, FILM = 80, LEAVE = 20;
/** From one film to the next. */
export const DRIVE_IN_ROUND = DAY + ARRIVE + FILM + LEAVE;

/** Whether the film is on at `tick`, and which lots of cars are in: [film, first lot, second, third]. */
export function driveInAt(tick: number): [boolean, boolean, boolean, boolean] {
  const t = ((tick % DRIVE_IN_ROUND) + DRIVE_IN_ROUND) % DRIVE_IN_ROUND, start = DAY + ARRIVE, end = start + FILM;
  return [t >= start && t < end, true, t >= DAY && t < end + LEAVE - 4, t >= DAY + ARRIVE / 2 && t < end + LEAVE / 3];
}
/** Mid-film, everyone in: during the car cruise, after dark, and while nothing moves. */
const FULL = [true, true, true, true] as const;

/** Milliseconds a layer takes to fade in or out; and with no draw for this long (off screen), it changes at once. */
const FADE = 1200, UNSEEN = 1500;

/** Layers that fade between shown and not. */
export class Fades {
  private readonly on: boolean[] = [];
  private readonly since: number[] = [];
  private last = -Infinity;
  /** Any layer was part way on the last step: the next frame looks different. */
  moving = false;
  /** How much of each layer shows at `now` (ms), 0 to 1. */
  step(want: readonly boolean[], now: number): number[] {
    const seen = now - this.last <= UNSEEN;
    this.last = now;
    this.moving = false;
    return want.map((w, k) => {
      if (this.on[k] !== w) { this.since[k] = seen && this.on[k] !== undefined ? now : -Infinity; this.on[k] = w; }
      const f = Math.min(1, (now - this.since[k]!) / FADE);
      if (f < 1) this.moving = true;
      return w ? f : 1 - f;
    });
  }
}

const sprites = venueSprites('drivein', DRIVE_IN_META);

const LAYERS = ['film', 'cars-1', 'cars-2', 'cars-3'] as const;
/** One drive-in to a city. */
let fades = new Fades(), of = -1;
/** How much of each layer showed when the drive-in was last drawn: the film first. */
let last: readonly number[] = [0, 0, 0, 0];
export const driveInShares = (): readonly number[] => last;

/** The film alone, for the night: it shines (clay/venueGlow.ts). */
export function drawFilm(ctx: CanvasRenderingContext2D, L: number, T: number, tile: number): void {
  const { x, y, w, h } = screenAt(L, T, tile), im = moves(tile) ? filmPicture(reel.no, reel.sec, w * (ctx.getTransform().a || 1)) : null;
  if (im) { ctx.drawImage(im, x, y, w, h); return; }
  const s = sprites.get('film');
  if (s) drawClaySprite(ctx, s, L, T, 3 * tile);
}
/** The colour the film throws now; null: the still picture's. */
export const filmGlow = (tile: number): FilmLight | null => (moves(tile) ? filmLight(reel.no, reel.sec) : null);

/** The screen on the drive-in's pictures, in their pixels. */
const SCREEN = { x: 99, y: 48.2, w: 157, h: 36.6 } as const;
export function screenAt(L: number, T: number, tile: number): { x: number; y: number; w: number; h: number } {
  const { left, right, bottom } = DRIVE_IN_META, k = 3 * tile / (right - left + 1);
  return { x: L + (SCREEN.x - left) * k, y: T + 3 * tile - (bottom + 1 - SCREEN.y) * k / PLOT_ASPECT, w: SCREEN.w * k, h: SCREEN.h * k / PLOT_ASPECT };
}
/** Whether any of it is on the canvas: a film nobody sees asks for no frames. */
function screenInView(ctx: CanvasRenderingContext2D, L: number, T: number, tile: number): boolean {
  const { x, y, w, h } = screenAt(L, T, tile), k = ctx.getTransform().a || 1;
  return x + w > 0 && y + h > 0 && x * k < ctx.canvas.width && y * k < ctx.canvas.height;
}
/** Smaller than this (px a tile) the screen shows one still picture, as it does with Reduce animation. */
const FILM_FROM = 18;
const moves = (tile: number): boolean => tile >= FILM_FROM && ambientMoves();
/** The film on now, and how many seconds in; it stands still while the game does. */
const reel = { no: -1, from: 0, sec: 0, on: false };
/** The next film for each showing, and when one ends with the screen still on. */
function roll(on: boolean, tick: number): void {
  const sec = gameClockNow();
  if (on && (!reel.on || sec - reel.from >= FILM_REEL || sec < reel.from)) { reel.no = reel.no < 0 ? Math.floor(tick / DRIVE_IN_ROUND) : reel.no + 1; reel.from = sec; }
  reel.on = on; reel.sec = sec - reel.from;
}

/**
 * Draws the drive-in anchored at tile `anchor`, its plot's top-left at (L, T), `tile` px a tile. `open`: it has a road;
 * `party`: the car cruise is on.
 * `now` in ms. False (nothing drawn) while the art loads, so the stand-in shows.
 */
export function drawDriveIn(ctx: CanvasRenderingContext2D, anchor: number, open: boolean, party: boolean, tick: number, L: number, T: number, tile: number, now: number): boolean {
  const base = sprites.base('lot');
  if (!base) return false;
  const side = 3 * tile;
  drawClaySprite(ctx, base.sprite, L, T, side);
  if (!open) { last = [0, 0, 0, 0]; return true; }
  if (of !== anchor) { fades = new Fades(); of = anchor; }
  const shares = fades.step(ambientMoves() && !party && daylight().dark < 0.4 ? driveInAt(tick) : FULL, now), was = ctx.globalAlpha;
  last = shares;
  roll(shares[0]! > 0, tick);
  if (shares[0]! > 0 && moves(tile) && screenInView(ctx, L, T, tile)) noteMotion(FILM_FPS);
  LAYERS.forEach((name, k) => {
    if (k === 0) { if (shares[0]! > 0) { ctx.globalAlpha = was * shares[0]!; drawFilm(ctx, L, T, tile); } return; }
    const s = shares[k]! > 0 ? sprites.get(name) : undefined;
    if (!s) return;
    ctx.globalAlpha = was * shares[k]!;
    drawClaySprite(ctx, s, L, T, side);
  });
  ctx.globalAlpha = was;
  if (fades.moving) noteMotion(MOTION_FPS);
  return true;
}
