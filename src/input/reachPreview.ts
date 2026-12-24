// Where to show a service building's reach while placing it (the coverage highlight, CanvasRenderer
// _drawCoveragePreview): any kind with a service reach in the sim, the parks of every size and the lido
// as well as the 1×1 services, but not a service capstone (it reaches the whole city). A building of
// several tiles is centred on the pointer, as it will be placed, and its reach is walked from its whole
// footprint (sim/systems/ServiceSystem.ts computeServiceCoverage).

import type { World } from '../sim/World';
import { isLargeBuilding } from '../sim/buildingShapes';
import { isServiceCapstone, serviceRange } from '../sim/capstones';
import { placementFor } from './placement';

/** The anchor a `kind` building held at (tx, ty) would stand on, if its reach should show; else null. */
export function reachPreviewAnchor(world: World, kind: number | undefined, tx: number, ty: number): { tx: number; ty: number; rot: number } | null {
  if (kind === undefined || serviceRange(kind) === undefined || isServiceCapstone(kind)) return null;
  if (!isLargeBuilding(kind)) return { tx, ty, rot: 0 };
  const a = placementFor(world, kind, tx, ty);
  return { tx: a.tx, ty: a.ty, rot: a.rot };
}

/** A standing building whose reach shows: its kind, and its anchor tile with the turn it stands in. */
export interface BuiltReach { kind: number; tx: number; ty: number; rot: number }

/**
 * The building standing on (tx, ty), if clicking it with Inspect should show what it covers: the same kinds as while
 * placing. Null for anything else. (The sim's services need no power and cannot be paused, so any that stands covers.)
 */
export function builtReachAt(world: World, tx: number, ty: number): BuiltReach | null {
  if (!world.grid.inBounds(tx, ty)) return null;
  const i = world.grid.idx(tx, ty), kind = world.layers.building[i];
  if (kind === 0 || serviceRange(kind) === undefined || isServiceCapstone(kind)) return null;
  const a = world.buildingAnchorAt(i), W = world.grid.width;
  return { kind, tx: a % W, ty: Math.floor(a / W), rot: world.buildingRotAt(a) };
}
