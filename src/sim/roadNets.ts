// The road networks: every road tile's network number (0 off the roads). Worked out from the roads themselves, then
// joined where a freeway carries across: a freeway run (its decks, joined by their stored links) and an interchange
// piece (ramp, freeway end, diamond, cloverleaf) make the road networks they join one network.
//
// Two users, one rule apart (`decks`):
//   - NetworkSystem (layers.roadNet, what one plant can serve): a road under a run's deck or ending beside one joins
//     it too, since a freeway carries power and water along its length.
//   - The Games (sim/games.ts: which gates cars reach, homes cut off since the bid): only a piece joins a road to a
//     freeway, since a car can't climb onto a deck from a road under it or beside it.
// With no freeway and no piece both are the plain flood fill.

import type { World } from './World';
import { ROAD_NONE, FREEWAY_PRESENT, FREEWAY_LINKS, isFreewayPieceKind } from './constants';
import { freewayUnit } from './freeway';
import { freewayPieceLinks, freewayPieceJoined } from './freewayPieces';

const LINK_N = 1, LINK_E = 2, LINK_S = 4, LINK_W = 8;   // as in sim/freeway.ts

/**
 * Fill `net` (one entry a tile, all 0 to start) with each road tile's network number, from 1. Networks a freeway joins
 * take the lowest number among them. `decks`: a road under or beside a run's deck joins it (power and water), or only
 * through an interchange piece (cars). Returns the highest number a plain network had before joining (the numbers stay
 * at or below it).
 */
export function fillRoadNetworks(world: World, net: Uint16Array | Int32Array, decks: boolean): number {
  const { width, height } = world.grid;
  const roadClass = world.layers.roadClass;
  let nextId = 1;
  const queue = new Int32Array(width * height);
  for (let y = 0; y < height; y++) {
    for (let x = 0; x < width; x++) {
      const start = y * width + x;
      if (roadClass[start] === ROAD_NONE || net[start] !== 0) continue;
      const id = nextId++;
      let head = 0, tail = 0;
      queue[tail++] = start;
      net[start] = id;
      let limit = 0;
      const maxLimit = 1000000;
      while (head < tail && limit < maxLimit) {
        limit++;
        const cur = queue[head++];
        const cx = cur % width;
        const cy = (cur - cx) / width;

        const checkAndEnqueue = (ni: number) => {
          if (roadClass[ni] !== ROAD_NONE && net[ni] === 0) {
            if (tail < queue.length) {
              net[ni] = id;
              queue[tail++] = ni;
            } else {
              console.error('NetworkSystem queue overflow at', ni);
            }
          }
        };

        if (cx > 0) checkAndEnqueue(cur - 1);
        if (cx < width - 1) checkAndEnqueue(cur + 1);
        if (cy > 0) checkAndEnqueue(cur - width);
        if (cy < height - 1) checkAndEnqueue(cur + width);
      }
      if (limit >= maxLimit) {
        console.warn(`NetworkSystem BFS limit reached for network ${id} starting at ${start}. Network may be incomplete.`);
      }
    }
  }
  joinByFreeway(world, net, nextId, decks);
  return nextId - 1;
}

/** Make one network of the road networks a freeway run or an interchange piece joins (see the top of the file). */
function joinByFreeway(world: World, net: Uint16Array | Int32Array, nextId: number, decks: boolean): void {
  const pieces = world.buildings.filter((b) => isFreewayPieceKind(b.kind));
  if (world.freewayVersion === 0 && pieces.length === 0) return;
  const { width, height } = world.grid, n = width * height;
  const { roadClass, freeway } = world.layers;
  // Union-find over: the road networks (1 … nextId - 1), then the freeway tiles (nextId + tile).
  const parent = new Int32Array(nextId + n);
  for (let k = 0; k < parent.length; k++) parent[k] = k;
  const find = (a: number): number => { while (parent[a] !== a) { parent[a] = parent[parent[a]]; a = parent[a]; } return a; };
  // The lower number stays the root.
  const union = (a: number, b: number): void => { a = find(a); b = find(b); if (a < b) parent[b] = a; else if (b < a) parent[a] = b; };
  let any = false;
  for (let i = 0; i < n; i++) {
    const f = freeway[i];
    if ((f & FREEWAY_PRESENT) === 0) continue;
    any = true;
    const me = nextId + i, x = i % width, y = (i - x) / width;
    // Its unit (a pair's two tiles, a corner block's four) and the tiles its line goes on to.
    for (const j of freewayUnit(world, i)) union(me, nextId + j);
    const links = f & FREEWAY_LINKS;
    if (links & LINK_N && y > 0) union(me, nextId + i - width);
    if (links & LINK_S && y < height - 1) union(me, nextId + i + width);
    if (links & LINK_W && x > 0) union(me, nextId + i - 1);
    if (links & LINK_E && x < width - 1) union(me, nextId + i + 1);
    if (!decks) continue;
    // A road under the deck, or beside it.
    if (roadClass[i] !== ROAD_NONE) union(me, net[i]);
    if (y > 0 && roadClass[i - width] !== ROAD_NONE) union(me, net[i - width]);
    if (y < height - 1 && roadClass[i + width] !== ROAD_NONE) union(me, net[i + width]);
    if (x > 0 && roadClass[i - 1] !== ROAD_NONE) union(me, net[i - 1]);
    if (x < width - 1 && roadClass[i + 1] !== ROAD_NONE) union(me, net[i + 1]);
  }
  for (const b of pieces) {
    const links = freewayPieceLinks(world, b.tx, b.ty, b.kind, b.rot ?? 0);
    // Where cars go (no decks): a piece that carries no traffic (a cloverleaf with no freeway) joins nothing, as TransitSystem skips it.
    if (!decks && !freewayPieceJoined(links)) continue;
    let first = -1;
    const tie = (node: number) => { if (first < 0) first = node; else union(first, node); any = true; };
    for (const lead of links.leads) if (lead >= 0) tie(nextId + lead);
    for (const road of links.roads) if (road >= 0 && roadClass[road] !== ROAD_NONE) tie(net[road]);
    // A freeway end against a cloverleaf: what the one joins, the other reaches, if both carry traffic.
    if (links.pieces.length > 0 && freewayPieceJoined(links)) for (const p of links.pieces) {
      const px = p % width, py = (p - px) / width;
      const other = freewayPieceLinks(world, px, py, world.layers.building[p], world.buildingRot[p] ?? 0);
      if (!freewayPieceJoined(other)) continue;
      for (const lead of other.leads) if (lead >= 0) tie(nextId + lead);
      for (const road of other.roads) if (road >= 0 && roadClass[road] !== ROAD_NONE) tie(net[road]);
    }
  }
  if (!any) return;
  // Every road tile takes its group's lowest network number (road networks are numbered below the freeway
  // tiles, and the lower number stays the root: so a group's root is a road network if it holds any).
  const { roads, roadCount } = world.index;
  for (let k = 0; k < roadCount; k++) {
    const i = roads[k];
    if (net[i] !== 0) net[i] = find(net[i]);
  }
}
