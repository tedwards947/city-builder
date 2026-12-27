// A cloverleaf placed OVER what is already there (owner, 2026-12-04), as a rail station drops onto track:
// it takes over the stretch of a freeway run (or a highway) that crosses its middle, the cut ends join its
// sides, the deck's build price comes off its own, and one undo puts everything back exactly.

import { describe, it, expect, beforeEach } from 'vitest';
import type { World } from '../sim/World';
import { PlaceBuildingCommand } from '../commands/PlaceBuildingCommand';
import { freewayPieceLinks, freewayPieceJoined } from '../sim/freewayPieces';
import { cloverleafReplaces, hasFreeway } from '../sim/freeway';
import { CLOVERLEAF_SIZE } from '../sim/buildingShapes';
import { BUILDING_FREEWAY_CLOVERLEAF as CLOVER, BUILDING_PARK, RAIL_ELEVATED, ROAD_AVENUE, ROAD_HIGHWAY, ROAD_NONE, ROAD_STREET } from '../sim/constants';
import { LINK_E, LINK_N, LINK_S, LINK_W } from '../sim/rail';
import { BALANCE } from '../data/balance';
import { landWorld } from './pcTestWorld';

let w: World;
const idx = (x: number, y: number) => w.grid.idx(x, y);
const PRICE = () => BALANCE.buildings[CLOVER].cost, TILE = () => BALANCE.freeway.costPerTile;
/** A straight run heading east: leads on row `y`, partners on row `y + 1`, joined end to end. */
function runEast(x0: number, x1: number, y: number): void {
  for (let x = x0; x <= x1; x++) {
    expect(w.layFreeway(x, y, { kind: 'pair', side: LINK_S })).toBe(true);
    if (x > x0) expect(w.linkFreeway(idx(x, y), LINK_W)).toBe(true);
  }
}
/** A straight run heading south: leads on column `x`, partners on column `x + 1`, joined end to end. */
function runSouth(y0: number, y1: number, x: number): void {
  for (let y = y0; y <= y1; y++) {
    expect(w.layFreeway(x, y, { kind: 'pair', side: LINK_E })).toBe(true);
    if (y > y0) expect(w.linkFreeway(idx(x, y), LINK_N)).toBe(true);
  }
}
const links = (x: number, y: number) => freewayPieceLinks(w, x, y, CLOVER, 0);

beforeEach(() => {
  w = landWorld(64);
  w.connections = [];
  w.budget.money = 10_000_000;
  w.politics.peakPopulation = 1_000_000;
});

// The block used below: (22, 30)–(27, 35). Its middle rows are 32 and 33, its middle columns 24 and 25.
describe('a cloverleaf over a freeway run', () => {
  it('takes over the stretch under it; the cut ends join its west and east sides; north and south stay open', () => {
    runEast(10, 40, 32);
    const check = w.checkPlacement(22, 30, CLOVER);
    expect(check.ok).toBe(true);
    expect(check.replaces!.freeway.length).toBe(12);                      // six pairs
    expect(check.replaces!.highway).toEqual([]);
    const money = w.budget.money;
    const place = new PlaceBuildingCommand(22, 30, CLOVER);
    expect(place.execute(w)).toBe(true);
    for (let x = 22; x <= 27; x++) for (const y of [32, 33]) { expect(hasFreeway(w, idx(x, y))).toBe(false); expect(w.getBuilding(x, y)).toBe(CLOVER); }
    expect(hasFreeway(w, idx(21, 32)) && hasFreeway(w, idx(28, 33))).toBe(true);
    const l = links(22, 30);
    expect(l.leads.sort()).toEqual([idx(21, 32), idx(28, 32)].sort());
    expect(l.roads).toEqual([]);
    expect(freewayPieceJoined(l)).toBe(true);
    // The price: the cloverleaf less what the replaced deck cost to lay.
    expect(w.budget.money).toBe(money - (PRICE() - 12 * TILE()));
  });

  it('one undo brings the run back exactly, and the money', () => {
    runEast(10, 40, 32);
    const before = Array.from(w.layers.freeway), money = w.budget.money, pc = w.budget.politicalCapital;
    const place = new PlaceBuildingCommand(22, 30, CLOVER);
    expect(place.execute(w)).toBe(true);
    expect(Array.from(w.layers.freeway)).not.toEqual(before);
    place.undo(w);
    expect(Array.from(w.layers.freeway)).toEqual(before);
    expect(w.budget.money).toBe(money);
    expect(w.budget.politicalCapital).toBe(pc);
    expect(w.buildings.length).toBe(0);
    for (let x = 22; x <= 27; x++) expect(w.getBuilding(x, 32)).toBe(0);
    // And again: redo gives the same city as the first time.
    expect(place.execute(w)).toBe(true);
    expect(links(22, 30).leads.length).toBe(2);
  });

  it('a run that ends inside the block is cut back to its side', () => {
    runEast(10, 24, 32);
    const money = w.budget.money;
    expect(new PlaceBuildingCommand(22, 30, CLOVER).execute(w)).toBe(true);
    expect(links(22, 30).leads).toEqual([idx(21, 32)]);
    expect(w.budget.money).toBe(money - (PRICE() - 6 * TILE()));
  });

  it('where two runs already meet: one crossing its middle rows, one coming up its middle columns', () => {
    runEast(10, 40, 32);
    runSouth(34, 45, 24);                                                 // columns 24–25, its north end beside the first run
    const check = w.checkPlacement(22, 30, CLOVER);
    expect(check.ok).toBe(true);
    expect(check.replaces!.freeway.length).toBe(12 + 4);
    const before = Array.from(w.layers.freeway);
    const place = new PlaceBuildingCommand(22, 30, CLOVER);
    expect(place.execute(w)).toBe(true);
    expect(links(22, 30).leads.sort()).toEqual([idx(21, 32), idx(28, 32), idx(24, 36)].sort());
    place.undo(w);
    expect(Array.from(w.layers.freeway)).toEqual(before);
  });

  it('must be centred on the run: a row off, or over a corner off its middle, it is refused and nothing changes', () => {
    runEast(10, 40, 32);
    const before = Array.from(w.layers.freeway), money = w.budget.money;
    for (const y of [29, 31, 28]) {
      const check = w.checkPlacement(22, y, CLOVER);
      expect(check.ok).toBe(false);
      expect(check.blocked.length).toBe(12);
      expect(new PlaceBuildingCommand(22, y, CLOVER).execute(w)).toBe(false);
    }
    expect(w.layFreeway(44, 50, { kind: 'corner', inner: 0, leadInner: true })).toBe(true);
    expect(w.canPlaceBuilding(43, 48, CLOVER)).toBe(false);               // the corner block is a tile off its middle
    expect(cloverleafReplaces(w, 43, 48, CLOVERLEAF_SIZE).freeway).toEqual([]);
    expect(w.canPlaceBuilding(42, 48, CLOVER)).toBe(true);                // exactly on its middle 2×2: a bend is taken over (cloverleafBend.test.ts)
    expect(Array.from(w.layers.freeway)).toEqual(before.map((v, i) => w.layers.freeway[i] !== 0 && v === 0 ? w.layers.freeway[i] : v));
    expect(w.budget.money).toBe(money);
  });

  it('anything else in the footprint still refuses it: a building, elevated track, a street under the deck', () => {
    runEast(10, 40, 32);
    expect(w.placeBuilding(23, 35, BUILDING_PARK)).toBe(true);
    expect(w.canPlaceBuilding(22, 30, CLOVER)).toBe(false);
    expect(w.clearTile(23, 35)).toBe(true);
    expect(w.canPlaceBuilding(22, 30, CLOVER)).toBe(true);
    w.layers.rail[idx(26, 30)] |= RAIL_ELEVATED;
    expect(w.canPlaceBuilding(22, 30, CLOVER)).toBe(false);
    w.layers.rail[idx(26, 30)] = 0;
    for (let y = 28; y <= 38; y++) expect(w.setRoad(24, y, ROAD_STREET)).toBe(true);   // a street passing under the run
    expect(w.canPlaceBuilding(22, 30, CLOVER)).toBe(false);
  });
});

describe('a cloverleaf over a highway', () => {
  it('cuts the highway to its sides, which each take it; no refund; undo lays it back', () => {
    for (let x = 10; x <= 40; x++) expect(w.setRoad(x, 32, ROAD_HIGHWAY)).toBe(true);
    const check = w.checkPlacement(22, 30, CLOVER);
    expect(check.ok).toBe(true);
    expect(check.replaces).toEqual({ freeway: [], highway: [22, 23, 24, 25, 26, 27].map((x) => idx(x, 32)) });
    const money = w.budget.money;
    const place = new PlaceBuildingCommand(22, 30, CLOVER);
    expect(place.execute(w)).toBe(true);
    expect(w.budget.money).toBe(money - PRICE());
    for (let x = 22; x <= 27; x++) expect(w.getRoad(x, 32)).toBe(ROAD_NONE);
    expect(links(22, 30).roads.sort()).toEqual([idx(21, 32), idx(28, 32)].sort());
    place.undo(w);
    for (let x = 10; x <= 40; x++) expect(w.getRoad(x, 32)).toBe(ROAD_HIGHWAY);
    expect(w.budget.money).toBe(money);
  });

  it('not an avenue or a street, and not a highway off its middle', () => {
    for (let x = 10; x <= 40; x++) expect(w.setRoad(x, 32, ROAD_AVENUE)).toBe(true);
    expect(w.canPlaceBuilding(22, 30, CLOVER)).toBe(false);
    for (let x = 10; x <= 40; x++) expect(w.setRoad(x, 50, ROAD_HIGHWAY)).toBe(true);
    expect(w.canPlaceBuilding(22, 49, CLOVER)).toBe(false);               // the highway is on its second row
    expect(w.canPlaceBuilding(22, 48, CLOVER)).toBe(true);                // on its third: a middle row
  });
});

// (direction names kept for the reader's map of the layouts above)
void [LINK_E, LINK_N];
