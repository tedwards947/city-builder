// Annexing (EXPANSION_DESIGN.md §1; owner 2026-12-12): the city starts on a small part of the map and buys the
// rest, plot by plot.
//
//   Plots        The whole map is cut into PLOTS: blobs shaped like neighbourhoods, made once when the map is
//                made and never moved (they are saved, not worked out again: the land they were drawn from
//                changes). They are built from the same 4 × 4 PATCHES as the districts (BALANCE.districts.patchSize),
//                so a plot's edge never cuts a district patch. Every patch is in exactly one plot, sea included.
//                A plot has no name (districts keep theirs).
//   Shape        Seeds on a jittered grid, about one a `plotTiles` of map (by map size). Each patch goes to the
//                seed it is nearest by a walk over the patches whose steps cost more into water and across a
//                change of land (open ↔ forest ↔ water), with a slow noise on top: so an edge settles in a river,
//                on a coast or along a forest's edge where one is close, and wanders gently elsewhere. Then the
//                edges are smoothed (a patch with too few of its own around it goes to its neighbours'), loose
//                bits are given to the plot they touch most, and a plot that came out too small joins a neighbour:
//                no slivers.
//   Ownership    `world.annex` = the plots and which are owned. NULL = THE WHOLE MAP IS OWNED: every save from
//                before annexing, the golden city, the tutorial and the title city, and every game while
//                BALANCE.annex.enabled is off. Nothing here changes those. The game (main.ts startGame) gives such
//                a city ONE plot, the whole map, owned (ownWholeMap): it plays the same, and has ground to paint.
//   Start        A new game owns `startPlots` plots (one, on every size): the best building land among
//                the highway point's plot and the plots touching it (near it, not necessarily on it), then its best neighbours.
//
//   The gate     Every land-changing command refuses on unowned land ('unowned'; commands/owned.ts).
//   The highway  A highway is laid free from the highway point on the edge to the start (layEdgeHighway): the
//                point is joined from day one. On unowned land it cannot be bulldozed and costs no upkeep.
//
// Saved as `annex` (persistence/SaveFormat.ts), no version bump: missing = null = all owned.
//   Buying       Any plot touching owned land, for money and political capital, both compounding with the plots
//                bought (plotPrice, buyPlot). No undo. The Land view (render/landOverlay.ts, ui/LandPanel.ts)
//                is a placeholder for graphics to replace.

import type { World } from './World';
import { BALANCE } from '../data/balance';
import { TERRAIN_WATER, VEG_NONE, ROAD_HIGHWAY, BUILDING_FARMSTEAD } from './constants';
import { mulberry32 } from './rng';
import { pcCap } from './politics';
import { layCountryside, openCountryRoads } from './countryRoads';
import { crossingFrom } from './connections';
import { makeGround, fitTrees, patchGrid, packGround, unpackGround, GROUND_NONE, GROUND_FARMLAND, GROUND_DESERT, GROUND_GRASS } from './countryside';

export interface AnnexState {
  /** Patch size in tiles, and the patch grid. */
  size: number; cols: number; rows: number;
  /** Patch → plot (0 … count − 1). */
  plotOf: Int16Array;
  count: number;
  /** Plot → 1 if the city owns it. */
  owned: Uint8Array;
  /** Patch → its ground type as the map was made (sim/countryside.ts): scenery on land not yet owned. */
  ground: Uint8Array;
  /** Countryside farmsteads on land not yet bought: each one's anchor (north-west) tile (sim/farmland.ts). buyPlot makes a plot's real. */
  farmsteads: { x: number; y: number }[];
  /** Country roads on land not yet bought, per tile (1 = road; sim/countryRoads.ts): scenery, not road tiles. buyPlot lays a plot's as streets. Missing = none. */
  roads?: Uint8Array;
  /** The share of the map's dry land a new game began with (plotPrice's starting point). Missing in older saves: plotPrice then takes the mean plot's share per starting plot. */
  startShare?: number;
  /** The player has been told they can afford a plot (once a city; main.ts). Saved. */
  toldAffordable?: boolean;
  /** Goes up whenever `owned`, `farmsteads` or `roads` changes: what caches of it are keyed on. */
  version: number;
}

/** Whether new games start with most of the map still to buy. Off: every map is fully owned, as before. */
export function annexEnabled(): boolean { return BALANCE.annex.enabled; }

const OPEN = 0, WATER = 1, FOREST = 2;
export const PATCH_WATER = WATER, PATCH_FOREST = FOREST;

/** The side, in tiles, of a square as big as the plots aimed for on this map (BALANCE.annex.plotTiles). */
export function plotSideFor(width: number, height: number): number {
  return Math.sqrt(Math.max(1, bySize(BALANCE.annex.plotTiles, width, height)));
}

/** How many plots a new game on this map owns (BALANCE.annex.startPlots): rounded, at least one. */
export function startPlotsFor(width: number, height: number): number {
  return Math.max(1, Math.round(bySize(BALANCE.annex.startPlots, width, height)));
}

/** A by-map-size table read for this map: its value at √ of the map's area, between sizes in a straight line. */
function bySize(table: readonly [number, number][], width: number, height: number): number {
  const s = Math.sqrt(width * height);
  if (s <= table[0][0]) return table[0][1];
  for (let k = 1; k < table.length; k++) {
    const [s0, v0] = table[k - 1], [s1, v1] = table[k];
    if (s <= s1) return v0 + (v1 - v0) * (s - s0) / (s1 - s0);
  }
  return table[table.length - 1][1];
}

/** Each patch's kind of land: water if a quarter of it is (so a narrow river still counts), forest if half its dry land has trees, else open. */
export function patchClasses(world: World, P: number, cols: number, rows: number): Uint8Array {
  const { width, height } = world.grid, { terrain, vegetation } = world.layers;
  const cls = new Uint8Array(cols * rows);
  for (let py = 0; py < rows; py++) for (let px = 0; px < cols; px++) {
    let n = 0, water = 0, forest = 0;
    for (let y = py * P; y < Math.min(height, (py + 1) * P); y++) for (let x = px * P; x < Math.min(width, (px + 1) * P); x++) {
      const i = y * width + x;
      n++;
      if (terrain[i] === TERRAIN_WATER) water++; else if (vegetation[i] !== VEG_NONE) forest++;
    }
    cls[py * cols + px] = water * 4 >= n ? WATER : forest * 2 >= n - water ? FOREST : OPEN;
  }
  return cls;
}

/** A slow noise in 0 … 1 over the patch grid: random values on a coarse lattice, blended smoothly between. */
export function slowNoise(cols: number, rows: number, cell: number, rng: () => number): Float32Array {
  const gc = Math.ceil(cols / cell) + 2, gr = Math.ceil(rows / cell) + 2;
  const lattice = new Float32Array(gc * gr);
  for (let k = 0; k < lattice.length; k++) lattice[k] = rng();
  const out = new Float32Array(cols * rows);
  const ease = (t: number) => t * t * (3 - 2 * t);
  for (let y = 0; y < rows; y++) for (let x = 0; x < cols; x++) {
    const fx = x / cell, fy = y / cell, x0 = Math.floor(fx), y0 = Math.floor(fy), tx = ease(fx - x0), ty = ease(fy - y0);
    const a = lattice[y0 * gc + x0], b = lattice[y0 * gc + x0 + 1], c = lattice[(y0 + 1) * gc + x0], d = lattice[(y0 + 1) * gc + x0 + 1];
    out[y * cols + x] = (a + (b - a) * tx) * (1 - ty) + (c + (d - c) * tx) * ty;
  }
  return out;
}

const DX8 = [-1, 1, 0, 0, -1, 1, -1, 1], DY8 = [0, 0, -1, 1, -1, -1, 1, 1];

/**
 * Cut the map as it stands into plots (see the top of the file). From the map's seed and land alone, with a
 * generator of its own: `world.rng` is not touched, and the same map gives the same plots.
 */
export function makePlots(world: World, ground?: Uint8Array): Pick<AnnexState, 'size' | 'cols' | 'rows' | 'plotOf' | 'count'> {
  const c = BALANCE.annex;
  const { width, height } = world.grid;
  const P = Math.max(1, Math.floor(BALANCE.districts.patchSize));
  const cols = Math.ceil(width / P), rows = Math.ceil(height / P), n = cols * rows;
  const rng = mulberry32((world.seed ^ 0xA11E7) >>> 0);
  const cls = patchClasses(world, P, cols, rows);
  const side = plotSideFor(width, height) / P;                      // in patches
  const target = side * side;

  // Seeds: a grid of cells about a plot across, one seed a cell, off-centre, on land where the cell has any.
  const gx = Math.max(1, Math.round(cols / side)), gy = Math.max(1, Math.round(rows / side));
  const seeds: number[] = [];
  for (let cy = 0; cy < gy; cy++) for (let cx = 0; cx < gx; cx++) {
    let pick = -1;
    for (let attempt = 0; attempt < 8; attempt++) {
      const jitter = attempt < 6 ? 0.3 : 0.5;
      const x = Math.min(cols - 1, Math.max(0, Math.floor((cx + 0.5 + (rng() * 2 - 1) * jitter) * cols / gx)));
      const y = Math.min(rows - 1, Math.max(0, Math.floor((cy + 0.5 + (rng() * 2 - 1) * jitter) * rows / gy)));
      const q = y * cols + x;
      if (seeds.includes(q)) continue;
      if (pick < 0) pick = q;
      if (cls[q] !== WATER) { pick = q; break; }
    }
    if (pick >= 0) seeds.push(pick);
  }
  if (seeds.length === 0) seeds.push(0);

  // Every patch to its nearest seed, by a walk whose steps cost more into water and across a change of land.
  const noise = slowNoise(cols, rows, Math.max(2, side / 2), rng);
  const dist = new Float64Array(n).fill(Infinity);
  const plotOf = new Int16Array(n).fill(-1);
  const heapNode: number[] = [], heapKey: number[] = [];
  const push = (q: number, key: number): void => {
    let k = heapNode.length;
    heapNode.push(q); heapKey.push(key);
    while (k > 0) {
      const p = (k - 1) >> 1;
      if (heapKey[p] <= key) break;
      heapNode[k] = heapNode[p]; heapKey[k] = heapKey[p]; k = p;
    }
    heapNode[k] = q; heapKey[k] = key;
  };
  const pop = (): [number, number] => {
    const q = heapNode[0], key = heapKey[0], lastNode = heapNode.pop()!, lastKey = heapKey.pop()!;
    const len = heapNode.length;
    if (len > 0) {
      let k = 0;
      for (;;) {
        let ch = 2 * k + 1;
        if (ch >= len) break;
        if (ch + 1 < len && heapKey[ch + 1] < heapKey[ch]) ch++;
        if (heapKey[ch] >= lastKey) break;
        heapNode[k] = heapNode[ch]; heapKey[k] = heapKey[ch]; k = ch;
      }
      heapNode[k] = lastNode; heapKey[k] = lastKey;
    }
    return [q, key];
  };
  seeds.forEach((q, k) => { dist[q] = 0; plotOf[q] = k; push(q, 0); });
  while (heapNode.length) {
    const [q, key] = pop();
    if (key > dist[q]) continue;
    const x = q % cols, y = (q - x) / cols;
    for (let d = 0; d < 8; d++) {
      const nx = x + DX8[d], ny = y + DY8[d];
      if (nx < 0 || ny < 0 || nx >= cols || ny >= rows) continue;
      const r = ny * cols + nx;
      const step = (d < 4 ? 1 : Math.SQRT2) * (1 + c.wander * (noise[r] * 2 - 1)) * (cls[r] === WATER ? c.waterCost : 1)
        + (cls[r] !== cls[q] ? c.natureCost : 0);
      if (key + step < dist[r]) { dist[r] = key + step; plotOf[r] = plotOf[q]; push(r, key + step); }
    }
  }

  // Smooth the edges: a patch with at most two of its own among the eight around it goes to the plot most of them are in.
  const counts = new Map<number, number>();
  for (let pass = 0; pass < c.smoothPasses; pass++) {
    const next = plotOf.slice();
    for (let q = 0; q < n; q++) {
      const x = q % cols, y = (q - x) / cols;
      counts.clear();
      let around = 0;
      for (let d = 0; d < 8; d++) {
        const nx = x + DX8[d], ny = y + DY8[d];
        if (nx < 0 || ny < 0 || nx >= cols || ny >= rows) continue;
        around++;
        counts.set(plotOf[ny * cols + nx], (counts.get(plotOf[ny * cols + nx]) ?? 0) + 1);
      }
      if ((counts.get(plotOf[q]) ?? 0) * 8 > 2 * around) continue;
      let best = plotOf[q], bestN = 0;
      for (const [k, v] of counts) if (v > bestN || (v === bestN && k < best)) { best = k; bestN = v; }
      if (bestN * 2 > around) next[q] = best;
    }
    plotOf.set(next);
  }

  // Farmland is sold by the field (owner 2026-12-15): where a field cell (16 × 16 tiles) is mostly farmland
  // ground, the whole cell goes to the plot that has most of it. So a plot's border runs along the field grid
  // there and cuts no field (a farmstead works whole cells only: sim/farmland.ts). Loose bits this leaves are
  // tidied below with the rest.
  if (ground && ground.length === n) {
    const B = Math.max(1, Math.round(16 / P)), votes = new Map<number, number>();
    for (let by = 0; by < rows; by += B) for (let bx = 0; bx < cols; bx += B) {
      let farm = 0, land = 0, first = -1, split = false;
      votes.clear();
      for (let y = by; y < Math.min(rows, by + B); y++) for (let x = bx; x < Math.min(cols, bx + B); x++) {
        const q = y * cols + x;
        // (The cell's water goes with its land: a farmstead works a cell only when every tile of it is in one plot.)
        if (first < 0) first = plotOf[q]; else if (plotOf[q] !== first) split = true;
        if (ground[q] === GROUND_NONE) continue;
        land++;
        if (ground[q] === GROUND_FARMLAND) farm++;
        votes.set(plotOf[q], (votes.get(plotOf[q]) ?? 0) + 1);
      }
      if (!split || land === 0 || farm * 2 < land) continue;
      let best = -1, bestN = 0;
      for (const [k, v] of votes) if (v > bestN || (v === bestN && k < best)) { best = k; bestN = v; }
      for (let y = by; y < Math.min(rows, by + B); y++) for (let x = bx; x < Math.min(cols, bx + B); x++) plotOf[y * cols + x] = best;
    }
  }

  // One piece each: a plot's loose bits (all but its largest piece) go to the plot they share the most edge with.
  const comp = new Int32Array(n), stack: number[] = [];
  const pieces = (): { plot: number; patches: number[] }[] => {
    comp.fill(-1);
    const out: { plot: number; patches: number[] }[] = [];
    for (let q0 = 0; q0 < n; q0++) {
      if (comp[q0] >= 0) continue;
      const id = out.length, patches = [q0];
      comp[q0] = id; stack.push(q0);
      while (stack.length) {
        const q = stack.pop()!, x = q % cols, y = (q - x) / cols;
        for (let d = 0; d < 4; d++) {
          const nx = x + DX8[d], ny = y + DY8[d];
          if (nx < 0 || ny < 0 || nx >= cols || ny >= rows) continue;
          const r = ny * cols + nx;
          if (comp[r] < 0 && plotOf[r] === plotOf[q0]) { comp[r] = id; patches.push(r); stack.push(r); }
        }
      }
      out.push({ plot: plotOf[q0], patches });
    }
    return out;
  };
  /** The plot the patches share the most edge with (not their own), the lowest number on a tie; -1 if they touch none. */
  const mostTouched = (patches: number[], own: number): number => {
    counts.clear();
    for (const q of patches) {
      const x = q % cols, y = (q - x) / cols;
      for (let d = 0; d < 4; d++) {
        const nx = x + DX8[d], ny = y + DY8[d];
        if (nx < 0 || ny < 0 || nx >= cols || ny >= rows) continue;
        const k = plotOf[ny * cols + nx];
        if (k !== own) counts.set(k, (counts.get(k) ?? 0) + 1);
      }
    }
    let best = -1, bestN = 0;
    for (const [k, v] of counts) if (v > bestN || (v === bestN && k < best)) { best = k; bestN = v; }
    return best;
  };
  for (let guard = 0; guard < 8; guard++) {
    const list = pieces(), largest = new Map<number, number>();
    for (const p of list) largest.set(p.plot, Math.max(largest.get(p.plot) ?? 0, p.patches.length));
    let moved = false;
    const kept = new Set<number>();
    for (const p of list) {
      if (p.patches.length === largest.get(p.plot) && !kept.has(p.plot)) { kept.add(p.plot); continue; }
      const to = mostTouched(p.patches, p.plot);
      if (to < 0) continue;
      for (const q of p.patches) plotOf[q] = to;
      moved = true;
    }
    if (!moved) break;
  }
  // No runts: a plot under `minShare` of the size aimed for joins the neighbour it shares the most edge with, the smallest first.
  for (let guard = 0; guard < seeds.length; guard++) {
    const list = pieces().filter((p) => p.patches.length < c.minShare * target).sort((a, b) => a.patches.length - b.patches.length || a.plot - b.plot);
    if (list.length === 0 || pieces().length <= 1) break;
    const p = list[0], to = mostTouched(p.patches, p.plot);
    if (to < 0) break;
    for (const q of p.patches) plotOf[q] = to;
  }

  // Number them 0 … count − 1, in the order they are first met.
  const renumber = new Map<number, number>();
  for (let q = 0; q < n; q++) {
    let k = renumber.get(plotOf[q]);
    if (k === undefined) { k = renumber.size; renumber.set(plotOf[q], k); }
    plotOf[q] = k;
  }
  return { size: P, cols, rows, plotOf, count: renumber.size };
}

/** For each plot, the plots it shares an edge with, in number order. Fixed for a map; kept. */
const neighbourCache = new WeakMap<Int16Array, number[][]>();
export function plotNeighbors(a: Pick<AnnexState, 'cols' | 'rows' | 'plotOf' | 'count'>): number[][] {
  let out = neighbourCache.get(a.plotOf);
  if (out) return out;
  const sets: Set<number>[] = Array.from({ length: a.count }, () => new Set<number>());
  for (let y = 0; y < a.rows; y++) for (let x = 0; x < a.cols; x++) {
    const q = y * a.cols + x, k = a.plotOf[q];
    if (x + 1 < a.cols && a.plotOf[q + 1] !== k) { sets[k].add(a.plotOf[q + 1]); sets[a.plotOf[q + 1]].add(k); }
    if (y + 1 < a.rows && a.plotOf[q + a.cols] !== k) { sets[k].add(a.plotOf[q + a.cols]); sets[a.plotOf[q + a.cols]].add(k); }
  }
  out = sets.map((s) => [...s].sort((x, y) => x - y));
  neighbourCache.set(a.plotOf, out);
  return out;
}

/** The plot tile `i` is in, or -1 while the whole map is owned (no plots). */
export function plotAt(world: World, i: number): number {
  const a = world.annex;
  if (!a) return -1;
  const x = i % world.grid.width, y = (i - x) / world.grid.width;
  return a.plotOf[Math.floor(y / a.size) * a.cols + Math.floor(x / a.size)];
}

const masks = new WeakMap<AnnexState, { version: number; mask: Uint8Array }>();
/** Per tile, 1 where the city owns the land; null while the whole map is owned. Kept until a plot is bought. */
export function ownedMask(world: World): Uint8Array | null {
  const a = world.annex;
  if (!a) return null;
  const c = masks.get(a);
  if (c && c.version === a.version) return c.mask;
  const { width, height } = world.grid, mask = new Uint8Array(width * height);
  for (let y = 0; y < height; y++) {
    const row = Math.floor(y / a.size) * a.cols;
    for (let x = 0; x < width; x++) mask[y * width + x] = a.owned[a.plotOf[row + Math.floor(x / a.size)]];
  }
  masks.set(a, { version: a.version, mask });
  return mask;
}

/** Whether the city owns tile `i`. Always true while the whole map is owned. */
export function tileOwned(world: World, i: number): boolean {
  const mask = ownedMask(world);
  return mask === null || mask[i] === 1;
}

/** What a plot holds, for the Land view and for choosing where a game starts. */
export interface PlotInfo {
  id: number; owned: boolean;
  /** Tiles in all; dry tiles; dry tiles with no trees; water tiles; tiles with trees. */
  tiles: number; land: number; clear: number; water: number; forest: number;
  /** Dry tiles of farmland and of desert, as the map was made (sim/countryside.ts). */
  farmland: number; desert: number;
  /** The tile nearest the middle of its dry land (of all of it if it has none). */
  tile: number;
  neighbors: number[];
  /** The outside connection points on it, as indexes into world.connections. */
  connections: number[];
}

/** Every plot, with what it holds as the map now stands. Empty while the whole map is owned. */
export function plots(world: World): PlotInfo[] {
  const a = world.annex;
  if (!a) return [];
  const { width, height } = world.grid, { terrain, vegetation } = world.layers;
  const near = plotNeighbors(a);
  const out: PlotInfo[] = Array.from({ length: a.count }, (_, id) => ({
    id, owned: a.owned[id] === 1, tiles: 0, land: 0, clear: 0, water: 0, forest: 0, farmland: 0, desert: 0, tile: -1, neighbors: near[id], connections: [],
  }));
  const sx = new Float64Array(a.count), sy = new Float64Array(a.count), ax = new Float64Array(a.count), ay = new Float64Array(a.count);
  const patchOfTile = (i: number): number => Math.floor(((i - (i % width)) / width) / a.size) * a.cols + Math.floor((i % width) / a.size);
  const plotOfTile = (i: number): number => a.plotOf[patchOfTile(i)];
  for (let i = 0; i < width * height; i++) {
    const p = out[plotOfTile(i)], x = i % width, y = (i - x) / width;
    p.tiles++; ax[p.id] += x; ay[p.id] += y;
    if (terrain[i] === TERRAIN_WATER) { p.water++; continue; }
    p.land++; sx[p.id] += x; sy[p.id] += y;
    const g = a.ground[patchOfTile(i)];
    if (g === GROUND_FARMLAND) p.farmland++; else if (g === GROUND_DESERT) p.desert++;
    if (vegetation[i] !== VEG_NONE) p.forest++; else p.clear++;
  }
  // The middle: the plot's own tile nearest the mean of its dry tiles (a dry one if it has any).
  const best = new Float64Array(a.count).fill(Infinity);
  for (let i = 0; i < width * height; i++) {
    const p = out[plotOfTile(i)];
    if (p.land > 0 && terrain[i] === TERRAIN_WATER) continue;
    const mx = p.land > 0 ? sx[p.id] / p.land : ax[p.id] / p.tiles, my = p.land > 0 ? sy[p.id] / p.land : ay[p.id] / p.tiles;
    const x = i % width, y = (i - x) / width, d = (x - mx) * (x - mx) + (y - my) * (y - my);
    if (d < best[p.id]) { best[p.id] = d; p.tile = i; }
  }
  world.connections.forEach((cn, k) => { if (cn.tile >= 0 && cn.tile < width * height) out[plotOfTile(cn.tile)].connections.push(k); });
  return out;
}

/**
 * Begin a game on a new map with most of it still to buy: cut the plots and own the starting ones. For a map
 * just generated (the highway point decides where). Does nothing, and leaves the whole map owned, unless
 * annexing is on.
 */
/** Returns the highway tiles laid from the edge, edge first (layEdgeHighway). */
export function startAnnex(world: World): number[] {
  if (!annexEnabled()) { world.annex = null; return []; }
  // The ground first; then the trees are made to fit it; then the plots, whose borders follow the field grid in farmland.
  const grid = patchGrid(world), ground = makeGround(world, grid);
  fitTrees(world, { ...grid, ground });
  const made = makePlots(world, ground);
  const a: AnnexState = { ...made, owned: new Uint8Array(made.count), ground, farmsteads: [], version: 1 };
  world.annex = a;
  const info = plots(world), near = plotNeighbors(a);
  const want = Math.min(a.count, startPlotsFor(world.grid.width, world.grid.height));
  // The highway point's plot or one touching it (any plot, on a map with no highway point): the one with the most clear dry land.
  const highway = world.connections.findIndex((cn) => cn.kind === 'highway');
  let home = info.find((p) => p.connections.includes(highway));
  // An island (no highway point; one freeway point out at sea): the start is the plot where a straight bridge
  // from that point comes ashore, and the sea it crosses is the city's too, so the bridge can be built.
  const crossing = home ? [] : world.connections.map((cn) => crossingFrom(world, cn)).find((line) => line.length > 0) ?? [];
  const landing = crossing.length > 0 ? info.find((p) => p.id === plotAt(world, crossing[crossing.length - 1])) : undefined;
  let pool = info;
  if (landing) pool = [landing];
  else if (home) {
    const hops = new Int32Array(a.count).fill(-1), queue = [home.id];
    hops[home.id] = 0;
    for (let h = 0; h < queue.length; h++) for (const k of near[queue[h]]) if (hops[k] < 0) { hops[k] = hops[queue[h]] + 1; queue.push(k); }
    pool = info.filter((p) => hops[p.id] >= 0 && hops[p.id] <= 1);
  }
  const better = (x: PlotInfo, y: PlotInfo): number => y.clear - x.clear || x.id - y.id;
  const first = [...pool].sort(better)[0];
  a.owned[first.id] = 1;
  // Then, one at a time, the unowned plot touching the start with the most clear dry land.
  // …and more while the start has too little dry land for a first town (an island's landing plot can be mostly sea).
  const dryOwned = (): number => info.reduce((sum, p) => sum + (a.owned[p.id] ? p.land : 0), 0);
  for (let have = 1; have < want || dryOwned() < BALANCE.annex.minStartLand; have++) {
    const edge = info.filter((p) => !a.owned[p.id] && p.neighbors.some((k) => a.owned[k])).sort(better);
    if (edge.length === 0 || edge[0].clear === 0) break;
    a.owned[edge[0].id] = 1;
  }
  if (landing) {
    // Both columns of the crossing: the mouth is two tiles wide.
    const along = crossing.length > 1 && Math.abs(crossing[1] - crossing[0]) === 1 ? world.grid.width : 1;
    for (const i of crossing) for (const j of [i, i + along]) if (j < world.grid.width * world.grid.height) a.owned[plotAt(world, j)] = 1;
  }
  a.startShare = ownedLandShare(a, info);
  a.version++;
  const laid = layEdgeHighway(world);
  layCountryside(world);   // country roads and farmsteads on the land still to buy (sim/countryRoads.ts)
  return laid;
}

/**
 * The highway from the highway point on the map's edge to the land the city starts on (owner 2026-12-12: edge
 * connections come pre-built and work from day one). Laid free, as ordinary highway tiles: the point is joined
 * at once (sim/connections.ts isJoined). The tiles on land the city does not own cannot be bulldozed or built
 * on until their plot is bought (commands/owned.ts), and cost no upkeep (EconomySystem). The route is the
 * cheapest by: a step 1, over water `bridgeCost`, a turn `turnCost` (so it runs straight where it can); it ends
 * on the first dry tile of the biggest piece of owned dry land, where the player takes it on. Returns the tiles laid, edge first; empty
 * with no highway point, with the whole map owned, or if no route exists.
 */
export function layEdgeHighway(world: World): number[] {
  const mask = ownedMask(world);
  const point = world.connections.find((cn) => cn.kind === 'highway');
  if (!mask || !point) return [];
  const { width, height } = world.grid, n = width * height, c = BALANCE.annex;
  const { terrain, building, rail } = world.layers;
  const reserved = new Set<number>();
  for (const cn of world.connections) if (cn !== point) { reserved.add(cn.tile); if (cn.kind === 'freeway') reserved.add(cn.tile + (cn.tile < width || cn.tile >= n - width ? 1 : width)); }
  const STEP = [-width, 1, width, -1];                              // north, east, south, west
  const ok = (i: number, from: number, d: number): boolean => {
    if (d === 1 && from % width === width - 1) return false;
    if (d === 3 && from % width === 0) return false;
    return i >= 0 && i < n && building[i] === 0 && rail[i] === 0 && !reserved.has(i);
  };
  // Cheapest route over (tile, heading), from the point heading inward.
  const x0 = point.tile % width, y0 = (point.tile - x0) / width;
  const inward = y0 === 0 ? 2 : x0 === width - 1 ? 3 : y0 === height - 1 ? 0 : 1;
  const best = new Float64Array(n * 4).fill(Infinity), prev = new Int32Array(n * 4).fill(-1);
  const heapNode: number[] = [], heapKey: number[] = [];
  const push = (node: number, key: number): void => {
    let k = heapNode.length;
    heapNode.push(node); heapKey.push(key);
    while (k > 0) {
      const p = (k - 1) >> 1;
      if (heapKey[p] <= key) break;
      heapNode[k] = heapNode[p]; heapKey[k] = heapKey[p]; k = p;
    }
    heapNode[k] = node; heapKey[k] = key;
  };
  const pop = (): [number, number] => {
    const node = heapNode[0], key = heapKey[0], lastNode = heapNode.pop()!, lastKey = heapKey.pop()!;
    const len = heapNode.length;
    if (len > 0) {
      let k = 0;
      for (;;) {
        let ch = 2 * k + 1;
        if (ch >= len) break;
        if (ch + 1 < len && heapKey[ch + 1] < heapKey[ch]) ch++;
        if (heapKey[ch] >= lastKey) break;
        heapNode[k] = heapNode[ch]; heapKey[k] = heapKey[ch]; k = ch;
      }
      heapNode[k] = lastNode; heapKey[k] = lastKey;
    }
    return [node, key];
  };
  // The route ends on the BIGGEST piece of the city's dry land, not a sliver of it across a river from the rest.
  const piece = new Int32Array(n);
  let main = 0, mainSize = 0;
  for (let s = 0, id = 0; s < n; s++) {
    if (piece[s] !== 0 || mask[s] !== 1 || terrain[s] === TERRAIN_WATER) continue;
    const stack = [s];
    let size = 0;
    piece[s] = ++id;
    while (stack.length) {
      const i = stack.pop()!, x = i % width;
      size++;
      for (const j of [x > 0 ? i - 1 : -1, x < width - 1 ? i + 1 : -1, i - width, i + width]) {
        if (j >= 0 && j < n && piece[j] === 0 && mask[j] === 1 && terrain[j] !== TERRAIN_WATER) { piece[j] = id; stack.push(j); }
      }
    }
    if (size > mainSize) { mainSize = size; main = id; }
  }
  const start = point.tile * 4 + inward;
  best[start] = 0; push(start, 0);
  let end = -1;
  while (heapNode.length) {
    const [node, key] = pop();
    if (key > best[node]) continue;
    const i = node >> 2, d = node & 3;
    if (piece[i] === main && main !== 0 && i !== point.tile) { end = node; break; }
    for (let nd = 0; nd < 4; nd++) {
      if (nd === ((d + 2) & 3)) continue;                           // no turning back
      if (i === point.tile && nd !== inward) continue;              // straight in from the edge
      const j = i + STEP[nd];
      if (!ok(j, i, nd)) continue;
      const cost = key + (terrain[j] === TERRAIN_WATER ? c.bridgeCost : 1) + (nd !== d ? c.turnCost : 0);
      const next = j * 4 + nd;
      if (cost < best[next]) { best[next] = cost; prev[next] = node; push(next, cost); }
    }
  }
  if (end < 0 && !(mask[point.tile] === 1)) return [];
  const tiles: number[] = [];
  for (let node = end; node >= 0; node = prev[node]) tiles.push(node >> 2);
  if (end < 0) tiles.push(point.tile);                              // the point is on owned land already: just its tile
  tiles.reverse();
  const laid: number[] = [];
  for (const i of tiles) {
    const x = i % width, y = (i - x) / width;
    if (world.layers.roadClass[i] === ROAD_HIGHWAY || world.setRoad(x, y, ROAD_HIGHWAY)) laid.push(i);
  }
  return laid;
}

/**
 * A city with no plots (begun before annexing) gets one, the whole map, and owns it; its ground is grass, which shows
 * nothing of its own on owned land. The same as a city that has bought every plot, so the ground brushes and the
 * fields need no case of their own. Nothing happens to a city that has plots.
 */
export function ownWholeMap(world: World): void {
  if (world.annex) return;
  const grid = patchGrid(world), n = grid.cols * grid.rows, { width, height } = world.grid, ground = new Uint8Array(n);
  const { size: S, cols } = grid, terrain = world.layers.terrain;
  for (let q = 0; q < n; q++) {   // an all-water patch has no ground
    const x0 = (q % cols) * S, y0 = Math.floor(q / cols) * S, x1 = Math.min(width, x0 + S), y1 = Math.min(height, y0 + S);
    for (let y = y0; y < y1 && ground[q] === GROUND_NONE; y++) for (let x = x0; x < x1; x++) if (terrain[y * width + x] !== TERRAIN_WATER) { ground[q] = GROUND_GRASS; break; }
  }
  world.annex = { ...grid, plotOf: new Int16Array(n), count: 1, owned: Uint8Array.of(1), ground, farmsteads: [], version: 1 };
}

/** Whether `a` is what ownWholeMap makes, with no ground painted since: not saved, as it is made again on loading. */
function plainWholeMap(a: AnnexState): boolean {
  return a.count === 1 && a.startShare === undefined && a.farmsteads.length === 0 && !a.roads && a.ground.every((g) => g === GROUND_NONE || g === GROUND_GRASS);
}

/** How many plots the city owns (0 while the whole map is owned and there are none). */
export function ownedPlotCount(world: World): number {
  const a = world.annex;
  let k = 0;
  if (a) for (let p = 0; p < a.count; p++) k += a.owned[p];
  return k;
}

/** What a plot costs: money and political capital. */
export interface PlotPrice { money: number; pc: number }

/** The share of the map's dry land the city owns (0 on a map with no dry land). */
function ownedLandShare(a: Pick<AnnexState, 'owned'>, info: readonly PlotInfo[]): number {
  let all = 0, mine = 0;
  for (const p of info) { all += p.land; if (a.owned[p.id]) mine += p.land; }
  return all > 0 ? mine / all : 0;
}

/**
 * A price the HUD shows exactly (main.ts formatMoney writes "$332.0k" and "$5.5M"): three significant digits, to
 * the $100 at least, and from $1M to the $100k. $331,640 → $332,000; $5,450,000 → $5,500,000.
 */
function readable(n: number): number {
  if (!(n > 0) || !Number.isFinite(n)) return 0;
  const step = Math.max(n >= 999_500 ? 100_000 : 100, Math.pow(10, Math.floor(Math.log10(n)) - 2));
  return Math.round(n / step) * step;
}

/**
 * The price of plot `id` now (BALANCE.annex.price; owner 2026-12-24, ENGINEER 3's option A).
 *
 * Money goes by how much of the map's DRY land the city owns, not by how many plots it has bought:
 *   money = base × size × climb × ease
 *   size  = the plot's dry land ÷ the mean plot's (never under `minSize`: open sea is cheap, not free); the mean
 *           is of the plots at least `landPlotShare` dry, so the sea off a coast does not make every dry plot dear
 *   s     = the share owned halfway through this purchase, less half a mean plot's share: so buying big plots
 *           first is no cheaper than small ones first, and an average plot costs what it would by the share
 *           owned before it
 *   climb = e^(climbRate × (min(s, climbUntil) − s0)), never under 1; s0 = the share a new game began with
 *   ease  = 1 + easeRate × max(0, s − climbUntil): past climbUntil the price rises in a straight line
 * rounded so the price charged is the price shown (`readable`). The political capital is `pc` × `factor` per plot bought since the start,
 * never over `pcCapShare` of the city's cap today, so a plot can always be saved up for.
 */
export function plotPrice(world: World, id: number, info: readonly PlotInfo[] = plots(world)): PlotPrice {
  const c = BALANCE.annex.price, p = info[id], a = world.annex;
  const starts = startPlotsFor(world.grid.width, world.grid.height);
  const bought = Math.max(0, ownedPlotCount(world) - starts);
  const pc = Math.round(Math.min(c.pc * Math.pow(c.factor, bought), c.pcCapShare * pcCap(world)));
  let dry = 0;
  for (const q of info) dry += q.land;
  if (!a || !p || info.length === 0 || dry <= 0) return { money: readable(c.money), pc };
  // The mean plot: of the plots with at least `landPlotShare` of their tiles dry (open sea would make it small, and every
  // dry plot dear, on a coast); every plot if none has.
  let landPlots = 0, landOnThem = 0;
  for (const q of info) if (q.tiles > 0 && q.land >= c.landPlotShare * q.tiles) { landPlots++; landOnThem += q.land; }
  const mean = landPlots > 0 ? landOnThem / landPlots / dry : 1 / info.length, share = p.land / dry;
  const s0 = a.startShare ?? Math.min(1, starts / info.length);
  const s = ownedLandShare(a, info) + share / 2 - mean / 2;
  const climb = Math.max(1, Math.exp(c.climbRate * (Math.min(s, c.climbUntil) - s0)));
  const ease = 1 + c.easeRate * Math.max(0, s - c.climbUntil);
  return { money: readable(c.money * Math.max(c.minSize, share / mean) * climb * ease), pc };
}

/** Why plot `id` cannot be bought now, or null if it can. */
export type PlotBlocker = 'none' | 'owned' | 'notAdjacent' | 'funds' | 'politicalCapital';
export function plotBlocker(world: World, id: number, info: readonly PlotInfo[] = plots(world)): PlotBlocker | null {
  const a = world.annex;
  if (!a || !Number.isInteger(id) || id < 0 || id >= a.count) return 'none';
  if (a.owned[id]) return 'owned';
  if (!plotNeighbors(a)[id].some((k) => a.owned[k] === 1)) return 'notAdjacent';
  const price = plotPrice(world, id, info);
  if (world.budget.money < price.money) return 'funds';
  if (world.budget.politicalCapital < price.pc) return 'politicalCapital';
  return null;
}

/** The city can buy a plot with land on it now (money and political capital), and has not bought one yet. */
export function firstPlotAffordable(world: World): boolean {
  const a = world.annex;
  if (!a) return false;
  const info = plots(world);
  if (a.startShare !== undefined && ownedLandShare(a, info) > a.startShare + 1e-9) return false;
  return info.some((p) => p.land > 0 && plotBlocker(world, p.id, info) === null);
}

/**
 * Buy plot `id`: it must touch owned land, and the city must have the money and the political capital. Pays both
 * and owns it from now on. NOT a command: there is no undo (owner 2026-12-12). What stands on the plot (the
 * highway from the edge, trees) is the city's as it is; its roads cost upkeep from now on. Returns why not, or
 * null when bought.
 */
export function buyPlot(world: World, id: number): PlotBlocker | null {
  const why = plotBlocker(world, id);
  if (why) return why;
  const a = world.annex!, price = plotPrice(world, id);
  world.budget.money -= price.money;
  world.budget.politicalCapital -= price.pc;
  a.owned[id] = 1;
  a.version++;
  openCountryRoads(world, id);   // its country roads are streets from now on (sim/countryRoads.ts)
  // Its countryside farmsteads are the city's from now on (sim/farmland.ts): real buildings, at no price.
  const size = a.size, mine = (f: { x: number; y: number }) => a.plotOf[Math.floor(f.y / size) * a.cols + Math.floor(f.x / size)] === id;
  for (const f of a.farmsteads.filter(mine)) world.placeBuilding(f.x, f.y, BUILDING_FARMSTEAD);
  a.farmsteads = a.farmsteads.filter((f) => !mine(f));
  world.grid.markAllDirty();
  return null;
}

/** `world.annex` for a save: the patch grid, the plots as runs of (plot, count) over the patches, and the owned plots. Undefined while the whole map is owned (and no ground painted, in a city from before annexing). */
export function packAnnex(world: World): { size: number; cols: number; rows: number; runs: number[]; owned: number[]; ground?: number[]; farmsteads?: number[]; roads?: number[]; startShare?: number; toldAffordable?: boolean } | undefined {
  const a = world.annex;
  if (!a || plainWholeMap(a)) return undefined;
  const runs: number[] = [];
  for (let q = 0; q < a.plotOf.length;) {
    let e = q + 1;
    while (e < a.plotOf.length && a.plotOf[e] === a.plotOf[q]) e++;
    runs.push(a.plotOf[q], e - q);
    q = e;
  }
  const owned: number[] = [];
  for (let p = 0; p < a.count; p++) if (a.owned[p]) owned.push(p);
  return { size: a.size, cols: a.cols, rows: a.rows, runs, owned, ...(a.ground.some((g) => g !== 0) ? { ground: packGround(a.ground) } : {}),
    ...(a.farmsteads.length > 0 ? { farmsteads: a.farmsteads.map((f) => f.y * world.grid.width + f.x) } : {}),
    ...(a.roads ? { roads: packBits(a.roads) } : {}),
    ...(a.startShare !== undefined ? { startShare: a.startShare } : {}),
    ...(a.toldAffordable ? { toldAffordable: true } : {}) };
}

/** A 0/1 tile layer for a save: run lengths, zeros first, alternating. */
function packBits(bits: Uint8Array): number[] {
  const runs: number[] = [];
  let want = 0;
  for (let i = 0; i < bits.length;) {
    let e = i;
    while (e < bits.length && bits[e] === want) e++;
    runs.push(e - i);
    i = e; want = 1 - want;
  }
  return runs;
}

/** Saved run lengths read back for `n` tiles. Undefined if missing, damaged or all zero. */
function unpackBits(raw: unknown, n: number): Uint8Array | undefined {
  if (!Array.isArray(raw)) return undefined;
  const bits = new Uint8Array(n);
  let i = 0, want = 0, any = false;
  for (const r of raw) {
    const len = Number(r);
    if (!Number.isInteger(len) || len < 0 || i + len > n) return undefined;
    if (want && len > 0) { bits.fill(1, i, i + len); any = true; }
    i += len; want = 1 - want;
  }
  return i === n && any ? bits : undefined;
}

/** A saved `annex` read back. Null (the whole map owned) if it is missing or does not fit this map: a damaged save must never lock a city out of its land. */
export function unpackAnnex(world: World, raw: unknown): AnnexState | null {
  const r = raw as { size?: unknown; cols?: unknown; rows?: unknown; runs?: unknown; owned?: unknown; ground?: unknown; farmsteads?: unknown; roads?: unknown; startShare?: unknown; toldAffordable?: unknown } | null | undefined;
  if (!r || typeof r !== 'object' || !Array.isArray(r.runs) || r.runs.length % 2 !== 0 || !Array.isArray(r.owned)) return null;
  const size = Number(r.size), cols = Number(r.cols), rows = Number(r.rows);
  if (!Number.isInteger(size) || size < 1) return null;
  if (cols !== Math.ceil(world.grid.width / size) || rows !== Math.ceil(world.grid.height / size)) return null;
  const n = cols * rows, plotOf = new Int16Array(n);
  let q = 0, count = 0;
  for (let k = 0; k < r.runs.length; k += 2) {
    const plot = Number(r.runs[k]), len = Number(r.runs[k + 1]);
    if (!Number.isInteger(plot) || plot < 0 || plot > 0x7ffe || !Number.isInteger(len) || len < 1 || q + len > n) return null;
    plotOf.fill(plot, q, q + len);
    q += len;
    count = Math.max(count, plot + 1);
  }
  if (q !== n) return null;
  const owned = new Uint8Array(count);
  for (const p of r.owned) {
    if (!Number.isInteger(p) || p < 0 || p >= count) return null;
    owned[p] = 1;
  }
  if (!owned.some((v) => v === 1)) return null;                     // a city that owns nothing cannot be played
  // Countryside farmsteads: tile indexes. Any that do not fit the map are left out (scenery must never cost a city its save).
  const W = world.grid.width, tiles = W * world.grid.height;
  const farmsteads = (Array.isArray(r.farmsteads) ? r.farmsteads : []).filter((t): t is number => Number.isInteger(t) && t >= 0 && t < tiles).map((t) => ({ x: t % W, y: Math.floor(t / W) }));
  const roads = unpackBits(r.roads, tiles);
  const startShare = typeof r.startShare === 'number' && r.startShare > 0 && r.startShare <= 1 ? r.startShare : undefined;
  return { size, cols, rows, plotOf, count, owned, ground: unpackGround(r.ground, n), farmsteads, ...(roads ? { roads } : {}), ...(startShare !== undefined ? { startShare } : {}), ...(r.toldAffordable === true ? { toldAffordable: true } : {}), version: 1 };
}
