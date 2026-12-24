// Outside connections (CONNECTIONS_DESIGN.md): the fixed points on the edges
// of the map where a highway or a rail line can join the region.
//
//   WHAT A POINT IS  Data only: a kind ('highway' or 'rail') and an edge tile
//                    (never a corner). Nothing is built there. The stub and
//                    the sign are drawn off the map; the player joins a point
//                    by building a highway (or ground track) onto its tile.
//   HOW MANY         By map size (BALANCE.connections.counts). Maps smaller
//                    than `minSize` get none.
//   WHERE            Spread over the edges, apart from each other and from
//                    the corners, on dry land (never beach) with dry land behind it, and on
//                    the land the middle of the map belongs to where there is
//                    room. Chosen from the city's seed with a generator of
//                    their own: `world.rng` is not touched.
//   THE TILE         Reserved: a highway point's tile takes a highway and
//                    nothing else; a rail point's tile takes ground track and
//                    nothing else. No zone, building, other road or water.
//                    (A subway may pass under either.)
//   OLD MAPS         A save with no points gets them on load (and a map built
//                    by a generator, when it calls resetConnections): a
//                    highway or ground track that already runs to the edge
//                    becomes a point first, up to the map's count; the rest
//                    are chosen as above, from the map as it then is.
//   NEW MAPS         (FREEWAY_DESIGN.md §8, phase 7b; owner 2026-12-04.) A map
//                    generated from now on keeps ONE highway point (the first
//                    of those above, where it always was) and its rail points,
//                    and gets FREEWAY points for the rest: 1, 2 or 4 by size
//                    (BALANCE.connections.freeway.points). Each has the
//                    population it opens at (`unlockAt`: 20k, 40k, 80k, 120k,
//                    in the order chosen). It is on the map from day one, shown
//                    locked; a locked point carries nothing even with a freeway
//                    on it. Only its two mouth tiles are reserved: the land in
//                    front is the player's to plan. Saves, the tutorial map
//                    and the title city keep the points they have.
//
// What travels through a point is in sim/connectionTraffic.ts (the highway)
// and sim/connectionRail.ts (which rail points are open).

import type { World } from './World';
import { BALANCE } from '../data/balance';
import { BUILDING_NONE, RAIL_GROUND, RAIL_SURFACE, ROAD_HIGHWAY, ROAD_NONE, TERRAIN_SAND, TERRAIN_WATER, ZONE_NONE } from './constants';
import { mulberry32 } from './rng';
import { mapKindFor } from './terrainGen';
import { hasFreeway, isFreewayCorner, isFreewayLead, freewayUnit } from './freeway';

/**
 * 'freeway' (FREEWAY_DESIGN.md §8, phase 7a): a 2-tile MOUTH on the edge, on the freeway's level. The point's
 * `tile` and the next edge tile along (east of it on the north and south edges, south of it on the east and west
 * edges) are the mouth. It is joined when one freeway pair lies on exactly those two tiles: the end of a run that
 * comes to the edge. Its trips enter and leave on that pair's lead tile (a freeway node). New maps generate them
 * (generateConnections with `newMap`); addFreewayConnection adds one by hand for ?debug=true and tests.
 */
export type ConnectionKind = 'highway' | 'rail' | 'freeway';

/** The edge of the map a point is on. */
export const EDGE_N = 0, EDGE_E = 1, EDGE_S = 2, EDGE_W = 3;

export interface Connection {
  kind: ConnectionKind;
  /** Its edge tile (index into the layers). */
  tile: number;
  /** EDGE_N, EDGE_E, EDGE_S or EDGE_W: the side the region is on. */
  edge: number;
  /** A freeway point only: the population the city must have reached before it opens. Missing or 0: open from the start. */
  unlockAt?: number;
}

/** The edge a non-corner edge tile is on, or -1 for any other tile. */
export function edgeOf(width: number, height: number, tile: number): number {
  if (!Number.isInteger(tile) || tile < 0 || tile >= width * height) return -1;
  const x = tile % width, y = (tile - x) / width;
  const onX = x === 0 || x === width - 1, onY = y === 0 || y === height - 1;
  if (onX === onY) return -1;   // inside the map, or a corner
  return y === 0 ? EDGE_N : x === width - 1 ? EDGE_E : y === height - 1 ? EDGE_S : EDGE_W;
}

/** One step inward from an edge: the change in tile index. */
function inwardStep(width: number, edge: number): number {
  return edge === EDGE_N ? width : edge === EDGE_E ? -1 : edge === EDGE_S ? -width : 1;
}

/** Highway and rail points a map of this size has. */
export function connectionCounts(width: number, height: number): { highway: number; rail: number } {
  const C = BALANCE.connections, size = Math.min(width, height);
  if (size < C.minSize || C.counts.length === 0) return { highway: 0, rail: 0 };
  const row = C.counts.find((r) => size <= r.upTo) ?? C.counts[C.counts.length - 1];
  return { highway: row.highway, rail: row.rail };
}

/** Freeway points a NEW map of this size gets (BALANCE.connections.freeway.points). None below its `minSize`. */
export function freewayPointCount(width: number, height: number): number {
  const C = BALANCE.connections, rows = C.freeway.points, size = Math.min(width, height);
  if (size < Math.max(C.minSize, C.freeway.minSize) || rows.length === 0) return 0;
  const row = rows.find((r) => size <= r.upTo) ?? rows[rows.length - 1];
  return Math.max(0, Math.min(row.count, C.freeway.unlockAt.length));
}

/**
 * Whether point `c` is still locked: a freeway point whose `unlockAt` the city has not reached. The highest
 * population it has been credited for counts, so a point stays open if the city shrinks (as the freeway unlock).
 */
export function connectionLocked(world: World, c: Connection): boolean {
  const need = c.kind === 'freeway' ? c.unlockAt ?? 0 : 0;
  return need > 0 && Math.max(world.stats.population, world.politics.peakPopulation) < need;
}

/**
 * The population a locked freeway point opens at, for the refusal to name: the point on tile `i` if there is one,
 * else the soonest of the map's locked ones. 0 if that point is open, or none is locked.
 */
export function freewayLockAt(world: World, i: number | null): number {
  const on = i === null ? null : connectionOn(world, i);
  const points = on?.kind === 'freeway' ? [on] : world.connections.filter((c) => c.kind === 'freeway');
  const locked = points.filter((c) => connectionLocked(world, c)).map((c) => c.unlockAt!);
  return locked.length ? Math.min(...locked) : 0;
}

/** The population the locked freeway mouth on or beside tile (tx, ty) opens at; 0 if there is none. */
export function lockedMouthBeside(world: World, tx: number, ty: number): number {
  const { width, height } = world.grid;
  for (const [dx, dy] of [[0, 0], [1, 0], [-1, 0], [0, 1], [0, -1]]) {
    const x = tx + dx, y = ty + dy;
    if (x < 0 || y < 0 || x >= width || y >= height) continue;
    const c = connectionOn(world, y * width + x);
    if (c?.kind === 'freeway' && connectionLocked(world, c)) return c.unlockAt!;
  }
  return 0;
}

/** One step along an edge, to the second tile of a freeway point's mouth: the change in tile index. */
function alongStep(width: number, edge: number): number {
  return edge === EDGE_N || edge === EDGE_S ? 1 : width;
}

/** The two tiles of a freeway point's mouth: its `tile` and the next one along the edge. For any other kind, its one tile. */
export function connectionTiles(world: World, c: Connection): number[] {
  return c.kind === 'freeway' ? [c.tile, c.tile + alongStep(world.grid.width, c.edge)] : [c.tile];
}

/** The point on tile `i`, if there is one (either tile of a freeway point's mouth). */
export function connectionOn(world: World, i: number): Connection | null {
  for (const c of world.connections) {
    if (c.tile === i) return c;
    if (c.kind === 'freeway' && c.tile + alongStep(world.grid.width, c.edge) === i) return c;
  }
  return null;
}

/**
 * The lead tile of the freeway pair that joins freeway point `c` and carries its trips, or -1 if it is not joined
 * or still locked: one pair must lie on exactly the mouth's two tiles. Its node is where the point's trips enter and leave.
 */
export function freewayEntryLead(world: World, c: Connection): number {
  return connectionLocked(world, c) ? -1 : freewayMouthLead(world, c);
}

/** As freewayEntryLead, but for a locked point too: the lead tile of the pair standing on the mouth, or -1. */
export function freewayMouthLead(world: World, c: Connection): number {
  if (c.kind !== 'freeway') return -1;
  const [a, b] = connectionTiles(world, c);
  if (!hasFreeway(world, a) || isFreewayCorner(world, a)) return -1;
  const unit = freewayUnit(world, a);
  if (unit.length !== 2 || !unit.includes(b)) return -1;
  return isFreewayLead(world, a) ? a : b;
}

/** The freeway points that carry traffic: those a freeway pair stands on. None in the tutorial city. */
export function openFreeways(world: World): Connection[] {
  if (world.connections.length === 0 || world.tutorial) return [];
  return world.connections.filter((c) => c.kind === 'freeway' && freewayEntryLead(world, c) >= 0);
}

/** Whether trips may start and end on the freeway node of tile `i`: only the lead tile of an open freeway point's pair. */
export function isFreewayEntryTile(world: World, i: number): boolean {
  if (world.connections.length === 0 || world.tutorial) return false;
  for (const c of world.connections) if (c.kind === 'freeway' && freewayEntryLead(world, c) === i) return true;
  return false;
}

/**
 * Add a freeway point whose mouth is edge tile `tile` and the next one along (connectionTiles). False if either
 * is not a plain edge tile, they are not on one edge, or a point or a freeway is already on one of them. For ?debug=true and
 * tests: no map generates freeway points yet (phase 7b).
 */
export function addFreewayConnection(world: World, tile: number): boolean {
  const { width, height } = world.grid;
  const edge = edgeOf(width, height, tile);
  if (edge < 0) return false;
  const second = tile + alongStep(width, edge);
  if (edgeOf(width, height, second) !== edge) return false;
  if (connectionOn(world, tile) || connectionOn(world, second)) return false;
  if (world.layers.freeway[tile] !== 0 || world.layers.freeway[second] !== 0) return false;   // a deck is already on the mouth
  world.connections = [...world.connections, { kind: 'freeway', tile, edge }];
  return true;
}

/** Whether tile `i` is a point of another kind than `kind` (so `kind`'s road or track may not go there). Null kind: any point. */
export function reservedAgainst(world: World, i: number, kind: ConnectionKind | null): boolean {
  const c = world.connections.length > 0 ? connectionOn(world, i) : null;
  return c !== null && c.kind !== kind;
}

/** Whether the point has been joined: a highway (or ground track) stands on its tile. */
export function isJoined(world: World, c: Connection): boolean {
  if (c.kind === 'freeway') return freewayMouthLead(world, c) >= 0;
  // A highway specifically (an outside connection's road), not "limited access": sim/roadRules.ts.
  return c.kind === 'highway' ? world.layers.roadClass[c.tile] === ROAD_HIGHWAY : (world.layers.rail[c.tile] & RAIL_GROUND) !== 0;
}

const NO_POINTS: readonly Connection[] = [];

/**
 * The highway points that carry traffic (sim/connectionTraffic.ts): those a
 * highway stands on. None in the tutorial city, where the stub is only the
 * road in.
 */
export function openHighways(world: World): readonly Connection[] {
  if (world.connections.length === 0 || world.tutorial) return NO_POINTS;
  const road = world.layers.roadClass;
  let all = true, any = false;
  for (const c of world.connections) {
    if (c.kind === 'highway' && road[c.tile] === ROAD_HIGHWAY) any = true; else all = false;
  }
  if (!any) return NO_POINTS;
  return all ? world.connections : world.connections.filter((c) => c.kind === 'highway' && road[c.tile] === ROAD_HIGHWAY);
}

/** Whether trips may start and end on highway tile `i`: only on an open highway point. Every other highway tile has no doors. */
export function isEntryTile(world: World, i: number): boolean {
  if (world.connections.length === 0 || world.tutorial) return false;
  for (const c of world.connections) if (c.tile === i) return c.kind === 'highway' && world.layers.roadClass[i] === ROAD_HIGHWAY;
  return false;
}

export interface ConnectionStatus extends Connection {
  tx: number;
  ty: number;
  /** A highway (or ground track) stands on its tile; for a freeway point, a freeway pair on its mouth. */
  joined: boolean;
  /** Every tile of the point: one, or a freeway point's two mouth tiles (for the art: draw the mouth across both). */
  tiles: number[];
  /** A freeway point the city is still too small for (connectionLocked): draw it greyed. It carries nothing, joined or not. */
  locked: boolean;
  /** The population a freeway point opens at; 0 for a point with no lock. */
  unlockAt: number;
}

/** Every point, with where it is and whether it is joined. For the map art, the overlay and Inspect. */
export function connectionStatus(world: World): ConnectionStatus[] {
  const { width } = world.grid;
  return world.connections.map((c) => ({
    ...c, tx: c.tile % width, ty: (c.tile - c.tile % width) / width, joined: isJoined(world, c), tiles: connectionTiles(world, c),
    locked: connectionLocked(world, c), unlockAt: c.kind === 'freeway' ? c.unlockAt ?? 0 : 0,
  }));
}

/** Every edge tile but the corners, in a fixed order: north (west to east), east (north to south), south, west. */
function edgeTiles(width: number, height: number): number[] {
  const out: number[] = [];
  for (let x = 1; x < width - 1; x++) out.push(x);
  for (let y = 1; y < height - 1; y++) out.push(y * width + width - 1);
  for (let x = 1; x < width - 1; x++) out.push((height - 1) * width + x);
  for (let y = 1; y < height - 1; y++) out.push(y * width);
  return out;
}

/**
 * The land the middle of the map belongs to: 1 on each of its tiles. If the
 * middle is water, the biggest piece of land instead. (Land joined by its
 * sides; a bridge does not count.)
 */
function mainLand(world: World): Uint8Array {
  const { width, height } = world.grid;
  const terrain = world.layers.terrain;
  const n = width * height;
  const label = new Int32Array(n);
  const queue = new Int32Array(n);
  let next = 0, best = 0, bestSize = 0;
  for (let s = 0; s < n; s++) {
    if (label[s] !== 0 || terrain[s] === TERRAIN_WATER) continue;
    const id = ++next;
    let head = 0, tail = 0;
    queue[tail++] = s; label[s] = id;
    while (head < tail) {
      const i = queue[head++];
      const x = i % width;
      if (x > 0 && label[i - 1] === 0 && terrain[i - 1] !== TERRAIN_WATER) { label[i - 1] = id; queue[tail++] = i - 1; }
      if (x < width - 1 && label[i + 1] === 0 && terrain[i + 1] !== TERRAIN_WATER) { label[i + 1] = id; queue[tail++] = i + 1; }
      if (i >= width && label[i - width] === 0 && terrain[i - width] !== TERRAIN_WATER) { label[i - width] = id; queue[tail++] = i - width; }
      if (i + width < n && label[i + width] === 0 && terrain[i + width] !== TERRAIN_WATER) { label[i + width] = id; queue[tail++] = i + width; }
    }
    if (tail > bestSize) { bestSize = tail; best = id; }
  }
  const middle = label[(height >> 1) * width + (width >> 1)];
  const want = middle !== 0 ? middle : best;
  const out = new Uint8Array(n);
  if (want !== 0) for (let i = 0; i < n; i++) if (label[i] === want) out[i] = 1;
  return out;
}

/**
 * The map's points, worked out from the map as it is now: what is already
 * built to the edge first, then the rest from the seed. The same map and
 * seed always give the same points. Does not draw from `world.rng`.
 *
 * `newMap` (a freshly generated map; see NEW MAPS at the top): only the first highway point is kept, where it
 * would have been anyway, with the rail points where they would have been, and freeway points are added.
 * Without it (a save from before points, the tutorial map): highway and rail points by BALANCE.connections.counts.
 */
export function generateConnections(world: World, newMap = false): Connection[] {
  // An island (owner, 2026-12-15): one freeway point out at sea and nothing else. No highway or rail points.
  if (newMap && mapKindFor(world.terrainOptions.mapType ?? 'classic', world.seed) === 'island') return islandPoint(world);
  const all = highwayAndRailPoints(world);
  if (!newMap) return all;
  let highways = 0;
  const kept = all.filter((c) => c.kind !== 'highway' || highways++ === 0);
  return [...kept, ...freewayPoints(world, kept)];
}

/**
 * The water a freeway from point `c` must cross, straight in from its mouth: the tiles of the mouth's first
 * column from the edge to the first land tile (that tile last). Empty if `c` is no freeway point, or its mouth is
 * on land, or no land lies straight in from it.
 */
export function crossingFrom(world: World, c: Connection): number[] {
  if (c.kind !== 'freeway') return [];
  const { width, height } = world.grid, terrain = world.layers.terrain, step = inwardStep(width, c.edge);
  const span = c.edge === EDGE_N || c.edge === EDGE_S ? height : width, out: number[] = [];
  if (terrain[c.tile] !== TERRAIN_WATER) return out;
  for (let k = 0, i = c.tile; k < span; k++, i += step) {
    out.push(i);
    if (terrain[i] !== TERRAIN_WATER) return out;
  }
  return [];
}

/**
 * An island map's one point: a freeway mouth on the sea's edge, where the crossing to the island is shortest
 * (the dice choose among the near-shortest), away from the corners. Both columns of the crossing are open water
 * up to the island's shore, so a straight bridge can be built. It opens by the ordinary rule (the first
 * `unlockAt`). None on a map too small for points.
 */
function islandPoint(world: World): Connection[] {
  const { width, height } = world.grid, C = BALANCE.connections, L = world.layers, size = Math.min(width, height);
  if (size < C.minSize) return [];
  const land = mainLand(world), corner = C.cornerGap * size;
  const sites: { tile: number; edge: number; far: number }[] = [];
  for (const i of edgeTiles(width, height)) {
    const edge = edgeOf(width, height, i), along = alongStep(width, edge), second = i + along;
    if (edgeOf(width, height, second) !== edge) continue;
    const x = i % width, y = (i - x) / width;
    if ((edge === EDGE_N || edge === EDGE_S ? Math.min(x, width - 2 - x) : Math.min(y, height - 2 - y)) < corner) continue;
    const step = inwardStep(width, edge), span = edge === EDGE_N || edge === EDGE_S ? height : width;
    let far = -1;
    for (let k = 0; k < span; k++) {
      const a = i + k * step, b = second + k * step, wetA = L.terrain[a] === TERRAIN_WATER, wetB = L.terrain[b] === TERRAIN_WATER;
      if (wetA && wetB) continue;
      // The shore: both columns come ashore within a tile of each other, on the island itself.
      const a2 = a + step, b2 = b + step;
      if ((wetA ? L.terrain[a2] !== TERRAIN_WATER && land[a2] : land[a]) && (wetB ? L.terrain[b2] !== TERRAIN_WATER && land[b2] : land[b])) far = k;
      break;
    }
    if (far >= 3) sites.push({ tile: i, edge, far });
  }
  if (sites.length === 0) return [];
  const least = Math.min(...sites.map((s) => s.far)), near = sites.filter((s) => s.far <= least + 4);
  const pick = near[Math.floor(mulberry32((world.seed ^ 0x15A1D) >>> 0)() * near.length)];
  const unlockAt = C.freeway.unlockAt[0] ?? 0;
  return [{ kind: 'freeway', tile: pick.tile, edge: pick.edge, ...(unlockAt > 0 ? { unlockAt } : {}) }];
}

/** Whether edge tile `i` could hold a new point: free, dry (not beach), dry land behind it, away from the corners. */
function pointSite(world: World, i: number): boolean {
  const { width, height } = world.grid, C = BALANCE.connections, L = world.layers;
  const edge = edgeOf(width, height, i);
  if (edge < 0) return false;
  const x = i % width, y = (i - x) / width;
  const along = edge === EDGE_N || edge === EDGE_S ? Math.min(x, width - 1 - x) : Math.min(y, height - 1 - y);
  if (along < C.cornerGap * Math.min(width, height)) return false;
  if (L.building[i] !== BUILDING_NONE || L.zone[i] !== ZONE_NONE || L.roadClass[i] !== ROAD_NONE || (L.rail[i] & RAIL_SURFACE) !== 0 || L.freeway[i] !== 0) return false;
  if (L.terrain[i] === TERRAIN_SAND) return false;   // never on a beach
  const step = inwardStep(width, edge);
  for (let k = 0; k < C.inland; k++) if (L.terrain[i + k * step] === TERRAIN_WATER) return false;
  return true;
}

/**
 * A new map's freeway points, given its highway and rail points: freewayPointCount of them, each a 2-tile mouth
 * on sites as above. The first (20k) is `freeway.firstNear` tiles from the highway point (owner 2026-12-05,
 * proposal B: a spur the 20k city can afford); the rest are apart from every other point. An edge with no highway point is preferred, then one with no
 * freeway point yet. Their `unlockAt` is BALANCE.connections.freeway.unlockAt, in the order chosen. From the
 * city's seed with a generator of its own, so the highway and rail points are where they were before these existed.
 */
function freewayPoints(world: World, others: readonly Connection[]): Connection[] {
  const { width, height } = world.grid;
  const count = freewayPointCount(width, height);
  const out: Connection[] = [];
  if (count === 0) return out;
  const C = BALANCE.connections, size = Math.min(width, height);
  const land = mainLand(world);
  const sites: number[] = [];
  for (const i of edgeTiles(width, height)) {
    const second = i + alongStep(width, edgeOf(width, height, i));
    if (pointSite(world, i) && edgeOf(width, height, second) === edgeOf(width, height, i) && pointSite(world, second)) sites.push(i);
  }
  const dist = (a: number, b: number): number => Math.hypot(a % width - b % width, Math.floor(a / width) - Math.floor(b / width));
  const rng = mulberry32((world.seed ^ 0x0F2EE3A7) >>> 0);
  // The first one (the 20k point) goes near the highway point, where the city grows from, so the spur to it is
  // short: `firstNear` tiles away, nearest the band's middle, the gap (or the band's near end, if less) from any rail point. A wider
  // band if nothing fits, then the rule below.
  const highway = others.find((c) => c.kind === 'highway');
  const near0 = C.freeway.firstNear;
  if (highway && near0) {
    const mid = (near0[0] + near0[1]) / 2, railGap = Math.min(C.minGap * size, near0[0]);
    for (const [lo, hi] of [[near0[0], near0[1]], [near0[0] * 0.75, near0[1] * 1.5]]) {
      let best = -1, bestScore = Infinity;
      for (const i of sites) {
        const roll = rng();   // drawn for every site, as below
        if (!land[i]) continue;
        const d = dist(highway.tile, i);
        if (d < lo || d > hi) continue;
        if (others.some((c) => c.kind !== 'highway' && dist(c.tile, i) < railGap)) continue;
        const score = Math.abs(d - mid) + 4 * roll;
        if (score < bestScore) { bestScore = score; best = i; }
      }
      if (best >= 0) { out.push({ kind: 'freeway', tile: best, edge: edgeOf(width, height, best), unlockAt: C.freeway.unlockAt[0] }); break; }
    }
  }
  for (let k = out.length; k < count; k++) {
    const points = [...others, ...out];
    let best = -1, bestScore = -1;
    // The main land first, at the full gap; then anywhere; then at half the gap (a small or watery map).
    for (const [mainOnly, gap] of [[true, C.minGap * size], [false, C.minGap * size], [false, C.minGap * size / 2]] as const) {
      for (const i of sites) {
        const roll = rng();   // drawn for every site, so the choice does not depend on which ones are too close
        if (mainOnly && !land[i]) continue;
        const edge = edgeOf(width, height, i);
        let near = size, highwayEdge = false, freewayEdge = false;
        for (const c of points) {
          near = Math.min(near, dist(c.tile, i));
          if (c.edge === edge) { if (c.kind === 'highway') highwayEdge = true; else if (c.kind === 'freeway') freewayEdge = true; }
        }
        if (near < gap) continue;
        const score = near * (highwayEdge ? 0.25 : freewayEdge ? 0.5 : 1) * (0.6 + 0.4 * roll);
        if (score > bestScore) { bestScore = score; best = i; }
      }
      if (best >= 0) break;
    }
    if (best < 0) break;
    out.push({ kind: 'freeway', tile: best, edge: edgeOf(width, height, best), unlockAt: C.freeway.unlockAt[k] });
  }
  return out;
}

/** The highway and rail points of a map, by BALANCE.connections.counts (generateConnections). */
function highwayAndRailPoints(world: World): Connection[] {
  const { width, height } = world.grid;
  const want = connectionCounts(width, height);
  const out: Connection[] = [];
  if (want.highway + want.rail === 0) return out;
  const C = BALANCE.connections, L = world.layers;
  const size = Math.min(width, height);
  const gap = C.minGap * size, corner = C.cornerGap * size;
  const edges = edgeTiles(width, height);
  const have = { highway: 0, rail: 0 };
  const dist = (a: number, b: number): number => Math.hypot(a % width - b % width, Math.floor(a / width) - Math.floor(b / width));
  const apart = (i: number): boolean => out.every((c) => dist(c.tile, i) >= gap);
  const take = (kind: 'highway' | 'rail', i: number): void => { out.push({ kind, tile: i, edge: edgeOf(width, height, i) }); have[kind]++; };

  // 1. What already runs to the edge. One that runs straight in from the edge is taken before one that runs along it.
  for (const straight of [true, false]) {
    for (const i of edges) {
      if (L.building[i] !== BUILDING_NONE) continue;
      const inward = i + inwardStep(width, edgeOf(width, height, i));
      // A highway specifically: the connection point is the highway class itself.
      const isHighway = L.roadClass[i] === ROAD_HIGHWAY, isTrack = (L.rail[i] & RAIL_GROUND) !== 0;
      if (isHighway && have.highway < want.highway && (!straight || L.roadClass[inward] === ROAD_HIGHWAY) && apart(i)) take('highway', i);
      else if (isTrack && !isHighway && L.roadClass[i] === ROAD_NONE && have.rail < want.rail && (!straight || (L.rail[inward] & RAIL_GROUND) !== 0) && apart(i)) take('rail', i);
    }
  }
  if (have.highway >= want.highway && have.rail >= want.rail) return out;

  // 2. The rest: free, dry edge tiles (not beach) with dry land behind them, away from the corners.
  const land = mainLand(world);
  const free: number[] = [], onMain: number[] = [];
  for (const i of edges) {
    const x = i % width, y = (i - x) / width;
    const edge = edgeOf(width, height, i);
    const along = edge === EDGE_N || edge === EDGE_S ? Math.min(x, width - 1 - x) : Math.min(y, height - 1 - y);
    if (along < corner) continue;
    if (L.building[i] !== BUILDING_NONE || L.zone[i] !== ZONE_NONE || L.roadClass[i] !== ROAD_NONE || (L.rail[i] & RAIL_SURFACE) !== 0 || L.freeway[i] !== 0) continue;
    if (L.terrain[i] === TERRAIN_SAND) continue;   // never on a beach
    const step = inwardStep(width, edge);
    let dry = true;
    for (let k = 0; k < C.inland && dry; k++) if (L.terrain[i + k * step] === TERRAIN_WATER) dry = false;
    if (!dry) continue;
    free.push(i);
    if (land[i]) onMain.push(i);
  }
  const rng = mulberry32((world.seed ^ 0x0C0221EC) >>> 0);
  const pick = (kind: 'highway' | 'rail'): void => {
    for (const list of [onMain, free]) {
      let best = -1, bestScore = -1;
      for (const i of list) {
        const roll = rng();   // drawn for every candidate, so the choice does not depend on which ones are too close
        if (!apart(i)) continue;
        let near = size, sameEdge = false;
        const edge = edgeOf(width, height, i);
        for (const c of out) {
          if (c.kind !== kind) continue;
          near = Math.min(near, dist(c.tile, i));
          if (c.edge === edge) sameEdge = true;
        }
        const score = near * (sameEdge ? 0.5 : 1) * (0.6 + 0.4 * roll);
        if (score > bestScore) { bestScore = score; best = i; }
      }
      if (best >= 0) { take(kind, best); return; }
    }
  };
  for (let k = 0; k < Math.max(want.highway, want.rail); k++) {
    if (have.highway < want.highway) pick('highway');
    if (have.rail < want.rail) pick('rail');
  }
  return out;
}

/** Work the map's points out again from the map as it is now (highway and rail points only, as before freeway points). For a map generator, once its own roads are laid. */
export function resetConnections(world: World): void {
  world.connections = generateConnections(world);
}

/** Saved points made safe to load: a known kind, a non-corner edge tile, one point a tile. */
export function cleanConnections(saved: unknown, width: number, height: number): Connection[] {
  const out: Connection[] = [];
  if (!Array.isArray(saved)) return out;
  const seen = new Set<number>();
  for (const c of saved) {
    if (!c || (c.kind !== 'highway' && c.kind !== 'rail' && c.kind !== 'freeway')) continue;
    const edge = edgeOf(width, height, c.tile);
    if (edge < 0 || seen.has(c.tile)) continue;
    if (c.kind === 'freeway') {
      // Both tiles of the mouth must be plain tiles of one edge, and free.
      const second = c.tile + alongStep(width, edge);
      if (edgeOf(width, height, second) !== edge || seen.has(second)) continue;
      seen.add(second);
    }
    seen.add(c.tile);
    const unlockAt = c.kind === 'freeway' && Number.isFinite(c.unlockAt) && c.unlockAt > 0 ? { unlockAt: Number(c.unlockAt) } : {};
    out.push({ kind: c.kind, tile: c.tile, edge, ...unlockAt });
  }
  return out;
}
