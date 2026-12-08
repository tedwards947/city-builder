// Shared by PowerSystem, WaterSystem and SewageSystem, which work the same
// way: a utility building next to a street or avenue serves that whole road
// network, and coverage reaches `range` tiles off every served road.
//
// Loops over the road and zone lists in world.index rather than the whole
// map, so the cost follows the size of the city, not of the map.
//
// Coverage depends only on the roads (where, which class, which network),
// the supplying buildings (where, which way round, their output, whether the
// water a plant draws from is still there) and the range. So each layer is
// worked out again only when a fingerprint of those changes; on every other
// tick the layer is left as it is and the last supply is returned.

import { isAccessRoad } from '../roadRules';
import { levelWeight } from '../lots';
import type { World } from '../World';
import { ROAD_NONE } from '../constants';
import { markLayerChanges } from '../layerDirty';
import { footprintTiles, footprintEdge, hasNeededWater, placementRules } from '../buildingShapes';

interface Kept { world: World; key: number; supply: number }
const kept = new WeakMap<Uint8Array, Kept>();

/** A fingerprint of everything spreadUtility reads (see the header). */
function coverageKey(
  world: World, outputs: Readonly<Record<number, number>> | null, buildingKind: number | Readonly<Record<number, number>>, outputPerBuilding: number, range: number,
): number {
  const { width, height } = world.grid;
  const { roadClass, roadNet, terrain } = world.layers;
  let key = 0x811c9dc5 | 0;
  const mix = (v: number) => { key = Math.imul(key ^ v, 0x9e3779b1); key ^= key >>> 15; };
  const { roads, roadCount } = world.index;
  // The road list is most of the work (three systems, every tick), so it is mixed inline, two steps a tile.
  for (let k = 0; k < roadCount; k++) {
    const i = roads[k];
    key = Math.imul(key ^ (i * 16 + roadClass[i]), 0x9e3779b1);
    key = Math.imul(key ^ roadNet[i], 0x85ebca6b);
    key ^= key >>> 15;
  }
  mix(roadCount);
  for (const b of world.buildings) {
    const output = outputs ? outputs[b.kind] : b.kind === buildingKind ? outputPerBuilding : undefined;
    if (output === undefined) continue;
    mix(b.ty * width + b.tx); mix(b.kind); mix(b.rot ?? 0); mix(Math.round(output * 1024));
    if (placementRules(b.kind).needsWaterEdge) {
      const tiles = footprintTiles(width, height, b.tx, b.ty, b.kind, b.rot ?? 0) ?? [b.ty * width + b.tx];
      mix(hasNeededWater(b.kind, tiles, terrain, width, height) ? 1 : 2);
    }
  }
  mix(world.buildings.length); mix(range);
  return key;
}

/**
 * Recompute a coverage layer (1 = covered, 0 = not) for one utility. Returns
 * the total supply: each building's output, for each building that is
 * connected to a street or avenue. `output` is either one building kind and
 * its output, or a table of kind → output when several kinds supply the same
 * utility (a small and a large plant).
 */
export function spreadUtility(
  world: World, layer: Uint8Array, buildingKind: number | Readonly<Record<number, number>>, outputPerBuilding: number, range: number,
): number {
  const outputs = typeof buildingKind === 'number' ? null : buildingKind;
  const key = coverageKey(world, outputs, buildingKind, outputPerBuilding, range);
  const last = kept.get(layer);
  // Nothing else writes these layers (a load makes a new World), so an unchanged key means an unchanged layer.
  if (last && last.world === world && last.key === key) return last.supply;
  const supply = spreadUncached(world, layer, buildingKind, outputPerBuilding, range);
  if (last) { last.world = world; last.key = key; last.supply = supply; }
  else kept.set(layer, { world, key, supply });
  return supply;
}

/** spreadUtility without the cache: what it must always agree with (a test holds them together). */
export function spreadUncached(
  world: World, layer: Uint8Array, buildingKind: number | Readonly<Record<number, number>>, outputPerBuilding: number, range: number,
): number {
  const outputs = typeof buildingKind === 'number' ? null : buildingKind;
  const { width, height } = world.grid;
  const roadClass = world.layers.roadClass;
  const roadNet = world.layers.roadNet;
  layer.fill(0);

  // 1. Which road networks have a connected building of this kind?
  const served = new Set<number>();
  let supply = 0;
  for (const b of world.buildings) {
    const output = outputs ? outputs[b.kind] : b.kind === buildingKind ? outputPerBuilding : undefined;
    if (output === undefined) continue;
    // Connected if any tile along the building's edge is a street or avenue.
    const tiles = footprintTiles(width, height, b.tx, b.ty, b.kind, b.rot ?? 0) ?? [b.ty * width + b.tx];
    let connected = false;
    for (const ni of footprintEdge(width, height, tiles)) {
      const rc = roadClass[ni];
      if (isAccessRoad(rc)) {
        served.add(roadNet[ni]);
        connected = true;
      }
    }
    // A plant that draws from the water supplies nothing once the water beside it is gone.
    if (connected && !hasNeededWater(b.kind, tiles, world.layers.terrain, width, height)) connected = false;
    if (connected) {
      supply += output;
      for (const i of tiles) layer[i] = 1;
    }
  }
  // 2. Every tile of a served network is covered, and so is everything within
  //    `range` tiles of it.
  if (served.size > 0) {
    const { roads, roadCount } = world.index;
    for (let k = 0; k < roadCount; k++) {
      const i = roads[k];
      if (roadClass[i] === ROAD_NONE || !served.has(roadNet[i])) continue;
      const x = i % width, y = (i - x) / width;
      const xa = x - range < 0 ? 0 : x - range, xb = x + range >= width ? width - 1 : x + range;
      const ya = y - range < 0 ? 0 : y - range, yb = y + range >= height ? height - 1 : y + range;
      for (let ny = ya; ny <= yb; ny++) {
        const row = ny * width;
        for (let nx = xa; nx <= xb; nx++) layer[row + nx] = 1;
      }
    }
  }
  markLayerChanges(world, layer);   // only what changed: none, on most ticks
  return supply;
}

const demandPerLevel = new Float64Array(256);

/**
 * Total demand from developed, non-abandoned zones at or above `minLevel`:
 * level × `perLevel` each.
 */
export function utilityDemand(world: World, minLevel: number, perLevel: number): number {
  const zone = world.layers.zone;
  const devLevel = world.layers.devLevel;
  const abandoned = world.layers.abandoned;
  const { zoned, zonedCount } = world.index;
  // Each level's share, worked out once: the same products, added in the same order, so the same sum.
  for (let d = 0; d < 256; d++) demandPerLevel[d] = d >= minLevel ? levelWeight(d) * perLevel : 0;
  let demand = 0;
  for (let k = 0; k < zonedCount; k++) {
    const i = zoned[k];
    const share = demandPerLevel[devLevel[i]];
    if (share !== 0 && zone[i] !== 0 && abandoned[i] === 0) demand += share;
  }
  return demand;
}
