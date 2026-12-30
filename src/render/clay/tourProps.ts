// What a tourist strip carries (NEIGHBORHOODS_DESIGN.md; owner 2026-12-30, ?debug=true only: "mostly works, but lets add a
// hotel or 3"). Like nightlife and hipster (shopProps.ts): on the LOT's own front and roof, so it works beside any road,
// painted once into the building's picture. Big shapes, to read from far out: striped stalls, bunting, balloons tied to a
// stall, a sightseeing bus, and three kinds of hotel. The stalls shut at sunset; with day and night off they never do.

import type { ClaySprite } from './ClaySprites';
import { lotPoint } from './shopProps';
import { shade, type Painter } from './propKit';

const AWNINGS = ['#e2453c', '#f2a81d', '#2f9e63', '#2f78c8', '#d8457a'];
const INK = 'rgba(28,24,44,0.28)', WOOD = '#a8733c';
/** A great striped roof on two posts, `w` wide, its foot at y: the thing that reads from far out. */
function awning(p: Painter, x: number, y: number, w: number, col: string): void {
  const n = Math.max(3, Math.round(w / 0.12)), e = w / n;
  for (const d of [0.012, w - 0.026]) p.rect(x + d, y - 0.3, 0.016, 0.3, '#5a4a40');
  for (let i = 0; i < n; i++) {
    const c = i % 2 ? '#fbf3e2' : col;
    p.rect(x + i * e, y - 0.43, e + 0.002, 0.15, c); p.disc(x + (i + 0.5) * e, y - 0.28, e / 2, c, 0.8);
  }
  p.rect(x, y - 0.43, w, 0.026, shade(col));
}

/** A stall of souvenirs; shut, the front is boarded and the roof stays. */
function stall(p: Painter, x: number, y: number, w: number, col: string, open: boolean, look: number): void {
  p.at(y, () => {
    p.rect(x + 0.03, y - 0.02, w, 0.04, INK);
    p.rect(x, y - 0.12, w, 0.12, WOOD); p.rect(x, y - 0.12, w, 0.022, '#c9975a');
    awning(p, x, y, w, col);
    if (!open) { p.rect(x + 0.02, y - 0.27, w - 0.04, 0.155, '#8b7f76'); for (let i = 1; i < 5; i++) p.rect(x + 0.02, y - 0.27 + i * 0.03, w - 0.04, 0.006, 'rgba(40,34,46,0.35)'); return; }
    for (let r = 0; r < 2; r++) for (let k = 0; k < 6; k++) p.rect(x + 0.03 + k * (w - 0.1) / 5, y - 0.25 + r * 0.07, 0.04, 0.052, AWNINGS[(k + r * 2 + look) % 5]);
  });
}

/** `n` balloons on strings, tied to something at (x, y). */
function balloons(p: Painter, x: number, y: number, n: number, seed: number): void {
  p.at(2.7, () => {
    const at = ([[0, -0.3], [-0.085, -0.25], [0.085, -0.24], [-0.045, -0.37], [0.05, -0.36]] as const).slice(0, n), r = n === 1 ? 0.07 : 0.06;
    for (const [dx, dy] of at) p.line([x, y, x + dx, y + dy + r], 'rgba(40,34,46,0.85)', 0.008);
    at.forEach(([dx, dy], k) => { const col = AWNINGS[(seed + k) % 5]; p.disc(x + dx, y + dy, r, shade(col)); p.disc(x + dx - 0.006, y + dy - 0.007, r * 0.88, col); p.disc(x + dx - 0.02, y + dy - 0.024, r * 0.26, 'rgba(255,255,255,0.65)'); });
  });
}

/** The hotels: where the sign stands on the roof, and the middle of the door's top (sprite px). */
export const HOTELS: Record<string, { sign: readonly [number, number]; door: readonly [number, number] }> = {
  'com-3-c': { sign: [64, 30], door: [64, 74] }, 'com-3-c-wealthy': { sign: [64, 30], door: [64, 74] }, 'com-3-g': { sign: [64, 24], door: [64, 80] },
};
/** Its sign on the roof, a bed and stars: also painted again at night, lit (townGlow.ts). */
export function hotelSign(p: Painter, s: Pick<ClaySprite, 'id' | 'meta'>, v: number): void {
  const h = HOTELS[s.id], [x, y] = lotPoint(s, h.sign[0], h.sign[1]), col = ['#2f5f9e', '#b83a4b', '#2c7a6a'][(v + s.id.length) % 3];
  p.at(0.72, () => {
    const W = 0.4, H = 0.17, Y = y - H - 0.045;
    for (const k of [-0.14, 0.14]) p.rect(x + k - 0.007, Y + H, 0.014, 0.05, '#3a3d44');
    p.rect(x - W / 2 + 0.02, Y + 0.025, W, H, INK); p.rect(x - W / 2, Y, W, H, '#fbf3e2'); p.rect(x - W / 2 + 0.012, Y + 0.012, W - 0.024, H - 0.024, col);
    // A bed, seen from the side, and three stars.
    const bx = x - 0.155, by = Y + H - 0.045;
    p.rect(bx, by - 0.075, 0.013, 0.1, '#ffffff'); p.rect(bx, by - 0.012, 0.15, 0.02, '#ffffff'); p.rect(bx + 0.14, by - 0.03, 0.012, 0.055, '#ffffff'); p.disc(bx + 0.036, by - 0.032, 0.018, '#ffffff'); p.rect(bx + 0.06, by - 0.044, 0.085, 0.03, '#ffffff');
    for (let k = 0; k < 3; k++) { const X = x + 0.045 + k * 0.058, c = p.c; c.fillStyle = '#ffd23f'; c.beginPath(); for (let q = 0; q < 10; q++) { const r = q % 2 ? 0.012 : 0.028, a = q * Math.PI / 5 - Math.PI / 2; c.lineTo(X + Math.cos(a) * r, Y + H / 2 + Math.sin(a) * r); } c.fill(); }
  });
}
/** A hotel's things: a great sign on the roof, flags over the door, bags on a trolley. */
export function hotel(p: Painter, s: Pick<ClaySprite, 'id' | 'meta'>, v: number): void {
  hotelSign(p, s, v);
  const h = HOTELS[s.id], [dx, dy] = lotPoint(s, h.door[0], h.door[1]);
  p.at(0.71, () => { for (let k = 0; k < 4; k++) { const X = dx - 0.18 + k * 0.12; p.line([X, dy + 0.02, X + 0.02, dy - 0.1], '#e9e6dc', 0.008); p.rect(X + 0.02, dy - 0.105, 0.062, 0.044, AWNINGS[(k + v) % 5]); p.rect(X + 0.02, dy - 0.088, 0.062, 0.012, '#fbf3e2'); } });
  p.at(0.9, () => { const X = 0.2, Y = 0.86; p.line([X - 0.055, Y, X - 0.055, Y - 0.13, X + 0.055, Y - 0.13, X + 0.055, Y], '#d2a548', 0.01); p.rect(X - 0.065, Y - 0.014, 0.13, 0.014, '#b8872e'); for (const [a, b, c, e, k] of [[-0.05, 0.058, 0.055, 0.044, '#8a4a34'], [0.008, 0.05, 0.042, 0.036, '#2f78c8'], [-0.03, 0.09, 0.06, 0.032, '#d8457a']] as const) p.rect(X + a, Y - b, c, e, k); });
  p.who(0.31, 0.87, 0, v + 2);
}

/** Flags on a line strung high between two poles. */
export function bunting(p: Painter, x0: number, x1: number, y: number): void {
  const h = 0.6, sag = (t: number): number => y - h + 0.2 * t * (1 - t);
  for (const x of [x0, x1]) p.at(y - 0.02, () => p.rect(x - 0.008, y - h, 0.016, h, '#4a4048'));
  p.at(2.5, () => {
    const pts: number[] = []; for (let k = 0; k <= 10; k++) pts.push(x0 + (x1 - x0) * k / 10, sag(k / 10));
    p.line(pts, 'rgba(40,34,46,0.85)', 0.012);
    const n = Math.max(4, Math.round((x1 - x0) / 0.19)), c = p.c;
    for (let i = 0; i < n; i++) { const t = (i + 0.5) / n, x = x0 + (x1 - x0) * t, q = sag(t); c.fillStyle = AWNINGS[i % 5]; c.beginPath(); c.moveTo(x - 0.085, q); c.lineTo(x + 0.085, q); c.lineTo(x, q + 0.18); c.fill(); }
  });
}

/** Someone holding up a camera, with its flash. */
function snap(p: Painter, x: number, y: number, look: number): void {
  p.who(x, y, 0, look);
  p.at(y + 0.001, () => { p.rect(x + 0.012, y - 0.108, 0.034, 0.024, '#22242b'); p.disc(x + 0.029, y - 0.096, 0.008, '#8fc4d8'); p.line([x + 0.062, y - 0.15, x + 0.062, y - 0.102], '#ffffff', 0.008); p.line([x + 0.038, y - 0.126, x + 0.086, y - 0.126], '#ffffff', 0.008); });
}

/** A red open-top sightseeing bus at its stop. */
function bus(p: Painter, x: number, y: number, riders: boolean): void {
  if (riders) for (let i = 0; i < 6; i++) p.sit(x + 0.075 + i * 0.075, y - 0.19, (i % 4) as 0 | 1 | 2 | 3, i * 5 + 2);
  p.at(y, () => {
    p.rect(x + 0.04, y - 0.03, 0.56, 0.05, INK);
    p.rect(x, y - 0.2, 0.54, 0.17, '#d63a32'); p.rect(x, y - 0.215, 0.54, 0.02, '#a82a26');
    for (let i = 0; i < 5; i++) p.rect(x + 0.04 + i * 0.096, y - 0.165, 0.072, 0.062, '#27313d');
    p.rect(x, y - 0.078, 0.54, 0.014, '#fbf3e2');
    for (const s of [0.1, 0.43]) { p.disc(x + s, y - 0.028, 0.042, '#26262a'); p.disc(x + s, y - 0.028, 0.017, '#b9bcc2'); }
    // The stop's sign.
    p.rect(x + 0.6, y - 0.28, 0.014, 0.28, '#5a5a60'); p.rect(x + 0.565, y - 0.37, 0.085, 0.095, '#2f78c8'); p.rect(x + 0.58, y - 0.345, 0.055, 0.036, '#fbf3e2');
  });
}
/** Whether a tourist shop on this tile has a stall: every other lot, as on a chessboard, so never two next to each other (owner: "fewer of them"). */
export const stallAt = (x: number, y: number): boolean => ((x + y) & 1) === 0;

/** Where the stall stands on a one-tile front of variant `v` that has one: left edge and width, in tiles. (As tourForecourt sets it.) */
export function stallsOf(v: number): (readonly [number, number])[] {
  return [v % 3 === 0 ? [0.02, 0.55] : v % 3 === 1 ? [0.43, 0.55] : [0.52, 0.45]];
}
/**
 * Before a tourist shop `w` tiles wide. `first`: whether its first tile has a stall (stallAt); its next one then has not. A
 * tile without one keeps its shop front clear: a bench, map boards, an ice-cream cart. One stall in three has balloons.
 */
export function tourForecourt(p: Painter, w: number, v: number, open: boolean, big: boolean, first: boolean): void {
  p.at(0.005, () => p.paving(0.005, 0.86, w - 0.01, 0.125, '#d9c7a0', 0.12));
  for (let i = 0; i < w; i++) {
    const k = (v + i * 2) % 3, col = AWNINGS[(v + i) % 5];
    if ((i & 1) === (first ? 0 : 1)) {
      bunting(p, i + 0.03, i + 0.97, 0.978);
      if (k === 0) { stall(p, i + 0.02, 0.965, 0.55, col, open, v + i); if (open) { balloons(p, i + 0.56, 0.58, 3, v); snap(p, i + 0.66, 0.97, v + 2); p.crowd(i + 0.74, i + 0.98, 0.93, 0.98, 3, v + 4); } }
      else if (k === 1) { stall(p, i + 0.43, 0.965, 0.55, col, open, v + 3); if (open) p.crowd(i + 0.04, i + 0.4, 0.93, 0.98, 5, v + 1); }
      else { p.board(i + 0.12, 0.955, '#2f78c8'); p.board(i + 0.2, 0.955, '#2f78c8'); stall(p, i + 0.52, 0.965, 0.45, col, open, v); if (open) p.crowd(i + 0.28, i + 0.5, 0.93, 0.975, 3, v + 6); }
    } else if (k === 0) { p.bench(i + 0.08, 0.955); if (open) { p.sit(i + 0.13, 0.937, 1, v); snap(p, i + 0.7, 0.975, v + 5); } }
    else if (k === 1) { p.board(i + 0.12, 0.955, '#2f78c8'); p.board(i + 0.2, 0.955, '#2f78c8'); if (open) p.crowd(i + 0.3, i + 0.6, 0.93, 0.98, 3, v + 6); }
    else if (open) { p.cart(i + 0.14, 0.96, col, 'ice', v); p.crowd(i + 0.55, i + 0.9, 0.93, 0.98, 3, v); }
  }
  if (big && open) bus(p, 0.14, 0.99, true);
}
