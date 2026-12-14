// Countryside, phase 1: scenery (EXPANSION_DESIGN.md §2; owner 2026-12-12: "unowned land isn't blank: it shows
// what you'd get"). Only in a game with land to buy (sim/annex.ts); numbers in BALANCE.annex.ground.
//
//   Ground       Every patch of the plots' grid (4 × 4 tiles) has a ground type, made once with the map and
//                saved with the plots (world.annex.ground): FARMLAND, FOREST, DESERT (dry scrub), or none
//                (water). Forest is where the map's trees already stand. Open land is farmland near water
//                and desert far from it, with a slow seeded noise bending the line and making pockets of
//                each, then smoothed so the regions are blobs. How much is farmland is the New City
//                "Countryside" choice (TerrainOptions.countryside): Farmland (the default: mostly farmland, a
//                little desert), Mixed, or Dry.
//   Scenery      Nothing in the simulation reads it. It shows only on land the city does not own
//                (groundAt). Once a plot is bought its farmland is the city's farm tiles (sim/farmland.ts),
//                its desert is plain buildable land, and its forest is the trees that stand there, as
//                before. The saved types are kept as made.
//
// The look is a placeholder in render/landOverlay.ts; graphics paints the ground art.

import type { World } from './World';
import { BALANCE } from '../data/balance';
import { mulberry32 } from './rng';
import { patchClasses, slowNoise, PATCH_WATER, PATCH_FOREST, type AnnexState } from './annex';

export const GROUND_NONE = 0, GROUND_FARMLAND = 1, GROUND_FOREST = 2, GROUND_DESERT = 3, GROUND_GRASS = 4, GROUND_SCRUB = 5;
export type Ground = 0 | 1 | 2 | 3 | 4 | 5;
const GROUND_MAX = 5;

const DX8 = [-1, 1, 0, 0, -1, 1, -1, 1], DY8 = [0, 0, -1, 1, -1, -1, 1, 1];

/** Patch-steps (4 ways) from each patch to the nearest patch `from` picks; Infinity if there is none. */
function steps(cols: number, rows: number, from: (q: number) => boolean): Float32Array {
  const n = cols * rows, dist = new Float32Array(n).fill(Infinity), queue: number[] = [];
  for (let q = 0; q < n; q++) if (from(q)) { dist[q] = 0; queue.push(q); }
  for (let h = 0; h < queue.length; h++) {
    const q = queue[h], x = q % cols, y = (q - x) / cols;
    for (let d = 0; d < 4; d++) {
      const nx = x + DX8[d], ny = y + DY8[d];
      if (nx < 0 || ny < 0 || nx >= cols || ny >= rows) continue;
      const r = ny * cols + nx;
      if (dist[r] === Infinity) { dist[r] = dist[q] + 1; queue.push(r); }
    }
  }
  return dist;
}

/** Each region (patches of one type joined edge to edge) of type `g` smaller than `min` patches is handed to `to`. */
function dropSmall(ground: Uint8Array, cols: number, rows: number, g: number, min: number, to: (q: number) => number): void {
  const n = cols * rows, seen = new Uint8Array(n);
  for (let s = 0; s < n; s++) {
    if (ground[s] !== g || seen[s]) continue;
    const region = [s];
    seen[s] = 1;
    for (let h = 0; h < region.length; h++) {
      const q = region[h], x = q % cols, y = (q - x) / cols;
      for (let d = 0; d < 4; d++) {
        const nx = x + DX8[d], ny = y + DY8[d];
        if (nx < 0 || ny < 0 || nx >= cols || ny >= rows) continue;
        const r = ny * cols + nx;
        if (ground[r] === g && !seen[r]) { seen[r] = 1; region.push(r); }
      }
    }
    if (region.length < min) for (const q of region) ground[q] = to(q);
  }
}

/**
 * The moisture of every patch, 0 (driest) to 1: a seeded "rain" field (one slope across the whole map plus a
 * very slow noise), scaled by the Countryside choice, plus wetness from water nearby.
 */
export function makeMoisture(world: World, a: Pick<AnnexState, 'size' | 'cols' | 'rows'>, cls: Uint8Array): Float32Array {
  const G = BALANCE.annex.ground, { cols, rows } = a, n = cols * rows;
  const rng = mulberry32((world.seed ^ 0xFA2B1AD) >>> 0);
  const water = steps(cols, rows, (q) => cls[q] === PATCH_WATER);
  const angle = rng() * Math.PI * 2, ax = Math.cos(angle), ay = Math.sin(angle);
  const span = (Math.abs(ax) * cols + Math.abs(ay) * rows) / 2;
  const noise = slowNoise(cols, rows, Math.max(4, Math.round(Math.max(cols, rows) * G.noiseSpan)), rng);
  const R = G.rain[world.terrainOptions.countryside ?? 'farmland'];
  const m = new Float32Array(n);
  for (let q = 0; q < n; q++) {
    const x = q % cols, y = (q - x) / cols;
    const slope = 0.5 + 0.5 * ((x - cols / 2) * ax + (y - rows / 2) * ay) / span;
    const rain = G.slope * slope + (1 - G.slope) * noise[q];
    const wet = Math.max(0, 1 - water[q] / Math.max(1, G.waterReach));
    m[q] = Math.max(0, Math.min(1, R.base + R.range * rain + G.waterWet * wet));
  }
  return m;
}

/**
 * The ground type of every patch, for a map just generated (see the top of the file). Draws from its own seeded
 * rng, never world.rng. Does not change the map: fitTrees does.
 */
export function makeGround(world: World, a: Pick<AnnexState, 'size' | 'cols' | 'rows'>): Uint8Array {
  const G = BALANCE.annex.ground, { cols, rows } = a, n = cols * rows;
  const cls = patchClasses(world, a.size, cols, rows);
  const m = makeMoisture(world, a, cls);
  const byMoisture = (q: number): number => m[q] >= G.farmAt ? GROUND_FARMLAND : m[q] >= G.grassAt ? GROUND_GRASS : m[q] >= G.scrubAt ? GROUND_SCRUB : GROUND_DESERT;
  let ground = new Uint8Array(n);
  // Forest: the map's own woods, where it is wet enough for them, and not the small ones.
  for (let q = 0; q < n; q++) if (cls[q] === PATCH_FOREST && m[q] >= G.forestAt) ground[q] = GROUND_FOREST;
  dropSmall(ground, cols, rows, GROUND_FOREST, G.minForest, () => GROUND_NONE);
  for (let q = 0; q < n; q++) if (cls[q] !== PATCH_WATER && ground[q] !== GROUND_FOREST) ground[q] = byMoisture(q);
  // Smooth: an open patch with at least 5 of the 8 around it of one other open type takes that type.
  const count = new Array<number>(GROUND_MAX + 1).fill(0);
  for (let pass = 0; pass < G.smoothPasses; pass++) {
    const next = ground.slice();
    for (let q = 0; q < n; q++) {
      if (ground[q] === GROUND_NONE || ground[q] === GROUND_FOREST) continue;
      const x = q % cols, y = (q - x) / cols;
      count.fill(0);
      for (let d = 0; d < 8; d++) {
        const nx = x + DX8[d], ny = y + DY8[d];
        if (nx >= 0 && ny >= 0 && nx < cols && ny < rows) count[ground[ny * cols + nx]]++;
      }
      for (let g = 1; g <= GROUND_MAX; g++) if (g !== ground[q] && g !== GROUND_FOREST && count[g] >= 5) next[q] = g;
    }
    ground = next;
  }
  // Desert never touches forest (owner, 2026-12-14), nor water: within `buffer` patches of either it is scrub.
  const wall = steps(cols, rows, (q) => ground[q] === GROUND_FOREST || cls[q] === PATCH_WATER);
  for (let q = 0; q < n; q++) if (ground[q] === GROUND_DESERT && wall[q] <= G.buffer) ground[q] = GROUND_SCRUB;
  // No confetti: a region too small is given to the type it lies in.
  dropSmall(ground, cols, rows, GROUND_DESERT, G.minDesert, () => GROUND_SCRUB);
  dropSmall(ground, cols, rows, GROUND_FARMLAND, G.minFarm, () => GROUND_GRASS);
  dropSmall(ground, cols, rows, GROUND_SCRUB, G.minScrub, (q) => m[q] >= (G.grassAt + G.scrubAt) / 2 ? GROUND_GRASS : GROUND_DESERT);
  // …which may have put desert back beside a wood: the buffer once more, and this time it stays scrub.
  for (let q = 0; q < n; q++) if (ground[q] === GROUND_DESERT && wall[q] <= G.buffer) ground[q] = GROUND_SCRUB;
  dropSmall(ground, cols, rows, GROUND_GRASS, G.minScrub, () => GROUND_FARMLAND);
  // Farmland keeps to the field grid: a field cell (16 × 16 tiles) is farmland all over (but for its woods and
  // water) when at least half its open land is, and none of it otherwise (that farmland is grass). So a farm
  // belt's edge is square, and no field lies half on scrub.
  const B = Math.max(1, Math.round(16 / a.size));
  for (let by = 0; by < rows; by += B) for (let bx = 0; bx < cols; bx += B) {
    let farm = 0, open = 0;
    for (let y = by; y < Math.min(rows, by + B); y++) for (let x = bx; x < Math.min(cols, bx + B); x++) {
      const g = ground[y * cols + x];
      if (g === GROUND_NONE || g === GROUND_FOREST) continue;
      open++;
      if (g === GROUND_FARMLAND) farm++;
    }
    if (farm === 0 || farm === open) continue;
    const to = farm * 2 >= open ? GROUND_FARMLAND : GROUND_GRASS;
    for (let y = by; y < Math.min(rows, by + B); y++) for (let x = bx; x < Math.min(cols, bx + B); x++) {
      const q = y * cols + x, g = ground[q];
      if (g === GROUND_NONE || g === GROUND_FOREST) continue;
      if (to === GROUND_FARMLAND || g === GROUND_FARMLAND) ground[q] = to;
    }
  }
  // The bands keep their order: desert touches only desert and scrub (a ring of scrub is put round it where it
  // would touch anything greener), so it can never touch forest, farmland or water.
  const ring: number[] = [];
  for (let q = 0; q < n; q++) {
    if (ground[q] !== GROUND_DESERT) continue;
    const x = q % cols, y = (q - x) / cols;
    for (let d = 0; d < 8; d++) {
      const nx = x + DX8[d], ny = y + DY8[d];
      if (nx < 0 || ny < 0 || nx >= cols || ny >= rows) continue;
      const g = ground[ny * cols + nx];
      if (g !== GROUND_DESERT && g !== GROUND_SCRUB) { ring.push(q); break; }
    }
  }
  for (const q of ring) ground[q] = GROUND_SCRUB;
  return ground;
}

/**
 * Farmland is sold by the field: where a field cell (16 × 16 tiles) is mostly farmland, the whole cell goes to
 * the plot that has most of it, so a plot's border runs along the field grid there and cuts no field. PROTOTYPE:
 * a real build does this inside makePlots, before it tidies loose pieces. Returns how many patches moved.
 */
export function squarePlots(a: Pick<AnnexState, 'size' | 'cols' | 'rows' | 'plotOf' | 'ground'>): number {
  const { cols, rows, plotOf, ground } = a, B = Math.max(1, Math.round(16 / a.size));
  let moved = 0;
  const votes = new Map<number, number>();
  for (let by = 0; by < rows; by += B) for (let bx = 0; bx < cols; bx += B) {
    let farm = 0, land = 0;
    votes.clear();
    for (let y = by; y < Math.min(rows, by + B); y++) for (let x = bx; x < Math.min(cols, bx + B); x++) {
      const q = y * cols + x;
      if (ground[q] === GROUND_NONE) continue;
      land++;
      if (ground[q] === GROUND_FARMLAND) farm++;
      votes.set(plotOf[q], (votes.get(plotOf[q]) ?? 0) + 1);
    }
    if (votes.size < 2 || farm * 2 < land) continue;
    let best = -1, bestN = 0;
    for (const [k, v] of votes) if (v > bestN || (v === bestN && k < best)) { best = k; bestN = v; }
    for (let y = by; y < Math.min(rows, by + B); y++) for (let x = bx; x < Math.min(cols, bx + B); x++) {
      const q = y * cols + x;
      if (plotOf[q] !== best) { plotOf[q] = best; moved++; }
    }
  }
  return moved;
}

/**
 * Make the map's trees fit the ground (a map just generated): trees stand in forest, and thinly on the grass
 * and farmland right beside it (a wood's ragged edge). Everywhere else they go: none on scrub or desert, none
 * scattered over open farmland. The whole map, the starting land too. Returns how many were taken.
 */
export function fitTrees(world: World, a: Pick<AnnexState, 'size' | 'cols' | 'rows' | 'ground'>): number {
  const { width, height } = world.grid, { cols, rows, size, ground } = a, veg = world.layers.vegetation;
  const near = steps(cols, rows, (q) => ground[q] === GROUND_FOREST);
  let gone = 0;
  for (let y = 0; y < height; y++) for (let x = 0; x < width; x++) {
    const i = y * width + x;
    if (veg[i] === 0) continue;
    const q = Math.floor(y / size) * cols + Math.floor(x / size), g = ground[q];
    if (g === GROUND_FOREST || ((g === GROUND_GRASS || g === GROUND_FARMLAND) && near[q] <= 1)) continue;
    veg[i] = 0;
    gone++;
    world.grid.markDirty(x, y);
  }
  return gone;
}

/** The ground type showing at tile `i`: none where the city owns the land, on water, or in a game with no land to buy. */
export function groundAt(world: World, i: number): Ground {
  const a = world.annex;
  if (!a) return GROUND_NONE;
  const W = world.grid.width, x = i % W, q = Math.floor(((i - x) / W) / a.size) * a.cols + Math.floor(x / a.size);
  return a.owned[a.plotOf[q]] === 1 ? GROUND_NONE : a.ground[q] as Ground;
}

/** `ground` for a save: runs of (type, count) over the patches. */
export function packGround(ground: Uint8Array): number[] {
  const runs: number[] = [];
  for (let q = 0; q < ground.length;) {
    let e = q + 1;
    while (e < ground.length && ground[e] === ground[q]) e++;
    runs.push(ground[q], e - q);
    q = e;
  }
  return runs;
}

/** Saved ground read back for `n` patches. All none (plain land everywhere) if it is missing or damaged: scenery must never cost a city its save. */
export function unpackGround(raw: unknown, n: number): Uint8Array {
  const ground = new Uint8Array(n);
  if (!Array.isArray(raw) || raw.length % 2 !== 0) return ground;
  let q = 0;
  for (let k = 0; k < raw.length; k += 2) {
    const g = Number(raw[k]), len = Number(raw[k + 1]);
    if (!Number.isInteger(g) || g < 0 || g > GROUND_MAX || !Number.isInteger(len) || len < 1 || q + len > n) return new Uint8Array(n);
    ground.fill(g, q, q + len);
    q += len;
  }
  return q === n ? ground : new Uint8Array(n);
}
