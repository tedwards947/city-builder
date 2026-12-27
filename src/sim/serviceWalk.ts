// Service coverage crosses freeways (owner report 2026-12-10: an island joined to the city only by a freeway had
// power and water, #833, but no police, though the city had a Police Headquarters).
//
// The police, the fire service, school buses and ambulances drive, so they get on and off a freeway where cars do:
// at a ramp, a freeway end or a cloverleaf (sim/freewayPieces.ts). A street that merely passes under or beside a
// deck does not join it. (Utilities differ: pipes and cables are hung from the deck, so there a road beside one is
// enough; NetworkSystem.) The deck itself covers nothing: only road tiles do, as before.
//
// Distance: a freeway is fast, so `BALANCE.service.freewayTilesPerStep` deck tiles count as one road step, and
// getting off (onto the road at a piece) is one step. A station's reach (15 road steps for the police) so carries
// a few exits along a freeway, not across a whole map; a service capstone reaches everything joined.
//
// Parks do not cross: nobody takes the freeway to a pocket park (the leisure market is what travels).
//
// With no piece that joins anything the graph is null and the walks in ServiceSystem.ts run exactly as before.

import type { World } from './World';
import { BALANCE } from '../data/balance';
import { ROAD_NONE, BUILDING_POLICE, BUILDING_FIRE, BUILDING_SCHOOL, BUILDING_HOSPITAL, FREEWAY_PRESENT, FREEWAY_LINKS } from './constants';
import { LINK_N, LINK_E, LINK_S, LINK_W } from './rail';
import { freewayUnit } from './freeway';
import { freewayPieces, freewayPieceJoined } from './freewayPieces';
import { serviceBaseKind } from './capstones';

/** Node → the nodes it joins. A node is a road tile (its index) or a deck tile (tiles + its index). */
export interface ServiceFreewayGraph { tiles: number; adj: Map<number, number[]> }

const graphs = new WeakMap<World, { edits: number; freeway: number; buildings: number; graph: ServiceFreewayGraph | null }>();

/** Whether a `kind` building's coverage crosses freeways: the police, fire, schools and hospitals, and their capstones. */
export function serviceCrossesFreeways(kind: number): boolean {
  const base = serviceBaseKind(kind);
  return base === BUILDING_POLICE || base === BUILDING_FIRE || base === BUILDING_SCHOOL || base === BUILDING_HOSPITAL;
}

/** The freeways as the services drive them, or null if no interchange piece joins a road to a freeway. Kept until the map changes. */
export function serviceFreewayGraph(world: World): ServiceFreewayGraph | null {
  const c = graphs.get(world);
  if (c && c.edits === world.grid.edits && c.freeway === world.freewayVersion && c.buildings === world.buildings.length) return c.graph;
  const graph = build(world);
  graphs.set(world, { edits: world.grid.edits, freeway: world.freewayVersion, buildings: world.buildings.length, graph });
  return graph;
}

function build(world: World): ServiceFreewayGraph | null {
  const pieces = freewayPieces(world).filter((p) => freewayPieceJoined(p.links));
  if (!pieces.some((p) => p.links.roads.length > 0)) return null;   // nowhere to get on
  const { width, height } = world.grid, n = width * height;
  const adj = new Map<number, number[]>();
  const join = (a: number, b: number): void => {
    if (a === b) return;
    let la = adj.get(a); if (!la) adj.set(a, la = []);
    if (!la.includes(b)) la.push(b);
    let lb = adj.get(b); if (!lb) adj.set(b, lb = []);
    if (!lb.includes(a)) lb.push(a);
  };
  // A piece joins everything it stands at: its runs' lead tiles and its roads.
  for (const p of pieces) {
    const nodes = [...p.links.leads.map((l) => n + l), ...p.links.roads];
    // A freeway end against a cloverleaf: each also joins what the other stands at.
    for (const q of p.links.pieces) {
      const other = pieces.find((o) => o.anchor === q);
      if (other) nodes.push(...other.links.leads.map((l) => n + l), ...other.links.roads);
    }
    for (let a = 0; a < nodes.length; a++) for (let b = a + 1; b < nodes.length; b++) join(nodes[a], nodes[b]);
  }
  // The decks: a unit's tiles (a pair's two, a corner block's four), and the tiles each line goes on to.
  const freeway = world.layers.freeway;
  for (let i = 0; i < n; i++) {
    const f = freeway[i];
    if ((f & FREEWAY_PRESENT) === 0) continue;
    const x = i % width, y = (i - x) / width;
    for (const j of freewayUnit(world, i)) join(n + i, n + j);
    const links = f & FREEWAY_LINKS;
    if (links & LINK_N && y > 0) join(n + i, n + i - width);
    if (links & LINK_S && y < height - 1) join(n + i, n + i + width);
    if (links & LINK_W && x > 0) join(n + i, n + i - 1);
    if (links & LINK_E && x < width - 1) join(n + i, n + i + 1);
  }
  return { tiles: n, adj };
}

// Scratch, sized to the map (road and deck nodes), shared between calls.
const S = { n: 0, best: new Float64Array(0), seen: new Uint32Array(0), done: new Uint32Array(0), stamp: 0, tiles: new Int32Array(0), dist: new Uint32Array(0) };

/**
 * The road tiles a service reaches from the road tiles `seeds` (in order) within `range` road steps, nearest
 * first, crossing freeways by `graph`. Returns how many; they are in `out.tiles` / `out.dist` (road steps, deck
 * tiles counted by BALANCE.service.freewayTilesPerStep and rounded up), which the next call overwrites.
 *
 * With steps of two lengths (a road step, a deck tile), two first-in-first-out queues, one per length, each stay
 * in order of distance: the nearer head is taken. With no freeway in reach only the road queue is used and the
 * order is the plain walk's (west, east, north, south).
 */
export function serviceRoadWalk(world: World, graph: ServiceFreewayGraph, seeds: ArrayLike<number>, seedCount: number, range: number): number {
  const { width, height } = world.grid, n = width * height;
  if (S.n !== n) { S.n = n; S.best = new Float64Array(2 * n); S.seen = new Uint32Array(2 * n); S.done = new Uint32Array(2 * n); S.stamp = 0; S.tiles = new Int32Array(n); S.dist = new Uint32Array(n); }
  if (++S.stamp === 0xffffffff) { S.seen.fill(0); S.done.fill(0); S.stamp = 1; }
  const { best, seen, done, stamp, tiles, dist } = S;
  const roadClass = world.layers.roadClass;
  const K = Math.max(1, Math.round(BALANCE.service.freewayTilesPerStep));
  const limit = range * K;
  const roadQ: number[] = [], roadKey: number[] = [], deckQ: number[] = [], deckKey: number[] = [];
  let roadHead = 0, deckHead = 0, count = 0;
  const offer = (node: number, key: number): void => {
    if (key > limit || (seen[node] === stamp && best[node] <= key)) return;
    seen[node] = stamp; best[node] = key;
    if (node < n) { roadQ.push(node); roadKey.push(key); } else { deckQ.push(node); deckKey.push(key); }
  };
  for (let k = 0; k < seedCount; k++) offer(seeds[k], 0);
  while (roadHead < roadQ.length || deckHead < deckQ.length) {
    const fromRoad = deckHead >= deckQ.length || (roadHead < roadQ.length && roadKey[roadHead] <= deckKey[deckHead]);
    const node = fromRoad ? roadQ[roadHead] : deckQ[deckHead];
    const key = fromRoad ? roadKey[roadHead++] : deckKey[deckHead++];
    if (done[node] === stamp || key > best[node]) continue;
    done[node] = stamp;
    if (node < n) {
      tiles[count] = node; dist[count++] = Math.ceil(key / K);
      const x = node % width, y = (node - x) / width;
      if (x > 0 && roadClass[node - 1] !== ROAD_NONE) offer(node - 1, key + K);
      if (x < width - 1 && roadClass[node + 1] !== ROAD_NONE) offer(node + 1, key + K);
      if (y > 0 && roadClass[node - width] !== ROAD_NONE) offer(node - width, key + K);
      if (y < height - 1 && roadClass[node + width] !== ROAD_NONE) offer(node + width, key + K);
    }
    const next = graph.adj.get(node);
    if (next) for (const m of next) offer(m, key + (m < n ? K : 1));   // onto a road: a step; along or onto a deck: a deck tile
  }
  return count;
}

/** The last serviceRoadWalk's tiles and distances. */
export const serviceRoadWalkOut: { readonly tiles: Int32Array; readonly dist: Uint32Array } = {
  get tiles() { return S.tiles; },
  get dist() { return S.dist; },
};
