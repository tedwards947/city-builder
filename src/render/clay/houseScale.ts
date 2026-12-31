// The detached houses at the size docs/SCALE.md gives them (owner 2026-12-30: their doors were bigger than a level-3
// building's). They were painted with a floor 17 px high where the scale is 11, and a door 16 px high. The picture is made
// again when first needed: the painted house is cut out along its outline, the lawn is laid where it stood, and the house
// goes back smaller, further from the street, with its own shadow, path and drive. What the painting has ROUND a house
// (pool, car, beds, swing, hedges) keeps its size. ?debug=true only until the owner agrees (setHouseScale in main.ts).

import { claySpriteById, type ClaySprite } from './ClaySprites';

type Box = readonly [number, number, number, number];
interface Cut {
  /** The house's outline: x, y, x, y… in the sprite's 128 px. */
  outline: readonly number[];
  /** What is laid with lawn: the house, its shadow and what leans on it. */
  lawn: readonly Box[];
  /** Where only what is in the old house's shadow turns to lawn, round things that stay. */
  shade?: readonly Box[];
  /** The house's point `from` goes to `to` across; its foot (the ground line at `foot`) goes to `at` down. */
  from: number; to: number; foot: number; at: number;
  /** Where the door is, and the right-hand end of the wall or carport, for the path and the shadow. */
  door: number; right: number; tall: number;
  /** Bits of wall repeated downwards where a hedge hid its foot: x, y, w, h of the wall, and the height to fill. */
  wall?: readonly (readonly [number, number, number, number, number])[];
  /** Ground painted under the house, with its colour. */
  ground?: readonly (readonly [number, number, number, number, string])[];
  /** Bare ground instead of lawn. */
  bare?: boolean;
}

const PATH = '#d3c9b6', DRIVE = '#bdb6aa', FRONT = 106;
const GABLE = [62, 25, 65, 25, 90, 45, 90, 71, 87.5, 71, 85, 69, 85, 89, 71, 89, 71, 92.5, 56, 92.5, 56, 89, 42, 89, 42, 69, 39.5, 71, 37, 71, 37, 45];
const FLAT = [40, 33, 87, 33, 87, 43.5, 110, 43.5, 110, 69, 109, 69, 109, 88, 85, 88, 85, 84, 85, 88, 70, 88, 70, 92.5, 56, 92.5, 56, 88, 42, 88, 42, 65, 40, 65];
const HIP = [37, 40.5, 90, 40.5, 90, 72, 88, 72, 88, 87, 71, 87, 71, 92.5, 55, 92.5, 55, 87, 39, 87, 39, 72, 37, 72];
const base = { from: 63.5, to: 63.5, foot: 88.5, at: 79, door: 63.5, right: 85, tall: 40 } as const;
const flat = { from: 98, to: 95, foot: 88, at: 79, door: 63, right: 109, tall: 22 } as const;

const CUTS: Record<string, Cut> = {
  'res-1': { ...base, outline: GABLE, lawn: [[33, 21, 60, 76], [84, 55, 21, 38]] },
  'res-1-b': { ...base, outline: [62, 25, 65, 25, 73, 32, 83, 32, 83, 39.5, 90, 45, 90, 71, 87.5, 71, 85, 69, 85, 89, 72, 89, 72, 94, 70, 95.5, 57, 95.5, 54, 94, 54, 89, 42, 89, 42, 69, 39.5, 71, 37, 71, 37, 45], lawn: [[33, 21, 60, 77], [84, 55, 24, 38]] },
  'res-1-c': { shade: [[84, 48, 29, 45]], ...base, outline: GABLE, lawn: [[33, 21, 59, 76], [84, 68, 22, 24]] },
  'res-1-d': { ...flat, outline: FLAT, lawn: [[14, 30, 99, 67]], wall: [[42, 81, 14, 3, 7], [70, 81, 15, 3, 7]], ground: [[86.5, 74, 17, FRONT - 74, DRIVE]] },
  'res-1-e': { shade: [[84, 48, 29, 45]], ...base, foot: 87.5, right: 88, tall: 30, outline: HIP, lawn: [[33, 37, 59, 60], [90, 51, 13, 6.5], [84, 75.5, 20, 16]] },
  'res-1-f': { shade: [[74, 66, 31, 7], [92, 50, 14, 42]], ...base, from: 58.5, to: 64, foot: 89, at: 82, right: 75, outline: [42, 25, 75, 25, 75, 89, 42, 89], lawn: [[40, 23, 36, 69], [92.5, 58, 13, 32]] },
  'res-1-wealthy': {
    ...base, at: 81, outline: [62, 23, 65, 23, 91, 45, 91, 69.5, 88, 71, 85, 68.5, 85, 89, 71, 89, 71, 92.5, 56, 92.5, 56, 89, 42, 89, 42, 68.5, 39, 71, 36, 69.5, 36, 45],
    lawn: [[35, 21, 57, 46], [40, 66, 48, 27], [90, 56, 16, 10]], ground: [[58, 82, 11, 16, '#b5a9a2']],
  },
  'res-1-green': { shade: [[84, 55, 26, 40]], ...base, outline: [62, 25, 65, 25, 90, 45, 90, 71, 87.5, 71, 85, 69, 85, 86, 87, 87, 87, 93, 35.5, 93, 35.5, 73, 42, 73, 42, 69, 39.5, 71, 37, 71, 37, 45], lawn: [[35, 21, 57, 51], [33, 71, 55, 25], [90, 60, 16, 12]] },
  'res-1-c-green': { shade: [[84, 48, 29, 45]], ...base, outline: [62, 25, 65, 25, 90, 45, 90, 71, 87.5, 71, 85, 69, 86, 86, 86, 93, 41, 93, 41, 86, 42, 69, 39.5, 71, 37, 71, 37, 45], lawn: [[34.5, 21, 57, 76], [84, 68, 22, 24]] },
  'res-1-d-wealthy': {
    ...flat, outline: [40, 33, 87, 33, 87, 43.5, 110, 43.5, 110, 69, 109, 69, 109, 88, 104, 92, 93, 92, 88, 88, 77, 88, 76, 92, 50, 92, 50, 88, 42, 88, 42, 65, 40, 65],
    lawn: [[40, 30, 70.5, 66.5]], wall: [[42, 81, 8, 3, 7], [77, 81, 8, 3, 7]], ground: [[85, 74, 22, 24, '#dcc4a4'], [61, 91, 19, 6, '#dcc4a4'], [73, 80, 7, 14, '#dcc4a4']],
  },
  'res-1-communal': { shade: [[84, 50, 29, 45]], ...base, outline: GABLE, lawn: [[37.5, 21, 54, 76], [35, 21, 5, 48], [84, 67.5, 13, 24], [88, 57, 4, 12]], ground: [[34, 38, 2, 13, '#8a5a40']] },
  'res-1-e-communal': { shade: [[84, 48, 29, 42]], ...base, foot: 87.5, right: 88, tall: 30, outline: HIP, lawn: [[35.5, 37, 56, 48], [54, 84, 39, 9.5], [90, 51, 13, 6.5], [84, 75.5, 20, 16]] },
  'res-1-gritty': { ...base, bare: true, outline: GABLE, lawn: [[36, 21, 54.5, 52], [42, 72, 64, 21]] },
  'res-1-b-gritty': { ...base, bare: true, outline: [62, 24, 65, 24, 73, 31, 83, 31, 83, 38.5, 90.5, 44, 90.5, 71, 88, 72, 85, 69, 85, 88, 73, 88, 73, 92.5, 54, 92.5, 54, 88, 42, 88, 42, 69, 39.5, 72, 36.5, 71, 36.5, 45], lawn: [[36, 21, 54.5, 52], [46, 72, 54, 21]] },
};

/** How much of its painted size a detached house has: 1 as painted, 0.66 for doors and floors like a level-3 building's. */
let scale = 1;
let made = new Map<string, ClaySprite>();
export function setHouseScale(k: number): void { if (k !== scale) { scale = k; made = new Map(); } }
export const houseScale = (): number => scale;

/** Where a point of the painted house is drawn, in the sprite's 128 px (for lit windows): the point itself for every other design. */
export function housePoint(id: string, x: number, y: number): [number, number] {
  const c = CUTS[id];
  return !c || scale === 1 ? [x, y] : [c.to + (x - c.from) * scale, c.at + (y - c.foot) * scale];
}

/** The sprite with its house at the right size, or `clay` itself for any other building. */
export function houseToScale(clay: ClaySprite | undefined): ClaySprite | undefined {
  if (scale === 1 || !clay || !(clay.id in CUTS)) return clay;
  const had = made.get(clay.id);
  if (had) return had;
  const lawn = claySpriteById('res-1');
  const s = lawn && paint(clay, CUTS[clay.id], lawn);
  if (!s) return clay;
  made.set(clay.id, s);
  return s;
}

let lawnOnly: ClaySprite | null = null;
/** The plain lot with no house on it, or null until its picture has loaded. */
export function bareLawn(): ClaySprite | null {
  const plain = claySpriteById('res-1');
  if (lawnOnly || !plain) return lawnOnly;
  const canvas = document.createElement('canvas');
  canvas.width = plain.meta.w; canvas.height = plain.meta.h;
  const c = canvas.getContext('2d');
  if (!c) return null;
  c.drawImage(plain.image, 0, 0);
  if (!clear(plain, { ...CUTS['res-1'], lawn: [[14, 21, 99, 83]] }, plain, c)) return null;
  return lawnOnly = { ...plain, id: 'res-1', image: canvas, emitters: undefined };
}

/** Twice the painting's 128 px, so the smaller house stays sharp. */
const K = 2;
function paint(clay: ClaySprite, cut: Cut, lawn: ClaySprite): ClaySprite | null {
  const m = clay.meta, canvas = document.createElement('canvas');
  canvas.width = m.w * K; canvas.height = m.h * K;
  const c = canvas.getContext('2d');
  if (!c) return null;
  c.imageSmoothingQuality = 'high';
  c.setTransform(K, 0, 0, K, 0, 0);
  c.drawImage(clay.image, 0, 0, m.w, m.h);
  if (!clear(clay, cut, lawn, c)) return null;
  const X = (x: number): number => cut.to + (x - cut.from) * scale, Y = (y: number): number => cut.at + (y - cut.foot) * scale;
  for (const [x, y, w, h, col] of cut.ground ?? []) { c.fillStyle = col; c.fillRect(x, y, w, h); }
  const door = X(cut.door);
  if (!cut.bare && !cut.ground?.some((g) => g[4] !== DRIVE && g[4] !== '#8a5a40')) {
    c.fillStyle = PATH; c.fillRect(door - 3.5, cut.at, 7, FRONT - cut.at);
    c.fillStyle = 'rgba(80,74,64,0.28)'; for (let y = cut.at + 6; y < FRONT - 1; y += 4.5) c.fillRect(door - 3.5, y, 7, 0.5);
  }
  // Its shadow falls to the right, as the painted ones do.
  const r = X(cut.right) - 1, t = cut.tall * scale;
  for (const e of [0, 1, 2]) { c.fillStyle = 'rgba(18,48,30,0.15)'; c.beginPath(); c.moveTo(r, cut.at - e); c.lineTo(r + 12 * scale - e, cut.at - 3 - e); c.lineTo(r + 12 * scale - e, cut.at - t * 0.62 + e); c.lineTo(r, cut.at - t + e); c.fill(); }
  c.fillStyle = 'rgba(18,48,30,0.22)'; c.fillRect(X(42), cut.at - 0.4, r - X(42), 1.4);
  c.save();
  c.translate(cut.to, cut.at); c.scale(scale, scale); c.translate(-cut.from, -cut.foot);
  c.beginPath(); for (let i = 0; i < cut.outline.length; i += 2) c.lineTo(cut.outline[i], cut.outline[i + 1]); c.closePath(); c.clip();
  c.drawImage(clay.image, 0, 0, m.w, m.h);
  for (const [x, y, w, h, to] of cut.wall ?? []) c.drawImage(clay.image, x, y, w, h, x, y, w, to);
  c.restore();
  const point = (x: number, y: number): { x: number; y: number } => ({ x: X(x / 2) * 2, y: Y(y / 2) * 2 });   // chimneys are given in a 256 px wide picture
  return {
    ...clay, image: canvas, meta: { w: m.w * K, h: m.h * K, left: m.left * K, right: (m.right + 1) * K - 1, bottom: (m.bottom + 1) * K - 1 },
    emitters: clay.emitters?.map((e) => ({ ...e, ...point(e.x, e.y) })),
    pixels: null, lot: null, prepared: false,
    slots: [{ source: canvas, scaled: null, scaledFor: -1, dressed: false, waitingForTrees: 0 }],
  };
}

/** Paints the ground where the house and its shadow were, in the lot's own colour: the plain lot's lawn (it is lighter in the middle) moved to this lot's tone. */
function clear(clay: ClaySprite, cut: Cut, lawn: ClaySprite, to: CanvasRenderingContext2D): boolean {
  const W = clay.meta.w, H = clay.meta.h;
  const read = (s: ClaySprite): Uint8ClampedArray | null => {
    const k = document.createElement('canvas'); k.width = W; k.height = H;
    const x = k.getContext('2d', { willReadFrequently: true });
    if (!x) return null;
    x.drawImage(s.image, 0, 0); return x.getImageData(0, 0, W, H).data;
  };
  let own: Uint8ClampedArray | null, plain: Uint8ClampedArray | null;
  try { own = read(clay); plain = read(lawn); } catch { return false; }
  if (!own || !plain) return false;
  const inBox = (list: readonly Box[], x: number, y: number): boolean => list.some(([a, b, w, h]) => x + 0.5 >= a && x + 0.5 < a + w && y + 0.5 >= b && y + 0.5 < b + h);
  // The open left side of the plain lot, stretched across it.
  const ref = (x: number, y: number, ch: number): number => plain[(y * W + 15 + Math.floor((x - 13) / 101 * 17)) * 4 + ch];
  const move = [0, 0, 0];
  let n = 0;
  if (!cut.bare) for (let y = 21; y < 104; y++) for (let x = 14; x < 113; x++) {
    if (inBox(cut.lawn, x, y)) continue;
    const at = (y * W + x) * 4;
    if ([0, 1, 2].some((ch) => Math.abs(own[at + ch] - ref(x, y, ch)) > 18)) continue;
    n++; for (let ch = 0; ch < 3; ch++) move[ch] += own[at + ch] - ref(x, y, ch);
  }
  // Bare ground has no plain lot to go by: between its own top, and rows of its own front, there and back.
  const patch = document.createElement('canvas'); patch.width = W; patch.height = H;
  const pc = patch.getContext('2d');
  if (!pc) return false;
  const out = pc.createImageData(W, H);
  for (let y = 0; y < H; y++) for (let x = 13; x < 114; x++) {
    const at = (y * W + x) * 4, whole = inBox(cut.lawn, x, y);
    if (!whole && !(cut.shade && inBox(cut.shade, x, y))) continue;
    const c = [0, 1, 2].map((ch) => (cut.bare ? bareAt(own, W, x, y, ch) : ref(x, y, ch) + (n ? move[ch] / n : 0)));
    if (!whole) {   // in shade: the lawn's own hue, only darker
      const k = own[at + 1] / c[1];
      if (k > 0.97 || k < 0.42 || Math.abs(own[at] - c[0] * k) > 16 || Math.abs(own[at + 2] - c[2] * k) > 22) continue;
    }
    out.data.set([c[0], c[1], c[2], 255], at);
  }
  pc.putImageData(out, 0, 0);
  to.drawImage(patch, 0, 0);
  return true;
}
function bareAt(own: Uint8ClampedArray, W: number, x: number, y: number, ch: number): number {
  const px = (a: number, b: number): number => own[(b * W + a) * 4 + ch];
  const f = Math.max(0, Math.min(1, (y - 40) / 20)), t = y % 14, row = 95 + (t < 7 ? t : 13 - t);
  return px(x, 22) * (1 - f) + px(Math.min(80, Math.max(48, x)), row) * f;
}
