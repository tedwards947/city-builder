// The drive-in cinema, 3×3 (the owner's pick, 2026-12-29): a 1950s screen tower, a snack bar and a garden round the bays.
// Drawn in code by art/clay-set/drivein (no painted art but the game's own trees), as layers over the empty lot: the film
// on the screen, and the cars in three lots.
//
// A few cars are there all day, so it is never an empty car park. Every so often it fills up, a film is on, and they
// go home again. That follows the game clock (stadiumField.ts): still while the game is paused, nothing in the save.
// With Reduce animation it stays as it is mid-film. Without a road nobody can get in.

import { ambientMoves } from '../ambient';
import { MOTION_FPS, noteMotion, STEPPED_FPS } from '../frameReport';
import { drawClaySprite } from './ClaySprites';
import { DRIVE_IN_META } from './driveInData';
import { venueSprites } from './venueSprites';

/** Seconds of the game clock: the quiet day, the cars arriving, the film, the cars leaving. */
const DAY = 34, ARRIVE = 12, FILM = 40, LEAVE = 10, FADE = 1.2;
/** From one film to the next. */
export const DRIVE_IN_ROUND = DAY + ARRIVE + FILM + LEAVE;
/** The moment shown while nothing moves: mid-film. */
const STILL = DAY + ARRIVE + FILM / 2;

const ramp = (t: number, from: number, len: number): number => Math.max(0, Math.min(1, (t - from) / len));

/** What the drive-in shows at `sec`: how much of each lot of cars is in, and of the film is on, 0 to 1. */
export function driveInAt(sec: number): { cars: [number, number, number]; film: number } {
  const t = ((sec % DRIVE_IN_ROUND) + DRIVE_IN_ROUND) % DRIVE_IN_ROUND, start = DAY + ARRIVE, end = start + FILM;
  const lot = (into: number, out: number): number => Math.min(ramp(t, into, FADE), 1 - ramp(t, out, FADE));
  return {
    cars: [1, lot(DAY, end + LEAVE - FADE), lot(DAY + ARRIVE / 2, end + LEAVE / 3)],
    film: Math.min(ramp(t, start, FADE), 1 - ramp(t, end - FADE, FADE)),
  };
}

const sprites = venueSprites('drivein', DRIVE_IN_META);

/**
 * Draws the drive-in with its plot's top-left at (L, T), `tile` px a tile. `open`: it has a road. `sec`: the game clock;
 * `moving`: it runs. False (nothing drawn) while the art loads, so the stand-in shows.
 */
export function drawDriveIn(ctx: CanvasRenderingContext2D, open: boolean, L: number, T: number, tile: number, sec: number, moving: boolean): boolean {
  const base = sprites.base('lot');
  if (!base) return false;
  const side = 3 * tile;
  drawClaySprite(ctx, base.sprite, L, T, side);
  if (!open) return true;
  const live = ambientMoves(), { cars, film } = driveInAt(live ? sec : STILL), was = ctx.globalAlpha;
  let fading = false;
  const layer = (name: string, share: number): void => {
    if (share <= 0) return;
    const s = sprites.get(name);
    if (!s) return;
    if (share < 1) fading = true;
    ctx.globalAlpha = was * share;
    drawClaySprite(ctx, s, L, T, side);
  };
  layer('film', film);
  cars.forEach((share, k) => layer('cars-' + (k + 1), share));
  ctx.globalAlpha = was;
  if (moving && live) noteMotion(fading ? MOTION_FPS : STEPPED_FPS);
  return true;
}
