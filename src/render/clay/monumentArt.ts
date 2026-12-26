// The Herculean Games' monument, 2×2 (the owner's pick M, 2026-12-25): a small domed temple only a host city can have, its
// dome gold, silver or bronze to match the city's result. Drawn in code by art/clay-set/games (no painted art).
//
// Its visitors are pictures of their own laid over it. They and the glint on the dome show from close enough only; the
// glint stands still while the game is paused and is left out with reduced motion.
//
// NOT IN THE GAME YET: the engine adds the building with the Games. The pictures load when a monument is first drawn.

import { artImage, noteMotion, MOTION_FPS } from '../frameReport';
import { drawClaySprite, plainClaySprite, type ClaySprite } from './ClaySprites';
import { MONUMENT_DOME, MONUMENT_META } from './monumentData';

export type Medal = 'gold' | 'silver' | 'bronze';

/** Tile sizes (px) between which the visitors fade in. */
const FROM = 14, FULL = 20;
const TILES = 2;

const sprites = new Map<string, ClaySprite>();
let loading = false;
function load(): void {
  if (loading || typeof Image === 'undefined') return;
  loading = true;
  for (const name of ['gold', 'gold-a', 'gold-b', 'silver', 'bronze']) {
    const img = artImage();
    img.onload = () => { sprites.set(name, plainClaySprite('monument/' + name, img, MONUMENT_META)); };
    img.src = `${import.meta.env.BASE_URL}sprites/clay/monument/${name}.png`;
  }
}

const reduced = typeof matchMedia === 'function' ? matchMedia('(prefers-reduced-motion: reduce)') : null;

/** Seconds from one glint to the next, and how long it takes to cross the dome. */
const EVERY = 9, CROSS = 1.8;
/** How far across the dome the glint is, 0–1, or -1 between glints. */
export function glintAt(sec: number): number {
  const t = ((sec % EVERY) + EVERY) % EVERY;
  return t < CROSS ? t / CROSS : -1;
}

/**
 * Draws the monument with its plot's top-left at (L, T), `tile` px a tile. `sec`: the game clock (stadiumField.ts);
 * `moving`: it runs. False (nothing drawn) while the art loads, so the stand-in shows.
 */
export function drawMonument(ctx: CanvasRenderingContext2D, medal: Medal, L: number, T: number, tile: number, sec: number, moving: boolean): boolean {
  load();
  const base = sprites.get(medal);
  if (!base) return false;
  const side = TILES * tile;
  drawClaySprite(ctx, base, L, T, side);
  if (tile <= FROM) return true;
  const was = ctx.globalAlpha;
  ctx.globalAlpha = was * Math.min(1, (tile - FROM) / (FULL - FROM));
  for (const half of ['gold-a', 'gold-b']) { const people = sprites.get(half); if (people) drawClaySprite(ctx, people, L, T, side); }
  const g = reduced?.matches ? -1 : glintAt(sec);
  if (g >= 0) {
    const d = MONUMENT_DOME, x = L + d.x * tile, y = T + d.y * tile, r = d.r * tile, at = x + (g * 2.8 - 1.4) * r, w = r * 0.34, lean = r * 0.45;
    ctx.globalAlpha *= Math.sin(g * Math.PI);
    ctx.save(); ctx.beginPath(); ctx.arc(x, y, r, 0, Math.PI * 2); ctx.clip();
    // Across a slanted band: along the line at right angles to it.
    const band = ctx.createLinearGradient(at - w, y - w * lean / r, at + w, y + w * lean / r);
    band.addColorStop(0, 'rgba(255,250,232,0)'); band.addColorStop(0.5, 'rgba(255,250,232,0.55)'); band.addColorStop(1, 'rgba(255,250,232,0)');
    ctx.fillStyle = band; ctx.fillRect(x - r, y - r, 2 * r, 2 * r); ctx.restore();
    if (moving) noteMotion(MOTION_FPS);
  }
  ctx.globalAlpha = was;
  return true;
}
