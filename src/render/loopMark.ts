// The car cruise's loop on offer, shown on the map from its card (ui/CruiseCard.ts): the road tinted, between two bright
// lines with a dark edge, so that it stands out from grey streets, green lots, water and traffic. The cars still show through.

import { routeLine } from './marathonRoute';

/** How far the lines run from the middle of the road, in tiles. */
const HALF = 0.43;
const COLOUR = '#ffc62e', TINT = 'rgba(255,198,46,', EDGE = 'rgba(12,16,24,0.6)';

/** Draws the closed loop `tiles` (map tiles, in order); the map's tile (0, 0) is at (ox, oy), `tile` px a tile. */
export function drawLoopMark(ctx: CanvasRenderingContext2D, tiles: readonly number[], width: number, ox: number, oy: number, tile: number, alpha: number): void {
  if (tiles.length < 4 || alpha <= 0) return;
  const { corners } = routeLine(tiles, width), w = Math.max(2, Math.min(4, tile * 0.07));
  ctx.save();
  ctx.globalAlpha = Math.min(1, alpha);
  ctx.lineJoin = 'round';
  ctx.beginPath();
  for (const off of [HALF, -HALF]) {
    corners.forEach((c, k) => { const x = ox + (c.x + c.ox * off) * tile, y = oy + (c.y + c.oy * off) * tile; if (k) ctx.lineTo(x, y); else ctx.moveTo(x, y); });
    ctx.closePath();
  }
  // Zoomed out the road is a few pixels wide: a stronger tint there.
  ctx.fillStyle = TINT + (0.3 + 0.35 * Math.max(0, Math.min(1, (24 - tile) / 14))).toFixed(2) + ')';
  ctx.fill('evenodd');
  ctx.strokeStyle = EDGE; ctx.lineWidth = w + Math.max(2.5, w); ctx.stroke();
  ctx.strokeStyle = COLOUR; ctx.lineWidth = w; ctx.stroke();
  ctx.restore();
}
