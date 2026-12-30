// The yearly car cruise worked out, with no drawing in it (clay/cruiseArt.ts draws it): where each old car is on the loop,
// and when the lowrider hops. All of it follows from the game clock, so nothing is kept from frame to frame or saved.

import { courseAt, type Course, type CourseTile } from './marathonCourse';
import { laneCentres } from './roads';

/** Tiles a second, and tiles from one car to the next (at least). */
export const CRUISE_PACE = 0.34, CRUISE_GAP = 0.92;
/** The lowrider hops about this often (seconds), and the hop: three, each lower than the last, and a wobble as it settles: [seconds, height]. */
const EVERY = 14, HOPS: readonly (readonly [number, number])[] = [[0.62, 1], [0.56, 0.85], [0.48, 0.55], [0.26, 0.16], [0.2, 0.07]], REST = 0.05;
export const HOP_SECONDS = HOPS.reduce((a, [s]) => a + s + REST, 0);

const mod = (a: number, n: number): number => ((a % n) + n) % n;
const hash = (n: number): number => { let h = Math.imul(n ^ 0x9e3779b9, 0x85ebca6b); h ^= h >>> 13; h = Math.imul(h, 0xc2b2ae35); return ((h ^ (h >>> 16)) >>> 0) / 4294967296; };

/** How full the pavements look for a crowd of 0 to 1: a loop with few shops is still a small street party (owner's PM, 2026-12-29). */
export const crowdShown = (crowd: number): number => 0.5 + 0.5 * Math.max(0, Math.min(1, crowd));

/** How many cars a loop has. Car 0 is the lowrider. */
export const cruiseCars = (c: Course): number => Math.max(1, Math.floor(c.tiles.length / CRUISE_GAP));
/** How far along the loop car `q` is, in tiles. */
export const cruiseAt = (c: Course, q: number, sec: number): number => mod(sec * CRUISE_PACE + q * c.tiles.length / cruiseCars(c), c.tiles.length);

/** How far to the left of the road's middle they drive: down the middle of a street, on the right of an avenue's median. */
const lane = (t: CourseTile): number => { if (t.cls < 2) return 0; const l = laneCentres(t.cls); return -l.reduce((a, v) => a + Math.abs(v), 0) / l.length; };

/** A car `s` tiles along: its place in tile `k` (tiles from its corner) and its heading in radians, clockwise from east. */
export function cruisePlace(c: Course, s: number): { k: number; x: number; y: number; a: number } {
  const n = c.tiles.length, k = Math.floor(s) % n, f = s - Math.floor(s), t = c.tiles[k]!, here = lane(t);
  // From one kind of road to the next, they drift over: half of the way on each side of the join.
  const next = lane(c.tiles[f < 0.5 ? (k + n - 1) % n : (k + 1) % n]!), off = here + (next - here) * Math.abs(f - 0.5);
  const p = courseAt(t.from, t.to, f, off);
  return { k, x: p.x, y: p.y, a: Math.atan2(p.dy, p.dx) };
}

/** Whether the loop runs straight left to right (or back) at `s` tiles: where a hop can be seen. */
const level = (c: Course, s: number): boolean => { const t = c.tiles[Math.floor(mod(s, c.tiles.length))]!; return t.from % 2 === 1 && t.to % 2 === 1; };

/** When the hop of turn `q` starts: its own moment, or the first one after it with a left-to-right street for the whole hop. Null: this turn has none. */
export function hopStart(c: Course, q: number): number | null {
  const from = q * EVERY + hash(q * 31 + 7) * 4;
  for (let d = 0; d <= 7; d += 0.5) {
    const s = (from + d) * CRUISE_PACE;
    if ([0, 0.5, 1].every((f) => level(c, s + f * HOP_SECONDS * CRUISE_PACE))) return from + d;
  }
  return null;
}

/** How far up the lowrider's nose is at `sec`, 0 to 1. */
export function hopLift(c: Course, sec: number): number {
  const at = hopStart(c, Math.floor(sec / EVERY));
  if (at === null) return 0;
  let u = sec - at;
  for (const [len, high] of HOPS) {
    if (u < 0) return 0;
    if (u < len) return high * Math.pow(Math.sin(Math.PI * u / len), 0.75);
    u -= len + REST;
  }
  return 0;
}
