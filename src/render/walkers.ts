// People out and about: walking the pavements round the blocks, and crossing at the zebras while the cars wait. Like the
// traffic, nobody makes a journey: each loop of pavement carries evenly spread places along it, and a place shows someone
// where the street under it is busy enough. All of it follows from the clock and the map.

import { noteMotion, MOTION_FPS } from './frameReport';
import { CROSS_SPEED, CYCLE, zebraTurn, type Pavements, type Stretch, type Zebra } from './pavements';
import { ROAD_WIDTH } from './clay/roads';
import { hash01 } from './waterMap';

type Ctx = CanvasRenderingContext2D;
/** Tile size (px) from which people show, and where they are all there. */
const FROM = 22, FULL = 32;
export const walkersShow = (ts: number): boolean => ts > FROM;
/** A person's height in tiles, as on race day. */
const H = 0.125;
const SPACING = 0.15;
/** The share of places filled on the busiest pavement: about four people a tile. */
const CROWD = 0.17;
/** Two ways along each pavement, two paces each; `off` keeps those passing apart, in tiles towards the buildings. */
const LANES = [{ v: 0.085, off: 0.022 }, { v: -0.078, off: -0.016 }, { v: 0.062, off: 0.006 }, { v: -0.102, off: -0.03 }] as const;

const SKIN = ['#f0c6a2', '#e0a981', '#c08a5e', '#8c5f42', '#6b452f'], HAIR = ['#2b211c', '#5a3a24', '#8a5a2c', '#c89a4c', '#9a9793', '#a5482b'];
const TOP = ['#c9503f', '#3f6fae', '#e0b041', '#4d8f5c', '#efe9dc', '#7a5a9a', '#2f3a4a', '#d98a9e', '#4a9aa0', '#b5713a', '#8a9098', '#263f63'];
const LEGS = ['#2e3a52', '#4a4038', '#26282e', '#7b7262', '#3d5470'];
const LOOKS = 24, STEPS = 4, HEADS = 4, CELL = 2.6;
const SIZES = [24, 48, 96, 160];
const atlases = new Map<number, { canvas: HTMLCanvasElement; cell: number }>();

function atlas(px: number): { canvas: HTMLCanvasElement; cell: number; size: number } {
  const size = SIZES.find((s) => s >= px * 0.8) ?? SIZES[SIZES.length - 1], had = atlases.get(size);
  if (had) return { ...had, size };
  const cell = Math.ceil(size * H * CELL), canvas = document.createElement('canvas');
  canvas.width = cell * LOOKS; canvas.height = cell * HEADS * STEPS;
  const c = canvas.getContext('2d');
  if (c) for (let l = 0; l < LOOKS; l++) for (let h = 0; h < HEADS; h++) for (let s = 0; s < STEPS; s++) {
    c.save(); c.translate((l + 0.5) * cell, (h * STEPS + s + 0.8) * cell); person(c, size * H, l, h, s); c.restore();
  }
  const a = { canvas, cell }; atlases.set(size, a);
  return { ...a, size };
}

/** One person, feet at (0, 0), `h` tall. `head`: 0 east, 1 south, 2 west, 3 north. */
export function person(c: Ctx, h: number, look: number, head: number, step: number): void {
  const pick = <T,>(a: readonly T[], n: number): T => a[Math.floor(hash01(look * 17 + n) * a.length)];
  const skin = pick(SKIN, 1), hair = pick(HAIR, 2), top = TOP[look % TOP.length], legs = pick(LEGS, 4), child = look % 12 === 7, skirt = look % 5 === 2, hat = look % 8 === 3, bag = look % 6 === 1, dog = look === 9 || look === 20, pram = look === 14;
  if (child) h *= 0.72;
  const w = h * 0.36, side = head === 0 || head === 2, f = head === 0 ? 1 : -1, swing = [1, 0, -1, 0][step] * h * 0.13, bob = step % 2 ? 0 : -h * 0.02;
  const round = (x: number, y: number, W: number, B: number, r: number, col: string): void => { c.fillStyle = col; c.beginPath(); c.roundRect(x, y, W, B, r); c.fill(); };
  const ball = (x: number, y: number, r: number, col: string): void => { c.fillStyle = col; c.beginPath(); c.arc(x, y, r, 0, Math.PI * 2); c.fill(); };
  c.fillStyle = 'rgba(28,26,30,0.28)'; c.beginPath(); c.ellipse(h * 0.1, 0, h * 0.27, h * 0.1, 0, 0, Math.PI * 2); c.fill();
  if (dog) {
    const dx = side ? f * h * 0.62 : h * 0.42, coat = look === 9 ? '#b98a52' : '#ede6d8', wag = step % 2 ? h * 0.03 : 0;
    c.fillStyle = 'rgba(28,26,30,0.22)'; c.beginPath(); c.ellipse(dx + h * 0.05, 0, h * 0.2, h * 0.06, 0, 0, Math.PI * 2); c.fill();
    round(dx - h * 0.17, -h * 0.25, h * 0.34, h * 0.15, h * 0.06, coat);
    for (const l of [-0.13, 0.08]) round(dx + h * l + (step % 2 ? h * 0.02 : 0), -h * 0.13, h * 0.055, h * 0.13, 0, coat);
    ball(dx + f * h * 0.2, -h * 0.29, h * 0.09, coat); round(dx - f * h * 0.24 - h * 0.03, -h * 0.34 + wag, h * 0.05, h * 0.14, h * 0.02, coat);
    c.strokeStyle = 'rgba(60,40,30,0.7)'; c.lineWidth = Math.max(0.5, h * 0.025); c.beginPath(); c.moveTo(dx + f * h * 0.12, -h * 0.28); c.quadraticCurveTo(dx * 0.5, -h * 0.18, f * w * 0.4, -h * 0.42); c.stroke();
  }
  // Legs, then the coat, arms and head.
  const lw = w * 0.36;
  if (side) { round(-lw / 2 - swing, -h * 0.4, lw, h * 0.4, lw * 0.3, legs); round(-lw / 2 + swing, -h * 0.4, lw, h * 0.4, lw * 0.3, legs); }
  else { const up = [0.06, 0, 0, 0][step] * h, up2 = [0, 0, 0.06, 0][step] * h; round(-w * 0.4, -h * 0.4, lw, h * 0.4 - up, lw * 0.3, legs); round(w * 0.05, -h * 0.4, lw, h * 0.4 - up2, lw * 0.3, legs); }
  c.translate(0, bob);
  const bw = side ? w * 0.78 : w;
  round(-bw / 2, -h * 0.76, bw, h * (skirt ? 0.5 : 0.42), w * 0.28, top);
  if (skirt) { c.fillStyle = top; c.beginPath(); c.moveTo(-bw * 0.45, -h * 0.5); c.lineTo(bw * 0.45, -h * 0.5); c.lineTo(bw * 0.68, -h * 0.2); c.lineTo(-bw * 0.68, -h * 0.2); c.closePath(); c.fill(); }
  c.fillStyle = 'rgba(20,20,40,0.16)'; c.fillRect(bw * 0.12, -h * 0.72, bw * 0.38, h * 0.36);
  if (side) round(-w * 0.13 - swing * 0.8, -h * 0.7, w * 0.27, h * 0.32, w * 0.12, shade(top));
  else for (const s of [-1, 1]) round(s * w * 0.6 - w * 0.12, -h * 0.71 + (s * swing) * 0.25, w * 0.24, h * 0.32, w * 0.12, shade(top));
  if (bag) round(side ? -f * w * 0.75 - w * 0.2 : w * 0.45, -h * 0.5, w * 0.42, h * 0.2, w * 0.08, look % 2 ? '#a8733c' : '#e8dcc0');
  const r = h * (child ? 0.17 : 0.135), y = -h * 0.86;
  ball(0, y, r, skin);
  if (head === 3) ball(0, y, r * 1.04, hair);
  else { c.fillStyle = hair; c.beginPath(); c.arc(side ? -f * r * 0.12 : 0, y - r * 0.12, r * 1.06, Math.PI * (side && f > 0 ? 0.72 : 1), Math.PI * (side && f < 0 ? 2.28 : 2)); c.closePath(); c.fill(); }
  if (hat) { round(-r * 1.25, y - r * 0.55, r * 2.5, r * 0.3, r * 0.15, '#e6d3a2'); round(-r * 0.8, y - r * 1.25, r * 1.6, r * 0.85, r * 0.35, '#e6d3a2'); }
  if (pram) {
    const x = side ? f * h * 0.62 : 0, py = side ? 0 : head === 1 ? h * 0.12 : -h * 0.05;
    if (side || head === 1) { round(x - h * 0.2, py - h * 0.42, h * 0.4, h * 0.22, h * 0.07, '#33506e'); c.fillStyle = '#486c92'; c.beginPath(); c.arc(x + f * h * 0.04, py - h * 0.42, h * 0.19, Math.PI, Math.PI * 2); c.fill(); for (const q of [-1, 1]) ball(x + q * h * 0.13, py - h * 0.08, h * 0.07, '#26282e'); }
  }
}
const shade = (hex: string): string => '#' + [1, 3, 5].map((k) => Math.round(parseInt(hex.slice(k, k + 2), 16) * 0.86).toString(16).padStart(2, '0')).join('');

interface Seen { x: number; y: number; head: number; look: number; step: number; a: number }
const seen: Seen[] = [];
const add = (x: number, y: number, dx: number, dy: number, look: number, gait: number, a: number): void => {
  seen.push({ x, y, head: Math.abs(dx) >= Math.abs(dy) ? (dx >= 0 ? 0 : 2) : dy > 0 ? 1 : 3, look, step: gait < 0 ? 1 : Math.floor(gait) & 3, a });
};

function along(s: Stretch, loop: number, sec: number): void {
  const n = Math.max(1, Math.floor(loop / SPACING)), gap = loop / n;
  for (let l = 0; l < LANES.length; l++) {
    const { v, off } = LANES[l], shift = v * sec, k0 = Math.floor((s.from - shift) / gap) - 1, k1 = Math.ceil((s.from + s.len - shift) / gap) + 1;
    for (let k = k0; k <= k1; k++) {
      const id = (((k % n) + n) % n) * 4 + l + s.loop * 7919, d = k * gap + (hash01(id + 3) - 0.5) * gap * 0.8 + shift - s.from;
      if (d < 0 || d >= s.len) continue;
      // Someone comes out of a door, or goes in, where a street gets livelier or quieter.
      const a = ((s.busy0 + (s.busy1 - s.busy0) * d / s.len) * CROWD - hash01(id + 9)) * 60;
      if (a <= 0) continue;
      let left = d, q = 2;
      const p = s.pts;
      for (; q < p.length - 2; q += 2) { const e = Math.hypot(p[q] - p[q - 2], p[q + 1] - p[q - 1]); if (left <= e) break; left -= e; }
      const ex = p[q] - p[q - 2], ey = p[q + 1] - p[q - 1], e = Math.hypot(ex, ey) || 1, ux = ex / e, uy = ey / e, w = v > 0 ? 1 : -1;
      add(p[q - 2] + ux * left - uy * off, p[q - 1] + uy * left + ux * off, ux * w, uy * w, Math.floor(hash01(id + 5) * LOOKS), sec * 5.2 * Math.abs(v) / 0.085 + hash01(id) * 4, Math.min(1, a));
    }
  }
}

/** The people at a zebra: they come along the pavement, wait at the kerb, cross together and walk on. */
function crossing(z: Zebra, time: number): void {
  const { since, lap } = zebraTurn(z, time), DX = [0, 1, 0, -1], DY = [-1, 0, 1, 0];
  const half = ROAD_WIDTH[z.cls] / 2 + 0.03, at = z.cls === 1 ? 0.34 : 0.43, WALK = 0.1;
  for (const arm of z.arms) for (const side of [-1, 1]) for (let q = 0; q < 4; q++) {
    // The next turn's people gather while this one is still running.
    for (const next of [0, 1]) {
      const n = z.seed * 131 + (lap + next) * 977 + arm * 41 + side * 13 + q;
      if (hash01(n) > 0.25 + z.busy * 0.6) continue;
      const t = since - next * CYCLE, early = 0.6 + hash01(n + 1) * 5, late = q * 0.12 + hash01(n + 2) * 0.25, far = 0.5 + hash01(n + 3) * 0.5, across = 2 * half / CROSS_SPEED;
      const ax = DX[arm], ay = DY[arm], px = -ay * side, py = ax * side, out = at + (hash01(n + 4) - 0.5) * (z.cls === 1 ? 0.09 : 0.05), wait = half + 0.03 + (q % 2) * 0.03;
      let u = out, v = wait, dx = px * -1, dy = py * -1, gait = -1, a = 1;
      if (t < -early) { const w = -early - t; if (w > far / WALK) continue; u = out + w * WALK; dx = -ax; dy = -ay; gait = time * 5.5 + q; a = Math.min(1, (far - w * WALK) * 5); }
      else if (t < late) { /* waiting at the kerb */ }
      else if (t < late + across) { v = wait - (t - late) * CROSS_SPEED * (wait / half); gait = time * 9 + q; }
      else { const w = (t - late - across) * WALK; if (w > far) continue; v = -wait; u = out + w; dx = ax; dy = ay; gait = time * 5.5 + q; a = Math.min(1, (far - w) * 5); }
      add(z.x + 0.5 + ax * u + px * v, z.y + 0.5 + ay * u + py * v, dx, dy, Math.floor(hash01(n + 6) * LOOKS), gait, a);
    }
  }
}

/** Draws the people on road tile `i`. (ox, oy) is the map's corner on screen. Returns whether there were any. */
export function drawWalkers(ctx: Ctx, p: Pavements, i: number, ox: number, oy: number, ts: number, dpr: number, sec: number, time: number, moving: boolean): boolean {
  seen.length = 0;
  for (const s of p.at.get(i) ?? []) along(s, p.loops[s.loop], sec);
  const z = p.zebras.get(i);
  if (z) crossing(z, time);
  if (seen.length === 0) return false;
  seen.sort((a, b) => a.y - b.y);
  const at = atlas(ts * dpr), d = at.cell * ts / at.size, fade = Math.min(1, (ts - FROM) / (FULL - FROM)), was = ctx.globalAlpha;
  for (const w of seen) {
    ctx.globalAlpha = was * fade * w.a;
    ctx.drawImage(at.canvas, w.look * at.cell, (w.head * STEPS + w.step) * at.cell, at.cell, at.cell, ox + w.x * ts - d / 2, oy + w.y * ts - d * 0.8, d, d);
  }
  ctx.globalAlpha = was;
  if (moving) noteMotion(MOTION_FPS);
  return true;
}

/** The looks of grown-ups with nothing in tow, and of children: for people who stay in one place. */
const GROWN = [0, 2, 4, 5, 6, 8, 10, 12, 15, 16, 17, 18, 21, 22, 23], CHILDREN = [7, 19];
/** One person who is not walking anywhere, feet at (x, y) on screen; `seat`: sitting, so only from the knees up. */
export function drawPerson(ctx: Ctx, seed: number, child: boolean, head: number, x: number, y: number, ts: number, dpr: number, seat = false, step = 1): void {
  const looks = child ? CHILDREN : GROWN, look = looks[Math.floor(hash01(seed) * looks.length)], at = atlas(ts * dpr), cell = at.cell, d = cell * ts / at.size;
  const part = seat ? 0.8 - 0.35 * H * at.size / cell : 1, was = ctx.globalAlpha;   // the cell's feet are 0.8 down it
  ctx.globalAlpha = was * Math.min(1, (ts - FROM) / (FULL - FROM));
  ctx.drawImage(at.canvas, look * cell, (head * STEPS + step) * cell, cell, cell * part, x - d / 2, y - d * (seat ? part : 0.8), d, d * part);
  ctx.globalAlpha = was;
}
