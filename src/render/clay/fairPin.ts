// The pin over the fairground (and the marathon's at its arch: the same scoreboard, ui/fairStats.ts): the live numbers on the map, like the stadium's countdown pin (leisureArt.ts).
// The heading is cream while the fair is prepared and in the breaks, gold while a day is on, with a bar through the day;
// under it, from the opening on, a scoreboard (owner: a rare event may steal the show).
// The Games have one over each venue of the session under way (ui/gamesBoards.ts).
// Kept while the buildings are drawn and drawn after them, so nothing standing covers it.

import type { World } from '../../sim/World';
import type { Medal } from '../../sim/bigEvents';
import type { FairStats } from '../../ui/fairStats';
import { eventStats, eventUi } from '../../ui/events';
import { gamesBoard } from '../../ui/gamesBoards';
import type { GamesVenue } from '../../sim/games';
import { LABEL_FPS, noteMotion } from '../frameReport';
import { CJK_SANS } from '../canvasFont';
import { runningShoe } from './marathonIcon';

type PinIcon = 'tent' | 'shoe' | GamesVenue;
interface Pin { x: number; y: number; tile: number; stats: FairStats; icon: PinIcon }
/** This frame's, by icon: one for the fair or the marathon, or one for each venue of the Games' session. */
const pending = new Map<PinIcon, Pin>();

/** Keep this frame's pin, its point at (x, y). */
export function keepFairPin(world: World, x: number, y: number, tile: number): void {
  const stats = eventStats(world);
  if (!stats) return;
  const icon = eventUi(world.bigEvent?.kind)?.pin === 'arch' ? 'shoe' : 'tent';
  pending.set(icon, { x, y, tile, stats, icon });
  noteMotion(LABEL_FPS);
}

/** Keep the board of Games venue `v`, its point at (x, y), while a session is on there (ui/gamesBoards.ts). */
export function keepGamesPin(world: World, v: GamesVenue, x: number, y: number, tile: number): void {
  const stats = gamesBoard(world, v);
  if (!stats) return;
  pending.set(v, { x, y, tile, stats, icon: v });
  noteMotion(LABEL_FPS);
}

const MEDAL: Record<Medal, string> = { gold: '#ffd24a', silver: '#b9d2f2', bronze: '#e89a62' };   // as .medal-* in index.html
const INK = '#24211d', CREAM = '#fffaf0';
/** Below this many px a tile the gauges are left out: the medal line stays. */
const GAUGES_FROM = 12;

/** Draws the pins kept this frame, then forgets them. Two that would overlap: the one further back goes above. */
export function drawFairPin(ctx: CanvasRenderingContext2D): void {
  const boxes: Box[] = [];
  for (const p of [...pending.values()].sort((a, b) => b.y - a.y)) boxes.push(drawPin(ctx, p, boxes));
  pending.clear();
}

export interface Box { x: number; y: number; w: number; h: number }
/** How far up a box must go to clear those in `taken`. */
export function liftOver(box: Box, taken: readonly Box[], gap: number): number {
  let up = 0;
  for (let again = true; again;) {
    again = false;
    for (const t of taken) {
      const y = box.y - up;
      if (box.x < t.x + t.w + gap && t.x < box.x + box.w + gap && y < t.y + t.h + gap && t.y < y + box.h + gap) { up = box.y + box.h + gap - t.y; again = true; }
    }
  }
  return up;
}

/**
 * One pin. A heading (gold while a day is on, cream otherwise), and under it the scoreboard: the medal the day is on
 * track for, a gauge for each thing it is judged on (bronze, silver and gold thirds, better to the right) and a rosette
 * for each fair day. Returns the box it takes.
 */
function drawPin(ctx: CanvasRenderingContext2D, p: Pin, taken: readonly Box[]): Box {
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
  const h = headH + bodyH, bx = x - w / 2, rest = y - h - fs * 0.6, up = liftOver({ x: bx, y: rest, w, h }, taken, fs * 0.5), by = rest - up, r = Math.min(headH / 2, fs * 0.8), headColour = live ? '#ffd34d' : CREAM;
  ctx.fillStyle = 'rgba(0,0,0,0.28)';
  ctx.beginPath(); ctx.roundRect(bx + 2, by + 3, w, h, r); ctx.fill();
  ctx.fillStyle = board ? INK : headColour;
  ctx.beginPath(); ctx.roundRect(bx, by, w, h, r); ctx.fill();
  ctx.beginPath(); ctx.moveTo(x - fs * 0.4, by + h - 1); ctx.lineTo(x + fs * 0.4, by + h - 1); ctx.lineTo(x, by + h + fs * 0.55 + up); ctx.closePath(); ctx.fill();
  if (board) { ctx.fillStyle = headColour; ctx.beginPath(); ctx.roundRect(bx, by, w, headH, [r, r, 0, 0]); ctx.fill(); }
  if (live) {   // how far through the day: along the heading's foot
    const ph = Math.max(2, Math.round(fs * 0.22));
    ctx.fillStyle = '#c4552d'; ctx.fillRect(bx, by + headH - ph, w * stats.progress!, ph);
  }
  ICONS[p.icon](ctx, bx + pad + fs * 0.45, by + headH / 2 - (live ? 1 : 0), fs);   // the event's icon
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
  return { x: bx, y: by, w, h };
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

/** Three waves, for the pool. */
function waves(ctx: CanvasRenderingContext2D, x: number, y: number, fs: number): void {
  ctx.strokeStyle = '#1f6fb0'; ctx.lineWidth = fs * 0.15; ctx.lineCap = 'round';
  for (const k of [-1, 0, 1]) {
    const cy = y + k * fs * 0.3, w = fs * 0.25;
    ctx.beginPath(); ctx.moveTo(x - w * 2, cy);
    for (let j = 0; j < 4; j++) ctx.quadraticCurveTo(x + (j - 1.5) * w, cy + (j % 2 ? 1 : -1) * fs * 0.16, x + (j - 1) * w, cy);
    ctx.stroke();
  }
}
/** A basketball, for the arena. */
function basketball(ctx: CanvasRenderingContext2D, x: number, y: number, fs: number): void {
  const r = fs * 0.5;
  ctx.fillStyle = '#d9702b'; ctx.beginPath(); ctx.arc(x, y, r, 0, Math.PI * 2); ctx.fill();
  ctx.strokeStyle = INK; ctx.lineWidth = Math.max(0.8, fs * 0.07);
  ctx.beginPath(); ctx.moveTo(x - r, y); ctx.lineTo(x + r, y); ctx.moveTo(x, y - r); ctx.lineTo(x, y + r);
  ctx.moveTo(x - r * 0.7, y - r * 0.7); ctx.quadraticCurveTo(x - r * 0.2, y, x - r * 0.7, y + r * 0.7);
  ctx.moveTo(x + r * 0.7, y - r * 0.7); ctx.quadraticCurveTo(x + r * 0.2, y, x + r * 0.7, y + r * 0.7); ctx.stroke();
}
/** A flag on its pole, for the parade at the stadium. */
function flag(ctx: CanvasRenderingContext2D, x: number, y: number, fs: number): void {
  const l = x - fs * 0.4, top = y - fs * 0.5;
  ctx.fillStyle = INK; ctx.fillRect(l, top, fs * 0.12, fs);
  ctx.fillStyle = '#c4552d'; ctx.beginPath(); ctx.moveTo(l + fs * 0.12, top); ctx.lineTo(x + fs * 0.5, y - fs * 0.2); ctx.lineTo(l + fs * 0.12, y + fs * 0.1); ctx.closePath(); ctx.fill();
}
const ICONS: Record<PinIcon, (ctx: CanvasRenderingContext2D, x: number, y: number, fs: number) => void> = { tent, shoe: runningShoe, aquatics: waves, arena: basketball, stadium: flag };
