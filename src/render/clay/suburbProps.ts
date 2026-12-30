// Gardens for the houses of a suburb (NEIGHBORHOODS_DESIGN.md; owner 2026-12-30, ?debug=true only: a lot has the look
// only while people run, clay/feelLook.ts). The house stays the same picture as it goes up; what is round it changes:
//   level 1   a driveway with a car, a mailbox and a young tree
//   level 2   a path, a fence, flower beds, a bigger tree, and a trampoline, a grill or a vegetable patch
//   nicer     a garage, a porch, a hedge or flowers with gate posts, a big tree, and a pool or a patio
// House and garden are painted into ONE sprite per design, step and variant, the first time one is needed, so a suburb
// costs no more to draw than any other street, and the lights-out look and the cached chunks work as they are.
// The people in the gardens are drawn on their own, close up (gardenPeople).

import type { World } from '../../sim/World';
import { isNicerHouse } from '../../sim/suburbs';
import { ZONE_R } from '../../sim/constants';
import { lotDraw } from '../../sim/lotLook';
import { clayTreeImage, plainClaySprite, PLOT_ASPECT, type ClaySprite } from './ClaySprites';
import type { TreeName } from './lotDressing';
import { carPicture } from './roads';
import { feelLookAt } from './feelLook';

type Ctx = CanvasRenderingContext2D;
export type GardenStep = 1 | 2 | 3;
/** Gardens per house and step. */
const VARIANTS = 6;
/** The gardens are painted at twice the sprite's own size, with this much more room above (sprite px) for the trees. */
const SCALE = 2, HEADROOM = 16;

const ROOF: Record<string, string> = { 'res-1': '#d8504e', 'res-1-b': '#4a72b8', 'res-1-c': '#4f9a8c', 'res-1-d': '#77777c', 'res-1-e': '#9a5f42' };
const WALL: Record<string, string> = { 'res-1': '#ecd0b0', 'res-1-b': '#ecd0b0', 'res-1-c': '#eedb8c', 'res-1-d': '#efe6f0', 'res-1-e': '#b0533f' };
/** Whether a design has gardens of its own here (the others keep what is painted round them). */
export const hasGarden = (id: string): boolean => id in ROOF;

/** The garden step of the house on tile `i`, or 0 if it has none. */
export function gardenStep(world: World, i: number): GardenStep | 0 {
  const L = world.layers;
  if (L.zone[i] !== ZONE_R || L.abandoned[i] !== 0 || L.lot[i] !== 0 || feelLookAt(world, i) !== 'suburb') return 0;
  const dev = L.devLevel[i];
  return isNicerHouse(world, i) ? 3 : dev === 1 ? 1 : dev === 2 ? 2 : 0;
}
const variantOf = (i: number): number => Math.floor(lotDraw(i, 1201) * VARIANTS);

const made = new Map<string, ClaySprite>();
/** The sprite to draw on tile `i` instead of `clay`: the same house in its garden. `clay` itself where there is none. */
export function withGarden(world: World, i: number, clay: ClaySprite | undefined): ClaySprite | undefined {
  if (!clay || !hasGarden(clay.id)) return clay;
  const step = gardenStep(world, i);
  if (!step) return clay;
  const v = variantOf(i), key = `${clay.id}/${step}/${v}`, had = made.get(key);
  if (had) return had;
  // The trees load with the sprites; clayArtEpoch goes up as each arrives, so the lot is painted again.
  const trees = (['tree', 'pine', 'tree-autumn', 'tree-blossom'] as const).every((n) => clayTreeImage(n));
  const s = trees ? paintGarden(clay, step, v) : null;
  if (!s) return clay;
  made.set(key, s);
  return s;
}

function paintGarden(house: ClaySprite, step: GardenStep, v: number): ClaySprite | null {
  const m = house.meta, k = SCALE, pad = HEADROOM * k, plot = (m.right - m.left + 1) * k;
  const canvas = document.createElement('canvas');
  canvas.width = m.w * k; canvas.height = m.h * k + pad;
  const c = canvas.getContext('2d');
  if (!c) return null;
  c.imageSmoothingEnabled = true; c.imageSmoothingQuality = 'high';
  const left = m.left * k, bottom = (m.bottom + 1) * k + pad;
  const g = new Garden(c, plot);
  g.at(0, () => { c.setTransform(1, 0, 0, 1, 0, 0); c.drawImage(house.image, 0, pad, m.w * k, m.h * k); c.setTransform(plot, 0, 0, plot * PLOT_ASPECT, left, bottom - plot * PLOT_ASPECT); });
  c.setTransform(plot, 0, 0, plot * PLOT_ASPECT, left, bottom - plot * PLOT_ASPECT);
  dress(g, house.id, step, v);
  g.paint();
  const s = plainClaySprite(`${house.id}/garden-${step}-${v}`, canvas, { w: canvas.width, h: canvas.height, left, right: left + plot - 1, bottom: bottom - 1 });
  // Chimneys are given in a 256 px wide picture: the house is where it was, only lower by the headroom.
  const up = pad * 256 / canvas.width;
  return house.emitters ? { ...s, emitters: house.emitters.map((e) => ({ ...e, y: e.y + up })) } : s;
}

/** The game's shade of a colour: its side away from the light. */
const shade = (hex: string): string => '#' + [1, 3, 5].map((q) => Math.round(parseInt(hex.slice(q, q + 2), 16) * 0.86).toString(16).padStart(2, '0')).join('');
const FLOWERS = ['#f3d04a', '#e8627e', '#ffffff', '#c78be0', '#ff9a4a'], SHADOW = 'rgba(28,46,30,0.25)';

/** Things in a garden, in tiles from the lot's top-left corner, painted back to front by where they stand. */
class Garden {
  private q: { y: number; f: () => void }[] = [];
  private c: Ctx;
  private tile: number;
  constructor(c: Ctx, tile: number) { this.c = c; this.tile = tile; }
  at(y: number, f: () => void): void { this.q.push({ y, f }); }
  paint(): void { this.q.sort((a, b) => a.y - b.y); for (const { f } of this.q) f(); }
  rect(x: number, y: number, w: number, h: number, col: string): void { this.c.fillStyle = col; this.c.fillRect(x, y, w, h); }
  disc(x: number, y: number, r: number, col: string, sq = 1): void { this.c.fillStyle = col; this.c.beginPath(); this.c.ellipse(x, y, r, r * sq, 0, 0, 7); this.c.fill(); }
  box(x: number, y: number, w: number, d: number, h: number, top: string, front: string): void {
    const c = this.c, part = (px: number, py: number, pw: number, ph: number, col: string): void => { c.fillStyle = col; c.beginPath(); c.roundRect(px, py, pw, ph, 0.012); c.fill(); };
    part(x + 0.012, y - d * 0.8, w + h * 0.45, d * 0.85, 'rgba(28,26,40,0.22)'); part(x, y - h - d * 0.5, w, h + d * 0.5, front); part(x, y - h - d, w, d, top);
  }
  tree(x: number, y: number, name: TreeName, w: number): void {
    this.at(y, () => { const im = clayTreeImage(name)!, h = w * im.height / im.width; this.disc(x + 0.02, y, w * 0.2, 'rgba(28,46,30,0.28)', 0.4); this.c.drawImage(im, x - w / 2, y - h * 0.93, w, h); });
  }
  drive(x: number, y0: number, col: string): void {
    this.at(y0, () => { this.rect(x, y0, 0.17, 0.985 - y0, col); for (let y = y0 + 0.1; y < 0.98; y += 0.1) this.rect(x, y, 0.17, 0.004, 'rgba(80,74,64,0.3)'); });
  }
  car(x: number, y: number, colour: number): void {
    this.at(y + 0.13, () => { const im = carPicture(this.tile, colour), s = im.width / this.tile; this.c.drawImage(im, x - s / 2, y - s / 2, s, s); });
  }
  garage(x: number, y: number, w: number, wall: string, roof: string): void {
    this.at(y, () => {
      this.rect(x + w, y - 0.15, 0.03, 0.15, SHADOW); this.rect(x, y - 0.13, w, 0.13, wall); this.rect(x + 0.025, y - 0.1, w - 0.05, 0.1, '#f1ece0');
      for (let i = 1; i < 4; i++) this.rect(x + 0.025, y - 0.1 + i * 0.025, w - 0.05, 0.004, 'rgba(90,84,74,0.45)');
      this.rect(x - 0.012, y - 0.29, w + 0.024, 0.165, roof); this.rect(x - 0.012, y - 0.136, w + 0.024, 0.014, shade(roof)); this.rect(x - 0.012, y - 0.29, w + 0.024, 0.02, 'rgba(255,255,255,0.18)');
    });
  }
  porch(x: number, y: number, w: number, roof: string): void {
    this.at(y, () => {
      const white = '#fbf8f0';
      this.rect(x, y - 0.03, w, 0.055, '#b98a5a'); this.rect(x, y + 0.025, w, 0.012, '#8a6040'); this.rect(x - 0.012, y - 0.2, w + 0.024, 0.05, roof); this.rect(x - 0.012, y - 0.152, w + 0.024, 0.012, shade(roof));
      for (let i = 0; i < 5; i++) if (i !== 2) this.rect(x + (w - 0.012) * i / 4, y - 0.145, 0.012, 0.165, white);
      for (const a of [0, 0.62]) { this.rect(x + w * a, y - 0.035, w * 0.38, 0.008, white); for (let i = 1; i < 5; i++) this.rect(x + w * (a + 0.076 * i), y - 0.03, 0.005, 0.045, white); }
    });
  }
  pool(x: number, y: number, w: number, h: number): void {
    this.at(y, () => {
      this.rect(x - 0.022, y - h - 0.022, w + 0.044, h + 0.044, '#ddd5c4'); this.rect(x, y - h, w, h, '#4fb4dc'); this.rect(x, y - h, w, 0.018, '#2f7fa8'); this.rect(x, y - h, 0.012, h, '#3b93bd');
      for (let i = 0; i < 3; i++) this.rect(x + w * (0.25 + 0.2 * i), y - h * (0.7 - 0.2 * i), w * 0.25, 0.007, 'rgba(255,255,255,0.7)');
    });
  }
  lounger(x: number, y: number, col: string): void { this.at(y, () => { this.rect(x + 0.01, y - 0.09, 0.045, 0.1, 'rgba(28,26,40,0.2)'); this.rect(x, y - 0.1, 0.045, 0.1, col); this.rect(x, y - 0.1, 0.045, 0.03, shade(col)); }); }
  beds(x: number, y: number, w: number, s: number): void {
    this.at(y, () => { this.rect(x, y - 0.03, w, 0.04, '#6d4a34'); for (let i = 0; i < Math.floor(w / 0.026); i++) { const q = x + 0.014 + i * 0.026; this.disc(q, y - 0.02, 0.015, '#4f9a48'); this.disc(q, y - 0.03, 0.0095, FLOWERS[(i * 3 + s) % 5]); } });
  }
  trampoline(x: number, y: number): void { this.at(y, () => { this.disc(x + 0.02, y + 0.01, 0.075, SHADOW, 0.6); this.disc(x, y - 0.03, 0.075, '#3f78c4', 0.66); this.disc(x, y - 0.034, 0.058, '#23262e', 0.66); }); }
  grill(x: number, y: number): void { this.at(y, () => { for (const q of [-0.02, 0.014]) this.rect(x + q, y - 0.045, 0.006, 0.045, '#33343a'); this.disc(x, y - 0.055, 0.03, '#c0392f', 0.7); this.disc(x, y - 0.062, 0.026, '#33343a', 0.5); }); }
  vegetables(x: number, y: number): void { this.at(y, () => { this.rect(x, y - 0.18, 0.15, 0.17, '#7a5438'); for (let i = 0; i < 3; i++) for (let j = 0; j < 4; j++) this.disc(x + 0.025 + j * 0.034, y - 0.15 + i * 0.05, 0.014, ['#4f9a48', '#6cb45a', '#e2574c'][(i + j) % 3]); }); }
  patio(x: number, y: number, sun: string): void {
    this.at(y - 0.33, () => { this.rect(x, y - 0.34, 0.21, 0.34, '#c9b79a'); for (let i = 1; i < 4; i++) this.rect(x, y - 0.34 + i * 0.085, 0.21, 0.004, 'rgba(90,70,50,0.3)'); });
    const tx = x + 0.105, ty = y - 0.05;
    this.at(ty - 0.03, () => { for (const s of [-1, 1]) { this.rect(tx + s * 0.062 - 0.016, ty - 0.055, 0.032, 0.035, '#d2cec6'); this.rect(tx + s * 0.062 - 0.016, ty - 0.03, 0.032, 0.012, '#f4f0e6'); } });
    this.at(ty, () => {
      this.disc(tx + 0.02, ty, 0.05, 'rgba(28,26,40,0.2)', 0.4); this.rect(tx - 0.005, ty - 0.045, 0.01, 0.045, '#5a5a60'); this.disc(tx, ty - 0.049, 0.036, '#f1e8d6', 0.62);
      this.rect(tx - 0.004, ty - 0.2, 0.008, 0.15, '#7a6a55');
      const c = this.c, py = ty - 0.17, r = 0.092;
      for (let n = 0; n < 8; n++) { c.fillStyle = n % 2 ? '#fbf6ea' : sun; c.beginPath(); c.moveTo(tx, py - 0.012); c.ellipse(tx, py, r, r * 0.7, 0, n * Math.PI / 4, (n + 1) * Math.PI / 4); c.closePath(); c.fill(); }
      this.disc(tx, py - 0.012, 0.008, '#fbf6ea');
    });
  }
  mailbox(x: number, y: number, col: string): void { this.at(y, () => { this.rect(x, y - 0.06, 0.007, 0.06, '#6d5641'); this.rect(x - 0.014, y - 0.085, 0.036, 0.028, col); }); }
  fence(x: number, y: number, w: number): void {
    const col = '#f4f0e6', side = '#d2cec5';
    this.at(y, () => { this.rect(x + 0.01, y - 0.004, w, 0.01, 'rgba(28,26,40,0.18)'); this.rect(x, y - 0.038, w, 0.009, side); this.rect(x, y - 0.018, w, 0.009, side); for (let q = 0; q + 0.019 <= w; q += 0.034) this.rect(x + q, y - 0.055, 0.019, 0.055, col); });
  }
  hedge(x: number, y: number, w: number): void { this.at(y, () => { this.box(x, y, w, 0.055, 0.05, '#5aa04c', '#3d7a38'); for (let i = 0; i < Math.floor(w / 0.05); i++) this.disc(x + 0.025 + i * 0.05, y - 0.05 - 0.055 * (0.35 + 0.3 * (i % 2)), 0.012, '#6cb45a'); }); }
}

/** Where the two back-garden things of each step stand (gardenPeople uses the same places). */
const BACK_X = 0.135;
function dress(g: Garden, id: string, step: GardenStep, v: number): void {
  const roof = ROOF[id], d = id === 'res-1-d';   // the bungalow has a garage of its own, on the right
  const paving = step > 1 ? '#d3c9b6' : '#b9b3a8', colour = (v * 3 + step * 2 + id.length) % 8;
  if (d) { g.drive(0.765, 0.74, paving); if (v !== 5) g.car(0.85, 0.83, colour); }
  else { g.drive(0.8, step === 3 ? 0.56 : 0.5, paving); if (v !== 5) g.car(0.885, step === 3 ? 0.78 : 0.7, colour); if (step === 3) g.garage(0.785, 0.56, 0.2, WALL[id], roof); }
  g.mailbox(0.74, 0.97, step === 3 ? '#2f3a4a' : roof);
  if (step === 1) { g.tree(0.13, 0.42 + (v % 3) * 0.08, v % 3 === 2 ? 'pine' : 'tree', 0.22 + (v % 2) * 0.04); return; }
  const big: TreeName[] = ['tree', 'tree-blossom', 'pine', 'tree', 'tree-autumn', 'tree'];
  g.tree(0.13, 0.3, big[v], step === 3 ? 0.42 : 0.33);
  if (!d) { g.beds(0.29, 0.795, 0.13, v); g.beds(0.59, 0.795, 0.13, v + 2); }
  g.at(0.8, () => { g.rect(0.475, 0.8, 0.07, 0.185, '#d8cfbd'); for (let i = 1; i < 4; i++) g.rect(0.475, 0.8 + i * 0.046, 0.07, 0.004, 'rgba(80,74,64,0.3)'); });
  const back = v % 3;
  if (step === 2) {
    g.fence(0.02, 0.985, 0.43); g.fence(0.565, 0.985, 0.155);
    if (back === 0) g.trampoline(BACK_X, 0.68); else if (back === 1) g.grill(0.1, 0.7); else g.vegetables(0.06, 0.7);
    return;
  }
  if (!d) g.porch(0.28, 0.775, 0.45, roof);
  if (back === 0) { g.pool(0.05, 0.69, 0.17, 0.28); g.lounger(0.055, 0.83, '#f4f0e6'); g.lounger(0.125, 0.83, ['#f0b63a', '#3fa7d6'][v > 2 ? 1 : 0]); }
  else if (back === 1) { g.patio(0.03, 0.79, v > 2 ? '#3f8f8a' : '#d8504e'); g.grill(0.07, 0.53); }
  else { g.pool(0.05, 0.58, 0.16, 0.17); g.trampoline(BACK_X, 0.75); }
  if (v % 2) { g.hedge(0.005, 0.99, 0.44); g.hedge(0.575, 0.99, 0.155); }
  else { g.beds(0.02, 0.93, 0.42, v); g.beds(0.57, 0.93, 0.15, v + 1); g.fence(0.02, 0.985, 0.43); g.fence(0.565, 0.985, 0.155); }
  for (const q of [0.455, 0.565]) g.at(0.992, () => { g.rect(q - 0.014, 0.9, 0.028, 0.092, '#efe6d4'); g.rect(q - 0.02, 0.888, 0.04, 0.016, '#fffaf0'); });
}

export interface GardenPerson { x: number; y: number; head: 0 | 1 | 2 | 3; pose: 'stand' | 'sit' | 'bounce'; child: boolean }
const at = (x: number, y: number, head: 0 | 1 | 2 | 3, pose: GardenPerson['pose'], child = false): GardenPerson => ({ x, y, head, pose, child });
const NOBODY: readonly GardenPerson[] = [];
const PEOPLE: Record<2 | 3, readonly (readonly GardenPerson[])[]> = {
  2: [[at(BACK_X, 0.65, 1, 'bounce', true)], [at(0.17, 0.705, 2, 'stand')], [at(0.24, 0.66, 2, 'stand')]],
  3: [[at(0.077, 0.8, 1, 'sit')], [at(0.073, 0.718, 0, 'sit'), at(0.197, 0.719, 2, 'sit'), at(0.14, 0.535, 2, 'stand')], [at(BACK_X, 0.72, 1, 'bounce', true)]],
};
/** Who is out in the garden on tile `i`: about two in three gardens have someone. */
export function gardenPeople(world: World, i: number): readonly GardenPerson[] {
  const step = gardenStep(world, i);
  return step < 2 || lotDraw(i, 1202) > 0.65 ? NOBODY : PEOPLE[step as 2 | 3][variantOf(i) % 3];
}
