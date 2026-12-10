// Vibe targets (BALANCE.vibe.mode 'target'; owner 2026-11-23: character should last as long as the place does,
// not fade in game months). Each tile's target on the three vibe axes, from what stands around it now (a box of
// BALANCE.vibe.targetRadius tiles), as a byte around neutral 128:
//   green        trees and parks, less industry, as a share of the land around it
//   planned      road tiles that run straight or cross, and one zone dominating the developed lots around it
//   egalitarian  AFFORDABLE (+) / UPSCALE (-) (owner 2026-12-10; the layer keeps its old name): the land value of
//                the homes around it against the city's median home: cheaper than most is Affordable, pricier
//                Upscale, `BALANCE.vibe.upscaleSpan` (30%) either way is the full lean. (Until then it was how
//                EVEN the home values around were, which said nothing about high or low.)
// A tile with almost no city around it (fewer than 3 developed lots, roads or buildings) targets neutral.

import type { World } from './World';
import { BALANCE } from '../data/balance';
import { ROAD_NONE, TERRAIN_WATER, ZONE_C, ZONE_I, ZONE_R } from './constants';
import { countsAsPark } from './leisure';
import { runSteps, type Steps } from './Scheduler';

export interface VibeTargets { egalitarian: Uint8Array; green: Uint8Array; planned: Uint8Array }

const clamp1 = (x: number) => Math.max(-1, Math.min(1, x));
const toByte = (x: number) => Math.max(0, Math.min(255, Math.round(128 + 100 * clamp1(x))));

/** Summed-area table of a per-tile value, (w+1)×(h+1). */
function sat(values: Float64Array, w: number, h: number): Float64Array {
  const s = new Float64Array((w + 1) * (h + 1));
  for (let y = 0; y < h; y++) {
    let row = 0;
    for (let x = 0; x < w; x++) {
      row += values[y * w + x];
      s[(y + 1) * (w + 1) + x + 1] = s[y * (w + 1) + x + 1] + row;
    }
  }
  return s;
}

export function vibeTargets(world: World): VibeTargets {
  return runSteps(vibeTargetSteps(world));
}

/** How many rows of targets one step works out. */
const ROWS_A_STEP = 32;

/**
 * vibeTargets in steps (System.steps): a pause after each table and every ROWS_A_STEP rows, since the whole of
 * it is ~100 ms on a Large map. The city must not change between steps.
 */
export function* vibeTargetSteps(world: World): Steps<VibeTargets> {
  const { width: w, height: h } = world.grid, L = world.layers, n = w * h, R = BALANCE.vibe.targetRadius;
  const F = (fill: (i: number) => number) => { const a = new Float64Array(n); for (let i = 0; i < n; i++) a[i] = fill(i); return sat(a, w, h); };
  const isRoad = (i: number) => L.roadClass[i] !== ROAD_NONE;
  const dev = (i: number, z: number) => L.zone[i] === z && L.devLevel[i] > 0 && !L.abandoned[i];
  const land = F(i => (L.terrain[i] === TERRAIN_WATER ? 0 : 1));
  yield;
  const city = F(i => (isRoad(i) || L.building[i] || (L.zone[i] && L.devLevel[i]) ? 1 : 0));
  yield;
  const green = F(i => (L.vegetation[i] || (L.building[i] && countsAsPark(L.building[i])) ? 1 : 0));
  yield;
  const ind = F(i => (dev(i, ZONE_I) ? 1 : 0));
  yield;
  const roads = F(i => (isRoad(i) ? 1 : 0));
  yield;
  const straight = F(i => {
    if (!isRoad(i)) return 0;
    const x = i % w, y = (i - x) / w;
    return (x > 0 && x < w - 1 && isRoad(i - 1) && isRoad(i + 1)) || (y > 0 && y < h - 1 && isRoad(i - w) && isRoad(i + w)) ? 1 : 0;
  });
  yield;
  const rz = F(i => (dev(i, ZONE_R) ? 1 : 0));
  yield;
  const cz = F(i => (dev(i, ZONE_C) ? 1 : 0)), iz = ind;
  yield;
  const lv = F(i => (dev(i, ZONE_R) ? L.landValue[i] : 0));
  yield;
  // The city's median home land value (a count per byte value: no sort).
  const counts = new Uint32Array(256);
  let homes = 0;
  for (let i = 0; i < n; i++) if (dev(i, ZONE_R)) { counts[L.landValue[i]]++; homes++; }
  let median = 0;
  for (let v = 0, seen = 0; v < 256; v++) { seen += counts[v]; if (seen * 2 >= homes) { median = v; break; } }
  median = Math.max(1, median);
  const span = Math.max(0.01, BALANCE.vibe.upscaleSpan);
  yield;
  const box = (s: Float64Array, x0: number, y0: number, x1: number, y1: number) =>
    s[(y1 + 1) * (w + 1) + x1 + 1] - s[y0 * (w + 1) + x1 + 1] - s[(y1 + 1) * (w + 1) + x0] + s[y0 * (w + 1) + x0];
  const out: VibeTargets = { egalitarian: new Uint8Array(n).fill(128), green: new Uint8Array(n).fill(128), planned: new Uint8Array(n).fill(128) };
  const rows = (from: number, to: number) => {
   for (let y = from; y < to; y++) {
    const y0 = Math.max(0, y - R), y1 = Math.min(h - 1, y + R);
    for (let x = 0; x < w; x++) {
      const x0 = Math.max(0, x - R), x1 = Math.min(w - 1, x + R), i = y * w + x;
      if (box(city, x0, y0, x1, y1) < 3) continue;
      const landN = Math.max(1, box(land, x0, y0, x1, y1));
      out.green[i] = toByte(((box(green, x0, y0, x1, y1) - 1.5 * box(ind, x0, y0, x1, y1)) / landN - 0.08) / 0.22);
      const rd = box(roads, x0, y0, x1, y1), r = box(rz, x0, y0, x1, y1), c = box(cz, x0, y0, x1, y1), z = box(iz, x0, y0, x1, y1), devN = r + c + z;
      // Centred on a typical city (about 93% of road tiles straight, 75% of lots in one zone), so either way is possible.
      const grid = rd >= 3 ? clamp1((box(straight, x0, y0, x1, y1) / rd - 0.93) / 0.07) : 0;
      const mix = devN >= 3 ? clamp1((Math.max(r, c, z) / devN - 0.75) / 0.25) : 0;
      out.planned[i] = toByte(0.5 * grid + 0.5 * mix);
      if (r >= 3) {
        // Homes cheaper than the city's median home lean Affordable (+), pricier ones Upscale (-).
        out.egalitarian[i] = toByte((1 - box(lv, x0, y0, x1, y1) / r / median) / span);
      }
    }
   }
  };
  for (let y = 0; y < h; y += ROWS_A_STEP) {
    if (y > 0) yield;
    rows(y, Math.min(h, y + ROWS_A_STEP));
  }
  return out;
}
