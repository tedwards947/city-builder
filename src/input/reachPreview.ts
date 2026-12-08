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
