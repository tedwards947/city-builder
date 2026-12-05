// The piece reshape (owner, 2026-12-04): save version 12 → 13 removes the old-shape freeway ramps and
// diamonds and pays them back (persistence/freewayReshape.ts), and a road draws a junction to the foot
// of a piece (render/drawnRoads.ts).

import { describe, it, expect } from 'vitest';
import { SAVE_VERSION, migrate, type SaveRecord } from '../persistence/SaveFormat';
import { deserialize, serialize } from '../persistence/Serializer';
import { removeOldFreewayPieces } from '../persistence/freewayReshape';
import { drawnRoadAt, drawnRoadsAround } from '../render/drawnRoads';
import { hasFreeway } from '../sim/freeway';
import {
  BUILDING_FREEWAY_RAMP as RAMP, BUILDING_FREEWAY_END as END, BUILDING_PARK,
  ROAD_NONE, ROAD_STREET, ROAD_AVENUE,
} from '../sim/constants';
import { LINK_S } from '../sim/rail';
import { landWorld } from './pcTestWorld';

const DIAMOND = 36;   // the diamond's number then (the piece was removed on 2026-12-05)

/** A city with a freeway along rows 20–21 (x 10–40), a freeway end at its west end and a park. */
function city() {
  const w = landWorld(64);
  w.connections = [];
  w.budget.money = 500_000;
  w.politics.peakPopulation = 1_000_000;
  for (let x = 10; x <= 40; x++) {
    expect(w.layFreeway(x, 20, { kind: 'pair', side: LINK_S })).toBe(true);
    if (x > 10) expect(w.linkFreeway(w.grid.idx(x, 20), 8)).toBe(true);
  }
  expect(w.placeBuilding(8, 20, END, 0)).toBe(true);
  expect(w.placeBuilding(50, 50, BUILDING_PARK)).toBe(true);
  return w;
}

/** The city as a version 12 save, with pieces in their OLD shapes written in by hand (today's code cannot build them). */
function oldSave(): SaveRecord {
  const w = city();
  const snap = serialize(w);
  const building = new Uint8Array(snap.layers.building);
  const put = (kind: number, tiles: [number, number][]) => { for (const [x, y] of tiles) building[y * 64 + x] = kind; };
  // An old ramp, 2×1, side-on north of the run: low end (15, 18), high end (15, 19); rotation 1.
  put(RAMP, [[15, 18], [15, 19]]);
  // An old ramp south of the run, rotation 3: low end (25, 23), high end (25, 22).
  put(RAMP, [[25, 23], [25, 22]]);
  // An old diamond round a crossing at x 30: single tiles at (29, 19), (31, 19), (29, 22), (31, 22).
  put(DIAMOND, [[29, 19], [31, 19], [29, 22], [31, 22]]);
  const buildings = [...snap.buildings, { tx: 15, ty: 18, kind: RAMP, rot: 1 }, { tx: 25, ty: 23, kind: RAMP, rot: 3 }, { tx: 29, ty: 19, kind: DIAMOND, rot: 0 }];
  return { version: 12, userId: 'u', slot: 0, meta: { name: 'old', savedAt: 0, tick: 0, population: 0, money: 500_000 }, snapshot: { ...snap, buildings, layers: { ...snap.layers, building } } };
}

describe('save version 12 → 13: the freeway ramp and diamond changed shape', () => {
  it('old ramps and diamonds are removed and paid back; the freeway, the freeway end and everything else stay', () => {
    const old = oldSave();
    const money = old.snapshot.budget.money;
    const rec = migrate(old);
    expect(rec.version).toBe(SAVE_VERSION);
    expect(rec.snapshot.buildings.map((b) => b.kind).sort()).toEqual([BUILDING_PARK, END].sort());
    expect(rec.snapshot.budget.money).toBe(money + 2 * 8000 + 25000);
    expect(rec.snapshot.upgradeNotes).toEqual({ freewayPiecesRemoved: 3, freewayPiecesRefund: 41000 });
    expect(old.snapshot.buildings.length).toBe(5);                        // the input is not changed
    const w = deserialize(rec.snapshot);
    for (const [x, y] of [[15, 18], [15, 19], [25, 23], [25, 22], [29, 19], [31, 19], [29, 22], [31, 22]]) expect(w.getBuilding(x, y)).toBe(0);
    expect(w.getBuilding(8, 20)).toBe(END);
    expect(w.getBuilding(50, 50)).toBe(BUILDING_PARK);
    for (let x = 10; x <= 40; x++) expect(hasFreeway(w, w.grid.idx(x, 20))).toBe(true);
    expect(w.loadNotes).toEqual({ freewayPiecesRemoved: 3, freewayPiecesRefund: 41000 });
    // The land is free: a new ramp goes alongside where the old one stood side-on.
    expect(w.placeBuilding(13, 19, RAMP, 0)).toBe(true);
    // Every building tile left belongs to a building in the list.
    const owned = new Set(w.buildings.flatMap((b) => w.buildingTilesAt(b.tx, b.ty)));
    for (let i = 0; i < w.layers.building.length; i++) if (w.layers.building[i] !== 0) expect(owned.has(i)).toBe(true);
  });

  it('a city with none is not touched, and a current save keeps its new-shape pieces', () => {
    const w = city();
    const snap = serialize(w);
    expect(removeOldFreewayPieces(snap)).toBe(snap);
    expect(w.placeBuilding(13, 19, RAMP, 0)).toBe(true);
    const now = serialize(w);
    const rec = migrate({ version: SAVE_VERSION, userId: 'u', slot: 0, meta: { name: 'new', savedAt: 0, tick: 0, population: 0, money: 0 }, snapshot: now });
    expect(rec.snapshot).toBe(now);
    expect(deserialize(rec.snapshot).buildingTilesAt(13, 19).length).toBe(4);
  });
});

describe('a road draws a junction to the foot of a freeway piece', () => {
  it('the ramp\'s stub and the freeway end\'s two lanes count as a street beside the road they face, and only that road', () => {
    const w = city();
    const at = (x: number, y: number) => drawnRoadsAround(w, x, y);
    // The freeway end (8–9, 20–21) faces west: its feet are (8, 20) and (8, 21).
    for (let y = 16; y <= 25; y++) w.setRoad(7, y, ROAD_AVENUE);
    expect(at(7, 20)).toEqual([ROAD_AVENUE, ROAD_STREET, ROAD_AVENUE, ROAD_NONE]);   // N, E, S, W
    expect(at(7, 21)[1]).toBe(ROAD_STREET);
    expect(at(7, 19)[1]).toBe(ROAD_NONE);                                 // not beside the block
    expect(drawnRoadAt(w, 7, 20)).toBe(ROAD_AVENUE);
    // A road along the block's north side is beside a foot, but the foot does not face it.
    w.setRoad(8, 19, ROAD_STREET);
    expect(at(8, 19)[2]).toBe(ROAD_NONE);
    // A ramp north of the run: stub (13, 19), the road beyond it at (12, 19).
    expect(w.placeBuilding(13, 19, RAMP, 0)).toBe(true);
    w.setRoad(12, 19, ROAD_STREET); w.setRoad(12, 18, ROAD_STREET);
    expect(at(12, 19)).toEqual([ROAD_STREET, ROAD_STREET, ROAD_NONE, ROAD_NONE]);
    // Bulldozed, the junction goes.
    expect(w.clearTile(14, 19)).toBe(true);
    expect(at(12, 19)[1]).toBe(ROAD_NONE);
  });
});
