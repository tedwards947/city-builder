// Small things painted into other pictures: what stands in a suburb's gardens, in front of shops and along the pavements
// (clay/suburbProps.ts, clay/shopProps.ts, streetProps.ts). Everything is in tiles, and painted once, not per frame.

import { houseScale } from './houseScale';
import { clayTreeImage, plainClaySprite, PLOT_ASPECT, type ClaySprite } from './ClaySprites';
import type { TreeName } from './lotDressing';
import { carPicture } from './roads';
import { person } from '../walkers';
import { hash01 } from '../waterMap';

type Ctx = CanvasRenderingContext2D;
/** A person's height in tiles (walkers.ts). */
const H = 0.125;
/** The looks of grown-ups with nothing in tow (walkers.ts). */
const GROWN = [0, 2, 4, 5, 6, 8, 10, 12, 15, 16, 17, 18, 21, 22, 23];
export type Neon = 'star' | 'note' | 'bolt' | 'beer' | 'cocktail' | 'disc' | 'dice';

/** A sign's tubes: points round (0, 0) one unit to each side, the first or second colour, and whether the line closes. */
export function neonLines(kind: Neon): readonly { pts: number[]; second: boolean; close: boolean }[] {
  const P: { pts: number[]; second: boolean; close: boolean }[] = [], add = (pts: number[], second: boolean, close: boolean): void => { P.push({ pts, second, close }); };
  const star = (R: number): number[] => { const o: number[] = []; for (let i = 0; i < 10; i++) { const q = i * Math.PI / 5 - Math.PI / 2, d = i % 2 ? R * 0.45 : R; o.push(Math.cos(q) * d, Math.sin(q) * d); } return o; };
  const arc = (cx: number, cy: number, R: number, a0 = 0, a1 = Math.PI * 2, n = 22): number[] => { const o: number[] = []; for (let i = 0; i <= n; i++) { const q = a0 + (a1 - a0) * i / n; o.push(cx + Math.cos(q) * R, cy + Math.sin(q) * R); } return o; };
  if (kind === 'star') for (const [p, second, close] of [[star(1), false, true], [star(0.5), true, true]] as [number[], boolean, boolean][]) add(p, second, close);
  if (kind === 'note') for (const [p, second, close] of [[[-0.35, 0.65, -0.35, -0.8, 0.6, -0.95, 0.6, 0.5], false, false], [[-0.35, -0.5, 0.6, -0.65], false, false], [arc(-0.58, 0.68, 0.24), true, true], [arc(0.37, 0.53, 0.24), true, true]] as [number[], boolean, boolean][]) add(p, second, close);
  if (kind === 'bolt') for (const [p, second, close] of [[[0.2, -1, -0.55, 0.15, 0, 0.15, -0.25, 1, 0.6, -0.25, 0.05, -0.25], false, true]] as [number[], boolean, boolean][]) add(p, second, close);
  if (kind === 'beer') for (const [p, second, close] of [[[-0.62, -0.4, -0.55, 0.85, 0.3, 0.85, 0.37, -0.4], false, true], [arc(0.38, 0.2, 0.36, -1.4, 1.4, 10), false, false], [[-0.3, -0.05, -0.27, 0.5], false, false], [[0.05, -0.05, 0.03, 0.5], false, false], [[-0.66, -0.45, ...arc(-0.45, -0.62, 0.24, Math.PI * 0.8, Math.PI * 1.8, 6), ...arc(-0.05, -0.7, 0.26, Math.PI * 1.1, Math.PI * 1.9, 6), ...arc(0.28, -0.58, 0.22, Math.PI * 1.3, Math.PI * 2.2, 6), 0.4, -0.42], true, false]] as [number[], boolean, boolean][]) add(p, second, close);
  if (kind === 'cocktail') for (const [p, second, close] of [[[-0.85, -0.75, 0.85, -0.75, 0, 0.15], false, true], [[0, 0.15, 0, 0.85], false, false], [[-0.4, 0.88, 0.4, 0.88], false, false], [[0.1, -0.35, 0.65, -1.1], true, false], [arc(-0.12, -0.42, 0.14), true, true]] as [number[], boolean, boolean][]) add(p, second, close);
  if (kind === 'disc') for (const [p, second, close] of [[arc(0, 0, 0.92), false, true], [arc(0, 0, 0.55, 0.6, 3.6), true, false], [arc(0, 0, 0.2), true, true]] as [number[], boolean, boolean][]) add(p, second, close);
  if (kind === 'dice') for (const [p, second, close] of [[[-0.75, -0.75, 0.75, -0.75, 0.75, 0.75, -0.75, 0.75], false, true], [arc(-0.35, -0.35, 0.12), true, true], [arc(0.35, 0.35, 0.12), true, true], [arc(0, 0, 0.12), true, true]] as [number[], boolean, boolean][]) add(p, second, close);
  return P;
}

/** The game's shade of a colour: its side away from the light. */
export const shade = (hex: string): string => '#' + [1, 3, 5].map((q) => Math.round(parseInt(hex.slice(q, q + 2), 16) * 0.86).toString(16).padStart(2, '0')).join('');
export const FLOWERS = ['#f3d04a', '#e8627e', '#ffffff', '#c78be0', '#ff9a4a'], SHADOW = 'rgba(28,46,30,0.25)';

/** Things in a garden, in tiles from the lot's top-left corner, painted back to front by where they stand. */
export class Painter {
  private q: { y: number; f: () => void }[] = [];
  readonly c: Ctx;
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
      const c = this.c, k = houseScale(); c.save(); c.translate(x, y); c.scale(k, k); c.translate(-x, -y); w /= k;
      const white = '#fbf8f0';
      this.rect(x, y - 0.03, w, 0.055, '#b98a5a'); this.rect(x, y + 0.025, w, 0.012, '#8a6040'); this.rect(x - 0.012, y - 0.2, w + 0.024, 0.05, roof); this.rect(x - 0.012, y - 0.152, w + 0.024, 0.012, shade(roof));
      for (let i = 0; i < 5; i++) if (i !== 2) this.rect(x + (w - 0.012) * i / 4, y - 0.145, 0.012, 0.165, white);
      for (const a of [0, 0.62]) { this.rect(x + w * a, y - 0.035, w * 0.38, 0.008, white); for (let i = 1; i < 5; i++) this.rect(x + w * (a + 0.076 * i), y - 0.03, 0.005, 0.045, white); }
      c.restore();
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
  /** A fence of upright boards, brown and a little higher. */
  boards(x: number, y: number, w: number): void { this.at(y, () => { this.rect(x + 0.01, y - 0.004, w, 0.012, 'rgba(28,26,40,0.2)'); this.rect(x, y - 0.068, w, 0.068, '#b98a58'); for (let q = 0.03; q < w; q += 0.03) this.rect(x + q, y - 0.068, 0.004, 0.068, '#94683e'); this.rect(x, y - 0.072, w, 0.01, '#cda371'); }); }
  /** A fence or hedge seen end on, down the side of a lot from y0 to y1. */
  sideFence(x: number, y0: number, y1: number, kind: 'white' | 'wood' | 'hedge'): void {
    this.at(y0 + 0.001, () => {
      if (kind === 'hedge') { this.rect(x + 0.03, y0, 0.016, y1 - y0, 'rgba(28,46,30,0.22)'); this.rect(x - 0.008, y0 - 0.05, 0.042, y1 - y0 + 0.03, '#4c8f42'); for (let q = y0 - 0.03, i = 0; q < y1 - 0.03; q += 0.045, i++) this.disc(x + 0.008 + (i % 2) * 0.012, q, 0.014, '#6cb45a'); return; }
      const [top, post] = kind === 'white' ? ['#f4f0e6', '#d2cec5'] : ['#cda371', '#94683e'];
      this.rect(x + 0.012, y0, 0.014, y1 - y0, 'rgba(28,46,30,0.22)'); this.rect(x, y0 - 0.05, 0.012, y1 - y0 + 0.03, top); for (let q = y0 - 0.05; q < y1 - 0.03; q += 0.075) this.rect(x - 0.003, q, 0.018, 0.016, post);
    });
  }
  /** Round bushes in a row. */
  bushes(x: number, y: number, w: number, s: number): void { this.at(y, () => { const n = Math.max(2, Math.round(w / 0.058)); for (let i = 0; i < n; i++) { const q = x + (i + 0.5) * w / n, r = 0.026 + ((i + s) % 3) * 0.004; this.disc(q + 0.008, y, r, SHADOW, 0.5); this.disc(q, y - r * 0.8, r, '#3f8440'); this.disc(q - r * 0.25, y - r * 1.1, r * 0.62, '#62ab54'); if ((i + s) % 2) this.disc(q + r * 0.3, y - r * 0.8, 0.008, FLOWERS[(i + s) % 5]); } }); }
  shed(x: number, y: number, s: number): void { const [wall, roof] = [['#a8744a', '#6a5a52'], ['#8fa6a0', '#5f5a5a'], ['#b5564a', '#5a4a46']][s % 3]; this.at(y, () => { this.rect(x + 0.08, y - 0.1, 0.035, 0.1, SHADOW); this.rect(x - 0.08, y - 0.085, 0.16, 0.085, wall); for (let i = 1; i < 6; i++) this.rect(x - 0.08 + i * 0.027, y - 0.085, 0.003, 0.085, 'rgba(40,24,20,0.25)'); this.rect(x - 0.025, y - 0.068, 0.05, 0.068, '#f1e8d6'); this.rect(x - 0.09, y - 0.165, 0.18, 0.085, roof); this.rect(x - 0.09, y - 0.165, 0.18, 0.012, 'rgba(255,255,255,0.25)'); this.rect(x - 0.09, y - 0.086, 0.18, 0.008, 'rgba(20,14,20,0.35)'); }); }
  /** Washing on a line. */
  washing(x: number, y: number, s: number): void { this.at(y, () => { for (const d of [-0.1, 0.1]) { this.disc(x + d + 0.006, y, 0.014, SHADOW, 0.5); this.rect(x + d - 0.005, y - 0.13, 0.01, 0.13, '#8a8f96'); } this.line([x - 0.1, y - 0.12, x, y - 0.112, x + 0.1, y - 0.12], '#e9e6dc', 0.005); for (let i = 0; i < 4; i++) this.rect(x - 0.082 + i * 0.043, y - 0.115, 0.032, 0.05 + ((i + s) % 2) * 0.018, ['#ffffff', '#6fa8d0', '#f0b63a', '#e2776a', '#ffffff'][(i + s) % 5]); }); }
  hedge(x: number, y: number, w: number): void { this.at(y, () => { this.box(x, y, w, 0.055, 0.05, '#5aa04c', '#3d7a38'); for (let i = 0; i < Math.floor(w / 0.05); i++) this.disc(x + 0.025 + i * 0.05, y - 0.05 - 0.055 * (0.35 + 0.3 * (i % 2)), 0.012, '#6cb45a'); }); }
  line(a: number[], col: string, w: number, close = false): void { const c = this.c; c.strokeStyle = col; c.lineWidth = w; c.lineCap = c.lineJoin = 'round'; c.beginPath(); for (let i = 0; i < a.length; i += 2) c.lineTo(a[i], a[i + 1]); if (close) c.closePath(); c.stroke(); }
  /** Someone standing. `look`: any whole number. */
  who(x: number, y: number, head: 0 | 1 | 2 | 3, look: number, when = y): void { this.at(when, () => { const c = this.c; c.save(); c.translate(x, y); person(c, H, GROWN[look % GROWN.length], head, look & 3); c.restore(); }); }
  /** Someone sitting: from the knees up. */
  sit(x: number, y: number, head: 0 | 1 | 2 | 3, look: number): void { this.at(y, () => { const c = this.c; c.save(); c.beginPath(); c.rect(x - 0.1, y - 0.2, 0.2, 0.182); c.clip(); c.translate(x, y + 0.022); person(c, H, GROWN[look % GROWN.length], head, 1); c.restore(); }); }
  /** A cafe table, with two people at it unless `busy` is false. */
  table(x: number, y: number, chair: string, look: number, busy = true): void {
    this.at(y - 0.03, () => { for (const s of [-1, 1]) { this.rect(x + s * 0.062 - 0.016, y - 0.055, 0.032, 0.035, shade(chair)); this.rect(x + s * 0.062 - 0.016, y - 0.03, 0.032, 0.012, chair); } });
    if (busy) { this.sit(x - 0.062, y - 0.022, 0, look); this.sit(x + 0.062, y - 0.021, 2, look + 4); }
    this.at(y, () => { this.disc(x + 0.02, y, 0.05, 'rgba(28,26,40,0.2)', 0.4); this.rect(x - 0.005, y - 0.045, 0.01, 0.045, '#5a5a60'); this.disc(x, y - 0.045, 0.036, '#cfc4b0', 0.62); this.disc(x, y - 0.049, 0.036, '#f1e8d6', 0.62); this.disc(x - 0.012, y - 0.054, 0.008, '#ffffff'); this.disc(x + 0.014, y - 0.05, 0.008, '#c8683e'); });
  }
  planter(x: number, y: number, w: number, col: string, s: number): void { this.at(y, () => { this.box(x, y, w, 0.045, 0.04, '#4a3426', col); const n = Math.max(2, Math.round(w / 0.035)); for (let i = 0; i < n; i++) { const q = x + (i + 0.5) * w / n; this.disc(q, y - 0.062, 0.026, i % 2 ? '#4f9a48' : '#64b054'); this.disc(q + 0.004, y - 0.074, 0.009, FLOWERS[(i + s) % 4]); } }); }
  bench(x: number, y: number): void { this.at(y - 0.03, () => { this.rect(x + 0.01, y - 0.01, 0.15, 0.02, 'rgba(28,26,40,0.2)'); this.rect(x, y - 0.075, 0.15, 0.022, '#a8733c'); this.rect(x, y - 0.045, 0.15, 0.022, '#c08a4e'); for (const q of [0.01, 0.13]) this.rect(x + q, y - 0.025, 0.01, 0.025, '#3a3d44'); }); }
  board(x: number, y: number, col: string): void { this.at(y, () => { this.rect(x + 0.006, y - 0.004, 0.05, 0.01, 'rgba(28,26,40,0.25)'); this.rect(x, y - 0.07, 0.045, 0.07, '#9a6a40'); this.rect(x + 0.006, y - 0.064, 0.033, 0.05, col); this.rect(x + 0.011, y - 0.055, 0.02, 0.005, '#fff'); this.rect(x + 0.011, y - 0.043, 0.014, 0.005, '#f3d04a'); }); }
  bike(x: number, y: number, col: string, f: 1 | -1 = 1): void {
    const c = this.c, R = 0.026;
    for (const s of [-1, 1]) { c.strokeStyle = '#2a2a2e'; c.lineWidth = 0.006; c.beginPath(); c.arc(x + s * 0.043, y - R, R, 0, 7); c.stroke(); }
    this.line([x - 0.043, y - R, x - f * 0.01, y - R, x + f * 0.03, y - 0.062, x - f * 0.02, y - 0.062, x - f * 0.01, y - R], col, 0.008); this.line([x + 0.043 * f, y - R, x + f * 0.03, y - 0.078, x + f * 0.018, y - 0.08], col, 0.007);
  }
  bikes(x: number, y: number, n: number, s: number): void { const cols = ['#e2574c', '#2f7fb8', '#f0b63a', '#3fa07a', '#efe9dc']; this.at(y, () => { for (let i = 0; i < n; i++) { const q = x + i * 0.05; this.line([q, y, q, y - 0.045, q + 0.012, y - 0.045], '#8a8f96', 0.005); this.bike(q, y + 0.004 + (i % 2) * 0.012, cols[(i + s) % 5]); } }); }
  parasol(x: number, y: number, r: number, col: string): void { const c = this.c; for (let i = 0; i < 8; i++) { c.fillStyle = i % 2 ? '#f6f0e2' : col; c.beginPath(); c.moveTo(x, y - r * 0.35); c.ellipse(x, y, r, r * 0.62, 0, i * Math.PI / 4, (i + 1) * Math.PI / 4); c.closePath(); c.fill(); } this.disc(x, y - r * 0.36, 0.008, '#fff'); }
  cart(x: number, y: number, col: string, kind: 'coffee' | 'ice', look: number): void {
    this.who(x + 0.17, y - 0.02, 2, look);
    this.at(y, () => {
      this.box(x, y - 0.018, 0.13, 0.05, 0.07, '#efe4cf', col); for (const s of [0.03, 0.1]) { this.disc(x + s, y - 0.016, 0.02, '#2c2d33'); this.disc(x + s, y - 0.016, 0.009, '#b9bcc2'); }
      this.rect(x + 0.062, y - 0.24, 0.007, 0.14, '#6d5641'); this.parasol(x + 0.065, y - 0.22, 0.1, col);
      if (kind === 'coffee') { this.rect(x + 0.03, y - 0.135, 0.035, 0.03, '#8d949c'); this.disc(x + 0.095, y - 0.112, 0.01, '#fff'); } else for (const i of [0, 1, 2]) this.disc(x + 0.03 + i * 0.03, y - 0.118, 0.012, ['#ffd1dc', '#fff3d6', '#bfe8cf'][i]);
    });
  }
  foodTruck(x: number, y: number, col: string): void {
    this.at(y, () => {
      this.box(x, y - 0.02, 0.42, 0.13, 0.13, '#f6efe0', col); this.rect(x + 0.06, y - 0.14, 0.2, 0.06, '#27313d'); this.rect(x + 0.05, y - 0.078, 0.22, 0.012, '#f6efe0'); this.rect(x + 0.33, y - 0.145, 0.065, 0.05, '#8fc4d8');
      for (const s of [0.08, 0.33]) { this.disc(x + s, y - 0.02, 0.032, '#26262a'); this.disc(x + s, y - 0.02, 0.013, '#b9bcc2'); }
      for (let i = 0; i < 6; i++) this.rect(x + 0.045 + i * 0.04, y - 0.18, 0.04, 0.042, i % 2 ? '#fbf5e8' : '#e2574c');
    });
  }
  /** Bulbs on sagging lines between poles, from x0 to x1. */
  swags(x0: number, x1: number, y: number, n: number): void {
    const d = (x1 - x0) / n, h = 0.3;
    for (let i = 0; i <= n; i++) this.at(y, () => this.rect(x0 + d * i - 0.006, y - h, 0.012, h, '#4a4048'));
    this.at(2, () => { for (const { x, y: q } of swagBulbs(x0, x1, y, n)) { this.disc(x, q, 0.0125, '#fff3c4'); this.disc(x, q, 0.0095, '#ffe08a'); } });
    this.at(1.9, () => { for (let i = 0; i < n; i++) { const a: number[] = []; for (let k = 0; k <= 12; k++) { const t = k / 12; a.push(x0 + d * (i + t), y - h + 0.18 * t * (1 - t)); } this.line(a, 'rgba(40,36,46,0.85)', 0.006); } });
  }
  /** String lights big enough to see from further out: two runs on tall poles over a shop's front. `lit`: switched on. */
  lights(x0: number, x1: number, y: number, cols: readonly string[], lit: boolean): void {
    for (const x of [x0, x1]) this.at(y, () => this.rect(x - 0.009, y - LIGHTS_UP, 0.018, LIGHTS_UP, '#3f3745'));
    this.at(2, () => {
      const all = lightBulbs(x0, x1, y);
      for (const r of [0, 1]) this.line(all.filter((b) => b.run === r).flatMap((b) => [b.x, b.y - 0.012]), 'rgba(40,34,46,0.9)', 0.009);
      all.forEach((b, i) => { const col = cols[i % cols.length]; if (lit) this.disc(b.x, b.y + 0.008, 0.042, 'rgba(255,214,120,0.28)'); this.disc(b.x, b.y + 0.008, 0.023, lit ? col : shade(col)); if (lit) this.disc(b.x - 0.005, b.y + 0.003, 0.009, '#fffbe8'); });
    });
  }
  /** People standing about in a box, `n` of them, nearer ones in front. */
  crowd(x0: number, x1: number, y0: number, y1: number, n: number, seed: number): void {
    for (let i = 0; i < n; i++) this.who(x0 + (x1 - x0) * (i + 0.2 + 0.6 * hash01(seed * 31 + i)) / n, y0 + (y1 - y0) * hash01(seed * 17 + i * 5), Math.floor(hash01(seed + i * 11) * 4) as 0 | 1 | 2 | 3, seed * 3 + i * 5);
  }
  /** A table under a parasol, with two people at it while `busy`; `open`: false folds the parasol. */
  shaded(x: number, y: number, col: string, look: number, busy = true, open = true): void {
    this.table(x, y, col, look, busy);
    this.at(y + 0.001, () => { this.rect(x - 0.005, y - 0.25, 0.01, 0.2, '#6d5641'); if (open) this.parasol(x, y - 0.2, 0.125, col); else this.rect(x - 0.016, y - 0.23, 0.032, 0.14, '#cfc8bd'); });
  }
  crates(x: number, y: number, cols: readonly string[]): void { this.at(y, () => { for (let i = 0; i < 3; i++) { this.box(x + i * 0.085, y, 0.075, 0.05, 0.035, '#8a5a34', '#b07a48'); for (let j = 0; j < 4; j++) this.rect(x + 0.008 + i * 0.085 + j * 0.016, y - 0.08, 0.011, 0.038, cols[(i + j) % cols.length]); } }); }
  hoop(x: number, y: number): void { this.at(y, () => { this.rect(x - 0.005, y - 0.2, 0.01, 0.2, '#5a5a60'); this.rect(x - 0.045, y - 0.25, 0.09, 0.06, '#fbf8f0'); this.rect(x - 0.018, y - 0.225, 0.036, 0.026, '#e2574c'); this.c.strokeStyle = '#e8772e'; this.c.lineWidth = 0.008; this.c.beginPath(); this.c.ellipse(x, y - 0.185, 0.02, 0.009, 0, 0, 7); this.c.stroke(); }); }
  /** Paving with joints, over a verge or a shop's front yard. */
  paving(x: number, y: number, w: number, h: number, col: string, step = 0.125): void { this.rect(x, y, w, h, col); for (let q = 0; q < w - 0.001; q += step) this.rect(x + q, y, 0.006, h, 'rgba(90,84,74,0.18)'); }
  /** A blocky painting inside a rectangle: big flat shapes, a few colours. */
  mural(x: number, y: number, w: number, h: number, cols: readonly string[], seed: number, cell: number): void {
    const c = this.c, nx = Math.max(2, Math.round(w / cell)), ny = Math.max(1, Math.round(h / cell)), a = w / nx, b = h / ny;
    c.save(); c.beginPath(); c.rect(x, y, w, h); c.clip();
    for (let j = 0; j < ny; j++) for (let i = 0; i < nx; i++) {
      const q = hash01(seed * 97 + j * 31 + i * 7), p = Math.floor(hash01(seed + j * 13 + i * 57) * cols.length), X = x + i * a, Y = y + j * b;
      this.rect(X, Y, a + 0.001, b + 0.001, cols[p]); c.fillStyle = cols[(p + 1 + Math.floor(q * (cols.length - 1))) % cols.length]; c.beginPath();
      if (q < 0.35) { c.moveTo(X, Y); c.lineTo(X + a, Y + b); c.lineTo(X, Y + b); } else if (q < 0.65) { c.moveTo(X + a, Y); c.lineTo(X + a, Y + b); c.lineTo(X, Y + b); }
      else if (q < 0.85) { c.ellipse(X, Y + b, a, b, 0, -Math.PI / 2, 0); c.lineTo(X, Y + b); } else c.rect(X + a * 0.25, Y + b * 0.25, a * 0.5, b * 0.5);
      c.fill();
    }
    c.restore();
  }
}

/** Where the bulbs of `swags` hang: the night lights light the same ones. */
export function swagBulbs(x0: number, x1: number, y: number, n: number): { x: number; y: number }[] {
  const d = (x1 - x0) / n, out: { x: number; y: number }[] = [], per = Math.max(3, Math.round(d / 0.1));
  for (let i = 0; i < n; i++) for (let k = 1; k < per; k++) { const t = k / per; out.push({ x: x0 + d * (i + t), y: y - 0.3 + 0.18 * t * (1 - t) + 0.012 }); }
  return out;
}

const LIGHTS_UP = 0.36;
/** Where Painter.lights hangs its bulbs, in two runs: for the night lights too. */
export function lightBulbs(x0: number, x1: number, y: number): { x: number; y: number; run: number }[] {
  const out: { x: number; y: number; run: number }[] = [], n = Math.max(4, Math.round((x1 - x0) / 0.125));
  for (const run of [0, 1]) for (let k = 0; k <= n; k++) { const t = k / n; out.push({ x: x0 + (x1 - x0) * t, y: y - LIGHTS_UP + run * 0.075 + 0.32 * t * (1 - t) * (run ? 0.75 : 1), run }); }
  return out;
}

/** Pictures are painted SIZE px wide (twice most sprites' own size), with this much more room above for what stands tall. */
const SIZE = 256, HEADROOM = 32;
/** A new sprite: `source` (the building's picture, at the sprite's size) with `add` painted over it, in tiles from the lot's corner. */
export function paintOver(base: ClaySprite, name: string, source: CanvasImageSource, add: (p: Painter) => void): ClaySprite | null {
  const m = base.meta, k = SIZE / base.meta.w, pad = HEADROOM, plot = (m.right - m.left + 1) * k;
  const canvas = document.createElement('canvas');
  canvas.width = m.w * k; canvas.height = m.h * k + pad;
  const c = canvas.getContext('2d');
  if (!c) return null;
  c.imageSmoothingEnabled = true; c.imageSmoothingQuality = 'high';
  c.drawImage(source, 0, pad, m.w * k, m.h * k);
  const left = m.left * k, bottom = (m.bottom + 1) * k + pad;
  c.setTransform(plot, 0, 0, plot * PLOT_ASPECT, left, bottom - plot * PLOT_ASPECT);
  const p = new Painter(c, plot);
  add(p); p.paint();
  const s = plainClaySprite(`${base.id}/${name}`, canvas, { w: canvas.width, h: canvas.height, left, right: left + plot - 1, bottom: bottom - 1 });
  // Chimneys are given in a 256 px wide picture: the building is where it was, only lower by the headroom.
  const down = pad * 256 / canvas.width;
  return base.emitters ? { ...s, emitters: base.emitters.map((e) => ({ ...e, y: e.y + down })) } : s;
}
