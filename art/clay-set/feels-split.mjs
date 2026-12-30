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
const TEAL = [168, 226, 232], GLASS = [[41, 23, 87, 56], [43, 25, 86, 60]]; // boxes in game sprite px
['com-3-loft', 'res-3-loft', 'res-3-college', 'com-3-college'].forEach((id, q) => {
  const rgba = new Uint8Array(C * C * 16);
  const at = (x, y) => { const X = Math.min(C - 3, Math.max(2, x)) + (q % 2) * C, Y = Math.min(C - 3, Math.max(2, y)) + (q >> 1) * C; return off + (HH > 0 ? H - 1 - Y : Y) * stride + X * n; };
  for (let y = 0; y < C * 2; y++) for (let x = 0; x < C * 2; x++) {
    const u = (x - 0.5) / 2, v = (y - 0.5) / 2, x0 = Math.floor(u), y0 = Math.floor(v), fx = u - x0, fy = v - y0, d = (y * C * 2 + x) * 4;
    const [p, r, s, t] = [at(x0, y0), at(x0 + 1, y0), at(x0, y0 + 1), at(x0 + 1, y0 + 1)];
    for (let c = 0; c < 3; c++) { const k = 2 - c; rgba[d + c] = Math.round((b[p + k] * (1 - fx) + b[r + k] * fx) * (1 - fy) + (b[s + k] * (1 - fx) + b[t + k] * fx) * fy); }
    // The new floors' glass came back dark blue, lost against the brick from far out: lift it towards pale teal, frames kept.
    const g = GLASS[q], X = x * 64 / C, Y = y * 64 / C;
    if (g && X > g[0] && X < g[2] && Y > g[1] && Y < g[3] && rgba[d + 2] > rgba[d] + 12) {
      const l = (rgba[d] + rgba[d + 1] + rgba[d + 2]) / 3, k = 0.62 * Math.min(1, Math.max(0, (l - 62) / 26));
      for (let c = 0; c < 3; c++) rgba[d + c] = Math.round(rgba[d + c] * (1 - k) + TEAL[c] * k);
    }
    rgba[d + 3] = 255;
  }
  writePng(join(here, 'raw', `${id}.png`), { w: C * 2, h: C * 2, rgba });
});
