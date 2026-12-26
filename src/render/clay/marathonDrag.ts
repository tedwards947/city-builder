// The marathon's finish in the player's hand: the arch lifted off the road over the course tile it would go to, a ring on
// that tile, and a badge that says whether the crowd could get there. The two states differ in shape as well as colour:
// a round green badge with a tick and a whole ring, or an amber warning triangle and a broken ring.

import { arch } from './marathonArt';
import { archPlace, type Course } from './marathonCourse';

const GOOD = '#2fa84f', HARD = '#f2a81d', INK = '#1c2330';
/** The arch is drawn at least as if a tile were this many px, so there is something to hold when zoomed out. */
const MIN = 56;

/** Draws it; the map's tile (0, 0) is at (ox, oy), `tile` px a tile. */
export function drawFinishDrag(ctx: CanvasRenderingContext2D, c: Course, drag: { tile: number; good: boolean }, ox: number, oy: number, tile: number): void {
  const t = c.tiles[c.at.get(drag.tile) ?? -1];
  if (!t) return;
  const T = Math.max(MIN, tile * 1.12), at = archPlace(t), x = ox + (t.x + at.x) * tile, y = oy + (t.y + at.y) * tile, lift = T * 0.16, r = Math.max(13, Math.min(20, T * 0.2));
  ctx.save();
  // Where it would stand.
  const rx = T * 0.56, ry = rx * 0.62;
  ctx.beginPath(); ctx.ellipse(x, y, rx, ry, 0, 0, Math.PI * 2);
  ctx.fillStyle = 'rgba(12,16,24,0.28)'; ctx.fill();
  for (const [w, colour] of [[7, INK], [4, drag.good ? GOOD : HARD]] as const) {
    ctx.setLineDash(drag.good ? [] : [rx * 0.34, rx * 0.24]);
    ctx.strokeStyle = colour; ctx.lineWidth = w; ctx.stroke();
  }
  ctx.setLineDash([]);
  arch(ctx, t, x - at.x * T, y - at.y * T - lift, T);
  // The badge, over the arch.
  const by = y - lift - T * (at.upright ? 0.72 : 1.02) - r;
  ctx.lineJoin = 'round'; ctx.lineCap = 'round'; ctx.strokeStyle = '#ffffff';
  if (drag.good) {
    ctx.beginPath(); ctx.arc(x, by, r, 0, Math.PI * 2); ctx.fillStyle = GOOD; ctx.fill(); ctx.lineWidth = 2.5; ctx.stroke();
    ctx.lineWidth = r * 0.26; ctx.beginPath(); ctx.moveTo(x - r * 0.42, by + r * 0.02); ctx.lineTo(x - r * 0.1, by + r * 0.36); ctx.lineTo(x + r * 0.46, by - r * 0.34); ctx.stroke();
  } else {
    ctx.beginPath(); ctx.moveTo(x, by - r * 1.1); ctx.lineTo(x + r * 1.2, by + r * 0.95); ctx.lineTo(x - r * 1.2, by + r * 0.95); ctx.closePath();
    ctx.lineWidth = 7; ctx.stroke(); ctx.fillStyle = HARD; ctx.strokeStyle = HARD; ctx.lineWidth = 2.5; ctx.fill(); ctx.stroke();
    ctx.strokeStyle = INK; ctx.lineWidth = r * 0.27; ctx.beginPath(); ctx.moveTo(x, by - r * 0.42); ctx.lineTo(x, by + r * 0.2); ctx.stroke();
    ctx.fillStyle = INK; ctx.beginPath(); ctx.arc(x, by + r * 0.62, r * 0.16, 0, Math.PI * 2); ctx.fill();
  }
  ctx.restore();
}
