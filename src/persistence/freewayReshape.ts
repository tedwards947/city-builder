// Save version 12 → 13: the freeway ramp and diamond changed shape (owner, 2026-12-04).
//
//   Ramp (kind 34):    was 2×1, side-on to the freeway. Now a 1×4 strip ALONGSIDE it.
//   Diamond (kind 36): was four single tiles at the corners of a crossing. Now four 1×4 ramps.
//   Freeway end (35, was the trumpet) and cloverleaf (37): same footprint, nothing to do.
//
// A new shape does not lie inside the old one (it runs the other way and is longer), so an old piece
// cannot be rebuilt where it stands: other things may be in the way. Each old ramp and diamond is
// REMOVED, its tiles become empty land, and what it cost to build is paid back. The freeway itself is
// untouched. The player is told once after the load (upgradeNotes → World.loadNotes) and builds them again.
//
// Works on the saved layers alone (no World), like the other upgrades.

import type { WorldSnapshot } from './SaveFormat';

type Offset = readonly [number, number];
/** One quarter turn clockwise takes (dx, dy) to (−dy, dx), as in sim/buildingShapes.ts. */
const turn = ([dx, dy]: Offset, rot: number): Offset =>
  (rot === 1 ? [-dy, dx] : rot === 2 ? [-dx, -dy] : rot === 3 ? [dy, -dx] : [dx, dy]);

/** The old shapes, and what each cost to build when it could be built (BALANCE.buildings then). */
const OLD: Record<number, { tiles: Offset[]; refund: number }> = {
  34: { tiles: [[0, 0], [1, 0]], refund: 8000 },
  36: { tiles: [[0, 0], [2, 0], [0, 3], [2, 3]], refund: 25000 },
};

/**
 * The snapshot with every old-shape freeway ramp and diamond removed and refunded, and a note of how
 * many and how much for the notice shown once after loading. The input is not changed.
 */
export function removeOldFreewayPieces(snap: WorldSnapshot): WorldSnapshot {
  if (!snap.buildings.some(b => OLD[b.kind])) return snap;
  const { width, height } = snap;
  const building = new Uint8Array(snap.layers.building);
  const visualVariant = new Uint8Array(snap.layers.visualVariant);
  let removed = 0, refund = 0;
  const buildings = snap.buildings.filter((b) => {
    const old = OLD[b.kind];
    if (!old) return true;
    const rot = (b.rot ?? 0) & 3;
    for (const o of old.tiles) {
      const [dx, dy] = turn(o, rot), x = b.tx + dx, y = b.ty + dy;
      if (x < 0 || y < 0 || x >= width || y >= height) continue;
      const i = y * width + x;
      if (building[i] === b.kind) { building[i] = 0; visualVariant[i] = 0; }
    }
    removed++; refund += old.refund;
    return false;
  });
  return {
    ...snap, buildings,
    budget: { ...snap.budget, money: snap.budget.money + refund },
    layers: { ...snap.layers, building, visualVariant },
    upgradeNotes: { ...snap.upgradeNotes, freewayPiecesRemoved: removed, freewayPiecesRefund: refund },
  };
}
