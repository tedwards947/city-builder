// The yearly car cruise (the owner's pick, 2026-12-29): old cars parade slowly round a loop of closed streets by the
// drive-in, with people on the pavements and bunting overhead. A street party, not a race: no barriers along the kerbs.
//
//   THE CARS    from an atlas drawn in code (art/clay-set/drivein), 16 headings, so they turn the corners. One is a
//               lowrider whose front hops now and then, on left-to-right streets only: up or down the map it hardly shows.
//   THE STREET  what stands still on a tile (people, bunting) is baked into a picture for each kind of tile, as on the
//               marathon's race day (clay/marathonArt.ts), whose people, pennants and gates these are.
//
// Ordinary cars and walkers are left off the loop. People and bunting are left out when zoomed out. Which loop, and how
// big a crowd: render/cruiseView.ts.

import { ROAD_NONE } from '../../sim/constants';
import { ambientMoves } from '../ambient';
import { artImage, MOTION_FPS, noteMotion } from '../frameReport';
import { RACE_FROM, RACE_FULL } from '../marathonRoute';
import { crowdShown, cruiseAt, cruiseCars, cruisePlace, hopLift } from './cruise';
import { CRUISE_CARS } from './driveInData';
import { barrier, H, hash, inset, PAD, pennants, person, SKIN, sizeFor, VEST } from './marathonArt';
import { courseAt, SIDES, type Course, type CourseTile } from './marathonCourse';
import { ROAD_WIDTH } from './roads';

type Ctx = CanvasRenderingContext2D;

/** The cruise as it stands this frame. */
export interface CruiseDay {
  course: Course;
  /** How much of it is there, 0 to 1: it comes and goes softly. */
  shown: number;
  /** The crowd, 0 to 1. */
  crowd: number;
  sec: number; moving: boolean;
  tile: number; dpr: number;
  /** The lowrider: how far its nose is up, and the course tile it is on. */
  lift: number; at: number;
}

export function cruiseDay(course: Course, crowd: number, shown: number, sec: number, moving: boolean, tile: number, dpr: number): CruiseDay {
  const live = ambientMoves(), s = live ? sec : 0;
  return { course, crowd, shown, sec: s, moving: moving && live, tile, dpr, lift: live ? hopLift(course, s) : 0, at: Math.floor(cruiseAt(course, 0, s)) };
}

/** The roads a loop or a side-road tile's ordinary cars may use (none on the loop, none towards its gate), or null: all of them. */
export function cruiseArms(d: CruiseDay, i: number, around: readonly number[]): readonly number[] | null {
  if (d.course.at.has(i)) return NONE;
  const a = d.course.approach.get(i);
  return a ? around.map((v, s) => (s % 2 === a.side % 2 ? ROAD_NONE : v)) : null;
}
const NONE = [ROAD_NONE, ROAD_NONE, ROAD_NONE, ROAD_NONE] as const;

// ── The cars ────────────────────────────────────────────────────────────────

/** The atlas, then halves of it, for small cars that stay clean. */
let atlas: (HTMLImageElement | HTMLCanvasElement)[] | null = null, asked = false;
function load(): void {
  if (asked || typeof Image === 'undefined') return;
  asked = true;
  const img = artImage();
  img.onload = () => {
    const all: (HTMLImageElement | HTMLCanvasElement)[] = [img];
    for (let k = 1; k <= 3; k++) {
      const c = document.createElement('canvas'), from = all[k - 1]!;
      c.width = img.width >> k; c.height = img.height >> k;
      const x = c.getContext('2d');
      if (!x) break;
      x.imageSmoothingQuality = 'high'; x.drawImage(from, 0, 0, c.width, c.height);
      all.push(c);
    }
    atlas = all;
  };
  img.src = `${import.meta.env.BASE_URL}sprites/clay/drivein/cruise.png`;
}

/** Car `q` at (x, y) px on the ground, heading `a`; `lift`: how far its nose is up, 0 to 1. */
function car(ctx: Ctx, q: number, x: number, y: number, a: number, lift: number, T: number, dpr: number): void {
  if (!atlas) return;
  const A = CRUISE_CARS, low = q === 0, turn = Math.round(a / (Math.PI * 2) * A.heads), head = ((turn % A.heads) + A.heads) % A.heads;
  const up = low && head % (A.heads / 2) === 0 ? Math.round(lift * A.lifts) : 0;
  const col = up ? (head ? A.lifts : 0) + up - 1 : head, row = up ? A.looks + 1 : low ? A.looks : (q * 5) % A.looks;
  let n = 0;
  while (n + 1 < atlas.length && (A.px >> (n + 1)) >= A.cell * T * dpr * 0.95) n++;
  const px = A.px >> n, d = A.cell * T;
  ctx.save();
  // The shadow stays on the road as the nose comes up.
  ctx.translate(x + T * (0.02 + 0.035 * lift), y + T * (0.027 + 0.03 * lift)); ctx.rotate(a);
  ctx.fillStyle = `rgba(14,16,20,${0.3 + 0.16 * lift})`;
  const l = (low ? 0.19 : 0.155) * T, w = (low ? 0.078 : 0.066) * T;
  ctx.beginPath(); ctx.roundRect(-l, -w, 2 * l * (1 - 0.08 * lift), 2 * w, T * 0.03); ctx.fill();
  ctx.restore();
  ctx.drawImage(atlas[n]!, col * px, row * px, px, px, x - d / 2, y - d * 0.56, d, d);
}

// ── What stands still on a tile ─────────────────────────────────────────────

interface Still { under: HTMLCanvasElement; over: HTMLCanvasElement }
const stills = new Map<string, Still>();

/** `cheer`: 0 or 1, two looks of the crowd to change between; `wild`: the lowrider is hopping right here. */
function still(t: CourseTile, k: number, crowd: number, cheer: number, wild: boolean, size: number): Still {
  const full = Math.round(crowdShown(crowd) * 8), look = k % 4, key = [t.from, t.to, t.cls, t.arms.map((a) => (a === ROAD_NONE ? 0 : 1)).join(''), full, look, cheer, wild ? 1 : 0, size].join();
  let s = stills.get(key);
  if (s) { stills.delete(key); stills.set(key, s); return s; }
  const make = (): HTMLCanvasElement => { const c = document.createElement('canvas'); c.width = c.height = Math.ceil(size * (1 + 2 * PAD)); return c; };
  s = { under: make(), over: make() };
  const u = s.under.getContext('2d'), o = s.over.getContext('2d');
  if (u && o) {
    for (const c of [u, o]) c.translate(size * PAD, size * PAD);
    const kerb = ROAD_WIDTH[t.cls]! / 2 - inset(t.cls, true), straight = (t.from + 2) % 4 === t.to, junction = t.arms.some((a) => a !== ROAD_NONE), items: { y: number; front: boolean; draw: (c: Ctx) => void }[] = [];
    for (const d of [1, -1]) {
      const side = straight ? (d > 0 ? (t.to + 3) % 4 : (t.to + 1) % 4) : -1, open = side >= 0 && t.arms[side] !== ROAD_NONE, gap = open ? ROAD_WIDTH[t.arms[side]!]! / 2 + 0.03 : 0;
      const front = (f: number): boolean => { const a = courseAt(t.from, t.to, f, 0), b = courseAt(t.from, t.to, f, d * 0.1); return b.y - a.y > 0.05; };
      for (let r = 0; r < 2; r++) for (let q = 0; q < 12; q++) {
        const n = look * 971 + q * 7 + r * 131 + (d > 0 ? 0 : 389), f = (q + 0.5) / 12 + (hash(n) - 0.5) * 0.04;
        if (hash(n + 1) > full / 8 * 0.9 || (open && Math.abs(f - 0.5) < gap)) continue;
        const p = courseAt(t.from, t.to, f, d * (kerb + 0.035 + r * 0.055));
        if (p.x < -0.02 || p.x > 1.02 || p.y < 0 || p.y > 1.04) continue;
        // A bend at a junction is a square of asphalt with a road out of each side: nobody stands in it.
        if (!straight && junction && onRoad(t, p.x - 0.5, p.y - 0.5)) continue;
        const up = hash(n + 2) < (wild ? 0.9 : 0.25) && (cheer + q) % 2 === 0;
        items.push({ y: p.y, front: front(f), draw: (c) => person(c, p.x * size, (p.y - (up ? 0.02 : 0)) * size, H * size, VEST[hash(n + 3) * VEST.length | 0]!, SKIN[hash(n + 4) * SKIN.length | 0]!, up) });
      }
    }
    items.sort((a, b) => a.y - b.y);
    for (const i of items) i.draw(i.front ? o : u);
    const poles = straight ? buntingPoles(t) : null;
    if (poles) pennants(o, ...poles, size);
  }
  stills.set(key, s);
  if (stills.size > 200) stills.delete(stills.keys().next().value!);
  return s;
}

/** Whether (x, y), in tiles from the middle of a junction, is on one of its roads. */
function onRoad(t: CourseTile, x: number, y: number): boolean {
  return SIDES.some(([dx, dy], e) => {
    const cls = e === t.from || e === t.to ? t.cls : t.arms[e]!, w = ROAD_WIDTH[cls]! / 2;
    return cls !== ROAD_NONE && (dx ? Math.abs(y) < w && x * dx > -w : Math.abs(x) < w && y * dy > -w);
  });
}

/** The poles the bunting of a straight tile hangs between, in tiles, or null: over a street that runs up the map; along the far pavement of one that runs across, clear of the cars. */
export function buntingPoles(t: CourseTile): [{ x: number; y: number }, { x: number; y: number }] | null {
  const hw = ROAD_WIDTH[t.cls]! / 2 + 0.03;
  if ((t.from + 2) % 4 !== t.to) return null;
  if (t.to % 2 === 0) return t.arms.every((a) => a === ROAD_NONE) ? [courseAt(t.from, t.to, 0.5, hw), courseAt(t.from, t.to, 0.5, -hw)] : null;
  return t.arms[0] === ROAD_NONE ? [{ x: 0, y: 0.5 - hw }, { x: 1, y: 0.5 - hw }] : null;
}

// ── Drawing ─────────────────────────────────────────────────────────────────

/** The cruise's cars now on its tile `k`. */
function carsOn(course: Course, k: number, sec: number): { x: number; y: number; a: number; q: number }[] {
  const here: { x: number; y: number; a: number; q: number }[] = [];
  for (let q = 0, all = cruiseCars(course); q < all; q++) {
    const at = cruiseAt(course, q, sec);
    if (Math.floor(at) !== k) continue;
    const p = cruisePlace(course, at);
    here.push({ x: p.x, y: p.y, a: p.a, q });
  }
  return here;
}

/** At night: tells `note` of each of its cars on map tile `i`, in tiles from the tile's corner, for their lights. */
export function cruiseLights(d: CruiseDay, i: number, note: (x: number, y: number, a: number) => void): void {
  const k = d.course.at.get(i);
  if (k !== undefined && d.shown > 0.5) for (const c of carsOn(d.course, k, d.sec)) note(c.x, c.y, c.a);
}

/**
 * Draws the cruise on map tile `i` at (x, y). True if it drew. `wait`: keeps the near pavement and what hangs over the
 * road to be drawn over the low roofs in front (render/lateDraws.ts), or null: a tower stands right in front.
 */
export function drawCruiseTile(ctx: Ctx, d: CruiseDay, i: number, x: number, y: number, wait: ((draw: () => void) => void) | null): boolean {
  const { course, tile: T, sec } = d, k = course.at.get(i);
  if (k === undefined || d.shown <= 0) return false;
  load();
  const t = course.tiles[k]!, was = ctx.globalAlpha, near = Math.max(0, Math.min(1, (T - RACE_FROM) / (RACE_FULL - RACE_FROM))) * d.shown, n = course.tiles.length;
  const away = Math.min((k - d.at + n) % n, (d.at - k + n) % n), wild = d.lift > 0 && away <= 1;
  const s = near > 0 ? still(t, k, d.crowd, d.moving ? Math.floor(sec * (wild ? 6 : 1.6) + k * 0.7) % 2 : 0, wild, sizeFor(T * d.dpr)) : null, side = T * (1 + 2 * PAD);
  if (s) { ctx.globalAlpha = was * near; ctx.drawImage(s.under, x - T * PAD, y - T * PAD, side, side); if (t.arms[0] !== ROAD_NONE) gate(ctx, t, 0, x, y, T); }
  ctx.globalAlpha = was * d.shown;
  const here = carsOn(course, k, sec);
  here.sort((a, b) => a.y - b.y);
  for (const p of here) car(ctx, p.q, x + p.x * T, y + p.y * T, p.a, p.q === 0 ? d.lift : 0, T, d.dpr);
  ctx.globalAlpha = was;
  if (s) {
    const front = (): void => {
      const w = ctx.globalAlpha;
      ctx.globalAlpha = w * near;
      for (const a of [1, 3, 2]) if (t.arms[a] !== ROAD_NONE) gate(ctx, t, a, x, y, T);
      ctx.drawImage(s.over, x - T * PAD, y - T * PAD, side, side);
      ctx.globalAlpha = w;
    };
    if (wait) wait(front); else front();
  }
  if (d.moving) noteMotion(MOTION_FPS);
  return true;
}

/** The gate across side road `a`. */
function gate(ctx: Ctx, t: CourseTile, a: number, x: number, y: number, T: number): void {
  const [dx, dy] = SIDES[a]!, w = ROAD_WIDTH[t.arms[a]!]! / 2, cx = x + (0.5 + dx * 0.45) * T, cy = y + (0.5 + dy * 0.45) * T;
  barrier(ctx, cx - Math.abs(dy) * w * T, cy - Math.abs(dx) * w * T, cx + Math.abs(dy) * w * T, cy + Math.abs(dx) * w * T, T);
}
