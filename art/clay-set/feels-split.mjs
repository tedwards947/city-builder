// Splits the painted sheet for the post-gentrified and college looks (raw-feels/feels-sheet.png, 2 × 2, paid image
// 2026-12-30) into raw/ at twice its size, for cutout.mjs.   node art/clay-set/feels-split.mjs
import { execFileSync } from 'node:child_process';
import { readFileSync } from 'node:fs';
import { tmpdir } from 'node:os';
import { dirname, join } from 'node:path';
import { fileURLToPath } from 'node:url';
import { writePng } from './png.mjs';

const here = dirname(fileURLToPath(import.meta.url)), bmp = join(tmpdir(), `feels-${process.pid}.bmp`);
execFileSync('sips', ['-s', 'format', 'bmp', join(here, 'raw-feels/feels-sheet.png'), '--out', bmp], { stdio: 'ignore' });
const b = readFileSync(bmp), off = b.readUInt32LE(10), W = b.readInt32LE(18), HH = b.readInt32LE(22), H = Math.abs(HH), n = b.readUInt16LE(28) / 8, stride = Math.ceil(W * n / 4) * 4, C = W / 2;
// Only the top two are used. The bottom two (a hall with a clock tower, a library with a dome) were turned down for college
// town ("they look to governmental", owner 2026-12-30); they stay in the sheet in case they suit civic buildings one day.
const TEAL = [168, 226, 232], GLASS = [[41, 23, 87, 56], [43, 25, 86, 60]]; // boxes in game sprite px
const S = C * 2, U = S / 128;
const cells = [0, 1].map((q) => {
  const px = new Float32Array(S * S * 3);
  const at = (x, y) => { const X = Math.min(C - 3, Math.max(2, x)) + q * C, Y = Math.min(C - 3, Math.max(2, y)); return off + (HH > 0 ? H - 1 - Y : Y) * stride + X * n; };
  for (let y = 0; y < S; y++) for (let x = 0; x < S; x++) {
    const u = (x - 0.5) / 2, v = (y - 0.5) / 2, x0 = Math.floor(u), y0 = Math.floor(v), fx = u - x0, fy = v - y0, d = (y * S + x) * 3;
    const [p, r, s, t] = [at(x0, y0), at(x0 + 1, y0), at(x0, y0 + 1), at(x0 + 1, y0 + 1)];
    for (let c = 0; c < 3; c++) { const k = 2 - c; px[d + c] = (b[p + k] * (1 - fx) + b[r + k] * fx) * (1 - fy) + (b[s + k] * (1 - fx) + b[t + k] * fx) * fy; }
    // The new floors' glass came back dark blue, lost against the brick from far out: lift it towards pale teal, frames kept.
    const g = GLASS[q], X = x / U, Y = y / U;
    if (X > g[0] && X < g[2] && Y > g[1] && Y < g[3] && px[d + 2] > px[d] + 12) {
      const l = (px[d] + px[d + 1] + px[d + 2]) / 3, k = 0.62 * Math.min(1, Math.max(0, (l - 62) / 26));
      for (let c = 0; c < 3; c++) px[d + c] = px[d + c] * (1 - k) + TEAL[c] * k;
    }
  }
  return px;
});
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
