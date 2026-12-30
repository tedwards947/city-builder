// The drive-in cinema, 3×3 (the owner's pick, 2026-12-29): a 1950s screen tower, a snack bar and a garden round the bays.
// Drawn in code by art/clay-set/drivein (no painted art but the game's own trees), as layers over the empty lot: the film
// on the screen, and the cars in three lots.
//
// A few cars are there all day, so it is never an empty car park. Every so often it fills up, a film is on, and they
// go home again. That follows the city's ticks: still while the game is paused, nothing in the save. Each layer fades in
// and out, and only then does it ask for frames, so a quiet city can rest (render/frameReport.ts).
// With Reduce animation it stays as it is mid-film. Without a road nobody can get in.

import { ambientMoves } from '../ambient';
import { MOTION_FPS, noteMotion } from '../frameReport';
import { drawClaySprite } from './ClaySprites';
import { DRIVE_IN_META } from './driveInData';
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
/** Mid-film, everyone in: during the car cruise, and while nothing moves. */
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
  const s = sprites.get('film');
  if (s) drawClaySprite(ctx, s, L, T, 3 * tile);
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
  const shares = fades.step(ambientMoves() && !party ? driveInAt(tick) : FULL, now), was = ctx.globalAlpha;
  last = shares;
  LAYERS.forEach((name, k) => {
    const s = shares[k]! > 0 ? sprites.get(name) : undefined;
    if (!s) return;
    ctx.globalAlpha = was * shares[k]!;
    drawClaySprite(ctx, s, L, T, side);
  });
  ctx.globalAlpha = was;
  if (fades.moving) noteMotion(MOTION_FPS);
  return true;
}
