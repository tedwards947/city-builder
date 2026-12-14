// Country roads and countryside farmsteads (EXPANSION_DESIGN.md §2; owner 2026-12-13: "farms have roads even
// before a city annexes the land"). Made once, when a game with land to buy starts (sim/annex.ts startAnnex),
// after the highway from the edge is laid. Numbers in BALANCE.annex.country (placeholders).
//
//   Section lines  Every `roadEvery` field cells (sim/farmland.ts; 2 cells = 32 tiles) a line runs north–south
//                  and east–west across the map, along the farm tracks. A SEGMENT is the stretch of a line
//                  between two crossings.
//   Roads          A segment is WANTED when it is dry, on land not owned, mostly through farmland ground, and
//                  the dice keep it (`keepRoad`): so the roads follow the farmland and are no perfect lattice.
//                  Wanted segments become country roads, with whatever stretches of line it takes
//                  to join each to the highway from the edge (the shortest way along the lines, over any dry
//                  ground), or to the edge of the city's own land, for the player to join. What cannot be
//                  joined is not laid. If the highway crosses no line, one short spur joins it to the nearest.
//   Scenery        A country road is NOT a road tile while its land is not owned: it is a mark in
//                  world.annex.roads (saved), which the renderer draws and nothing in the simulation reads.
//                  (As real street tiles they doubled a grown 512 city's tick: ENGINEER 3, 2026-12-13.) So no
//                  traffic uses them and they cost nothing. When a plot is bought its country roads are laid
//                  as ordinary STREET tiles (openCountryRoads): the city's streets from then on, with upkeep.
//   Farmsteads     At field-grid corners beside a laid road. A farmstead works those of the four cells round
//                  its corner that lie WHOLLY inside its own plot (no field is cut by a plot's border: owner,
//                  2026-12-14) and that no other works; it stands only with `minCells` of them, mostly
//                  farmland ground (trees do not count against it: its cells are cleared of them): world.annex.farmsteads
//                  (scenery until bought; buyPlot makes them real, and with a road beside them they are alive
//                  at once). Each stands just south-east of its corner, off the lanes.
//
// Draws from its own seeded rng for every choice.

import type { World } from './World';
import { BALANCE } from '../data/balance';
import { TERRAIN_WATER, ROAD_NONE, ROAD_STREET, ROAD_HIGHWAY, VEG_NONE } from './constants';
import { ownedMask, plotAt } from './annex';
import { GROUND_FARMLAND } from './countryside';
import { FIELD_CELL, farmsteadCells, isFarmTrack, cellWithin } from './farmland';
import { mulberry32 } from './rng';

/** What a step along a line costs the way from a farm to the highway, by the ground it crosses: roads keep to open country. */
const STEP_COST = [1.5, 1, 6, 4, 1.5, 2.5];

/** Mark the country roads and choose the countryside farmsteads. Returns the road tiles (also in world.annex.roads) and the farmsteads (also in world.annex.farmsteads). Nothing with the whole map owned. */
export function layCountryside(world: World): { roads: number[]; farmsteads: { x: number; y: number }[] } {
  const a = world.annex, mask = ownedMask(world);
  if (!a || !mask) return { roads: [], farmsteads: [] };
  const C = BALANCE.annex.country, { width, height } = world.grid, n = width * height;
  const { terrain, roadClass, building, vegetation, rail } = world.layers;
  const L = FIELD_CELL * Math.max(1, Math.round(C.roadEvery));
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

  // Where the network starts: line tiles on or beside the highway from the edge.
  const highway: number[] = [];
  for (let i = 0; i < n; i++) if (roadClass[i] === ROAD_HIGHWAY) highway.push(i);
  const seeds: number[] = [], spur: number[] = [];
  for (const h of highway) {
    if (line[h]) seeds.push(h);
    for (let d = 0; d < 4; d++) { const j = steps(h, d); if (j >= 0 && line[j] && roadClass[j] === ROAD_NONE) seeds.push(j); }
  }
  if (seeds.length === 0) {
    // The highway crosses no line: the shortest straight spur from it to one.
    let best: number[] | null = null;
    for (const h of highway) for (let d = 0; d < 4; d++) {
      const walk: number[] = [];
      for (let i = steps(h, d), k = 0; i >= 0 && k < L && passable(i) && roadClass[i] === ROAD_NONE; i = steps(i, d), k++) {
        walk.push(i);
        if (line[i]) { if (!best || walk.length < best.length) best = walk.slice(); break; }
      }
    }
    if (best) { spur.push(...best); seeds.push(best[best.length - 1]); }
  }

  // The cheapest way from every line tile back to the highway, along the lines (a small Dijkstra: a few thousand tiles).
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
      const c = cost[i] + (mask[j] === 1 ? STEP_COST[0] : STEP_COST[groundOf(j)] ?? 1.5);
      if (c < cost[j]) { cost[j] = c; parent[j] = i; push(j); }
    }
  }
  const reached = (i: number): boolean => i >= 0 && parent[i] !== -2;

  // Farmsteads, section by section (US section farms): first along the north–south lines, one every L tiles
  // (midway between crossings), each working the L × L block astride its road; then the same along the
  // east–west lines for the cells left over; then at the crossings. Each needs a line it can reach the highway by.
  const open = (i: number): boolean => free(i) && roadClass[i] === ROAD_NONE;
  const cols = Math.ceil(width / FIELD_CELL), taken = new Set<number>(), farmsteads: { x: number; y: number }[] = [];
  const gates: number[] = [], worked = new Uint8Array(cols * Math.ceil(height / FIELD_CELL));
  const half = L / 2;
  const tryCorner = (cx: number, cy: number, need: number = C.minCells): void => {
    if (cx + 2 >= width || cy + 2 >= height) return;
    const x = cx + 1, y = cy + 1;     // the yard's north-west tile: just off the lanes
    const yard = [y * width + x, y * width + x + 1, (y + 1) * width + x, (y + 1) * width + x + 1];
    if (!yard.every((i) => open(i) && farmland(i))) return;
    // Its gate: a line it can reach the highway by, along the lane to its west or its north.
    const gate = [yard[0] - 1, yard[0] - width].filter((i) => line[i] && reached(i)).sort((p, q) => cost[p] - cost[q])[0];
    if (gate === undefined) return;
    // It works whole cells of its own plot only (no field is cut by a plot's border), and needs enough of them.
    const plot = plotAt(world, yard[0]);
    if (yard.some((i) => plotAt(world, i) !== plot)) return;
    const cells = farmsteadCells(world, x, y).filter((q) => !taken.has(q) && cellWithin(world, q, plot));
    const good: number[] = [];
    for (const q of cells) {
      const x0 = (q % cols) * FIELD_CELL, y0 = Math.floor(q / cols) * FIELD_CELL;
      let all = 0, ok = 0;
      for (let ty = y0; ty < Math.min(height, y0 + FIELD_CELL); ty++) for (let tx = x0; tx < Math.min(width, x0 + FIELD_CELL); tx++) {
        if (isFarmTrack(tx, ty)) continue;
        all++;
        if (open(ty * width + tx) && farmland(ty * width + tx)) ok++;
      }
      if (all > 0 && ok >= C.farmShare * all) good.push(q);
    }
    if (good.length < need) return;
    for (const q of good) { taken.add(q); worked[q] = 1; }
    for (const i of yard) if (vegetation[i] !== VEG_NONE) { vegetation[i] = VEG_NONE; world.grid.markDirty(i % width, (i - (i % width)) / width); }
    farmsteads.push({ x, y });
    gates.push(gate);
  };
  for (let cx = L; cx < width; cx += L) for (let cy = half; cy < height; cy += L) tryCorner(cx, cy);
  for (let cy = L; cy < height; cy += L) for (let cx = half; cx < width; cx += L) tryCorner(cx, cy);
  for (let cy = L; cy < height; cy += L) for (let cx = L; cx < width; cx += L) tryCorner(cx, cy);
  // …and a small farm on each single cell left beside a line.
  for (let cx = L; cx < width; cx += L) for (let cy = half; cy < height; cy += L) tryCorner(cx, cy, 1);
  for (let cy = L; cy < height; cy += L) for (let cx = half; cx < width; cx += L) tryCorner(cx, cy, 1);
  for (let cy = L; cy < height; cy += L) for (let cx = L; cx < width; cx += L) tryCorner(cx, cy, 1);
  // Cells of farmland no farmstead could take stay plain: the renderer shows them as pasture.
  // A worked cell is fields: no trees (lanes too).
  for (const q of taken) {
    const x0 = (q % cols) * FIELD_CELL, y0 = Math.floor(q / cols) * FIELD_CELL;
    for (let ty = y0; ty < Math.min(height, y0 + FIELD_CELL); ty++) for (let tx = x0; tx < Math.min(width, x0 + FIELD_CELL); tx++) {
      const i = ty * width + tx;
      if (vegetation[i] !== VEG_NONE && mask[i] === 0) { vegetation[i] = VEG_NONE; world.grid.markDirty(tx, ty); }
    }
  }

  // Roads. Every farmstead's way to the highway; and each whole stretch of line (crossing to crossing) with
  // fields on both sides, or on one side and the dice willing: the section roads of a farm belt.
  const keep = new Uint8Array(n);
  const trace = (i: number): void => { for (let j = i; j >= 0 && !keep[j]; j = parent[j]) keep[j] = 1; };
  for (const i of spur) keep[i] = 1;
  for (const g of gates) trace(g);
  const cellAt = (x: number, y: number): number => (x < 0 || y < 0 || x >= width || y >= height ? 0 : worked[Math.floor(y / FIELD_CELL) * cols + Math.floor(x / FIELD_CELL)]);
  const segment = (tiles: number[], sideA: number, sideB: number, ends: number[]): void => {
    if (tiles.length < L - 1 || tiles.some((i) => !line[i] || mask[i] === 1 || !reached(i))) return;
    if (sideA + sideB === 0) return;
    if ((sideA === 0 || sideB === 0) && rng() >= C.keepRoad) return;
    trace(tiles[0]); trace(tiles[tiles.length - 1]);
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
  // No dead ends (owner, 2026-12-14): a road ends only at a farmstead's gate, at another road (the highway, a
  // street), or at the map's edge. A loose end is taken back to the last of those.
  const isGate = new Uint8Array(n);
  for (const g of gates) isGate[g] = 1;
  const joins = (j: number): boolean => j >= 0 && (keep[j] === 1 || roadClass[j] !== ROAD_NONE);
  const ends: number[] = [];
  const loose = (i: number): boolean => {
    if (!keep[i] || isGate[i]) return false;
    const x = i % width, y = (i - x) / width;
    let k = x === 0 || y === 0 || x === width - 1 || y === height - 1 ? 1 : 0;
    for (let d = 0; d < 4; d++) if (joins(steps(i, d))) k++;
    return k < 2;
  };
  for (let i = 0; i < n; i++) if (loose(i)) ends.push(i);
  while (ends.length > 0) {
    const i = ends.pop()!;
    if (!loose(i)) continue;
    keep[i] = 0;
    for (let d = 0; d < 4; d++) { const j = steps(i, d); if (j >= 0 && keep[j]) ends.push(j); }
  }

  // Lay them: scenery on land not owned; a real street (free) where one runs through the city's own land to the highway.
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
