// Farmsteads and their fields (sim/farmland.ts; EXPANSION_DESIGN.md): the field grid, alive farms, income, the
// cost of building over a field, land not owned, and buying a plot with a countryside farmstead.

import { describe, it, expect } from 'vitest';
import { World } from '../sim/World';
import { BALANCE } from '../data/balance';
import { ROAD_STREET, ZONE_R, BUILDING_FARMSTEAD, BUILDING_PARK } from '../sim/constants';
import { buyPlot } from '../sim/annex';
import { farmStatus, farmIncome, farmsteadAt, farmsteadCells, countryFields, isFarmTrack, FIELD_CELL } from '../sim/farmland';
import { EconomySystem } from '../sim/systems/EconomySystem';
import { serialize, deserialize } from '../persistence/Serializer';
import { CommandHistory } from '../commands/CommandHistory';
import { BuildRoadCommand } from '../commands/BuildRoadCommand';
import { PaintZoneCommand } from '../commands/PaintZoneCommand';
import { PlaceBuildingCommand } from '../commands/PlaceBuildingCommand';
import { BulldozeCommand } from '../commands/BulldozeCommand';
import { PlantTreesCommand } from '../commands/TreeCommands';
import { EditWaterCommand } from '../commands/EditWaterCommand';
import { pcQuote } from '../sim/politics';
import { commandForTool, isPaintTool } from '../input/InputController';
import type { AnnexState } from '../sim/annex';
import { landWorld } from './pcTestWorld';

const W = 64;
/** Open land with a farmstead at (15, 15): its 2×2 sits on the grid corner (16, 16), so it works the four cells of x, y 0–31. */
function farmWorld(): World {
  const w = landWorld(W);
  expect(w.placeBuilding(15, 15, BUILDING_FARMSTEAD)).toBe(true);
  return w;
}
function road(w: World, x: number, y: number): void { expect(w.setRoad(x, y, ROAD_STREET)).toBe(true); }
/** The west of the map owned (plot 0), the east not (plot 1): the border at tile x = `border` (a multiple of 4; the middle unless given). */
function halfOwned(w: World, border = 32): AnnexState {
  const plotOf = new Int16Array(16 * 16);
  for (let q = 0; q < plotOf.length; q++) plotOf[q] = q % 16 < border / 4 ? 0 : 1;
  const a: AnnexState = { size: 4, cols: 16, rows: 16, plotOf, count: 2, owned: Uint8Array.of(1, 0), ground: new Uint8Array(16 * 16), farmsteads: [], version: 1 };
  w.annex = a;
  return a;
}

describe('a farmstead', () => {
  it('works the four cells at its corner: the clear land in them is field, the lanes between are not', () => {
    const w = farmWorld();
    expect(FIELD_CELL).toBe(16);
    expect(farmsteadCells(w, 15, 15)).toEqual([0, 1, 4, 5]);
    expect(farmsteadCells(w, 40, 40)).toEqual([10, 11, 14, 15]);
    expect(farmsteadCells(w, 2, 2)).toEqual([0]);                   // at the map's corner: one cell
    const s = farmStatus(w);
    // 4 × 15 × 15, less the one tile of its yard that is not on a lane.
    expect([s.any, s.tiles, s.alive, s.farms, s.aliveFarms]).toEqual([true, 899, 0, 1, 0]);
    for (let i = 0; i < W * W; i++) {
      const x = i % W, y = (i - x) / W;
      if (s.state[i]) { expect(isFarmTrack(x, y)).toBe(false); expect(x < 32 && y < 32).toBe(true); expect(s.owner[i]).toBe(15 * W + 15 + 1); }
    }
    expect(s.state[20 * W + 16]).toBe(0);                           // a farm track
    expect(s.state[20 * W + 40]).toBe(0);                           // a cell it does not work
  });

  it('is alive with a street beside it, and then every field of it is', () => {
    const w = farmWorld();
    expect(farmsteadAt(w, 16, 16)).toEqual({ fields: 899, alive: false, incomePerDay: 0, outside: 0 });
    expect(farmIncome(w)).toBe(0);
    road(w, 17, 16);                                                // on a lane: no field lost
    const s = farmStatus(w);
    expect([s.tiles, s.alive, s.aliveFarms]).toEqual([899, 899, 1]);
    expect(s.state[5 * W + 5]).toBe(2);
    expect(farmsteadAt(w, 15, 16)!.incomePerDay).toBeCloseTo(899 * BALANCE.farm.incomePerTileDay, 10);
    expect(farmsteadAt(w, 5, 5)).toBeNull();
    expect(farmIncome(w)).toBeCloseTo(899 * BALANCE.farm.incomePerTileDay / BALANCE.ticksPerDay, 10);
  });

  it('loses a field that is built on and has it again when the land is clear; trees and water are no field', () => {
    const w = farmWorld();
    w.budget.money = 1e6;
    const h = new CommandHistory(w);
    expect(w.setZone(5, 5, ZONE_R)).toBe(true);
    expect(farmStatus(w).tiles).toBe(898);
    expect(h.run(new PlantTreesCommand([6 * W + 6], 1))).toBe(true);
    expect(farmStatus(w).tiles).toBe(897);
    expect(h.run(new EditWaterCommand([7 * W + 7], true))).toBe(true);
    expect(farmStatus(w).tiles).toBe(896);
    expect(w.setZone(5, 5, 0)).toBe(true);
    expect(farmStatus(w).tiles).toBe(897);
    expect(h.undo()).toBeNull();                                    // the water goes
    expect(farmStatus(w).tiles).toBe(898);
    expect(h.undo()).toBeNull();                                    // the tree goes
    expect(farmStatus(w).tiles).toBe(899);
  });

  it('shares a cell with another: a field is alive if either has a road; bulldozing one leaves the other its fields', () => {
    const w = farmWorld();
    expect(w.placeBuilding(40, 15, BUILDING_FARMSTEAD)).toBe(true);  // corner (48, 16): cells x 32–63, y 0–31
    expect(w.placeBuilding(31, 20, BUILDING_FARMSTEAD)).toBe(true);  // corner (32, 16): cells x 16–47, y 0–31, shared with both
    road(w, 33, 21);
    const s = farmStatus(w);
    expect([s.farms, s.aliveFarms]).toEqual([3, 1]);
    expect(s.state[5 * W + 20]).toBe(2);                            // shared with the first: alive through the third
    expect(s.owner[5 * W + 20]).toBe(20 * W + 31 + 1);
    expect(s.state[5 * W + 5]).toBe(1);                             // the first's alone: no road
    expect(s.state[5 * W + 60]).toBe(1);
    const h = new CommandHistory(w);
    w.budget.money = 1e6;
    expect(h.run(new BulldozeCommand(31, 20))).toBe(true);
    const after = farmStatus(w);
    expect([after.farms, after.alive]).toEqual([2, 0]);
    expect(after.state[5 * W + 20]).toBe(1);                        // still the first's field
    expect(h.undo()).toBeNull();
    expect(farmStatus(w).state[5 * W + 20]).toBe(2);
    // The last farmstead gone: no fields at all.
    w.clearTile(31, 20); w.clearTile(15, 15); w.clearTile(40, 15);
    expect(farmStatus(w).any).toBe(false);
    expect(farmStatus(w).tiles).toBe(0);
  });

  it('pays into the budget each tick, and a city with no farmstead is paid nothing', () => {
    const w = farmWorld();
    road(w, 17, 16);
    const plain = landWorld(W);
    road(plain, 17, 16);
    w.budget.money = plain.budget.money = 1000;
    new EconomySystem().update(w); new EconomySystem().update(plain);
    expect(w.budget.income - plain.budget.income).toBeCloseTo(899 * BALANCE.farm.incomePerTileDay / BALANCE.ticksPerDay, 10);
    expect(w.budget.expenses).toBe(plain.budget.expenses);          // a farmstead has no upkeep
    expect(farmStatus(plain).any).toBe(false);
    expect(farmStatus(plain).state.length).toBe(0);
    expect(farmIncome(plain)).toBe(0);
  });

  it('keeps its arrays from one run to the next, wiping what is no longer a field', () => {
    const w = farmWorld();
    expect(w.placeBuilding(47, 47, BUILDING_FARMSTEAD)).toBe(true);  // far off: cells x, y 32–63
    const s = farmStatus(w), state = s.state, owner = s.owner, country = s.country;
    expect(s.tiles).toBe(2 * 899);
    expect(state[40 * W + 40]).toBe(1);
    w.clearTile(47, 47);
    const t = farmStatus(w);
    expect(t).not.toBe(s);
    expect(t.state).toBe(state); expect(t.owner).toBe(owner); expect(t.country).toBe(country);
    expect(t.tiles).toBe(899);
    for (let y = 32; y < W; y++) for (let x = 32; x < W; x++) { expect(state[y * W + x]).toBe(0); expect(owner[y * W + x]).toBe(0); }
    expect(state[5 * W + 5]).toBe(1);
    // A lot growing elsewhere (grid.edits moves on) is no reason to work it out again.
    w.grid.markDirty(60, 60);
    expect(farmStatus(w)).toBe(t);
    expect(t.version).toBeGreaterThan(s.version);
  });

  it('is what the Farmstead tool places, for its price', () => {
    const w = landWorld(W);
    w.budget.money = 1e6;
    expect(isPaintTool('farmstead')).toBe(false);
    const cmd = commandForTool('farmstead', 15, 15, w)!;
    expect(cmd).toBeInstanceOf(PlaceBuildingCommand);
    expect(cmd.execute(w)).toBe(true);
    expect(w.budget.money).toBe(1e6 - BALANCE.buildings[BUILDING_FARMSTEAD].cost);
    expect(farmStatus(w).tiles).toBe(899);
    cmd.undo(w);
    expect(farmStatus(w).any).toBe(false);
  });
});

describe('building over a field', () => {
  const P = BALANCE.farm.pavePc;

  it('costs a little political capital a tile, and undo gives back the capital and the field', () => {
    const w = farmWorld();
    w.budget.money = 1e6; w.budget.politicalCapital = 50;
    const h = new CommandHistory(w);
    expect(pcQuote(w, { type: 'road', tx: 6, ty: 6, roadClass: ROAD_STREET }).cost).toBeCloseTo(P, 10);
    expect(pcQuote(w, { type: 'zone', tx: 6, ty: 6, zone: ZONE_R }).cost).toBeCloseTo(P, 10);
    expect(pcQuote(w, { type: 'road', tx: 40, ty: 40, roadClass: ROAD_STREET }).cost).toBe(0);   // not a field
    expect(pcQuote(w, { type: 'road', tx: 16, ty: 6, roadClass: ROAD_STREET }).cost).toBe(0);    // a farm track
    expect(pcQuote(w, { type: 'bulldoze', tx: 6, ty: 6 }).cost).toBe(0);

    expect(h.run(new BuildRoadCommand(6, 6))).toBe(true);
    expect(w.budget.politicalCapital).toBeCloseTo(50 - P, 10);
    expect(farmStatus(w).tiles).toBe(898);
    expect(h.run(new PaintZoneCommand(8, 8, ZONE_R))).toBe(true);
    expect(h.run(new PlaceBuildingCommand(10, 10, BUILDING_PARK))).toBe(true);
    expect(w.budget.politicalCapital).toBeCloseTo(50 - 3 * P, 10);
    expect(farmStatus(w).tiles).toBe(896);
    expect(h.undo()).toBeNull(); expect(h.undo()).toBeNull(); expect(h.undo()).toBeNull();
    expect(w.budget.politicalCapital).toBeCloseTo(50, 10);
    expect(farmStatus(w).tiles).toBe(899);
  });

  it('is refused with political capital below 0, and costs nothing in a city with no farmstead', () => {
    const w = farmWorld();
    w.budget.money = 1e6; w.budget.politicalCapital = -1;
    const cmd = new BuildRoadCommand(6, 6);
    expect(cmd.execute(w)).toBe(false);
    expect(cmd.failReason).toBe('politicalCapital');
    const plain = landWorld(W);
    expect(pcQuote(plain, { type: 'road', tx: 6, ty: 6, roadClass: ROAD_STREET }).cost).toBe(0);
  });
});

describe('with land the city does not own', () => {
  it('a farmstead works only the cells the city owns all of; no farmstead goes on land not owned', () => {
    const w = farmWorld();
    w.placeBuilding(30, 20, BUILDING_FARMSTEAD);                    // corner (32, 16): cells x 16–47, half of them east of the border at x = 32
    halfOwned(w);
    const s = farmStatus(w);
    for (let i = 0; i < W * W; i++) if (s.state[i]) expect(i % W).toBeLessThan(32);
    expect(farmsteadAt(w, 30, 20)!.outside).toBe(2);                // its two eastern cells are not the city's
    expect(farmsteadAt(w, 15, 15)!.outside).toBe(0);
    expect(s.country.some((v) => v === 1)).toBe(false);             // and they are nobody's fields: no countryside farmstead works them
    expect(countryFields(w)).toBe(s.country);
    const far = new PlaceBuildingCommand(40, 10, BUILDING_FARMSTEAD);
    w.budget.money = 1e6;
    expect(far.execute(w)).toBe(false);
    expect(far.failReason).toBe('unowned');
  });

  it('no field is cut by the border: a cell the border crosses is worked by nobody, on either side', () => {
    const w = farmWorld();                                          // the city's, at corner (16, 16): cells x, y 0–31
    const a = halfOwned(w, 24);                                     // the border runs down x = 24, through the cells of x 16–31
    a.farmsteads.push({ x: 47, y: 15 });                            // the countryside's, at corner (48, 16): cells x 32–63, y 0–31
    a.farmsteads.push({ x: 31, y: 47 });                            // and at corner (32, 48): cells x 16–47, y 32–63, the western two crossed
    const s = farmStatus(w);
    expect(s.tiles).toBe(2 * 225 - 1);                              // the city's farmstead: its two western cells only (less a yard tile)
    expect(farmsteadAt(w, 15, 15)!.outside).toBe(2);
    let west = 0, east = 0;
    for (let i = 0; i < W * W; i++) {
      const x = i % W;
      if (x >= 16 && x < 32) { expect(s.state[i]).toBe(0); expect(s.country[i]).toBe(0); }
      if (s.state[i]) west++;
      if (s.country[i]) east++;
    }
    expect(west).toBe(449);
    expect(east).toBe(900 + 2 * 225);                               // four whole cells of the one, the two eastern cells of the other
  });

  it('crumbs are no fields: a tile needs two field tiles beside it, worked out until none is left', () => {
    const w = farmWorld();
    w.budget.money = 1e6;
    const h = new CommandHistory(w);
    // A wall of trees round a 1 × 3 strip at (5..7, 5): each end has one field beside it, then the middle has none.
    const ring: number[] = [];
    for (let y = 4; y <= 6; y++) for (let x = 4; x <= 8; x++) if (!(y === 5 && x >= 5 && x <= 7)) ring.push(y * W + x);
    expect(h.run(new PlantTreesCommand(ring, 1))).toBe(true);
    const s = farmStatus(w);
    for (let x = 5; x <= 7; x++) expect(s.state[5 * W + x]).toBe(0);
    expect(s.tiles).toBe(899 - 15);
    expect(s.state[5 * W + 9]).toBe(1);                             // the open land beside the trees is field as before
    expect(pcQuote(w, { type: 'road', tx: 6, ty: 5, roadClass: ROAD_STREET }).cost).toBe(0);   // paving a crumb costs nothing
  });

  it('a change in the city leaves the countryside\'s fields alone; buying land redoes them', () => {
    const w = farmWorld();
    const a = halfOwned(w);
    a.farmsteads.push({ x: 47, y: 15 });
    const s = farmStatus(w), mark = 5 * W + 40;
    expect(s.country[mark]).toBe(1);
    s.country[mark] = 7;                                            // a mark only a fresh run of the countryside would wipe
    road(w, 5, 5);
    const t = farmStatus(w);
    expect(t).not.toBe(s);
    expect(t.version).toBeGreaterThan(s.version);
    expect(t.tiles).toBe(898);
    expect(t.country[mark]).toBe(7);
    a.version++;
    expect(farmStatus(w).country[mark]).toBe(1);
    expect(farmStatus(w).tiles).toBe(898);
  });

  it('a countryside farmstead shows its fields, and is the city\'s, with them, once its plot is bought', () => {
    const w = landWorld(W);
    const a = halfOwned(w);
    a.farmsteads.push({ x: 47, y: 15 });                            // corner (48, 16): cells x 32–63, y 0–31
    let s = farmStatus(w);
    expect([s.any, s.tiles, s.farms]).toEqual([true, 0, 0]);
    expect(s.country.reduce((n, v) => n + v, 0)).toBe(900);         // scenery: its yard is not a building yet
    expect(farmIncome(w)).toBe(0);
    w.budget.money = 1e9; w.budget.politicalCapital = 1e6;
    expect(buyPlot(w, 1)).toBeNull();
    expect(a.farmsteads).toEqual([]);
    expect(w.layers.building[15 * W + 47]).toBe(BUILDING_FARMSTEAD);
    expect(w.buildings.filter((b) => b.kind === BUILDING_FARMSTEAD)).toEqual([{ tx: 47, ty: 15, kind: BUILDING_FARMSTEAD }]);
    s = farmStatus(w);
    expect([s.tiles, s.farms]).toEqual([899, 1]);
    expect(s.country.some((v) => v === 1)).toBe(false);
  });

  it('countryside farmsteads are saved with the land; a painted-farmland field from an old test save is ignored', () => {
    const w = farmWorld();
    const a = halfOwned(w);
    a.farmsteads.push({ x: 47, y: 15 }, { x: 47, y: 47 });
    const snap = serialize(w);
    expect(snap.annex!.farmsteads).toEqual([15 * W + 47, 47 * W + 47]);
    const back = deserialize({ ...snap, farmland: [10, 5, W * W - 15] });
    expect(back.annex!.farmsteads).toEqual(a.farmsteads);
    expect(farmStatus(back).tiles).toBe(farmStatus(w).tiles);
    expect([...farmStatus(back).country]).toEqual([...farmStatus(w).country]);
    // Damaged entries are left out, the rest kept.
    const odd = deserialize({ ...snap, annex: { ...snap.annex!, farmsteads: [15 * W + 47, -3, W * W, 1.5] } });
    expect(odd.annex!.farmsteads).toEqual([{ x: 47, y: 15 }]);
    expect(serialize(landWorld(W)).annex).toBeUndefined();
  });
});
