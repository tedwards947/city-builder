// What the lots of three more feels carry (NEIGHBORHOODS_DESIGN.md; owner 2026-12-30, ?debug=true only), called by
// shopProps.ts, which paints them into the lot's sprite once per design and variant.
//   bougie       was never anything else: pale stone, dark awnings, everything in pairs, gleaming cars, almost nobody out
//   gentrified   shows what it used to be: the hipster street's brick workshops ten years on, a glass floor on the roof,
//                half an old mural beside new balconies, a chimney kept, scooters, a queue for coffee
//   college      quiet: what only a campus has. People lying on the lawn, bikes everywhere, a noticeboard

import { letters } from './studentHouses';
import { lotPoint } from './shopProps';
import type { ClaySprite } from './ClaySprites';
import type { Painter } from './propKit';

export type LotFeel = 'bougie' | 'gentrified' | 'college';
const STONE = '#e4dccb', BRASS = '#d2a548', INK = '#23302f', PAINT = ['#e0785a', '#f0c25a', '#3f8f8a', '#f3e6cc', '#2d4a5e', '#d99aa0'];
type Box = readonly [number, number, number, number];
/** A box in sprite px (left, top, right, bottom) as x, y, w, h in tiles. */
const box = (s: ClaySprite, b: Box): Box => { const [x, y] = lotPoint(s, b[0], b[1]), [x1, y1] = lotPoint(s, b[2], b[3]); return [x, y, x1 - x, y1 - y]; };

// ---- pieces ----
/** A clipped tree in a pale planter: balls on one stem. */
function clipped(p: Painter, x: number, y: number, balls = 2): void {
  p.at(y, () => {
    p.disc(x + 0.02, y, 0.05, 'rgba(28,46,30,0.25)', 0.4); p.box(x - 0.035, y, 0.07, 0.03, 0.045, '#5a4632', '#f2ecdf'); p.rect(x - 0.035, y - 0.02, 0.07, 0.006, BRASS);
    p.rect(x - 0.005, y - 0.08 - balls * 0.07, 0.01, balls * 0.07 + 0.02, '#6b4f36');
    for (let i = 0; i < balls; i++) { const r = 0.05 - i * 0.011, Y = y - 0.105 - i * 0.08; p.disc(x, Y, r, '#2f6b3c'); p.disc(x - r * 0.22, Y - r * 0.22, r * 0.68, '#46894f'); }
  });
}
function fountain(p: Painter, x: number, y: number, r: number): void {
  p.at(y, () => {
    p.disc(x + 0.015, y + 0.012, r * 1.05, 'rgba(28,26,40,0.22)', 0.62); p.disc(x, y, r, '#f4eee1', 0.62); p.disc(x, y - 0.012, r, '#fffaf0', 0.62); p.disc(x, y - 0.01, r * 0.82, '#6fbfda', 0.6); p.disc(x - r * 0.2, y - 0.02, r * 0.45, '#a5dcea', 0.5);
    p.rect(x - 0.012, y - 0.075, 0.024, 0.065, '#f4eee1'); p.disc(x, y - 0.078, r * 0.4, '#fffaf0', 0.5); p.disc(x, y - 0.082, r * 0.3, '#8fd0e2', 0.5);
    for (const d of [-1, 0, 1]) p.line([x, y - 0.13 + Math.abs(d) * 0.01, x + d * r * 0.34, y - 0.105, x + d * r * 0.48, y - 0.05], '#e6f7fb', 0.009);
  });
}
/** Iron railings between stone posts, with a gap from g0 to g1 for a gate that stands open. */
function gates(p: Painter, y: number, g0: number, g1: number): void {
  p.at(y, () => {
    for (const [a, b] of [[0.02, g0], [g1, 0.98]]) { p.rect(a, y - 0.075, b - a, 0.008, INK); p.rect(a, y - 0.014, b - a, 0.008, INK); for (let x = a + 0.012; x < b; x += 0.022) p.rect(x, y - 0.09, 0.006, 0.088, INK); }
    for (const x of [0.02, g0, g1, 0.98]) { p.rect(x - 0.018, y - 0.11, 0.036, 0.115, '#efe8da'); p.rect(x + 0.008, y - 0.11, 0.01, 0.115, 'rgba(60,40,50,0.18)'); p.rect(x - 0.023, y - 0.122, 0.046, 0.016, '#fffaf0'); }
    for (const x of [g0, g1]) p.disc(x, y - 0.135, 0.014, BRASS);
  });
}
/** A gleaming car: one of the dark or silver ones, with light on its roof. */
function gleaming(p: Painter, x: number, y: number, colour: number): void {
  p.car(x, y, colour); p.at(y + 0.131, () => { p.line([x - 0.03, y - 0.03, x - 0.012, y + 0.03], 'rgba(255,255,255,0.75)', 0.009); p.disc(x + 0.02, y - 0.07, 0.008, '#ffffff'); });
}
function awning(p: Painter, b: Box, col: string): void { p.at(0.6, () => { const [x, y, w, h] = b; p.rect(x + 0.01, y + h, w, 0.02, 'rgba(20,20,30,0.3)'); p.rect(x, y, w, h, col); p.rect(x, y, w, h * 0.3, 'rgba(255,255,255,0.12)'); p.rect(x, y + h - 0.012, w, 0.012, BRASS); }); }
function valet(p: Painter, x: number, y: number): void { p.at(y, () => { p.box(x - 0.035, y, 0.07, 0.03, 0.06, '#3a4a46', INK); p.rect(x - 0.02, y - 0.05, 0.04, 0.006, BRASS); }); p.who(x + 0.075, y, 0, 2); }

/** A glass floor on a roof: `front` is where its glass wall stands (sprite px), its own roof as deep behind. */
function glassFloor(p: Painter, s: ClaySprite, front: Box, deep: number): void {
  const [x, y, w, h] = box(s, front), d = deep / 90.5;
  p.at(0.2, () => {
    p.rect(x + w, y - d * 0.4, 0.025, h + d * 0.4, 'rgba(20,24,36,0.3)');
    p.rect(x - 0.012, y - d, w + 0.024, d + 0.012, '#f4f2ee'); p.rect(x + 0.004, y - d + 0.016, w - 0.008, d - 0.026, '#c9ccce'); p.rect(x + w * 0.62, y - d + 0.03, w * 0.24, d * 0.4, '#8fa0a8');
    p.rect(x, y + 0.012, w, h - 0.012, '#7fc0cc'); p.rect(x, y + 0.012, w, h * 0.35, '#b5e0e4');
    const n = Math.max(4, Math.round(w / 0.075)); for (let i = 0; i <= n; i++) p.rect(x + w * i / n - 0.004, y + 0.012, 0.008, h - 0.012, '#30383e');
    for (let i = 0; i < n; i += 2) p.line([x + w * (i + 0.25) / n, y + h * 0.85, x + w * (i + 0.7) / n, y + h * 0.3], 'rgba(255,255,255,0.55)', 0.008);
    p.rect(x - 0.012, y + h - 0.004, w + 0.024, 0.008, '#30383e');
  });
}
/** An old works chimney, kept and lit: `x` its middle, `y` its foot (sprite px). */
function stack(p: Painter, s: ClaySprite, x: number, y: number, high: number): void {
  const [X, Y] = lotPoint(s, x, y), h = high / 90.5;
  p.at(0.25, () => { p.rect(X + 0.03, Y - h * 0.6, 0.025, h * 0.6, 'rgba(20,24,36,0.25)'); p.rect(X - 0.034, Y - h, 0.068, h, '#a4523f'); p.rect(X + 0.012, Y - h, 0.022, h, 'rgba(40,16,16,0.25)'); for (let q = 0.03; q < h; q += 0.028) p.rect(X - 0.034, Y - q, 0.068, 0.003, 'rgba(60,24,20,0.35)'); p.rect(X - 0.042, Y - h - 0.012, 0.084, 0.026, '#c98468'); p.rect(X - 0.034, Y - h * 0.72, 0.068, 0.03, '#f3e6cc'); });
}
/** New balconies on an old wall: glass fronts under rows of windows (sprite px). */
function balconies(p: Painter, s: ClaySprite, x0: number, x1: number, rows: readonly number[]): void {
  for (const r of rows) { const [x, y, w] = box(s, [x0, r, x1, r + 1]); p.at(0.3, () => { p.rect(x + 0.006, y + 0.02, w, 0.03, 'rgba(20,16,26,0.35)'); p.rect(x, y - 0.045, w, 0.055, '#a9d8de'); p.rect(x, y - 0.045, w, 0.008, '#ffffff'); p.rect(x, y + 0.008, w, 0.016, '#2f373d'); p.disc(x + w * 0.78, y - 0.05, 0.02, '#4f9a48'); }); }
}
/** An old front half made new: half of a painting on one side with new balconies on the other, or balconies all along (sprite px). */
function oldWall(p: Painter, s: ClaySprite, v: number, x0: number, x1: number, y0: number, y1: number, rows: readonly number[]): void {
  const side = v % 3, wide = 18;
  if (side === 2) { balconies(p, s, x0 + 3, (x0 + x1) / 2 - 2, rows); balconies(p, s, (x0 + x1) / 2 + 2, x1 - 3, rows.filter((_, i) => i % 2 === 0)); return; }
  const [x, y, w, h] = box(s, side ? [x1 - wide, y0, x1, y1] : [x0, y0, x0 + wide, y1]);
  p.at(0.28, () => { p.mural(x, y, w, h, PAINT, 70 + v, 0.09); p.rect(side ? x - 0.012 : x + w, y, 0.012, h, '#e9e4da'); });
  if (side) balconies(p, s, x0 + 1, x1 - wide - 3, rows); else balconies(p, s, x0 + wide + 3, x1 - 1, rows);
}
/** Hire scooters in a row. */
function scooters(p: Painter, x: number, y: number, n: number, col: string): void {
  p.at(y, () => { for (let i = 0; i < n; i++) { const X = x + i * 0.05; p.line([X, y - 0.008, X + 0.045, y - 0.008, X + 0.058, y - 0.09], col, 0.011); p.rect(X + 0.044, y - 0.094, 0.03, 0.008, '#2a2a2e'); for (const d of [0, 0.047]) p.disc(X + d, y - 0.004, 0.009, '#2a2a2e'); } });
}
/** Someone at a table alone with a laptop. */
function laptop(p: Painter, x: number, y: number, look: number): void {
  p.sit(x, y - 0.03, (look % 3) as 0 | 1 | 2, look); p.at(y, () => { p.disc(x + 0.01, y, 0.045, 'rgba(28,26,40,0.2)', 0.4); p.rect(x - 0.004, y - 0.04, 0.008, 0.04, '#3a3d44'); p.disc(x, y - 0.042, 0.042, '#f4f2ee', 0.6); p.rect(x - 0.02, y - 0.076, 0.04, 0.028, '#c4cbd1'); p.rect(x - 0.004, y - 0.066, 0.008, 0.008, '#ffffff'); });
}
function queue(p: Painter, x0: number, x1: number, y: number, seed: number): void { const n = Math.round((x1 - x0) / 0.062); for (let i = 0; i < n; i++) p.who(x0 + i * 0.062, y + (i % 2) * 0.004, ((seed + i * 3) % 4) as 0 | 1 | 2 | 3, seed + i * 7); }
/** Someone lying on the grass, on a blanket, reading. */
function lying(p: Painter, x: number, y: number, look: number): void {
  const col = ['#fbf6ea', '#ffd9a8', '#ffffff', '#f3c4cf', '#d7ecd2'][look % 5], rug = ['#d9774f', '#4f8fa8', '#e0b455'][look % 3], f = look % 2 ? -1 : 1, X = (d: number, w: number): number => (f > 0 ? x + d : x - d - w);
  // Drawn large, then brought down to the size of the people standing about: a blanket is as long as they are tall.
  p.at(y - 0.05, () => {
    const c = p.c; c.save(); c.translate(x, y); c.scale(0.46, 0.46); c.translate(-x, -y);
    p.rect(X(-0.045, 0.27) + 0.01, y - 0.09, 0.27, 0.13, 'rgba(28,46,30,0.2)'); p.rect(X(-0.045, 0.27), y - 0.1, 0.27, 0.13, rug); p.rect(X(-0.045, 0.27), y + 0.02, 0.27, 0.01, 'rgba(60,40,50,0.18)');
    p.rect(X(0.115, 0.095), y - 0.068, 0.095, 0.022, '#34507a'); p.rect(X(0.115, 0.095), y - 0.036, 0.095, 0.02, '#34507a'); p.rect(X(0.035, 0.09), y - 0.075, 0.09, 0.066, col);
    p.disc(x + f * 0.008, y - 0.043, 0.029, ['#3a2a20', '#c98a3a', '#23202a'][look % 3]); p.disc(x + f * 0.016, y - 0.041, 0.024, ['#c08a5e', '#f0c8a0', '#8c5f42'][look % 3]);
    c.restore();
  });
}
function noticeboard(p: Painter, x: number, y: number, v: number): void {
  p.at(y, () => { const c = p.c; c.save(); c.translate(x, y); c.scale(0.6, 0.6); c.translate(-x, -y); for (const d of [0.01, 0.2]) p.rect(x + d, y - 0.2, 0.014, 0.2, '#6d4a30'); p.rect(x, y - 0.2, 0.224, 0.13, '#8a5a34'); p.rect(x + 0.01, y - 0.19, 0.204, 0.11, '#c99b62'); p.rect(x - 0.012, y - 0.216, 0.248, 0.02, '#5c3f2a'); for (let i = 0; i < 8; i++) p.rect(x + 0.018 + (i % 4) * 0.049, y - 0.184 + (i >> 2) * 0.052, 0.036, 0.042 - (i * 3 + v) % 3 * 0.006, ['#ffffff', '#f3d04a', '#ff8f8f', '#8fd0e8', '#b7e08a', '#ffffff', '#ffb35c'][(i * 5 + v) % 7]); c.restore(); });
}

const CAMPUS = ['#ffdf7a', '#ffdf7a'], SEATS = ['#e2776a', '#4f8fd0', '#5cb07a'], SPINES = ['#e2453c', '#f2a81d', '#2f9e63', '#2f78c8', '#fbf6ea', '#8a5ab0'];
/** Second-hand books in a box on legs. */
function bookstall(p: Painter, x: number, y: number, v: number): void {
  p.at(y, () => { p.rect(x + 0.01, y - 0.004, 0.2, 0.016, 'rgba(28,26,40,0.2)'); for (const d of [0.01, 0.18]) p.rect(x + d, y - 0.05, 0.012, 0.05, '#6d4a30'); for (let i = 0; i < 12; i++) p.rect(x + 0.006 + i * 0.0155, y - 0.1 + (i * 3 + v) % 3 * 0.006, 0.0135, 0.045, SPINES[(i * 5 + v) % 6]); p.rect(x, y - 0.066, 0.2, 0.034, '#a8733c'); p.rect(x, y - 0.066, 0.2, 0.008, '#c9975a'); });
}
/** A long table with a bench full of people behind it. */
function longTable(p: Painter, x: number, y: number, v: number): void {
  for (let i = 0; i < 5; i++) p.sit(x + 0.04 + i * 0.068, y - 0.035, ((v + i) % 3) as 0 | 1 | 2, v * 3 + i * 5);
  p.at(y, () => { p.rect(x + 0.01, y - 0.004, 0.36, 0.016, 'rgba(28,26,40,0.2)'); for (const d of [0.02, 0.33]) p.rect(x + d, y - 0.04, 0.014, 0.04, '#6d4a30'); p.rect(x, y - 0.056, 0.36, 0.024, '#c08a4e'); p.rect(x, y - 0.036, 0.36, 0.008, '#8a5a34'); for (let i = 0; i < 5; i++) p.disc(x + 0.045 + i * 0.066, y - 0.05, 0.008, i % 2 ? '#fbf6ea' : '#e2776a'); });
}

// ---- lots ----
/** Flat roofs that take a glass floor (levels 1 and 2; level 3 has painted ones, com-3-loft and res-3-loft) or a chimney: where its front wall stands, and how deep it is (sprite px). */
const GLASS: Record<string, readonly [Box, number]> = { 'com-3-i': [[44, 21, 86, 33], 13], 'com-2-c': [[34, 35, 94, 47], 11], 'res-3-b': [[44, 25, 85, 36], 12], 'com-1-b': [[42, 41, 86, 53], 13] };

/** The front of a shop's lot, `w` tiles wide, from `y0` down. */
export function feelForecourt(p: Painter, w: number, feel: LotFeel, v: number, y0: number): void {
  const mid = w / 2;
  if (feel === 'bougie') {
    p.at(0.005, () => { p.paving(0.005, y0, w - 0.01, 0.985 - y0, STONE, 0.25); p.rect(0.005, y0, w - 0.01, 0.008, '#fffaf0'); });
    // Everything in pairs about the door.
    for (let i = 0; i < w; i++) for (const d of w === 1 ? [0.08, 0.92] : [0.14, 0.86]) clipped(p, i + d, 0.965, 2);
    if (v % 3 === 0) valet(p, mid + 0.2, 0.96); else if (v % 3 === 1) p.who(mid + 0.18, 0.96, 2, v);
    p.at(0.93, () => { for (const d of [-0.1, 0.1]) { p.rect(mid + d - 0.005, 0.89, 0.01, 0.07, BRASS); p.disc(mid + d, 0.888, 0.01, '#f3d48a'); } p.rect(mid - 0.085, 0.87, 0.17, 0.115, '#2f4a46'); p.rect(mid - 0.085, 0.87, 0.012, 0.115, BRASS); p.rect(mid + 0.073, 0.87, 0.012, 0.115, BRASS); });
  } else if (feel === 'gentrified') {
    p.at(0.005, () => { p.paving(0.005, y0, w - 0.01, 0.985 - y0, '#cbc8c2', 0.2); p.rect(0.005, y0, w - 0.01, 0.018, '#7da45a'); });
    for (let i = 0; i < w; i++) {
      const k = (v + i * 2) % 6;
      if (k === 0) { p.cart(i + 0.1, 0.96, '#2f3a40', 'coffee', 5); queue(p, i + 0.36, i + 0.9, 0.962, v + 3); }
      else if (k === 1) { for (const x of [0.2, 0.42, 0.64]) laptop(p, i + x, 0.962, v + Math.round(x * 20)); scooters(p, i + 0.76, 0.965, 3, '#2fc0a0'); }
      else if (k === 2) { scooters(p, i + 0.08, 0.965, 5, '#2fc0a0'); p.shaded(i + 0.55, 0.958, '#7b8a90', v); p.who(i + 0.85, 0.965, 2, v + 5); }
      else if (k === 3) { p.shaded(i + 0.2, 0.958, '#7b8a90', v + 2); p.shaded(i + 0.55, 0.958, '#7b8a90', v + 6); laptop(p, i + 0.84, 0.962, v); }
      else if (k === 4) { queue(p, i + 0.08, i + 0.52, 0.962, v); p.board(i + 0.56, 0.955, '#23282c'); p.planter(i + 0.68, 0.965, 0.24, '#565e64', v); }
      else { p.planter(i + 0.06, 0.965, 0.24, '#565e64', v); laptop(p, i + 0.42, 0.962, v + 1); scooters(p, i + 0.58, 0.965, 4, '#f0a030'); }
    }
  } else {
    p.at(0.005, () => p.paving(0.005, y0, w - 0.01, 0.985 - y0, '#d9c7a0', 0.12));
    p.lights(0.03, w - 0.03, y0 + 0.02, CAMPUS, true);
    for (let i = 0; i < w; i++) {
      const k = (v + i * 2) % 4;
      if (k === 0) { bookstall(p, i + 0.05, 0.962, v); bookstall(p, i + 0.29, 0.962, v + 2); p.crowd(i + 0.56, i + 0.92, 0.95, 0.98, 3, v); }
      else if (k === 1) { longTable(p, i + 0.08, 0.955, v); longTable(p, i + 0.52, 0.955, v + 3); }
      else if (k === 2) { for (const x of [0.16, 0.4, 0.64]) p.table(i + x, 0.962, SEATS[(v + Math.round(x * 10)) % 3], v + Math.round(x * 20)); p.bikes(i + 0.76, 0.96, 4, v); }
      else { p.bikes(i + 0.06, 0.96, 8, v); noticeboard(p, i + 0.56, 0.965, v); p.who(i + 0.76, 0.97, 1, v + 2); p.who(i + 0.84, 0.965, 2, v + 5); }
    }
  }
}

export function dressLot(p: Painter, s: ClaySprite, feel: LotFeel, v: number): void {
  const home = s.id.startsWith('res-');
  if (feel === 'bougie') {
    if (s.id === 'com-3-b') { awning(p, box(s, [42, 69, 86, 75]), INK); awning(p, box(s, [38, 46, 90, 50]), INK); }
    if (s.id === 'com-3-b' || s.id === 'com-3-wealthy' || s.id === 'com-3') {
      if (v % 3 === 0) for (const x of [0.11, 0.89]) gleaming(p, x, 0.62, (x < 0.5) === (v < 3) ? 6 : 0);
      else if (v % 3 === 1) for (const x of [0.11, 0.89]) fountain(p, x, 0.68, 0.09);
      else for (const x of [0.11, 0.89]) for (const y of [0.42, 0.6, 0.78]) clipped(p, x, y, 3);
    }
    if (home) {
      gates(p, 0.985, 0.4, 0.6);
      if (s.id === 'res-3-c' || s.id === 'res-3-d') { p.at(0.01, () => p.rect(0.42, 0.8, 0.16, 0.19, STONE)); for (const x of [0.1, 0.9]) { clipped(p, x, 0.55, 3); if (v % 2) fountain(p, x, 0.8, 0.075); else clipped(p, x, 0.8, 3); } }
    }
    return;
  }
  if (feel === 'gentrified') {
    const roof = GLASS[s.id];
    if (roof && !s.id.includes('-3')) glassFloor(p, s, roof[0], roof[1]);
    if (roof && v % 2 === 0) stack(p, s, roof[0][0] + 1, roof[0][3] + 1, 34);
    if (s.id === 'com-3-i') {
      oldWall(p, s, v, 39, 89, 41, 73, [57, 71]);
    }
    if (s.id === 'res-3-b') oldWall(p, s, v + 1, 40, 88, 43, 87, [51, 60, 69, 78]);
    if (s.id === 'com-2-c') { const [x, y, w, h] = box(s, [30, 52, 58, 61]); p.at(0.28, () => p.mural(x, y, w, h, PAINT, 75 + v, 0.09)); }
    if (home) { p.at(0.01, () => p.paving(0.005, 0.88, 0.99, 0.105, '#cbc8c2', 0.2)); scooters(p, 0.06, 0.965, 4, '#2fc0a0'); p.planter(0.66, 0.965, 0.28, '#565e64', v); if (v % 2) laptop(p, 0.36, 0.962, v); else p.who(0.38, 0.965, 2, v); }
    return;
  }
  if (s.id.startsWith('res-3-dorm') || s.id === 'res-3-greek') {
    // The painting has banners, a porch couch or beanbags; bikes and one or two people are drawn here.
    if (s.id === 'res-3-greek') { const [x, y] = lotPoint(s, 63.4, 53.2); letters(p, x, y - 0.08, v % 2, 0.62); }
    if (s.id === 'res-3-dorm') { p.bikes(0.2, 0.93, 4, v); p.bikes(0.62, 0.93, 4, v + 3); }
    if (s.id === 'res-3-dorm-b') p.bikes(0.2, 0.93, 4, v);
    if (v % 3) lying(p, v % 2 ? 0.08 : 0.9, 0.8, v);
    return;
  }
  if (home) {
    const spots: [number, number][] = [[0.13, 0.4], [0.87, 0.82], [0.13, 0.62], [0.13, 0.82], [0.87, 0.6]];
    // Heads towards the building's side of the blanket or away from it: `look`'s last bit turns them.
    spots.forEach(([x, y], i) => { if ((i + v) % 5 < 3) { const look = v + i * 3, f = look % 2 ? -1 : 1; lying(p, x - f * 0.09, y, look); } });
    p.bikes(0.62, 0.965, 6, v); if (v % 2) noticeboard(p, 0.24, 0.965, v); else p.bikes(0.24, 0.965, 5, v + 2);
    p.tree(v % 2 ? 0.9 : 0.1, 0.24, v % 3 ? 'tree' : 'tree-autumn', 0.36);
  }
}
