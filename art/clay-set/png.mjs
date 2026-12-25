// Writes PNGs with no dependencies: truecolour, and the 256-colour palette PNGs the game loads. Used by cutout.mjs and fair/build.mjs.
import { writeFileSync } from 'node:fs';
import { deflateSync } from 'node:zlib';

const CRC = (() => { const t = new Int32Array(256); for (let n = 0; n < 256; n++) { let c = n; for (let k = 0; k < 8; k++) c = c & 1 ? 0xedb88320 ^ (c >>> 1) : c >>> 1; t[n] = c; } return t; })();
function crc32(buf) { let c = -1; for (const x of buf) c = CRC[(c ^ x) & 255] ^ (c >>> 8); return (c ^ -1) >>> 0; }
function chunk(type, data) {
  const len = Buffer.alloc(4); len.writeUInt32BE(data.length);
  const td = Buffer.concat([Buffer.from(type), data]);
  const crc = Buffer.alloc(4); crc.writeUInt32BE(crc32(td));
  return Buffer.concat([len, td, crc]);
}
export function writePng(path, { w, h, rgba }) {
  // Per row, try the five PNG filters and keep the one with the smallest
  // residuals: same pixels, noticeably smaller files than unfiltered rows.
  const s = w * 4, raw = Buffer.alloc((s + 1) * h), cand = Buffer.alloc(s);
  let prev = new Uint8Array(s);
  for (let y = 0; y < h; y++) {
    const row = rgba.subarray(y * s, (y + 1) * s);
    let bestSum = Infinity;
    for (let t = 0; t < 5; t++) {
      let sum = 0;
      for (let i = 0; i < s; i++) {
        const a = i >= 4 ? row[i - 4] : 0, b = prev[i], c = i >= 4 ? prev[i - 4] : 0;
        let p = 0;
        if (t === 1) p = a; else if (t === 2) p = b; else if (t === 3) p = (a + b) >> 1;
        else if (t === 4) { const q = a + b - c, pa = Math.abs(q - a), pb = Math.abs(q - b), pc = Math.abs(q - c); p = pa <= pb && pa <= pc ? a : pb <= pc ? b : c; }
        const v = (row[i] - p) & 255;
        cand[i] = v; sum += v < 128 ? v : 256 - v;
      }
      if (sum < bestSum) { bestSum = sum; raw[y * (s + 1)] = t; cand.copy(raw, y * (s + 1) + 1); }
    }
    prev = row;
  }
  const ihdr = Buffer.alloc(13); ihdr.writeUInt32BE(w, 0); ihdr.writeUInt32BE(h, 4); ihdr[8] = 8; ihdr[9] = 6;
  writeFileSync(path, Buffer.concat([
    Buffer.from([137, 80, 78, 71, 13, 10, 26, 10]),
    chunk('IHDR', ihdr), chunk('IDAT', deflateSync(raw, { level: 9 })), chunk('IEND', Buffer.alloc(0)),
  ]));
}

// ── Palette PNG (game sprites) ──────────────────────────────────────────────
// 256 RGBA colours per sprite: about half the bytes of truecolour, and at
// 128px the difference is not visible. Median cut, then a few k-means passes.
function quantize({ w, h, rgba }, maxColours = 255) {
  const n = w * h;
  const idx = [];
  for (let i = 0; i < n; i++) if (rgba[i * 4 + 3] > 0) idx.push(i);
  // Median cut over the opaque-ish pixels (index 0 is reserved for transparent).
  let boxes = [idx];
  const range = (box) => {
    let best = 0, bestC = 0;
    for (let c = 0; c < 4; c++) {
      let lo = 255, hi = 0;
      for (const i of box) { const v = rgba[i * 4 + c]; if (v < lo) lo = v; if (v > hi) hi = v; }
      // Alpha differences matter more at the edges than a colour step does.
      const r = (hi - lo) * (c === 3 ? 1.5 : 1);
      if (r > best) { best = r; bestC = c; }
    }
    return [best * Math.sqrt(box.length), bestC];
  };
  while (boxes.length < maxColours) {
    let pick = -1, score = 0, ch = 0;
    boxes.forEach((b, k) => { if (b.length < 2) return; const [s, c] = range(b); if (s > score) { score = s; pick = k; ch = c; } });
    if (pick < 0) break;
    const box = boxes[pick].sort((a, b) => rgba[a * 4 + ch] - rgba[b * 4 + ch]);
    const mid = box.length >> 1;
    boxes.splice(pick, 1, box.slice(0, mid), box.slice(mid));
  }
  let pal = boxes.map((box) => {
    const s = [0, 0, 0, 0];
    for (const i of box) for (let c = 0; c < 4; c++) s[c] += rgba[i * 4 + c];
    return s.map((v) => v / Math.max(1, box.length));
  });
  const out = new Uint8Array(n); // 0 = transparent
  const nearest = (i) => {
    let best = 0, bd = Infinity;
    const r = rgba[i * 4], g = rgba[i * 4 + 1], b = rgba[i * 4 + 2], a = rgba[i * 4 + 3];
    for (let k = 0; k < pal.length; k++) {
      const p = pal[k], d = (p[0] - r) ** 2 + (p[1] - g) ** 2 + (p[2] - b) ** 2 + 2 * (p[3] - a) ** 2;
      if (d < bd) { bd = d; best = k; }
    }
    return best;
  };
  for (let pass = 0; pass < 4; pass++) {
    const sum = pal.map(() => [0, 0, 0, 0, 0]);
    for (const i of idx) { const k = nearest(i); out[i] = k + 1; const s = sum[k]; for (let c = 0; c < 4; c++) s[c] += rgba[i * 4 + c]; s[4]++; }
    if (pass < 3) pal = pal.map((p, k) => (sum[k][4] ? sum[k].slice(0, 4).map((v) => v / sum[k][4]) : p));
  }
  return { w, h, indices: out, palette: [[0, 0, 0, 0], ...pal.map((p) => p.map(Math.round))] };
}
export function writePalettePng(path, img) {
  const { w, h, indices, palette } = quantize(img);
  const raw = Buffer.alloc((w + 1) * h); // filter 0: indexed rows compress best unfiltered
  for (let y = 0; y < h; y++) Buffer.from(indices.buffer, y * w, w).copy(raw, y * (w + 1) + 1);
  const ihdr = Buffer.alloc(13); ihdr.writeUInt32BE(w, 0); ihdr.writeUInt32BE(h, 4); ihdr[8] = 8; ihdr[9] = 3;
  writeFileSync(path, Buffer.concat([
    Buffer.from([137, 80, 78, 71, 13, 10, 26, 10]),
    chunk('IHDR', ihdr),
    chunk('PLTE', Buffer.from(palette.flatMap((p) => [p[0], p[1], p[2]]))),
    chunk('tRNS', Buffer.from(palette.map((p) => p[3]))),
    chunk('IDAT', deflateSync(raw, { level: 9 })), chunk('IEND', Buffer.alloc(0)),
  ]));
}
