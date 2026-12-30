// Base class and tile snapshot utilities for the command pattern.
// Every player action is a Command with execute(world) / undo(world).
// Commands snapshot tile state to reverse themselves.
// This gives us undo for free and will give us replays later.

import type { World } from '../sim/World';
import type { LandmarkNeed } from '../sim/landmarks';
import { BUILDING_NONE, isFreewayPieceKind } from '../sim/constants';

/** Why execute() refused, when the reason is worth telling the player. */
// reserved*: a road tool on an outside connection's tile kept for another kind (sim/connections.ts reservedAgainst).
// The road command itself fails without a reason (an auto route skips such a tile); the input says it once.
// needs*: a landmark whose site or city lacks something (sim/landmarks.ts LandmarkNeed).
// unowned: the tile is on a plot the city has not bought (sim/annex.ts; the check is commands/owned.ts).
export type FailReason = 'funds' | 'politicalCapital' | 'unowned' | 'noWater' | 'notOpenWater' | 'alreadyBuilt' | 'locked' | 'gamesLocked' | 'reservedHighway' | 'reservedFreeway' | 'reservedRail' | 'eventOn' | 'siteBlocked' | LandmarkNeed;

let puttingBack = false;
/**
 * True while history puts a step back as it was (CommandHistory.undo: an undo that broke what a big event holds is
 * re-executed). That is not a new placement: a gate on WHEN something may be newly made (the Games' buildings,
 * sim/gamesVenues.ts gamesBuildingAllowed) must let it through, or the undo would stand and take the building away.
 */
export function isPuttingBack(): boolean { return puttingBack; }
/** Run `f` as a put-back (history only). */
export function asPutBack<T>(f: () => T): T {
  const was = puttingBack;
  puttingBack = true;
  try { return f(); } finally { puttingBack = was; }
}

export abstract class Command {
  /**
   * Set by execute() when it returns false for a reason worth telling the
   * player: lack of money or political capital, or a building that must
   * stand at the water's edge placed away from water.
   */
  failReason: FailReason | null = null;
  abstract execute(world: World): boolean;
  abstract undo(world: World): void;
  /**
   * Political capital that undoing this now would charge: people who moved in since the command ran are displaced
   * as they would be by a bulldozer (0 for most commands). History refuses the undo if the city can't pay it.
   * A stroke asks its members in the order they will be undone and hands each the same `seen`, so the sum is what
   * undoing them one after another charges.
   */
  undoPcCost(_world: World, _seen?: UndoSeen): number { return 0; }
}

/** What the members of a stroke already asked for their undo cost have accounted for (BatchCommand.undoPcCost). */
export interface UndoSeen {
  /** Tiles whose homes are already counted. */
  counted: Set<number>;
  /** Road tiles that will have lost their street or avenue by the time this member is undone. */
  roadsGone: Set<number>;
}

export interface TileSnapshot {
  zone: number;
  road: number;
  /** Rail track on the tile (world.layers.rail). Missing = none. */
  rail?: number;
  /** The freeway word of the tile (world.layers.freeway). Missing = none. Surface commands never change it. */
  freeway?: number;
  building: number;
  dev: number;
  // Optional so hand-built snapshots can omit them; restoreTile treats a
  // missing value as 0. snapshotTile always fills them in.
  abandoned?: number;
  distress?: number;
  vegetation?: number;
  visualVariant?: number;
  /**
   * world.buildingId of the tile: its building's anchor index + 1. Missing or
   * 0 with a building = a one-tile building anchored here.
   */
  buildingId?: number;
  /** For a building's anchor tile: its rotation (0–3). Missing = 0. */
  rot?: number;
  /** world.layers.lot: which quarter of a merged 2×2 lot the tile is. Missing = 0, an ordinary tile. */
  lot?: number;
  /** world.house: the tile is a nicer house (sim/suburbs.ts). Missing = 0. */
  house?: number;
}

export function snapshotTile(world: World, tx: number, ty: number): TileSnapshot {
  const i = world.grid.idx(tx, ty);
  return {
    zone:     world.layers.zone[i],
    road:     world.layers.roadClass[i],
    rail:     world.layers.rail[i],
    freeway:  world.layers.freeway[i],
    building: world.layers.building[i],
    dev:      world.layers.devLevel[i],
    abandoned:     world.layers.abandoned[i],
    distress:      world.layers.distress[i],
    vegetation:    world.layers.vegetation[i],
    visualVariant: world.layers.visualVariant[i],
    buildingId:    world.buildingId[i],
    rot:           world.buildingRot[i],
    lot:           world.layers.lot[i],
    house:         world.house[i],
  };
}

/**
 * The tiles a command must snapshot to be able to undo clearing (tx, ty):
 * every tile of the building there (or of the merged 2×2 lot, which comes
 * down as one: sim/lots.ts), or just the tile if there is neither.
 */
export function tilesClearedWith(world: World, tx: number, ty: number): number[] {
  const whole = world.buildingTilesAt(tx, ty);
  if (whole.length > 0) return whole;
  const i = world.grid.idx(tx, ty);
  const lot = world.lotTilesAt(i);
  return lot.length > 0 ? lot : [i];
}

/**
 * The tiles a command must snapshot before changing `tiles`: those tiles, and
 * the rest of any merged 2×2 lot one of them is part of (it comes down whole).
 */
export function withLots(world: World, tiles: readonly number[]): number[] {
  const out = [...tiles];
  for (const i of tiles) for (const t of world.lotTilesAt(i)) if (!out.includes(t)) out.push(t);
  return out;
}

/** Snapshots of several tiles, to hand back to restoreTiles. */
export function snapshotTiles(world: World, tiles: readonly number[]): { i: number; snap: TileSnapshot }[] {
  const { width } = world.grid;
  return tiles.map(i => ({ i, snap: snapshotTile(world, i % width, (i - (i % width)) / width) }));
}

/**
 * Put several tiles back as they were. A building of several tiles comes back whole, as one entity. A merged lot
 * (sim/lots.ts) that has formed over one of the tiles since comes down whole first: it is one building, and putting
 * back one quarter of it would leave the other three standing beside an empty tile.
 */
export function restoreTiles(world: World, snaps: readonly { i: number; snap: TileSnapshot }[]): void {
  const { width } = world.grid;
  for (const { i } of snaps) if (world.layers.lot[i] !== 0) world.razeLot(i);
  for (const { i, snap } of snaps) restoreTile(world, i % width, (i - (i % width)) / width, snap);
}

/**
 * Put one tile back as it was. The building list follows the ANCHOR tile: a
 * building's entity is removed when its anchor tile is restored to something
 * else, and added when a tile is restored to being an anchor. So restoring
 * every tile of a large building (restoreTiles) brings it back as one entity,
 * and takes it away as one.
 */
export function restoreTile(world: World, tx: number, ty: number, snap: TileSnapshot): void {
  const i = world.grid.idx(tx, ty);
  const prevBuilding = world.buildingAnchorAt(i) === i ? world.layers.building[i] : BUILDING_NONE;
  world.invalidateIndex();
  world.layers.zone[i]      = snap.zone;
  world.layers.roadClass[i] = snap.road;
  if (world.layers.rail[i] !== (snap.rail ?? 0)) { world.layers.rail[i] = snap.rail ?? 0; world.railVersion++; }
  if (world.layers.freeway[i] !== (snap.freeway ?? 0)) { world.layers.freeway[i] = snap.freeway ?? 0; world.freewayVersion++; }
  world.layers.building[i]  = snap.building;
  world.layers.devLevel[i]  = snap.dev;
  world.layers.lot[i]       = snap.lot ?? 0;
  world.house[i]            = snap.house ?? 0;
  world.layers.abandoned[i]     = snap.abandoned ?? 0;
  world.layers.distress[i]      = snap.distress ?? 0;
  world.layers.vegetation[i]    = snap.vegetation ?? 0;
  world.layers.visualVariant[i] = snap.visualVariant ?? 0;
  // Keep unified buildings list consistent on undo.
  if (prevBuilding !== BUILDING_NONE) {
    world.buildings = world.buildings.filter(b => !(b.tx === tx && b.ty === ty));
  }
  const id = snap.building !== BUILDING_NONE ? (snap.buildingId || i + 1) : 0;
  world.buildingId[i] = id;
  const rot = id === i + 1 ? (snap.rot ?? 0) & 3 : 0;
  world.buildingRot[i] = rot;
  if (id === i + 1) {
    world.buildings.push(rot ? { tx, ty, kind: snap.building, rot } : { tx, ty, kind: snap.building });
  }
  world.roadNetDirty = true;
  // A freeway piece coming or going changes how the road beside its feet is drawn (render/drawnRoads.ts).
  if (isFreewayPieceKind(prevBuilding) || isFreewayPieceKind(snap.building)) world.grid.markDirtyNear(tx, ty);
  else world.grid.markDirty(tx, ty);
}

// The political cost of wiping a tile lives with the rest of the political
// capital rules; re-exported here for the commands and tests that import it.
export { tileDisruption } from '../sim/politics';
export type { Disruption } from '../sim/politics';
