// The marathon's drawn route (docs/MARATHON_DESIGN.md, "the player draws the route"; owner 2026-12-26). Before the
// bid the player taps points on roads; each is joined to the last by the quickest way a route may take
// (marathonRoutes: the same roads, costs and rules as the finder's), and the last back to the first closes the loop.
//
// Rules, as for the finder's routes: usable roads only (no bridge, level crossing or freeway, not by a hospital's or
// fire station's door, on the main network); the loop never uses a tile twice; it isn't thin; its length is within
// [lengthMin, lengthMax]. A refusal says why (`refusal`) and where (`refusedAt`, map tiles).
//
// The draft (the points and their undo history) is the card's, not the city's: it isn't saved, and nothing here runs
// in a tick. Joining is a few searches over the roads per edit, cached until the points or the map change.

import type { World } from './World';
import { courseLoad, courseScenery, findMarathonRoutes, roadRefusal, routeContext, thinLoop, type RoadRefusal, type RouteSize } from './marathonRoutes';

export const MARATHON_DRAW = {
  /** A drawn loop's length in road tiles: at least this (about today's short route)… */
  lengthMin: 50,
  /** …and at most this (about today's long route). */
  lengthMax: 220,
  /** The names for ranges of length: medium from `medium` tiles, long from `long` (short below). */
  sizes: { medium: 85, long: 145 },
  /** A tap snaps to the nearest road a route may use within this many tiles. */
  snap: 2,
  /** At most this many points. */
  maxPoints: 24,
  /** Undo steps kept. */
  undoSteps: 50,
  /** Suggest a route: the finder's route of a length as this many points, more if they don't give its loop back. */
  suggestPoints: 6,
};

const D = MARATHON_DRAW;

/** Why a point or loop isn't allowed: a tile a route may not use, or the loop's own rules. */
export type DrawRefusal = RoadRefusal | 'fewPoints' | 'noWay' | 'crosses' | 'thin' | 'short' | 'long';

export interface DrawnRoute {
  points: readonly number[];
  /**
   * The loop in running order from points[0] (the start/finish). When `ok`, closed (the last tile joins the first);
   * otherwise the legs joined so far, up to the one refused.
   */
  tiles: readonly number[];
  ok: boolean;
  /** Why not, and where: map tiles to mark (the point, the stretch that crosses the loop, the neck of a thin loop). */
  refusal?: DrawRefusal;
  refusedAt?: readonly number[];
  /** The point refused (index into points), for a refusal of a point. */
  refusedPoint?: number;
  length: number;
  /** The name for the length's range (null below the minimum). */
  size: RouteSize | null;
  /** Course tiles by a sight or water, and beside industry; scenery = (scenic − industrial) ÷ length, −1 to 1. */
  scenic: readonly number[];
  industrial: readonly number[];
  scenery: number;
  /** The course's share of the city's road travel on the last traffic pass (the prize's difficulty part). */
  load: number;
}

/** The name for a loop of `len` tiles. */
export function sizeOfLength(len: number): RouteSize {
  return len >= D.sizes.long ? 'long' : len >= D.sizes.medium ? 'medium' : 'short';
}

/** The nearest tile a route may use within `snap` of `tile` (itself first), or the reason `tile` can't take a point. */
export function snapPoint(world: World, tile: number): { tile: number } | { refusal: RoadRefusal } {
  const c = routeContext(world);
  const { width: W, height: H } = world.grid;
  if (tile < 0 || tile >= W * H) return { refusal: 'noRoad' };
  if (c?.ok[tile]) return { tile };
  if (c) {
    const x = tile % W, y = (tile - x) / W;
    let best = -1, bd = Infinity;
    for (let dy = -D.snap; dy <= D.snap; dy++) for (let dx = -D.snap; dx <= D.snap; dx++) {
      const xx = x + dx, yy = y + dy;
      if (xx < 0 || yy < 0 || xx >= W || yy >= H) continue;
      const j = yy * W + xx, d = dx * dx + dy * dy;
      if (c.ok[j] && d < bd) { bd = d; best = j; }
    }
    // A tap on a road that isn't allowed says why, rather than jumping to the road beside it.
    const own = roadRefusal(world, tile);
    if (best >= 0 && own === 'noRoad') return { tile: best };
    return { refusal: own ?? 'noRoad' };
  }
  return { refusal: 'noRoad' };
}

/** Join the points into a loop (see the header for the rules). */
export function joinPoints(world: World, pointsIn: readonly number[]): DrawnRoute {
  const c = routeContext(world);
  // Repeated taps on one tile count once.
  const points = pointsIn.filter((p, k) => k === 0 || p !== pointsIn[k - 1]);
  if (points.length > 1 && points[points.length - 1] === points[0]) points.pop();
  const base = { points: pointsIn, scenic: [] as number[], industrial: [] as number[], scenery: 0, load: 0 };
  const refuse = (refusal: DrawRefusal, tiles: number[], refusedAt: number[], refusedPoint?: number): DrawnRoute => {
    const s = c ? courseScenery(c, tiles) : null;
    return { ...base, tiles, ok: false, refusal, refusedAt, ...(refusedPoint !== undefined ? { refusedPoint } : {}), length: tiles.length, size: tiles.length >= D.lengthMin ? sizeOfLength(tiles.length) : null, ...(s ? { scenic: s.scenic, industrial: s.industrial, scenery: s.score } : {}) };
  };
  if (!c) return refuse('noRoad', [], [...points], 0);
  for (let k = 0; k < points.length; k++) {
    if (!c.ok[points[k]]) return refuse(roadRefusal(world, points[k]) ?? 'noRoad', [], [points[k]], pointsIn.indexOf(points[k]));
  }
  if (points.length < 2) return refuse('fewPoints', [...points], []);
  const { W, H, N, ok, cost, search } = c;
  const block = new Uint8Array(N);
  for (const p of points) block[p] = 1;   // a leg never runs through a later point
  const tiles = [points[0]];
  for (let k = 0; k < points.length; k++) {
    const a = points[k], b = points[(k + 1) % points.length], closing = k === points.length - 1;
    block[b] = 0;
    search.flood(a, W, H, ok, block, cost, Infinity, b);
    if (!search.reached(b)) {
      // Is there a way at all? Then the only ways run over the loop drawn so far: mark where.
      search.flood(a, W, H, ok, null, cost, Infinity, b);
      if (search.reached(b)) {
        const on = new Set(tiles);
        const over = search.path(b).filter((t) => t !== a && t !== b && (on.has(t) || points.includes(t)));
        return refuse('crosses', tiles, over);
      }
      return refuse('noWay', tiles, [a, b]);
    }
    const p = search.path(b);
    for (const t of p.slice(1, closing ? -1 : undefined)) tiles.push(t);
    for (const t of p) block[t] = 1;
  }
  const s = courseScenery(c, tiles);
  const done = { ...base, tiles, length: tiles.length, size: tiles.length >= D.lengthMin ? sizeOfLength(tiles.length) : null, scenic: s.scenic, industrial: s.industrial, scenery: s.score, load: courseLoad(world, tiles) };
  if (tiles.length < D.lengthMin) return { ...done, ok: false, refusal: 'short', refusedAt: [] };
  if (tiles.length > D.lengthMax) return { ...done, ok: false, refusal: 'long', refusedAt: [] };
  const thin = thinLoop(tiles, W);
  if (thin) return { ...done, ok: false, refusal: 'thin', refusedAt: thin.neck };
  return { ...done, ok: true };
}

// ── The draft: the card's points, with undo ──

interface Draft { points: number[]; undo: number[][] }
const drafts = new WeakMap<World, Draft>();
const joined = new WeakMap<World, { points: number[]; edits: number; route: DrawnRoute }>();

/** The points drawn so far (empty with no draft). The same array until they change. */
export function draftPoints(world: World): readonly number[] {
  return drafts.get(world)?.points ?? EMPTY;
}
const EMPTY: readonly number[] = [];

function setPoints(world: World, points: number[]): void {
  const d = drafts.get(world) ?? { points: [], undo: [] };
  d.undo.push(d.points);
  if (d.undo.length > D.undoSteps) d.undo.shift();
  d.points = points;
  drafts.set(world, d);
}

/**
 * Add a point at `tile` (snapped to a road within `snap`), at the end or before point `at`. Refused with the reason
 * when no road a route may use is there, or the draft is full.
 */
export function addDraftPoint(world: World, tile: number, at?: number): { ok: true; tile: number } | { ok: false; refusal: RoadRefusal | 'full' } {
  const pts = draftPoints(world);
  if (pts.length >= D.maxPoints) return { ok: false, refusal: 'full' };
  const s = snapPoint(world, tile);
  if ('refusal' in s) return { ok: false, refusal: s.refusal };
  const k = at === undefined ? pts.length : Math.max(0, Math.min(pts.length, at));
  setPoints(world, [...pts.slice(0, k), s.tile, ...pts.slice(k)]);
  return { ok: true, tile: s.tile };
}

/** Move point `k` to `tile` (snapped); refused as for adding. */
export function moveDraftPoint(world: World, k: number, tile: number): { ok: true; tile: number } | { ok: false; refusal: RoadRefusal } {
  const pts = draftPoints(world);
  if (k < 0 || k >= pts.length) return { ok: false, refusal: 'noRoad' };
  const s = snapPoint(world, tile);
  if ('refusal' in s) return { ok: false, refusal: s.refusal };
  if (pts[k] !== s.tile) setPoints(world, pts.map((p, j) => (j === k ? s.tile : p)));
  return { ok: true, tile: s.tile };
}

/** Remove point `k`. */
export function removeDraftPoint(world: World, k: number): void {
  const pts = draftPoints(world);
  if (k >= 0 && k < pts.length) setPoints(world, pts.filter((_, j) => j !== k));
}

/** Undo the last change to the points (false: nothing to undo). */
export function undoDraft(world: World): boolean {
  const d = drafts.get(world);
  const prev = d?.undo.pop();
  if (!d || !prev) return false;
  d.points = prev;
  return true;
}

/** Forget the draft (the card closed, or the bid made). */
export function clearDraft(world: World): void {
  drafts.delete(world);
  joined.delete(world);
}

/** The draft's loop, joined once per change of the points or the map. Null with no points. */
export function drawnRoute(world: World): DrawnRoute | null {
  const pts = drafts.get(world)?.points;
  if (!pts || pts.length === 0) return null;
  const j = joined.get(world);
  if (j && j.points === pts && j.edits === world.grid.edits) return j.route;
  const route = joinPoints(world, pts);
  joined.set(world, { points: pts, edits: world.grid.edits, route });
  return route;
}

/**
 * Suggest a route: the finder's route of `size` (the nearest length on offer if none), with industry as a cost, as an
 * ordinary set of points the player can change (undoable). False when the city has no route to suggest.
 */
export function suggestDraft(world: World, size: RouteSize = 'medium'): boolean {
  const routes = findMarathonRoutes(world);
  const order: RouteSize[] = size === 'short' ? ['short', 'medium', 'long'] : size === 'long' ? ['long', 'medium', 'short'] : ['medium', 'short', 'long'];
  const route = order.map((s) => routes.find((r) => r.size === s)).find((r) => r !== undefined);
  if (!route) return false;
  const pts = pointsFor(world, route.tiles);
  if (!pts) return false;
  setPoints(world, pts);
  return true;
}

/** Points along a loop that join back into a loop a route may take: `suggestPoints` evenly spaced, more if needed. */
export function pointsFor(world: World, loop: readonly number[]): number[] | null {
  for (let n = D.suggestPoints; n <= Math.min(D.maxPoints, loop.length); n += 2) {
    const pts: number[] = [];
    for (let k = 0; k < n; k++) pts.push(loop[Math.floor(k * loop.length / n)]);
    if (joinPoints(world, pts).ok) return pts;
  }
  return null;
}
