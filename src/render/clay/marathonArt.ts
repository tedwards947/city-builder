// Race day (the owner's pick N, "street party", 2026-12-25): runners round the course between red and white barriers,
// spectators on the pavement, thickest at the corners where side roads meet it, bunting, and an arch over the start and
// finish. Drawn in code, tile by tile as the map's rows are drawn, so what stands in front covers it.
//
//   THE COURSE    Everything that stands still on a tile (barriers, spectators, bunting) is baked into one picture for each
//                 kind of tile, at a few sizes; the runners come from an atlas. Runners and the gaps between their packs:
//                 clay/marathonCourse.ts.
//   CROSSINGS     Where a road goes straight across, a yellow box on the ground, a gate and a marshal on each side. The
//                 marshals' signs turn green in a gap, the gates open, and the waiting cars cross. Where a road only
//                 meets the course, its gate stays shut.
//   THE BREAK     Between the waves the course is open: no runners, no gates, ordinary traffic; the barriers stay at the
//                 kerb and the spectators wait.
//
// People are there only on race day (owner), and are left out when zoomed out, where the bold line shows instead
// (render/marathonRoute.ts). With reduced motion the runners stand where they are.

import { ROAD_NONE } from '../../sim/constants';
import { noteMotion, MOTION_FPS } from '../frameReport';
import { RACE_FROM, RACE_FULL } from '../marathonRoute';
import { ROAD_WIDTH, laneCentres, drawTrafficCars, CAR_COLOURS, type TrafficCar } from './roads';
import { SIDES, PACE, archPlace, courseAt, crossingCar, crossingTurn, inPack, type Course, type CourseTile } from './marathonCourse';

type Ctx = CanvasRenderingContext2D;
const RED = '#d8483e', CREAM = '#f8f2e2', BLUE = '#3f78c4', GOLD = '#e3b23c';
export const VEST = ['#f4f0e6', '#f2c53d', '#d8483e', '#3f78c4', '#5aa35a', '#e98a3a', '#8e5aa8'], SKIN = ['#e8b993', '#8c5f42', '#c99069'];
/** A person's height in tiles: 1.5 × life, as at the stadium and the fair. */
export const H = 0.104;
/** Runners to a tile of a pack. */
const RUNNERS = 22;
/** How far the barriers stand in from the kerb of a wide road while it is closed: its pavement is too narrow for the crowd. */
export const inset = (cls: number, wave: boolean): number => (wave && cls >= 2 ? 0.085 : 0);

export const hash = (n: number): number => { let h = Math.imul(n ^ 0x9e3779b9, 0x85ebca6b); h ^= h >>> 13; h = Math.imul(h, 0xc2b2ae35); return ((h ^ (h >>> 16)) >>> 0) / 4294967296; };
const reduced = typeof matchMedia === 'function' ? matchMedia('(prefers-reduced-motion: reduce)') : null;

/** Pictures are baked at these tile sizes (device px) and drawn from the nearest, so zooming bakes nothing anew for long. */
const SIZES = [24, 48, 96, 160];
export const sizeFor = (px: number): number => SIZES.find((s) => s >= px * 0.8) ?? SIZES[SIZES.length - 1];

export function person(c: Ctx, x: number, y: number, h: number, shirt: string, skin: string, arms: boolean): void {
  const w = h * 0.48;
  c.fillStyle = 'rgba(30,28,24,0.25)'; c.beginPath(); c.ellipse(x + w * 0.4, y, w * 0.75, w * 0.3, 0, 0, Math.PI * 2); c.fill();
  if (arms) { c.fillStyle = skin; c.fillRect(x - w * 0.68, y - h * 1.05, w * 0.26, h * 0.5); c.fillRect(x + w * 0.42, y - h * 1.05, w * 0.26, h * 0.5); }
  c.fillStyle = shirt; c.beginPath(); c.roundRect(x - w / 2, y - h * 0.7, w, h * 0.7, w * 0.3); c.fill();
  c.fillStyle = 'rgba(20,20,30,0.18)'; c.fillRect(x + w * 0.12, y - h * 0.62, w * 0.38, h * 0.6);
  c.fillStyle = skin; c.beginPath(); c.arc(x, y - h * 0.8, w * 0.42, 0, Math.PI * 2); c.fill();
}

/** A length of red and white barrier between two points on the ground. */
export function barrier(c: Ctx, x0: number, y0: number, x1: number, y1: number, T: number): void {
  const len = Math.hypot(x1 - x0, y1 - y0), n = Math.max(2, Math.round(len / (T * 0.055))), up = T * 0.035, th = Math.max(1, T * 0.028);
  c.lineCap = 'butt';
  c.strokeStyle = 'rgba(20,22,26,0.28)'; c.lineWidth = th; c.beginPath(); c.moveTo(x0 + th * 0.6, y0 + th * 0.3); c.lineTo(x1 + th * 0.6, y1 + th * 0.3); c.stroke();
  c.fillStyle = '#8a8f94';
  for (const f of [0.08, 0.5, 0.92]) c.fillRect(x0 + (x1 - x0) * f - th * 0.25, y0 + (y1 - y0) * f - up, th * 0.5, up);
  c.lineWidth = th;
  for (let k = 0; k < n; k++) {
    c.strokeStyle = k % 2 ? RED : CREAM;
    c.beginPath(); c.moveTo(x0 + (x1 - x0) * k / n, y0 + (y1 - y0) * k / n - up - th / 2); c.lineTo(x0 + (x1 - x0) * (k + 1) / n, y0 + (y1 - y0) * (k + 1) / n - up - th / 2); c.stroke();
  }
}

// ── What stands still on a tile ─────────────────────────────────────────────

/** Room round a baked tile for what leans out of it, in tiles. */
export const PAD = 0.5;
interface Still { under: HTMLCanvasElement; over: HTMLCanvasElement; size: number }
const stills = new Map<string, Still>();

/** How full a tile's pavement is, 0–3: all of it by a side road, a few elsewhere, as far as the crowd has come. Up to 5 where a
 * crowd gathers for the finish, `finish` tiles away along the course (−1: the crowd is spread evenly). */
function fullness(t: CourseTile, crowd: number, finish: number): number {
  if (crowd > 0.02 && finish >= 0) {
    // Most of them are at the finish: five deep there, thinning out over a few tiles, and a few at the corners elsewhere.
    const most = finish <= 2 ? 5 : finish <= 4 ? 4 : finish <= 6 ? 3 : t.corner === 0 ? 1.4 : 0.6;
    return Math.round(Math.max(finish <= 6 ? 1 : 0, most * Math.min(1, crowd * 1.15)));
  }
  const near = t.corner === 0 ? 1 : t.corner === 1 ? 0.8 : 0.35;
  return crowd <= 0.02 ? 0 : Math.max(1, Math.round(3 * near * Math.min(1, crowd * 1.15)));
}

/** Whether pennants hang over course tile `k`, `finish` tiles from the finish (−1: no one place), `at` the arch's tile. */
export const hasPennants = (t: CourseTile, k: number, finish: number, at: number): boolean =>
  (k % 5 === 2 || (finish > 0 && finish < 6 && finish % 2 === 0)) && k !== at && t.corner > 0 && (t.from + 2) % 4 === t.to;
/** The poles they hang between, in tiles. */
export const pennantPoles = (t: CourseTile): [Spot, Spot] => { const hw = ROAD_WIDTH[t.cls] / 2 + 0.03; return [courseAt(t.from, t.to, 0.5, hw), courseAt(t.from, t.to, 0.5, -hw)]; };
type Spot = { x: number; y: number };

function still(t: CourseTile, k: number, crowd: number, cheer: number, size: number, wave: boolean, finish: number, at: number): Still {
  const full = fullness(t, crowd, finish), look = k % 4, strings = hasPennants(t, k, finish, at) ? 1 : 0;
  const key = [t.from, t.to, t.cls, t.arms.map((a) => (a === ROAD_NONE ? 0 : 1)).join(''), full, look, full ? cheer : 0, strings, size, wave ? 1 : 0].join();
  let s = stills.get(key);
  if (s) { stills.delete(key); stills.set(key, s); return s; }
  const make = (): HTMLCanvasElement => { const c = document.createElement('canvas'); c.width = c.height = Math.ceil(size * (1 + 2 * PAD)); return c; };
  s = { under: make(), over: make(), size };
  const u = s.under.getContext('2d'), o = s.over.getContext('2d');
  if (u && o) {
    for (const c of [u, o]) c.translate(size * PAD, size * PAD);
    const hw = ROAD_WIDTH[t.cls] / 2 - inset(t.cls, wave), items: { y: number; front: boolean; draw: (c: Ctx) => void }[] = [];
    const straight = (t.from + 2) % 4 === t.to;
    for (const d of [1, -1]) {
      const side = straight ? (d > 0 ? (t.to + 3) % 4 : (t.to + 1) % 4) : -1, open = side >= 0 ? t.arms[side] !== ROAD_NONE : false;
      // On a bend the outer side may meet side roads too: their gates stand further out, the barrier runs on.
      const front = (f: number): boolean => { const a = courseAt(t.from, t.to, f, 0), b = courseAt(t.from, t.to, f, d * 0.1); return b.y - a.y > 0.05; };
      if (!open) for (let q = 0; q < 4; q++) {
        const a = courseAt(t.from, t.to, q / 4, d * (hw - 0.015)), b = courseAt(t.from, t.to, (q + 1) / 4, d * (hw - 0.015));
        items.push({ y: Math.max(a.y, b.y), front: front((q + 0.5) / 4), draw: (c) => barrier(c, a.x * size, a.y * size, b.x * size, b.y * size, size) });
      }
      const armW = open ? ROAD_WIDTH[t.arms[side]] / 2 + 0.03 : 0, rows = full > 3 ? full - 1 : t.cls === 1 || wave ? 2 : 1, step = 0.062, out = full > 3 ? 0.1 : 0;
      for (let r = 0; r < rows; r++) for (let q = 0; q < 16; q++) {
        const n = look * 971 + q * 7 + r * 131 + (d > 0 ? 0 : 389), f = (q + 0.5) * step + (hash(n) - 0.5) * 0.02;
        if (f > 1 || hash(n + 1) > Math.min(1, full / 3) * 0.95 || (open && Math.abs(f - 0.5) < armW)) continue;
        const p = courseAt(t.from, t.to, f, d * (hw + 0.045 + r * (full > 3 ? 0.048 : 0.055)));
        if (p.x < -0.02 - out || p.x > 1.02 + out || p.y < -out || p.y > 1.04 + out) continue;
        const up = hash(n + 2) < 0.3 && (cheer + q) % 2 === 0;
        items.push({ y: p.y, front: front(f), draw: (c) => person(c, p.x * size, (p.y - (up ? 0.012 : 0)) * size, H * size, VEST[hash(n + 3) * 7 | 0], SKIN[hash(n + 4) * 3 | 0], up) });
      }
    }
    items.sort((a, b) => a.y - b.y);
    for (const i of items) i.draw(i.front ? o : u);
    if (strings) pennants(o, ...pennantPoles(t), size);
  }
  stills.set(key, s);
  if (stills.size > 260) stills.delete(stills.keys().next().value!);
  return s;
}

/** A string of pennants between poles standing at `a` and `b` (in tiles). */
export function pennants(c: Ctx, a: { x: number; y: number }, b: { x: number; y: number }, T: number): void {
  const up = 0.36 * T;
  const [p, q] = a.y < b.y || (a.y === b.y && a.x < b.x) ? [a, b] : [b, a], level = Math.abs(p.y - q.y) < 0.01;
  c.strokeStyle = CREAM; c.lineWidth = Math.max(1, T * 0.018);
  for (const m of [p, q]) { c.beginPath(); c.moveTo(m.x * T, m.y * T); c.lineTo(m.x * T, m.y * T - up); c.stroke(); }
  const n = level ? 9 : 7, at = (f: number): [number, number] => [(p.x + (q.x - p.x) * f) * T, (p.y + (q.y - p.y) * f) * T - up + 4 * f * (1 - f) * 0.09 * T];
  c.lineWidth = Math.max(0.7, T * 0.008); c.beginPath(); for (let k = 0; k <= n; k++) { const [x, y] = at(k / n); if (k) c.lineTo(x, y); else c.moveTo(x, y); } c.stroke();
  for (let k = 0; k < n; k++) {
    const [x, y] = at((k + 0.5) / n), w = T * 0.032;
    c.fillStyle = [RED, GOLD, BLUE, '#5aa35a'][k % 4];
    c.beginPath(); if (level) { c.moveTo(x - w, y); c.lineTo(x + w, y); c.lineTo(x, y + w * 2.3); } else { c.moveTo(x, y - w); c.lineTo(x, y + w); c.lineTo(x + w * 2.3, y + w * 0.3); } c.fill();
  }
}

// ── The runners ─────────────────────────────────────────────────────────────

const FRAMES = 4, LOOKS = VEST.length * SKIN.length;
const atlases = new Map<number, { canvas: HTMLCanvasElement; cell: number }>();

/** Every runner: a column for each vest and skin, a row for each heading (right, left, towards us, away) and step. */
function runnerAtlas(size: number): { canvas: HTMLCanvasElement; cell: number } {
  let a = atlases.get(size);
  if (a) return a;
  const h = H * size * 1.05, cell = Math.ceil(h * 1.9), canvas = document.createElement('canvas');
  canvas.width = cell * LOOKS; canvas.height = cell * 4 * FRAMES;
  const c = canvas.getContext('2d');
  if (c) for (let look = 0; look < LOOKS; look++) for (let head = 0; head < 4; head++) for (let f = 0; f < FRAMES; f++) {
    const shirt = VEST[look % VEST.length], skin = SKIN[Math.floor(look / VEST.length)], x = (look + 0.5) * cell, y = (head * FRAMES + f + 0.8) * cell;
    const swing = Math.sin((f + 0.5) / FRAMES * Math.PI * 2), hop = Math.abs(swing) * h * 0.05, w = h * 0.4, lean = head === 0 ? 1 : head === 1 ? -1 : 0;
    c.fillStyle = 'rgba(20,22,26,0.3)'; c.beginPath(); c.ellipse(x + w * 0.3, y, w * 0.9, w * 0.32, 0, 0, Math.PI * 2); c.fill();
    c.lineCap = 'round'; c.lineWidth = Math.max(0.8, h * 0.13); c.strokeStyle = skin;
    for (const s of [1, -1]) {
      c.beginPath(); c.moveTo(x - lean * h * 0.03, y - h * 0.4 - hop);
      if (lean) c.lineTo(x + s * swing * h * 0.3 - lean * h * 0.05, y - (s * swing * lean < 0 ? h * 0.1 : 0)); else c.lineTo(x + s * w * 0.28, y - Math.max(0, s * swing) * h * 0.2);
      c.stroke();
    }
    c.lineWidth = Math.max(0.7, h * 0.1);
    for (const s of [1, -1]) { c.beginPath(); c.moveTo(x + lean * h * 0.06 + (lean ? 0 : s * w * 0.5), y - h * 0.66 - hop); c.lineTo(x + lean * h * 0.06 + (lean ? -s * swing * h * 0.24 : s * w * 0.66), y - h * 0.46 - hop - (lean ? 0 : s * swing * h * 0.1)); c.stroke(); }
    c.fillStyle = shirt; c.beginPath(); c.roundRect(x - w / 2 + lean * h * 0.05, y - h * 0.76 - hop, w, h * 0.42, w * 0.3); c.fill();
    c.fillStyle = skin; c.beginPath(); c.arc(x + lean * h * 0.12, y - h * 0.87 - hop, h * 0.16, 0, Math.PI * 2); c.fill();
  }
  a = { canvas, cell };
  atlases.set(size, a);
  return a;
}

interface Runner { x: number; y: number; look: number; head: number; step: number }
const pool: Runner[] = [];

/** The runners on course tile `k` now, into `pool`; returns how many. `share` of them are drawn: fewer where they are small. */
function runnersOn(c: Course, k: number, sec: number, share: number): number {
  const t = c.tiles[k], n = c.tiles.length, total = n * RUNNERS, wide = Math.max(0.1, ROAD_WIDTH[t.cls] / 2 - inset(t.cls, true) - 0.08), run = PACE * sec;
  let count = 0;
  for (let m = Math.ceil((k - run) * RUNNERS); m < (k + 1 - run) * RUNNERS; m++) {
    const id = ((m % total) + total) % total, s = m / RUNNERS + run;
    if (hash(id * 3 + 5) >= share || !inPack(c, s, sec)) continue;
    const f = s - k, off = (((id * 0.618034) % 1) * 2 - 1) * wide + Math.sin(sec * 0.7 + id) * 0.01, p = courseAt(t.from, t.to, f, off);
    const r = pool[count] ??= { x: 0, y: 0, look: 0, head: 0, step: 0 };
    r.x = p.x; r.y = p.y + H * 0.35;
    r.look = hash(id * 7 + 1) * LOOKS | 0;
    r.head = Math.abs(p.dx) >= Math.abs(p.dy) ? (p.dx > 0 ? 0 : 1) : p.dy > 0 ? 2 : 3;
    r.step = (Math.floor(sec * 9 + id * 1.7) % FRAMES + FRAMES) % FRAMES;
    count++;
  }
  for (let a = 1; a < count; a++) { const r = pool[a]; let b = a; for (; b > 0 && pool[b - 1].y > r.y; b--) pool[b] = pool[b - 1]; pool[b] = r; }
  return count;
}

// ── Drawing ─────────────────────────────────────────────────────────────────

/** The race as it stands this frame. */
export interface RaceDay { course: Course; wave: boolean; crowd: number; sec: number; tile: number; dpr: number }

export const alphaOf = (tile: number): number => Math.max(0, Math.min(1, (tile - RACE_FROM) / (RACE_FULL - RACE_FROM)));
/** Whether race day is drawn at this tile size at all. */
export const raceShows = (tile: number): boolean => tile > RACE_FROM;

/** The side roads' classes a course or approach tile's ordinary cars may use while a wave is on (none along the course; no arm towards a gate), or null: all of them. */
export function raceArms(r: RaceDay, i: number, around: readonly number[]): readonly number[] | null {
  if (!r.wave || !raceShows(r.tile)) return null;
  if (r.course.at.has(i)) return NONE;
  const a = r.course.approach.get(i);
  // Its cars to and from the course are the crossing's own; those going past it stay.
  return a ? around.map((v, s) => (s % 2 === a.side % 2 ? ROAD_NONE : v)) : null;
}
const NONE = [ROAD_NONE, ROAD_NONE, ROAD_NONE, ROAD_NONE] as const;

const cars: TrafficCar[] = [];

/** The cars waiting at, or on their way over, the crossing of course tile `k`, that are now on the tile `side` of it (−1: on the crossing itself). */
function crossingCars(r: RaceDay, k: number, side: number, busy: number): number {
  const c = r.course, t = c.tiles[k], turn = crossingTurn(c, k, reduced?.matches ? 0 : r.sec);   // as still as the runners, or cars would drive through them
  let count = 0;
  for (let s = 0; s < 4; s++) {
    if (t.arms[s] === ROAD_NONE) continue;
    // Coming from side s, going the way of its opposite.
    const [ax, ay] = SIDES[s], dx = -ax, dy = -ay, lanes = laneCentres(t.arms[s]);
    for (let l = 0; l < lanes.length; l++) for (let q = 0; q < 3; q++) {
      const n = t.i * 13 + s * 5 + l * 3 + q;
      if (hash(n) > busy) continue;
      let d: number | null;
      if (t.crossing) d = crossingCar(q, turn, hash(n + 1)); else d = -0.68 - q * 0.36;   // the gate stays shut: they wait
      if (d === null) continue;
      const on = d < -0.5 ? s : d > 0.5 ? (s + 2) % 4 : -1;
      if (on !== side) continue;
      const car = cars[count] ??= { x: 0, y: 0, dx: 0, dy: 0, kind: 0, colour: 0, braking: false };
      count++;
      const off = lanes[l], along = d + (side < 0 ? 0 : d < 0 ? 1 : -1);   // in the middle of the tile it is on
      // Drive on the right.
      car.x = 0.5 + dx * along - dy * off; car.y = 0.5 + dy * along + dx * off;
      car.dx = dx; car.dy = dy; car.kind = hash(n + 2) < 0.12 ? 1 : 0; car.colour = hash(n + 3) * CAR_COLOURS.length | 0;
      car.braking = !t.crossing || turn.since > turn.clear || turn.since < 0.3 + q * 0.55;
    }
  }
  return count;
}

/**
 * Draws race day on map tile `i` at (x, y): the tiles of the course and those beside its crossings. True if it drew.
 * `busy` 0–1: how much traffic the side road carries. `wait`: keeps its near pavement, gates and arch to be drawn over
 * the low roofs in front (render/lateDraws.ts), or null: a tower stands right in front, and is drawn over all of it.
 */
export function drawRaceTile(ctx: Ctx, r: RaceDay, i: number, x: number, y: number, busy: number, wait: ((draw: () => void) => void) | null): boolean {
  const { course, tile: T, sec } = r, alpha = alphaOf(T);
  if (alpha <= 0) return false;
  const near = r.wave ? course.approach.get(i) : undefined, k = course.at.get(i);
  if (k === undefined) {
    if (!near) return false;
    const n = crossingCars(r, near.k, near.side, busy);
    drawTrafficCars(ctx, cars, n, x, y, T);
    if (n > 0) noteMotion(MOTION_FPS);
    return n > 0;
  }
  const t = course.tiles[k], was = ctx.globalAlpha, moving = !reduced?.matches, now = moving ? sec : 0;
  const size = sizeFor(T * r.dpr), s = still(t, k, r.crowd, moving ? Math.floor(sec * 2 + k * 0.7) % 2 : 0, size, r.wave, course.gather ? course.gather[k] : -1, course.start), d = T * (1 + 2 * PAD);
  ctx.globalAlpha = was * alpha;
  const turn = t.crossing ? crossingTurn(course, k, now) : null, open = !!turn && turn.since < turn.clear;
  if (r.wave && t.crossing) box(ctx, t, x, y, T);
  if (k === course.start) startLine(ctx, t, x, y, T);
  ctx.drawImage(s.under, x - T * PAD, y - T * PAD, d, d);
  if (r.wave && t.arms[0] !== ROAD_NONE) gate(ctx, t, 0, x, y, T, open);
  if (r.wave && t.crossing) { ctx.globalAlpha = was; drawTrafficCars(ctx, cars, crossingCars(r, k, -1, busy), x, y, T); ctx.globalAlpha = was * alpha; }
  if (r.wave) {
    const a = runnerAtlas(size), n = runnersOn(course, k, now, T < 26 ? 0.55 : 1), z = a.cell * T / size;
    for (let q = 0; q < n; q++) { const p = pool[q]; ctx.drawImage(a.canvas, p.look * a.cell, (p.head * FRAMES + p.step) * a.cell, a.cell, a.cell, x + p.x * T - z / 2, y + p.y * T - z * 0.8, z, z); }
  }
  ctx.globalAlpha = was;
  const front = (): void => {
    const w = ctx.globalAlpha;
    ctx.globalAlpha = w * alpha;
    ctx.drawImage(s.over, x - T * PAD, y - T * PAD, d, d);
    if (r.wave) for (const a of [1, 3, 2]) if (t.arms[a] !== ROAD_NONE) gate(ctx, t, a, x, y, T, open);
    if (k === course.start) arch(ctx, t, x, y, T);
    ctx.globalAlpha = w;
  };
  if (wait) wait(front); else front();
  if (moving && (r.wave || r.crowd > 0)) noteMotion(MOTION_FPS);
  return true;
}

/** A yellow box over a crossing: cars pass here. */
function box(ctx: Ctx, t: CourseTile, x: number, y: number, T: number): void {
  const hw = ROAD_WIDTH[t.cls] / 2 - 0.03, across = t.arms[0] !== ROAD_NONE, aw = Math.max(ROAD_WIDTH[t.arms[across ? 0 : 1]] / 2 - 0.02, 0.2);
  const w = (across ? aw : hw) * T, h = (across ? hw : aw) * T, cx = x + T / 2, cy = y + T / 2;
  ctx.save();
  ctx.beginPath(); ctx.rect(cx - w, cy - h, 2 * w, 2 * h); ctx.clip();
  ctx.strokeStyle = 'rgba(246,205,70,0.85)'; ctx.lineWidth = Math.max(1, T * 0.022);
  ctx.beginPath();
  for (let q = -8; q <= 8; q++) { const o = q * T * 0.17; ctx.moveTo(cx + o - T, cy - T); ctx.lineTo(cx + o + T, cy + T); ctx.moveTo(cx + o + T, cy - T); ctx.lineTo(cx + o - T, cy + T); }
  ctx.stroke();
  ctx.lineWidth *= 2.4; ctx.strokeRect(cx - w, cy - h, 2 * w, 2 * h);
  ctx.restore();
}

/** The gate over side road `a` and its marshal, whose sign is red while the runners pass. Open, its halves stand along the road. */
function gate(ctx: Ctx, t: CourseTile, a: number, x: number, y: number, T: number, open: boolean): void {
  const [dx, dy] = SIDES[a], w = ROAD_WIDTH[t.arms[a]] / 2, at = 0.45, cx = x + (0.5 + dx * at) * T, cy = y + (0.5 + dy * at) * T, px = -dy, py = dx;
  if (open) for (const s of [1, -1]) barrier(ctx, cx + px * s * w * T, cy + py * s * w * T, cx + (px * s * w + dx * 0.2) * T, cy + (py * s * w + dy * 0.2) * T, T);
  else barrier(ctx, cx - px * w * T, cy - py * w * T, cx + px * w * T, cy + py * w * T, T);
  // The marshal, on the pavement beside the gate.
  const mx = cx + (px * (w - 0.01) - dx * 0.055) * T, my = cy + (py * (w - 0.01) - dy * 0.055) * T, h = H * T * 1.1;
  person(ctx, mx, my, h, '#ff8a1f', SKIN[(t.i + a) % 3], false);
  ctx.fillStyle = '#f4f0e6'; ctx.fillRect(mx + h * 0.26, my - h * 1.25, Math.max(1, h * 0.1), h * 0.95);
  ctx.fillStyle = CREAM; ctx.beginPath(); ctx.arc(mx + h * 0.31, my - h * 1.4, h * 0.36, 0, Math.PI * 2); ctx.fill();
  ctx.fillStyle = open ? '#2fa84f' : '#d3322a'; ctx.beginPath(); ctx.arc(mx + h * 0.31, my - h * 1.4, h * 0.27, 0, Math.PI * 2); ctx.fill();
}

function startLine(ctx: Ctx, t: CourseTile, x: number, y: number, T: number): void {
  const at = archPlace(t), n = 12, hw = ROAD_WIDTH[t.cls] / 2 - 0.02, c = hw * 2 / n * T, dx = !at.upright, dy = at.upright;
  for (let q = 0; q < n; q++) for (let r = 0; r < 2; r++) {
    const a = (-hw * T) + q * c, b = (r - 1) * c;
    ctx.fillStyle = (q + r) % 2 ? '#22242a' : '#ffffff';
    ctx.fillRect(x + at.x * T + (dx ? b : a), y + at.y * T + (dy ? b : a), c, c);
  }
}

/** The arch over the start and finish: blue legs, a red beam with a chequered band, gold balls. */
export function arch(ctx: Ctx, t: CourseTile, x: number, y: number, T: number): void {
  const at = archPlace(t), hw = ROAD_WIDTH[t.cls] / 2 + 0.045, level = at.upright, up = ARCH * T, cx = x + at.x * T, cy = y + at.y * T, leg = T * 0.1;
  const ends: [number, number][] = level ? [[cx - hw * T, cy], [cx + hw * T, cy]] : [[cx, cy - hw * T], [cx, cy + hw * T]];
  ends.forEach(([ex, ey]) => {
    ctx.fillStyle = 'rgba(20,22,26,0.3)'; ctx.beginPath(); ctx.ellipse(ex + leg * 0.6, ey, leg, leg * 0.45, 0, 0, Math.PI * 2); ctx.fill();
    ctx.fillStyle = BLUE; ctx.fillRect(ex - leg / 2, ey - up, leg, up);
    ctx.fillStyle = 'rgba(15,25,50,0.28)'; ctx.fillRect(ex + leg * 0.12, ey - up, leg * 0.38, up);
  });
  const [[ax, ay], [bx, by]] = ends;
  if (level) {
    const h = T * 0.17, w = bx - ax + leg, n = 14;
    ctx.fillStyle = '#ef6a5c'; ctx.fillRect(ax - leg / 2, ay - up - h * 0.95, w, h * 0.35);
    ctx.fillStyle = RED; ctx.fillRect(ax - leg / 2, ay - up - h * 0.6, w, h);
    for (let q = 0; q < n; q++) { ctx.fillStyle = q % 2 ? '#22242a' : '#ffffff'; ctx.fillRect(ax - leg / 2 + w * (q + 0.02) / n, ay - up - h * 0.25, w / n, h * 0.4); }
  } else {
    // Side on: its top seen from above, from the far leg to the near one.
    const w = T * 0.17, y0 = ay - up - w * 0.4, y1 = by - up, n = 12;
    ctx.fillStyle = '#ef6a5c'; ctx.fillRect(ax - w / 2, y0, w, y1 - y0);
    ctx.fillStyle = RED; ctx.fillRect(ax - w / 2, y1, w, w * 0.8);
    for (let q = 0; q < n; q++) { ctx.fillStyle = q % 2 ? '#22242a' : '#ffffff'; ctx.fillRect(ax - w * 0.2, y0 + (y1 - y0) * q / n, w * 0.4, (y1 - y0) / n + 0.5); }
  }
  for (const [ex, ey] of ends) { ctx.fillStyle = GOLD; ctx.beginPath(); ctx.arc(ex, ey - up - T * 0.17, T * 0.06, 0, Math.PI * 2); ctx.fill(); }
}
export const ARCH = 0.42;

/** Where the scoreboard pin's point goes: just over the arch, in tiles from the map's corner. */
export function marathonPinAt(c: Course): { x: number; y: number } {
  const t = c.tiles[c.start];
  const at = archPlace(t);
  return { x: t.x + at.x, y: t.y + at.y - ARCH - (at.upright ? 0.24 : ROAD_WIDTH[t.cls] / 2 + 0.3) };
}
