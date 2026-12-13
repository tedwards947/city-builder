// Service coverage system.
// Coverage propagates along the road network via BFS, up to `range` road hops
// per building kind. Road tiles within range and their immediate neighbors
// (propagationRange=1) receive coverage — the same pattern as power/water.
// The building's own tile is always covered regardless of road adjacency.
// The police, fire, schools and hospitals also cross freeways, getting on and
// off at ramps, freeway ends and cloverleafs (sim/serviceWalk.ts).
// ServiceSystem runs before ZoneGrowthSystem so it can gate level 2→3 growth.
//
// Kinds with a capacity (BALANCE.service.capacity; none as shipped) serve a
// limited number of residents: a home every building in reach is too full for
// is left out of that kind's coverage. See sim/serviceCapacity.ts.

import { isAccessRoad } from '../roadRules';
import { markLayerChanges } from '../layerDirty';
import { serviceBaseKind, serviceRange } from '../capstones';
import type { World } from '../World';
import { ROAD_NONE, ZONE_NONE, ZONE_R, BUILDING_POLICE, BUILDING_FIRE, BUILDING_SCHOOL, BUILDING_HOSPITAL, isFreewayPieceKind } from '../constants';
import { BALANCE } from '../../data/balance';
import { footprintTiles, footprintEdge } from '../buildingShapes';
import { serviceCapacity, seatHomes, type BuildingReach } from '../serviceCapacity';
import { landmarkSeatGroups } from '../landmarkCapacity';
import { newLandmarkSeating, recordLandmarkSeats, publishLandmarkSeats } from '../landmarkSeats';
import { runSteps, type Steps } from '../Scheduler';
import { serviceCrossesFreeways, serviceFreewayGraph, serviceRoadWalk, serviceRoadWalkOut } from '../serviceWalk';

/**
 * BFS coverage for a single service building placed at (tx, ty) of kind `kind`.
 * Returns the set of tile indices that would receive coverage.
 * Used by both ServiceSystem.update() and the renderer's hover preview.
 * `range` (road steps) defaults to the kind's range in the balance table.
 * `distOut`, if given, receives each covered tile's distance: the road steps
 * from the building to the nearest road tile the tile sits on or beside (0
 * for the building's own tiles).
 */
export function computeServiceCoverage(
  world: World,
  tx: number,
  ty: number,
  kind: number,
  range: number = serviceRange(kind) ?? 4,
  distOut?: Map<number, number>,
  rot?: number,
): Set<number> {
  const { width, height } = world.grid;
  const roadClass = world.layers.roadClass;
  const covered = new Set<number>();

  // The building's own tiles are always covered. (A kind of several tiles
  // anchored where it does not fit is treated as its anchor tile alone.)
  const own = footprintTiles(width, height, tx, ty, kind, rot ?? storedRot(world, tx, ty, kind)) ?? [ty * width + tx];
  for (const i of own) { covered.add(i); distOut?.set(i, 0); }

  // Seed BFS from road tiles at or adjacent to the building.
  // Seeding only happens from STREET or AVENUE. HIGHWAY does not activate a building.
  const visited = new Set<number>();
  const queue: Array<{ idx: number; dist: number }> = [];

  const seed = (stx: number, sty: number) => {
    if (stx < 0 || sty < 0 || stx >= width || sty >= height) return;
    const i = sty * width + stx;
    const rc = roadClass[i];
    if (!isAccessRoad(rc)) return;
    if (visited.has(i)) return;
    visited.add(i);
    queue.push({ idx: i, dist: 0 });
  };
  // From the building's own tiles (never roads once it stands, but they can
  // be while it is only being previewed), then every tile along its edge: for
  // a one-tile building, itself and its west, east, north and south.
  for (const i of own) seed(i % width, (i - (i % width)) / width);
  for (const i of footprintEdge(width, height, own)) seed(i % width, (i - (i % width)) / width);

  // Where freeways join roads, the road tiles in reach come from the walk that crosses them, nearest first.
  const graph = serviceCrossesFreeways(kind) ? serviceFreewayGraph(world) : null;
  if (graph) {
    const m = serviceRoadWalk(world, graph, queue.map((q) => q.idx), queue.length, range);
    queue.length = 0;
    for (let k = 0; k < m; k++) queue.push({ idx: serviceRoadWalkOut.tiles[k], dist: serviceRoadWalkOut.dist[k] });
  }

  let qi = 0;
  while (qi < queue.length) {
    const { idx, dist } = queue[qi++];
    const rtx = idx % width;
    const rty = (idx - rtx) / width;

    // Mark the road tile and its 1-tile neighborhood as covered.
    for (let dy = -1; dy <= 1; dy++) {
      for (let dx = -1; dx <= 1; dx++) {
        const nx = rtx + dx, ny = rty + dy;
        if (nx >= 0 && ny >= 0 && nx < width && ny < height) {
          const t = ny * width + nx;
          // The walk goes outward, so the first road tile to reach a tile is the nearest.
          if (distOut && !covered.has(t)) distOut.set(t, dist);
          covered.add(t);
        }
      }
    }

    // Expand to adjacent road tiles within range.
    if (!graph && dist < range) {
      for (const [dx, dy] of [[-1, 0], [1, 0], [0, -1], [0, 1]] as const) {
        const nx = rtx + dx, ny = rty + dy;
        if (nx < 0 || ny < 0 || nx >= width || ny >= height) continue;
        const ni = ny * width + nx;
        if (roadClass[ni] === ROAD_NONE) continue;
        if (visited.has(ni)) continue;
        visited.add(ni);
        queue.push({ idx: ni, dist: dist + 1 });
      }
    }
  }

  return covered;
}

/**
 * What the last walk of each world found, per kind with a capacity: every building's reach with distances, in
 * building order. Taken by sim/serviceCapacity.ts instead of walking the whole city again for a query (the UI's
 * full-building toasts, Inspect). Valid for the map as it was when walked (`edits`, `buildings`).
 */
export interface PublishedReaches { edits: number; buildings: number; kinds: Map<number, { capacity: number; reaches: BuildingReach[] }> }
const published = new WeakMap<World, PublishedReaches>();
export function publishedReaches(world: World): PublishedReaches | undefined {
  const p = published.get(world);
  return p && p.edits === world.grid.edits && p.buildings === world.buildings.length ? p : undefined;
}

const walkScratch = { n: 0, seen: new Uint32Array(0), covered: new Uint32Array(0), queue: new Int32Array(0), dist: new Uint32Array(0), stamp: 0 };

/** The turn of the `kind` building anchored at (tx, ty), 0 if none stands there (a placing ghost passes its own). */
function storedRot(world: World, tx: number, ty: number, kind: number): number {
  const a = ty * world.grid.width + tx;
  return world.layers.building[a] === kind ? world.buildingRot[a] : 0;
}

/**
 * The same tiles as computeServiceCoverage, as a list (in no set order), by a walk over typed arrays
 * shared between calls: several times faster on a whole-city walk (a service capstone's coverage).
 */
export function serviceCoverageTiles(
  world: World,
  tx: number,
  ty: number,
  kind: number,
  range: number = serviceRange(kind) ?? 4,
): Int32Array {
  const { width, height } = world.grid;
  const n = width * height;
  const W = walkScratch;
  if (W.n !== n) { W.n = n; W.seen = new Uint32Array(n); W.covered = new Uint32Array(n); W.queue = new Int32Array(n); W.dist = new Uint32Array(n); W.stamp = 0; }
  if (++W.stamp === 0xffffffff) { W.seen.fill(0); W.covered.fill(0); W.stamp = 1; }
  const stamp = W.stamp, seen = W.seen, covered = W.covered, queue = W.queue, dist = W.dist;
  const roadClass = world.layers.roadClass;
  const out: number[] = [];
  const cover = (t: number) => { if (covered[t] !== stamp) { covered[t] = stamp; out.push(t); } };
  const own = footprintTiles(width, height, tx, ty, kind, storedRot(world, tx, ty, kind)) ?? [ty * width + tx];
  for (const i of own) cover(i);
  let qn = 0;
  const seed = (i: number) => {
    if (!isAccessRoad(roadClass[i]) || seen[i] === stamp) return;
    seen[i] = stamp; queue[qn] = i; dist[qn++] = 0;
  };
  for (const i of own) seed(i);
  for (const i of footprintEdge(width, height, own)) seed(i);
  const graph = serviceCrossesFreeways(kind) ? serviceFreewayGraph(world) : null;
  if (graph) {
    qn = serviceRoadWalk(world, graph, queue, qn, range);
    queue.set(serviceRoadWalkOut.tiles.subarray(0, qn)); dist.set(serviceRoadWalkOut.dist.subarray(0, qn));
  }
  for (let qi = 0; qi < qn; qi++) {
    const idx = queue[qi], d = dist[qi];
    const rx = idx % width, ry = (idx - rx) / width;
    for (let y = Math.max(0, ry - 1); y <= Math.min(height - 1, ry + 1); y++) {
      for (let x = Math.max(0, rx - 1); x <= Math.min(width - 1, rx + 1); x++) cover(y * width + x);
    }
    if (graph || d >= range) continue;
    const step = (ni: number) => {
      if (roadClass[ni] === ROAD_NONE || seen[ni] === stamp) return;
      seen[ni] = stamp; queue[qn] = ni; dist[qn++] = d + 1;
    };
    if (rx > 0) step(idx - 1);
    if (rx < width - 1) step(idx + 1);
    if (ry > 0) step(idx - width);
    if (ry < height - 1) step(idx + width);
  }
  return Int32Array.from(out);
}

/** The five coverage layers, in the order ServiceSystem keeps its copies. */
const LAYER_OF_KIND: Record<number, number> = {
  [BUILDING_POLICE]: 1, [BUILDING_FIRE]: 2, [BUILDING_SCHOOL]: 3, [BUILDING_HOSPITAL]: 4,
};

/** Everything ServiceSystem remembers about one kind of service building. */
interface KindCover {
  kind: number;
  /** Every tile some building of the kind reaches, each once. */
  union: Int32Array;
  // Kinds with a capacity only (serviceCapacity > 0):
  capacity: number;
  /** Each building's reach, tiles nearest first, with distances. */
  reaches: BuildingReach[];
  /** Per tile of `union`: which building (index into `reaches`) is nearest, ties to the lower anchor. */
  nearest: Int32Array | null;
  /** Per tile: 1 for a home every building in reach is too full for. Null = nobody is turned away. */
  full: Uint8Array | null;
}

export class ServiceSystem {
  // Coverage depends only on where the roads and buildings are, plus (for a
  // kind with a capacity) on who lives in reach. So the road walks are redone
  // only when a road or building changes, the seating when that happens or
  // once a game day, and on every other tick the five layers are copied back
  // from what was worked out then.
  private _world: World | null = null;
  private _key = NaN;
  private _capacityKey = '';
  private _kinds: KindCover[] = [];
  private _final: Uint8Array[] = [];            // services, police, fire, school, hospital
  // Scratch for the road walks and the seating: sized to the map, reused.
  private _n = 0;
  private _stampCovered!: Uint32Array;
  private _stampVisited!: Uint32Array;
  private _stamp = 0;
  private _queue!: Int32Array;
  private _queueDist!: Uint16Array;
  private _outTiles!: Int32Array;
  private _outDist!: Uint16Array;
  private _seatAt!: Int32Array;
  private _nearDist!: Uint16Array;

  update(world: World): void { runSteps(this.steps(world)); }

  /**
   * update() in steps (System.steps): a pause after the fingerprint, after the walk, after each kind's seating
   * and before the layers are written, so its dear days (a walk, a full seating: ~17 ms at 1M) are several
   * pieces. The layers are written in one piece at the end: until then they are the last tick's, whole. A call
   * from outside during a pause (reachOf) runs a whole update on what is kept, which is whole at every pause.
   */
  *steps(world: World): Steps {
    const n = world.grid.width * world.grid.height;
    if (n !== this._n) {
      this._n = n;
      this._stampCovered = new Uint32Array(n);
      this._stampVisited = new Uint32Array(n);
      this._stamp = 0;
      this._queue = new Int32Array(n);
      this._queueDist = new Uint16Array(n);
      this._outTiles = new Int32Array(n);
      this._outDist = new Uint16Array(n);
      this._seatAt = new Int32Array(n);
      this._nearDist = new Uint16Array(n);
      this._final = [0, 1, 2, 3, 4].map(() => new Uint8Array(n));
      this._world = null;
    }

    // A fingerprint of everything coverage depends on: each road tile and its
    // class, each building and its kind, and the coverage ranges.
    const roadClass = world.layers.roadClass;
    const { roads, roadCount } = world.index;
    let key = 0x811c9dc5 | 0;
    const mix = (v: number) => { key = Math.imul(key ^ v, 0x9e3779b1); key ^= key >>> 15; };
    for (let k = 0; k < roadCount; k++) { mix(roads[k]); mix(roadClass[roads[k]]); }
    mix(roadCount);
    for (const b of world.buildings) {
      mix(b.ty * world.grid.width + b.tx); mix(b.kind);
      mix(serviceRange(b.kind) ?? -1);
    }
    mix(world.buildings.length);
    // The freeways too: coverage crosses them (sim/serviceWalk.ts). The pieces are buildings; their turn decides what they join.
    if (world.freewayVersion !== 0) {
      mix(world.freewayVersion);
      for (const b of world.buildings) if (isFreewayPieceKind(b.kind)) mix(b.rot ?? 0);
    }

    let capacityKey = '';
    for (const kind in BALANCE.service.coverageRange) {
      const c = serviceCapacity(+kind);
      if (c > 0) capacityKey += kind + ':' + c + ';';
    }

    yield;
    const walked = world !== this._world || key !== this._key || capacityKey !== this._capacityKey;
    if (walked) {
      this._world = world;
      this._key = key;
      this._capacityKey = capacityKey;
      this._walk(world);
      yield;
    }
    if (walked || world.tick % BALANCE.ticksPerDay === 0) {
      // Seat (only the homes can have changed since the walk); rebuild the layers if anything moved.
      const moved: boolean = yield* this._seat(world);
      if (moved || walked) this._compose();
      yield;
    }

    const L = world.layers;
    L.services.set(this._final[0]);
    markLayerChanges(world, L.services);   // the one coverage layer the map is drawn from
    L.police.set(this._final[1]);
    L.fireStation.set(this._final[2]);
    L.school.set(this._final[3]);
    L.hospital.set(this._final[4]);

    // Count covered developed zones for HUD stat.
    const services = L.services;
    const zone = world.layers.zone;
    const dev = world.layers.devLevel;
    let covered = 0;
    const { zoned, zonedCount } = world.index;
    for (let k = 0; k < zonedCount; k++) {
      const i = zoned[k];
      if (zone[i] !== ZONE_NONE && dev[i] > 0 && services[i] === 1) covered++;
    }
    world.stats.servicesCoveredZones = covered;
    // Roads and buildings are as they were at the walk (the key says so), and the layers just written are the only edits since:
    // the walk's reaches are true for the map as it stands now.
    const p = published.get(world);
    if (p) { p.edits = world.grid.edits; p.buildings = world.buildings.length; }
  }

  /**
   * One building's road walk: the same tiles, in the same order and with the
   * same distances, as computeServiceCoverage with `distOut` (a test holds
   * the two together), on reused typed arrays instead of a Set and a Map.
   * Returns how many tiles were written to _outTiles / _outDist.
   */
  private _walkOne(world: World, tx: number, ty: number, kind: number, range: number): number {
    const { width, height } = world.grid;
    const roadClass = world.layers.roadClass;
    const covered = this._stampCovered, visited = this._stampVisited;
    const stamp = ++this._stamp;
    const queue = this._queue, queueDist = this._queueDist;
    const out = this._outTiles, outDist = this._outDist;
    let m = 0, tail = 0;

    const own = footprintTiles(width, height, tx, ty, kind, storedRot(world, tx, ty, kind)) ?? [ty * width + tx];
    for (const i of own) { if (covered[i] !== stamp) { covered[i] = stamp; out[m] = i; outDist[m++] = 0; } }
    const seed = (i: number) => {
      const rc = roadClass[i];
      if (!isAccessRoad(rc) || visited[i] === stamp) return;
      visited[i] = stamp;
      queue[tail] = i; queueDist[tail++] = 0;
    };
    for (const i of own) seed(i);
    for (const i of footprintEdge(width, height, own)) seed(i);
    const graph = serviceCrossesFreeways(kind) ? serviceFreewayGraph(world) : null;
    if (graph) {
      tail = serviceRoadWalk(world, graph, queue, tail, range);
      queue.set(serviceRoadWalkOut.tiles.subarray(0, tail));
      for (let k = 0; k < tail; k++) queueDist[k] = serviceRoadWalkOut.dist[k];
    }

    for (let head = 0; head < tail; head++) {
      const idx = queue[head], dist = queueDist[head];
      const rtx = idx % width, rty = (idx - rtx) / width;
      const y0 = rty > 0 ? rty - 1 : 0, y1 = rty < height - 1 ? rty + 1 : rty;
      const x0 = rtx > 0 ? rtx - 1 : 0, x1 = rtx < width - 1 ? rtx + 1 : rtx;
      for (let y = y0; y <= y1; y++) {
        for (let x = x0, t = y * width + x0; x <= x1; x++, t++) {
          if (covered[t] !== stamp) { covered[t] = stamp; out[m] = t; outDist[m++] = dist; }
        }
      }
      if (!graph && dist < range) {
        // West, east, north, south: the order computeServiceCoverage expands in.
        if (rtx > 0)          { const ni = idx - 1;     if (roadClass[ni] !== ROAD_NONE && visited[ni] !== stamp) { visited[ni] = stamp; queue[tail] = ni; queueDist[tail++] = dist + 1; } }
        if (rtx < width - 1)  { const ni = idx + 1;     if (roadClass[ni] !== ROAD_NONE && visited[ni] !== stamp) { visited[ni] = stamp; queue[tail] = ni; queueDist[tail++] = dist + 1; } }
        if (rty > 0)          { const ni = idx - width; if (roadClass[ni] !== ROAD_NONE && visited[ni] !== stamp) { visited[ni] = stamp; queue[tail] = ni; queueDist[tail++] = dist + 1; } }
        if (rty < height - 1) { const ni = idx + width; if (roadClass[ni] !== ROAD_NONE && visited[ni] !== stamp) { visited[ni] = stamp; queue[tail] = ni; queueDist[tail++] = dist + 1; } }
      }
    }
    return m;
  }

  /** The reach of one service building, as ServiceSystem works it out. For tests. */
  reachOf(world: World, tx: number, ty: number, kind: number): BuildingReach {
    this.update(world);   // sizes the scratch arrays
    const m = this._walkOne(world, tx, ty, kind, serviceRange(kind) ?? 4);
    return { anchor: ty * world.grid.width + tx, tiles: this._outTiles.slice(0, m), dist: this._outDist.slice(0, m) };
  }

  /** Walk every service building again and gather, per kind, what it reaches. */
  private _walk(world: World): void {
    const width = world.grid.width;
    const byKind = new Map<number, { capacity: number; reaches: BuildingReach[] }>();
    for (const b of world.buildings) {
      const range = serviceRange(b.kind);
      if (range === undefined) continue; // not a service building
      // A service capstone (sim/capstones.ts) is one more building of its small kind, with no limit to its reach or its room.
      const kind = serviceBaseKind(b.kind);
      let entry = byKind.get(kind);
      if (!entry) { entry = { capacity: serviceCapacity(kind), reaches: [] }; byKind.set(kind, entry); }
      const m = this._walkOne(world, b.tx, b.ty, b.kind, range);
      entry.reaches.push({
        anchor: b.ty * width + b.tx,
        tiles: this._outTiles.slice(0, m),
        // Distances are only needed to seat people.
        dist: entry.capacity > 0 ? this._outDist.slice(0, m) : EMPTY_DIST,
        ...(kind !== b.kind ? { room: Infinity } : {}),
      });
    }

    const kinds = new Map<number, { capacity: number; reaches: BuildingReach[] }>();
    for (const [kind, entry] of byKind) if (entry.capacity > 0) kinds.set(kind, entry);
    published.set(world, { edits: world.grid.edits, buildings: world.buildings.length, kinds });

    this._kinds = [];
    const seen = this._stampCovered, nearDist = this._nearDist, out = this._outTiles;
    for (const [kind, { capacity, reaches }] of byKind) {
      // The union of the kind's reaches; for a kind with a capacity, also each tile's nearest building.
      const stamp = ++this._stamp;
      const limited = capacity > 0;
      const order = limited ? reaches.map((_, k) => k).sort((x, y) => reaches[x].anchor - reaches[y].anchor) : null;
      const nearest = limited ? this._seatAt : null;     // borrowed as scratch: building index per tile
      let m = 0;
      for (let r = 0; r < reaches.length; r++) {
        const bi = order ? order[r] : r;
        const { tiles, dist } = reaches[bi];
        for (let k = 0; k < tiles.length; k++) {
          const t = tiles[k];
          if (seen[t] !== stamp) {
            seen[t] = stamp; out[m++] = t;
            if (nearest) { nearest[t] = bi; nearDist[t] = dist[k]; }
          } else if (nearest && dist[k] < nearDist[t]) {
            nearest[t] = bi; nearDist[t] = dist[k];
          }
        }
      }
      const union = out.slice(0, m);
      let near: Int32Array | null = null;
      if (nearest) { near = new Int32Array(m); for (let k = 0; k < m; k++) near[k] = nearest[union[k]]; }
      this._kinds.push({ kind, union, capacity, reaches: limited ? reaches : [], nearest: near, full: null });
    }
  }

  /**
   * Seat the homes of every kind that has a capacity. Returns whether any
   * kind's unseated homes changed (so the layers must be rebuilt).
   *
   * Quick test first, one pass over the tiles the kind reaches: if every home
   * fits at its nearest building, that IS the seating and nobody is turned
   * away. Only otherwise is the full seating run.
   */
  private *_seat(world: World): Steps<boolean> {
    const { zone, devLevel, abandoned } = world.layers;
    const popPerLevel = BALANCE.growth.popPerLevel;
    let changed = false;
    // Residential landmarks are seated as groups (sim/landmarkSeats.ts); published when every kind is done.
    // A kind with a capacity and no building seats none of them.
    const groups = landmarkSeatGroups(world);
    const landmarkSeating = newLandmarkSeating(groups);
    const none = new Float64Array(groups.length);
    for (const kind in BALANCE.service.coverageRange) if (serviceCapacity(+kind) > 0) recordLandmarkSeats(landmarkSeating, +kind, groups, none);
    for (const entry of this._kinds) {
      if (entry.capacity <= 0 || !entry.nearest) continue;
      const { union, nearest, reaches, capacity } = entry;
      const load = new Float64Array(reaches.length);
      // With a landmark, the full seating always runs: the quick test knows only homes.
      let fits = groups.length === 0;
      for (let k = 0; k < union.length; k++) {
        const i = union[k];
        if (zone[i] !== ZONE_R || devLevel[i] === 0 || abandoned[i] !== 0) continue;
        const b = nearest[k];
        load[b] += popPerLevel[devLevel[i]] ?? 0;
        if (load[b] > (reaches[b].room ?? capacity)) { fits = false; break; }
      }
      let full: Uint8Array | null = null;
      if (!fits) {
        const seatAt = this._seatAt;
        for (let k = 0; k < union.length; k++) seatAt[union[k]] = -1;
        const groupSeated = new Float64Array(groups.length);
        const unseated = seatHomes(world, reaches, capacity, seatAt, load, groups, groupSeated);
        if (groups.length > 0) recordLandmarkSeats(landmarkSeating, entry.kind, groups, groupSeated);
        if (unseated > 0) {
          full = new Uint8Array(this._n);
          for (let k = 0; k < union.length; k++) if (seatAt[union[k]] === -2) full[union[k]] = 1;
        }
      }
      if (full || entry.full) changed = true;   // (an unchanged non-empty mask is rebuilt too: once a day at most)
      entry.full = full;
      yield;
    }
    publishLandmarkSeats(world, landmarkSeating);
    return changed;
  }

  /** Rebuild the five layers from each kind's reach, leaving out homes with no seat. */
  private _compose(): void {
    const services = this._final[0];
    for (const f of this._final) f.fill(0);
    for (const { kind, union, full } of this._kinds) {
      const layer = LAYER_OF_KIND[kind];
      const own = layer ? this._final[layer] : null;
      for (let k = 0; k < union.length; k++) {
        const t = union[k];
        // A home this kind reaches but has no seat for is not covered by it.
        if (full && full[t]) continue;
        services[t] = 1;
        if (own) own[t] = 1;
      }
    }
  }
}

const EMPTY_DIST = new Uint16Array(0);
