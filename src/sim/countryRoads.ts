// Country roads and countryside farmsteads (docs/COUNTRYSIDE_ECOSYSTEM.md §4–5; owner's answers 2026-12-15).
// Made once, when a game with land to buy starts (sim/annex.ts startAnnex), after the ground, the plots and the
// highway from the edge. Numbers in BALANCE.annex.country.
//
//   Section lines  Every `roadEvery` field cells (2 cells = 32 tiles) a line runs north–south and east–west
//                  across the map, along the field cells' edges. Roads lie only on lines (but for one short spur).
//   The hub        Where the network starts: the highway from the edge. On an island (no highway) the tile
//                  where the bridge will come ashore (sim/connections.ts crossingFrom). With neither, the edge of
//                  the city's own land.
//   Farmsteads     FIRST, by a rule and no dice (US section farms): one every 32 tiles along the north–south
//                  lines, midway between crossings, working the 32 × 32 block astride its road; then the same
//                  along the east–west lines for the cells left over; then at crossings; then a small farm on any
//                  single cell left beside a line. Each stands just south-east of its grid corner with its
//                  gate on a line, and works the cells round that corner that lie WHOLLY inside its own plot, are
//                  mostly clear farmland ground and are no other's; it needs `minCells` of them (1 in the last
//                  round). It needs a way to the hub along the lines; and no long lonely roads: a stretch of that
//                  way over forest, scrub or desert longer than `wildFree` tiles must serve a farmstead for every
//                  `wildPerFarm` tiles of it, or the farmsteads behind it are not placed.
//   Roads          THEN, to serve them: every farmstead's cheapest way to the hub (a step costs more over
//                  forest, scrub and desert, so roads keep to open country), and each whole stretch of line
//                  (crossing to crossing) with fields on both sides, or on one side and the dice willing
//                  (`keepRoad`), where it joins those roads.
//   No dead ends   A road ends only at a farmstead's gate, at another road, or at the map's edge. A loose end is
//                  taken back to the last of those.
//   In the city    Where a road runs through the city's own land (a farm's way to the hub often does) it is laid
//                  there as a real STREET, free (owner: "as prototyped", with upkeep): the roads do not stop at
//                  the start plot's border.
//   Scenery        On land not owned a country road is NOT a road tile: it is a mark in world.annex.roads (saved),
//                  which the renderer draws and nothing in the simulation reads. (As real street tiles they
//                  doubled a grown 512 city's tick: ENGINEER 3, 2026-12-13.) When a plot is bought its country
//                  roads are laid as ordinary STREET tiles (openCountryRoads), and its farmsteads are made real
//                  (buyPlot): with their road beside them they are alive at once.
//
// Its own seeded rng (only for the one-sided stretches of road).

import type { World } from './World';
import { BALANCE } from '../data/balance';
import { TERRAIN_WATER, ROAD_NONE, ROAD_STREET, ROAD_HIGHWAY, VEG_NONE } from './constants';
import { ownedMask, plotAt } from './annex';
import { crossingFrom } from './connections';
import { GROUND_FARMLAND, GROUND_FOREST, GROUND_DESERT, GROUND_SCRUB } from './countryside';
import { FIELD_CELL, cornerCells, nearestCorner, cellWithin } from './farmland';
import { mulberry32 } from './rng';

/** What a step along a line costs the way from a farm to the hub, by the ground it crosses (index: GROUND_…): roads keep to open country. */
const STEP_COST = [1.5, 1, 6, 4, 1.5, 2.5];

/** Mark the country roads and choose the countryside farmsteads. Returns the road tiles (also in world.annex.roads) and the farmsteads (also in world.annex.farmsteads). Nothing with the whole map owned. */
export function layCountryside(world: World): { roads: number[]; farmsteads: { x: number; y: number }[] } {
  const a = world.annex, mask = ownedMask(world);
  if (!a || !mask) return { roads: [], farmsteads: [] };
  const C = BALANCE.annex.country, { width, height } = world.grid, n = width * height;
  const { terrain, roadClass, building, vegetation, rail } = world.layers;
  const L = FIELD_CELL * Math.max(1, Math.round(C.roadEvery)), half = L / 2;
  const rng = mulberry32((world.seed ^ 0xC0A7D5) >>> 0);
  const groundOf = (i: number): number => {
    const x = i % width;
    return a.ground[Math.floor(((i - x) / width) / a.size) * a.cols + Math.floor(x / a.size)];
  };
  const farmland = (i: number): boolean => groundOf(i) === GROUND_FARMLAND;
  const reserved = new Set(world.connections.map((cn) => cn.tile));
  /** Land a road could be on, or is on already: the city's own land too (a road through it is laid as a street). */
  const passable = (i: number): boolean => terrain[i] !== TERRAIN_WATER && building[i] === 0 && rail[i] === 0 && !reserved.has(i);
  const free = (i: number): boolean => mask[i] === 0 && passable(i);
  const onLine = (x: number, y: number): boolean => (x % L === 0 && x > 0 && x < width - 1) || (y % L === 0 && y > 0 && y < height - 1);
  const STEP = [-width, 1, width, -1];
  const steps = (i: number, d: number): number => {
    if ((d === 1 && i % width === width - 1) || (d === 3 && i % width === 0)) return -1;
    const j = i + STEP[d];
    return j >= 0 && j < n ? j : -1;
  };

  // Every tile of a line a road could be on.
  const line = new Uint8Array(n);
  for (let y = 0; y < height; y++) for (let x = 0; x < width; x++) if (onLine(x, y) && passable(y * width + x)) line[y * width + x] = 1;

  // The hub: the highway from the edge; on an island, where the bridge will come ashore.
  const hub: number[] = [];
  for (let i = 0; i < n; i++) if (roadClass[i] === ROAD_HIGHWAY) hub.push(i);
  if (hub.length === 0) for (const cn of world.connections) { const sea = crossingFrom(world, cn); if (sea.length > 0) { hub.push(sea[sea.length - 1]); break; } }
  const seeds: number[] = [], spur: number[] = [];
  for (const h of hub) {
    if (line[h]) seeds.push(h);
    for (let d = 0; d < 4; d++) { const j = steps(h, d); if (j >= 0 && line[j] && roadClass[j] === ROAD_NONE) seeds.push(j); }
  }
  if (seeds.length === 0 && hub.length > 0) {
    // The hub is on no line: the shortest straight spur from it to one.
    let best: number[] | null = null;
    for (const h of hub) for (let d = 0; d < 4; d++) {
      const walk: number[] = [];
      for (let i = steps(h, d), k = 0; i >= 0 && k < L && passable(i) && roadClass[i] === ROAD_NONE; i = steps(i, d), k++) {
        walk.push(i);
        if (line[i]) { if (!best || walk.length < best.length) best = walk.slice(); break; }
      }
    }
    if (best) { spur.push(...best); seeds.push(best[best.length - 1]); }
  }
  if (seeds.length === 0) {
    // No hub, or none a line can be reached from: the lines start where they leave the city's own land.
    for (let i = 0; i < n; i++) {
      if (!line[i] || mask[i] === 1) continue;
      for (let d = 0; d < 4; d++) { const j = steps(i, d); if (j >= 0 && mask[j] === 1) { seeds.push(i); break; } }
    }
  }

  // The cheapest way from every line tile back to the hub, along the lines (a small Dijkstra: a few thousand tiles).
  const cost = new Float64Array(n).fill(Infinity), parent = new Int32Array(n).fill(-2);
  const heap: number[] = [];
  const push = (i: number): void => {
    heap.push(i);
    for (let k = heap.length - 1; k > 0;) { const p = (k - 1) >> 1; if (cost[heap[p]] <= cost[heap[k]]) break; [heap[p], heap[k]] = [heap[k], heap[p]]; k = p; }
  };
  const pop = (): number => {
    const top = heap[0], last = heap.pop()!;
    if (heap.length > 0) {
      heap[0] = last;
      for (let k = 0; ;) {
        const l = 2 * k + 1, r = l + 1;
        let m = k;
        if (l < heap.length && cost[heap[l]] < cost[heap[m]]) m = l;
        if (r < heap.length && cost[heap[r]] < cost[heap[m]]) m = r;
        if (m === k) break;
        [heap[m], heap[k]] = [heap[k], heap[m]]; k = m;
      }
    }
    return top;
  };
  for (const s of seeds) if (parent[s] === -2) { parent[s] = -1; cost[s] = 0; push(s); }
  const done = new Uint8Array(n);
  while (heap.length > 0) {
    const i = pop();
    if (done[i]) continue;
    done[i] = 1;
    for (let d = 0; d < 4; d++) {
      const j = steps(i, d);
      if (j < 0 || !line[j] || done[j]) continue;
      const g = mask[j] === 1 ? 0 : groundOf(j);
      const c = cost[i] + (STEP_COST[g] ?? 1.5);
      if (c < cost[j]) { cost[j] = c; parent[j] = i; push(j); }
    }
  }
  const reached = (i: number): boolean => i >= 0 && parent[i] !== -2;

  // Farmsteads, by the rule at the top of the file.
  const open = (i: number): boolean => free(i) && roadClass[i] === ROAD_NONE;
  const cols = Math.ceil(width / FIELD_CELL), taken = new Set<number>(), farmsteads: { x: number; y: number }[] = [];
  let gates: number[] = [], cellsOf: number[][] = [];
  const worked = new Uint8Array(cols * Math.ceil(height / FIELD_CELL));
  const tryCorner = (cx: number, cy: number, need: number): void => {
    if (cx + 2 >= width || cy + 2 >= height) return;
    const x = cx + 1, y = cy + 1;     // the yard's north-west tile: just south-east of the corner
    const yard = [y * width + x, y * width + x + 1, (y + 1) * width + x, (y + 1) * width + x + 1];
    if (!yard.every((i) => open(i) && !line[i] && farmland(i))) return;
    // Its gate: a line it can reach the hub by, on the tile to its west or its north.
    const gate = [yard[0] - 1, yard[0] - width].filter((i) => line[i] && reached(i)).sort((p, q) => cost[p] - cost[q])[0];
    if (gate === undefined) return;
    // It works whole cells of its own plot only (no field is cut by a plot's border), and needs enough of them.
    const plot = plotAt(world, yard[0]);
    if (yard.some((i) => plotAt(world, i) !== plot)) return;
    const good: number[] = [], mine: number[] = [];
    for (const q of cornerCells(world, nearestCorner(world, x, y))) {
      if (!cellWithin(world, q, plot)) continue;
      mine.push(q);
      if (taken.has(q)) continue;
      const x0 = (q % cols) * FIELD_CELL, y0 = Math.floor(q / cols) * FIELD_CELL;
      let all = 0, ok = 0;
      for (let ty = y0; ty < Math.min(height, y0 + FIELD_CELL); ty++) for (let tx = x0; tx < Math.min(width, x0 + FIELD_CELL); tx++) {
        all++;
        if (open(ty * width + tx) && farmland(ty * width + tx)) ok++;
      }
      if (all > 0 && ok >= C.farmShare * all) good.push(q);
    }
    if (good.length < need) return;
    // It works every whole cell of its plot round its corner (sim/farmland.ts farmStatus), the poorer ones too.
    for (const q of mine) taken.add(q);
    cellsOf.push(mine);
    for (const i of yard) if (vegetation[i] !== VEG_NONE) { vegetation[i] = VEG_NONE; world.grid.markDirty(i % width, (i - (i % width)) / width); }
    farmsteads.push({ x, y });
    gates.push(gate);
  };
  for (const need of [C.minCells, 1]) {
    for (let cx = L; cx < width; cx += L) for (let cy = half; cy < height; cy += L) tryCorner(cx, cy, need);
    for (let cy = L; cy < height; cy += L) for (let cx = half; cx < width; cx += L) tryCorner(cx, cy, need);
    for (let cy = L; cy < height; cy += L) for (let cx = L; cx < width; cx += L) tryCorner(cx, cy, need);
  }
  // No long lonely roads (owner, 2026-12-15). A WILD stretch is a run of a farm's way over forest, scrub or
  // desert. One up to `wildFree` tiles long is always fine. A longer one must be worth its length: it has to serve
  // a farmstead for every `wildPerFarm` tiles of it (so one road out to a farm belt, not one to each far farm).
  // Farmsteads that fail go, which may leave others short: again until all that stand pass.
  const isWild = (i: number): boolean => { if (mask[i] === 1) return false; const g = groundOf(i); return g === GROUND_FOREST || g === GROUND_SCRUB || g === GROUND_DESERT; };
  const served = new Int32Array(n);
  for (let alive = farmsteads.map(() => true), again = true; again;) {
    again = false;
    served.fill(0);
    gates.forEach((g, k) => { if (alive[k]) for (let j = g; j >= 0; j = parent[j]) served[j]++; });
    const drop: number[] = [];
    gates.forEach((g, k) => {
      if (!alive[k]) return;
      let run = 0, least = Infinity, bad = false;
      const close = (): void => { if (run > C.wildFree && least * C.wildPerFarm < run) bad = true; run = 0; least = Infinity; };
      for (let j = g; j >= 0; j = parent[j]) { if (isWild(j)) { run++; least = Math.min(least, served[j]); } else close(); }
      close();
      if (bad) drop.push(k);
    });
    for (const k of drop) { alive[k] = false; again = true; }
    if (!again) {
      const keepFarm = (_: unknown, k: number): boolean => alive[k];
      const f2 = farmsteads.filter(keepFarm), g2 = gates.filter(keepFarm), c2 = cellsOf.filter(keepFarm);
      farmsteads.length = 0; farmsteads.push(...f2);
      gates = g2; cellsOf = c2;
    }
  }
  taken.clear();
  for (const mine of cellsOf) for (const q of mine) { taken.add(q); worked[q] = 1; }

  // A worked cell's farmland is fields: its trees go, but for the line of trees along a river (within the reach of water).
  const reach = BALANCE.annex.ground.riparian.reach;
  const byWater = (tx: number, ty: number): boolean => {
    for (let y = Math.max(0, ty - reach); y <= Math.min(height - 1, ty + reach); y++) for (let x = Math.max(0, tx - reach); x <= Math.min(width - 1, tx + reach); x++) if (terrain[y * width + x] === TERRAIN_WATER) return true;
    return false;
  };
  for (const q of taken) {
    const x0 = (q % cols) * FIELD_CELL, y0 = Math.floor(q / cols) * FIELD_CELL;
    for (let ty = y0; ty < Math.min(height, y0 + FIELD_CELL); ty++) for (let tx = x0; tx < Math.min(width, x0 + FIELD_CELL); tx++) {
      const i = ty * width + tx;
      if (vegetation[i] !== VEG_NONE && mask[i] === 0 && farmland(i) && !byWater(tx, ty)) { vegetation[i] = VEG_NONE; world.grid.markDirty(tx, ty); }
    }
  }

  // Roads: every farmstead's way to the hub, and the section roads of a farm belt.
  const keep = new Uint8Array(n);
  const trace = (i: number): void => { for (let j = i; j >= 0 && !keep[j]; j = parent[j]) keep[j] = 1; };
  for (const g of gates) trace(g);
  if (gates.length > 0) for (const i of spur) keep[i] = 1;
  const cellAt = (x: number, y: number): number => (x < 0 || y < 0 || x >= width || y >= height ? 0 : worked[Math.floor(y / FIELD_CELL) * cols + Math.floor(x / FIELD_CELL)]);
  const segment = (tiles: number[], sideA: number, sideB: number, ends: number[]): void => {
    if (tiles.length < L - 1 || tiles.some((i) => !line[i] || mask[i] === 1 || !reached(i))) return;
    if (sideA + sideB === 0) return;
    if ((sideA === 0 || sideB === 0) && rng() >= C.keepRoad) return;
    // (No way of its own to the hub: it joins the farms' roads at its ends, or the pruning below takes it back.)
    for (const i of tiles) keep[i] = 1;
    // …with the crossing at each end, so stretches in a row are one road.
    for (const i of ends) if (i >= 0 && i < n && line[i] && reached(i)) keep[i] = 1;
  };
  for (let x = L; x < width - 1; x += L) for (let y0 = 0; y0 < height; y0 += L) {
    const tiles: number[] = [];
    for (let y = y0 + 1; y < Math.min(height, y0 + L); y++) tiles.push(y * width + x);
    segment(tiles, cellAt(x - 1, y0 + 1) + cellAt(x - 1, y0 + half + 1), cellAt(x + 1, y0 + 1) + cellAt(x + 1, y0 + half + 1), [y0 * width + x, (y0 + L) * width + x]);
  }
  for (let y = L; y < height - 1; y += L) for (let x0 = 0; x0 < width; x0 += L) {
    const tiles: number[] = [];
    for (let x = x0 + 1; x < Math.min(width, x0 + L); x++) tiles.push(y * width + x);
    segment(tiles, cellAt(x0 + 1, y - 1) + cellAt(x0 + half + 1, y - 1), cellAt(x0 + 1, y + 1) + cellAt(x0 + half + 1, y + 1), x0 + L < width ? [y * width + x0, y * width + x0 + L] : [y * width + x0]);
  }
  // No dead ends: a loose end is taken back to the last gate, road or edge.
  const isGate = new Uint8Array(n);
  for (const g of gates) isGate[g] = 1;
  const isHub = new Uint8Array(n);
  for (const h of hub) isHub[h] = 1;
  const joins = (j: number): boolean => j >= 0 && (keep[j] === 1 || roadClass[j] !== ROAD_NONE || isHub[j] === 1);
  const loose = (i: number): boolean => {
    if (!keep[i] || isGate[i] || isHub[i]) return false;
    const x = i % width, y = (i - x) / width;
    let k = x === 0 || y === 0 || x === width - 1 || y === height - 1 ? 1 : 0;
    for (let d = 0; d < 4; d++) if (joins(steps(i, d))) k++;
    return k < 2;
  };
  const ends: number[] = [];
  for (let i = 0; i < n; i++) if (loose(i)) ends.push(i);
  while (ends.length > 0) {
    const i = ends.pop()!;
    if (!loose(i)) continue;
    keep[i] = 0;
    for (let d = 0; d < 4; d++) { const j = steps(i, d); if (j >= 0 && keep[j]) ends.push(j); }
  }

  // Lay them: scenery on land not owned; a real street (free) where one runs through the city's own land.
  const roads: number[] = [], scenery = new Uint8Array(n);
  for (let i = 0; i < n; i++) {
    if (!keep[i] || roadClass[i] !== ROAD_NONE) continue;
    const x = i % width, y = (i - x) / width;
    if (mask[i] === 1) { world.setRoad(x, y, ROAD_STREET); continue; }
    scenery[i] = 1;
    roads.push(i);
    // No tree stands on a road.
    if (vegetation[i] !== VEG_NONE) { vegetation[i] = VEG_NONE; world.grid.markDirty(x, y); }
  }
  a.roads = roads.length > 0 ? scenery : undefined;
  farmsteads.sort((p, q) => p.y - q.y || p.x - q.x);
  a.farmsteads = farmsteads;
  a.version++;
  return { roads, farmsteads };
}

/** Plot `plot` has just been bought: lay its country roads as ordinary street tiles, free. Returns how many. */
export function openCountryRoads(world: World, plot: number): number {
  const a = world.annex;
  if (!a || !a.roads) return 0;
  const { width, height } = world.grid, roads = a.roads;
  let laid = 0;
  for (let y = 0; y < height; y++) for (let x = 0; x < width; x++) {
    const i = y * width + x;
    if (roads[i] !== 1 || a.plotOf[Math.floor(y / a.size) * a.cols + Math.floor(x / a.size)] !== plot) continue;
    roads[i] = 0;
    if (world.layers.roadClass[i] === ROAD_NONE && world.setRoad(x, y, ROAD_STREET)) laid++;
  }
  if (!roads.some((v) => v === 1)) a.roads = undefined;
  a.version++;
  return laid;
}

/**
 * A save from the few hours when country roads were real street tiles (#881): every street on land not owned is
 * one (nothing can be built there), so take them off the map and mark them as scenery. Does nothing to any other save.
 */
export function adoptCountryRoads(world: World): number {
  const a = world.annex, mask = ownedMask(world);
  if (!a || !mask || a.roads) return 0;
  const { width } = world.grid, n = mask.length, roads = new Uint8Array(n);
  let moved = 0;
  for (let i = 0; i < n; i++) {
    if (mask[i] !== 0 || world.layers.roadClass[i] !== ROAD_STREET) continue;
    if (world.setRoad(i % width, (i - (i % width)) / width, ROAD_NONE)) { roads[i] = 1; moved++; }
  }
  if (moved > 0) { a.roads = roads; a.version++; }
  return moved;
}
