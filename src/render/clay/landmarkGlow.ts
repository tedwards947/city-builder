// Big glass and special lights at night, where lit windows alone look wrong: a glass hall lit from within, a hotel's crown
// floodlit from below, string lights over a courtyard. The building's own painting is shown again over the night's shade,
// in a warm light, so its ironwork and ornament still show. Drawn and kept like the shops' signs (shopGlow.ts).

import { claySpriteById, PLOT_ASPECT } from './ClaySprites';
import { CLAY_SPRITE_DATA } from './claySpriteData';
import type { ShopGlow } from './shopGlow';

/** All in sprite pixels. */
interface Lit {
  /** Relit parts: a polygon with sharp edges (glass), or a soft ellipse [cx, cy, rx, ry]. `a`: how bright; `up`: brightest at its foot, down to this share of it at the top. */
  relit?: { poly?: number[]; soft?: [number, number, number, number]; a: number; up?: number; tint?: string }[];
  /** String lights: lines from (x0, y0) to (x1, y1), sagging by the fifth number. */
  strings?: [number, number, number, number, number][];
}
const box = (x0: number, y0: number, x1: number, y1: number): number[] => [x0, y0, x1, y0, x1, y1, x0, y1];
const COOL = '214,232,255';

const LIT: Record<string, Lit> = {
  'lots/r-court-a-communal': {
    relit: [{ soft: [128, 112, 58, 34], a: 0.5 }],
    strings: [[72, 59, 125, 90, 2], [125, 90, 196, 113, 5], [183, 59, 125, 90, 2], [125, 90, 58, 113, 5], [58, 68, 95, 44, 2], [107, 44, 150, 44, 4], [160, 44, 198, 68, 2], [58, 114, 88, 138, 2], [198, 114, 168, 138, 2]],
  },
  // From its terrace up: the crown, and more faintly the tower under it.
  'landmarks/grand-hotel': { relit: [{ poly: box(196, 77, 293, 180), a: 0.5, up: 0.1 }, { poly: [221, 62, 221, 34, 227, 17, 233, 18, 243, 12, 246, 12, 256, 18, 261, 17, 266, 34, 267, 62, 255, 76, 232, 76], a: 1, up: 0.72, tint: '255,206,110' }, { soft: [244, 412, 58, 34], a: 0.75 }] },
  'landmarks/market-hall': { relit: [
    { poly: [70, 168, 74, 112, 84, 94, 100, 78, 125, 66, 160, 57, 200, 52, 240, 50, 280, 52, 320, 57, 355, 66, 380, 78, 396, 94, 407, 112, 411, 168, 400, 176, 380, 163, 350, 154, 300, 147, 240, 145, 180, 147, 130, 154, 100, 163, 80, 176], a: 0.3, up: 0.4 },
    { poly: [80, 208, 84, 190, 100, 172, 130, 162, 180, 157, 240, 155, 300, 157, 350, 162, 380, 172, 396, 190, 401, 208], a: 0.85 },
    { soft: [240, 318, 205, 34], a: 0.6 }] },
  'landmarks/mega-mall': { relit: [{ poly: box(256, 380, 328, 421), a: 0.95 }, { soft: [292, 430, 62, 24], a: 0.6 }, { poly: box(257, 68, 327, 117), a: 0.5, tint: '255,170,70' }, { soft: [291, 133, 104, 28], a: 0.55 }] },
  'landmarks/research-park': { relit: [{ poly: box(160, 300, 566, 405), a: 0.24, up: 0.6, tint: COOL }, { poly: box(338, 549, 386, 560), a: 0.8 }, { poly: box(166, 408, 562, 418), a: 0.6 }] },
  'landmarks/riverside-lofts': { relit: [{ poly: box(196, 387, 285, 415), a: 0.9 }, { soft: [240, 420, 60, 16], a: 0.55 }] },
};
export const LANDMARKS_LIT = Object.keys(LIT);

const known = new Map<string, ShopGlow>();
/** The special lights of design `id`, drawn `side` tiles wide, or null. */
export function landmarkGlow(id: string, side: number): ShopGlow | null {
  const lit = LIT[id];
  if (!lit) return null;
  const key = `${id}@${side.toFixed(3)}`, had = known.get(key);
  if (had) return had;
  const m = CLAY_SPRITE_DATA[id], plot = m.right - m.left + 1, kx = side / plot, ky = kx / PLOT_ASPECT;
  const g: ShopGlow = {
    key, feel: 'hipster', w: side, from: 5, lit: null, v: 0, tubes: [], bulbs: [], truck: null, pools: [],
    up: Math.max(0.1, (m.bottom + 1) * ky - side + 0.1), down: side + 0.05, side: 0.1,
    paint: (c, S) => paint(c, S, id, lit, (x) => (x - m.left) * kx, (y) => side - (m.bottom + 1 - y) * ky),
  };
  known.set(key, g);
  return g;
}

function paint(c: CanvasRenderingContext2D, S: number, id: string, lit: Lit, X: (x: number) => number, Y: (y: number) => number): void {
  const s = claySpriteById(id);
  if (!s) return;
  const full = CLAY_SPRITE_DATA[id];
  for (const r of lit.relit ?? []) {
    const p = r.poly, xs = p?.filter((_, i) => i % 2 === 0), ys = p?.filter((_, i) => i % 2);
    const [x0, y0, x1, y1] = p ? [Math.min(...xs!), Math.min(...ys!), Math.max(...xs!), Math.max(...ys!)] : [r.soft![0] - r.soft![2], r.soft![1] - r.soft![3], r.soft![0] + r.soft![2], r.soft![1] + r.soft![3]];
    const part = document.createElement('canvas'), ox = X(x0), oy = Y(y0), w = X(x1) - ox, h = Y(y1) - oy;
    part.width = Math.ceil(w * S); part.height = Math.ceil(h * S);
    const q = part.getContext('2d')!;
    q.setTransform(S, 0, 0, S, -ox * S, -oy * S);
    q.imageSmoothingEnabled = true; q.imageSmoothingQuality = 'high';
    q.save();
    if (p) { q.beginPath(); for (let i = 0; i < p.length; i += 2) q.lineTo(X(p[i]), Y(p[i + 1])); q.clip(); }
    q.drawImage(s.image, X(0), Y(0), X(full.w) - X(0), Y(full.h) - Y(0));
    q.restore();
    // Multiplied by the light's colour, then a little added: light, not paint.
    q.globalCompositeOperation = 'source-atop'; q.fillStyle = `rgba(${r.tint ?? '255,186,96'},0.42)`; q.fillRect(ox, oy, w, h);
    q.globalCompositeOperation = 'destination-in';
    if (p) { const g = q.createLinearGradient(0, oy, 0, oy + h); g.addColorStop(0, `rgba(0,0,0,${r.a * (r.up ?? 1)})`); g.addColorStop(1, `rgba(0,0,0,${r.a})`); q.fillStyle = g; q.fillRect(ox, oy, w, h); }
    else { q.save(); q.translate(ox + w / 2, oy + h / 2); q.scale(w / 2, h / 2); const g = q.createRadialGradient(0, 0, 0, 0, 0, 1); for (const [at, a] of [[0, 1], [0.5, 0.75], [0.8, 0.25], [1, 0]]) g.addColorStop(at, `rgba(0,0,0,${a * r.a})`); q.fillStyle = g; q.fillRect(-1, -1, 2, 2); q.restore(); }
    c.globalAlpha = 1;
    c.drawImage(part, ox, oy, part.width / S, part.height / S);
  }
  const disc = (x: number, y: number, r: number, col: string, a: number): void => { c.globalAlpha = a; c.fillStyle = col; c.beginPath(); c.arc(x, y, r, 0, 7); c.fill(); };
  for (const [x0, y0, x1, y1, sag] of lit.strings ?? []) {
    const n = Math.max(3, Math.round(Math.hypot(x1 - x0, y1 - y0) / 6.5));
    for (let i = 0; i <= n; i++) {
      const t = i / n, x = X(x0 + (x1 - x0) * t), y = Y(y0 + (y1 - y0) * t + 4 * sag * t * (1 - t));
      disc(x, y, 0.06, '#ffc860', 0.1); disc(x, y, 0.038, '#ffc860', 0.22); disc(x, y, 0.017, '#ffe6a0', 1);
    }
  }
  c.globalAlpha = 1;
}
