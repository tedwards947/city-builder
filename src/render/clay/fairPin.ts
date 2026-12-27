// The pin over the fairground (and the marathon's at its arch: the same scoreboard, ui/fairStats.ts): the live numbers on the map, like the stadium's countdown pin (leisureArt.ts).
// The heading is cream while the fair is prepared and in the breaks, gold while a day is on, with a bar through the day;
// under it, from the opening on, a scoreboard (owner: a rare event may steal the show).
// Kept while the buildings are drawn and drawn after them, so nothing standing covers it.

import type { World } from '../../sim/World';
import type { Medal } from '../../sim/bigEvents';
import type { FairStats } from '../../ui/fairStats';
import { eventStats, eventUi } from '../../ui/events';
import { LABEL_FPS, noteMotion } from '../frameReport';
import { CJK_SANS } from '../canvasFont';
import { runningShoe } from './marathonIcon';

let pending: { x: number; y: number; tile: number; stats: FairStats; marathon: boolean } | null = null;

/** Keep this frame's pin, its point at (x, y). */
export function keepFairPin(world: World, x: number, y: number, tile: number): void {
  const stats = eventStats(world);
  if (!stats) return;
  pending = { x, y, tile, stats, marathon: eventUi(world.bigEvent?.kind)?.pin === 'arch' };
  noteMotion(LABEL_FPS);
}

const MEDAL: Record<Medal, string> = { gold: '#ffd24a', silver: '#b9d2f2', bronze: '#e89a62' };   // as .medal-* in index.html
const INK = '#24211d', CREAM = '#fffaf0';
/** Below this many px a tile the gauges are left out: the medal line stays. */
const GAUGES_FROM = 12;

/**
 * Draws the pin kept this frame, then forgets it. A heading (gold while a day is on, cream otherwise), and under it the
 * scoreboard: the medal the day is on track for, a gauge for each thing it is judged on (bronze, silver and gold
 * thirds, better to the right) and a rosette for each fair day.
 */
export function drawFairPin(ctx: CanvasRenderingContext2D): void {
  const p = pending;
  pending = null;
  if (!p) return;
  const { x, y, tile, stats } = p, live = stats.progress !== undefined;
  const fs = Math.round(Math.max(11, Math.min(16, tile * 0.24))), pad = fs * 0.8, headH = fs * 2;
  const gauges = tile >= GAUGES_FROM ? stats.gauges ?? [] : [], days = stats.days ?? [];
  const line = stats.track?.text ?? (live ? stats.visitors : undefined);
  const font = (weight: number, size = fs): string => `${weight} ${size}px Inter, system-ui, ${CJK_SANS}`;
  const measure = (text: string, f: string): number => { ctx.font = f; return Math.ceil(ctx.measureText(text).width); };
  ctx.save();
  ctx.textBaseline = 'middle';
  const board = !!line || gauges.length > 0, big = Math.round(fs * 1.15), rowH = fs * 1.5, dayR = fs * 0.62, barW = fs * 7;
  const labelW = Math.max(0, ...gauges.map((g) => measure(g.label, font(500)))), valueW = gauges.length ? measure('100%', font(700)) + fs * 0.4 : 0;
  const daysW = days.length * dayR * 2.5;
  const inner = Math.max(measure(stats.head, font(700)) + fs * 1.5, board ? (line ? measure(line, font(700, big)) + fs : 0) + daysW : 0,
    gauges.length ? labelW + fs * 0.7 + barW + fs * 0.6 + valueW : 0);
  const w = inner + pad * 2, bodyH = board ? fs * 0.5 + fs * 1.7 + gauges.length * rowH + fs * 0.4 : 0;
  const h = headH + bodyH, bx = x - w / 2, by = y - h - fs * 0.6, r = Math.min(headH / 2, fs * 0.8), headColour = live ? '#ffd34d' : CREAM;
  ctx.fillStyle = 'rgba(0,0,0,0.28)';
  ctx.beginPath(); ctx.roundRect(bx + 2, by + 3, w, h, r); ctx.fill();
  ctx.fillStyle = board ? INK : headColour;
  ctx.beginPath(); ctx.roundRect(bx, by, w, h, r); ctx.fill();
  ctx.beginPath(); ctx.moveTo(x - fs * 0.4, by + h - 1); ctx.lineTo(x + fs * 0.4, by + h - 1); ctx.lineTo(x, by + h + fs * 0.55); ctx.closePath(); ctx.fill();
  if (board) { ctx.fillStyle = headColour; ctx.beginPath(); ctx.roundRect(bx, by, w, headH, [r, r, 0, 0]); ctx.fill(); }
  if (live) {   // how far through the day: along the heading's foot
    const ph = Math.max(2, Math.round(fs * 0.22));
    ctx.fillStyle = '#c4552d'; ctx.fillRect(bx, by + headH - ph, w * stats.progress!, ph);
  }
  (p.marathon ? runningShoe : tent)(ctx, bx + pad + fs * 0.45, by + headH / 2 - (live ? 1 : 0), fs);   // the event's icon
  ctx.textAlign = 'left';
  ctx.font = font(700); ctx.fillStyle = INK;
  ctx.fillText(stats.head, bx + pad + fs * 1.5, by + headH / 2 + (live ? 0 : 1));
  if (board) {
    let cy = by + headH + fs * 0.5 + fs * 0.85;
    if (line) { ctx.font = font(700, big); ctx.fillStyle = stats.track ? MEDAL[stats.track.medal] : CREAM; ctx.fillText(line, bx + pad, cy + 1); }
    days.forEach((m, k) => rosette(ctx, bx + w - pad - daysW + dayR * (2.5 * k + 1.5), cy, dayR, k + 1, m));
    cy += fs * 0.85 + rowH / 2;
    const barX = bx + pad + labelW + fs * 0.7, barH = Math.max(4, Math.round(fs * 0.42));
    const wide = w - pad * 2 - labelW - fs * 0.7 - fs * 0.6 - valueW;   // the bars take whatever room is left
    for (const g of gauges) {
      ctx.textAlign = 'left'; ctx.font = font(500); ctx.fillStyle = CREAM; ctx.fillText(g.label, bx + pad, cy + 1);
      (['bronze', 'silver', 'gold'] as const).forEach((m, k) => {
        ctx.globalAlpha = m === g.medal ? 1 : 0.32;
        ctx.fillStyle = MEDAL[m]; ctx.fillRect(barX + wide * k / 3, cy - barH / 2, wide / 3 - 1, barH);
      });
      ctx.globalAlpha = 1;
      const mx = barX + Math.max(0.01, Math.min(0.99, g.at)) * wide, mw = Math.max(3, fs * 0.28);
      ctx.fillStyle = INK; ctx.fillRect(mx - mw / 2 - 1, cy - barH - 1, mw + 2, barH * 2 + 2);
      ctx.fillStyle = '#ffffff'; ctx.fillRect(mx - mw / 2, cy - barH, mw, barH * 2);
      ctx.textAlign = 'right'; ctx.font = font(700); ctx.fillStyle = MEDAL[g.medal]; ctx.fillText(g.value, bx + w - pad, cy + 1);
      cy += rowH;
    }
  }
  ctx.restore();
}

/** One fair day: its number on the medal it won, or an empty ring until then. */
function rosette(ctx: CanvasRenderingContext2D, x: number, y: number, r: number, n: number, medal: Medal | null): void {
  ctx.beginPath(); ctx.arc(x, y, r, 0, Math.PI * 2);
  if (medal) { ctx.fillStyle = MEDAL[medal]; ctx.fill(); } else { ctx.strokeStyle = 'rgba(255,250,240,0.4)'; ctx.lineWidth = 1; ctx.stroke(); }
  ctx.fillStyle = medal ? INK : 'rgba(255,250,240,0.6)';
  ctx.font = `700 ${Math.round(r * 1.25)}px Inter, system-ui, ${CJK_SANS}`;
  ctx.textAlign = 'center';
  ctx.fillText(String(n), x, y + 1);
}

/** A little striped show tent, centred on (x, y). */
function tent(ctx: CanvasRenderingContext2D, x: number, y: number, fs: number): void {
  const hw = fs * 0.55, top = y - fs * 0.5, eave = y - fs * 0.02, foot = y + fs * 0.48;
  ctx.fillStyle = '#c4552d';
  ctx.beginPath(); ctx.moveTo(x, top); ctx.lineTo(x + hw, eave); ctx.lineTo(x - hw, eave); ctx.closePath(); ctx.fill();
  const n = 5, s = hw * 1.8 / n;
  for (let k = 0; k < n; k++) { ctx.fillStyle = k % 2 ? '#fffaf0' : '#c4552d'; ctx.fillRect(x - hw * 0.9 + k * s, eave, s, foot - eave); }
}
