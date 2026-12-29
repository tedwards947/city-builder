// The door of a merged lot (lots.ts re-exports it). On its own so TrafficData can ask it without importing lots.ts,
// which reaches the rail code (sim/rail.ts) and from there TrafficData again.

import { isAccessRoad } from './roadRules';
import type { World } from './World';

function roadBeside(world: World, i: number): boolean {
  const { width, height } = world.grid, road = world.layers.roadClass, x = i % width;
  const ok = (j: number): boolean => isAccessRoad(road[j]);
  return (x > 0 && ok(i - 1)) || (x < width - 1 && ok(i + 1)) || (i >= width && ok(i - width)) || (i < width * (height - 1) && ok(i + width));
}

/**
 * The tile whose neighbouring roads tile `i` uses: `i` itself, except for a
 * tile of a merged lot with no street or avenue of its own, which goes out
 * through the first tile of its building that has one. (Every lot has its own
 * road when it merges; this matters after the player takes a road away from
 * one side.) Traffic, accessibility and the "no road" warnings all ask this,
 * so they agree with AbandonmentSystem that the building still has a road.
 */
export function doorTile(world: World, i: number): number {
  if (world.layers.lot[i] === 0 || roadBeside(world, i)) return i;
  for (const t of world.lotTilesAt(i)) if (t !== i && roadBeside(world, t)) return t;
  return i;
}
