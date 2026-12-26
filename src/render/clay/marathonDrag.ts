// The marathon's finish in the player's hand: the arch lifted off the road over the course tile it would go to, a ring on
// that tile, and a badge over it. The three states differ in shape as well as colour:
//   good      a round green badge with a tick, and a whole ring
//   hard      few of the crowd could get there: an amber warning triangle, and a broken ring
//   not here  it can't be put down where the pointer is: a red square with a cross just over the pointer, no ring, and
//             the arch faint where it stays

import { arch } from './marathonArt';
import { archPlace, type Course, type Finish } from './marathonCourse';

const GOOD = '#2fa84f', HARD = '#f2a81d', NO = '#d3322a', INK = '#1c2330';
/** The arch is drawn at least as if a tile were this many px, so there is something to hold when zoomed out. */
const MIN = 56;
const sizeOf = (tile: number): { T: number; r: number } => { const T = Math.max(MIN, tile * 1.12); return { T, r: Math.max(13, Math.min(20, T * 0.2)) }; };
/** How far over the pointer the "not here" badge's middle is (px): clear of a finger, near a mouse. */
const over = (): number => (typeof matchMedia === 'function' && matchMedia('(pointer: coarse)').matches ? 64 : 34);

/**
 * How far this reaches above the middle of its tile (px), badge and all: words about it go higher than that. The tile is
 * the finish's, or the pointer's where it can't be put down (`ok` false).
 */
export function dragHeight(tile: number, ok: boolean): number {
  const { T, r } = sizeOf(tile);
  return Math.ceil(ok ? tile * 0.45 + T * 1.18 + r * 2.2 : over() + r) + 6;
}

/** Draws it; the map is `width` tiles wide, its tile (0, 0) at (ox, oy), `tile` px a tile. */
export function drawFinishDrag(ctx: CanvasRenderingContext2D, c: Course, drag: Finish, ox: number, oy: number, tile: number, width: number): void {
  const t = c.tiles[c.at.get(drag.tile) ?? -1];
  if (!t) return;
  const { T, r } = sizeOf(tile), at = archPlace(t), x = ox + (t.x + at.x) * tile, y = oy + (t.y + at.y) * tile, no = drag.ok === false, hard = !no && drag.hard === true, lift = no ? 0 : T * 0.16;
  ctx.save();
  if (!no) {
    // Where it would stand.
    const rx = T * 0.56, ry = rx * 0.62;
    ctx.beginPath(); ctx.ellipse(x, y, rx, ry, 0, 0, Math.PI * 2);
    ctx.fillStyle = 'rgba(12,16,24,0.28)'; ctx.fill();
    for (const [w, colour] of [[7, INK], [4, hard ? HARD : GOOD]] as const) {
      ctx.setLineDash(hard ? [rx * 0.34, rx * 0.24] : []);
      ctx.strokeStyle = colour; ctx.lineWidth = w; ctx.stroke();
    }
    ctx.setLineDash([]);
  }
  ctx.globalAlpha = no ? 0.55 : 1;
  arch(ctx, t, x - at.x * T, y - at.y * T - lift, T);
  ctx.globalAlpha = 1;
  // The badge, over the arch.
  const there = no && drag.pointer !== undefined && drag.pointer >= 0 ? drag.pointer : -1;
  const bx = there < 0 ? x : ox + (there % width + 0.5) * tile;
  const by = there >= 0 ? oy + (Math.floor(there / width) + 0.5) * tile - over() : y - lift - T * (at.upright ? 0.72 : 1.02) - r;
  ctx.lineJoin = 'round'; ctx.lineCap = 'round'; ctx.strokeStyle = '#ffffff';
  if (no) {
    ctx.beginPath(); ctx.roundRect(bx - r, by - r, 2 * r, 2 * r, r * 0.35); ctx.fillStyle = NO; ctx.fill(); ctx.lineWidth = 2.5; ctx.stroke();
    ctx.lineWidth = r * 0.28; ctx.beginPath(); for (const s of [1, -1]) { ctx.moveTo(bx - r * 0.42, by - s * r * 0.42); ctx.lineTo(bx + r * 0.42, by + s * r * 0.42); } ctx.stroke();
  } else if (!hard) {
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
