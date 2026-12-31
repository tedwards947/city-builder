// Four more level 3 homes for the whole city (owner 2026-12-30: "great new assets to add to our repertoire"), into raw/ for
// cutout.mjs.   node art/clay-set/four-homes.mjs
//   res-3-k  red brick with cream bands: res-3-j with its stone and bands recoloured, windows untouched
//   res-3-l  white with coloured balconies: res-3-h, only the balconies' fronts coloured
//   res-3-m  a blue house and a yellow one side by side \ from the paid sheet raw-feels/homes-sheet.png,
//   res-3-n  a big white house with a porch             / on res-3-b's lawn and shade
import { execFileSync } from 'node:child_process';
import { readFileSync } from 'node:fs';
import { tmpdir } from 'node:os';
import { dirname, join } from 'node:path';
import { fileURLToPath } from 'node:url';
import { writePng } from './png.mjs';

const here = dirname(fileURLToPath(import.meta.url)), S = 1024;
/** A square picture's pixels as rgb floats, `n` px a side. */
function load(file) {
  const bmp = join(tmpdir(), `homes-${process.pid}.bmp`);
  execFileSync('sips', ['-s', 'format', 'bmp', join(here, file), '--out', bmp], { stdio: 'ignore' });
  const b = readFileSync(bmp), off = b.readUInt32LE(10), n = b.readInt32LE(18), hh = b.readInt32LE(22), k = b.readUInt16LE(28) / 8, stride = Math.ceil(n * k / 4) * 4, px = new Float32Array(n * n * 3);
  for (let y = 0; y < n; y++) for (let x = 0; x < n; x++) { const o = off + (hh > 0 ? n - 1 - y : y) * stride + x * k, d = (y * n + x) * 3; px[d] = b[o + 2]; px[d + 1] = b[o + 1]; px[d + 2] = b[o]; }
  return { n, px };
}
const ramp = (v, a, b) => { const t = Math.min(1, Math.max(0, (v - a) / (b - a))); return t * t * (3 - 2 * t); };
const save = (id, px) => { const rgba = new Uint8Array(S * S * 4); for (let i = 0; i < S * S; i++) { for (let k = 0; k < 3; k++) rgba[i * 4 + k] = Math.max(0, Math.min(255, Math.round(px[i * 3 + k]))); rgba[i * 4 + 3] = 255; } writePng(join(here, 'raw', `${id}.png`), { w: S, h: S, rgba }); };
/** Passes each pixel of a box through fix(rgb, x, y, light 0 to 1). */
const each = (px, x0, y0, x1, y1, fix) => { const c = [0, 0, 0]; for (let y = y0; y < y1; y++) for (let x = x0; x < x1; x++) { const d = (y * S + x) * 3; for (let k = 0; k < 3; k++) c[k] = px[d + k]; fix(c, x, y, (c[0] * 0.3 + c[1] * 0.59 + c[2] * 0.11) / 255); px.set(c, d); } };
const mix = (c, to, w) => { for (let k = 0; k < 3; k++) c[k] += (to[k] - c[k]) * w; };

{ // Brick
  const { px } = load('raw/res-3-j.png');
  each(px, 298, 268, 728, 716, (c, x, y, l) => {
    if (x > 464 && x < 562 && y > 606) return;                                   // the porch
    const [r, g, b] = c, red = ramp(r - g, 45, 75) * ramp(110 - b, 0, 25), stone = ramp(r - b, y > 600 ? 6 : 16, y > 600 ? 20 : 34) * (1 - red) * ramp(g / r, 0.6, 0.72) * (1 - ramp(g - r, 14, 26));
    const slab = y > 280 && y < 326 ? ramp(l, 0.8, 0.86) : 0;                    // the bays' bright tops stay
    mix(c, [l * 238, l * 104, l * 82], stone * (1 - slab));
    if (red) { const t = Math.min(1, l * 1.9 + 0.12); mix(c, [t * 246, t * 232, t * 208], red); }
  });
  save('res-3-k', px);
}
{ // White, with coloured balconies
  const { px } = load('raw/res-3-h.png'), C = [[232, 92, 74], [66, 176, 112], [62, 134, 222], [244, 150, 52], [146, 104, 214], [232, 92, 146], [44, 178, 180], [246, 190, 50]];
  each(px, 318, 60, 706, 720, (c, x, y, l) => {
    const [r, g, b] = c; if ((g > r * 1.12 && g > b * 1.12) || Math.min(r, b) - g > 45) return;   // lawn, and the magenta
    const wood = ramp(r - b, 26, 44), t = Math.min(1, l * 1.32 + 0.02); mix(c, [t * 250, t * 248, t * 244], (1 - wood) * ramp(l, 0.3, 0.45));
  });
  [[368, 410], [446, 489], [525, 568], [603, 647]].forEach(([y0, y1], j) => [[345, 458], [567, 680]].forEach(([x0, x1], i) =>
    each(px, x0, y0, x1, y1, (c, x, y, l) => { const t = Math.min(1.1, l * 1.16); mix(c, C[j * 2 + i].map((v) => v * t), ramp(l, 0.4, 0.55)); })));
  save('res-3-l', px);
}
{ // The two from the sheet
  const sheet = load('raw-feels/homes-sheet.png'), lawn = load('raw/res-3-b.png').px, half = sheet.n / 2;
  const at = (q, x, y, k) => sheet.px[((Math.min(half - 3, Math.max(2, y)) + (q >> 1) * half) * sheet.n + Math.min(half - 3, Math.max(2, x)) + (q % 2) * half) * 3 + k];
  [['res-3-m', 2], ['res-3-n', 3]].forEach(([id, q]) => {
    const px = new Float32Array(S * S * 3), solid = new Uint8Array(S * S).fill(1), stack = [];
    for (let y = 0; y < S; y++) for (let x = 0; x < S; x++) { const u = (x - 0.5) / 2, v = (y - 0.5) / 2, a = Math.floor(u), b = Math.floor(v), fx = u - a, fy = v - b; for (let k = 0; k < 3; k++) px[(y * S + x) * 3 + k] = (at(q, a, b, k) * (1 - fx) + at(q, a + 1, b, k) * fx) * (1 - fy) + (at(q, a, b + 1, k) * (1 - fx) + at(q, a + 1, b + 1, k) * fx) * fy; }
    if (id === 'res-3-n') {   // no sign on an ordinary house: wall there, and a window like its others
      const wall = [0, 1, 2].map((k) => px[(436 * S + 372) * 3 + k]);
      for (let y = 428; y < 518; y++) for (let x = 394; x < 632; x++) { const d = (y * S + x) * 3, e = 1 - 0.18 * ramp(446 - y, 0, 18); px.set(wall.map((v) => v * e), d); }
      for (const to of [432, 528]) for (let y = 0; y < 76; y++) for (let x = 0; x < 64; x++) { const s = ((474 + y) * S + 288 + (x < 32 ? x : 63 - x)) * 3, d = ((438 + y) * S + to + x) * 3; for (let k = 0; k < 3; k++) px[d + k] = px[s + k]; }
    }
    const open = (i) => { const r = px[i * 3], g = px[i * 3 + 1], b = px[i * 3 + 2]; return (g > r * 1.17 && g > b * 1.22) || Math.min(r, b) - g > 40; };
    const push = (i) => { if (solid[i] && open(i)) { solid[i] = 0; stack.push(i); } };
    for (let k = 0; k < S; k++) { push(k); push(k * S); push(k * S + S - 1); } for (let x = 200; x < 820; x++) push(830 * S + x);
    while (stack.length) { const i = stack.pop(), x = i % S; if (x) push(i - 1); if (x < S - 1) push(i + 1); if (i >= S) push(i - S); if (i < S * (S - 1)) push(i + S); }
    const out = lawn.slice();
    for (let y = 0; y < S; y++) for (let x = 290; x < 740; x++) { const m = (x - 290) % 260, s = (y * S + 130 + (m < 130 ? m : 260 - m)) * 3, d = (y * S + x) * 3; for (let k = 0; k < 3; k++) out[d + k] = lawn[s + k]; }
    // Shade right of the building, as on the lawn beyond it.
    for (let y = 470; y < 730; y++) for (let x = 600; x < 740; x++) { const s = (y * S + 742) * 3, d = (y * S + x) * 3; for (let k = 0; k < 3; k++) out[d + k] = lawn[s + k]; }
    for (let y = 30; y < 790; y++) for (let x = 230; x < (id === 'res-3-m' ? 756 : 830); x++) { const i = y * S + x; if (solid[i] && solid[i - 3] && solid[i + 3] && solid[i - 3 * S] && solid[i + 3 * S]) for (let k = 0; k < 3; k++) out[i * 3 + k] = px[i * 3 + k]; }
    save(id, out);
  });
}

// College town: three dorms and a fraternity house (paid sheet raw-feels/dorm-sheet.png, 2026-12-30). Painted about 80 wide
// where the buildings beside them are about 50, so each is put together at that width, never stretched: whole columns of
// windows left out, and a plain row of a flat roof repeated to make it deeper. Pieces are [from, to] in sprite px of cell q.
{
  const sheet = load('raw-feels/dorm-sheet.png'), lawn = load('raw/res-3-b.png').px, half = sheet.n / 2, U = 8;
  const at = (q, x, y, k) => sheet.px[((Math.min(half - 3, Math.max(2, y)) + (q >> 1) * half) * sheet.n + Math.min(half - 3, Math.max(2, x)) + (q % 2) * half) * 3 + k];
  const times = (n, r) => Array.from({ length: n }, () => r), long = (list) => list.reduce((n, [a, b]) => n + b - a, 0);
  /** `seeds`: lawn seen through the building. `layers`: { x, y, rows, cols } from the back, (x, y) the top left on the lot; `scale` for a whole one. */
  const lot = (id, q, seeds, right, layers) => {
    const px = new Float32Array(S * S * 3), solid = new Uint8Array(S * S).fill(1), stack = [];
    for (let y = 0; y < S; y++) for (let x = 0; x < S; x++) { const u = (x - 0.5) / 2, v = (y - 0.5) / 2, a = Math.floor(u), b = Math.floor(v), fx = u - a, fy = v - b; for (let k = 0; k < 3; k++) px[(y * S + x) * 3 + k] = (at(q, a, b, k) * (1 - fx) + at(q, a + 1, b, k) * fx) * (1 - fy) + (at(q, a, b + 1, k) * (1 - fx) + at(q, a + 1, b + 1, k) * fx) * fy; }
    const open = (i) => { const r = px[i * 3], g = px[i * 3 + 1], b = px[i * 3 + 2]; return (g > r * 1.17 && g > b * 1.22) || Math.min(r, b) - g > 45; };
    const push = (i) => { if (solid[i] && open(i)) { solid[i] = 0; stack.push(i); } };
    for (let k = 0; k < S; k++) { push(k); push(k * S); push(k * S + S - 1); }
    for (const [x, y] of seeds) push(Math.round(y * U) * S + Math.round(x * U));
    for (let x = 14 * U; x < 112 * U; x++) push(Math.round(104.5 * U) * S + x);
    while (stack.length) { const i = stack.pop(), x = i % S; if (x) push(i - 1); if (x < S - 1) push(i + 1); if (i >= S) push(i - S); if (i < S * (S - 1)) push(i + S); }
    // The bridge came with the backdrop showing through: plain blue glass in a grey frame, two rows of panes.
    if (q === 2) each(px, 443, 282, 581, 392, (c, x, y) => { const v = y < 290 || y > 384 || Math.abs(y - 326) < 5, u = Math.abs((x - 443) % 34 - 17) > 14; mix(c, v ? [122, 126, 134] : u ? [84, 100, 122] : y < 326 ? [172, 208, 226] : [128, 172, 202], 1); });
    // A tree stood before the porch's left column: the right end of the porch, mirrored, and the floor beside it.
    if (q === 3) { const was = px.slice(); for (let y = 638; y < 752; y++) for (let x = 264; x < 362; x++) { const f = x < 326 ? 1018 - x : x + 50; for (let k = 0; k < 3; k++) px[(y * S + x) * 3 + k] = was[(y * S + f) * 3 + k]; } }
    const out = lawn.slice();
    for (let y = 0; y < S; y++) for (let x = 290; x < 740; x++) { const m = (x - 290) % 260, s = (y * S + 130 + (m < 130 ? m : 260 - m)) * 3, d = (y * S + x) * 3; for (let k = 0; k < 3; k++) out[d + k] = lawn[s + k]; }
    for (let y = 150; y < 730; y++) for (let x = Math.round((right - 3) * U); x < 740; x++) { const s = (y * S + 742) * 3, d = (y * S + x) * 3; for (let k = 0; k < 3; k++) out[d + k] = lawn[s + k]; }
    const kept = (i) => solid[i] && solid[i - 2] && solid[i + 2] && solid[i - 2 * S] && solid[i + 2 * S];
    for (const { x: X, y: Y, rows, cols, scale = 1 } of layers) {
      const find = (list, v) => { for (const [a, b] of list) { if (v < b - a) return a + v; v -= b - a; } return -1; };
      for (let y = Math.max(0, Math.round(Y * U)); y < (Y + long(rows) * scale) * U; y++) for (let x = Math.round(X * U); x < (X + long(cols) * scale) * U; x++) {
        const n = scale < 1 ? 2 : 1, sum = [0, 0, 0]; let w = 0;
        for (let j = 0; j < n; j++) for (let i = 0; i < n; i++) {
          const u = find(cols, ((x + i / n) / U - X) / scale), v = find(rows, ((y + j / n) / U - Y) / scale), s = Math.round(v * U) * S + Math.round(u * U);
          if (u >= 0 && v >= 0 && kept(s)) { w++; for (let k = 0; k < 3; k++) sum[k] += px[s * 3 + k]; }
        }
        if (w) { const d = (y * S + x) * 3; for (let k = 0; k < 3; k++) out[d + k] = (sum[k] + out[d + k] * (n * n - w)) / (n * n); }
      }
    }
    save(id, out);
  };
  { // The brick hall: six columns of windows of its ten, five floors of six.
    const cols = [[21.5, 40.2], [55.2, 72], [87, 106]], x = 36;
    lot('res-3-dorm', 0, [], x + 54.5, [
      { x: x + 21, y: 95, rows: [[95, 105.6]], cols: [[57.5, 69.6]] },
      { x, y: 11.3, rows: [[12.7, 20], ...times(9, [20, 20.8]), [20, 69.9], [77.4, 91.3]], cols }, { x: x + 18.7, y: 91, rows: [[91.2, 96.9]], cols: [[55.2, 72]] }]);
  }
  { // The modern hall: four colours of panels, the common room's glass front.
    const x = 38, y = 8, deep = 4;
    lot('res-3-dorm-b', 1, [], x + 51.2, [
      { x: x + 25.7, y: 91.5, rows: [[91.5, 105.6]], cols: [[58.5, 68.6]] },
      { x: x + 34, y: 92, rows: [[92.6, 104]], cols: [[75.5, 102]] },
      { x, y: 9.8 - deep * 0.8, rows: [[9.8, 19], ...times(deep, [19, 19.8]), [19, 32.8]], cols: [[27, 46.2], [69, 101]] },
      { x, y: 32.8, rows: [[32.8, 77.2]], cols: [[27, 53.4], [76.2, 101]] },
      { x, y: 77.2, rows: [[77.2, 91.6]], cols: [[27, 50.8], [56.6, 70.4], [69, 74.2], [53.2, 58], [97.4, 101]] }]);
  }
  { // The twin halls, closer together.
    const x = 32, between = [[55.3, 62], [66.4, 72.7]], brick = [[26.3, 35.2], [37, 45], [46.6, 55.3]], pale = [[72.7, 81.9], [83.2, 91.4], [93, 102]], a = long(brick), b = a + long(between);
    lot('res-3-dorm-c', 2, [[64, 55], [59, 86], [70, 86]], x + b + long(pale), [
      { x: x + a, y: 34, rows: [[34, 90]], cols: between }, { x: x + a + 3.5, y: 74.5, rows: [[74.5, 105.4]], cols: [[61.4, 67.4]] },
      { x: x + 0.4, y: 90, rows: [[90, 102.6]], cols: [[28, 54.6]] }, { x: x + b + 0.4, y: 90, rows: [[90, 102.6]], cols: [[74, 101]] },
      ...[[0, brick], [b, pale]].map(([dx, cols]) => ({ x: x + dx, y: 8, rows: [[12.6, 21], ...times(6, [21, 21.8]), [21, 90.2]], cols }))]);
  }
  // The fraternity house: its middle, columns and all, a tenth smaller so it stands no taller than a hall of five floors.
  lot('res-3-greek', 3, [], 92, [
    { x: 58, y: 91, rows: [[93, 105.6]], cols: [[57, 71]], scale: 0.9 }, { x: 36, y: 97, rows: [[97.6, 103.6]], cols: [[36.8, 45]] },
    { x: 36.6, y: 14.4, rows: [[5.8, 93]], cols: [[33.9, 93.4]], scale: 0.9 }]);
}
