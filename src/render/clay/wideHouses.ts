// Suburb houses drawn at docs/SCALE.md's size (owner 2026-12-30: at two thirds the painted houses are "all centered and
// small"). A real detached house is WIDE, not big: 8 to 14 m across with doors and floors like any other building's.
// Drawn in code in the art's own way (sun from the left, shade and shadow to the right), in five kinds, one for each
// painted design it stands in for. A house keeps its kind and colours as it goes up and grows with it:
//   level 1  the main house        level 2  + a wing or a second floor        nicer  + a joined garage, a gable, a chimney
// Units here are sprite px of the 128 px art: a tile is 100 wide and 90.5 deep, a floor 11 high, a metre 5.9 across.

import { type Painter } from './propKit';

export type HouseKind = 'ranch' | 'ell' | 'twofloor' | 'gables' | 'modern';
export const HOUSE_KIND: Record<string, HouseKind> = { 'res-1': 'ell', 'res-1-b': 'twofloor', 'res-1-c': 'gables', 'res-1-d': 'modern', 'res-1-e': 'ranch' };

interface Colours { wall: string; roof: string; trim: string; door: string }
const COLOURS: readonly Colours[] = [
  { wall: '#efe0c6', roof: '#c95a4e', trim: '#fffaf0', door: '#7a4a34' }, { wall: '#c7d6e0', roof: '#5a6478', trim: '#ffffff', door: '#b8483e' },
  { wall: '#efdc98', roof: '#4f8f84', trim: '#fffaf0', door: '#5a3a30' }, { wall: '#b5644e', roof: '#6e5348', trim: '#f1e4d0', door: '#2f4a5a' },
  { wall: '#f1ede6', roof: '#4a6fae', trim: '#ffffff', door: '#c98a2e' }, { wall: '#b9c9a4', roof: '#7a5a48', trim: '#fbf6e8', door: '#6a3a3a' },
];
const FLOOR = 11, EAVE = 1.6;

/** Where a house stands on its lot. `x`: its left end; `foot`: how far down its front wall meets the ground; `garage`: the drive's middle. All before mirroring. */
export interface Stand { foot: number; mirror: boolean; left: number; door: number; drive: number; low: boolean }

/** Draws in the units above, mirrored if asked: shapes swap sides, light does not. */
class Kit {
  readonly c: CanvasRenderingContext2D;
  readonly k: Colours;
  readonly m: boolean;
  readonly panes: [number, number, number, number][] = [];
  constructor(c: CanvasRenderingContext2D, k: Colours, m: boolean) { this.c = c; this.k = k; this.m = m; }
  X(x: number, w = 0): number { return this.m ? 100 - x - w : x; }
  box(x: number, y: number, w: number, h: number, col: string): void { this.c.fillStyle = col; this.c.fillRect(this.X(x, w), y, w, h); }
  poly(pts: readonly number[], col: string): void { const c = this.c; c.fillStyle = col; c.beginPath(); for (let i = 0; i < pts.length; i += 2) c.lineTo(pts[i], pts[i + 1]); c.closePath(); c.fill(); }
  /** The ground shadow of a mass `h` high. */
  cast(x: number, w: number, foot: number, h: number, d: number): void {
    const r = this.X(x, w) + w, s = Math.min(11, h * 0.42);
    for (const e of [0, 1, 2]) this.poly([r - 1, foot - e, r + s - e, foot - 3 - e, r + s - e, foot - d - 2 + e, r - 1, foot - d - h * 0.6], 'rgba(18,48,30,0.13)');
  }
  wall(x: number, w: number, foot: number, h: number, col = this.k.wall): void {
    const X = this.X(x, w), c = this.c;
    c.fillStyle = col; c.fillRect(X, foot - h, w, h);
    c.fillStyle = 'rgba(255,255,255,0.14)'; c.fillRect(X, foot - h, w * 0.35, h);
    c.fillStyle = 'rgba(50,30,50,0.16)'; c.fillRect(X, foot - h, w, 1.6); c.fillRect(X + w - 1.2, foot - h, 1.2, h);
    c.fillStyle = 'rgba(70,60,60,0.45)'; c.fillRect(X, foot - 1, w, 1);
  }
  /** A roof with its ridge along the street, hipped at the ends, over a wall whose top is at `top`. `d`: how deep it shows. */
  long(x: number, w: number, top: number, d: number, hip = 5): void {
    const a = this.X(x, w) - EAVE, b = a + w + 2 * EAVE, y = top + 1, ridge = y - d, back = ridge - d * 0.22, r = this.k.roof;
    this.poly([a + hip * 0.4, back, b - hip * 0.4, back, b - hip, ridge, a + hip, ridge], shade(r, 0.9));
    this.poly([a, y, a + hip, ridge, b - hip, ridge, b, y], r);
    this.poly([a, y, a + hip, ridge, a + hip * 0.4, back], tint(r, 0.12)); this.poly([b, y, b - hip, ridge, b - hip * 0.4, back], shade(r, 0.76));
    const c = this.c; c.fillStyle = 'rgba(255,255,255,0.2)'; c.fillRect(a + hip, ridge, b - a - 2 * hip, 0.8);
    c.fillStyle = 'rgba(40,24,40,0.1)'; for (let q = ridge + 3; q < y - 1; q += 3) { const t = hip * (y - q) / d; c.fillRect(a + t, q, b - a - 2 * t, 0.6); }
    c.fillStyle = shade(r, 0.62); c.fillRect(a, y - 0.4, b - a, 1.2);
  }
  /** A roof with its gable to the street over a wall `w` wide whose top is at `top`: `rise` high, reaching back `d`. */
  gable(x: number, w: number, top: number, rise: number, d: number, col = this.k.wall): void {
    const a = this.X(x, w), b = a + w, m = (a + b) / 2, r = this.k.roof, e = EAVE, y = top + 1.4;
    this.poly([a, top + 0.5, m, top - rise + 0.5, b, top + 0.5], col);
    this.poly([a - e, y, m, top - rise, m, top - rise - d, a - e, y - d], tint(r, 0.06)); this.poly([b + e, y, m, top - rise, m, top - rise - d, b + e, y - d], shade(r, 0.8));
    const c = this.c; c.strokeStyle = this.k.trim; c.lineWidth = 1.1; c.beginPath(); c.moveTo(a - e, y); c.lineTo(m, top - rise); c.lineTo(b + e, y); c.stroke();
    c.strokeStyle = 'rgba(255,255,255,0.25)'; c.lineWidth = 0.7; c.beginPath(); c.moveTo(m, top - rise - 0.6); c.lineTo(m, top - rise - d); c.stroke();
  }
  flat(x: number, w: number, top: number, d: number): void {
    const a = this.X(x, w) - 1, c = this.c;
    c.fillStyle = '#e9e6e0'; c.fillRect(a, top - d, w + 2, d + 1); c.fillStyle = '#8c8a8c'; c.fillRect(a + 1.3, top - d + 1.3, w - 0.6, d - 2.2);
    c.fillStyle = 'rgba(30,26,40,0.2)'; c.fillRect(a + 1.3, top - d + 1.3, w - 0.6, 1.4); c.fillStyle = '#c4c0ba'; c.fillRect(a, top, w + 2, 1.4);
  }
  glass(x: number, y: number, w: number, h: number, bars = 1): void {
    const X = this.X(x, w), c = this.c;
    c.fillStyle = this.k.trim; c.fillRect(X - 0.8, y - 0.8, w + 1.6, h + 1.9); c.fillStyle = '#48688c'; c.fillRect(X, y, w, h); c.fillStyle = 'rgba(190,220,240,0.4)'; c.fillRect(X, y, w, h * 0.4);
    this.panes.push([X, y, w, h]);
    c.fillStyle = this.k.trim; for (let i = 1; i <= bars; i++) c.fillRect(X + w * i / (bars + 1) - 0.3, y, 0.6, h);
  }
  /** Windows spread along a wall on the floor whose bottom is at `foot`. */
  row(x: number, w: number, foot: number, n: number): void { for (let i = 0; i < n; i++) this.glass(x + w * (i + 0.5) / n - 2.4, foot - 8.3, 4.8, 4.9); }
  door(x: number, foot: number): void { this.box(x - 3, foot - 9, 6, 9, this.k.trim); this.box(x - 2.2, foot - 8.3, 4.4, 8.3, this.k.door); this.box(x - 3.6, foot - 0.4, 7.2, 1.6, '#b9b2a8'); }
  garage(x: number, w: number, foot: number): void { this.box(x, foot - 8.6, w, 8.6, '#f4efe4'); for (let i = 1; i < 4; i++) this.box(x, foot - 8.6 + i * 2.15, w, 0.5, 'rgba(90,84,74,0.4)'); }
  chimney(x: number, y: number): void { const X = this.X(x, 5); this.c.fillStyle = '#a45a48'; this.c.fillRect(X, y - 9, 5, 9); this.c.fillStyle = 'rgba(40,20,20,0.25)'; this.c.fillRect(X + 3.5, y - 9, 1.5, 9); this.c.fillStyle = '#c98a74'; this.c.fillRect(X - 0.6, y - 10.4, 6.2, 2); }
  porch(x: number, w: number, foot: number): void {
    const X = this.X(x, w), c = this.c;
    c.fillStyle = '#b98a5a'; c.fillRect(X, foot - 0.6, w, 3.4); c.fillStyle = '#8a6040'; c.fillRect(X, foot + 2.8, w, 0.9);
    c.fillStyle = this.k.trim; for (const q of [0, w / 3, 2 * w / 3, w - 1.2]) c.fillRect(X + q, foot - 9, 1.2, 11);
    c.fillStyle = shade(this.k.roof, 0.92); c.fillRect(X - 1, foot - 12, w + 2, 3.6); c.fillStyle = shade(this.k.roof, 0.62); c.fillRect(X - 1, foot - 8.6, w + 2, 0.8);
  }
}
/** `col` darkened to the share `f` of itself. */
const shade = (col: string, f: number): string => '#' + [1, 3, 5].map((i) => Math.round(parseInt(col.slice(i, i + 2), 16) * f).toString(16).padStart(2, '0')).join('');
/** `col` moved towards white by `f`. */
const tint = (col: string, f: number): string => '#' + [1, 3, 5].map((i) => { const v = parseInt(col.slice(i, i + 2), 16); return Math.round(v + (255 - v) * f).toString(16).padStart(2, '0'); }).join('');

/** Where the house of `kind`, garden variant `v`, stands: how far back, and which side the drive is on. */
export function standOf(kind: HouseKind, step: 1 | 2 | 3, v: number): Stand {
  const low = kind === 'ranch' || (kind === 'ell' && step < 3) || (kind === 'modern' && step === 1), mirror = [0, 1, 0, 1, 1, 0][v % 6] === 1;
  const foot = (low ? [72, 66, 75, 70, 64, 73] : [68, 74, 63, 71, 66, 61])[v % 6], left = [0, 3, -3, 2, 5, -2][v % 6];
  const door = { ranch: 38, ell: 48, twofloor: 45, gables: 38, modern: 40 }[kind] + left;
  return { foot, mirror, left, door, drive: 81, low };
}

export function drawWideHouse(p: Painter, kind: HouseKind, step: 1 | 2 | 3, v: number, colours?: Colours): void {
  const s = standOf(kind, step, v), k = colours ?? COLOURS[(v * 5 + kind.length) % COLOURS.length], F = s.foot, q = s.left;
  p.at(F / 90.5, () => {
    const c = p.c; c.save(); c.scale(0.01, 1 / 90.5);
    const h = new Kit(c, k, s.mirror);
    /** A joined garage, on the drive's side, a little back. */
    const joined = (from: number, gabled: boolean): void => { const g = F - 2, w = 91 - from; h.cast(from, w, g, 11, 13); h.wall(from, w, g, 11); h.garage(from + (w - 15) / 2 + 0.5, 15, g); if (gabled) h.gable(from, w, g - 11, 8, 13); else h.long(from, w, g - 11, 12, 3); };
    if (kind === 'ranch') {
      const a = 20 + q, w = step === 1 ? 40 : 52;
      if (step === 3) joined(a + w - 1, false);
      h.cast(a, w, F, 11, 15); h.wall(a, w, F, FLOOR); h.long(a, w, F - FLOOR, 16);
      if (step === 3) h.chimney(a + w - 14, F - 21);
      if (step > 1) { h.cast(a - 2, 20, F + 5, 11, 10); h.wall(a - 2, 20, F + 5, FLOOR + 1); h.gable(a - 2, 20, F - 7, 8, 15); h.glass(a + 3, F - 3.4, 10, 5, 2); h.row(a + 24, w - 25, F, 3); } else h.row(a, 14, F, 1), h.row(a + 23, 17, F, 2);
      h.door(s.door + (step > 1 ? 4 : 0), F);
    } else if (kind === 'ell') {
      const a = 34 + q, w = 37;
      if (step === 3) joined(a + w - 1, true);
      h.cast(a, w, F, 11, 15); h.wall(a, w, F, FLOOR); h.long(a, w, F - FLOOR, 15);
      h.row(a + 19, 17, F, 2); h.door(s.door + 1, F);
      const f = step === 3 ? 2 : 1, W = 22;
      if (step > 1) { h.cast(a - 13, W, F + 4, f * 11, 12); h.wall(a - 13, W, F + 4, f * FLOOR); h.gable(a - 13, W, F + 4 - f * FLOOR, 9, 17); h.row(a - 13, W, F + 4, 2); if (f === 2) { h.row(a - 13, W, F - 7, 2); h.box(a - 13, F - 7.4, W, 0.9, 'rgba(255,255,255,0.45)'); } } else h.row(a, 9, F, 1);
      if (step === 3) h.porch(a + 9.5, w - 10, F);
    } else if (kind === 'twofloor') {
      const a = 28 + q, w = step === 1 ? 32 : 36;
      if (step === 3) joined(a + w - 1, true); else if (step === 2) { h.wall(a - 13, 14, F - 1, FLOOR); h.long(a - 13, 14, F - 12, 10, 3); h.row(a - 12, 12, F - 1, 1); }
      h.cast(a, w, F, 22, 13); h.wall(a, w, F, 2 * FLOOR); h.long(a, w, F - 22, 13, 6);
      if (step > 1) h.chimney(a + 5, F - 29);
      h.row(a, w, F - FLOOR, 3); h.glass(a + 4, F - 8.3, 6, 4.9); h.glass(a + w - 9.5, F - 8.3, 6, 4.9); h.door(s.door, F);
      if (step === 3) h.porch(a + 1, w - 2, F);
    } else if (kind === 'gables') {
      const a = 24 + q, W = 27, f = step === 1 ? 1 : 2;
      if (step === 3) joined(a + 2 * W - 5, false);
      if (step > 1) { const b = a + W - 6, w = step === 3 ? 26 : 20; h.cast(b, w, F - 2, 11 * f, 13); h.wall(b, w, F - 2, f * FLOOR); if (step === 3) h.gable(b + 3, w - 4, F - 2 - f * FLOOR, 8, 14); else h.long(b, w, F - 2 - FLOOR * f, 11, 3); h.row(b + 6, w - 7, F - 2, step === 3 ? 2 : 1); h.row(b + 6, w - 7, F - 13, step === 3 ? 2 : 1); }
      h.cast(a, W, F, f * 11, 14); h.wall(a, W, F, f * FLOOR); h.gable(a, W, F - f * FLOOR, 11, 17);
      h.glass(a + 3, F - 8.3, 5, 4.9); h.glass(a + W - 8, F - 8.3, 5, 4.9); if (f === 2) h.row(a + 1, W - 2, F - FLOOR, 3); h.door(a + W / 2, F);
      if (step === 3) h.chimney(a + W + 1, F - 34);
    } else {
      const a = 18 + q, w = 46;
      if (step === 3) { const from = a + w - 1; h.cast(from, 92 - from, F - 1, 11, 13); h.wall(from, 92 - from, F - 1, 11, '#d8d2c8'); h.garage(from + (92 - from - 15) / 2, 15, F - 1); h.flat(from, 92 - from, F - 12, 13); }
      h.cast(a, w, F, 11, 15); h.wall(a, w, F, FLOOR, '#efece6'); h.box(a, F - 11, 13, 11, '#a8744a'); for (let i = 1; i < 6; i++) h.box(a + i * 2.2, F - 11, 0.4, 11, 'rgba(60,34,18,0.35)');
      h.glass(a + 27, F - 8.8, 16, 7.6, 3); h.glass(a + 4, F - 8, 5, 4.6); h.flat(a, w, F - FLOOR, 16); h.door(s.door - 1, F);
      if (step > 1) { const u = a + 14, W = 28; h.box(u + 1, F - 11.4, W, 3, 'rgba(40,30,50,0.28)'); h.cast(u, W, F - 11, 11, 10); h.wall(u, W, F - 10.5, 11.5, step === 3 ? '#5c6470' : '#c98f5e'); h.glass(u + 3, F - 19.4, 13, 6.4, 2); h.glass(u + 20, F - 19, 5, 5.4); h.flat(u, W, F - 22, 13); }
    }
    c.restore();
    glassOf.set(`${kind}-${step}-${v}`, h.panes.map(([x, y, a, b]) => [x / 100, y / 90.5, a / 100, b / 90.5]));
  });
}
const glassOf = new Map<string, [number, number, number, number][]>();
/** The windows of a house that has been drawn, for the night lights: x, y, w, h in tiles from the lot's top-left corner. */
export const wideHousePanes = (kind: HouseKind, step: 1 | 2 | 3, v: number): readonly [number, number, number, number][] => glassOf.get(`${kind}-${step}-${v}`) ?? [];
/** Where the door is across the lot, in tiles, mirrored: for the path. */
export const doorAt = (kind: HouseKind, step: 1 | 2 | 3, v: number): number => {
  const s = standOf(kind, step, v), x = kind === 'ranch' ? s.door + (step > 1 ? 4 : 0) : kind === 'ell' ? s.door + 1 : kind === 'gables' ? 24 + s.left + 13.5 : kind === 'modern' ? s.door - 1 : s.door;
  return (s.mirror ? 100 - x : x) / 100;
};
