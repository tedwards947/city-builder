// Maintains road connected components via BFS flood fill.
// Every road tile gets a network ID. Zones can query whether their adjacent
// road is connected to a power plant.
// Currently rebuilds the whole network when any road changes (roadNetDirty).
// For 256×256 this is a few ms. Incremental updates are a future optimization.
//
// FREEWAYS CARRY THE NETWORK (owner 2026-12-10: "freeways need to carry power and water"). `roadNet` is read
// only by the utilities (power, water, sewage: utilityCoverage.ts) and Inspect, so a network here means "what
// one plant can serve". A freeway run (its decks, joined by their stored links) is a conductor, and so is an
// interchange piece (ramp, freeway end, diamond, cloverleaf). Road networks are made ONE network when:
//   - a road passes under a run's deck or ends beside one (any road tile under or next to a deck tile);
//   - a piece joins them (the roads and the runs it joins, sim/freewayPieces.ts).
// So two towns joined only by a freeway share a plant, and a freeway across a city does not split its grid.
// The deck itself feeds no lot: coverage still spreads from ROAD tiles only (a deck is 9 m up, and nothing
// can be built under it), so land beside a freeway with no road gets nothing, unlike land beside a highway.
// With no freeway and no piece the result is exactly as before.

import { World } from '../World';
import { ROAD_NONE, FREEWAY_PRESENT, FREEWAY_LINKS, isFreewayPieceKind } from '../constants';
import { freewayUnit } from '../freeway';
import { freewayPieceLinks, freewayPieceJoined } from '../freewayPieces';

const LINK_N = 1, LINK_E = 2, LINK_S = 4, LINK_W = 8;   // as in sim/freeway.ts

export class NetworkSystem {
  /** world.freewayVersion and the pieces standing, as of the last rebuild: a freeway change rebuilds the networks too. */
  private _freewayKey: number | null = null;

  private _key(world: World): number {
    let key = Math.imul(world.freewayVersion + 1, 0x9e3779b1) | 0;
    for (const b of world.buildings) {
      if (!isFreewayPieceKind(b.kind)) continue;
      key = Math.imul(key ^ (b.ty * world.grid.width + b.tx), 0x85ebca6b);
      key = Math.imul(key ^ (b.kind * 4 + (b.rot ?? 0)), 0x9e3779b1);
      key ^= key >>> 15;
    }
    return key;
  }

  update(world: World): void {
    const freewayKey = this._key(world);
    // (The first time, with the roads not dirty, the networks as they stand are taken as right: a load marks them dirty.)
    if (!world.roadNetDirty && (this._freewayKey === null || freewayKey === this._freewayKey)) { this._freewayKey = freewayKey; return; }
    world.roadNetDirty = false;
    world.roadNetVersion++;
    this._freewayKey = freewayKey;
    const { width, height } = world.grid;
    const roadClass = world.layers.roadClass;
    const roadNet = world.layers.roadNet;
    roadNet.fill(0);
    let nextId = 1;
    const queue = new Int32Array(width * height);
    for (let y = 0; y < height; y++) {
      for (let x = 0; x < width; x++) {
        const start = y * width + x;
        if (roadClass[start] === ROAD_NONE || roadNet[start] !== 0) continue;
        const id = nextId++;
        let head = 0, tail = 0;
        queue[tail++] = start;
        roadNet[start] = id;
        let limit = 0;
        const maxLimit = 1000000;
        while (head < tail && limit < maxLimit) {
          limit++;
          const cur = queue[head++];
          const cx = cur % width;
          const cy = (cur - cx) / width;

          const checkAndEnqueue = (ni: number) => {
            if (roadClass[ni] !== ROAD_NONE && roadNet[ni] === 0) {
              if (tail < queue.length) {
                roadNet[ni] = id;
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
    this._joinByFreeway(world, nextId);
  }

  /** Make one network of the road networks a freeway run or an interchange piece joins (see the top of the file). */
  private _joinByFreeway(world: World, nextId: number): void {
    const pieces = world.buildings.filter((b) => isFreewayPieceKind(b.kind));
    if (world.freewayVersion === 0 && pieces.length === 0) return;
    const { width, height } = world.grid, n = width * height;
    const { roadClass, roadNet, freeway } = world.layers;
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
      // A road under the deck, or beside it.
      if (roadClass[i] !== ROAD_NONE) union(me, roadNet[i]);
      if (y > 0 && roadClass[i - width] !== ROAD_NONE) union(me, roadNet[i - width]);
      if (y < height - 1 && roadClass[i + width] !== ROAD_NONE) union(me, roadNet[i + width]);
      if (x > 0 && roadClass[i - 1] !== ROAD_NONE) union(me, roadNet[i - 1]);
      if (x < width - 1 && roadClass[i + 1] !== ROAD_NONE) union(me, roadNet[i + 1]);
    }
    for (const b of pieces) {
      const links = freewayPieceLinks(world, b.tx, b.ty, b.kind, b.rot ?? 0);
      let first = -1;
      const tie = (node: number) => { if (first < 0) first = node; else union(first, node); any = true; };
      for (const lead of links.leads) if (lead >= 0) tie(nextId + lead);
      for (const road of links.roads) if (road >= 0 && roadClass[road] !== ROAD_NONE) tie(roadNet[road]);
      // A freeway end against a cloverleaf: what the one joins, the other reaches, if both carry traffic.
      if (links.pieces.length > 0 && freewayPieceJoined(links)) for (const p of links.pieces) {
        const px = p % width, py = (p - px) / width;
        const other = freewayPieceLinks(world, px, py, world.layers.building[p], world.buildingRot[p] ?? 0);
        if (!freewayPieceJoined(other)) continue;
        for (const lead of other.leads) if (lead >= 0) tie(nextId + lead);
        for (const road of other.roads) if (road >= 0 && roadClass[road] !== ROAD_NONE) tie(roadNet[road]);
      }
    }
    if (!any) return;
    // Every road tile takes its group's lowest network number (road networks are numbered below the freeway
    // tiles, and the lower number stays the root: so a group's root is a road network if it holds any).
    const { roads, roadCount } = world.index;
    for (let k = 0; k < roadCount; k++) {
      const i = roads[k];
      if (roadNet[i] !== 0) roadNet[i] = find(roadNet[i]);
    }
  }
}
