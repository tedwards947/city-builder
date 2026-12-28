// The marathon's drawn route (docs/MARATHON_DESIGN.md, "the player draws the route"; owner 2026-12-26). Before the
// bid the player taps points on roads; each is joined to the last by the quickest way a route may take
// (marathonRoutes: the same roads, costs and rules as the finder's), and the last back to the first closes the loop.
//
// Rules, as for the finder's routes: usable roads only (no level crossing or freeway, not by a hospital's or
// fire station's door; all on one piece of road); the loop never uses a tile twice; no more than 8% of it runs right alongside
// itself, on road tiles that touch (diagonals included: NECK_DRAWN); its length is within [lengthMin, lengthMax].
// Streets one block apart (road, one lot, road) are fine: the owner's city is built that way and their route folded
// back along the next street (owner, 2026-12-27). The finder's own routes keep its stricter rules (2 tiles, and the
// area inside): an out-and-back is the player's choice (PM, 2026-12-26).
// A loop with no place for the finish arch (two side roads near each other) is refused too.
// A refusal says why (`refusal`) and where (`refusedAt`, map tiles in order along the stretch).
//
// The draft (the points and their undo history) is the card's, not the city's: it isn't saved, and nothing here runs
// in a tick. Joining is a few searches over the roads per edit, cached until the points or the roads change
// (marathonRoutes' routeKey: not every redrawn tile).

import type { World } from './World';
import { courseBusy, courseLoad, courseScenery, findMarathonRoutes, roadRefusal, routeContext, routeKey, separatedBy, thinLoop, NECK_DRAWN, type Ctx, type RoadRefusal, type RouteSize } from './marathonRoutes';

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

/** Why a usable road can't take a point: no loop passes it, its piece is too small for one, or it is cut off from the first point's. */
export type PointRefusal = 'deadEnd' | 'small' | 'across' | 'acrossService';

/**
 * Why a point or loop isn't allowed: a tile a route may not use, a dead end (no loop can pass it: in and out would be
 * the same way), or the loop's own rules.
 */
export type DrawRefusal = RoadRefusal | PointRefusal | 'fewPoints' | 'noWay' | 'crosses' | 'thin' | 'short' | 'long' | 'noFinish';

/**
 * Whether a loop has anywhere for the finish arch (sim/marathon.ts courseHasFinish, which sets this: the finish's
 * rules are there). A loop with none is refused as 'noFinish': it would have no arch to see or drag.
 */
let finishCheck: ((world: World, tiles: readonly number[]) => boolean) | null = null;
export function setFinishCheck(fn: typeof finishCheck): void { finishCheck = fn; }

/**
 * Per usable road tile, 1 when some loop can pass it: it has a road link that isn't a bridge of the road graph (one
 * whose loss would cut the network in two). A cul-de-sac, a spur and the road out to one are 0. Cached per map edit.
 */
const loopCache = new WeakMap<Ctx, Uint8Array>();
export function loopable(c: Ctx): Uint8Array {
  let out = loopCache.get(c);
  if (out) return out;
  const { W, N, ok } = c;
  out = new Uint8Array(N);
  // Tarjan's bridges, without recursion: discovery order and low link per tile.
  const disc = new Int32Array(N).fill(-1), low = new Int32Array(N), parent = new Int32Array(N).fill(-1), next = new Uint8Array(N);
  let time = 0;
  const nb = (i: number, k: number): number => {
    const x = i % W;
    const n = k === 0 ? (x < W - 1 ? i + 1 : -1) : k === 1 ? (x > 0 ? i - 1 : -1) : k === 2 ? i - W : i + W;
    return n >= 0 && n < N && ok[n] ? n : -1;
  };
  const stack: number[] = [];
  for (let s = 0; s < N; s++) {
    if (!ok[s] || disc[s] >= 0) continue;
    disc[s] = low[s] = time++; stack.push(s);
    while (stack.length) {
      const u = stack[stack.length - 1];
      if (next[u] < 4) {
        const v = nb(u, next[u]++);
        if (v < 0) continue;
        if (disc[v] < 0) { parent[v] = u; disc[v] = low[v] = time++; stack.push(v); }
        else if (v !== parent[u]) low[u] = Math.min(low[u], disc[v]);
      } else {
        stack.pop();
        const p = parent[u];
        if (p >= 0) {
          low[p] = Math.min(low[p], low[u]);
          if (low[u] <= disc[p]) { out[u] = 1; out[p] = 1; }   // the link p–u is on a cycle (not a bridge)
        }
      }
    }
  }
  // Links back up the tree (u to an earlier tile, not its parent) are on cycles too: mark both ends.
  for (let u = 0; u < N; u++) {
    if (!ok[u]) continue;
    for (let k = 0; k < 4; k++) { const v = nb(u, k); if (v >= 0 && v !== parent[u] && parent[v] !== u) { out[u] = 1; out[v] = 1; } }
  }
  loopCache.set(c, out);
  return out;
}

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
  /** The course's share of the city's road travel on the last traffic pass. */
  load: number;
  /** How busy its roads are per tile against the city's average main road (the prize's busy-roads part). */
  busy: number;
}

/** The name for a loop of `len` tiles. */
export function sizeOfLength(len: number): RouteSize {
  return len >= D.sizes.long ? 'long' : len >= D.sizes.medium ? 'medium' : 'short';
}

/** Why usable tile `t` can't take a point of a route that has one at `like` (none yet: −1); null when it can. */
function pointRefusal(c: Ctx, t: number, like: number): PointRefusal | null {
  if (like >= 0 && c.ok[like] && c.part[t] !== c.part[like]) return separatedBy(c, like, t);
  if (c.part[t] !== c.main && c.size[c.part[t]] < D.lengthMin) return 'small';   // (a tiny city's one piece: 'short', from the loop)
  return loopable(c)[t] ? null : 'deadEnd';
}

/**
 * The nearest tile a route may use within `snap` of `tile` (itself first), or the reason `tile` can't take a point.
 * `like` is a point the route already has: the first chooses the piece of road.
 */
export function snapPoint(world: World, tile: number, like = -1): { tile: number } | { refusal: RoadRefusal | PointRefusal } {
  const c = routeContext(world);
  const { width: W, height: H } = world.grid;
  if (tile < 0 || tile >= W * H) return { refusal: 'noRoad' };
  if (!c) return { refusal: 'noRoad' };
  if (c.ok[tile]) { const why = pointRefusal(c, tile, like); return why ? { refusal: why } : { tile }; }
  // A tap on a road that isn't allowed says why, rather than jumping to the road beside it.
  const own = roadRefusal(world, tile);
  if (own !== null && own !== 'noRoad') return { refusal: own };
  const x = tile % W, y = (tile - x) / W;
  let best = -1, bd = Infinity;
  for (let dy = -D.snap; dy <= D.snap; dy++) for (let dx = -D.snap; dx <= D.snap; dx++) {
    const xx = x + dx, yy = y + dy;
    if (xx < 0 || yy < 0 || xx >= W || yy >= H) continue;
    const j = yy * W + xx, d = dx * dx + dy * dy;
    if (d < bd && c.ok[j] && !pointRefusal(c, j, like)) { bd = d; best = j; }
  }
  return best >= 0 ? { tile: best } : { refusal: 'noRoad' };
}

/** Join the points into a loop (see the header for the rules). */
export function joinPoints(world: World, pointsIn: readonly number[]): DrawnRoute {
  const c = routeContext(world);
  // Repeated taps on one tile count once.
  const points = pointsIn.filter((p, k) => k === 0 || p !== pointsIn[k - 1]);
  if (points.length > 1 && points[points.length - 1] === points[0]) points.pop();
  const base = { points: pointsIn, scenic: [] as number[], industrial: [] as number[], scenery: 0, load: 0, busy: 0 };
  const refuse = (refusal: DrawRefusal, tiles: number[], refusedAt: number[], refusedPoint?: number): DrawnRoute => {
    const s = c ? courseScenery(c, tiles) : null;
    return { ...base, tiles, ok: false, refusal, refusedAt, ...(refusedPoint !== undefined ? { refusedPoint } : {}), length: tiles.length, size: tiles.length >= D.lengthMin ? sizeOfLength(tiles.length) : null, ...(s ? { scenic: s.scenic, industrial: s.industrial, scenery: s.score } : {}) };
  };
  if (!c) return refuse('noRoad', [], [...points], 0);
  for (let k = 0; k < points.length; k++) {
    if (!c.ok[points[k]]) return refuse(roadRefusal(world, points[k]) ?? 'noRoad', [], [points[k]], pointsIn.indexOf(points[k]));
    // Every point on the first one's piece of road (an edit since may have cut it off), and that piece big enough.
    const why = pointRefusal(c, points[k], points[0]);
    if (why) return refuse(why, [], [points[k]], pointsIn.indexOf(points[k]));
  }
  if (points.length < 2) return refuse('fewPoints', [...points], []);
  const { W, H, N, ok, cost, search } = c;
  const n = points.length;
  // The legs, each the quickest way from its point to the next that uses no tile of a leg found before it and runs
  // through no other point. Legs found first take the quickest roads, so the order matters: from leg 0 first, and if
  // one has no way left, from each other leg first in turn (cheap: only when the first order fails). The loop is
  // refused only when no order joins it.
  const legsFrom = (first: number): { legs: number[][] } | { fail: number } => {
    const block = new Uint8Array(N);
    for (const p of points) block[p] = 1;
    const legs: number[][] = new Array(n);
    for (let j = 0; j < n; j++) {
      const k = (first + j) % n, a = points[k], b = points[(k + 1) % n];
      block[a] = 0; block[b] = 0;
      search.flood(a, W, H, ok, block, cost, Infinity, b);
      block[a] = 1; block[b] = 1;
      if (!search.reached(b)) return { fail: k };
      legs[k] = search.path(b);
      for (const t of legs[k]) block[t] = 1;
    }
    return { legs };
  };
  let got = legsFrom(0);
  const firstFail = 'fail' in got ? got.fail : -1;
  for (let first = 1; 'fail' in got && first < n && n <= 12; first++) got = legsFrom(first);
  if ('fail' in got) {
    // Leg 0 first, as drawn: the legs joined before the one with no way, and that leg's way over the loop (in order).
    const tiles = [points[0]];
    const block = new Uint8Array(N);
    for (const p of points) block[p] = 1;
    for (let k = 0; k < firstFail; k++) {
      const a = points[k], b = points[k + 1];
      block[a] = 0; block[b] = 0;
      search.flood(a, W, H, ok, block, cost, Infinity, b);
      block[a] = 1; block[b] = 1;
      const p = search.path(b);
      for (const t of p.slice(1)) tiles.push(t);
      for (const t of p) block[t] = 1;
    }
    const a = points[firstFail], b = points[(firstFail + 1) % n];
    search.flood(a, W, H, ok, null, cost, Infinity, b);
    if (search.reached(b)) return refuse('crosses', tiles, search.path(b));
    return refuse('noWay', tiles, [a, b]);
  }
  const tiles = [points[0]];
  for (let k = 0; k < n; k++) for (const t of got.legs[k].slice(1, k === n - 1 ? -1 : undefined)) tiles.push(t);
  const s = courseScenery(c, tiles);
  const done = { ...base, tiles, length: tiles.length, size: tiles.length >= D.lengthMin ? sizeOfLength(tiles.length) : null, scenic: s.scenic, industrial: s.industrial, scenery: s.score, load: courseLoad(world, tiles), busy: courseBusy(world, tiles) };
  if (tiles.length < D.lengthMin) return { ...done, ok: false, refusal: 'short', refusedAt: [] };
  if (tiles.length > D.lengthMax) return { ...done, ok: false, refusal: 'long', refusedAt: [] };
  const thin = thinLoop(tiles, W, false, NECK_DRAWN);
  if (thin) return { ...done, ok: false, refusal: 'thin', refusedAt: thin.neck };
  if (finishCheck && !finishCheck(world, tiles)) return { ...done, ok: false, refusal: 'noFinish', refusedAt: [] };
  return { ...done, ok: true };
}

// ── The draft: the card's points, with undo ──

interface Draft { points: number[]; undo: number[][] }
const drafts = new WeakMap<World, Draft>();
/** The joined loops, the draft's and a dragged point's apart, so the drop or a cancel needs no new join. */
const joined = new WeakMap<World, { base?: Joined; drag?: Joined }>();
interface Joined { points: readonly number[]; edits: number; route: DrawnRoute }
/** A point being dragged: point k shown at `tile` (snapped) until the drop. */
const drags = new WeakMap<World, { k: number; tile: number; points: number[] }>();
const flashes = new WeakMap<World, number>();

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
export function addDraftPoint(world: World, tile: number, at?: number): { ok: true; tile: number } | { ok: false; refusal: RoadRefusal | PointRefusal | 'full' } {
  const pts = draftPoints(world);
  if (pts.length >= D.maxPoints) return { ok: false, refusal: 'full' };
  const s = snapPoint(world, tile, pts[0] ?? -1);
  if ('refusal' in s) return { ok: false, refusal: s.refusal };
  const k = at === undefined ? pts.length : Math.max(0, Math.min(pts.length, at));
  setPoints(world, [...pts.slice(0, k), s.tile, ...pts.slice(k)]);
  return { ok: true, tile: s.tile };
}

/** A point of the draft other than `k`, which says what piece of road `k` must stay on; −1 when `k` is the only one. */
export const otherPoint = (pts: readonly number[], k: number): number => pts[k === 0 ? 1 : 0] ?? -1;

/** Move point `k` to `tile` (snapped); refused as for adding. */
export function moveDraftPoint(world: World, k: number, tile: number): { ok: true; tile: number } | { ok: false; refusal: RoadRefusal | PointRefusal } {
  const pts = draftPoints(world);
  if (k < 0 || k >= pts.length) return { ok: false, refusal: 'noRoad' };
  const s = snapPoint(world, tile, otherPoint(pts, k));
  if ('refusal' in s) return { ok: false, refusal: s.refusal };
  if (pts[k] !== s.tile) setPoints(world, pts.map((p, j) => (j === k ? s.tile : p)));
  return { ok: true, tile: s.tile };
}

/** Remove point `k`. */
export function removeDraftPoint(world: World, k: number): void {
  const pts = draftPoints(world);
  if (k >= 0 && k < pts.length) setPoints(world, pts.filter((_, j) => j !== k));
}

/** Whether Undo has a change to take back. */
export function canUndoDraft(world: World): boolean {
  return (drafts.get(world)?.undo.length ?? 0) > 0;
}

/** Undo the last change to the points (false: nothing to undo). */
export function undoDraft(world: World): boolean {
  const d = drafts.get(world);
  const prev = d?.undo.pop();
  if (!d || !prev) return false;
  d.points = prev;
  return true;
}

/** Forget the draft and its undo (the bid made). */
export function clearDraft(world: World): void {
  drafts.delete(world);
  joined.delete(world);
  drags.delete(world);
}

/** Remove every point, as one step Undo takes back (the Clear button). */
export function clearDraftPoints(world: World): void {
  if (draftPoints(world).length > 0) setPoints(world, []);
}

/**
 * While point `k` is dragged, the loop is shown as if it stood at `tile` (snapped; where no road a route may use is
 * near, where it was). Null ends the drag; the drop is moveDraftPoint.
 */
export function setDraftDrag(world: World, drag: { k: number; tile: number } | null): void {
  const pts = draftPoints(world);
  if (!drag || drag.k < 0 || drag.k >= pts.length) { drags.delete(world); return; }
  const s = snapPoint(world, drag.tile, otherPoint(pts, drag.k)), at = 'tile' in s ? s.tile : pts[drag.k];
  const was = drags.get(world);
  if (was && was.k === drag.k && was.points[drag.k] === at && was.points.length === pts.length) return;   // the same array: no new join
  drags.set(world, { k: drag.k, tile: drag.tile, points: pts.map((p, j) => (j === drag.k ? at : p)) });
}

/** A refused tap to mark on the map for a moment (the input clears it): `tile`, or null. */
export function setDraftFlash(world: World, tile: number | null): void {
  if (tile === null) flashes.delete(world); else flashes.set(world, tile);
}
/** The refused tap shown now, or −1. */
export function draftFlash(world: World): number {
  return flashes.get(world) ?? -1;
}

/** The draft's loop (with a point being dragged where it is now), joined once per change of the points or the map. Null with no points. */
export function drawnRoute(world: World): DrawnRoute | null {
  const d = drags.get(world), base = drafts.get(world)?.points;
  const dragging = !!(d && base && d.points.length === base.length);
  const pts = dragging ? d!.points : base;
  if (!pts || pts.length === 0) return null;
  const all = joined.get(world) ?? {}, j = dragging ? all.drag : all.base;
  if (j && j.points === pts && j.edits === routeKey(world)) return j.route;
  const route = joinPoints(world, pts);
  joined.set(world, { ...all, [dragging ? 'drag' : 'base']: { points: pts, edits: routeKey(world), route } });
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
