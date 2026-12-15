// The landmarks' painted art (LATE_GAME_DESIGN.md §1; owner's picks 2026-12-09, review/lm-art). Each is a clay
// sprite `landmarks/<name>` cut out by art/clay-set/cutout.mjs from a picture painted over a true-scale massing
// guide, its plot the landmark's whole footprint (BALANCE.landmarks.kinds[kind].size). Landmarks are never turned,
// so one picture each. A landmark with no art yet keeps its placeholder block (bigBuildings.ts drawBigStandIn).

import { landmarkRow } from '../../sim/landmarks';
import { drawClaySprite, landmarkClaySprite } from './ClaySprites';

/** The art for each landmark, by its id in BALANCE.landmarks.kinds. */
const ART: Record<string, string> = {
  gardenTower: 'garden-tower', marketHall: 'market-hall', officeTower: 'signature-office', logisticsHub: 'logistics-hub',
  brewery: 'mudweiser',
  riversideLofts: 'riverside-lofts', megaMall: 'mega-mall', grandHotel: 'grand-hotel', researchPark: 'research-park', filmStudio: 'uniformal-studios',
};

/**
 * Draws landmark `kind`'s art on its footprint, `w` × `d` tiles with its north-west corner at screen (sx, sy), `T`
 * pixels a tile. False (nothing drawn) for a landmark with no art, or while its art loads.
 */
export function drawLandmarkArt(ctx: CanvasRenderingContext2D, kind: number, sx: number, sy: number, w: number, d: number, T: number): boolean {
  const row = landmarkRow(kind), name = row && ART[row.id];
  const sprite = name ? landmarkClaySprite(name) : undefined;
  if (!sprite) return false;
  // drawClaySprite fits a plot `tile` wide and as deep; a wider-than-deep plot shifts up so its front meets the lot's.
  drawClaySprite(ctx, sprite, sx, sy + (d - w) * T, w * T);
  return true;
}

/** The URL of landmark `kind`'s art (for the picker's cards), or null for one with no art yet. */
export function landmarkArtUrl(kind: number): string | null {
  const row = landmarkRow(kind), name = row && ART[row.id];
  return name ? `${import.meta.env.BASE_URL}sprites/clay/landmarks/${name}.png` : null;
}
