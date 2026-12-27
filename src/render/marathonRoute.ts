// The marathon's course on the map as a bold line (the owner's pick Q, 2026-12-25): the three routes side by side while
// one is being chosen, then the chosen one, with a dot every ten tiles and a chequered flag at the start. On race day it
// shows only when zoomed out too far to see the runners.

import type { MarathonView } from './clay/marathonCourse';
import { CJK_SANS } from './canvasFont';

/** The routes' colours, short to long (the card's small maps use them too: ui/MarathonCard.ts). */
export const ROUTE_COLOURS = ['#3fbf67', '#ffc62e', '#ff5b50'] as const;
const COLOUR = ROUTE_COLOURS, INK = '#1c2330';
/** Tile sizes (px) between which race day takes over from the line. */
export const RACE_FROM = 12, RACE_FULL = 18;

interface Line { corners: { x: number; y: number; ox: number; oy: number }[]; dots: { x: number; y: number }[] }
const lines = new WeakMap<readonly number[], Line>();

/** The loop's corners, each with the way out of the loop there, and a dot every ten tiles. */
export function routeLine(tiles: readonly number[], width: number): Line {
  let l = lines.get(tiles);
  if (l) return l;
  const n = tiles.length, p = tiles.map((i) => ({ x: i % width + 0.5, y: Math.floor(i / width) + 0.5 }));
  let area = 0;
  p.forEach((a, k) => { const b = p[(k + 1) % n]; area += a.x * b.y - b.x * a.y; });
  const turn = area > 0 ? 1 : -1, corners: Line['corners'] = [];
  p.forEach((a, k) => {
    const b = p[(k + n - 1) % n], c = p[(k + 1) % n], ux = Math.sign(a.x - b.x), uy = Math.sign(a.y - b.y), vx = Math.sign(c.x - a.x), vy = Math.sign(c.y - a.y);
    if (ux !== vx || uy !== vy) corners.push({ x: a.x, y: a.y, ox: (uy + vy) * turn, oy: -(ux + vx) * turn });
  });
  l = { corners, dots: p.filter((_, k) => k > 0 && k % 10 === 0 && n - k > 4) };
  lines.set(tiles, l);
  return l;
}

/** Draws the line(s); the map's tile (0, 0) is at (ox, oy), `tile` px a tile; `start`: the map tile its start line is on, when not its first. */
export function drawMarathonRoute(ctx: CanvasRenderingContext2D, view: MarathonView, width: number, ox: number, oy: number, tile: number, start?: number): void {
  const race = view.phase === 'race', alpha = race && !view.finish?.moving ? Math.max(0, Math.min(1, (RACE_FULL - tile) / (RACE_FULL - RACE_FROM))) : 1;
  if (alpha <= 0) return;
  const many = view.phase === 'choosing', w = Math.max(3.5, Math.min(11, tile * 0.26)), gap = many ? (w * 1.45) / tile : 0;
  ctx.save();
  ctx.globalAlpha = alpha;
  ctx.lineJoin = 'round';
  // The one picked out is drawn last and at full strength.
  const order = view.routes.map((_, k) => k).sort((a, b) => Number(a === view.picked) - Number(b === view.picked));
  const names: (() => void)[] = [];
  for (const k of order) {
    const r = view.routes[k];
    if (r.tiles.length < 4) continue;
    const slot = r.slot ?? k, l = routeLine(r.tiles, width), off = many ? (slot - 1) * gap : 0, faint = many && (view.picked ?? -1) >= 0 && view.picked !== k;
    const X = (c: { x: number; ox: number }): number => ox + (c.x + c.ox * off) * tile, Y = (c: { y: number; oy: number }): number => oy + (c.y + c.oy * off) * tile;
    const colour = many ? COLOUR[slot % 3] : COLOUR[1], thick = faint ? w * 0.6 : w;
    ctx.globalAlpha = alpha * (faint ? 0.6 : 1);
    ctx.beginPath();
    l.corners.forEach((c, q) => { if (q) ctx.lineTo(X(c), Y(c)); else ctx.moveTo(X(c), Y(c)); });
    ctx.closePath();
    ctx.strokeStyle = 'rgba(12,16,24,0.35)'; ctx.lineWidth = thick + Math.max(5, w * 0.9); ctx.stroke();
    ctx.strokeStyle = '#ffffff'; ctx.lineWidth = thick + Math.max(2.5, w * 0.5); ctx.stroke();
    ctx.strokeStyle = colour; ctx.lineWidth = thick; ctx.stroke();
    if (!many) for (const d of l.dots) {
      const x = ox + d.x * tile, y = oy + d.y * tile;
      ctx.fillStyle = '#ffffff'; ctx.beginPath(); ctx.arc(x, y, w * 0.72, 0, Math.PI * 2); ctx.fill();
      ctx.fillStyle = INK; ctx.beginPath(); ctx.arc(x, y, w * 0.4, 0, Math.PI * 2); ctx.fill();
    }
    if (many && r.name) {
      // On its longest level stretch along the foot of the loop, clear of the others'.
      let best: { x: number; y: number; len: number } | null = null;
      l.corners.forEach((c, q) => {
        const d = l.corners[(q + 1) % l.corners.length];
        if (c.y !== d.y || c.oy <= 0) return;
        const len = Math.abs(d.x - c.x) + c.y * 0.5;
        if (!best || len > best.len) best = { x: (X(c) + X(d)) / 2, y: Y(c), len };
      });
      const b = best as { x: number; y: number } | null, name = r.name, a = ctx.globalAlpha;
      if (b) names.push(() => { ctx.globalAlpha = a; label(ctx, b.x, b.y, name, colour); });
    }
  }
  ctx.globalAlpha = alpha;
  for (const f of names) f();
  ctx.globalAlpha = alpha;
  // One flag for the routes that start together.
  if (!view.finish?.moving) for (const s of new Set(view.routes.filter((r) => r.tiles.length >= 4).map((r) => start ?? r.tiles[0]))) flag(ctx, ox + (s % width + 0.5) * tile, oy + (Math.floor(s / width) + 0.5) * tile, flagHeight(tile));
  ctx.restore();
}

export const flagHeight = (tile: number): number => Math.max(16, Math.min(34, tile * 0.8));
/** How far above the middle of its tile the flag at the start reaches (px), or 0 while the line and its flag are not shown. */
export function flagTop(view: MarathonView, tile: number): number { return view.phase === 'race' && tile >= RACE_FULL ? 0 : flagHeight(tile) * 1.1 + 4; }

function label(ctx: CanvasRenderingContext2D, x: number, y: number, text: string, colour: string): void {
  ctx.font = `700 14px Inter, system-ui, ${CJK_SANS}`;
  const w = Math.ceil(ctx.measureText(text).width) + 22, h = 26;
  ctx.fillStyle = INK; ctx.strokeStyle = colour; ctx.lineWidth = 2.5;
  ctx.beginPath(); ctx.roundRect(x - w / 2, y - h / 2, w, h, h / 2); ctx.fill(); ctx.stroke();
  ctx.fillStyle = '#ffffff'; ctx.textAlign = 'center'; ctx.textBaseline = 'middle';
  ctx.fillText(text, x, y + 1);
}

/** The chequered flag at the start, its foot at (x, y), `h` px tall. */
export function flag(ctx: CanvasRenderingContext2D, x: number, y: number, h: number): void {
  const c = h * 0.2, fw = c * 5, fh = c * 3;
  ctx.fillStyle = INK; ctx.fillRect(x - 1.5, y - h - fh * 0.3, 3, h + fh * 0.3);
  ctx.fillStyle = INK; ctx.fillRect(x, y - h - fh * 0.4 - 1.5, fw + 1.5, fh + 3);
  for (let r = 0; r < 3; r++) for (let q = 0; q < 5; q++) { ctx.fillStyle = (r + q) % 2 ? INK : '#ffffff'; ctx.fillRect(x + 1 + q * c, y - h - fh * 0.4 + r * c, c, c); }
  ctx.fillStyle = INK; ctx.beginPath(); ctx.arc(x, y, h * 0.17 + 1.5, 0, Math.PI * 2); ctx.fill();
  ctx.fillStyle = '#ffffff'; ctx.beginPath(); ctx.arc(x, y, h * 0.17, 0, Math.PI * 2); ctx.fill();
}
