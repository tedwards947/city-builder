// The marathon's course worked out for drawing, with no drawing in it: the way the runners take through each tile, the
// side roads that meet it, and when a crossing is clear of runners. (render/marathonRoute.ts draws the bold line on the
// map; clay/marathonArt.ts race day.)
//
// Runners go round in packs with gaps between them, and cars cross the course only in a gap: the marshals stop them
// while a pack goes by. All of it follows from the race clock alone, so nothing is kept from frame to frame.

import { ROAD_NONE } from '../../sim/constants';

/** What the art needs to know of a marathon. */
export interface MarathonView {
  phase: 'choosing' | 'preparing' | 'race';
  /** The routes on offer; the chosen one alone from `preparing` on. Each a loop of road tiles in running order, the start first. */
  routes: readonly { tiles: readonly number[]; name?: string; /** Which offer it is, 0 short to 2 long (its place in the list if left out): its colour. */ slot?: number }[];
  /** Choosing: the route picked out (index), or −1. */
  picked?: number;
  /** Race day: a wave is running (the course is closed), or not (before, between and after the waves). */
  wave?: boolean;
  /** Race day: how many spectators are out, 0–1 (the runners are there whenever a wave is on). */
  crowd?: number;
  /** Choosing: the route the player is drawing, once it has a point; `routes` is then empty. */
  draw?: RouteDraw;
  /** Where the finish is; left out, the art picks a straight stretch by the route's first tile. */
  finish?: Finish;
}

/** A route being drawn, as sim/marathon.ts gives it: map tiles throughout. The same object while nothing changes. */
export interface RouteDraw {
  /** The points tapped, in order; the first is the start and finish. */
  points: readonly number[];
  /** The course so far, in running order: a closed loop, or the legs joined up to the one that was refused. */
  loop: readonly number[];
  /** The loop is allowed. */
  ok: boolean;
  /** What to mark as not allowed; empty when the loop is only too short or too long. */
  refused: readonly number[];
  /** Tiles of the loop near a sight or water, and beside industry (a tile can be both). */
  scenic: readonly number[];
  industrial: readonly number[];
}

/** The finish the player can move, as sim/marathon.ts gives it. The same object while nothing changes. */
export interface Finish {
  /** The course tile the arch stands on. */
  tile: number;
  /** The side roads' tiles where most of the crowd gathers. */
  doors: readonly number[];
  /** The player is dragging it: `tile` is where it would land. */
  moving?: boolean;
  /** Dragging: false where it can't be put down (it goes back to `tile`). */
  ok?: boolean;
  /** Dragging: the map tile under the pointer or finger. */
  pointer?: number;
  /** Dragging: few of the crowd could get here. */
  hard?: boolean;
}

/** N, E, S, W as [dx, dy]; a side's opposite is (k + 2) % 4. */
export const SIDES = [[0, -1], [1, 0], [0, 1], [-1, 0]] as const;

export interface CourseTile {
  i: number; x: number; y: number;
  /** The side the runners come in by and the side they leave by (indices into SIDES). */
  from: number; to: number;
  /** The road's class, and the classes of the side roads that meet the course here (N, E, S, W; ROAD_NONE where none does, or where the course goes). */
  cls: number;
  arms: readonly number[];
  /** A road goes straight across: cars may cross in the gaps. */
  crossing: boolean;
  /** How near the closest side road is, in tiles along the course (0 = here). */
  corner: number;
}

export interface Course {
  tiles: CourseTile[];
  /** Map tile → its place in `tiles`. */
  at: Map<number, number>;
  /** The tiles just outside a side road's end: map tile → course tile and the side it lies on. */
  approach: Map<number, { k: number; side: number }>;
  /** Where the finish line and its arch stand (an index into `tiles`): where the player put it, or a straight stretch by the route's first tile. −1: in the player's hand, and not known where it was. */
  start: number;
  /** How far each tile is, along the course, from where the crowd gathers (the finish and its doors); null: it is spread evenly. */
  gather: readonly number[] | null;
  /** A pack and the gap behind it, in tiles; a whole number of them goes round the loop. */
  pack: number;
}

/** The course along `route` on a map `width` tiles wide; `road(x, y)` is the drawn road class of a tile. */
export function layCourse(route: readonly number[], width: number, road: (x: number, y: number) => number, finish?: Finish): Course {
  const n = route.length, at = new Map<number, number>(), approach = new Map<number, { k: number; side: number }>();
  route.forEach((i, k) => at.set(i, k));
  const side = (a: number, b: number): number => {
    const dx = b % width - a % width, dy = Math.floor(b / width) - Math.floor(a / width);
    return Math.max(0, SIDES.findIndex(([u, v]) => u === Math.sign(dx) && v === Math.sign(dy)));
  };
  const tiles = route.map((i, k): CourseTile => {
    const x = i % width, y = Math.floor(i / width), to = side(i, route[(k + 1) % n]), from = side(i, route[(k + n - 1) % n]);
    const arms = SIDES.map(([dx, dy], s) => (s === from || s === to || at.has(i + dx + dy * width) ? ROAD_NONE : road(x + dx, y + dy)));
    return { i, x, y, from, to, cls: road(x, y), arms, crossing: (from + 2) % 4 === to && arms.filter((a) => a !== ROAD_NONE).length === 2, corner: 99 };
  });
  tiles.forEach((t, k) => {
    for (let d = 0; d < Math.min(n, 9) && t.corner > d; d++) if ([k + d, k - d + n].some((q) => tiles[q % n].arms.some((a) => a !== ROAD_NONE))) t.corner = d;
    t.arms.forEach((a, s) => { if (a !== ROAD_NONE) approach.set(t.i + SIDES[s][0] + SIDES[s][1] * width, { k, side: s }); });
  });
  return { tiles, at, approach, start: finish?.moving ? -1 : at.get(finish?.tile ?? -1) ?? startOf(tiles), gather: finish && !finish.moving ? gathering(n, [at.get(finish.tile), ...finish.doors.map((d) => approach.get(d)?.k)]) : null, pack: n / Math.max(1, Math.round(n / PACK)) };
}

/**
 * The straight tile nearest the route's first one with no side road at it (the sim's start is often a street corner).
 * A stretch that runs up or down the map, where the arch faces us, is worth three tiles more of a walk.
 */
function startOf(tiles: readonly CourseTile[]): number {
  const n = tiles.length;
  let best = 0, cost = Infinity;
  for (let d = 0; d <= Math.min(8, n >> 1); d++) for (const k of [d, (n - d) % n]) {
    const t = tiles[k], c = d + (SIDES[t.to][0] === 0 ? 0 : 3);
    if ((t.from + 2) % 4 === t.to && t.corner > 0 && c < cost) { best = k; cost = c; }
  }
  return best;
}

/** For each of a loop's `n` tiles, how far the nearest of `spots` is. */
function gathering(n: number, spots: readonly (number | undefined)[]): number[] {
  const out = new Array<number>(n).fill(99);
  for (const s of spots) if (s !== undefined) for (let d = -8; d <= 8; d++) { const k = mod(s + d, n); out[k] = Math.min(out[k], Math.abs(d)); }
  return out;
}

/**
 * Where on tile `t` the arch stands: its middle (in tiles from the tile's corner) and whether the road runs up and down
 * there. On a plain straight tile, the tile's middle. At a junction or on a bend it stands at the tile's edge, where the
 * road is straight again and no car turns into its legs; on a bend, on the side where it faces us.
 */
export function archPlace(t: CourseTile): { x: number; y: number; upright: boolean } {
  const straight = (t.from + 2) % 4 === t.to, up = (s: number): boolean => SIDES[s][0] === 0;
  if (straight && t.arms.every((a) => a === ROAD_NONE)) return { x: 0.5, y: 0.5, upright: up(t.to) };
  const s = straight ? (up(t.to) ? 0 : t.from) : up(t.from) ? t.from : t.to;
  return { x: 0.5 + SIDES[s][0] * 0.45, y: 0.5 + SIDES[s][1] * 0.45, upright: up(s) };
}

/** Runners' pace (tiles a second), about how long a pack and its gap are, and the gap (tiles). */
export const PACE = 0.3, GAP = 2.8;
const PACK = 9;

const mod = (a: number, n: number): number => ((a % n) + n) % n;

/** Whether a runner `s` tiles from the start at `sec` belongs to a pack (not in the gap behind it). */
export function inPack(c: Course, s: number, sec: number): boolean { return mod(s - PACE * sec, c.pack) < c.pack - GAP; }

/** A crossing's turn: seconds since tile `k` was last clear of runners, how long it stays clear, and the time from one turn to the next. */
export function crossingTurn(c: Course, k: number, sec: number): { since: number; clear: number; every: number } {
  const u = mod(k - PACE * sec, c.pack);
  return { since: mod(c.pack - 1 - u, c.pack) / PACE, clear: (GAP - 1) / PACE, every: c.pack / PACE };
}

/** Where a car is that waits as number `q` in its lane: tiles from the middle of the crossing in its own direction (−1.5 to 1.5), or null while it is not there. */
export function crossingCar(q: number, turn: { since: number; clear: number; every: number }, late: number): number | null {
  const stop = -0.68 - q * 0.36, go = 0.3 + q * 0.55;
  if (turn.since >= go) {
    const x = turn.since - go, d = stop + (x < 1 ? 0.55 * x * x : 1.1 * x - 0.55);
    if (d < 1.5) return d;
  } else return stop;
  // The next one to wait here drives up while the runners pass, each a while after the one before.
  const came = turn.clear + 2 + q * 4 + late * 3, x = turn.since - came;
  if (x < 0) return null;
  const far = stop + 1.5, t = Math.min(1, x * 0.55 / Math.max(0.05, far));
  return -1.5 + far * (1 - (1 - t) * (1 - t));
}

/** The point `f` (0–1) of the way through a tile, `off` tiles to the runners' left: x, y in the tile, and their heading. */
export function courseAt(from: number, to: number, f: number, off: number): { x: number; y: number; dx: number; dy: number } {
  const [ax, ay] = SIDES[from], [bx, by] = SIDES[to];
  if ((from + 2) % 4 === to || from === to) return { x: 0.5 + bx * (f - 0.5) + by * off, y: 0.5 + by * (f - 0.5) - bx * off, dx: bx, dy: by };
  // A quarter turn about the tile's corner between the two sides.
  const a = f * Math.PI / 2, s = Math.sin(a), c = Math.cos(a), cx = 0.5 + (ax + bx) / 2, cy = 0.5 + (ay + by) / 2;
  const dx = -ax * c + bx * s, dy = -ay * c + by * s;
  return { x: cx - bx * 0.5 * c - ax * 0.5 * s + dy * off, y: cy - by * 0.5 * c - ay * 0.5 * s - dx * off, dx, dy };
}
