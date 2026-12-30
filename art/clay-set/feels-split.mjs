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
const two = sheet('gentrified-sheet-2.png');
const mint = (c) => {
  const w = Math.min(1, Math.max(0, (Math.min(c[1], c[2]) - c[0] - 14) / 40)) * (c[1] - c[2] < 34 ? 1 : 0);
  if (w) for (let i = 0; i < 3; i++) c[i] = c[i] * (1 - 0.75 * w) + [140, 200, 222][i] * ((c[0] + c[1] + c[2]) / 520) * 0.75 * w;
};
['com-3-studio', 'res-3-terrace', 'res-3-stack', 'com-3-gables'].forEach((id, q) => {
  const px = cell(two, q, mint);
  const rgba = new Uint8Array(S * S * 4); for (let i = 0; i < S * S; i++) { for (let k = 0; k < 3; k++) rgba[i * 4 + k] = Math.max(0, Math.min(255, Math.round(px[i * 3 + k]))); rgba[i * 4 + 3] = 255; }
  writePng(join_(id), { w: S, h: S, rgba });
});

// The wooden steps were painted 79 wide with little roof, where the buildings beside them are about 50 (owner: narrower).
// Put together again from the same picture, nothing stretched: five floors still, fewer windows a floor, each step half as
// deep, and the roof's own floor repeated to make it deeper. Pieces are [x0, x1] and [y0, y1] in sprite px.
{
  const from = cell(two, 1, mint), rgba = new Uint8Array(S * S * 4), left = 36, drop = 9;
  const put = (x, y, [x0, x1], [y0, y1]) => {
    for (let v = Math.round(y * U); v < Math.round((y + y1 - y0) * U); v++) for (let u = Math.round(x * U); u < Math.round((x + x1 - x0) * U); u++) {
      const j = (Math.min(S - 1, v + Math.round((y0 - y) * U)) * S + Math.min(S - 1, u + Math.round((x0 - x) * U))) * 3, d = (v * S + u) * 4;
      for (let k = 0; k < 3; k++) rgba[d + k] = Math.round(from[j + k]); rgba[d + 3] = 255;
    }
    return x + x1 - x0;
  };
  put(0, 0, [0, 128], [0, 128]);
  for (let x = 28; x < 101; x += 10) put(x, 0, [16, 26], [0, 128]);   // clear lawn over the old building
  put(101, 0, [16, 24], [0, 128]); put(108.8, 50, [16, 19.4], [50, 95]);
  // Its shade, as beside the other buildings.
  for (let y = Math.round(56 * U); y < 90 * U; y++) for (let x = Math.round(80 * U); x < 112.4 * U; x++) {
    const X = x / U, Y = y / U, k = 0.27 * Math.min(1, Math.max(0, (Y - 57) / 5)) * Math.min(1, Math.max(0, (90 - (X - 90) * 0.6 - Y) / 3)), d = (y * S + x) * 4;
    for (let c = 0; c < 3; c++) rgba[d + c] = Math.round(rgba[d + c] * (1 - k));
  }
  const floors = [   // rows, pieces across, and the hedge on the step to its right
    [[32.7, 42.7], [[30, 60]], [60, 72.2]],
    [[42.7, 52.7], [[30, 52.6], [63, 67.5], [63, 72]], [72, 84.2]],
    [[52.7, 62.7], [[30, 63.2], [74.8, 84]], [84, 96.2]],
    [[52.7, 62.7], [[30, 73.6], [79.5, 84]], [95.9, 108.2]],
    [[72.7, 92.8], [[30, 83.8], [106.8, 108]]],
  ];
  floors.forEach(([rows, across, hedge], i) => {
    const y = 32.7 + i * 10, right = across.reduce((x, piece) => put(x, y, piece, rows), left);
    if (hedge) put(put(right, y + 2.2, [hedge[0], hedge[0] + 3.1], [34.9 + i * 10, 42.8 + i * 10]), y + 2.2, [hedge[1] - 3.1, hedge[1]], [34.9 + i * 10, 42.8 + i * 10]);
  });
  put(left - 0.7, 19.6 - drop, [29.3, 60.8], [19.6, 28.8]);
  for (let k = 0; k < drop / 0.6; k++) put(left - 0.7, 28.8 - drop + k * 0.6, [29.3, 60.8], [28.8, 29.4]);
  put(left - 0.7, 28.8, [29.3, 60.8], [28.8, 32.8]);
  writePng(join_('res-3-terrace'), { w: S, h: S, rgba });
}
