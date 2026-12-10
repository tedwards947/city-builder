// A cloverleaf or a freeway end placed 1 or 2 tiles short of a run's free end, in line, carries the run up to
// itself (sim/freewayPieces.ts freewayGapFill, PlaceBuildingCommand; owner 2026-12-10: a run that stopped one
// tile short of a cloverleaf joined nothing, and the island behind it had no way to the city).

import './pcOffBaseline';
import { describe, it, expect, beforeEach } from 'vitest';
import type { World } from '../sim/World';
import { freewayPieceLinks, freewayPieceJoined, freewayGapFill, FREEWAY_GAP_MAX } from '../sim/freewayPieces';
import { hasFreeway, isFreewayLead, freewayLinks } from '../sim/freeway';
import { BUILDING_FREEWAY_CLOVERLEAF as CLOVER, BUILDING_FREEWAY_END as END, BUILDING_PARK } from '../sim/constants';
import { LINK_E, LINK_N, LINK_S, LINK_W } from '../sim/rail';
import { PlaceBuildingCommand } from '../commands/PlaceBuildingCommand';
import { BALANCE } from '../data/balance';
import { landWorld } from './pcTestWorld';

let w: World;
const idx = (x: number, y: number) => w.grid.idx(x, y);
/** A straight run heading east: leads on row `y`, partners on the `side` row, joined end to end. */
function runEast(x0: number, x1: number, y: number, side = LINK_S): void {
  for (let x = x0; x <= x1; x++) {
    expect(w.layFreeway(x, y, { kind: 'pair', side })).toBe(true);
    if (x > x0) expect(w.linkFreeway(idx(x, y), LINK_W)).toBe(true);
  }
}
function runSouth(y0: number, y1: number, x: number): void {
  for (let y = y0; y <= y1; y++) {
    expect(w.layFreeway(x, y, { kind: 'pair', side: LINK_E })).toBe(true);
    if (y > y0) expect(w.linkFreeway(idx(x, y), LINK_N)).toBe(true);
  }
}
const deck = BALANCE.freeway.costPerTile;
const price = (kind: number) => BALANCE.buildings[kind].cost;
const layer = () => Array.from(w.layers.freeway);

beforeEach(() => {
  w = landWorld(64);
  w.connections = [];
  w.budget.money = 10_000_000;
  w.politics.peakPopulation = 1_000_000;   // a city that has unlocked freeways
});

// The cloverleaf stands at (30, 30): x 30–35, y 30–35; a run meets its west side on rows 32 and 33.
describe('a piece placed just short of a run', () => {
  it('a cloverleaf two tiles from a run\'s end carries the run up to itself, at the deck\'s price; undo takes it away', () => {
    expect(FREEWAY_GAP_MAX).toBe(2);
    runEast(10, 27, 32);                                          // ends at x = 27: tiles 28 and 29 are open air
    const before = layer(), money = w.budget.money;
    const place = new PlaceBuildingCommand(30, 30, CLOVER);
    expect(place.execute(w)).toBe(true);
    for (const x of [28, 29]) {
      expect(isFreewayLead(w, idx(x, 32))).toBe(true);            // the run's own lead line…
      expect(hasFreeway(w, idx(x, 33)) && !isFreewayLead(w, idx(x, 33))).toBe(true);   // …and its partner line
      expect(freewayLinks(w, idx(x, 32)) & LINK_W).toBeTruthy();  // joined back to the run
    }
    expect(freewayLinks(w, idx(27, 32)) & LINK_E).toBeTruthy();
    expect(freewayLinks(w, idx(29, 32)) & LINK_E).toBe(0);        // its new free end, against the cloverleaf
    expect(freewayPieceLinks(w, 30, 30, CLOVER).leads).toEqual([idx(29, 32)]);
    expect(w.budget.money).toBe(money - price(CLOVER) - 4 * deck);
    place.undo(w);
    expect(layer()).toEqual(before);
    expect(w.budget.money).toBe(money);
    expect(w.layers.building[idx(31, 31)]).toBe(0);
    // And again (redo).
    expect(place.execute(w)).toBe(true);
    expect(freewayPieceLinks(w, 30, 30, CLOVER).leads).toEqual([idx(29, 32)]);
  });

  it('one tile short: one pair. Three tiles short: nothing is laid and the piece joins nothing there', () => {
    runEast(10, 28, 32);
    const money = w.budget.money;
    expect(new PlaceBuildingCommand(30, 30, CLOVER).execute(w)).toBe(true);
    expect(freewayPieceLinks(w, 30, 30, CLOVER).leads).toEqual([idx(29, 32)]);
    expect(w.budget.money).toBe(money - price(CLOVER) - 2 * deck);

    w = landWorld(64); w.connections = []; w.budget.money = 10_000_000; w.politics.peakPopulation = 1_000_000;
    runEast(10, 26, 32);
    const was = layer();
    expect(new PlaceBuildingCommand(30, 30, CLOVER).execute(w)).toBe(true);
    expect(layer()).toEqual(was);
    expect(freewayPieceLinks(w, 30, 30, CLOVER).leads).toEqual([]);
  });

  it('keeps the run\'s own sides, and works on every side of a cloverleaf', () => {
    runEast(10, 28, 33, LINK_N);                                  // west: leads on row 33, partners on row 32
    runEast(38, 50, 32);                                          // east: its WEST end is free, two tiles off (x 36, 37)
    runSouth(10, 28, 32);                                         // north: leads on column 32, ends at y = 28
    runSouth(37, 50, 32);                                         // south: begins at y = 37, one tile off (y 36)
    expect(new PlaceBuildingCommand(30, 30, CLOVER).execute(w)).toBe(true);
    expect(isFreewayLead(w, idx(29, 33))).toBe(true);
    expect(isFreewayLead(w, idx(29, 32))).toBe(false);
    const links = freewayPieceLinks(w, 30, 30, CLOVER);
    expect(links.leads.slice().sort((a, b) => a - b)).toEqual([idx(32, 29), idx(29, 33), idx(36, 32), idx(32, 36)].sort((a, b) => a - b));
    expect(freewayPieceJoined(links)).toBe(true);
    expect(freewayLinks(w, idx(36, 32)) & LINK_E).toBeTruthy();   // the east run was carried WEST to the cloverleaf
    expect(freewayLinks(w, idx(32, 36)) & LINK_S).toBeTruthy();
  });

  it('nothing is laid through a building, past a run that is not in line, or without the money for the deck', () => {
    runEast(10, 27, 32);
    expect(w.placeBuilding(28, 32, BUILDING_PARK)).toBe(true);    // in the way
    expect(freewayGapFill(w, 30, 30, CLOVER).pairs).toEqual([]);
    expect(w.clearTile(28, 32)).toBeTruthy();
    expect(freewayGapFill(w, 30, 30, CLOVER).pairs.length).toBe(2);

    runSouth(20, 31, 28);                                         // another freeway whose end stands right beside the gap (28, 31)
    expect(freewayGapFill(w, 30, 30, CLOVER).pairs).toEqual([]);  // the new deck would touch it without joining: nothing is laid
    for (let y = 20; y <= 31; y++) expect(w.removeFreeway(28, y)).toBe(true);
    expect(freewayGapFill(w, 30, 30, CLOVER).pairs.length).toBe(2);

    runEast(38, 50, 33);                                          // east, but a row off the cloverleaf's middle
    const fill = freewayGapFill(w, 30, 30, CLOVER);
    expect(fill.pairs.map((p) => p.tx)).toEqual([28, 29]);        // only the west run, nearest the run first

    w.budget.money = price(CLOVER) + 4 * deck - 1;                // enough for the cloverleaf, not for the deck as well
    const was = layer();
    expect(new PlaceBuildingCommand(30, 30, CLOVER).execute(w)).toBe(true);
    expect(layer()).toEqual(was);
    expect(w.budget.money).toBe(4 * deck - 1);
  });

  it('a freeway end one tile short of a run\'s end is joined the same way; a run already against a piece is left alone', () => {
    runEast(23, 40, 32);                                          // its west end is free, at x = 23
    const money = w.budget.money;
    const place = new PlaceBuildingCommand(20, 32, END, 0);       // the block is x 20–21; it meets a run at x = 22
    expect(place.execute(w)).toBe(true);
    expect(isFreewayLead(w, idx(22, 32))).toBe(true);
    expect(freewayPieceLinks(w, 20, 32, END, 0).leads).toEqual([idx(22, 32)]);
    expect(w.budget.money).toBe(money - price(END) - 2 * deck);
    place.undo(w);
    expect(hasFreeway(w, idx(22, 32))).toBe(false);
    expect(freewayLinks(w, idx(23, 32)) & LINK_W).toBe(0);

    runEast(50, 55, 40);
    expect(freewayGapFill(w, 56, 38, CLOVER).pairs).toEqual([]);  // the run ends right against it: nothing to close
    expect(freewayGapFill(w, 30, 30, BUILDING_PARK).pairs).toEqual([]);
  });
});
