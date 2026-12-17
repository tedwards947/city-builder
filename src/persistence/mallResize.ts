// The Mega Mall (landmark kind 45) shrank from 6×5 to 5×4 (owner 2026-12-15: shrink the outlier rather than
// grow everything else). No save number change: a 5×4 block fits inside the old 6×5, so a mall saved at the
// old size is cut down where it stands, on every load (the same object comes back when there is nothing to do).
//
//   - Of the four 5×4 blocks inside the old one, it keeps the one with the most street and avenue tiles
//     beside it (the roads its shoppers come in by); on a tie, the one nearest the old top-left corner. So a
//     mall reached only along its east or south side stays reached.
//   - The row and column it gives up become empty, unzoned land. Nothing else was stored on them: a building's
//     tiles hold only its kind and its look.
//
// The Police Headquarters (capstone kind 29) shrank the same way, from 4×4 to 3×3 (graphics' scale pass, owner
// 2026-12-15), and is cut down by the same rule.
//
// Works on the saved layers alone (no World), like the other upgrades.

import type { WorldSnapshot } from './SaveFormat';

/** Kind → its old and new block. Each is one per city, so a tile of the kind past the new block can only be that building's own. */
const SHRUNK: Record<number, { old: { w: number; h: number }; now: { w: number; h: number } }> = {
  45: { old: { w: 6, h: 5 }, now: { w: 5, h: 4 } },   // Mega Mall
  29: { old: { w: 4, h: 4 }, now: { w: 3, h: 3 } },   // Police Headquarters
};
const isAccessRoad = (rc: number): boolean => rc === 1 || rc === 2;   // street or avenue (ROAD_STREET, ROAD_AVENUE)

/** The snapshot with every building saved at an old, larger size (SHRUNK) cut down inside its old plot. The input is not changed. */
export function shrinkBuildings(snap: WorldSnapshot): WorldSnapshot {
  const { width, height } = snap;
  const at = (x: number, y: number): number => (x >= 0 && y >= 0 && x < width && y < height ? y * width + x : -1);
  /** Whether the building still holds a tile of its old shape's last column or bottom row. */
  const isOld = (b: { tx: number; ty: number; kind: number }): boolean => {
    const plan = SHRUNK[b.kind];
    if (!plan) return false;
    const { old: OLD, now: NEW } = plan;
    for (let dy = 0; dy < OLD.h; dy++) for (let dx = 0; dx < OLD.w; dx++) {
      if (dx < NEW.w && dy < NEW.h) continue;
      const i = at(b.tx + dx, b.ty + dy);
      if (i >= 0 && snap.layers.building[i] === b.kind) return true;
    }
    return false;
  };
  if (!snap.buildings.some(isOld)) return snap;

  const building = new Uint8Array(snap.layers.building);
  const visualVariant = new Uint8Array(snap.layers.visualVariant);
  const roads = snap.layers.roadClass;
  const buildings = snap.buildings.map((b) => {
    if (!isOld(b)) return b;
    const { old: OLD, now: NEW } = SHRUNK[b.kind];
    let best = { ox: 0, oy: 0, n: -1 };
    for (const [ox, oy] of [[0, 0], [1, 0], [0, 1], [1, 1]] as const) {
      const x0 = b.tx + ox, y0 = b.ty + oy;
      let n = 0;
      const count = (x: number, y: number) => { const i = at(x, y); if (i >= 0 && isAccessRoad(roads[i])) n++; };
      for (let dx = 0; dx < NEW.w; dx++) { count(x0 + dx, y0 - 1); count(x0 + dx, y0 + NEW.h); }
      for (let dy = 0; dy < NEW.h; dy++) { count(x0 - 1, y0 + dy); count(x0 + NEW.w, y0 + dy); }
      if (n > best.n) best = { ox, oy, n };
    }
    const look = visualVariant[at(b.tx, b.ty)];
    for (let dy = 0; dy < OLD.h; dy++) for (let dx = 0; dx < OLD.w; dx++) {
      const i = at(b.tx + dx, b.ty + dy);
      if (i < 0 || building[i] !== b.kind) continue;
      const kept = dx >= best.ox && dx < best.ox + NEW.w && dy >= best.oy && dy < best.oy + NEW.h;
      if (!kept) building[i] = 0;
      visualVariant[i] = 0;
    }
    visualVariant[at(b.tx + best.ox, b.ty + best.oy)] = look;
    return { ...b, tx: b.tx + best.ox, ty: b.ty + best.oy };
  });
  return { ...snap, layers: { ...snap.layers, building, visualVariant }, buildings };
}
