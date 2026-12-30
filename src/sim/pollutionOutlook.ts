// What is coming for a polluted tile (Inspect): when it will be clean enough for homes and shops, or what keeps it
// dirty. It plays PollutionSystem's rule forward on the ground round the tile, with what stands there now held as it
// is, and changes nothing. Keep the two the same: src/__tests__/pollutionOutlook.test.ts runs them side by side.

import { BALANCE } from '../data/balance';
import { BUILDING_LARGE_POWER_PLANT, BUILDING_POWER_PLANT, TERRAIN_WATER, VEG_NONE, ZONE_I, isSeaportKind } from './constants';
import { freewayNuisanceIfAny } from './freewayNuisance';
import { levelWeight } from './lots';
import { ordinanceModifier } from './ordinances';
import type { World } from './World';

export type PollutionSource = 'industry' | 'power' | 'freeway';
export type PollutionOutlook = { clearsInTicks: number } | { keptBy: PollutionSource };

/** Pollution reaches a few tiles (it fades by 3% a tick as it spreads), so this much ground decides a tile. */
const REACH = 16;
/** Ticks to look ahead: from the worst pollution to clean takes under 100 with nothing feeding it. */
const AHEAD = 400;

/** The pollution at (tx, ty) after up to `AHEAD` ticks without `off`, and the tick it first came down to `until`. */
function play(world: World, tx: number, ty: number, until: number, off: PollutionSource | null): { at: number; ticks: number | null } {
  const { width: W, height: H } = world.grid, L = world.layers;
  const x0 = Math.max(0, tx - REACH), y0 = Math.max(0, ty - REACH), x1 = Math.min(W - 1, tx + REACH), y1 = Math.min(H - 1, ty + REACH);
  const w = x1 - x0 + 1, h = y1 - y0 + 1, n = w * h, here = (ty - y0) * w + tx - x0;
  const { decayRate, diffusionRate, vegDecayMult } = BALANCE.pollution;
  const all = ordinanceModifier(world, 'pollution');
  const industry = BALANCE.pollution.industryOutput * all * ordinanceModifier(world, 'industrialPollution');
  const noise = off === 'freeway' ? null : freewayNuisanceIfAny(world);

  const pol = new Float64Array(n), rate = new Float64Array(n), add = new Float64Array(n), floor = new Float64Array(n), diff = new Float64Array(n);
  for (let y = 0, k = 0; y < h; y++) for (let x = 0, i = (y0 + y) * W + x0; x < w; x++, k++, i++) {
    pol[k] = L.pollution[i];
    rate[k] = L.vegetation[i] !== VEG_NONE ? decayRate * vegDecayMult : decayRate;
    const b = L.building[i];
    // The sources in PollutionSystem's order; each is added and capped on its own there, which comes to the same.
    let out = 0;
    if (off !== 'industry' && L.zone[i] === ZONE_I && L.devLevel[i] > 0) out += levelWeight(L.devLevel[i]) * industry;
    if (b === BUILDING_POWER_PLANT) out += off === 'power' ? 0 : BALANCE.pollution.powerPlantOutput * all;
    else if (b === BUILDING_LARGE_POWER_PLANT) out += off === 'power' ? 0 : BALANCE.pollution.largePowerPlantOutput * all;
    else if (off !== 'industry' && isSeaportKind(b) && L.terrain[i] !== TERRAIN_WATER) out += BALANCE.pollution.seaportOutput * all;
    add[k] = out;
    if (noise) floor[k] = Math.min(255, Math.round(noise[i] * (BALANCE.freeway.nuisance.pollution * all / 255)));
  }

  for (let tick = 1; tick <= AHEAD; tick++) {
    let moved = false;
    diff.fill(0);
    for (let k = 0; k < n; k++) {
      let p = Math.floor(pol[k] * rate[k]);
      if (add[k] > 0) p = Math.min(255, Math.round(p + add[k]));
      if (p < floor[k]) p = floor[k];
      diff[k] += p;
      if (p === 0) continue;
      // Each neighbor on the map takes its share; what goes past the ground looked at is lost.
      const spread = p * diffusionRate, x = k % w, y = (k - x) / w, mx = x0 + x, my = y0 + y;
      if (mx > 0) { diff[k] -= spread; if (x > 0) diff[k - 1] += spread; }
      if (mx < W - 1) { diff[k] -= spread; if (x < w - 1) diff[k + 1] += spread; }
      if (my > 0) { diff[k] -= spread; if (y > 0) diff[k - w] += spread; }
      if (my < H - 1) { diff[k] -= spread; if (y < h - 1) diff[k + w] += spread; }
    }
    for (let k = 0; k < n; k++) {
      const p = Math.min(255, Math.max(0, Math.round(diff[k])));
      if (p !== pol[k]) { pol[k] = p; moved = true; }
    }
    if (pol[here] <= until) return { at: pol[here], ticks: tick };
    if (!moved) break;
  }
  return { at: pol[here], ticks: null };
}

/** Null where homes and shops can already grow. */
export function pollutionOutlook(world: World, tx: number, ty: number): PollutionOutlook | null {
  const until = BALANCE.pollution.growthThreshold;
  if (world.layers.pollution[ty * world.grid.width + tx] <= until) return null;
  const run = play(world, tx, ty, until, null);
  if (run.ticks !== null) return { clearsInTicks: run.ticks };
  // What keeps it dirty: the kind of source without which it would be cleanest.
  let keptBy: PollutionSource = 'industry', best = Infinity;
  for (const off of ['industry', 'power', 'freeway'] as const) {
    const without = play(world, tx, ty, -1, off).at;
    if (without < best) { best = without; keptBy = off; }
  }
  return { keptBy };
}
