// What the buildings of a nightlife or hipster street carry (NEIGHBORHOODS_DESIGN.md; owner 2026-12-30, ?debug=true
// only): signs, tables, bikes and painted walls, on the designs feelLook.ts picks there. Nightlife sleeps by day: nobody at
// the tables or on the door. Painted once per design and
// variant into one sprite, like the suburb's gardens. By day the signs are off, their tubes dull; `signs` says where
// they are, for the night lights to light.

import type { World } from '../../sim/World';
import { lotDraw } from '../../sim/lotLook';
import { ROAD_STREET } from '../../sim/constants';
import { dayNight, daylight, daylightEnabled } from '../daylight';
import { dressedPicture, PLOT_ASPECT, type ClaySprite } from './ClaySprites';
import { feelLookAt } from './feelLook';
import { withGarden } from './suburbProps';
import { houseToScale } from './houseScale';
import { neonLines, paintOver, shade, type Neon, type Painter } from './propKit';

/** Dressings per design (each with its own garden plan too). */
const VARIANTS = 6;
export type ShopFeel = 'nightlife' | 'hipster';

/** Sprite px (128 px art) to tiles from the lot's corner. */
export function lotPoint(s: Pick<ClaySprite, 'meta'>, x: number, y: number): [number, number] {
  const m = s.meta, w = m.right - m.left + 1, h = w * PLOT_ASPECT;
  return [(x - m.left) / w, (y - (m.bottom + 1 - h)) / h];
}

/** `at`: tiles from the lot's corner: a blade's foot, else the sign's middle. `size`: a blade's height, a front's width, the big sign's height. */
export interface Sign { how: 'blade' | 'front' | 'big'; kind: Neon; at: [number, number]; size: number; a: string; b: string; body: string }
/** A run of tube on the building itself. */
export interface Tube { pts: number[]; col: string; w: number }

const BLADES: readonly [Neon, string, string, string][] = [['bolt', '#ffd23f', '#ff8a3d', '#4a2030'], ['star', '#4de1ff', '#ff5d8f', '#33254f'], ['note', '#c77bff', '#ffd23f', '#3a1c2a'], ['cocktail', '#4de1ff', '#ff8fc0', '#5a2f52']];
const FRONTS: readonly [Neon, string, string, string][] = [['beer', '#ffb02e', '#ffd98a', '#1f3a28'], ['dice', '#7dff9b', '#ffffff', '#1c2b26'], ['cocktail', '#ff5d8f', '#b8ff9a', '#2a2140'], ['star', '#ffd23f', '#ff8fc0', '#33254f']];
/** Where each design takes its sign (sprite px), and how big. */
const PLACES: Record<string, ['blade' | 'front', number, number, number]> = {
  'com-3-i': ['blade', 97, 72, 0.44], 'com-3-g': ['blade', 97, 73, 0.52], 'com-3-d': ['blade', 96, 74, 0.4],
  'com-2-e': ['front', 62, 62, 0.42], 'com-2-e-communal': ['front', 62, 62, 0.42], 'com-2-c': ['front', 64, 60, 0.5], 'com-2-a-wealthy': ['front', 64, 48, 0.4],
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
  if (place) {
    const [how, x, y, size] = place, set = how === 'blade' ? BLADES : FRONTS, [kind, a, b, body] = set[v % set.length];
    out.push({ how, kind, at: lotPoint(s, x, y), size, a, b, body });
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
  else if (q.how === 'blade') {
    const e = 0.0475, h = q.size;
    small(x, y - h + 0.062, 0.085, q.b, '#ffffff'); out.push({ pts: [x - e, y - 0.012, x - e, y - h + 0.012, x + e, y - h + 0.012, x + e, y - 0.012, x - e, y - 0.012], col: q.a, w: 0.008 });
  } else { small(x, y, 0.08, q.b, '#ffffff'); for (const s of [-1, 1]) out.push({ pts: [x + s * 0.065, y, x + s * (q.size / 2 - 0.03), y], col: q.a, w: 0.012 }); }
  return out;
}

function hang(p: Painter, q: Sign): void {
  const [x, y] = q.at, c = p.c, slab = (X: number, Y: number, w: number, h: number, col: string): void => { c.fillStyle = col; c.beginPath(); c.roundRect(X, Y, w, h, 0.014); c.fill(); };
  p.at(0.7, () => {
    if (q.how === 'big') {
      const k = q.size / 2;
      for (const d of [-0.5, 0.5]) p.rect(x + d * k - 0.004, y + k * 0.7, 0.008, k * 0.75, '#2f2c38');
      p.disc(x + 0.02, y + 0.02, k * 1.12, 'rgba(28,24,44,0.28)'); p.disc(x, y, k * 1.14, '#5b5470'); p.disc(x, y, k * 1.06, q.body);
    } else if (q.how === 'blade') {
      const w = 0.115, h = q.size;
      p.rect(x + w / 2, y - h, 0.03, h, 'rgba(28,24,44,0.35)'); for (const t of [0.15, 0.8]) p.rect(x - w / 2 - 0.02, y - h * t, 0.03, 0.01, '#3a3d44');
      slab(x - w / 2, y - h, w, h + 0.012, shade(q.body)); slab(x - w / 2, y - h, w, h, q.body);
    } else { const h = 0.105; p.rect(x - q.size / 2 + 0.01, y + h / 2, q.size, 0.02, 'rgba(28,24,44,0.35)'); slab(x - q.size / 2, y - h / 2, q.size, h, q.body); }
    for (const t of signTubes(q)) p.line(t.pts, dull(t.col), t.w);
  });
}

const MUTED = ['#e0785a', '#f0c25a', '#3f8f8a', '#f3e6cc', '#2d4a5e', '#d99aa0'];
/** Flat roofs that can take a tank, a terrace or a painting (sprite px: left, top, right, bottom). */
const ROOFS: Record<string, readonly [number, number, number, number]> = { 'com-3-i': [43, 14, 87, 33], 'com-2-c': [32, 27, 96, 47], 'res-3-b': [43, 20, 86, 37], 'res-3-e': [50, 13, 78, 27] };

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

/** What stands on a shop's own forecourt where no plain street runs in front of it (streetProps.ts dresses those): wide roads have no verge. */
function forecourt(p: Painter, s: ClaySprite, feel: ShopFeel, v: number, awake: boolean): void {
  const y0 = 0.86;
  if (s.id !== 'com-2-d') p.at(0.005, () => p.paving(0.02, y0, 0.96, 0.98 - y0, feel === 'nightlife' ? '#b4aebb' : '#b9aa9a', 0.12));
  if (feel === 'nightlife') {
    if (s.id !== 'com-2-d') {
      if (v % 2 === 0) p.swags(0.03, 0.97, 0.965, 2);
      if (v % 3 === 0) { p.planter(0.04, 0.95, 0.15, '#4a3f5e', v); p.planter(0.81, 0.95, 0.15, '#4a3f5e', v + 2); }
      if (awake && v % 3 === 1) { p.who(0.2, 0.95, 0, v); p.who(0.28, 0.955, 2, v + 6); p.who(0.74, 0.945, 1, v + 3); }
      if (awake && v % 3 === 2 && s.id !== 'com-2-c' && s.id !== 'com-2-a-wealthy') { p.table(0.2, 0.95, '#8e3f5e', v); p.table(0.8, 0.95, '#8e3f5e', v + 5); }
    }
    return;
  }
  if (s.id === 'com-2-c') { if (v % 2) p.swags(0.03, 0.97, 0.965, 2); return; }
  if (v === 0) { p.cart(0.18, 0.95, MUTED[2], 'coffee', 5); p.who(0.11, 0.96, 0, 8); p.planter(0.76, 0.95, 0.16, MUTED[0], 1); }
  else if (v === 1) { p.crates(0.12, 0.94, MUTED); p.who(0.2, 0.975, 3, 10); p.board(0.72, 0.94, MUTED[2]); }
  else if (v === 2) { p.bikes(0.1, 0.95, 4, 2); p.planter(0.78, 0.95, 0.16, MUTED[1], 3); }
  else if (v === 3) { p.bench(0.1, 0.95); p.sit(0.145, 0.932, 1, 6); p.planter(0.76, 0.95, 0.16, MUTED[2], 0); }
  else if (v === 4) p.swags(0.03, 0.97, 0.965, 2);
  else { p.table(0.18, 0.95, '#3f8f8a', 3); p.planter(0.76, 0.95, 0.16, MUTED[0], 2); }
}

function dressNight(p: Painter, s: ClaySprite, v: number, awake: boolean): void {
  const all = signs(s, v);
  for (const t of all.tubes) p.at(0.69, () => p.line(t.pts, dull(t.col), t.w * 0.8));
  for (const q of all.signs) hang(p, q);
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
  if (roof) {
    const [x, y] = lotPoint(s, roof[0], roof[1]), [x1, y1] = lotPoint(s, roof[2], roof[3]), w = x1 - x, h = y1 - y;
    if (v % 3 === 0) terrace(p, x, y, w, h, v); else if (v === 1) p.at(0.12, () => p.mural(x, y, w, h, MUTED, 60 + v, 0.1));
    if (v % 3 !== 0) tank(p, x + w * 0.75, y + h * 0.75);
  }
}

/** Whether the nightlife at tile `i` is up: from its own moment in the sunset till the sunrise. Always, for a player who has day and night switched off. */
export function awakeAt(i: number): boolean {
  if (!daylightEnabled() || !dayNight()) return true;
  return daylight().dark > 0.25 + 0.5 * lotDraw(i, 1302);
}

const HIP = new Set(['res-3-b', 'res-3-e']);
const made = new Map<string, ClaySprite>();
export const shopVariant = (i: number): number => Math.floor(lotDraw(i, 1301) * VARIANTS);

/** The sprite to draw on tile `i` instead of `clay`: the same building, with what its street gives it. `clay` itself where that is nothing. */
export function withShopProps(world: World, i: number, clay: ClaySprite | undefined): ClaySprite | undefined {
  if (!clay || !(clay.id.startsWith('com-') || HIP.has(clay.id)) || world.layers.abandoned[i] !== 0) return clay;
  const feel = feelLookAt(world, i);
  if (feel !== 'nightlife' && feel !== 'hipster' || (feel === 'nightlife' && !clay.id.startsWith('com-'))) return clay;
  const v = shopVariant(i), W = world.grid.width, own = i + W >= world.layers.roadClass.length || world.layers.roadClass[i + W] !== ROAD_STREET;
  const awake = feel === 'hipster' || awakeAt(i), key = `${clay.id}/${feel}-${v}${own && clay.id.startsWith('com-') ? 'f' : ''}${awake ? '' : 'z'}`, had = made.get(key);
  if (had) return had;
  const picture = dressedPicture(clay, v);
  const s = picture && paintOver(clay, key.slice(clay.id.length + 1), picture, (p) => {
    if (feel === 'nightlife') dressNight(p, clay, v, awake); else dressHipster(p, clay, v);
    if (own && clay.id.startsWith('com-')) forecourt(p, clay, feel, v, awake);
  });
  if (!s) return clay;
  made.set(key, s);
  return s;
}

/** What a place's feel puts on the lot at tile `i`: a suburb's garden, or a street's signs and tables. */
export const withFeelProps = (world: World, i: number, clay: ClaySprite | undefined): ClaySprite | undefined => withShopProps(world, i, withGarden(world, i, houseToScale(clay)));
