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

/** Mark the country roads and choose the countryside farmsteads. Returns the road tiles (also in world.annex.roads) and the farmsteads (also in world.annex.farmsteads). Nothing with the whole map owned. */
export function layCountryside(world: World): { roads: number[]; farmsteads: { x: number; y: number }[] } {
  const a = world.annex, mask = ownedMask(world);
  if (!a || !mask) return { roads: [], farmsteads: [] };
  const C = BALANCE.annex.country, { width, height } = world.grid, n = width * height;
  const { terrain, roadClass, building, vegetation, rail } = world.layers;
  const L = FIELD_CELL * Math.max(1, Math.round(C.roadEvery));
  const rng = mulberry32((world.seed ^ 0xC0A7D5) >>> 0);
  const farmland = (i: number): boolean => {
    const x = i % width;
    return a.ground[Math.floor(((i - x) / width) / a.size) * a.cols + Math.floor(x / a.size)] === GROUND_FARMLAND;
  };
  const reserved = new Set(world.connections.map((cn) => cn.tile));
  /** Land not owned that a road could be on, or is on already. */
  const free = (i: number): boolean => mask[i] === 0 && terrain[i] !== TERRAIN_WATER && building[i] === 0 && rail[i] === 0 && !reserved.has(i);
  const onLine = (x: number, y: number): boolean => (x % L === 0 && x > 0 && x < width - 1) || (y % L === 0 && y > 0 && y < height - 1);
  const STEP = [-width, 1, width, -1];
  const steps = (i: number, d: number): number => (d === 1 && i % width === width - 1) || (d === 3 && i % width === 0) ? -1 : i + STEP[d];

  // Every tile of a line a road could be on.
  const line = new Uint8Array(n);
  for (let y = 1; y < height - 1; y++) for (let x = 1; x < width - 1; x++) if (onLine(x, y) && free(y * width + x)) line[y * width + x] = 1;

  // The segments wanted: whole, mostly farmland, and kept by the dice.
  const wanted = new Uint8Array(n);
  const segment = (tiles: number[]): void => {
    if (tiles.length < L - 1 || tiles.some((i) => !line[i])) return;
    if (tiles.filter(farmland).length < C.roadFarmShare * tiles.length) return;
    if (rng() >= C.keepRoad) return;
    for (const i of tiles) wanted[i] = 1;
  };
  for (let x = L; x < width - 1; x += L) for (let y0 = 0; y0 < height; y0 += L) {
    const tiles: number[] = [];
    for (let y = y0 + 1; y < Math.min(height, y0 + L); y++) tiles.push(y * width + x);
    segment(tiles);
  }
  for (let y = L; y < height - 1; y += L) for (let x0 = 0; x0 < width; x0 += L) {
    const tiles: number[] = [];
    for (let x = x0 + 1; x < Math.min(width, x0 + L); x++) tiles.push(y * width + x);
    segment(tiles);
  }

  // Where the network starts: line tiles on or beside the highway from the edge.
  const highway: number[] = [];
  for (let i = 0; i < n; i++) if (roadClass[i] === ROAD_HIGHWAY && mask[i] === 0) highway.push(i);
  const seeds: number[] = [], spur: number[] = [];
  for (const h of highway) {
    if (line[h]) seeds.push(h);
    for (let d = 0; d < 4; d++) { const j = steps(h, d); if (j >= 0 && j < n && line[j] && roadClass[j] === ROAD_NONE) seeds.push(j); }
  }
  if (seeds.length === 0) {
    // The highway crosses no line: the shortest straight spur from it to one.
    let best: number[] | null = null;
    for (const h of highway) for (let d = 0; d < 4; d++) {
      const walk: number[] = [];
      for (let i = steps(h, d), k = 0; i >= 0 && i < n && k < L && free(i) && roadClass[i] === ROAD_NONE; i = steps(i, d), k++) {
        walk.push(i);
        if (line[i]) { if (!best || walk.length < best.length) best = walk.slice(); break; }
      }
    }
    if (best) { spur.push(...best); seeds.push(best[best.length - 1]); }
  }
  // …and where the lines leave the city's own land, for the player to join. (With the highway alone, a start near
  // the map's edge left the roads a pocket of a few tiles between the edge and the city: 3 maps in 14, 2026-12-14.)
  for (let i = 0; i < n; i++) {
    if (!line[i]) continue;
    for (let d = 0; d < 4; d++) { const j = steps(i, d); if (j >= 0 && j < n && mask[j] === 1) { seeds.push(i); break; } }
  }

  // Out from there along the lines; each wanted tile reached keeps its way back.
  const parent = new Int32Array(n).fill(-2), queue: number[] = [];
  for (const s of seeds) if (parent[s] === -2) { parent[s] = -1; queue.push(s); }
  for (let h = 0; h < queue.length; h++) {
    const i = queue[h];
    for (let d = 0; d < 4; d++) {
      const j = steps(i, d);
      if (j >= 0 && j < n && line[j] && parent[j] === -2) { parent[j] = i; queue.push(j); }
    }
  }
  const keep = new Uint8Array(n);
  for (const i of spur) keep[i] = 1;
  for (let i = 0; i < n; i++) {
    if (!wanted[i] || parent[i] === -2) continue;
    for (let j = i; j >= 0 && !keep[j]; j = parent[j]) keep[j] = 1;
  }
  const roads: number[] = [], scenery = new Uint8Array(n);
  for (let i = 0; i < n; i++) {
    if (!keep[i] || roadClass[i] !== ROAD_NONE) continue;
    scenery[i] = 1;
    roads.push(i);
    // No tree stands on a road.
    if (vegetation[i] !== VEG_NONE) { vegetation[i] = VEG_NONE; world.grid.markDirty(i % width, (i - (i % width)) / width); }
  }
  a.roads = roads.length > 0 ? scenery : undefined;

  // Farmsteads: at field-grid corners with a street beside the yard, in an order the dice choose.
  const corners: number[] = [];
  for (let cy = FIELD_CELL; cy + 2 < height; cy += FIELD_CELL) for (let cx = FIELD_CELL; cx + 2 < width; cx += FIELD_CELL) corners.push(cy * width + cx);
  for (let k = corners.length - 1; k > 0; k--) { const r = Math.floor(rng() * (k + 1)); [corners[k], corners[r]] = [corners[r], corners[k]]; }
  // Trees do not rule land out: farmland is fields, so a farmstead's cells are cleared of them when it is chosen.
  const open = (i: number): boolean => free(i) && roadClass[i] === ROAD_NONE && scenery[i] === 0;
  const cols = Math.ceil(width / FIELD_CELL), taken = new Set<number>(), farmsteads: { x: number; y: number }[] = [];
  for (const c of corners) {
    const x = c % width + 1, y = (c - (c % width)) / width + 1;     // the yard's north-west tile: just off the lanes
    const yard = [y * width + x, y * width + x + 1, (y + 1) * width + x, (y + 1) * width + x + 1];
    if (!yard.every((i) => open(i) && farmland(i))) continue;
    // A country road along the lane to its west or its north.
    if (![yard[0] - 1, yard[2] - 1, yard[0] - width, yard[1] - width].some((i) => scenery[i] === 1)) continue;
    // It works whole cells of its own plot only (no field is cut by a plot's border), and needs enough of them.
    const plot = plotAt(world, yard[0]);
    if (yard.some((i) => plotAt(world, i) !== plot)) continue;
    const cells = farmsteadCells(world, x, y).filter((q) => cellWithin(world, q, plot));
    if (cells.length < C.minCells || cells.some((q) => taken.has(q))) continue;
    let all = 0, good = 0;
    for (const q of cells) {
      const x0 = (q % cols) * FIELD_CELL, y0 = Math.floor(q / cols) * FIELD_CELL;
      for (let ty = y0; ty < Math.min(height, y0 + FIELD_CELL); ty++) for (let tx = x0; tx < Math.min(width, x0 + FIELD_CELL); tx++) {
        if (isFarmTrack(tx, ty)) continue;
        all++;
        if (open(ty * width + tx) && farmland(ty * width + tx)) good++;
      }
    }
    if (all === 0 || good < C.farmShare * all || rng() >= C.farmsteadChance) continue;
    for (const q of cells) {
      taken.add(q);
      // Its farmland is fields from now on: no trees (lanes and yard too).
      const x0 = (q % cols) * FIELD_CELL, y0 = Math.floor(q / cols) * FIELD_CELL;
      for (let ty = y0; ty < Math.min(height, y0 + FIELD_CELL); ty++) for (let tx = x0; tx < Math.min(width, x0 + FIELD_CELL); tx++) {
        const i = ty * width + tx;
        if (vegetation[i] !== VEG_NONE && mask[i] === 0 && farmland(i)) { vegetation[i] = VEG_NONE; world.grid.markDirty(tx, ty); }
      }
    }
    for (const i of yard) if (vegetation[i] !== VEG_NONE) { vegetation[i] = VEG_NONE; world.grid.markDirty(i % width, (i - (i % width)) / width); }
    farmsteads.push({ x, y });
  }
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
