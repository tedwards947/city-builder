// Road hierarchy (owner 2026-12-06, option A). PROTOTYPE behind BALANCE.roads.hierarchy.enabled (on with ?debug=true).
// Streets were strictly worse than avenues; now each class has a job:
//
//   HOMES LIKE QUIET STREETS  A home whose road access is streets only (no avenue or highway beside it) gets
//                             `quietBonus` land value, less the noise it still feels from busy roads nearby.
//   BUSY ROADS ARE NOISY      Each avenue or highway tile is "busy" in proportion to the trips it carries: its load
//                             (congestion: trips / capacity, which saturates) × capacity / `busyVolume`, × `highwayMult`
//                             on a highway, capped at 1. A home feels the busiest road within `reach` tiles
//                             (manhattan; weight 1 beside it, 1/2 at the edge) and loses `noisePenalty` × that.
//                             A quiet avenue barely hurts, a jammed one does: a mild freewayNuisance.
//   SHOPS LIKE BUSY ROADS     A shop beside a busy avenue or highway gets `shopBonus` × how busy the busiest is, and
//                             one with none loses `quietShopPenalty` × (1 − busy): no passing trade.
//   GROWTH                    The same three numbers scale the growth chance (ZoneGrowthSystem): homes up to
//                             `homeGrowth` faster when quiet, slower when noisy; shops up to `shopGrowth` faster.
//   JAMS                      Land value's congestion penalty (LandValueSystem) counts trips, not how full a road is:
//                             a full street (20 trips) weighs `streetJamShare` (0.5) of a full avenue (80). Streets were
//                             punished as hard as a jammed avenue for a quarter of the traffic. Avenues and highways
//                             unchanged. Shops feel `shopJam` of the jam penalty: traffic is their customers.
//   INDUSTRY                  Indifferent (its tax does not read land value).
//
// Worked out by LandValueSystem each time it runs (every growth.tickInterval ticks), cached per world for
// ZoneGrowthSystem; not saved. Off: nothing is computed and both systems are exactly as before.

import type { World } from './World';
import { BALANCE } from '../data/balance';
import { lastingCongestion } from './eventDays';
import { ROAD_STREET, ROAD_AVENUE, ROAD_HIGHWAY, ZONE_R, ZONE_C } from './constants';

const H = () => BALANCE.roads.hierarchy;

/** Per tile, 0–1: quiet (homes on streets only), noise (homes near busy roads) and busy (shops beside busy roads). */
export interface RoadFeel { quiet: Float32Array; noise: Float32Array; busy: Float32Array }

const cache = new WeakMap<World, RoadFeel>();

export function roadHierarchyOn(): boolean { return H().enabled === true; }

/** How busy road tile `i` is, 0–1 (0 for a street or no road). */
export function busyAt(world: World, i: number): number {
  const rc = world.layers.roadClass[i];
  if (rc !== ROAD_AVENUE && rc !== ROAD_HIGHWAY) return 0;
  const c = lastingCongestion(world, i);   // a game's crowd only where it overflows the road (sim/eventDays.ts)
  if (c === 0) return 0;
  const h = H();
  const trips = (c / 255) * BALANCE.roadClasses[rc].capacity * (rc === ROAD_HIGHWAY ? h.highwayMult : 1);
  return Math.min(1, trips / h.busyVolume);
}

/**
 * Per road class, what its congestion counts for in land value's jam penalty while the hierarchy is on: streetJamShare
 * for a street (a full street carries a quarter of a full avenue's trips), 1 for an avenue or highway.
 */
export function jamShares(): number[] {
  return [0, H().streetJamShare, 1, 1];
}

/** Work the layers out again (LandValueSystem calls this while the hierarchy is on). */
export function updateRoadFeel(world: World): RoadFeel {
  const { width, height } = world.grid, n = width * height;
  let f = cache.get(world);
  if (!f || f.quiet.length !== n) { f = { quiet: new Float32Array(n), noise: new Float32Array(n), busy: new Float32Array(n) }; cache.set(world, f); }
  const { quiet, noise, busy } = f;
  noise.fill(0); busy.fill(0); quiet.fill(0);
  const L = world.layers, rc = L.roadClass, zone = L.zone;
  const reach = Math.max(1, H().reach | 0);
  const { roads, roadCount } = world.index;
  for (let k = 0; k < roadCount; k++) {
    const ri = roads[k];
    const s = busyAt(world, ri);
    if (s === 0) continue;
    const rx = ri % width, ry = (ri - rx) / width;
    for (let y = Math.max(0, ry - reach); y <= Math.min(height - 1, ry + reach); y++) {
      const dy = Math.abs(y - ry);
      for (let x = Math.max(0, rx - reach + dy); x <= Math.min(width - 1, rx + reach - dy); x++) {
        const d = dy + Math.abs(x - rx);
        if (d === 0) continue;
        const i = y * width + x;
        const w = d <= 1 ? 1 : 1 - 0.5 * (d - 1) / Math.max(1, reach - 1);
        if (s * w > noise[i]) noise[i] = s * w;
        if (d === 1 && s > busy[i]) busy[i] = s;
      }
    }
  }
  // Quiet: homes whose road access is streets only.
  const { zoned, zonedCount } = world.index;
  for (let k = 0; k < zonedCount; k++) {
    const i = zoned[k];
    if (zone[i] !== ZONE_R) continue;
    const x = i % width, y = (i - x) / width;
    let street = false, big = false;
    if (x > 0) { const r = rc[i - 1]; if (r === ROAD_STREET) street = true; else if (r === ROAD_AVENUE || r === ROAD_HIGHWAY) big = true; }
    if (x < width - 1) { const r = rc[i + 1]; if (r === ROAD_STREET) street = true; else if (r === ROAD_AVENUE || r === ROAD_HIGHWAY) big = true; }
    if (y > 0) { const r = rc[i - width]; if (r === ROAD_STREET) street = true; else if (r === ROAD_AVENUE || r === ROAD_HIGHWAY) big = true; }
    if (y < height - 1) { const r = rc[i + width]; if (r === ROAD_STREET) street = true; else if (r === ROAD_AVENUE || r === ROAD_HIGHWAY) big = true; }
    if (street && !big) quiet[i] = 1 - noise[i];
  }
  return f;
}

/** The layers from the last LandValueSystem run, or null (off, or not worked out yet). */
export function roadFeelIfAny(world: World): RoadFeel | null {
  return roadHierarchyOn() ? cache.get(world) ?? null : null;
}

/** Land value the hierarchy adds to tile `i` (negative: noise). 0 for anything but homes and shops. */
export function roadLandValue(world: World, f: RoadFeel, i: number): number {
  const z = world.layers.zone[i], h = H();
  if (z === ZONE_R) return h.quietBonus * f.quiet[i] - h.noisePenalty * f.noise[i];
  if (z === ZONE_C) return h.shopBonus * f.busy[i] - h.quietShopPenalty * (1 - f.busy[i]);
  return 0;
}

/** The growth chance multiplier for tile `i`: 1 off, and for anything but homes and shops. */
export function roadGrowthMult(world: World, i: number): number {
  const f = roadFeelIfAny(world);
  if (!f || f.quiet.length !== world.layers.zone.length) return 1;
  const z = world.layers.zone[i], h = H();
  if (z === ZONE_R) return Math.max(0, 1 + h.homeGrowth * (f.quiet[i] - f.noise[i]));
  if (z === ZONE_C) return 1 + h.shopGrowth * f.busy[i];
  return 1;
}
