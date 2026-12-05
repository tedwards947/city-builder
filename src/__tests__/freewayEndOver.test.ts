// A freeway end placed ON the end of a run (owner, 2026-12-04), as a cloverleaf goes over one: it takes over the
// run's last two pairs, joins the run's new end, the deck's build price comes off its own, and one undo puts
// everything back exactly.

import { describe, it, expect, beforeEach } from 'vitest';
import type { World } from '../sim/World';
import { PlaceBuildingCommand } from '../commands/PlaceBuildingCommand';
import { freewayPieceLinks, freewayPieceJoined } from '../sim/freewayPieces';
import { freewayEndReplaces, hasFreeway } from '../sim/freeway';
import { placementFor } from '../input/placement';
import { BUILDING_FREEWAY_END as END, ROAD_STREET } from '../sim/constants';
import { LINK_E, LINK_N, LINK_S, LINK_W } from '../sim/rail';
import { BALANCE } from '../data/balance';
import { landWorld } from './pcTestWorld';

let w: World;
const idx = (x: number, y: number) => w.grid.idx(x, y);
const PRICE = () => BALANCE.buildings[END].cost, TILE = () => BALANCE.freeway.costPerTile;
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

beforeEach(() => {
  w = landWorld(64);
  w.connections = [];
  w.budget.money = 10_000_000;
  w.politics.peakPopulation = 1_000_000;
});

// The run: columns 10–30 on rows 32 and 33. Its west end is the pairs at columns 10 and 11.
describe('a freeway end on the end of a run', () => {
  it('takes over the last two pairs and joins the new end; the deck comes off the price', () => {
    runEast(10, 30, 32);
    const check = w.checkPlacement(10, 32, END, 0);
    expect(check.ok).toBe(true);
    expect(check.replaces!.freeway.sort()).toEqual([idx(10, 32), idx(10, 33), idx(11, 32), idx(11, 33)].sort());
    const money = w.budget.money;
    expect(new PlaceBuildingCommand(10, 32, END, 0).execute(w)).toBe(true);
    for (const x of [10, 11]) for (const y of [32, 33]) { expect(hasFreeway(w, idx(x, y))).toBe(false); expect(w.getBuilding(x, y)).toBe(END); }
    expect(hasFreeway(w, idx(12, 32))).toBe(true);
    expect(freewayPieceLinks(w, 10, 32, END, 0).lead).toBe(idx(12, 32));
    expect(w.budget.money).toBe(money - Math.max(0, PRICE() - 4 * TILE()));
    // With a road beyond it, it carries traffic.
    expect(w.setRoad(9, 32, ROAD_STREET)).toBe(true);
    expect(freewayPieceJoined(freewayPieceLinks(w, 10, 32, END, 0))).toBe(true);
  });

  it('one undo brings the run back exactly, and the money', () => {
    runEast(10, 30, 32);
    const before = Array.from(w.layers.freeway), money = w.budget.money, pc = w.budget.politicalCapital;
    const place = new PlaceBuildingCommand(10, 32, END, 0);
    expect(place.execute(w)).toBe(true);
    expect(Array.from(w.layers.freeway)).not.toEqual(before);
    place.undo(w);
    expect(Array.from(w.layers.freeway)).toEqual(before);
    expect(w.budget.money).toBe(money);
    expect(w.budget.politicalCapital).toBe(pc);
    expect(w.buildings.length).toBe(0);
    expect(place.execute(w)).toBe(true);
    expect(freewayPieceLinks(w, 10, 32, END, 0).lead).toBe(idx(12, 32));
  });

  it('works at every end: east, north and south, each with its own turn', () => {
    runEast(10, 30, 32);
    // East end: the block faces west (two half turns); its anchor is its far corner.
    expect(freewayEndReplaces(w, 30, 33, 2).length).toBe(4);
    expect(new PlaceBuildingCommand(30, 33, END, 2).execute(w)).toBe(true);
    expect(freewayPieceLinks(w, 30, 33, END, 2).lead).toBe(idx(28, 32));
    runSouth(40, 55, 40);
    const before = Array.from(w.layers.freeway);
    for (const [tx, ty, rot, lead] of [[41, 40, 1, idx(40, 42)], [40, 55, 3, idx(40, 53)]] as const) {
      const place = new PlaceBuildingCommand(tx, ty, END, rot);
      expect(place.execute(w)).toBe(true);
      expect(freewayPieceLinks(w, tx, ty, END, rot).lead).toBe(lead);
      place.undo(w);
      expect(Array.from(w.layers.freeway)).toEqual(before);
    }
  });

  it('the pointer finds it: held on the run\'s end, the piece turns to face the run', () => {
    runEast(10, 30, 32);
    let found = false;
    for (const [x, y] of [[10, 32], [11, 32], [10, 33], [11, 33]]) {
      const p = placementFor(w, END, x, y);
      if (p.check.ok && p.check.replaces) { found = true; expect(p.check.replaces.freeway.length).toBe(4); }
    }
    expect(found).toBe(true);
  });

  it('refused anywhere else on a run, facing the wrong way, or on a run too short to leave an end', () => {
    runEast(10, 30, 32);
    const before = Array.from(w.layers.freeway), money = w.budget.money;
    for (const [tx, ty, rot] of [[11, 32, 0], [20, 32, 0], [10, 31, 0], [11, 33, 2], [29, 32, 0]]) {
      expect(freewayEndReplaces(w, tx, ty, rot)).toEqual([]);
      expect(new PlaceBuildingCommand(tx, ty, END, rot).execute(w)).toBe(false);
    }
    runEast(40, 41, 50);                                                  // two pairs only: nothing would be left to join
    expect(w.canPlaceBuilding(40, 50, END, 0)).toBe(false);
    expect(Array.from(w.layers.freeway).slice(0, idx(0, 40))).toEqual(before.slice(0, idx(0, 40)));
    expect(w.budget.money).toBe(money);
  });

  it('a street under the deck there still refuses it; beyond the end it is placed as before, at full price', () => {
    runEast(10, 30, 32);
    expect(w.setRoad(11, 32, ROAD_STREET)).toBe(true);
    expect(w.canPlaceBuilding(10, 32, END, 0)).toBe(false);
    const money = w.budget.money;
    expect(new PlaceBuildingCommand(8, 32, END, 0).execute(w)).toBe(true);
    expect(w.budget.money).toBe(money - PRICE());
    expect(freewayPieceLinks(w, 8, 32, END, 0).lead).toBe(idx(10, 32));
  });
});

void [LINK_E, LINK_S];
