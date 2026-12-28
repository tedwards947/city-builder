// The marathon's routes (docs/MARATHON_DESIGN.md §1, engine's note; EVENTS_DESIGN.md §2). Pure functions of the
// map: nothing here is saved or drawn from world.rng, and nothing runs in a tick. The card asks for the three
// offers when the player opens it (cached until the map changes); a route the player chose is kept as its tiles.
//
// A route is a loop of road tiles that starts and ends at one point (the start/finish). It may run on streets,
// avenues and highways at grade (the finder keeps to the biggest connected part; a drawn route may use any), bridges included: never on a level
// crossing, or within 2 road tiles of a hospital's or fire station's door.
//
// Finding them: from a start (the wide road nearest the middle of the residents), for each length (short 60,
// medium 110, long 180) and each of 16 directions, go a quarter of the length out, a quarter across (to either
// side) and back to the start (about half, closing the rectangle), each leg the quickest way that doesn't reuse a tile. Turns cost a little, streets more than
// wide roads, and a road beside a sight (the stadium, a landmark, a park, the fairground) a little less, so the
// legs are pulled past them. Each candidate is judged and the best of each length offered, unless it is nearly
// the same loop as one already offered. A length with no route at the first start tries the next starts.
//
// Industry: a road beside a factory costs a leg `industryCost` more and the judge marks a route down for its share
// beside industry, so routes stay out of the industrial areas (owner 2026-12-26: "that wouldnt happen IRL").
//
// Judging (lower is better): residents inside the loop (they must cross the course to leave: soft, but every
// crossing is a car held up), residents whose only road is the course, a wrong length, turns, narrow roads; less
// for each sight passed. A thin loop (one street out and the next back) is ruled out: the area inside must be at
// least `thinArea` × what a square of that length holds.

import type { World } from './World';
import { BALANCE } from '../data/balance';
import { ROAD_AVENUE, ROAD_HIGHWAY, ROAD_NONE, ROAD_STREET, TERRAIN_WATER, ZONE_R, ZONE_I, BUILDING_FIRE, BUILDING_HOSPITAL, BUILDING_FAIRGROUND, isStadiumKind } from './constants';
import { isLevelCrossing } from './rail';
import { serviceBaseKind } from './capstones';
import { isLandmarkKind } from './landmarks';
import { isLeisureKind } from './leisure';
import { trafficVolume, roadCapacity } from './TrafficData';

export type RouteSize = 'short' | 'medium' | 'long';
export const ROUTE_SIZES: readonly RouteSize[] = ['short', 'medium', 'long'];

export const MARATHON_ROUTES = {
  /** What is remembered about the routes is worked out again at least every this many ticks (10 game days; routeKey). */
  refreshTicks: 80,
  /** Target lengths in road tiles. */
  lengths: { short: 60, medium: 110, long: 180 } as Record<RouteSize, number>,
  /** A route's length may be this share of its target… */
  minLen: 0.5,
  maxLen: 1.75,
  /** Directions tried from each start. */
  directions: 16,
  /** Cost of a leg's tile: a wide road (avenue, highway) 1, a street this; a turn adds `turn`; beside a sight × `sightDiscount`. */
  streetCost: 1.4,
  turn: 0.6,
  sightDiscount: 0.8,
  /** A sight counts as passed within this many tiles of the course. */
  sightReach: 2,
  /** No route within this many road tiles of a hospital's or fire station's door. */
  serviceClear: 2,
  /** The area inside the loop must be at least this × (length / 4)², what a square of that length holds. */
  thinArea: 0.3,
  /** …or more than this share of its tiles may run beside another stretch of it. */
  sideBySide: 0.08,
  /** A candidate sharing more than this share of the shorter loop's tiles with a route already offered is not offered. */
  maxOverlap: 0.5,
  /** A tuning trial (0 as shipped): route legs follow busy roads (see context). */
  busy: 0,
  /** Candidates a length (the best by length, turns, wide roads and sights) judged on the residents they shut in. */
  closureJudged: 10,
  /** Starts tried in all (the middle first) when a length has no route. */
  starts: 6,
  /** The judge's weights (score: lower is better). */
  weight: { inside: 100, onlyRoad: 200, length: 20, turn: 0.15, narrow: 5, sight: 1.5, load: 0, industry: 40 },
  /** At most this many sights count towards a route's score (more would pull every route long). */
  sightsCounted: 4,
  /** A course tile within this many tiles of a built industrial lot is beside industry. */
  industryReach: 1,
  /**
   * A leg's tile beside industry costs this much more (× 1 + industryCost); the judge adds weight.industry × the share
   * beside it. Strong (PM, 2026-12-26: Suggest's loop on the 235k city crossed an industrial strip): on five cities,
   * 6 and 40 took Suggest's routes from up to 50% beside industry to 0–11% where another start allowed it.
   */
  industryCost: 6,
  /** While a length's best route runs more than this share beside industry, the finder tries the next starts too. */
  industryRetry: 0.1,
  /** A course tile within this many tiles of water has a waterfront view (scenery). */
  waterReach: 2,
  /**
   * For scenery, a sight must cover at least this many tiles: a 1×1 park ($300) doesn't count, or lining a route
   * with them would buy the scenery prize for about $12k (ENG3, 2026-12-26). A 2×2 park, plaza or bigger does.
   */
  scenicTiles: 4,
};

const R = MARATHON_ROUTES;

export interface MarathonRoute {
  size: RouteSize;
  /** The course in running order, from the start/finish round the loop (the last tile joins the first). */
  tiles: number[];
  /** The start/finish tile (tiles[0]). */
  start: number;
  /** Residents inside the loop (they cross it to leave), and residents whose only road is the course. */
  inside: number;
  onlyRoad: number;
  /** Share of the course on avenues or highways. */
  wide: number;
  /** Share of the course beside industry. */
  industry: number;
  turns: number;
  /** Sights within sightReach of the course: building anchors (tx, ty). */
  sights: { tx: number; ty: number; kind: number }[];
  score: number;
}

/**
 * Why a route may not use a tile: no road, a freeway, a level crossing, by a hospital's or fire station's door,
 * or no road link to the city at all.
 */
export type RoadRefusal = 'noRoad' | 'freeway' | 'crossing' | 'service' | 'apart';

/** The usable roads and the pieces level crossings and service doors cut them into. */
interface Usable {
  ok: Uint8Array;
  /** Per usable tile, its piece (−1 elsewhere); `size` is each piece's tiles, `main` the biggest. */
  part: Int32Array; size: number[]; main: number;
  /** 1 by a hospital's or fire station's door. */
  door: Uint8Array;
}

/**
 * Road tiles a route may use: the at-grade roads (bridges are roads like any other), minus level crossings and service
 * doors, on any piece with a road link (over crossings or freeways too) to the biggest one. A loop stays on one piece.
 */
function usableRoads(world: World): Usable {
  const { width: W, height: H } = world.grid, N = W * H, L = world.layers;
  const rc = L.roadClass;
  const isRoad = (i: number) => rc[i] === ROAD_STREET || rc[i] === ROAD_AVENUE || rc[i] === ROAD_HIGHWAY;
  const ok = new Uint8Array(N), door = new Uint8Array(N);
  const { roads, roadCount } = world.index;
  for (let k = 0; k < roadCount; k++) {
    const i = roads[k];
    if (isRoad(i) && !isLevelCrossing(world, i)) ok[i] = 1;
  }
  // Within serviceClear road tiles of a hospital's or fire station's door.
  for (const b of world.buildings) {
    const base = serviceBaseKind(b.kind);
    if (base !== BUILDING_FIRE && base !== BUILDING_HOSPITAL) continue;
    let front = world.buildingAccessRoads(b.tx, b.ty);
    for (const r of front) { ok[r] = 0; door[r] = 1; }
    for (let s = 0; s < R.serviceClear; s++) {
      const next: number[] = [];
      for (const c of front) forNeighbours(c, W, H, (n) => { if (ok[n] && rc[n] !== ROAD_NONE) { ok[n] = 0; door[n] = 1; next.push(n); } });
      front = next;
    }
  }
  const part = new Int32Array(N).fill(-1), size: number[] = [];
  let main = -1;
  const stack: number[] = [];
  for (let k = 0; k < roadCount; k++) {
    const i = roads[k];
    if (!ok[i] || part[i] >= 0) continue;
    const id = size.length;
    let n = 0; part[i] = id; stack.push(i);
    while (stack.length) { const c = stack.pop()!; n++; forNeighbours(c, W, H, (m) => { if (ok[m] && part[m] < 0) { part[m] = id; stack.push(m); } }); }
    size.push(n);
    if (main < 0 || n > size[main]) main = id;
  }
  if (size.length > 1) {
    // Pieces with no road link to the biggest are no part of the city. Any road tile links, and so does a freeway
    // (the road network's pieces, L.roadNet).
    const all = new Int32Array(N).fill(-1);
    let groups = 0;
    for (let k = 0; k < roadCount; k++) {
      const i = roads[k];
      if (rc[i] === ROAD_NONE || all[i] >= 0) continue;
      all[i] = groups; stack.push(i);
      while (stack.length) { const c = stack.pop()!; forNeighbours(c, W, H, (m) => { if (rc[m] !== ROAD_NONE && all[m] < 0) { all[m] = groups; stack.push(m); } }); }
      groups++;
    }
    const linked = new Set<number>(), nets = new Set<number>();
    for (let k = 0; k < roadCount; k++) { const i = roads[k]; if (part[i] === main) { linked.add(all[i]); if (L.roadNet[i]) nets.add(L.roadNet[i]); } }
    for (let k = 0; k < roadCount; k++) { const i = roads[k]; if (all[i] >= 0 && nets.has(L.roadNet[i])) linked.add(all[i]); }
    for (let k = 0; k < roadCount; k++) { const i = roads[k]; if (ok[i] && !linked.has(all[i])) { ok[i] = 0; part[i] = -1; } }
  }
  return { ok, part, size, main, door };
}

function forNeighbours(i: number, W: number, H: number, f: (n: number) => void): void {
  const x = i % W;
  if (x > 0) f(i - 1);
  if (x < W - 1) f(i + 1);
  if (i >= W) f(i - W);
  if (i < W * H - W) f(i + W);
}

/** A binary-heap Dijkstra over usable road tiles, reused between calls. */
class Search {
  dist: Float32Array; par: Int32Array; seen: Uint32Array; steps: Int32Array; run = 0;
  private hk: Float32Array; private hi: Int32Array; private hn = 0;
  constructor(n: number) {
    this.dist = new Float32Array(n); this.par = new Int32Array(n); this.seen = new Uint32Array(n); this.steps = new Int32Array(n);
    this.hk = new Float32Array(1024); this.hi = new Int32Array(1024);
  }
  reached(i: number): boolean { return this.seen[i] === this.run; }
  d(i: number): number { return this.seen[i] === this.run ? this.dist[i] : Infinity; }
  private push(k: number, i: number): void {
    if (this.hn === this.hk.length) { const k2 = new Float32Array(this.hn * 2); k2.set(this.hk); this.hk = k2; const i2 = new Int32Array(this.hn * 2); i2.set(this.hi); this.hi = i2; }
    let p = this.hn++;
    while (p > 0) { const q = (p - 1) >> 1; if (this.hk[q] <= k) break; this.hk[p] = this.hk[q]; this.hi[p] = this.hi[q]; p = q; }
    this.hk[p] = k; this.hi[p] = i;
  }
  private pop(): number {
    const top = this.hi[0], k = this.hk[--this.hn], i = this.hi[this.hn];
    let p = 0;
    for (;;) { let c = 2 * p + 1; if (c >= this.hn) break; if (c + 1 < this.hn && this.hk[c + 1] < this.hk[c]) c++; if (this.hk[c] >= k) break; this.hk[p] = this.hk[c]; this.hi[p] = this.hi[c]; p = c; }
    this.hk[p] = k; this.hi[p] = i;
    return top;
  }
  /**
   * From `from` over tiles with ok[i] and not block[i]; stop past `limit` (cost) or once `target` is settled.
   * `cost(n)` is the tile's cost; a turn adds R.turn.
   */
  flood(from: number, W: number, H: number, ok: Uint8Array, block: Uint8Array | null, cost: Float32Array, limit = Infinity, target = -1): void {
    this.run++; this.hn = 0;
    const run = this.run, dist = this.dist, par = this.par, seen = this.seen;
    seen[from] = run; dist[from] = 0; par[from] = -1; this.steps[from] = 0;
    this.push(0, from);
    const done = new Set<number>();
    while (this.hn > 0) {
      const kNow = this.hk[0];
      const c = this.pop();
      if (kNow > dist[c] + 1e-6) continue;   // stale entry
      if (c === target) return;
      if (kNow > limit) return;
      if (done.has(c)) continue;
      done.add(c);
      const pc = par[c], x = c % W;
      for (let k = 0; k < 4; k++) {
        const n = k === 0 ? (x < W - 1 ? c + 1 : -1) : k === 1 ? (x > 0 ? c - 1 : -1) : k === 2 ? c - W : c + W;
        if (n < 0 || n >= W * H || !ok[n] || (block && block[n])) continue;
        const turn = pc >= 0 && c - pc !== n - c ? R.turn : 0;
        const nd = dist[c] + cost[n] + turn;
        if (seen[n] !== run || nd < dist[n] - 1e-6) { seen[n] = run; dist[n] = nd; par[n] = c; this.steps[n] = this.steps[c] + 1; this.push(nd, n); }
      }
    }
  }
  path(to: number): number[] {
    const p: number[] = [];
    for (let c = to; c >= 0; c = this.par[c]) p.push(c);
    return p.reverse();
  }
}

export interface Ctx {
  world: World; W: number; H: number; N: number;
  part: Int32Array; size: number[]; main: number; door: Uint8Array;
  ok: Uint8Array; cost: Float32Array; pop: Float32Array; total: number;
  industryAt: Uint8Array;   // per tile: 1 within industryReach of a built industrial lot
  waterAt: Uint8Array;      // per tile: 1 within waterReach of water (a land road with a view)
  sightAt: Int32Array;   // per tile: index into sights of one sight within reach, or −1
  scenicAt: Uint8Array;  // per tile: 1 within reach of a sight of scenicTiles or more (the scenery's sights)
  sights: { tx: number; ty: number; kind: number }[];
  search: Search;
  homes: number[];       // home tiles with residents
}

function context(world: World): Ctx | null {
  const { width: W, height: H } = world.grid, N = W * H, L = world.layers;
  const { ok, part, size, main, door } = usableRoads(world);
  const pp = BALANCE.growth.popPerLevel as Record<number, number>;
  const pop = new Float32Array(N);
  const homes: number[] = [];
  let total = 0;
  const { zoned, zonedCount } = world.index;
  for (let q = 0; q < zonedCount; q++) {
    const i = zoned[q];
    if (L.zone[i] !== ZONE_R || L.devLevel[i] === 0 || L.abandoned[i] !== 0) continue;
    pop[i] = pp[L.devLevel[i]] ?? 0;
    if (pop[i] > 0) { total += pop[i]; homes.push(i); }
  }
  // Sights: the stadium, landmarks, parks and other leisure buildings, the fairground.
  const sights: Ctx['sights'] = [];
  const sightAt = new Int32Array(N).fill(-1), scenicAt = new Uint8Array(N);
  for (const b of world.buildings) {
    if (!(isStadiumKind(b.kind) || isLandmarkKind(b.kind) || isLeisureKind(b.kind) || b.kind === BUILDING_FAIRGROUND)) continue;
    const id = sights.length;
    sights.push({ tx: b.tx, ty: b.ty, kind: b.kind });
    const own = world.buildingTilesAt(b.tx, b.ty), big = own.length >= R.scenicTiles;
    for (const t of own) {
      const x = t % W, y = (t - x) / W;
      for (let yy = Math.max(0, y - R.sightReach); yy <= Math.min(H - 1, y + R.sightReach); yy++) {
        for (let xx = Math.max(0, x - R.sightReach); xx <= Math.min(W - 1, x + R.sightReach); xx++) {
          const j = yy * W + xx;
          if (ok[j] && sightAt[j] < 0) sightAt[j] = id;
          if (ok[j] && big) scenicAt[j] = 1;
        }
      }
    }
  }
  // Industry and water, near the usable roads.
  const industryAt = new Uint8Array(N), waterAt = new Uint8Array(N);
  const near = (i: number, r: number, f: (j: number) => boolean): boolean => {
    const x = i % W, y = (i - x) / W;
    for (let yy = Math.max(0, y - r); yy <= Math.min(H - 1, y + r); yy++) for (let xx = Math.max(0, x - r); xx <= Math.min(W - 1, x + r); xx++) if (f(yy * W + xx)) return true;
    return false;
  };
  for (let i = 0; i < N; i++) {
    if (!ok[i]) continue;
    if (near(i, R.industryReach, (j) => L.zone[j] === ZONE_I && L.devLevel[j] > 0 && L.abandoned[j] === 0)) industryAt[i] = 1;
    if (near(i, R.waterReach, (j) => L.terrain[j] === TERRAIN_WATER)) waterAt[i] = 1;
  }
  const cost = new Float32Array(N);
  for (let i = 0; i < N; i++) if (ok[i]) cost[i] = (L.roadClass[i] === ROAD_STREET ? R.streetCost : 1) * (sightAt[i] >= 0 ? R.sightDiscount : 1) * (industryAt[i] ? 1 + R.industryCost : 1);
  // `busy` (a tuning trial, 0 as shipped): legs follow the roads that carry traffic, a road's cost ÷ (1 + busy × its load).
  if (R.busy > 0 && world.traffic) {
    const t = world.traffic;
    for (let i = 0; i < N; i++) if (ok[i]) { const cap = roadCapacity(L.roadClass[i]); if (cap > 0) cost[i] /= 1 + R.busy * Math.min(2, trafficVolume(t, i) / cap); }
  }
  let any = false;
  for (let i = 0; i < N && !any; i++) if (ok[i]) any = true;
  if (!any) return null;
  return { world, W, H, N, ok, part, size, main, door, cost, pop, total, industryAt, waterAt, sightAt, scenicAt, sights, search: new Search(N), homes };
}

/**
 * The key for what is remembered about routes: World.growthKey (roads, zones, buildings, track, freeways and water
 * at once; homes and industry growing within `refreshTicks`). Never grid.edits (see its comment in sim/Grid.ts).
 */
export function routeKey(world: World): number {
  return world.growthKey(R.refreshTicks);
}

const ctxCache = new WeakMap<World, { edits: number; ctx: Ctx | null }>();
/** The finder's view of the map (usable roads, costs, sights, industry, water), worked out once per routeKey. */
export function routeContext(world: World): Ctx | null {
  let c = ctxCache.get(world);
  if (!c || c.edits !== routeKey(world)) { c = { edits: routeKey(world), ctx: context(world) }; ctxCache.set(world, c); }
  return c.ctx;
}

/** Why a route may not use `i` (null: it may). */
export function roadRefusal(world: World, i: number): RoadRefusal | null {
  const c = routeContext(world);
  if (c?.ok[i]) return null;
  const L = world.layers, rc = L.roadClass[i];
  if (rc !== ROAD_STREET && rc !== ROAD_AVENUE && rc !== ROAD_HIGHWAY) return L.freeway[i] !== 0 ? 'freeway' : 'noRoad';
  if (isLevelCrossing(world, i)) return 'crossing';
  // Off the main network, or by a service door: a usable-looking road the finder dropped. Near a hospital's or fire station's door?
  for (const b of world.buildings) {
    const base = serviceBaseKind(b.kind);
    if (base !== BUILDING_FIRE && base !== BUILDING_HOSPITAL) continue;
    for (const r of world.buildingAccessRoads(b.tx, b.ty)) {
      const W = world.grid.width;
      if (Math.abs(r % W - i % W) + Math.abs(Math.floor(r / W) - Math.floor(i / W)) <= R.serviceClear) return 'service';
    }
  }
  return 'apart';
}

/** What keeps a route from getting from usable tile `a` to `b` on another piece: a station's door if that alone does, else a crossing or freeway. */
export function separatedBy(c: Ctx, a: number, b: number): 'across' | 'acrossService' {
  const rc = c.world.layers.roadClass;
  const reaches = (doors: boolean): boolean => {
    const seen = new Uint8Array(c.N), stack = [a];
    seen[a] = 1;
    while (stack.length) {
      const t = stack.pop()!;
      if (t === b) return true;
      forNeighbours(t, c.W, c.H, (m) => { if (!seen[m] && rc[m] !== ROAD_NONE && (doors || !c.door[m])) { seen[m] = 1; stack.push(m); } });
    }
    return false;
  };
  return !reaches(false) && reaches(true) ? 'acrossService' : 'across';
}

/** A course's scenery: tiles by a sight of scenicTiles or more (a park, landmark, stadium, the fairground) or water, and tiles beside industry. */
export function courseScenery(c: Ctx, tiles: readonly number[]): { scenic: number[]; industrial: number[]; score: number } {
  const scenic: number[] = [], industrial: number[] = [];
  for (const t of tiles) {
    if (c.scenicAt[t] || c.waterAt[t]) scenic.push(t);
    if (c.industryAt[t]) industrial.push(t);
  }
  const n = Math.max(1, tiles.length);
  return { scenic, industrial, score: (scenic.length - industrial.length) / n };
}

/** Start tiles in the order tried: the wide road nearest the middle of the residents, then wide roads further out and by the sights. */
function starts(c: Ctx, piece: number): number[] {
  const { W, ok, world } = c, rc = world.layers.roadClass;
  let cx = 0, cy = 0;
  for (const i of c.homes) { cx += (i % W) * c.pop[i]; cy += Math.floor(i / W) * c.pop[i]; }
  if (c.total > 0) { cx /= c.total; cy /= c.total; } else { cx = W / 2; cy = c.H / 2; }
  const nearest = (px: number, py: number, wide: boolean): number => {
    let best = -1, bd = Infinity;
    for (let i = 0; i < c.N; i++) {
      if (!ok[i] || c.part[i] !== piece || (wide && rc[i] === ROAD_STREET)) continue;
      const d = (i % W - px) ** 2 + (Math.floor(i / W) - py) ** 2;
      if (d < bd) { bd = d; best = i; }
    }
    return best;
  };
  const out: number[] = [];
  const add = (i: number) => { if (i >= 0 && !out.includes(i)) out.push(i); };
  add(nearest(cx, cy, true)); add(nearest(cx, cy, false));
  for (const s of c.sights) if (isStadiumKind(s.kind) || isLandmarkKind(s.kind)) add(nearest(s.tx, s.ty, true));
  const r = Math.max(15, R.lengths.medium / 6);
  for (const [dx, dy] of [[r, 0], [-r, 0], [0, r], [0, -r]]) add(nearest(cx + dx, cy + dy, true));
  return out.slice(0, R.starts);
}

/** Residents inside the loop (no way to the biggest part of the network except across the course), and whose only road is the course. */
function judgeClosure(c: Ctx, tiles: number[]): { inside: number; onlyRoad: number } {
  const { W, H, N, world } = c, rc = world.layers.roadClass;
  const closed = new Uint8Array(N);
  for (const t of tiles) closed[t] = 1;
  // The open roads reachable from far outside: flood from every open road not enclosed… simply label the open roads' components.
  const comp = new Int32Array(N).fill(-1);
  const size: number[] = [];
  const { roads, roadCount } = world.index;
  const stack: number[] = [];
  for (let k = 0; k < roadCount; k++) {
    const i = roads[k];
    if (closed[i] || comp[i] >= 0) continue;
    const id = size.length; let n = 0; comp[i] = id; stack.push(i);
    while (stack.length) { const q = stack.pop()!; n++; forNeighbours(q, W, H, (m) => { if (rc[m] !== ROAD_NONE && !closed[m] && comp[m] < 0) { comp[m] = id; stack.push(m); } }); }
    size.push(n);
  }
  let main = 0;
  for (let k = 1; k < size.length; k++) if (size[k] > size[main]) main = k;
  let inside = 0, onlyRoad = 0;
  for (const i of c.homes) {
    let any = false, open = false, inMain = false;
    forNeighbours(i, W, H, (n) => { if (rc[n] !== ROAD_NONE && rc[n] !== ROAD_HIGHWAY) { any = true; if (!closed[n]) { open = true; if (comp[n] === main) inMain = true; } } });
    if (!any) continue;
    if (!open) onlyRoad += c.pop[i]; else if (!inMain) inside += c.pop[i];
  }
  return { inside, onlyRoad };
}

/** Twice the signed area of the loop through the tiles' centres (shoelace). */
function loopArea(tiles: readonly number[], W: number): number {
  let a = 0;
  for (let k = 0; k < tiles.length; k++) {
    const p = tiles[k], q = tiles[(k + 1) % tiles.length];
    a += (p % W) * Math.floor(q / W) - (q % W) * Math.floor(p / W);
  }
  return Math.abs(a) / 2;
}

export function turnsOf(tiles: readonly number[]): number {
  let turns = 0;
  const n = tiles.length;
  for (let k = 0; k < n; k++) { const a = tiles[(k + n - 1) % n], b = tiles[(k + 1) % n]; if (tiles[k] - a !== b - tiles[k]) turns++; }
  return turns;
}

/**
 * Whether a loop is thin: less inside than thinArea × a square of its length would hold, or more than `sideBySide` of
 * its tiles within 2 tiles of another stretch of the course (a neck: out along one street and back along the next).
 */
const NECK = 2;   // tiles: two stretches of course this close run side by side (the finder's routes)
/** For a route the player draws: only stretches right next to each other (diagonals included) run side by side. */
export const NECK_DRAWN = 1;

export function isThinLoop(tiles: readonly number[], W: number): boolean {
  return thinLoop(tiles, W) !== null;
}

/**
 * Null if the loop isn't thin; otherwise where: `neck` the tiles that run beside another stretch of it (empty when
 * the loop is thin all over, too little inside for its length). `reach` is how close counts as beside. "Another
 * stretch" is one more than 3 × reach along the loop: at reach 1 that leaves corners, staircases and a one-tile jog
 * round a block of road alone (their near tiles are at most 3 apart along the loop), while a fold onto the very next
 * tiles is caught from its third tile on.
 */
export function thinLoop(tiles: readonly number[], W: number, area = true, reach = NECK): { neck: number[] } | null {
  if (area && loopArea(tiles, W) < R.thinArea * (tiles.length / 4) ** 2) return { neck: [] };
  const at = new Map<number, number>();
  tiles.forEach((t, k) => at.set(t, k));
  const n = tiles.length;
  let beside = 0;
  const neck: number[] = [];
  for (let k = 0; k < n; k++) {
    const t = tiles[k], x = t % W;
    let near = false;
    for (let dy = -reach; dy <= reach && !near; dy++) {
      for (let dx = -reach; dx <= reach && !near; dx++) {
        if ((dx === 0 && dy === 0) || x + dx < 0 || x + dx >= W) continue;
        const j = at.get(t + dy * W + dx);
        if (j === undefined) continue;
        // Another stretch: further along the loop than the way round between them.
        if (Math.min((j - k + n) % n, (k - j + n) % n) > 3 * reach) near = true;
      }
    }
    if (near) { beside++; neck.push(t); }
  }
  return beside > R.sideBySide * n ? { neck } : null;
}

function candidates(c: Ctx, S: number, target: number, out: number[][]): void {
  const { W, H, N, ok, cost, search } = c;
  const leg = target / 4;   // out a quarter, across a quarter: the way back closes the rectangle, about half
  // From the start, every tile within reach of the first leg.
  search.flood(S, W, H, ok, null, cost, leg * 1.4);
  const reach: { i: number; d: number }[] = [];
  const far = (i: number) => (R.busy > 0 ? search.steps[i] : search.dist[i]);   // how far along a leg: tiles when legs follow busy roads
  for (let i = 0; i < N; i++) if (search.reached(i)) reach.push({ i, d: far(i) });
  const sx = S % W, sy = Math.floor(S / W);
  const firstLegs = new Map<number, number[]>();
  for (let a = 0; a < R.directions; a++) {
    const th = a * 2 * Math.PI / R.directions, ux = Math.cos(th), uy = Math.sin(th);
    let w1 = -1, bp = -Infinity;
    for (const { i, d } of reach) {
      if (Math.abs(d - leg) > leg * 0.25) continue;
      const p = (i % W - sx) * ux + (Math.floor(i / W) - sy) * uy;
      if (p > bp) { bp = p; w1 = i; }
    }
    if (w1 < 0 || firstLegs.has(w1)) continue;
    firstLegs.set(w1, search.path(w1));
  }
  for (const [w1, p1] of firstLegs) {
    const ux = w1 % W - sx, uy = Math.floor(w1 / W) - sy;
    for (const side of [1, -1]) {
      const block = new Uint8Array(N);
      for (const t of p1) block[t] = 1;
      block[w1] = 0;
      search.flood(w1, W, H, ok, block, cost, leg * 1.4);
      let w2 = -1, bq = -Infinity;
      for (let i = 0; i < N; i++) {
        if (!search.reached(i) || Math.abs(far(i) - leg) > leg * 0.25) continue;
        // To the chosen side of the first leg, and not back towards the start.
        const rx = i % W - sx, ry = Math.floor(i / W) - sy;
        const q = (rx * -uy + ry * ux) * side;
        if (q > bq) { bq = q; w2 = i; }
      }
      if (w2 < 0) continue;
      const p2 = search.path(w2);
      for (const t of p2) block[t] = 1;
      block[w2] = 0; block[S] = 0;
      search.flood(w2, W, H, ok, block, cost, Infinity, S);
      if (!search.reached(S)) continue;
      const p3 = search.path(S);
      const tiles = [...p1, ...p2.slice(1), ...p3.slice(1, -1)];
      if (tiles.length < target * R.minLen || tiles.length > target * R.maxLen) continue;
      if (new Set(tiles).size !== tiles.length) continue;
      out.push(tiles);
    }
  }
}

/** A candidate judged on the cheap measures (length, turns, wide roads, sights); `closed` adds the residents it shuts in. */
function judge(c: Ctx, size: RouteSize, tiles: number[]): MarathonRoute | null {
  if (isThinLoop(tiles, c.W)) return null;
  const rc = c.world.layers.roadClass, target = R.lengths[size];
  let wide = 0;
  const seen = new Set<number>();
  let industry = 0;
  for (const t of tiles) { if (rc[t] !== ROAD_STREET) wide++; if (c.sightAt[t] >= 0) seen.add(c.sightAt[t]); if (c.industryAt[t]) industry++; }
  const turns = turnsOf(tiles), len = tiles.length, w = R.weight;
  // `load` (a tuning trial, 0 as shipped): prefer a course that carries more of the city's traffic, per % of its road travel.
  const load = w.load > 0 ? w.load * 100 * courseLoad(c.world, tiles) : 0;
  const score = w.length * Math.abs(len - target) / target + w.turn * turns + w.narrow * (1 - wide / len) - w.sight * Math.min(R.sightsCounted, seen.size) - load + w.industry * industry / len;
  return { size, tiles, start: tiles[0], inside: 0, onlyRoad: 0, wide: wide / len, industry: industry / len, turns, sights: [...seen].map((k) => c.sights[k]), score };
}

/** Add the residents the candidate shuts in to its score (a labelling of the whole road network: the costly part). */
function judgeClosed(c: Ctx, r: MarathonRoute): void {
  const { inside, onlyRoad } = judgeClosure(c, r.tiles), total = Math.max(1, c.total), w = R.weight;
  r.inside = inside; r.onlyRoad = onlyRoad;
  r.score += w.inside * inside / total + w.onlyRoad * onlyRoad / total;
}

/** The share of the shorter loop that the two share (a short loop inside a long one is nearly the same race). */
function overlap(a: number[], b: Set<number>): number {
  let n = 0;
  for (const t of a) if (b.has(t)) n++;
  return n / Math.min(a.length, b.size);
}

/**
 * Up to three routes, one a length, in the order short, medium, long. Empty when the city has no roads to run on. They
 * are found on the biggest piece of usable road, or on the piece `near` is on (a course to replace).
 */
export function findMarathonRoutes(world: World, near?: readonly number[]): MarathonRoute[] {
  const c = routeContext(world);
  if (!c) return [];
  let best: Partial<Record<RouteSize, MarathonRoute>> = {};
  const pool: Record<RouteSize, MarathonRoute[]> = { short: [], medium: [], long: [] };
  const closedJudged = new Set<MarathonRoute>();
  // A length is done once its pick runs at most industryRetry beside industry; until then each start adds candidates.
  const done = (s: RouteSize) => best[s] !== undefined && best[s]!.industry <= R.industryRetry;
  const own = near?.find((t) => c.ok[t] === 1);
  for (const S of starts(c, own === undefined ? c.main : c.part[own])) {
    for (const size of ROUTE_SIZES) {
      if (done(size)) continue;
      const raw: number[][] = [];
      candidates(c, S, R.lengths[size], raw);
      for (const tiles of raw) { const r = judge(c, size, tiles); if (r) pool[size].push(r); }
      // The closure is judged on the best few by the cheap measures only.
      const fresh = pool[size].filter((r) => !closedJudged.has(r)).sort((a, b) => a.score - b.score).slice(0, R.closureJudged);
      for (const r of fresh) { judgeClosed(c, r); closedJudged.add(r); }
    }
    // Pick in order from all the candidates so far, each not nearly the same loop as one already picked.
    const chosen: Set<number>[] = [], picks: typeof best = {};
    for (const size of ROUTE_SIZES) {
      const sorted = pool[size].filter((r) => closedJudged.has(r)).sort((a, b) => a.score - b.score);
      const pick = sorted.find((r) => chosen.every((s) => overlap(r.tiles, s) <= R.maxOverlap));
      if (pick) { picks[size] = pick; chosen.push(new Set(pick.tiles)); }
    }
    best = picks;
    if (ROUTE_SIZES.every(done)) break;
  }
  return ROUTE_SIZES.map((s) => best[s]).filter((r): r is MarathonRoute => r !== undefined);
}

const offerCache = new WeakMap<World, { edits: number; routes: MarathonRoute[] }>();

/** The three offers (fewer if a length has none), worked out once per routeKey. */
export function marathonOffers(world: World): MarathonRoute[] {
  let c = offerCache.get(world);
  if (!c || c.edits !== routeKey(world)) { c = { edits: routeKey(world), routes: findMarathonRoutes(world) }; offerCache.set(world, c); }
  return c.routes;
}

/**
 * How much traffic the course carried on the last traffic pass: its tiles' volume as a share of all road travel in
 * the city (0–1). The route's difficulty: closing the main highway is far harder than a side avenue. 0 before any pass.
 */
export function courseLoad(world: World, tiles: readonly number[]): number {
  const t = world.traffic;
  if (!t) return 0;
  const { roads, roadCount } = world.index;
  let all = 0;
  for (let k = 0; k < roadCount; k++) all += trafficVolume(t, roads[k]);
  if (!(all > 0)) return 0;
  let on = 0;
  for (const i of tiles) on += trafficVolume(t, i);
  return on / all;
}

/**
 * How busy the course's roads are: its mean traffic per tile ÷ the city's mean on a main road (avenues and highways;
 * all roads if it has none), on the last traffic pass. 1 is a typical main road at any city size and any length (the
 * share of all the city's traffic, courseLoad, shrinks as the city grows: every route on a 154k city read ×0.75).
 * 0 before any pass.
 */
export function courseBusy(world: World, tiles: readonly number[]): number {
  const t = world.traffic;
  if (!t || tiles.length === 0) return 0;
  const avg = mainRoadMean(world, t);
  if (!(avg > 0)) return 0;
  let on = 0;
  for (const i of tiles) on += trafficVolume(t, i);
  return on / tiles.length / avg;
}

/** The city's mean traffic on a main road tile (all roads if it has none), once per traffic pass and map edit. */
const mainCache = new WeakMap<object, { version: number; edits: number; avg: number }>();
function mainRoadMean(world: World, t: NonNullable<World['traffic']>): number {
  const c = mainCache.get(t);
  if (c && c.version === t.version && c.edits === world.grid.edits) return c.avg;
  const rc = world.layers.roadClass, { roads, roadCount } = world.index;
  let main = 0, nMain = 0, all = 0;
  for (let k = 0; k < roadCount; k++) {
    const i = roads[k], v = trafficVolume(t, i);
    all += v;
    if (rc[i] === ROAD_AVENUE || rc[i] === ROAD_HIGHWAY) { main += v; nMain++; }
  }
  const avg = nMain > 0 ? main / nMain : all / Math.max(1, roadCount);
  mainCache.set(t, { version: t.version, edits: world.grid.edits, avg });
  return avg;
}

/** Whether every tile is still a road a route may use (a tile bulldozed or made a crossing breaks the course). */
export function courseIntact(world: World, tiles: readonly number[]): boolean {
  const rc = world.layers.roadClass;
  for (const i of tiles) if (rc[i] === ROAD_NONE || isLevelCrossing(world, i)) return false;
  return true;
}

/**
 * Mend a course the player broke while preparing: each broken stretch is replaced by the quickest way round between
 * the tiles either side of it that doesn't use the rest of the course. Null if any stretch has no way round (find
 * the routes again). The start/finish moves to the first tile left if it was on a broken stretch.
 */
export function mendCourse(world: World, tiles: readonly number[]): number[] | null {
  const c = routeContext(world);
  if (!c) return null;
  const n = tiles.length;
  const good = tiles.map((t) => c.ok[t] === 1);
  if (good.every(Boolean)) return [...tiles];
  if (!good.some(Boolean)) return null;
  // Rotate so the loop starts on a good tile.
  const first = good.indexOf(true);
  const loop = [...tiles.slice(first), ...tiles.slice(0, first)];
  const ok = loop.map((t) => c.ok[t] === 1);
  const out: number[] = [];
  const onCourse = new Uint8Array(c.N);
  for (let k = 0; k < n; k++) if (ok[k]) onCourse[loop[k]] = 1;
  let k = 0;
  while (k < n) {
    if (ok[k]) { out.push(loop[k]); k++; continue; }
    // A broken stretch from k: find the next good tile (cyclic; loop[0] is good).
    let e = k;
    while (e < n && !ok[e]) e++;
    const a = out[out.length - 1], b = loop[e % n];
    const block = new Uint8Array(c.N);
    for (let i = 0; i < c.N; i++) if (onCourse[i] || block[i]) block[i] = onCourse[i];
    for (const t of out) block[t] = 1;
    block[a] = 0; block[b] = 0;
    c.search.flood(a, c.W, c.H, c.ok, block, c.cost, Infinity, b);
    if (!c.search.reached(b)) return null;
    const p = c.search.path(b);
    for (const t of p.slice(1, -1)) { out.push(t); onCourse[t] = 1; }
    k = e;
  }
  if (new Set(out).size !== out.length) return null;
  return out;
}
