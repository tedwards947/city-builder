// Splits the painted sheets of the post-gentrified look (raw-feels/feels-sheet.png and gentrified-sheet-2.png, 2 × 2, paid
// images 2026-12-30) into raw/ at twice its size, for cutout.mjs.   node art/clay-set/feels-split.mjs
import { execFileSync } from 'node:child_process';
import { readFileSync } from 'node:fs';
import { tmpdir } from 'node:os';
import { dirname, join } from 'node:path';
import { fileURLToPath } from 'node:url';
import { writePng } from './png.mjs';

const here = dirname(fileURLToPath(import.meta.url));
/** A sheet's pixels: at(x, y, q) is the offset in `b` of a pixel of cell q, kept off the cell's edge. */
function sheet(file) {
  const bmp = join(tmpdir(), `feels-${process.pid}.bmp`);
  execFileSync('sips', ['-s', 'format', 'bmp', join(here, 'raw-feels', file), '--out', bmp], { stdio: 'ignore' });
  const b = readFileSync(bmp), off = b.readUInt32LE(10), W = b.readInt32LE(18), HH = b.readInt32LE(22), H = Math.abs(HH), n = b.readUInt16LE(28) / 8, stride = Math.ceil(W * n / 4) * 4, C = W / 2;
  return { b, C, at: (x, y, q) => { const X = Math.min(C - 3, Math.max(2, x)) + (q % 2) * C, Y = Math.min(C - 3, Math.max(2, y)) + (q >> 1) * C; return off + (HH > 0 ? H - 1 - Y : Y) * stride + X * n; } };
}
/** Cell q at twice its size, as floats, each pixel passed through `fix(rgb, x, y)` (x, y in game sprite px). */
function cell({ b, C, at }, q, fix) {
  const S = C * 2, U = S / 128, px = new Float32Array(S * S * 3), c = [0, 0, 0];
  for (let y = 0; y < S; y++) for (let x = 0; x < S; x++) {
    const u = (x - 0.5) / 2, v = (y - 0.5) / 2, x0 = Math.floor(u), y0 = Math.floor(v), fx = u - x0, fy = v - y0;
    const p = at(x0, y0, q), r = at(x0 + 1, y0, q), s = at(x0, y0 + 1, q), t = at(x0 + 1, y0 + 1, q);
    for (let k = 0; k < 3; k++) { const j = 2 - k; c[k] = (b[p + j] * (1 - fx) + b[r + j] * fx) * (1 - fy) + (b[s + j] * (1 - fx) + b[t + j] * fx) * fy; }
    fix(c, x / U, y / U); px.set(c, (y * S + x) * 3);
  }
  return px;
}

// Only the top two are used. The bottom two (a hall with a clock tower, a library with a dome) were turned down for college
// town ("they look to governmental", owner 2026-12-30); they stay in the sheet in case they suit civic buildings one day.
const TEAL = [168, 226, 232], GLASS = [[41, 23, 87, 56], [43, 25, 86, 60]]; // boxes in game sprite px
const one = sheet('feels-sheet.png'), S = one.C * 2, U = S / 128;
const cells = [0, 1].map((q) => cell(one, q, (c, X, Y) => {
  // The new floors' glass came back dark blue, lost against the brick from far out: lift it towards pale teal, frames kept.
  const g = GLASS[q];
  if (X > g[0] && X < g[2] && Y > g[1] && Y < g[3] && c[2] > c[0] + 12) { const k = 0.62 * Math.min(1, Math.max(0, ((c[0] + c[1] + c[2]) / 3 - 62) / 26)); for (let i = 0; i < 3; i++) c[i] = c[i] * (1 - k) + TEAL[i] * k; }
}));
const SHOP = 0, HOME = 1, JOIN = [57, 60.4], BRICK = [[104, 42, 46], [146, 78, 58]];
/**
 * One building: the old brick of cell `base`, painted `paint`, under the new floors of cell `top`, moved down by `drop`
 * (a floor less) at row `cut`. Free variants of the same two pictures, so a street does not repeat itself.
 */
function build(id, base, top, drop, cut, paint) {
  const rgba = new Uint8Array(S * S * 4), A = cells[base], B = cells[top], join = JOIN[base], shift = join - JOIN[top];
  for (let y = 0; y < S; y++) for (let x = 0; x < S; x++) {
    const X = x / U, Y = y / U, d = (y * S + x) * 4; let src = A, sx = x, sy = y;
    let roof = false;
    if ((drop || base !== top) && X > 36 && X < (Y < 46 ? 92 : 89.6) && Y < join) {
      // The plot behind, from its clear left strip; then the new floors over it, with the old wall's sides if it is their own.
      sx = Math.round((16 + ((X - 36) % 14)) * U);
      const Yt = Y - shift, from = Yt < cut + drop ? Yt - drop : Yt, i = from < 5 ? -1 : (Math.round(from * U) * S + x) * 3;
      const wall = base === top && from > (top === HOME ? 40 : 30), [l, r] = wall ? [38.2, 89.6] : top === HOME ? [42, 86] : from < 22.5 ? [40.6, 87.4] : [41.6, 86.4];
      if (i >= 0 && X > l && X < r && Math.min(B[i], B[i + 2]) - B[i + 1] < 60) { src = B; sx = x; sy = Math.round(from * U); roof = from < 25; }
    }
    const i = (Math.min(S - 1, sy) * S + sx) * 3, c = [src[i], src[i + 1], src[i + 2]];
    if (paint && !roof && X > 37 && X < 91 && Y > 24 && Y < 87.5) {
      // Brick is the only strong red: keep its light and dark, change its colour.
      const m = BRICK[src === A ? base : top], w = Math.min(1, Math.max(0, (c[0] / Math.max(1, (c[1] + c[2]) / 2) - 1.25) / 0.35)), l = (c[0] + c[1] + c[2]) / (m[0] + m[1] + m[2]);
      for (let k = 0; k < 3; k++) c[k] = c[k] * (1 - w) + Math.min(255, paint[k] * (0.45 + 0.55 * l)) * w;
    }
    for (let k = 0; k < 3; k++) rgba[d + k] = Math.round(c[k]); rgba[d + 3] = 255;
  }
  writePng(join_(id), { w: S, h: S, rgba });
}
const join_ = (id) => join(here, 'raw', `${id}.png`);
build('com-3-loft', SHOP, SHOP, 0, 0, null);
build('res-3-loft', HOME, HOME, 0, 0, null);
build('com-3-loft-b', SHOP, SHOP, 10.7, 34, [214, 190, 152]);
build('res-3-loft-b', HOME, HOME, 12, 37.5, [220, 216, 206]);
build('com-3-loft-c', SHOP, HOME, 0, 0, [82, 98, 94]);
build('res-3-loft-c', HOME, SHOP, 21.4, 34, [202, 146, 78]);

// The second sheet (paid image 2026-12-30): four outlines unlike the lofts and each other. Its glass came back mint: to the lofts' blue.
const mint = (c) => {
  const w = Math.min(1, Math.max(0, (Math.min(c[1], c[2]) - c[0] - 14) / 40)) * (c[1] - c[2] < 34 ? 1 : 0);
  if (w) for (let i = 0; i < 3; i++) c[i] = c[i] * (1 - 0.75 * w) + [140, 200, 222][i] * ((c[0] + c[1] + c[2]) / 520) * 0.75 * w;
};
function whole(file, ids, fix) {
  const from = sheet(file);
  ids.forEach((id, q) => {
    const px = cell(from, q, fix), rgba = new Uint8Array(S * S * 4);
    for (let i = 0; i < S * S; i++) { for (let k = 0; k < 3; k++) rgba[i * 4 + k] = Math.max(0, Math.min(255, Math.round(px[i * 3 + k]))); rgba[i * 4 + 3] = 255; }
    writePng(join_(id), { w: S, h: S, rgba });
  });
}
whole('gentrified-sheet-2.png', ['com-3-studio', 'res-3-terrace', 'res-3-stack', 'com-3-gables'], mint);
// College town (paid image 2026-12-30): three dorms and a fraternity house; its board is blank, the game writes on it. They
// were painted too wide and with too little roof beside the other buildings (owner), so each is put together again at a
// neighbour's proportions, never stretched: whole columns of windows left out, whole floors left out or repeated, and flat
// roofs made deeper by repeating a row of their own plain floor.
const campus = sheet('college-sheet.png');
/** Cell q with `solid`: 1 where the building is, i.e. what the lawn, its shade and the magenta do not reach from the edge. */
function figure(q) {
  const px = cell(campus, q, () => {}), solid = new Uint8Array(S * S).fill(1), stack = [];
  const open = (i) => { const r = px[i * 3], g = px[i * 3 + 1], b = px[i * 3 + 2]; return (g > r * 1.17 && g > b * 1.22) || Math.min(r, b) - g > 45; };
  const push = (i) => { if (solid[i] && open(i)) { solid[i] = 0; stack.push(i); } };
  for (let k = 0; k < S; k++) { push(k); push(k * S); push(k * S + S - 1); }
  for (let x = 20 * U; x < 105 * U; x++) push(100 * U * S + x);   // the lawn, which its own edge fences off
  while (stack.length) { const i = stack.pop(), x = i % S; if (x) push(i - 1); if (x < S - 1) push(i + 1); if (i >= S) push(i - S); if (i < S * (S - 1)) push(i + S); }
  // Off the edge by a hair, where the lawn's colour bleeds in.
  const inner = solid.slice(); for (let y = 3; y < S - 3; y++) for (let x = 3; x < S - 3; x++) { const i = y * S + x; if (solid[i] && !(solid[i - 3] && solid[i + 3] && solid[i - 3 * S] && solid[i + 3 * S])) inner[i] = 0; }
  return { px, solid: inner };
}
const figures = [0, 1, 2, 3].map(figure), times = (n, r) => Array.from({ length: n }, () => r), long = (list) => list.reduce((n, [a, b]) => n + b - a, 0);
/**
 * A lot with a building made of blocks, each `bands` from the top down: [rows, cols], lists of [from, to] in sprite px of
 * cell q. A block stands with its left side at `x` (its widest band) and its foot at `foot`.
 */
function lot(id, blocks) {
  const rgba = new Uint8Array(S * S * 4), lawn = figures[0].px;
  for (let y = 0; y < S; y++) for (let x = 0; x < S; x++) {
    // The lawn, from the clear strip left of the first dorm, mirrored for the right side.
    const X = x / U, m = X > 62.8 ? 125.6 - X : X, sx = m < 26 ? m : 15 + ((m - 15) % 11), i = (y * S + Math.max(0, Math.round(sx * U))) * 3, d = (y * S + x) * 4;
    for (let k = 0; k < 3; k++) rgba[d + k] = Math.round(lawn[i + k]); rgba[d + 3] = 255;
  }
  // Shade on the lawn, to the right as in the other pictures.
  const right = Math.max(...blocks.map((b) => b.x + Math.max(...b.bands.map(([, c]) => long(c))))) - 2;
  for (let y = Math.round(56 * U); y < 90 * U; y++) for (let x = Math.round((right - 3) * U); x < 112.4 * U; x++) {
    const X = x / U, Y = y / U, k = 0.27 * Math.min(1, Math.max(0, (Y - 57 - (X - right) * 0.05) / 5)) * Math.min(1, Math.max(0, (90 - (X - right) * 0.6 - Y) / 3)), d = (y * S + x) * 4;
    for (let c = 0; c < 3; c++) rgba[d + c] = Math.round(rgba[d + c] * (1 - k));
  }
  for (const { q, x: left, foot, bands } of blocks) {
    const { px, solid } = figures[q], wide = Math.max(...bands.map(([, c]) => long(c)));
    let top = foot - bands.reduce((n, [r]) => n + long(r), 0);
    for (const [rows, cols] of bands) {
      const at = left + (wide - long(cols)) / 2;
      let y0 = top;
      for (const [r0, r1] of rows) {
        for (let y = Math.round(y0 * U); y < Math.round((y0 + r1 - r0) * U); y++) {
          let x0 = at; const sy = Math.round((r0 + y / U - y0) * U);
          for (const [c0, c1] of cols) {
            for (let x = Math.round(x0 * U); x < Math.round((x0 + c1 - c0) * U); x++) { const j = sy * S + Math.round((c0 + x / U - x0) * U), d = (y * S + x) * 4; if (y >= 0 && solid[j]) for (let k = 0; k < 3; k++) rgba[d + k] = Math.round(px[j * 3 + k]); }
            x0 += c1 - c0;
          }
        }
        y0 += r1 - r0;
      }
      top = y0;
    }
  }
  writePng(join_(id), { w: S, h: S, rgba });
}
lot('res-3-dorm', [{ q: 0, x: 38.4, foot: 90.2, bands: [
  [[[9.8, 20.3]], [[28, 56], [77, 98]]], [times(10, [18, 18.8]), [[28, 33.9], ...times(2, [57, 75.85]), [92.6, 98]]], [[[20.3, 24.8]], [[28, 56], [77, 98]]],
  [[[24.8, 37], [47.5, 90.2]], [[29.6, 32], [42.5, 84.2], [94.7, 96.4]]]] }]);
lot('res-3-dorm-b', [{ q: 1, x: 36.6, foot: 90.4, bands: [
  [[[31.8, 53]], [[15, 21.2], ...times(2, [45.6, 47.7]), [44.9, 81.1], [102.8, 108.8]]],
  [[[53, 65.6], [54.2, 65.6], [65.6, 77], [54.2, 65.6], [77, 90.4]], [[17, 20.9], [41.9, 84.4], [104.6, 107.4]]]] }]);
const flat = (y) => times(11, [y, y + 0.8]);
lot('res-3-dorm-c', [
  { q: 2, x: 34.6, foot: 90.2, bands: [[[[28.6, 35], ...flat(35), [35, 90.2]], [[22.8, 50.8]]]] },
  { q: 2, x: 62.6, foot: 90.2, bands: [[[[16.6, 23], ...flat(23), [23, 90.2]], [[50.8, 79]]]] }]);
lot('res-3-greek', [{ q: 3, x: 29.9, foot: 92.2, bands: [[[[19, 92.2]], [[20.2, 28.2], [37.9, 88.4], [97.6, 106]]]] }]);
