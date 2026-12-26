// The Herculean Games' monument, 2×2 (the owner's pick M, 2026-12-25): a small domed temple only a host city can have, its
// dome gold, silver or bronze to match the city's result. Drawn in code by art/clay-set/games (no painted art).
//
// Its visitors are pictures of their own laid over it, and show from close enough only. Nothing on it moves.
//
// NOT IN THE GAME YET: the engine adds the building with the Games. The pictures load when a monument is first drawn.

import { artImage } from '../frameReport';
import { drawClaySprite, plainClaySprite, type ClaySprite } from './ClaySprites';
import { MONUMENT_META } from './monumentData';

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

/**
 * Draws the monument with its plot's top-left at (L, T), `tile` px a tile. False (nothing drawn) while the art loads, so
 * the stand-in shows.
 */
export function drawMonument(ctx: CanvasRenderingContext2D, medal: Medal, L: number, T: number, tile: number): boolean {
  load();
  const base = sprites.get(medal);
  if (!base) return false;
  const side = TILES * tile;
  drawClaySprite(ctx, base, L, T, side);
  if (tile <= FROM) return true;
  const was = ctx.globalAlpha;
  ctx.globalAlpha = was * Math.min(1, (tile - FROM) / (FULL - FROM));
  for (const half of ['gold-a', 'gold-b']) { const people = sprites.get(half); if (people) drawClaySprite(ctx, people, L, T, side); }
  ctx.globalAlpha = was;
  return true;
}
