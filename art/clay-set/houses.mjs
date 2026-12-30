// The suburb's wide houses: cuts the painted sheet (raw-houses/suburb-sheet.png, 2 × 2, paid image 2026-12-30) off its
// lawns and joins its parts into five kinds of house at three steps.
//   node art/clay-set/houses.mjs  →  public/sprites/houses.png + src/render/clay/houseData.ts (doors, drives, panes)
import { execFileSync } from 'node:child_process';
import { readFileSync, writeFileSync } from 'node:fs';
import { tmpdir } from 'node:os';
import { dirname, join } from 'node:path';
import { fileURLToPath } from 'node:url';
import { writePalettePng } from './png.mjs';

const here = dirname(fileURLToPath(import.meta.url)), bmp = join(tmpdir(), `houses-${process.pid}.bmp`);
execFileSync('sips', ['-s', 'format', 'bmp', join(here, 'raw-houses/suburb-sheet.png'), '--out', bmp], { stdio: 'ignore' });
const b = readFileSync(bmp), off = b.readUInt32LE(10), W = b.readInt32LE(18), HH = b.readInt32LE(22), H = Math.abs(HH), n = b.readUInt16LE(28) / 8, stride = Math.ceil(W * n / 4) * 4;
const C = 512, LAWN = [124, 180, 98];
/** Cell pixel as [r, g, b, alpha]: the lawn, lit or in shadow, is the only green. */
function cell(q, x, y) {
  const X = x + (q % 2) * C, Y = y + (q >> 1) * C, s = off + (HH > 0 ? H - 1 - Y : Y) * stride + X * n, p = [b[s + 2], b[s + 1], b[s]];
  const green = (p[1] - Math.max(p[0], p[2])) / Math.max(1, p[1]), a = 1 - Math.min(1, Math.max(0, (green - 0.03) / 0.2));
  if (a < 0.12) return [0, 0, 0, 0];
  const out = p.map((v, i) => Math.max(0, Math.min(255, (v - (1 - a) * LAWN[i] * 0.8) / a)));
  out[1] = Math.min(out[1], Math.max(out[0], out[2]));
  return [...out, a];
}
const inside = (poly, x, y) => { let r = false; for (let i = 0, j = poly.length - 1; i < poly.length; j = i++) { const [a, c] = poly[i], [d, e] = poly[j]; if ((c > y) !== (e > y) && x < (d - a) * (y - c) / (e - c) + a) r = !r; } return r; };
const RANCH = 0, TWO = 1, ELL = 2, MODERN = 3, ALL = [[60, 90], [440, 90], [440, 400], [60, 400]];
// Each part: which cell, the outline to take (cell px), how far to move it, and whether to mirror it about x = `flip`.
const ranchMain = { q: RANCH, poly: [[60, 90], [341, 90], [341, 247], [349, 329], [345, 332], [345, 400], [60, 400]] }, ranchGarage = { q: RANCH, poly: [[342, 90], [440, 90], [440, 400], [345, 400], [345, 332], [349, 329]] };
const twoMain = { q: TWO, poly: [[60, 90], [309, 90], [309, 203], [317, 268], [311, 274], [311, 400], [60, 400]] };
const ellMain = { q: ELL, poly: [[60, 90], [334, 90], [334, 238], [344, 318], [342, 322], [342, 400], [60, 400]] };
const tower = { q: ELL, poly: [[60, 90], [233, 90], [233, 290], [226, 300], [226, 400], [60, 400]], dx: 24 }, bay = { q: RANCH, poly: [[60, 90], [212, 90], [212, 336], [206, 343], [206, 400], [60, 400]], keep: (x, y) => y > 247 + Math.abs(x - 164) * 0.72 - 2, dx: 127, dy: -23 };
const cut = (q, x0, x1) => ({ q, poly: [[x0, 90], [x1, 90], [x1, 400], [x0, 400]] });
const lane = (m, x0) => ({ ...m, poly: m.poly.map(([x, y]) => [Math.max(x, x0), y]) }), cap = (m, x0, at) => ({ ...lane(m, x0), flip: (at + x0) / 2 });
const door = { q: RANCH, poly: [[213, 334], [232, 334], [232, 371], [213, 371]], dx: -45 + 24, dy: -2 };
const HOUSES = {
  ranch: { door: 222, drive: 381, base: 367, steps: [[lane(ranchMain, 214), cap(ranchMain, 334, 214)], [ranchMain], [{ q: RANCH, poly: ALL }]] },
  ell: { door: 248, drive: 381, base: 350, steps: [[lane(ellMain, 235), cap(ellMain, 331, 235)], [ellMain], [{ q: ELL, poly: ALL }]] },
  twofloor: { door: 233, drive: 365, base: 350, steps: [[twoMain], [twoMain], [{ q: TWO, poly: ALL }]] },
  gables: { door: 201, drive: 369, base: 367, steps: [[tower, door], [bay, tower, door], [{ ...ranchGarage, dx: -12, dy: 3 }, bay, tower, door]] },
  modern: { door: 209, drive: 365, base: 351, steps: [[cut(MODERN, 60, 314)], [cut(MODERN, 60, 314)], [{ q: MODERN, poly: ALL }]] },
};
// A frame is this much of a cell, at half its size (the size gardens are painted at).
const X0 = 50, Y0 = 90, FW = 192, FH = 152, names = Object.keys(HOUSES), sheetW = FW * names.length, sheetH = FH * 3, rgba = new Uint8Array(sheetW * sheetH * 4), panes = {};
names.forEach((k, col) => HOUSES[k].steps.forEach((parts, row) => {
  const big = new Float32Array(FW * 2 * FH * 2 * 4);
  for (const p of parts) for (let y = 0; y < FH * 2; y++) for (let x = 0; x < FW * 2; x++) {
    let X = x + X0 - (p.dx ?? 0), Y = y + Y0 - (p.dy ?? 0);
    if (p.flip !== undefined) X = 2 * p.flip - X;
    X = Math.round(X); if (X < 0 || Y < 0 || X >= C || Y >= C || !inside(p.poly, X + 0.5, Y + 0.5) || (p.keep && !p.keep(X, Y))) continue;
    const [r, g, bl, a] = cell(p.q, X, Y), i = (y * FW * 2 + x) * 4;
    big[i] = r * a + big[i] * (1 - a); big[i + 1] = g * a + big[i + 1] * (1 - a); big[i + 2] = bl * a + big[i + 2] * (1 - a); big[i + 3] = a + big[i + 3] * (1 - a);
  }
  const glass = new Uint8Array(FW * FH);
  for (let y = 0; y < FH; y++) for (let x = 0; x < FW; x++) {
    const s = [0, 0, 0, 0]; for (const [u, v] of [[0, 0], [1, 0], [0, 1], [1, 1]]) for (let q = 0; q < 4; q++) s[q] += big[((y * 2 + v) * FW * 2 + x * 2 + u) * 4 + q];
    const d = ((row * FH + y) * sheetW + col * FW + x) * 4, a = s[3] / 4; if (a < 0.04) continue;
    for (let q = 0; q < 3; q++) rgba[d + q] = Math.round(s[q] / s[3]); rgba[d + 3] = Math.round(a * 255);
    const [r, g, bl] = [s[0] / s[3], s[1] / s[3], s[2] / s[3]]; if (bl > r + 25 && bl - g < 32 && g > r + 14) glass[y * FW + x] = 1;
  }
  // Panes: joined patches of window glass, as boxes [x, y, w, h] in frame px.
  const list = []; for (let i = 0; i < glass.length; i++) { if (glass[i] !== 1) continue; let x0 = FW, x1 = 0, y0 = FH, y1 = 0, c = 0; const st = [i]; glass[i] = 2; while (st.length) { const j = st.pop(), x = j % FW, y = (j - x) / FW; c++; x0 = Math.min(x0, x); x1 = Math.max(x1, x); y0 = Math.min(y0, y); y1 = Math.max(y1, y); for (const t of [j - 1, j + 1, j - FW, j + FW]) if (glass[t] === 1) { glass[t] = 2; st.push(t); } } if (c >= 8 && c > 0.55 * (x1 - x0 + 1) * (y1 - y0 + 1)) list.push([x0, y0, x1 - x0 + 1, y1 - y0 + 1]); }
  (panes[k] ??= []).push(list);
}));
writePalettePng(join(here, '../../public/sprites/houses.png'), { w: sheetW, h: sheetH, rgba });
const PX = 404 / 100, unit = (x) => +((x - 51) / PX).toFixed(1);
writeFileSync(join(here, '../../src/render/clay/houseData.ts'), `// Made by art/clay-set/houses.mjs from the painted sheet: do not edit by hand.
/** One house's frame in public/sprites/houses.png (kinds across, steps down), and where its lot's corner is in it. 202 px is a tile across. */
export const HOUSE_FRAME = { w: ${FW}, h: ${FH}, x: ${(51 - X0) / 2}, y: ${((441 - 365.6 - Y0) / 2).toFixed(1)}, tile: 202 } as const;
/** Per kind: its column, and in hundredths of a lot the middle of its door and of its garage and how far down (of 90.5) its front wall stands. Panes: x, y, w, h in frame px, by step. */
export const HOUSES = {
${names.map((k, i) => `  ${k}: { col: ${i}, door: ${unit(HOUSES[k].door)}, drive: ${unit(HOUSES[k].drive)}, base: ${((HOUSES[k].base - 75.4) / 365.6 * 90.5).toFixed(1)}, panes: ${JSON.stringify(panes[k])} },`).join('\n')}
} as const satisfies Record<string, { col: number; door: number; drive: number; base: number; panes: readonly (readonly (readonly [number, number, number, number])[])[] }>;
`);
console.log(sheetW, sheetH, names.map((k) => `${k} ${panes[k].map((l) => l.length)}`).join(' | '));
