// The freeway diamond (kind 36) was removed (owner, 2026-12-05): since the reshape (#648) it was four ramps
// placed at once, with a signal delay on the road under the deck, and a player could not tell the difference.
//
// A save's diamond becomes its four RAMPS (kind 34): the same 16 tiles, each ramp's stub beside the crossing
// road as before, so it joins the same freeway and the same road. Four ramps cost more to build than a diamond
// did (4 × 8,000 against 25,000), so nothing is charged or paid back. If a diamond's tiles are not all there
// (a damaged save), it is removed instead and its 25,000 paid back, as for the old shapes (freewayReshape.ts).
// The player is told once after the load (upgradeNotes → World.loadNotes).
//
// Run on every load of a version 13 save (SaveFormat.migrate): a city with no diamond is returned as it is.
// Works on the saved layers alone (no World), like the other upgrades.

import type { WorldSnapshot } from './SaveFormat';

const DIAMOND = 36, RAMP = 34, DIAMOND_COST = 25000;
type Offset = readonly [number, number];
/** One quarter turn clockwise takes (dx, dy) to (−dy, dx), as in sim/buildingShapes.ts. */
const turn = ([dx, dy]: Offset, rot: number): Offset =>
  (rot === 1 ? [-dy, dx] : rot === 2 ? [-dx, -dy] : rot === 3 ? [dy, -dx] : [dx, dy]);

/**
 * The diamond's four ramps at rotation 0: each ramp's anchor (its stub, beside the road in column 4) and its
 * turn. A ramp at turn 0 runs east from its stub, at turn 2 west (sim/buildingShapes.ts).
 */
const RAMPS: readonly { at: Offset; rot: number }[] = [
  { at: [3, 0], rot: 2 }, { at: [5, 0], rot: 0 }, { at: [3, 3], rot: 2 }, { at: [5, 3], rot: 0 },
];
const RAMP_TILES: readonly Offset[] = [[0, 0], [1, 0], [2, 0], [3, 0]];

/**
 * The snapshot with every freeway diamond turned into four ramps (or removed and refunded if it is not whole),
 * and a note of how many for the notice shown once after loading. The input is not changed.
 */
export function convertFreewayDiamonds(snap: WorldSnapshot): WorldSnapshot {
  if (!snap.buildings.some(b => b.kind === DIAMOND)) return snap;
  const { width, height } = snap;
  const building = new Uint8Array(snap.layers.building);
  const visualVariant = new Uint8Array(snap.layers.visualVariant);
  let converted = 0, removed = 0;
  const buildings: WorldSnapshot['buildings'] = [];
  for (const b of snap.buildings) {
    if (b.kind !== DIAMOND) { buildings.push(b); continue; }
    const rot = (b.rot ?? 0) & 3;
    const ramps = RAMPS.map((r) => {
      const [ax, ay] = turn(r.at, rot), turned = (r.rot + rot) & 3;
      const tiles = RAMP_TILES.map((o) => { const [dx, dy] = turn(o, turned); return [b.tx + ax + dx, b.ty + ay + dy] as const; });
      return { tx: b.tx + ax, ty: b.ty + ay, rot: turned, tiles };
    });
    const tiles = ramps.flatMap((r) => r.tiles);
    const whole = tiles.every(([x, y]) => x >= 0 && y >= 0 && x < width && y < height && building[y * width + x] === DIAMOND);
    if (whole) {
      for (const [x, y] of tiles) building[y * width + x] = RAMP;
      for (const r of ramps) buildings.push(r.rot ? { tx: r.tx, ty: r.ty, kind: RAMP, rot: r.rot } : { tx: r.tx, ty: r.ty, kind: RAMP });
      converted++;
    } else {
      for (const [x, y] of tiles) {
        if (x < 0 || y < 0 || x >= width || y >= height) continue;
        const i = y * width + x;
        if (building[i] === DIAMOND) { building[i] = 0; visualVariant[i] = 0; }
      }
      removed++;
    }
  }
  // A stray diamond tile that belongs to no diamond in the list would be a building of no kind: clear it.
  const listed = buildings.length !== snap.buildings.length || converted + removed > 0;
  if (listed) for (let i = 0; i < building.length; i++) if (building[i] === DIAMOND) { building[i] = 0; visualVariant[i] = 0; }
  return {
    ...snap, buildings,
    budget: { ...snap.budget, money: snap.budget.money + removed * DIAMOND_COST },
    layers: { ...snap.layers, building, visualVariant },
    upgradeNotes: {
      ...snap.upgradeNotes,
      ...(converted ? { freewayDiamondsConverted: converted } : {}),
      ...(removed ? { freewayDiamondsRemoved: removed, freewayDiamondsRefund: removed * DIAMOND_COST } : {}),
    },
  };
}
