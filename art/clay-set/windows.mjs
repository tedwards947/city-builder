// Finds the window glass in every building sprite and writes src/render/clay/windowData.ts, for lit windows at night.
//   node art/clay-set/windows.mjs      then look at art/clay-set/windows.html on the dev server
//
// Glass is dark blue in most of the clay art; `-wealthy` designs also have panes painted lit. windowFixes.mjs holds what
// colour alone cannot tell: where a roof ends (skylights, pools and solar panels are blue too), other colours of glass, and
// the towers' windows, measured by eye.
// A pane is kept as a few rectangles in sprite pixels; a wide sheet of glass is cut into window-sized cells, so part of a
// front can be lit.
import { readFileSync, writeFileSync } from 'node:fs';
import { inflateSync } from 'node:zlib';
import { fileURLToPath } from 'node:url';
import { FIX, SKIP } from './windowFixes.mjs';

const root = new URL('../../', import.meta.url), at = (p) => fileURLToPath(new URL(p, root));
const META = JSON.parse(readFileSync(at('src/render/clay/claySpriteData.ts'), 'utf8').replace(/^[\s\S]*?ClaySpriteMeta> = /, '').replace(/;\s*$/, ''));

function readPng(path) {
  const b = readFileSync(path); let p = 8, w = 0, h = 0, type = 0, depth = 8, pal = null, tr = null; const parts = [];
  while (p < b.length) {
    const n = b.readUInt32BE(p), t = b.toString('latin1', p + 4, p + 8), d = b.subarray(p + 8, p + 8 + n); p += n + 12;
    if (t === 'IHDR') { w = d.readUInt32BE(0); h = d.readUInt32BE(4); depth = d[8]; type = d[9]; } else if (t === 'PLTE') pal = d; else if (t === 'tRNS') tr = d; else if (t === 'IDAT') parts.push(d);
  }
  if (depth !== 8) throw new Error(`${path}: ${depth}-bit`);
  const bpp = { 3: 1, 6: 4, 2: 3 }[type], s = w * bpp, raw = inflateSync(Buffer.concat(parts)), px = Buffer.alloc(s * h), out = new Uint8Array(w * h * 4);
  for (let y = 0; y < h; y++) for (let x = 0; x < s; x++) {
    const f = raw[y * (s + 1)], v = raw[y * (s + 1) + 1 + x], a = x >= bpp ? px[y * s + x - bpp] : 0, u = y ? px[(y - 1) * s + x] : 0, c = y && x >= bpp ? px[(y - 1) * s + x - bpp] : 0;
    const q = a + u - c, pa = Math.abs(q - a), pb = Math.abs(q - u), pc = Math.abs(q - c);
    px[y * s + x] = v + (f === 1 ? a : f === 2 ? u : f === 3 ? (a + u) >> 1 : f === 4 ? (pa <= pb && pa <= pc ? a : pb <= pc ? u : c) : 0);
  }
  for (let i = 0; i < w * h; i++) {
    if (type === 3) { const k = px[i]; out[i * 4] = pal[k * 3]; out[i * 4 + 1] = pal[k * 3 + 1]; out[i * 4 + 2] = pal[k * 3 + 2]; out[i * 4 + 3] = tr && k < tr.length ? tr[k] : 255; }
    else for (let j = 0; j < 4; j++) out[i * 4 + j] = j < bpp ? px[i * bpp + j] : 255;
  }
  return { w, h, rgba: out };
}

/** What counts as glass: (r, g, b, light). Plain blue, unless a box in windowFixes.mjs names another. */
const KINDS = {
  glass: (r, g, b, l) => b > r + 12 && g > r + 3 && l < 118 && b > g - 6,
  teal: (r, g, b, l) => b > r + 8 && g > r + 5 && l < 135,
  /** Grey or blue glass in a brick wall. */
  cool: (r, g, b, l) => b > r - 5 && g < b + 14 && l < 125 && l > 30,
  grey: (r, g, b, l) => b > r - 12 && l < 125,
  /** A dark opening, not a leaf. */
  dark: (r, g, b, l) => l < 72 && g <= Math.max(r, b) + 8,
  pale: (r, g, b, l) => b > r + 2 && l > 55,
  /** Glass painted lit. */
  lit: (r, g, b) => r > 225 && g > 165 && b < 170 && r - b > 70,
  /** The same, dimmer: a lit room behind a balcony. */
  ember: (r, g, b) => r > 135 && g > 80 && b < 115 && r - b > 50 && r > g + 15,
  amber: (r, g, b) => r > 165 && g > 95 && b < 125 && r - b > 85,
};
const inBox = (boxes, x, y) => boxes?.some(([a, b, c, d]) => x >= a && y >= b && x <= c && y <= d);

/** The panes of one sprite: lists of [x, y, w, h], in sprite pixels. */
function panesOf(id) {
  const m = META[id], { w, h, rgba } = readPng(at(`public/sprites/clay/${id}.png`)), fix = FIX.filter(([q]) => q.test(id)).reduce((a, [, f]) => ({ ...a, ...f }), {});
  const wide = m.right - m.left + 1, on = new Uint8Array(w * h), panes = [];
  for (const [x, y, cols, rows, dx, dy, pw, ph] of fix.grid ?? []) for (let j = 0; j < rows; j++) for (let i = 0; i < cols; i++) panes.push([[Math.round(x + i * dx), Math.round(y + j * dy), Math.round(pw), Math.round(ph)]]);
  for (const [x, y, w, h] of fix.arches ?? []) panes.push([[x, y + 9, w, h - 9], ...Array.from({ length: 9 }, (_, k) => { const n = Math.round(w / 2 * (1 - Math.sqrt(1 - ((8.5 - k) / 9.5) ** 2))); return [x + n, y + k, w - 2 * n, 1]; })]);
  if (fix.fins) { const [x, y, pitch, per, n, rows, dy, pw, ph] = fix.fins; for (let j = 0; j < rows; j++) for (let i = 0; i < n; i++) panes.push(Array.from({ length: per }, (_, k) => [Math.round(x + (i * per + k) * pitch), Math.round(y + j * dy), pw, ph])); }
  if (fix.grid && !fix.only) return panes;
  const whole = [Math.ceil(fix.x?.[0] ?? m.left + wide * 0.04), Math.max(0, fix.top ?? 0), Math.floor(fix.x?.[1] ?? m.right - wide * 0.04), Math.min(h - 1, fix.floor ?? m.bottom - 17)];
  for (const [x0, y0, x1, y1, kind = 'glass'] of fix.only ?? [whole]) for (let y = y0; y <= y1; y++) for (let x = x0; x <= x1; x++) {
    const k = (y * w + x) * 4, r = rgba[k], g = rgba[k + 1], b = rgba[k + 2], l = r * 0.3 + g * 0.59 + b * 0.11;
    if (rgba[k + 3] >= 200 && !inBox(fix.out, x, y) && (KINDS[kind](r, g, b, l) || (/wealthy/.test(id) && KINDS.lit(r, g, b)))) on[y * w + x] = 1;
  }
  const [cw, ch] = fix.cell ?? [9, 7];
  for (let i = 0; i < on.length; i++) if (on[i] === 1) {
    const st = [i], px = []; on[i] = 2; let a = 1e9, b = 1e9, c = 0, d = 0;
    while (st.length) { const j = st.pop(), x = j % w, y = (j - x) / w; px.push([x, y]); a = Math.min(a, x); c = Math.max(c, x); b = Math.min(b, y); d = Math.max(d, y); for (const [p, q] of [[1, 0], [-1, 0], [0, 1], [0, -1]]) { const nx = x + p, ny = y + q; if (nx >= 0 && ny >= 0 && nx < w && ny < h && on[ny * w + nx] === 1) { on[ny * w + nx] = 2; st.push(ny * w + nx); } } }
    if (px.length < 5 || ((c - a < 1 || d - b < 1) && px.length < 8) || (c - a < 3 && d - b > 8 && !fix.slots)) continue; // (a tall sliver is a shaded wall edge)
    // A big sheet of glass becomes window-sized cells.
    const nx = Math.max(1, Math.round((c - a + 1) / cw)), ny = Math.max(1, Math.round((d - b + 1) / ch)), cells = new Map();
    for (const [x, y] of px) { const k = Math.floor((x - a) * nx / (c - a + 1)) + Math.floor((y - b) * ny / (d - b + 1)) * 999; (cells.get(k) ?? cells.set(k, []).get(k)).push([x, y]); }
    for (const q of cells.values()) if (q.length >= 4) panes.push(rects(q));
  }
  return panes;
}
/** Covers a set of pixels with rectangles: the longest run, grown down while it fits, at most three times: the rest is crumbs. */
function rects(px) {
  const left = new Set(px.map(([x, y]) => y * 4096 + x)), out = [];
  while (left.size && out.length < 3) {
    let best = [0, 0, 0, 0];
    for (const k of left) { const x = k % 4096, y = (k - x) / 4096; let W = 0; while (left.has(k + W)) W++; let H = 1; for (;; H++) { let ok = true; for (let i = 0; i < W && ok; i++) ok = left.has(k + H * 4096 + i); if (!ok) break; } if (W * H > best[2] * best[3]) best = [x, y, W, H]; }
    if (best[2] * best[3] < 4 && out.length) break;
    out.push(best); for (let j = 0; j < best[3]; j++) for (let i = 0; i < best[2]; i++) left.delete((best[1] + j) * 4096 + best[0] + i);
  }
  return out;
}

const all = {}, none = [];
for (const id of Object.keys(META)) { if (SKIP.test(id)) continue; const p = panesOf(id); if (p.length) all[id] = p; else none.push(id); }
// Per sprite, base64 of 32-bit numbers, one a rectangle: x (10 bits), y (10), w - 1 (5), h - 1 (6), and 1 if it belongs to
// the pane before it.
const word = ([x, y, w, h], i) => ((x << 22) | (y << 12) | (Math.min(31, w - 1) << 7) | (Math.min(63, h - 1) << 1) | (i ? 1 : 0)) >>> 0;
const pack = (panes) => { const n = panes.flatMap((p) => p.map(word)), b = Buffer.alloc(n.length * 4); n.forEach((v, i) => b.writeUInt32LE(v, i * 4)); return b.toString('base64'); };
const tall = Object.keys(all).filter((id) => all[id].some((p) => p.some(([x, y]) => x > 1023 || y > 1023))); if (tall.length) throw new Error(`too big to pack: ${tall}`);
const lines = Object.entries(all).map(([id, p]) => `  '${id}': '${pack(p)}',`);
writeFileSync(at('src/render/clay/windowData.ts'), `// Generated by art/clay-set/windows.mjs. Do not edit by hand (hand measurements: art/clay-set/windowFixes.mjs).\n// The window panes of each building sprite: base64 of 32-bit little-endian numbers, one a rectangle in sprite pixels:\n// x (10 bits), y (10), w - 1 (5), h - 1 (6), and 1 if it belongs to the pane before it.\nexport const WINDOW_DATA: Record<string, string> = {\n${lines.join('\n')}\n};\n`);
// Each sprite's skyline: the highest solid row in each of 16 columns, for what a building hides behind it.
const skyline = (id) => { const { w, h, rgba } = readPng(at(`public/sprites/clay/${id}.png`)), out = Buffer.alloc(16, 255); for (let c = 0; c < 16; c++) { const a = Math.floor(c * w / 16), b = Math.floor((c + 1) * w / 16); for (let y = 0; y < h; y++) { let n = 0; for (let x = a; x < b; x++) if (rgba[(y * w + x) * 4 + 3] > 200) n++; if (n * 3 >= b - a) { out[c] = Math.min(254, Math.round(y / h * 254)); break; } } } return out.toString('base64'); };
writeFileSync(at('src/render/clay/skylineData.ts'), `// Generated by art/clay-set/windows.mjs. Do not edit by hand.\n// The highest solid row of each building sprite in 16 columns: base64 of bytes, 0 to 254 of the sprite's height, 255 for an empty column.\nexport const SKYLINE_DATA: Record<string, string> = {\n${Object.keys(META).map((id) => `  '${id}': '${skyline(id)}',`).join('\n')}\n};\n`);
console.log(`${Object.keys(all).length} designs, ${Object.values(all).reduce((a, p) => a + p.length, 0)} panes, ${Object.values(all).reduce((a, p) => a + p.flat().length, 0)} rectangles, ${(lines.join('').length / 1024).toFixed(0)} KB. No windows found: ${none.join(', ') || 'none'}`);
