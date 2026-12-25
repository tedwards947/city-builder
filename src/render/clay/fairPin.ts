// The pin over the fairground: the fair's live numbers on the map, like the stadium's countdown pin (leisureArt.ts).
// White while the fair is prepared and in the breaks; gold while a day is on, with a bar through the day.
// Kept while the buildings are drawn and drawn after them, so nothing standing covers it.

import type { World } from '../../sim/World';
import { fairStats, type FairStats } from '../../ui/fairStats';
import { LABEL_FPS, noteMotion } from '../frameReport';
import { CJK_SANS } from '../canvasFont';

let pending: { x: number; y: number; tile: number; stats: FairStats } | null = null;

/** Keep this frame's pin, its point at (x, y). */
export function keepFairPin(world: World, x: number, y: number, tile: number): void {
  const stats = fairStats(world);
  if (!stats) return;
  pending = { x, y, tile, stats };
  noteMotion(LABEL_FPS);
}

/** Draws the pin kept this frame, then forgets it. */
export function drawFairPin(ctx: CanvasRenderingContext2D): void {
  const p = pending;
  pending = null;
  if (!p) return;
  const { x, y, tile, stats } = p, live = stats.progress !== undefined;
  const fs = Math.round(Math.max(11, Math.min(16, tile * 0.24))), lh = Math.round(fs * 1.35);
  const lines: { text: string; colour: string; bold: boolean }[] = [{ text: stats.head, colour: '#24211d', bold: true }];
  if (stats.visitors) lines.push({ text: stats.visitors, colour: '#24211d', bold: false });
  if (stats.stuck) lines.push({ text: stats.stuck, colour: '#a3290f', bold: false });
  const font = (bold: boolean): string => `${bold ? 700 : 500} ${fs}px Inter, system-ui, ${CJK_SANS}`;
  ctx.save();
  let textW = 0;
  for (const l of lines) { ctx.font = font(l.bold); textW = Math.max(textW, Math.ceil(ctx.measureText(l.text).width)); }
  const padL = fs * 2, padR = fs * 0.95, padY = fs * 0.4, bar = live ? Math.max(3, Math.round(fs * 0.22)) + fs * 0.3 : 0;
  const w = padL + textW + padR, h = padY * 2 + lines.length * lh + bar, bx = x - w / 2, by = y - h - fs * 0.6, r = Math.min(h / 2, fs);
  ctx.fillStyle = 'rgba(0,0,0,0.25)';
  ctx.beginPath(); ctx.roundRect(bx + 2, by + 3, w, h, r); ctx.fill();
  ctx.fillStyle = live ? '#ffd34d' : '#fffaf0';
  ctx.beginPath(); ctx.roundRect(bx, by, w, h, r); ctx.fill();
  ctx.beginPath(); ctx.moveTo(x - fs * 0.4, by + h - 1); ctx.lineTo(x + fs * 0.4, by + h - 1); ctx.lineTo(x, by + h + fs * 0.55); ctx.closePath(); ctx.fill();
  tent(ctx, bx + fs * 1.1, by + padY + lh / 2, fs);
  ctx.textAlign = 'left';
  ctx.textBaseline = 'middle';
  lines.forEach((l, k) => { ctx.font = font(l.bold); ctx.fillStyle = l.colour; ctx.fillText(l.text, bx + padL, by + padY + (k + 0.5) * lh + 1); });
  if (live) {
    const ph = Math.max(3, Math.round(fs * 0.22)), py = by + h - padY - ph;
    ctx.fillStyle = 'rgba(36,33,29,0.25)'; ctx.fillRect(bx + padL, py, textW, ph);
    ctx.fillStyle = '#c4552d'; ctx.fillRect(bx + padL, py, textW * stats.progress!, ph);
  }
  ctx.restore();
}

/** A little striped show tent, centred on (x, y). */
function tent(ctx: CanvasRenderingContext2D, x: number, y: number, fs: number): void {
  const hw = fs * 0.55, top = y - fs * 0.5, eave = y - fs * 0.02, foot = y + fs * 0.48;
  ctx.fillStyle = '#c4552d';
  ctx.beginPath(); ctx.moveTo(x, top); ctx.lineTo(x + hw, eave); ctx.lineTo(x - hw, eave); ctx.closePath(); ctx.fill();
  const n = 5, s = hw * 1.8 / n;
  for (let k = 0; k < n; k++) { ctx.fillStyle = k % 2 ? '#fffaf0' : '#c4552d'; ctx.fillRect(x - hw * 0.9 + k * s, eave, s, foot - eave); }
}
