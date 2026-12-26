// The stadium's people on game days (owner, 2026-12-25: people appear only at events). No pictures: they are drawn in
// code over the painted stadium, the 6×6 one and the 4×4 one of older saves alike.
//
//   IN THE SEATS  The painted red seats are found once in the picture itself (findSeats), and as many are filled as
//                 the city's fans have filled the stadium (EventStatus fans / seats), so a jam that keeps fans away
//                 shows as empty stands, and they fill and empty with the game. Redrawn only when the filling changes by a step.
//   ON THE PLAZA  Fans walk from the street to the turnstiles while the crowd arrives, a few during the game, and
//                 back out as it leaves. They stay on the stadium's own ground, never on the streets (owner: it would
//                 clash with the traffic). With reduced motion a few stand there instead.
//
// Both are left out when zoomed out, where a person is a pixel or two (docs/SCALE.md).

import type { EventStatus } from '../../sim/eventDays';
import { noteMotion, MOTION_FPS } from '../frameReport';
import { drawClaySprite, plainClaySprite, type ClaySprite } from './ClaySprites';

/** Tile sizes (px) between which the people fade in as the player zooms in. */
const FROM = 12, FULL = 18;
/** The seats fill in this many steps. */
const STEPS = 24;
const HOME = ['#f1ece0', '#f1ece0', '#f1ece0', '#2f4a7a', '#2f4a7a', '#e9b93a', '#8fb4d9', '#4a4f5c'];
const SKIN = ['#e8b993', '#8c5f42', '#c99069'];

const hash = (n: number): number => { let h = Math.imul(n ^ 0x9e3779b9, 0x85ebca6b); h ^= h >>> 13; h = Math.imul(h, 0xc2b2ae35); return ((h ^ (h >>> 16)) >>> 0) / 4294967296; };
const reduced = typeof matchMedia === 'function' ? matchMedia('(prefers-reduced-motion: reduce)') : null;

/** A seat: its place in the picture's pixels, and how brightly it is lit (0–1). */
export interface Seat { x: number; y: number; light: number }

/** The painted red seats in a picture, spaced so a person fits on each, above row `below` (the lot's soil edge is reddish too). */
export function findSeats(rgba: Uint8ClampedArray, w: number, h: number, below: number): Seat[] {
  const red = (x: number, y: number): boolean => { const d = (y * w + x) * 4; return rgba[d + 3] > 200 && rgba[d] > 90 && rgba[d] > rgba[d + 1] * 1.5 && rgba[d] > rgba[d + 2] * 1.5; };
  const out: Seat[] = [], DX = 5, DY = 4;
  for (let row = 0, y = 2; y < Math.min(h - 2, below); y += DY, row++) {
    for (let x = 2 + (row & 1) * (DX >> 1); x < w - 2; x += DX) {
      let n = 0, sum = 0;
      for (let v = -2; v <= 2; v++) for (let u = -2; u <= 2; u++) if (red(x + u, y + v)) { n++; sum += rgba[((y + v) * w + x + u) * 4]; }
      if (n >= 8) out.push({ x, y, light: Math.min(1, sum / n / 190) });
    }
  }
  return out;
}

/** How many of the STEPS the seats show for `fans` in `seats`: at least one while anybody is in. */
export function seatSteps(fans: number, seats: number): number {
  return fans <= 0 || seats <= 0 ? 0 : Math.max(1, Math.min(STEPS, Math.round(fans / seats * STEPS)));
}

/**
 * The fans to show in the seats: those the sim has let in, as far as the crowd has come (or has not yet left). In a big
 * city far more want to come than there are seats, so by the sim alone the stands would stay full to the last second.
 */
export function seated(status: EventStatus): number { return status.eventToday ? status.fans * status.intensity : 0; }

/**
 * The fans as last counted between two ticks. A big city's tick is spread over several frames, and while its traffic pass
 * is under way the doors hold part of the crowd only: read then, the stands lost a third of their people for a few
 * frames several times a game (owner, 2026-12-25: "the audience flashes"). `settled` = no tick in hand. If every frame
 * falls inside a tick, the most seen in the last `WAIT` ms counts instead.
 */
export class SteadyFans {
  private fans = 0;
  private most = 0;
  private since = -1;
  read(fans: number, settled: boolean, now: number): number {
    if (settled || this.since < 0) { this.fans = fans; this.most = 0; this.since = now; return fans; }
    this.most = Math.max(this.most, fans);
    if (now - this.since > SteadyFans.WAIT) { this.fans = this.most; this.most = 0; this.since = now; }
    return this.fans;
  }
  static readonly WAIT = 1500;
}

/**
 * The step the seats show, going towards `want` one step at a time (EVERY s apart), so people come and go a few at a
 * time. Each traffic pass counts slightly differently: less than a whole step of that changes nothing.
 */
export class SeatLevel {
  level = 0;
  private at = -1;     // when it last changed
  private seen = -1;   // when it was last asked for
  static readonly EVERY = 0.15;
  /** `share`: the seats taken, 0–1. `sec`: the game clock (standing still while paused). */
  next(share: number, sec: number): number {
    const want = seatSteps(share, 1), away = sec - this.seen > 2;   // off screen for a while: show it as it is now
    this.seen = sec;
    if (want === 0 || this.at < 0 || away) { this.level = want; this.at = want === 0 ? -1 : sec; return want; }
    if (Math.abs(share * STEPS - this.level) < 0.9 || sec - this.at < SeatLevel.EVERY) return this.level;
    this.level = Math.max(1, this.level + Math.sign(want - this.level));
    this.at = sec;
    return this.level;
  }
}
export const seatLevel = new SeatLevel();

const shade = (hex: string, k: number): string => { const n = parseInt(hex.slice(1), 16); return `rgb(${Math.round((n >> 16) * k)},${Math.round((n >> 8 & 255) * k)},${Math.round((n & 255) * k)})`; };

interface Stand { seats: Seat[]; canvas: HTMLCanvasElement; layer: ClaySprite; steps: number }
const stands = new Map<string, Stand | null>();

function standFor(sprite: ClaySprite): Stand | null {
  let s = stands.get(sprite.id);
  if (s !== undefined) return s;
  s = null;
  const m = sprite.meta, canvas = document.createElement('canvas');
  canvas.width = m.w; canvas.height = m.h;
  const c = canvas.getContext('2d', { willReadFrequently: true });
  if (c) try {
    c.drawImage(sprite.image, 0, 0);
    const seats = findSeats(c.getImageData(0, 0, m.w, m.h).data, m.w, m.h, m.bottom - (m.right - m.left) * 0.2);
    s = { seats, canvas, layer: plainClaySprite(sprite.id + '-crowd', canvas, m), steps: -1 };
  } catch { /* pixels unreadable (opened from disk): the stands stay empty */ }
  stands.set(sprite.id, s);
  return s;
}

/** Fills `steps` of STEPS of the seats, each seat always by the same person at the same turnout. */
function fill(s: Stand, steps: number): void {
  const c = s.canvas.getContext('2d');
  if (!c) return;
  c.clearRect(0, 0, s.canvas.width, s.canvas.height);
  s.seats.forEach((q, i) => {
    if (hash(i * 7 + 1) * STEPS >= steps) return;
    const x = q.x + hash(i * 3) - 0.5, y = q.y;
    c.fillStyle = shade(HOME[hash(i * 5 + 2) * HOME.length | 0], q.light); c.fillRect(x - 1.4, y - 0.8, 2.8, 2.6);
    c.fillStyle = shade(SKIN[hash(i * 11 + 3) * 3 | 0], q.light); c.fillRect(x - 0.8, y - 2.2, 1.6, 1.6);
  });
  s.steps = steps;
  s.layer.slots[0]!.scaledFor = -1;   // scale it again from the new picture
}

/** The fans in the seats, over the stadium drawn at (L, T) with its plot `side` px wide, `tile` px a tile, at `sec` on the game clock. */
export function drawSeatedFans(ctx: CanvasRenderingContext2D, stadium: ClaySprite, L: number, T: number, side: number, tile: number, status: EventStatus, sec: number): void {
  const steps = seatLevel.next(status.seats > 0 ? seated(status) / status.seats : 0, sec);
  if (steps === 0 || tile <= FROM) return;
  const s = standFor(stadium);
  if (!s) return;
  if (s.steps !== steps) fill(s, steps);
  const was = ctx.globalAlpha;
  ctx.globalAlpha = was * Math.min(1, (tile - FROM) / (FULL - FROM));
  drawClaySprite(ctx, s.layer, L, T, side);
  ctx.globalAlpha = was;
}

// ── On the plaza ────────────────────────────────────────────────────────────

/** A fan on the way in (or out): the street end and the turnstile, 0–1 across each, when they set out and how long they take (s). */
interface Walker { a: number; b: number; out: boolean; from: number; takes: number; look: number }
let walkers: Walker[] = [];
let last = -1, owed = 0, made = 0;
const MOST = 34;

/** Fans setting out a second: many as the crowd comes and goes, a trickle during the game, none if nobody gets in. */
export function walkRate(status: EventStatus): number {
  if (!status.eventToday || status.fans <= 0) return 0;
  const full = Math.min(1, status.fans / Math.max(1, status.seats));
  return (status.stage === 'peak' ? 0.3 : 3) * (0.35 + 0.65 * full);
}

/** One person standing on (x, y), `h` px tall. */
function person(ctx: CanvasRenderingContext2D, x: number, y: number, h: number, look: number): void {
  const w = h * 0.5;
  ctx.fillStyle = 'rgba(30,28,24,0.25)'; ctx.beginPath(); ctx.ellipse(x + w * 0.5, y, w * 0.8, w * 0.3, 0, 0, Math.PI * 2); ctx.fill();
  ctx.fillStyle = HOME[look % HOME.length]; ctx.beginPath(); ctx.roundRect(x - w / 2, y - h * 0.7, w, h * 0.7, w * 0.3); ctx.fill();
  ctx.fillStyle = 'rgba(20,20,30,0.2)'; ctx.fillRect(x + w * 0.12, y - h * 0.62, w * 0.38, h * 0.6);
  ctx.fillStyle = SKIN[look % SKIN.length]; ctx.beginPath(); ctx.arc(x, y - h * 0.8, w * 0.42, 0, Math.PI * 2); ctx.fill();
}

/** Where the fans walk, on screen: the plaza's street edge, the painted turnstiles, and the stand's foot they go in under. */
export interface PlazaPath { x0: number; x1: number; street: number; g0: number; g1: number; gate: number; door: number }

/** The fans on the plaza, `sec` seconds on the clock. Asks for frames only while somebody is walking. */
export function drawPlazaFans(ctx: CanvasRenderingContext2D, p: PlazaPath, tile: number, status: EventStatus, sec: number): void {
  const rate = walkRate(status), h = tile * 0.104;   // 2.6 m, as the fairground's people: 1.5 × life, so they read
  if (tile <= FROM || (rate === 0 && walkers.length === 0)) { walkers = []; last = sec; return; }
  const was = ctx.globalAlpha, alpha = was * Math.min(1, (tile - FROM) / (FULL - FROM));
  const spot = (a: number, b: number, f: number): [number, number] => {
    const k = Math.min(1, f / 0.75), x = p.x0 + (p.x1 - p.x0) * a, g = p.g0 + (p.g1 - p.g0) * b;
    return [x + (g - x) * k, f < 0.75 ? p.street + (p.gate - p.street) * k : p.gate + (p.door - p.gate) * (f - 0.75) * 4];
  };
  if (reduced?.matches) {
    walkers = []; last = sec;
    ctx.globalAlpha = alpha;
    const n = Math.round(rate * 5);
    for (let k = 0; k < n; k++) { const [x, y] = spot(hash(k * 3 + 1), hash(k * 5 + 2), (n - k) / n * 0.7); person(ctx, x, y, h, k * 7 + 3); }
    ctx.globalAlpha = was;
    return;
  }
  const dt = last < 0 ? 0 : Math.max(0, Math.min(0.5, sec - last));
  last = sec;
  walkers = walkers.filter((q) => sec - q.from < q.takes && sec >= q.from);
  owed = rate === 0 ? 0 : owed + dt * rate;
  while (owed >= 1) {
    owed--;
    if (walkers.length >= MOST) continue;
    const n = made++;
    walkers.push({ a: hash(n * 3 + 1), b: (0.5 + (hash(n * 5 + 2) * 6 | 0)) / 6, out: status.stage === 'drain', from: sec, takes: 9 + 4 * hash(n * 7 + 3), look: n * 7 + 3 });
  }
  const at = walkers.map((q) => { const f = (sec - q.from) / q.takes; return { q, f, xy: spot(q.a, q.b, q.out ? 1 - f : f) }; }).sort((m, n) => m.xy[1] - n.xy[1]);
  for (const { q, f, xy } of at) {
    ctx.globalAlpha = alpha * Math.min(1, f * 12, (1 - f) * 12);   // in and out of the doorway and the street's edge
    person(ctx, xy[0], xy[1], h, q.look);
  }
  ctx.globalAlpha = was;
  if (rate > 0 || walkers.length > 0) noteMotion(MOTION_FPS);
}
