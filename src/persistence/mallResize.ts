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
// Works on the saved layers alone (no World), like the other upgrades.

import type { WorldSnapshot } from './SaveFormat';

const MALL = 45;
const OLD = { w: 6, h: 5 }, NEW = { w: 5, h: 4 };
const isAccessRoad = (rc: number): boolean => rc === 1 || rc === 2;   // street or avenue (ROAD_STREET, ROAD_AVENUE)

/** The snapshot with every 6×5 Mega Mall cut down to 5×4 inside its old plot. The input is not changed. */
export function shrinkMegaMalls(snap: WorldSnapshot): WorldSnapshot {
  const { width, height } = snap;
  const at = (x: number, y: number): number => (x >= 0 && y >= 0 && x < width && y < height ? y * width + x : -1);
  /** Whether a mall anchored at (tx, ty) still holds a tile of the old shape's last column or bottom row. */
  const isOld = (tx: number, ty: number): boolean => {
    for (let dy = 0; dy < OLD.h; dy++) for (let dx = 0; dx < OLD.w; dx++) {
      if (dx < NEW.w && dy < NEW.h) continue;
      const i = at(tx + dx, ty + dy);
      if (i >= 0 && snap.layers.building[i] === MALL) return true;
    }
    return false;
  };
  // One mall a city, so a mall tile past the new block can only be this mall's own.
  if (!snap.buildings.some((b) => b.kind === MALL && isOld(b.tx, b.ty))) return snap;

  const building = new Uint8Array(snap.layers.building);
  const visualVariant = new Uint8Array(snap.layers.visualVariant);
  const roads = snap.layers.roadClass;
  const buildings = snap.buildings.map((b) => {
    if (b.kind !== MALL || !isOld(b.tx, b.ty)) return b;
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
      if (i < 0 || building[i] !== MALL) continue;
      const kept = dx >= best.ox && dx < best.ox + NEW.w && dy >= best.oy && dy < best.oy + NEW.h;
      if (!kept) building[i] = 0;
      visualVariant[i] = 0;
    }
    visualVariant[at(b.tx + best.ox, b.ty + best.oy)] = look;
    return { ...b, tx: b.tx + best.ox, ty: b.ty + best.oy };
  });
  return { ...snap, layers: { ...snap.layers, building, visualVariant }, buildings };
}
