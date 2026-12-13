// The one check every land-changing command makes against annexing (sim/annex.ts): the city may build, zone,
// bulldoze and landscape only on land it owns. While the whole map is owned (world.annex null: every game until
// annexing is on, every older save) these never refuse and cost one null check.

import type { Command } from './Command';
import type { World } from '../sim/World';
import { ownedMask } from '../sim/annex';

/**
 * For a command whose tiles go together (a road tile, a building's footprint, a freeway pair): if any of `tiles`
 * is on land the city does not own, sets the command's failReason to 'unowned' and returns true (refuse).
 * Tiles off the map are not this check's business.
 */
export function refuseUnowned(cmd: Command, world: World, tiles: Iterable<number>): boolean {
  const mask = ownedMask(world);
  if (mask === null) return false;
  for (const i of tiles) {
    if (i >= 0 && i < mask.length && mask[i] === 0) { cmd.failReason = 'unowned'; return true; }
  }
  return false;
}

/**
 * For a brush stroke (trees, water): the tiles of it on owned land, which are the ones it works on. If the stroke
 * had tiles and none is owned, sets failReason 'unowned'.
 */
export function ownedTilesOf(cmd: Command, world: World, tiles: readonly number[]): readonly number[] {
  const mask = ownedMask(world);
  if (mask === null) return tiles;
  const mine = tiles.filter((i) => i < 0 || i >= mask.length || mask[i] === 1);
  if (mine.length === 0 && tiles.length > 0) cmd.failReason = 'unowned';
  return mine;
}
