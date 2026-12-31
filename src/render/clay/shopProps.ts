// What the shops of a nightlife or hipster place carry (NEIGHBORHOODS_DESIGN.md; owner 2026-12-30, ?debug=true only):
// signs and painted walls on the building, and on the lot's own front the crowd, tables, string lights, carts and trucks.
// All of it is on the LOT, so it works beside any road, avenues included (nearly every shop in a big city stands on one);
// streetProps.ts adds a little on plain streets. Nightlife sleeps by day: nobody out, the lights and signs off.
// Painted once per design and variant into one sprite, like the suburb's gardens. `signs` and `lightBulbs` (propKit.ts)
// say where the lights are, for the night.

import type { World } from '../../sim/World';
import { lotDraw } from '../../sim/lotLook';
import { ZONE_C } from '../../sim/constants';
import { dayNight, daylight, daylightEnabled } from '../daylight';
import { clayTreeImage, dressedPicture, PLOT_ASPECT, type ClaySprite } from './ClaySprites';
import { feelLookAt } from './feelLook';
import { offDusk, withNightPaving } from './nightPaving';
import { withGarden } from './suburbProps';
import { houseToScale } from './houseScale';
import { dressLot, feelForecourt, type LotFeel } from './feelLots';
import { hotel, HOTELS, stallAt, tourForecourt } from './tourProps';
import { lightBulbs, neonLines, paintOver, shade, Painter, type Neon } from './propKit';

/** Dressings per design (each with its own garden plan too). */
const VARIANTS = 6;
export type ShopFeel = 'nightlife' | 'hipster';

/** Sprite px (128 px art) to tiles from the lot's corner. */
export function lotPoint(s: Pick<ClaySprite, 'meta'>, x: number, y: number): [number, number] {
  const m = s.meta, w = m.right - m.left + 1, h = w * PLOT_ASPECT;
  return [(x - m.left) / w, (y - (m.bottom + 1 - h)) / h];
}

/** `at`: tiles from the lot's corner: a blade's foot, else the sign's middle. `size`: a blade's height, a front's width, the round one's height, a hanging one's side. */
export interface Sign { how: 'blade' | 'front' | 'big' | 'hang'; kind: Neon; at: [number, number]; size: number; a: string; b: string; body: string }
/** A run of tube on the building itself. */
export interface Tube { pts: number[]; col: string; w: number }

const BLADES: readonly [Neon, string, string, string][] = [['bolt', '#ffd23f', '#fff0c0', '#c4344f'], ['star', '#4de1ff', '#fff0c0', '#3b47b8'], ['note', '#c77bff', '#ffe9a0', '#8a35b0'], ['cocktail', '#4de1ff', '#ffd0e4', '#c2417c']];
const FRONTS: readonly [Neon, string, string, string][] = [['beer', '#ffb02e', '#ffd98a', '#2c7a54'], ['dice', '#7dff9b', '#ffffff', '#2b8078'], ['cocktail', '#ff5d8f', '#b8ff9a', '#6a4ab0'], ['star', '#ffd23f', '#ff8fc0', '#b8406e']];
/** Where each design takes its signs (sprite px): the foot of a tall one at the side, the middle of the roof, of the shop front, and of a small one hung by the door. */
const PLACES: Record<string, { side: readonly [number, number, number]; roof: readonly [number, number]; front: readonly [number, number]; hang: readonly [number, number] }> = {
  'com-3-i': { side: [100, 74, 0.5], roof: [66, 22], front: [64, 73], hang: [33, 78] }, 'com-3-g': { side: [100, 74, 0.54], roof: [64, 17], front: [64, 72], hang: [33, 80] },
  'com-3-d': { side: [100, 74, 0.46], roof: [66, 24], front: [64, 72], hang: [33, 80] }, 'com-3-b': { side: [105, 76, 0.46], roof: [62, 30], front: [64, 64], hang: [35, 80] },
  'com-3-c-wealthy': { side: [101, 72, 0.5], roof: [66, 18], front: [64, 74], hang: [101, 66] },
  'com-2-e': { side: [106, 78, 0.42], roof: [66, 34], front: [62, 62], hang: [104, 56] }, 'com-2-e-communal': { side: [106, 66, 0.4], roof: [66, 34], front: [62, 62], hang: [104, 56] },
  'com-2-c': { side: [106, 78, 0.42], roof: [64, 34], front: [64, 60], hang: [24, 66] }, 'com-2-a-wealthy': { side: [106, 78, 0.42], roof: [64, 32], front: [64, 48], hang: [104, 64] },
};
const TUBES: Record<string, [number[], string, number][]> = {
  'com-2-d': [[[46, 61, 50, 66, 63, 69, 77, 66, 81, 61], '#ff4fa3', 0.014], [[29, 79, 29, 48, 98, 48, 98, 79], '#4de1ff', 0.011]],
  'com-3-g': [[[39, 78, 52, 80, 75, 80, 90, 78], '#5ff0e0', 0.014]],
  'com-1-d': [[[24, 64, 89, 64], '#ff5d5d', 0.014], [[24, 77, 89, 77], '#4de1ff', 0.01]],
  'com-3-i': [[[39, 75, 89, 75], '#a77bff', 0.012]],
};

/** The signs and tubes on design `s`, variant `v`, on a nightlife street. */
export function signs(s: Pick<ClaySprite, 'id' | 'meta'>, v: number): { signs: Sign[]; tubes: Tube[] } {
  const out: Sign[] = [], place = PLACES[s.id];
  if (s.id === 'com-2-d') out.push({ how: 'big', kind: 'disc', at: [0.507, 0.06], size: 0.44, a: '#ff4fa3', b: '#4de1ff', body: '#231d36' });
  // Half the lots have one, and neighbours seldom the same sort.
  if (place && v % 2 === 0) {
    const turn = (v / 2 + s.id.charCodeAt(6) + s.id.length) % 4, [kind, a, b, body] = (turn === 0 ? BLADES : FRONTS)[(v + s.id.length) % 4];
    if (turn === 0) out.push({ how: 'blade', kind, at: lotPoint(s, place.side[0], place.side[1]), size: place.side[2], a, b, body });
    else if (turn === 1) out.push({ how: 'front', kind, at: lotPoint(s, ...place.front), size: 0.46, a, b, body });
    else if (turn === 2) out.push({ how: 'big', kind, at: lotPoint(s, ...place.roof), size: 0.25, a, b, body });
    else out.push({ how: 'hang', kind, at: lotPoint(s, ...place.hang), size: 0.15, a, b, body });
  }
  const tubes = (TUBES[s.id] ?? []).map(([px, col, w]) => { const pts: number[] = []; for (let i = 0; i < px.length; i += 2) pts.push(...lotPoint(s, px[i], px[i + 1])); return { pts, col, w }; });
  return { signs: out, tubes };
}

/** A tube switched off: its colour through grey glass. */
const dull = (hex: string): string => '#' + [1, 3, 5].map((i) => Math.round(parseInt(hex.slice(i, i + 2), 16) * 0.45 + 95).toString(16).padStart(2, '0')).join('');

/** A sign's tubes, in tiles, each with its colour and width: dull by day here, bright at night. */
export function signTubes(q: Sign): Tube[] {
  const [x, y] = q.at, out: Tube[] = [];
  const small = (cx: number, cy: number, s: number, a: string, b: string): void => { for (const l of neonLines(q.kind)) { const pts = l.pts.map((n, i) => (i % 2 ? cy : cx) + n * s / 2); if (l.close) pts.push(pts[0], pts[1]); out.push({ pts, col: l.second ? b : a, w: s * 0.085 }); } };
  if (q.how === 'big') small(x, y, q.size, q.a, q.b);
  else if (q.how === 'hang') small(x, y, q.size * 0.72, q.a, q.b);
  else if (q.how === 'blade') {
    const e = 0.068, h = q.size;
    small(x, y - h + 0.085, 0.115, q.b, '#ffffff'); out.push({ pts: [x - e, y - 0.012, x - e, y - h + 0.012, x + e, y - h + 0.012, x + e, y - 0.012, x - e, y - 0.012], col: q.a, w: 0.011 });
  } else { small(x, y, 0.08, q.b, '#ffffff'); for (const s of [-1, 1]) out.push({ pts: [x + s * 0.065, y, x + s * (q.size / 2 - 0.03), y], col: q.a, w: 0.012 }); }
  return out;
}

/** A sign's board by day: its colour gone grey. */
const mute = (hex: string): string => '#' + [1, 3, 5].map((i, k) => Math.round(parseInt(hex.slice(i, i + 2), 16) * 0.38 + [128, 124, 134][k] * 0.62).toString(16).padStart(2, '0')).join('');

function hang(p: Painter, sign: Sign, awake: boolean): void {
  const q = awake ? sign : { ...sign, body: mute(sign.body) }, [x, y] = q.at, c = p.c, slab = (X: number, Y: number, w: number, h: number, col: string): void => { c.fillStyle = col; c.beginPath(); c.roundRect(X, Y, w, h, 0.014); c.fill(); };
  p.at(0.7, () => {
    if (q.how === 'big') {
      const k = q.size / 2;
      for (const d of [-0.5, 0.5]) p.rect(x + d * k - 0.004, y + k * 0.7, 0.008, k * 0.75, '#2f2c38');
      p.disc(x + 0.02, y + 0.02, k * 1.12, 'rgba(28,24,44,0.28)'); p.disc(x, y, k * 1.14, '#5b5470'); p.disc(x, y, k * 1.06, q.body);
    } else if (q.how === 'hang') {
      const h = q.size / 2; p.rect(x - h - 0.01, y - h - 0.03, q.size + 0.02, 0.012, '#3a3d44'); p.rect(x - h + 0.02, y - h + 0.02, q.size, q.size, 'rgba(28,24,44,0.3)'); slab(x - h, y - h, q.size, q.size, q.body);
    } else if (q.how === 'blade') {
      const w = 0.16, h = q.size;
      p.rect(x + w / 2, y - h, 0.03, h, 'rgba(28,24,44,0.35)'); for (const t of [0.15, 0.8]) p.rect(x - w / 2 - 0.02, y - h * t, 0.03, 0.01, '#3a3d44');
      slab(x - w / 2, y - h, w, h + 0.012, shade(q.body)); slab(x - w / 2, y - h, w, h, q.body);
    } else { const h = 0.105; p.rect(x - q.size / 2 + 0.01, y + h / 2, q.size, 0.02, 'rgba(28,24,44,0.35)'); slab(x - q.size / 2, y - h / 2, q.size, h, q.body); }
    for (const t of signTubes(q)) p.line(t.pts, dull(t.col), t.w);
  });
}

const MUTED = ['#e0785a', '#f0c25a', '#3f8f8a', '#f3e6cc', '#2d4a5e', '#d99aa0'];
/** A painted wall over the shop front, between the windows and the door (sprite px). */
const WALLS: Record<string, readonly [number, number, number, number]> = { 'com-3-i': [40, 71, 90, 77], 'com-3-green': [42, 71, 88, 80], 'com-3-communal': [40, 71, 90, 77], 'com-1-c-green': [45, 47, 86, 58] };
/** Flat roofs that can take a tank, a terrace or a painting (sprite px: left, top, right, bottom). */
const ROOFS: Record<string, readonly [number, number, number, number]> = { 'com-3-i': [43, 14, 87, 33], 'com-2-c': [32, 27, 96, 47], 'com-3-green': [43, 17, 86, 35], 'com-1-b': [40, 29, 88, 53], 'res-3-b': [43, 20, 86, 37], 'res-3-e': [50, 13, 78, 27] };

function tank(p: Painter, x: number, y: number): void {
  p.at(0.13, () => {
    for (const d of [-0.05, 0.045]) p.rect(x + d, y - 0.06, 0.009, 0.07, '#4a4038');
    p.rect(x - 0.06, y - 0.17, 0.12, 0.11, '#9a6a44'); for (let i = 1; i < 5; i++) p.rect(x - 0.06 + i * 0.024, y - 0.17, 0.004, 0.11, 'rgba(60,34,18,0.4)'); p.rect(x + 0.03, y - 0.17, 0.03, 0.11, 'rgba(40,20,20,0.2)');
    const c = p.c; c.fillStyle = '#6e4a34'; c.beginPath(); c.moveTo(x - 0.072, y - 0.17); c.lineTo(x, y - 0.225); c.lineTo(x + 0.072, y - 0.17); c.fill();
  });
}
function terrace(p: Painter, x: number, y: number, w: number, h: number, look: number): void {
  p.at(0.12, () => {
    p.rect(x, y, w, h, '#b98a5a'); for (let i = 1; i < h / 0.03; i++) p.rect(x, y + i * 0.03, w, 0.003, 'rgba(70,40,20,0.3)');
    for (let i = 0; i * 0.055 < w - 0.02; i++) { p.disc(x + 0.03 + i * 0.055, y + 0.02, 0.027, i % 2 ? '#4f9a48' : '#6cb45a'); if (i % 3 === 1) p.disc(x + 0.03 + i * 0.055, y + 0.012, 0.009, '#f3d04a'); }
    p.disc(x + w * 0.72, y + h * 0.7, 0.03, '#f1e8d6', 0.6);
  });
  p.sit(x + w * 0.35, y + h - 0.012, 1, look);
}

/** Paves a shop's front yard from sprite row `from` down, so people can stand and sit there. */
function yard(p: Painter, s: ClaySprite, from: number, col: string): void {
  const [x0, y0] = lotPoint(s, 14, from), [x1, y1] = lotPoint(s, 113, 106);
  p.at(0, () => p.paving(x0, y0, x1 - x0, y1 - y0, col, (x1 - x0) / 7));
}

const BULBS = { nightlife: ['#ffd23f', '#ff7ab0', '#6fe0ff'], hipster: ['#ffe08a'] };
const GROUND = { nightlife: '#8f86a3', hipster: '#c99a78' }, HOT = ['#d8457a', '#3f6fd0', '#e08a2e', '#8a45c0'], TRUCKS = ['#2ea39a', '#e0683a', '#d8457a', '#4a6fd0', '#e0b030', '#6fa04a'];
/** Designs whose own picture fills their front. */
export const FULL = new Set(['com-3-c-wealthy', 'com-3-j-communal', 'com-2-a-wealthy', 'com-2-d']);
/** What stands along the front of a lot, `w` tiles wide, whatever road it is on. `truck`: the colour of a food truck there, or -1. */
function forecourt(p: Painter, w: number, feel: 'nightlife' | 'hipster', v: number, awake: boolean, truck: number, y0 = 0.86): void {
  // Some hipster fronts have a painted pavement, big blocky shapes that show from further out.
  p.at(0.005, () => { if (feel === 'hipster' && v % 3 !== 1) p.mural(0.005, y0, w - 0.01, 0.985 - y0, MUTED, 90 + v, 0.125); else p.paving(0.005, y0, w - 0.01, 0.985 - y0, GROUND[feel], 0.12); });
  const night = feel === 'nightlife', strung = night ? v % 3 !== 2 : v % 2 === 0;
  if (strung) for (let i = 0; i < w; i++) p.lights(i + 0.03, i + 0.97, 0.972, BULBS[feel], awake);
  for (let i = 0; i < w; i++) {
    const k = (v + i * 2) % 6;
    if (truck >= 0 && i === w - 1) {
      if (night && !awake) continue;
      p.foodTruck(i + 0.5, 0.955, TRUCKS[truck]); p.crowd(i + 0.08, i + 0.48, 0.93, 0.975, 4, v + 3); continue;
    }
    if (night) {
      if (k === 0) { if (awake) p.crowd(i + 0.06, i + 0.94, 0.9, 0.975, 9, v + i); }
      else if (k === 1) { for (const x of [0.2, 0.55, 0.85]) p.shaded(i + x, 0.955, HOT[(v + i) % 4], v + Math.round(x * 9), awake, awake); }
      else if (k === 2) { p.planter(i + 0.03, 0.96, 0.2, '#4a3f5e', v); p.planter(i + 0.77, 0.96, 0.2, '#4a3f5e', v + 2); if (awake) p.crowd(i + 0.27, i + 0.75, 0.9, 0.97, 5, v + 9); }
      else if (k === 3) { p.shaded(i + 0.24, 0.955, HOT[(v + 1) % 4], v, awake, awake); if (awake) p.crowd(i + 0.45, i + 0.94, 0.9, 0.975, 5, v + 4); }
      else if (k === 4) { if (awake) p.crowd(i + 0.06, i + 0.6, 0.9, 0.975, 7, v + 12); p.board(i + 0.8, 0.95, '#d8457a'); }
      else { p.shaded(i + 0.3, 0.955, HOT[v % 4], v + 3, awake, awake); p.shaded(i + 0.7, 0.955, HOT[v % 4], v + 8, awake, awake); }
    } else if (k === 0) { p.cart(i + 0.14, 0.96, MUTED[2], 'coffee', 5); p.crowd(i + 0.42, i + 0.72, 0.93, 0.965, 3, v + 2); p.planter(i + 0.78, 0.96, 0.18, MUTED[0], 1); }
    else if (k === 1) { p.crates(i + 0.08, 0.95, MUTED); p.who(i + 0.2, 0.98, 3, 10); p.shaded(i + 0.66, 0.955, MUTED[1], v); }
    else if (k === 2) { p.bikes(i + 0.1, 0.955, 6, 2); p.shaded(i + 0.7, 0.955, MUTED[0], v + 3); }
    else if (k === 3) { p.bench(i + 0.08, 0.955); p.sit(i + 0.125, 0.937, 1, 6); p.planter(i + 0.32, 0.96, 0.22, MUTED[2], 0); p.shaded(i + 0.78, 0.955, MUTED[2], v + 1); }
    else if (k === 4) { p.shaded(i + 0.24, 0.955, MUTED[2], v); p.shaded(i + 0.62, 0.955, MUTED[0], v + 5); p.board(i + 0.86, 0.95, '#2d3a35'); }
    else { p.crates(i + 0.62, 0.95, MUTED); p.bikes(i + 0.1, 0.955, 4, 0); p.who(i + 0.5, 0.965, 0, 8); }
  }
}

function dressNight(p: Painter, s: ClaySprite, v: number, awake: boolean): void {
  const all = signs(s, v);
  for (const t of all.tubes) p.at(0.69, () => p.line(t.pts, dull(t.col), t.w * 0.8));
  for (const q of all.signs) hang(p, q, awake);
  if (s.id === 'com-2-d') {
    yard(p, s, 80, '#a9a2b4');
    const [x, y] = lotPoint(s, 63, 80);
    p.at(0.01, () => { p.rect(x - 0.075, y, 0.15, 1 - y, '#7a2f9c'); p.rect(x - 0.064, y, 0.128, 1 - y, '#a03fc4'); });
    // Two on the door, at night.
    if (awake) for (const d of [-0.115, 0.115]) p.at(0.8, () => { const X = x + d, Y = 0.79, c = p.c; p.disc(X + 0.012, Y, 0.035, 'rgba(28,26,30,0.28)', 0.4); c.fillStyle = '#1c1d24'; c.beginPath(); c.roundRect(X - 0.03, Y - 0.115, 0.06, 0.115, 0.012); c.fill(); p.disc(X, Y - 0.13, 0.02, d < 0 ? '#c08a5e' : '#8c5f42'); p.rect(X - 0.006, Y - 0.108, 0.012, 0.03, '#f4f0e6'); });
  }
  if (s.id === 'com-2-c' || s.id === 'com-2-a-wealthy') { yard(p, s, 82, '#bab4bd'); for (let i = 0; i < 3; i++) if (i !== v % 4) p.table(0.2 + i * 0.3, 0.88, '#8e3f5e', v * 3 + i, awake); }
}

function dressHipster(p: Painter, s: ClaySprite, v: number): void {
  const roof = ROOFS[s.id];
  if (s.id === 'com-2-c') {
    yard(p, s, 82, '#b9aa9a');
    const [a, b] = lotPoint(s, 30, 50), [c, d] = lotPoint(s, 98, 62);
    p.at(0.12, () => p.mural(a, b, c - a, d - b, MUTED, 30 + v, 0.075));
    p.bikes(0.08, 0.92, 4, v); p.table(0.48, 0.9, '#3f8f8a', v); if (v % 3) p.table(0.76, 0.9, '#e0785a', v + 7);
  }
  const wall = WALLS[s.id];
  if (wall) { const [a, b] = lotPoint(s, wall[0], wall[1]), [c, d] = lotPoint(s, wall[2], wall[3]); p.at(0.11, () => p.mural(a, b, c - a, d - b, MUTED, 40 + v, 0.09)); }
  if (roof && !(s.id === 'com-1-b' && v % 2)) {
    const [x, y] = lotPoint(s, roof[0], roof[1]), [x1, y1] = lotPoint(s, roof[2], roof[3]), w = x1 - x, h = y1 - y;
    if (v % 3 === 0) terrace(p, x, y, w, h, v); else p.at(0.12, () => p.mural(x, y, w, h, MUTED, 60 + v, 0.15));
    if (v % 3 !== 1) tank(p, x + w * 0.75, y + h * 0.75);
  }
}

/** How far nightlife has woken, 0 (day) to 8 (night), in steps so the map is painted again only as each step comes. Awake always for a player who has day and night switched off. */
export const nightStep = (): number => (!daylightEnabled() || !dayNight() ? 8 : Math.round(8 * Math.max(0, Math.min(1, (daylight().dark - 0.2) / 0.5))));
/** Whether the nightlife at tile `i` is up: from its own moment in the sunset till the sunrise. */
export const awakeAt = (i: number, step = nightStep()): boolean => step > lotDraw(i, 1302) * 7.99;

const HIP = new Set(['res-3-b', 'res-3-e']);
const LOT_FEELS = new Set<string>(['bougie', 'gentrified', 'college']), isLotFeel = (f: string | null): f is LotFeel => f !== null && LOT_FEELS.has(f);
/** Whether what stands on tile `i`'s front is open: nightlife from its moment in the sunset, tourists until then. */
const openAt = (feel: string, i: number): boolean => feel === 'nightlife' ? awakeAt(i) : feel !== 'tourist' || !daylightEnabled() || !dayNight() || !awakeAt(i);
/** The food truck on tile `i`'s lot, as a colour, or -1: at most one in every 5 × 4 tiles, the next one's another colour. */
function truckAt(world: World, i: number): number {
  const W = world.grid.width, x = i % W, y = (i - x) / W, bx = Math.floor(x / 5), by = Math.floor(y / 4), pick = Math.floor(lotDraw(by * 4099 + bx, 1303) * 20);
  return x % 5 === pick % 5 && y % 4 === Math.floor(pick / 5) ? (bx + by * 2) % TRUCKS.length : -1;
}

/** What shines on a front, in tiles from its corner: bulbs, and the food truck's foot. `w`: a merged lot's width, else 0. */
export function frontLights(design: string, feel: ShopFeel, v: number, truck: number, w = 0): { bulbs: { x: number; y: number; col: string }[]; truck: [number, number] | null } {
  const own = !w && FULL.has(design), strung = own ? design !== 'com-2-d' : feel === 'nightlife' ? v % 3 !== 2 : v % 2 === 0;
  const bulbs: { x: number; y: number; col: string }[] = [];
  if (strung) for (let i = 0; i < (w || 1); i++) lightBulbs(i + 0.03, i + 0.97, 0.972).forEach((b, k) => bulbs.push({ x: b.x, y: b.y + 0.008, col: BULBS[feel][k % BULBS[feel].length] }));
  return { bulbs, truck: truck >= 0 ? [0.5, 0.955] : null };
}
/** Whether the tourist shop on tile `i`, or `down` rows below it (a merged lot's front), has a stall. */
const stallOn = (world: World, i: number, down = 0): boolean => { const W = world.grid.width; return stallAt(i % W, Math.floor(i / W) + down); };

/** 0, or a number that changes with what drawMergedFront draws there. */
export const mergedFrontCode = (world: World, i: number): number => { const f = world.layers.zone[i] === ZONE_C ? feelLookAt(world, i) : null; return f === 'hipster' ? 1 : f === 'nightlife' ? (awakeAt(i) ? 2 : 3) : f === 'bougie' ? 4 : f === 'gentrified' ? 5 : f === 'tourist' ? (openAt(f, i) ? 6 : 7) : 0; };

const fronts = new Map<string, { canvas: HTMLCanvasElement; w: number }>();
/** The front of the merged lot (anchor `i`, `w` × `h` tiles), drawn over its picture: (sx, sy) the top-left of its front row, `T` px a tile. */
export function drawMergedFront(ctx: CanvasRenderingContext2D, world: World, i: number, w: number, sx: number, sy: number, T: number, h: number): void {
  if (T < 12 || world.layers.zone[i] !== ZONE_C || world.layers.abandoned[i] !== 0) return;
  const feel = feelLookAt(world, i);
  if (feel !== 'nightlife' && feel !== 'hipster' && feel !== 'tourist' && !isLotFeel(feel)) return;
  const im = mergedFrontPicture(feel, w, shopVariant(i), openAt(feel, i), T, feel === 'tourist' && stallOn(world, i, h - 1));
  if (im) ctx.drawImage(im, sx, sy - 0.1 * T, w * T, 1.1 * T);
}
/** That front's picture, from 0.1 tile above its row down. */
export function mergedFrontPicture(feel: ShopFeel | 'tourist' | LotFeel, w: number, v: number, awake: boolean, T: number, stalls = false): HTMLCanvasElement | null {
  const px = T <= 60 ? 64 : 128, key = `${feel}/${w}/${v}/${awake}/${px}/${stalls}`;
  let f = fronts.get(key);
  if (!f) {
    const canvas = document.createElement('canvas');
    canvas.width = w * px; canvas.height = px * 1.1;
    const c = canvas.getContext('2d');
    if (!c) return null;
    c.setTransform(px, 0, 0, px, 0, px * 0.1);
    const p = new Painter(c, px);
    if (isLotFeel(feel)) feelForecourt(p, w, feel, v, 0.9); else if (feel === 'tourist') tourForecourt(p, w, v, awake, false, stalls); else forecourt(p, w, feel, v, awake, -1, 0.9);
    p.paint();
    fronts.set(key, f = { canvas, w });
  }
  return f.canvas;
}
/** The dressed pictures, those on a nightlife place's purple paving apart from the rest. */
const plainMade = new Map<string, ClaySprite>(), duskMade = new Map<string, ClaySprite>();
const madeFor = (clay: ClaySprite): Map<string, ClaySprite> => (offDusk(clay) === clay ? plainMade : duskMade);
export const shopVariant = (i: number): number => Math.floor(lotDraw(i, 1301) * VARIANTS);

/** The sprite to draw on tile `i` instead of `clay`: the same building, with what its street gives it. `clay` itself where that is nothing. */
export function withShopProps(world: World, i: number, clay: ClaySprite | undefined): ClaySprite | undefined {
  const feel = clay ? feelLookAt(world, i) : null;
  if (!clay || !feel || world.layers.abandoned[i] !== 0) return clay;
  const shop = clay.id.startsWith('com-');
  if (isLotFeel(feel)) return withLotFeel(i, clay, feel, shop);
  if ((!shop && !HIP.has(clay.id)) || (feel !== 'nightlife' && feel !== 'hipster' && feel !== 'tourist') || (feel !== 'hipster' && !shop)) return clay;
  return dressShop(clay, feel, shopVariant(i), openAt(feel, i), shop && !FULL.has(clay.id) ? truckAt(world, i) : -1, feel === 'tourist' && stallOn(world, i));
}

/** The bare pictures the dressed ones came from. */
const bare = new Map<string, ClaySprite>();
/** The dressed sprite `id` as it is with its people out and its lights on. */
export function awakeShop(id: string): ClaySprite | undefined {
  const d = readDressed(id), clay = d && bare.get(d.design);
  return clay ? dressShop(clay, d.feel, d.v, true, d.truck) : undefined;
}
/** What a dressed sprite's id says: `com-3-g/nightlife-2t1z`. */
export function readDressed(id: string): { design: string; feel: ShopFeel; v: number; truck: number } | null {
  const m = /^([^/]+)\/(nightlife|hipster)-(\d+)(?:t(\d+))?z?$/.exec(id);
  return m && { design: m[1], feel: m[2] as ShopFeel, v: Number(m[3]), truck: m[4] === undefined ? -1 : Number(m[4]) };
}

function dressShop(clay: ClaySprite, feel: ShopFeel | 'tourist', v: number, awake: boolean, truck: number, stall = false): ClaySprite {
  const shop = clay.id.startsWith('com-'), front = shop && !FULL.has(clay.id), stalls = stall && front;
  bare.set(clay.id, offDusk(clay));
  const made = madeFor(clay), key = `${clay.id}/${feel}-${v}${stalls ? 's' : ''}${truck < 0 ? '' : `t${truck}`}${awake ? '' : 'z'}`, had = made.get(key);
  if (had) return had;
  // Shops are painted on their bare picture: the usual lot's street trees would hide the front.
  const picture = shop ? clay.image : dressedPicture(clay, v);
  const s = picture && paintOver(clay, key.slice(clay.id.length + 1), picture, (p) => {
    if (feel === 'tourist') { if (HOTELS[clay.id]) hotel(p, clay, v); if (front) tourForecourt(p, 1, v, awake, truck >= 0, stalls); return; }
    if (feel === 'nightlife') dressNight(p, clay, v, awake); else dressHipster(p, clay, v);
    if (front) forecourt(p, 1, feel, v, awake, truck);
    else if (shop && clay.id !== 'com-2-d') p.lights(0.03, 0.97, 0.972, BULBS[feel], awake);
  });
  if (!s) return clay;
  made.set(key, s);
  return s;
}

function withLotFeel(i: number, clay: ClaySprite, feel: LotFeel, shop: boolean): ClaySprite {
  if (!shop && !clay.id.startsWith('res-3')) return clay;
  const made = madeFor(clay), v = shopVariant(i), key = `${clay.id}/${feel}-${v}`, had = made.get(key);
  if (had) return had;
  if (!['tree', 'tree-autumn'].every((n) => clayTreeImage(n as 'tree'))) return clay;
  const s = paintOver(clay, key.slice(clay.id.length + 1), clay.image, (p) => { dressLot(p, clay, feel, v); if (shop) feelForecourt(p, 1, feel, v, 0.86); });
  if (!s) return clay;
  made.set(key, s);
  return s;
}

/** What a place's feel puts on the lot at tile `i`: a suburb's garden, or a street's signs and tables. */
export const withFeelProps = (world: World, i: number, clay: ClaySprite | undefined): ClaySprite | undefined => withShopProps(world, i, withNightPaving(world, i, withGarden(world, i, houseToScale(clay))));
