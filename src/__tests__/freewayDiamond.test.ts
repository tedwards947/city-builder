// The freeway diamond (kind 36) was removed (owner, 2026-12-05). A save's diamonds become four ramps each, on
// the same tiles and with the same joins (persistence/freewayDiamond.ts); one that is not whole is removed and
// paid back. Today's code cannot build a diamond, so the saves here have one written in by hand.

import { describe, it, expect } from 'vitest';
import { SAVE_VERSION, migrate, type SaveRecord } from '../persistence/SaveFormat';
import { deserialize, serialize } from '../persistence/Serializer';
import { convertFreewayDiamonds } from '../persistence/freewayDiamond';
import { freewayPieceLinks, freewayPieceJoined, freewayPieces, isFreewayPiece } from '../sim/freewayPieces';
import { buildingKindForPlacing } from '../input/InputController';
import { TransitSystem } from '../sim/systems/TransitSystem';
import { BALANCE } from '../data/balance';
import { BUILDING_FREEWAY_RAMP as RAMP, BUILDING_PARK, ROAD_AVENUE, ROAD_HIGHWAY } from '../sim/constants';
import { LINK_E, LINK_N, LINK_S, LINK_W } from '../sim/rail';
import type { World } from '../sim/World';
import { landWorld } from './pcTestWorld';

const DIAMOND = 36, SIZE = 64;
const at = (x: number, y: number) => y * SIZE + x;

function land(): World {
  const w = landWorld(SIZE);
  w.connections = [];
  w.budget.money = 500_000;
  w.politics.peakPopulation = 1_000_000;
  expect(w.placeBuilding(50, 50, BUILDING_PARK)).toBe(true);
  return w;
}
/** A freeway along rows 20–21 (x 10–40) over an avenue in column 20. */
function eastCity(): World {
  const w = land();
  for (let x = 10; x <= 40; x++) {
    expect(w.layFreeway(x, 20, { kind: 'pair', side: LINK_S })).toBe(true);
    if (x > 10) expect(w.linkFreeway(w.grid.idx(x, 20), LINK_W)).toBe(true);
  }
  for (let y = 12; y <= 30; y++) expect(w.setRoad(20, y, ROAD_AVENUE)).toBe(true);
  return w;
}
/** A freeway along columns 20–21 (y 10–40) over a highway in row 20. */
function southCity(): World {
  const w = land();
  for (let y = 10; y <= 40; y++) {
    expect(w.layFreeway(20, y, { kind: 'pair', side: LINK_E })).toBe(true);
    if (y > 10) expect(w.linkFreeway(w.grid.idx(20, y), LINK_N)).toBe(true);
  }
  for (let x = 12; x <= 30; x++) expect(w.setRoad(x, 20, ROAD_HIGHWAY)).toBe(true);
  return w;
}
/** The city as a save of today's version with a diamond on `tiles`, anchored at (tx, ty). */
function withDiamond(w: World, tx: number, ty: number, rot: number, tiles: [number, number][]): SaveRecord {
  const snap = serialize(w);
  const building = new Uint8Array(snap.layers.building);
  for (const [x, y] of tiles) building[at(x, y)] = DIAMOND;
  const buildings = [...snap.buildings, rot ? { tx, ty, kind: DIAMOND, rot } : { tx, ty, kind: DIAMOND }];
  return { version: SAVE_VERSION, userId: 'u', slot: 0, meta: { name: 'd', savedAt: 0, tick: 0, population: 0, money: 0 }, snapshot: { ...snap, buildings, layers: { ...snap.layers, building } } };
}
// Rotation 0, anchor (16, 19): ramps on rows 19 and 22, x 16–19 and 21–24.
const EAST_TILES = [19, 22].flatMap((y) => [16, 17, 18, 19, 21, 22, 23, 24].map((x): [number, number] => [x, y]));
// Rotation 1, anchor (22, 16): ramps in columns 22 and 19, y 16–19 and 21–24.
const SOUTH_TILES = [22, 19].flatMap((x) => [16, 17, 18, 19, 21, 22, 23, 24].map((y): [number, number] => [x, y]));

function checkWhole(w: World): void {
  const owned = new Set(w.buildings.flatMap((b) => w.buildingTilesAt(b.tx, b.ty)));
  for (let i = 0; i < w.layers.building.length; i++) if (w.layers.building[i] !== 0) expect(owned.has(i)).toBe(true);
  expect(w.layers.building.includes(DIAMOND)).toBe(false);
}

describe('a save with a freeway diamond', () => {
  it('loads with four ramps on the same tiles, each joining the freeway and the crossing road; no money changes hands', () => {
    const old = withDiamond(eastCity(), 16, 19, 0, EAST_TILES);
    const money = old.snapshot.budget.money;
    const rec = migrate(old);
    expect(rec.version).toBe(SAVE_VERSION);
    expect(old.snapshot.buildings.some((b) => b.kind === DIAMOND)).toBe(true);    // the input is not changed
    expect(rec.snapshot.budget.money).toBe(money);
    expect(rec.snapshot.upgradeNotes).toEqual({ freewayDiamondsConverted: 1 });
    const w = deserialize(rec.snapshot);
    expect(w.loadNotes).toEqual({ freewayDiamondsConverted: 1 });
    for (const [x, y] of EAST_TILES) expect(w.getBuilding(x, y)).toBe(RAMP);
    const ramps = w.buildings.filter((b) => b.kind === RAMP);
    expect(ramps.map((b) => [b.tx, b.ty, b.rot ?? 0])).toEqual([[19, 19, 2], [21, 19, 0], [19, 22, 2], [21, 22, 0]]);
    for (const b of ramps) {
      expect(w.buildingTilesAt(b.tx, b.ty).length).toBe(4);
      const l = freewayPieceLinks(w, b.tx, b.ty, RAMP, b.rot ?? 0);
      expect(freewayPieceJoined(l)).toBe(true);
      expect(l.roads).toEqual([at(20, b.ty)]);                                  // the avenue, just outside the deck
    }
    expect(w.getBuilding(50, 50)).toBe(BUILDING_PARK);
    checkWhole(w);
    // One ramp bulldozes alone; the other three stay.
    expect(w.clearTile(17, 19)).toBe(true);
    expect(w.buildings.filter((b) => b.kind === RAMP).length).toBe(3);
    // Loaded and saved again, nothing more happens.
    const again = serialize(w);
    expect(convertFreewayDiamonds(again)).toBe(again);
  });

  it('turned (the freeway north–south): the ramps turn with it', () => {
    const rec = migrate(withDiamond(southCity(), 22, 16, 1, SOUTH_TILES));
    const w = deserialize(rec.snapshot);
    for (const [x, y] of SOUTH_TILES) expect(w.getBuilding(x, y)).toBe(RAMP);
    const pieces = freewayPieces(w);
    expect(pieces.length).toBe(4);
    for (const p of pieces) {
      expect(freewayPieceJoined(p.links)).toBe(true);
      expect(p.links.roads.length).toBe(1);
      expect([at(19, 20), at(22, 20)]).toContain(p.links.roads[0]);          // the highway, either side of the deck
    }
    checkWhole(w);
  });

  it('the ramps carry traffic at once', () => {
    const w = deserialize(migrate(withDiamond(eastCity(), 16, 19, 0, EAST_TILES)).snapshot);
    const transit = new TransitSystem();
    for (let k = 1; k <= 3; k++) { w.tick = k * BALANCE.transit.flowInterval; transit.update(w); }
    expect(w.traffic).toBeTruthy();
  });

  it('a diamond that is not whole is removed and its 25,000 paid back', () => {
    const old = withDiamond(eastCity(), 16, 19, 0, EAST_TILES.slice(0, 15));     // one tile missing
    const money = old.snapshot.budget.money;
    const rec = migrate(old);
    expect(rec.snapshot.budget.money).toBe(money + 25000);
    expect(rec.snapshot.upgradeNotes).toEqual({ freewayDiamondsRemoved: 1, freewayDiamondsRefund: 25000 });
    const w = deserialize(rec.snapshot);
    for (const [x, y] of EAST_TILES) expect(w.getBuilding(x, y)).toBe(0);
    expect(w.buildings.map((b) => b.kind)).toEqual([BUILDING_PARK]);
    checkWhole(w);
    expect(w.placeBuilding(16, 19, RAMP, 0)).toBe(true);                         // the land is free
  });

  it('a city with none is returned as it is', () => {
    const snap = serialize(eastCity());
    expect(convertFreewayDiamonds(snap)).toBe(snap);
    const rec = { version: SAVE_VERSION, userId: 'u', slot: 0, meta: { name: 'n', savedAt: 0, tick: 0, population: 0, money: 0 }, snapshot: snap };
    expect(migrate(rec)).toBe(rec);
  });
});

describe('the diamond is gone from the game', () => {
  it('no tool, no piece kind, no balance rows', () => {
    expect(buildingKindForPlacing('freewayDiamond' as never)).toBeUndefined();
    expect(isFreewayPiece(DIAMOND)).toBe(false);
    expect(BALANCE.buildings[DIAMOND]).toBeUndefined();
    expect(BALANCE.freeway.pieces[DIAMOND]).toBeUndefined();
    expect((BALANCE.freeway.pieces as Record<number, unknown>)[DIAMOND]).toBeUndefined();
  });
});
