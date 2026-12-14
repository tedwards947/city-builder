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

export const GROUND_NONE = 0, GROUND_FARMLAND = 1, GROUND_FOREST = 2, GROUND_DESERT = 3;
export type Ground = 0 | 1 | 2 | 3;

const DX8 = [-1, 1, 0, 0, -1, 1, -1, 1], DY8 = [0, 0, -1, 1, -1, -1, 1, 1];

/** The ground type of every patch, for a map just generated. Draws from its own seeded rng, never world.rng. */
export function makeGround(world: World, a: Pick<AnnexState, 'size' | 'cols' | 'rows'>): Uint8Array {
  const G = BALANCE.annex.ground, { cols, rows } = a, n = cols * rows;
  const cls = patchClasses(world, a.size, cols, rows);
  // Patch-steps to the nearest water (edge to edge); Infinity on a map with none.
  const dist = new Float32Array(n).fill(Infinity), queue: number[] = [];
  for (let q = 0; q < n; q++) if (cls[q] === PATCH_WATER) { dist[q] = 0; queue.push(q); }
  for (let h = 0; h < queue.length; h++) {
    const q = queue[h], x = q % cols, y = (q - x) / cols;
    for (let d = 0; d < 4; d++) {
      const nx = x + DX8[d], ny = y + DY8[d];
      if (nx < 0 || ny < 0 || nx >= cols || ny >= rows) continue;
      const r = ny * cols + nx;
      if (dist[r] === Infinity) { dist[r] = dist[q] + 1; queue.push(r); }
    }
  }
  const noise = slowNoise(cols, rows, Math.max(2, G.noiseCell), mulberry32((world.seed ^ 0xFA2B1AD) >>> 0));
  const farmAt = G.farmAt[world.terrainOptions.countryside ?? 'farmland'];
  let ground = new Uint8Array(n);
  for (let q = 0; q < n; q++) {
    if (cls[q] === PATCH_WATER) continue;
    if (cls[q] === PATCH_FOREST) { ground[q] = GROUND_FOREST; continue; }
    const wet = Math.max(0, 1 - dist[q] / Math.max(1, G.farmReach)) + noise[q] * G.noise;
    ground[q] = wet >= farmAt ? GROUND_FARMLAND : GROUND_DESERT;
  }
  // Smooth: a dry patch with at least 5 of the 8 around it of one other type takes that type.
  const count = [0, 0, 0, 0];
  for (let pass = 0; pass < G.smoothPasses; pass++) {
    const next = ground.slice();
    for (let q = 0; q < n; q++) {
      if (ground[q] === GROUND_NONE) continue;
      const x = q % cols, y = (q - x) / cols;
      count[1] = count[2] = count[3] = 0;
      for (let d = 0; d < 8; d++) {
        const nx = x + DX8[d], ny = y + DY8[d];
        if (nx >= 0 && ny >= 0 && nx < cols && ny < rows) count[ground[ny * cols + nx]]++;
      }
      for (let g = 1; g <= 3; g++) if (g !== ground[q] && count[g] >= 5) next[q] = g;
    }
    ground = next;
  }
  return ground;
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
    if (!Number.isInteger(g) || g < 0 || g > 3 || !Number.isInteger(len) || len < 1 || q + len > n) return new Uint8Array(n);
    ground.fill(g, q, q + len);
    q += len;
  }
  return q === n ? ground : new Uint8Array(n);
}
