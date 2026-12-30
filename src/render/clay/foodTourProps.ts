// What the shops of a food street or a tourist strip carry (NEIGHBORHOODS_DESIGN.md; the owner picked the quiet version
// of each, 2026-12-30, ?debug=true only). Like nightlife and hipster (shopProps.ts): on the LOT's own front and roof,
// so it works beside any road, painted once into the building's picture. Big shapes, to read from far out. Food is
// shapes and colors only (bread, fruit, rings, pots), nothing that belongs to a people or a country.
//
// Hours, on the day/night clock (render/daylight.ts): the tourist strip shuts at sunset; the food street stays up into
// the night and shuts lot by lot. With day and night off, both are always open.

import { lotDraw } from '../../sim/lotLook';
import { CYCLE_SECONDS, DAY_SECONDS, DUSK_SECONDS, dayNight, daylightEnabled, daylightTime } from '../daylight';
import { shade, type Painter } from './propKit';

export type FairFeel = 'food' | 'tourist';

const clocked = (): boolean => daylightEnabled() && dayNight();
/** Seconds into the cycle when the first food stalls shut, and how far apart the four waves are. */
const LATE = DAY_SECONDS + 60, WAVE = 12;
/** How many waves of the food street have shut: 0 (all open) to 4. They open again half way through the sunrise. */
export function lateStep(): number {
  if (!clocked()) return 0;
  const t = daylightTime();
  if (t < LATE || t >= CYCLE_SECONDS - DUSK_SECONDS / 2) return 0;
  return Math.min(4, 1 + Math.floor((t - LATE) / WAVE));
}
/** Whether the food stalls on tile `i` are open. */
export const foodOpen = (i: number): boolean => lateStep() <= lotDraw(i, 1305) * 3.99;

const AWNINGS = ['#e2453c', '#f2a81d', '#2f9e63', '#2f78c8', '#d8457a'];
const INK = 'rgba(28,24,44,0.28)', WOOD = '#a8733c';
type Goods = 'bread' | 'fruit' | 'rings' | 'pots' | 'ices';
const GOODS: readonly Goods[] = ['bread', 'fruit', 'rings', 'pots', 'ices'];

function goods(p: Painter, x: number, y: number, what: Goods): void {
  for (let k = 0; k < 4; k++) {
    const X = x + 0.05 + k * 0.075;
    if (what === 'bread') { p.disc(X, y, 0.032, '#d9963f', 0.62); p.disc(X - 0.006, y - 0.006, 0.018, '#f0bc6a', 0.45); }
    else if (what === 'fruit') for (const [dx, dy] of [[-0.018, 0], [0.018, 0], [0, -0.028]]) p.disc(X + dx, y + dy, 0.019, ['#e2453c', '#f2a81d', '#7cb83c', '#f2a81d'][k]);
    else if (what === 'rings') { p.disc(X, y - 0.008, 0.033, ['#e8779a', '#8a5a34', '#f4d9a0', '#e8779a'][k]); p.disc(X, y - 0.008, 0.011, WOOD); }
    else if (what === 'pots') { p.rect(X - 0.028, y - 0.035, 0.056, 0.045, '#5b6068'); p.disc(X, y - 0.035, 0.03, ['#e8772e', '#c8452f', '#e0b030', '#7cb83c'][k], 0.45); }
    else { p.rect(X - 0.008, y - 0.012, 0.016, 0.034, '#d9a35a'); p.disc(X, y - 0.026, 0.024, ['#ffd1dc', '#fff3d6', '#bfe8cf', '#c9a27a'][k]); }
  }
}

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

/** A market stall with its goods; shut, the front is boarded and the roof stays. */
function stall(p: Painter, x: number, y: number, w: number, col: string, what: Goods | 'souvenirs', open: boolean, look: number): void {
  if (open && what !== 'souvenirs') p.who(x + w * 0.5, y - 0.12, 3, look, y - 0.002);
  p.at(y, () => {
    p.rect(x + 0.03, y - 0.02, w, 0.04, INK);
    p.rect(x, y - 0.12, w, 0.12, WOOD); p.rect(x, y - 0.12, w, 0.022, '#c9975a');
    awning(p, x, y, w, col);
    if (!open) { p.rect(x + 0.02, y - 0.27, w - 0.04, 0.155, '#8b7f76'); for (let i = 1; i < 5; i++) p.rect(x + 0.02, y - 0.27 + i * 0.03, w - 0.04, 0.006, 'rgba(40,34,46,0.35)'); return; }
    if (what !== 'souvenirs') { p.c.save(); p.c.translate(x + w / 2, y - 0.135); p.c.scale(1.35, 1.35); goods(p, -0.16, 0, what); p.c.restore(); return; }
    for (let r = 0; r < 2; r++) for (let k = 0; k < 6; k++) p.rect(x + 0.03 + k * (w - 0.1) / 5, y - 0.25 + r * 0.07, 0.04, 0.052, AWNINGS[(k + r * 2 + look) % 5]);
  });
}

/** Soft white puffs rising. */
function steam(p: Painter, x: number, y: number): void {
  p.at(2, () => { for (const [dx, dy, r] of [[0, 0, 0.022], [0.022, -0.045, 0.03], [-0.004, -0.098, 0.037]]) p.disc(x + dx, y + dy, r, 'rgba(255,255,255,0.72)'); });
}

export type Emblem = 'ring' | 'loaf' | 'cup' | 'bowl';
export const EMBLEMS: readonly Emblem[] = ['ring', 'loaf', 'cup', 'bowl'];
/** A great thing to eat or drink on the roof, its middle at (x, y). */
export function emblem(p: Painter, x: number, y: number, what: Emblem): void {
  p.at(0.75, () => {
    const c = p.c; c.save(); c.translate(x, y); c.scale(1.35, 1.35); c.translate(-x, -y);
    p.disc(x + 0.03, y + 0.1, 0.14, INK, 0.45);
    p.rect(x - 0.008, y + 0.02, 0.016, 0.09, '#4a4048');
    if (what === 'ring') { p.disc(x, y, 0.15, '#c97f3a'); p.disc(x, y - 0.012, 0.135, '#ec7fa4'); p.disc(x, y - 0.008, 0.05, '#7a4a30'); for (let k = 0; k < 9; k++) p.rect(x + Math.cos(k * 0.7) * 0.095 - 0.01, y - 0.012 + Math.sin(k * 0.7) * 0.095 - 0.006, 0.022, 0.012, ['#fff3c4', '#6fc7e0', '#ffffff'][k % 3]); }
    else if (what === 'loaf') { p.disc(x, y, 0.19, '#c9812f', 0.55); p.disc(x, y - 0.018, 0.17, '#e8a94f', 0.48); for (const dx of [-0.08, 0, 0.08]) p.line([x + dx - 0.02, y + 0.02, x + dx + 0.025, y - 0.065], '#fbdc9a', 0.028); }
    else if (what === 'cup') { p.disc(x + 0.115, y - 0.005, 0.055, '#f6efe0'); p.disc(x + 0.115, y - 0.005, 0.026, '#4a4048'); p.rect(x - 0.11, y - 0.08, 0.22, 0.15, '#f6efe0'); p.disc(x, y + 0.07, 0.11, '#f6efe0', 0.35); p.disc(x, y - 0.08, 0.11, '#ffffff', 0.35); p.disc(x, y - 0.078, 0.085, '#7a4a30', 0.3); }
    else { p.disc(x, y - 0.01, 0.17, '#3f78c4', 0.75); p.rect(x - 0.18, y - 0.15, 0.36, 0.14, 'rgba(0,0,0,0)'); p.disc(x, y - 0.05, 0.17, '#f6efe0', 0.36); p.disc(x, y - 0.052, 0.14, '#f0b63a', 0.3); for (const [dx, c] of [[-0.06, '#e2453c'], [0.01, '#5aa04c'], [0.07, '#fbf3e2']] as const) p.disc(x + dx, y - 0.07, 0.034, c); }
    c.restore();
  });
  if (what === 'cup' || what === 'bowl') steam(p, x - 0.02, y - 0.15);
}

/** A great bunch of balloons tied to the roof at (x, y). */
export function balloons(p: Painter, x: number, y: number, seed: number): void {
  p.at(0.75, () => {
    const at = [[-0.13, -0.1], [0.13, -0.09], [0, -0.2], [-0.05, -0.04], [0.07, -0.02]] as const;
    for (const [dx, dy] of at) p.line([x, y + 0.14, x + dx, y + dy + 0.07], 'rgba(40,34,46,0.8)', 0.008);
    at.forEach(([dx, dy], k) => { const col = AWNINGS[(seed + k) % 5]; p.disc(x + dx, y + dy, 0.095, shade(col)); p.disc(x + dx - 0.008, y + dy - 0.01, 0.083, col); p.disc(x + dx - 0.03, y + dy - 0.035, 0.024, 'rgba(255,255,255,0.65)'); });
  });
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

/** What stands along the front of a lot, `w` tiles wide, at sprite bottom. `big`: this lot has the bus (tourists only). */
export function fairForecourt(p: Painter, w: number, feel: FairFeel, v: number, open: boolean, big: boolean): void {
  p.at(0.005, () => p.paving(0.005, 0.86, w - 0.01, 0.125, feel === 'food' ? '#c9986f' : '#d9c7a0', 0.12));
  if (feel === 'tourist' && v % 3 !== 1) for (let i = 0; i < w; i++) bunting(p, i + 0.03, i + 0.97, 0.978);
  for (let i = 0; i < w; i++) {
    const k = (v + i * 2) % 6, col = AWNINGS[(v + i) % 5];
    if (feel === 'food') {
      const what = GOODS[(v + i * 3) % 5];
      if (k === 0 || k === 3) { stall(p, i + 0.04, 0.965, 0.44, col, what, open, v + i); stall(p, i + 0.52, 0.965, 0.44, AWNINGS[(v + i + 2) % 5], GOODS[(v + i * 3 + 2) % 5], open, v + i + 5); if (open && what === 'pots') steam(p, i + 0.24, 0.5); }
      else if (k === 1 || k === 4) { stall(p, i + 0.06, 0.965, 0.48, col, what, open, v + i); p.shaded(i + 0.77, 0.955, AWNINGS[(v + 2) % 5], v + 3, open, open); if (open) steam(p, i + 0.3, 0.49); }
      else { p.shaded(i + 0.2, 0.955, col, v, open, open); p.shaded(i + 0.55, 0.96, col, v + 7, open, open); if (open) { p.cart(i + 0.72, 0.97, col, k === 2 ? 'ice' : 'coffee', v + 2); p.crowd(i + 0.25, i + 0.6, 0.975, 0.985, 2, v); } }
    } else if (k === 0 || k === 3) { stall(p, i + 0.02, 0.965, 0.55, col, 'souvenirs', open, v + i); if (open) { snap(p, i + 0.66, 0.97, v + 2); p.crowd(i + 0.74, i + 0.98, 0.93, 0.98, 3, v + 4); } }
    else if (k === 1) { stall(p, i + 0.43, 0.965, 0.55, col, 'souvenirs', open, v + 3); if (open) p.crowd(i + 0.04, i + 0.4, 0.93, 0.98, 5, v + 1); }
    else if (k === 2) { stall(p, i + 0.03, 0.965, 0.45, col, 'souvenirs', open, v); stall(p, i + 0.52, 0.965, 0.45, AWNINGS[(v + i + 2) % 5], 'souvenirs', open, v + 2); if (open) { snap(p, i + 0.5, 0.985, v + 8); p.crowd(i + 0.1, i + 0.9, 0.975, 0.985, 4, v); } }
    else if (k === 4) { p.board(i + 0.12, 0.955, '#2f78c8'); p.board(i + 0.2, 0.955, '#2f78c8'); if (open) { p.crowd(i + 0.28, i + 0.5, 0.93, 0.975, 3, v + 6); stall(p, i + 0.52, 0.965, 0.45, col, 'souvenirs', open, v); } }
    else { p.bench(i + 0.08, 0.955); if (open) { p.sit(i + 0.13, 0.937, 1, v); p.cart(i + 0.36, 0.96, col, 'ice', v); snap(p, i + 0.75, 0.975, v + 5); p.crowd(i + 0.8, i + 0.98, 0.93, 0.98, 2, v); } }
  }
  if (big && open) bus(p, 0.14, 0.99, true);
}
