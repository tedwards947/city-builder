// A marathon route while the player draws it: the bold line of the approved course (marathonRoute.ts) with a handle on
// every point. What kind of stretch it is shows in shape as well as colour:
//   plain       yellow
//   scenic      green, with round tree badges
//   industrial  grey with dark bars across it, and square factory badges (bars over the green where it is both)
//   to close    from the last point back to the start, the stretch the game adds: broken into dashes
//   refused     red with white crosses, and a square red cross badge
// An allowed loop has a green tick beside its flag; until then the line is paler. Sizes are in px with a least size, so it
// reads from far out and a finger can take hold of a point.

import type { RouteDraw } from './clay/marathonCourse';
import { CJK_SANS } from './canvasFont';
import { flag, flagHeight } from './marathonRoute';

const INK = '#1c2330', WHITE = '#ffffff', PLAIN = '#f2bd3a', PALE = '#ecd9a0', SCENIC = '#4fa65b', INDUSTRY = '#8b8f96', BAR = '#3a3f49', NO = '#d3322a', GOOD = '#2fa84f';
const finger = typeof matchMedia === 'function' ? matchMedia('(pointer: coarse)') : null;
/** How big a point's handle is (radius, px): the part to aim at. What counts as a hit can be a little wider. */
export const handleRadius = (): number => (finger?.matches ? 16 : 11);

type Kind = 0 | 1 | 2 | 3;   // plain, scenic, industrial, both
interface Run { from: number; to: number; kind: Kind }
export interface Drawn {
  /** Each loop tile's middle, in tiles; the first again at the end when it is closed. */
  at: { x: number; y: number }[];
  closed: boolean;
  /** Where the stretch the game adds begins (an index into `at`), or −1. */
  back: number;
  runs: Run[];
  /** The refused tiles, as lines of neighbours. */
  no: { x: number; y: number }[][];
  /** The first map tile of each of those lines. */
  noAt: number[];
}
const done = new WeakMap<RouteDraw, Drawn>();

/** Works out what to draw, once for each route object. */
export function layDraw(d: RouteDraw, width: number): Drawn {
  let l = done.get(d);
  if (l) return l;
  const mid = (i: number): { x: number; y: number } => ({ x: i % width + 0.5, y: Math.floor(i / width) + 0.5 });
  const near = (a: number, b: number): boolean => Math.abs(a % width - b % width) + Math.abs(Math.floor(a / width) - Math.floor(b / width)) === 1;
  const n = d.loop.length, closed = n > 3 && near(d.loop[n - 1]!, d.loop[0]!), at = d.loop.map(mid);
  if (closed) at.push(at[0]!);
  const green = new Set(d.scenic), grey = new Set(d.industrial), kind = (i: number): Kind => ((green.has(i) ? 1 : 0) + (grey.has(i) ? 2 : 0)) as Kind;
  const runs: Run[] = [];
  // A run covers the way from its first tile to the next run's first.
  for (let k = 0; k + 1 < at.length; k++) { const q = kind(d.loop[k]!), last = runs.at(-1); if (last && last.kind === q) last.to = k + 1; else runs.push({ from: k, to: k + 1, kind: q }); }
  const no: Drawn['no'] = [], noAt: number[] = [];
  d.refused.forEach((i, k) => { if (k && near(i, d.refused[k - 1]!)) no.at(-1)!.push(mid(i)); else { no.push([mid(i)]); noAt.push(i); } });
  l = { at, closed, back: closed && d.points.length > 1 ? d.loop.lastIndexOf(d.points.at(-1)!) : -1, runs, no, noAt };
  done.set(d, l);
  return l;
}

/** Draws it; the map is `width` tiles wide, its tile (0, 0) at (ox, oy), `tile` px a tile. */
export function drawRouteDraw(ctx: CanvasRenderingContext2D, d: RouteDraw, width: number, ox: number, oy: number, tile: number): void {
  if (!d.points.length) return;
  const l = layDraw(d, width), w = Math.max(5, Math.min(12, tile * 0.28)), R = handleRadius(), X = (p: { x: number }): number => ox + p.x * tile, Y = (p: { y: number }): number => oy + p.y * tile;
  const path = (pts: readonly { x: number; y: number }[], a = 0, b = pts.length - 1): void => { ctx.beginPath(); for (let k = a; k <= b; k++) { const p = pts[k]!; if (k > a) ctx.lineTo(X(p), Y(p)); else ctx.moveTo(X(p), Y(p)); } };
  const casing = (): void => { ctx.strokeStyle = 'rgba(12,16,24,0.35)'; ctx.lineWidth = w + Math.max(6, w * 0.9); ctx.stroke(); ctx.strokeStyle = WHITE; ctx.lineWidth = w + Math.max(3.5, w * 0.5); ctx.stroke(); };
  const handles = d.points.map((i) => ({ x: ox + (i % width + 0.5) * tile, y: oy + (Math.floor(i / width) + 0.5) * tile }));
  ctx.save();
  ctx.lineJoin = 'round'; ctx.lineCap = 'round';

  if (!l.closed) {
    // Still open: a thin broken line across the map to where it has to get back to.
    const a = l.at.length ? { x: X(l.at.at(-1)!), y: Y(l.at.at(-1)!) } : handles.at(-1)!, b = handles[0]!;
    if (Math.hypot(a.x - b.x, a.y - b.y) > R * 2) for (const [colour, wide] of [['rgba(12,16,24,0.45)', 5], [WHITE, 2.5]] as const) {
      ctx.setLineDash([9, 9]); ctx.strokeStyle = colour; ctx.lineWidth = wide; ctx.beginPath(); ctx.moveTo(a.x, a.y); ctx.lineTo(b.x, b.y); ctx.stroke();
    }
    ctx.setLineDash([]);
  }
  if (l.at.length > 1) {
    path(l.at); casing();
    ctx.lineCap = 'butt';
    for (const r of l.runs) {
      path(l.at, r.from, r.to); ctx.strokeStyle = r.kind & 1 ? SCENIC : r.kind ? INDUSTRY : d.ok ? PLAIN : PALE; ctx.lineWidth = w; ctx.lineCap = 'round'; ctx.stroke(); ctx.lineCap = 'butt';
      // Bars across it: a very broken stroke.
      if (r.kind & 2) { ctx.setLineDash([Math.max(2.5, w * 0.35), Math.max(5, w * 0.75)]); ctx.strokeStyle = BAR; ctx.lineWidth = w; ctx.stroke(); ctx.setLineDash([]); }
    }
    if (l.back >= 0) { const gap = w * 1.5; path(l.at, l.back); ctx.setLineDash([gap * 0.6, gap * 1.3]); ctx.strokeStyle = WHITE; ctx.lineWidth = w + 0.5; ctx.stroke(); ctx.setLineDash([]); }
  }
  ctx.lineCap = 'round';
  for (const line of l.no) if (line.length > 1) {
    path(line); casing(); ctx.strokeStyle = NO; ctx.lineWidth = w; ctx.stroke();
    // Crosses along it, a steady distance apart on the screen.
    const step = Math.max(1, Math.round(26 / tile)), c = w * 0.3; ctx.strokeStyle = WHITE; ctx.lineWidth = Math.max(1.5, w * 0.2); ctx.beginPath();
    for (let k = 0; k < line.length; k += step) { const x = X(line[k]!), y = Y(line[k]!); ctx.moveTo(x - c, y - c); ctx.lineTo(x + c, y + c); ctx.moveTo(x + c, y - c); ctx.lineTo(x - c, y + c); }
    ctx.stroke();
  }

  // Badges along the longer stretches, clear of the handles and of each other.
  const taken = handles.map((h) => ({ ...h, r: R })), b = Math.max(9, Math.min(12, w * 1.2));
  const mark = (pts: readonly { x: number; y: number }[], from: number, to: number, r: number, draw: (x: number, y: number) => void, sure = false): void => {
    let best: { x: number; y: number } | null = null, far = -1;
    for (let k = from; k <= to; k++) { if (!sure && bad.has(d.loop[k % d.loop.length]!)) continue; const p = pts[k]!, x = X(p), y = Y(p), clear = Math.min(...taken.map((t) => Math.hypot(t.x - x, t.y - y) - t.r - r)); const v = Math.min(clear, 200) - Math.abs(k - (from + to) / 2) * tile * 0.3; if ((sure || clear > 5) && v > far || !best && sure) { far = v; best = { x, y }; } }
    if (best) { draw(best.x, best.y); taken.push({ ...best, r: r + 24 }); }
  };
  const bad = new Set(d.refused);
  for (const line of l.no) if (line.length > 1) mark(line, 0, line.length - 1, b + 3, (x, y) => cross(ctx, x, y, b + 3), true);
  for (const r of l.runs) if (r.kind && (r.to - r.from) * tile > 44) {
    // A long one gets a badge about every 220 px.
    const parts = Math.max(1, Math.round((r.to - r.from) * tile / 220));
    for (let q = 0; q < parts; q++) { const a = r.from + Math.floor((r.to - r.from) * q / parts), z = r.from + Math.floor((r.to - r.from) * (q + 1) / parts); if (r.kind & 1) mark(l.at, a, z, b, (x, y) => tree(ctx, x, y, b)); if (r.kind & 2) mark(l.at, a, z, b, (x, y) => factory(ctx, x, y, b)); }
  }

  // The handles, the start's last so that nothing covers it. A point refused by itself is red, with its cross beside it.
  const lone = new Set(l.no.flatMap((line, k) => (line.length > 1 ? [] : [l.noAt[k]!])));
  ctx.textAlign = 'center'; ctx.textBaseline = 'middle'; ctx.font = `800 ${Math.round(R * 1.15)}px Inter, system-ui, ${CJK_SANS}`;
  for (let k = handles.length - 1; k > 0; k--) { const h = handles[k]!; const no = lone.has(d.points[k]!); disc(ctx, h.x, h.y, R, no ? NO : WHITE); ctx.fillStyle = no ? WHITE : INK; ctx.fillText(String(k + 1), h.x, h.y + R * 0.07); }
  const s = handles[0]!, tall = Math.max(flagHeight(tile), R * 2);
  flag(ctx, s.x, s.y - R * 0.6, tall); disc(ctx, s.x, s.y, R * 1.15, lone.has(d.points[0]!) ? NO : WHITE); chequers(ctx, s.x, s.y, R * 0.95);
  l.no.forEach((line, k) => { if (line.length > 1) return; const on = d.points.includes(l.noAt[k]!), q = on ? R * 1.25 : 0; cross(ctx, X(line[0]!) + q, Y(line[0]!) - q, b); });
  if (d.ok) { const x = s.x - R * 1.35, y = s.y - R * 1.35, r = b; ctx.beginPath(); ctx.arc(x, y, r, 0, Math.PI * 2); ctx.fillStyle = GOOD; ctx.fill(); ctx.strokeStyle = WHITE; ctx.lineWidth = 2.5; ctx.stroke(); ctx.beginPath(); ctx.moveTo(x - r * 0.45, y); ctx.lineTo(x - r * 0.1, y + r * 0.36); ctx.lineTo(x + r * 0.48, y - r * 0.36); ctx.stroke(); }
  ctx.restore();
}

/** A point's handle: a white disc with a dark ring. */
function disc(ctx: CanvasRenderingContext2D, x: number, y: number, r: number, fill: string): void {
  ctx.beginPath(); ctx.arc(x, y, r + 2, 0, Math.PI * 2); ctx.fillStyle = 'rgba(12,16,24,0.35)'; ctx.fill();
  ctx.beginPath(); ctx.arc(x, y, r - 1, 0, Math.PI * 2); ctx.fillStyle = fill; ctx.fill(); ctx.strokeStyle = fill === WHITE ? INK : WHITE; ctx.lineWidth = 2.5; ctx.stroke();
}
/** The start's own mark: a chequered middle. */
function chequers(ctx: CanvasRenderingContext2D, x: number, y: number, r: number): void {
  const c = r / 2;
  ctx.save(); ctx.beginPath(); ctx.arc(x, y, r * 0.84, 0, Math.PI * 2); ctx.clip(); ctx.fillStyle = INK;
  for (let a = -2; a < 2; a++) for (let b = -2; b < 2; b++) if ((a + b) & 1) ctx.fillRect(x + a * c, y + b * c, c, c);
  ctx.restore();
}
function tree(ctx: CanvasRenderingContext2D, x: number, y: number, r: number): void {
  ctx.beginPath(); ctx.arc(x, y, r, 0, Math.PI * 2); ctx.fillStyle = '#2f7d3f'; ctx.fill(); ctx.strokeStyle = WHITE; ctx.lineWidth = 2; ctx.stroke();
  ctx.fillStyle = WHITE; ctx.fillRect(x - r * 0.1, y + r * 0.1, r * 0.2, r * 0.55);
  ctx.beginPath(); ctx.moveTo(x, y - r * 0.68); ctx.lineTo(x + r * 0.5, y + r * 0.26); ctx.lineTo(x - r * 0.5, y + r * 0.26); ctx.closePath(); ctx.fill();
}
function factory(ctx: CanvasRenderingContext2D, x: number, y: number, r: number): void {
  ctx.fillStyle = BAR; ctx.strokeStyle = WHITE; ctx.lineWidth = 2; ctx.beginPath(); ctx.rect(x - r, y - r, 2 * r, 2 * r); ctx.fill(); ctx.stroke();
  const a = r * 0.62; ctx.fillStyle = WHITE; ctx.beginPath(); ctx.moveTo(x - a, y + a); ctx.lineTo(x - a, y - a); ctx.lineTo(x - a * 0.5, y - a); ctx.lineTo(x - a * 0.5, y + a * 0.05); ctx.lineTo(x + a * 0.25, y - a * 0.45); ctx.lineTo(x + a * 0.25, y + a * 0.05); ctx.lineTo(x + a, y - a * 0.45); ctx.lineTo(x + a, y + a); ctx.closePath(); ctx.fill();
}
function cross(ctx: CanvasRenderingContext2D, x: number, y: number, r: number): void {
  ctx.beginPath(); ctx.rect(x - r, y - r, 2 * r, 2 * r); ctx.fillStyle = NO; ctx.fill(); ctx.strokeStyle = WHITE; ctx.lineWidth = 2.5; ctx.stroke();
  const c = r * 0.45; ctx.lineWidth = r * 0.28; ctx.beginPath(); ctx.moveTo(x - c, y - c); ctx.lineTo(x + c, y + c); ctx.moveTo(x + c, y - c); ctx.lineTo(x - c, y + c); ctx.stroke();
}
