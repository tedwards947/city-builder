// Farmsteads and their fields (sim/farmland.ts; EXPANSION_DESIGN.md): the field grid, alive farms, income, the
// cost of building over a field, land not owned, and buying a plot with a countryside farmstead.

import { describe, it, expect } from 'vitest';
import { World } from '../sim/World';
import { BALANCE } from '../data/balance';
import { ROAD_STREET, ZONE_R, BUILDING_FARMSTEAD, BUILDING_PARK } from '../sim/constants';
import { buyPlot } from '../sim/annex';
import { farmStatus, farmIncome, farmsteadAt, farmsteadCells, countryFields, isFarmTrack, planFarmstead, newFieldsIfPlaced, drivewayFor, drivewayAt, FIELD_CELL } from '../sim/farmland';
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
  it('works the four cells at its corner: the clear land in them is field, edge to edge', () => {
    const w = farmWorld();
    expect(FIELD_CELL).toBe(16);
    expect(farmsteadCells(w, 15, 15)).toEqual([0, 1, 4, 5]);
    expect(farmsteadCells(w, 40, 40)).toEqual([10, 11, 14, 15]);
    expect(farmsteadCells(w, 2, 2)).toEqual([0]);                   // at the map's corner: one cell
    const s = farmStatus(w);
    // 4 × 16 × 16, less its yard: no lanes between the fields.
    expect([s.any, s.tiles, s.alive, s.farms, s.aliveFarms]).toEqual([true, 1020, 0, 1, 0]);
    for (let i = 0; i < W * W; i++) {
      const x = i % W, y = (i - x) / W;
      if (s.state[i]) { expect(x < 32 && y < 32).toBe(true); expect(s.owner[i]).toBe(15 * W + 15 + 1); }
    }
    expect(s.state[20 * W + 16]).toBe(1);                           // a cell's edge: field like the rest
    expect(isFarmTrack(16, 20)).toBe(false);
    expect(s.state[20 * W + 40]).toBe(0);                           // a cell it does not work
  });

  it('is alive with a street beside it, and then every field of it is', () => {
    const w = farmWorld();
    expect(farmsteadAt(w, 16, 16)).toEqual({ fields: 1020, alive: false, driveway: false, shares: false, incomePerDay: 0, outside: 0 });
    expect(farmIncome(w)).toBe(0);
    road(w, 17, 16);                                                // on a field: one lost
    const s = farmStatus(w);
    expect([s.tiles, s.alive, s.aliveFarms]).toEqual([1019, 1019, 1]);
    expect(s.state[5 * W + 5]).toBe(2);
    expect(farmsteadAt(w, 15, 16)!.incomePerDay).toBeCloseTo(1019 * BALANCE.farm.incomePerTileDay, 10);
    expect(farmsteadAt(w, 5, 5)).toBeNull();
    expect(farmIncome(w)).toBeCloseTo(1019 * BALANCE.farm.incomePerTileDay / BALANCE.ticksPerDay, 10);
  });

  it('loses a field that is built on and has it again when the land is clear; trees and water are no field', () => {
    const w = farmWorld();
    w.budget.money = 1e6;
    const h = new CommandHistory(w);
    expect(w.setZone(5, 5, ZONE_R)).toBe(true);
    expect(farmStatus(w).tiles).toBe(1019);
    expect(h.run(new PlantTreesCommand([6 * W + 6], 1))).toBe(true);
    expect(farmStatus(w).tiles).toBe(1018);
    expect(h.run(new EditWaterCommand([7 * W + 7], true))).toBe(true);
    expect(farmStatus(w).tiles).toBe(1017);
    expect(w.setZone(5, 5, 0)).toBe(true);
    expect(farmStatus(w).tiles).toBe(1018);
    expect(h.undo()).toBeNull();                                    // the water goes
    expect(farmStatus(w).tiles).toBe(1019);
    expect(h.undo()).toBeNull();                                    // the tree goes
    expect(farmStatus(w).tiles).toBe(1020);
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
    expect(w.budget.income - plain.budget.income).toBeCloseTo(1019 * BALANCE.farm.incomePerTileDay / BALANCE.ticksPerDay, 10);
    expect(w.budget.expenses).toBe(plain.budget.expenses);          // a farmstead has no upkeep
    expect(farmStatus(plain).any).toBe(false);
    expect(farmStatus(plain).state.length).toBe(0);
    expect(farmIncome(plain)).toBe(0);
  });

  it('keeps its arrays from one run to the next, wiping what is no longer a field', () => {
    const w = farmWorld();
    expect(w.placeBuilding(47, 47, BUILDING_FARMSTEAD)).toBe(true);  // far off: cells x, y 32–63
    const s = farmStatus(w), state = s.state, owner = s.owner, country = s.country;
    expect(s.tiles).toBe(2 * 1020);
    expect(state[40 * W + 40]).toBe(1);
    w.clearTile(47, 47);
    const t = farmStatus(w);
    expect(t).not.toBe(s);
    expect(t.state).toBe(state); expect(t.owner).toBe(owner); expect(t.country).toBe(country);
    expect(t.tiles).toBe(1020);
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
    expect(farmStatus(w).tiles).toBe(1020);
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
    expect(pcQuote(w, { type: 'road', tx: 16, ty: 6, roadClass: ROAD_STREET }).cost).toBeCloseTo(P, 10);    // a cell's edge is field too
    expect(pcQuote(w, { type: 'bulldoze', tx: 6, ty: 6 }).cost).toBe(0);

    expect(h.run(new BuildRoadCommand(6, 6))).toBe(true);
    expect(w.budget.politicalCapital).toBeCloseTo(50 - P, 10);
    expect(farmStatus(w).tiles).toBe(1019);
    expect(h.run(new PaintZoneCommand(8, 8, ZONE_R))).toBe(true);
    expect(h.run(new PlaceBuildingCommand(10, 10, BUILDING_PARK))).toBe(true);
    expect(w.budget.politicalCapital).toBeCloseTo(50 - 3 * P, 10);
    expect(farmStatus(w).tiles).toBe(1017);
    expect(h.undo()).toBeNull(); expect(h.undo()).toBeNull(); expect(h.undo()).toBeNull();
    expect(w.budget.politicalCapital).toBeCloseTo(50, 10);
    expect(farmStatus(w).tiles).toBe(1020);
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
    expect(s.tiles).toBe(2 * 256 - 2);                              // the city's farmstead: its two western cells only (less two yard tiles)
    expect(farmsteadAt(w, 15, 15)!.outside).toBe(2);
    let west = 0, east = 0;
    for (let i = 0; i < W * W; i++) {
      const x = i % W;
      if (x >= 16 && x < 32) { expect(s.state[i]).toBe(0); expect(s.country[i]).toBe(0); }
      if (s.state[i]) west++;
      if (s.country[i]) east++;
    }
    expect(west).toBe(510);
    expect(east).toBe(1024 + 2 * 256);                               // four whole cells of the one, the two eastern cells of the other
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
    expect(s.tiles).toBe(1020 - 15);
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
    expect(t.tiles).toBe(1019);
    expect(t.country[mark]).toBe(7);
    a.version++;
    expect(farmStatus(w).country[mark]).toBe(1);
    expect(farmStatus(w).tiles).toBe(1019);
  });

  it('a countryside farmstead shows its fields, and is the city\'s, with them, once its plot is bought', () => {
    const w = landWorld(W);
    const a = halfOwned(w);
    a.farmsteads.push({ x: 47, y: 15 });                            // corner (48, 16): cells x 32–63, y 0–31
    let s = farmStatus(w);
    expect([s.any, s.tiles, s.farms]).toEqual([true, 0, 0]);
    expect(s.country.reduce((n, v) => n + v, 0)).toBe(1024);        // scenery: its yard is not a building yet
    expect(farmIncome(w)).toBe(0);
    w.budget.money = 1e9; w.budget.politicalCapital = 1e6;
    expect(buyPlot(w, 1)).toBeNull();
    expect(a.farmsteads).toEqual([]);
    expect(w.layers.building[15 * W + 47]).toBe(BUILDING_FARMSTEAD);
    expect(w.buildings.filter((b) => b.kind === BUILDING_FARMSTEAD)).toEqual([{ tx: 47, ty: 15, kind: BUILDING_FARMSTEAD }]);
    s = farmStatus(w);
    expect([s.tiles, s.farms]).toEqual([1020, 1]);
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

describe('where a placed farmstead farms, and its driveway', () => {
  const place = (h: CommandHistory, x: number, y: number): void => { expect(h.run(new PlaceBuildingCommand(x, y, BUILDING_FARMSTEAD))).toBe(true); };
  const rich = (w: World): CommandHistory => { w.budget.money = 1e6; w.budget.politicalCapital = 1e6; return new CommandHistory(w); };

  it('takes the corner with the most new fields: on owned grass beside the border it still has fields', () => {
    // The owner's case (2026-12-15): the border down x = 40 crosses every cell at the farmstead's nearest corner (32, 16).
    const w = landWorld(W);
    halfOwned(w, 40);
    const h = rich(w);
    const plan = planFarmstead(w, 33, 14);
    expect(plan.corner).toBe(1 * 5 + 2);                            // nearest (32, 16): its western cells are whole and owned
    expect(plan.newFields).toBe(2 * 256);                           // the yard is in an eastern cell, crossed by the border
    place(h, 33, 14);
    expect(farmsteadAt(w, 33, 14)!.fields).toBe(2 * 256);
    // Farther south-east the nearest corner (48, 32) has nothing: (32, 32) has two whole cells to its west.
    const south = planFarmstead(w, 38, 30);
    expect(south.corner).toBe(2 * 5 + 2);
    expect(south.newFields).toBe(256);                              // one new (x 16–31, y 32–47); the other is the first's
    place(h, 38, 30);
    const info = farmsteadAt(w, 38, 30)!;
    expect([info.fields, info.shares]).toEqual([256, true]);
    expect(farmsteadAt(w, 33, 14)!.shares).toBe(true);
    expect(newFieldsIfPlaced(w, 38, 30)).toBe(256);                 // asked again for the same spot: the same answer (it does not count itself)
  });

  it('what the plan says it adds is what it adds; a tie goes to the nearest corner', () => {
    const w = landWorld(W);
    const h = rich(w);
    for (const [x, y] of [[20, 20], [15, 15], [40, 9]]) {
      const plan = planFarmstead(w, x, y);
      place(h, x, y);
      expect(farmsteadAt(w, x, y)!.fields).toBe(plan.newFields);
    }
    const lone = landWorld(W);
    expect(planFarmstead(lone, 15, 15).corner).toBe(1 * 5 + 1);     // every corner gives 1,024: the nearest wins
    expect(planFarmstead(lone, 15, 15).newFields).toBe(1020);
  });

  it('lays a driveway to a street within reach, and is alive by it; none when a road is beside it or too far', () => {
    const w = landWorld(W);
    const h = rich(w);
    for (let y = 0; y < 40; y++) road(w, 30, y);
    expect(drivewayFor(w, 28, 10)).toEqual([]);                     // the street is beside the yard
    expect(drivewayFor(w, 5, 10)).toBeNull();                       // 23 tiles off: out of reach
    const plan = planFarmstead(w, 22, 10);
    expect(plan.driveway).toEqual([10 * W + 24, 10 * W + 25, 10 * W + 26, 10 * W + 27, 10 * W + 28, 10 * W + 29]);
    expect([plan.beside, plan.connected]).toEqual([false, true]);
    expect(planFarmstead(w, 5, 10).connected).toBe(false);
    place(h, 22, 10);
    const info = farmsteadAt(w, 22, 10)!;
    expect([info.alive, info.driveway]).toEqual([true, true]);
    expect(info.fields).toBe(plan.newFields);
    const s = farmStatus(w);
    for (const i of plan.driveway) { expect(s.drive[i]).toBe(1); expect(s.state[i]).toBe(0); }   // no field on a driveway
    expect(s.alive).toBe(s.tiles);
    // No trips, no upkeep: it is not a road.
    for (const i of plan.driveway) expect(w.layers.roadClass[i]).toBe(0);
    // Undo takes the driveway with the farmstead.
    expect(h.undo()).toBeNull();
    expect(farmStatus(w).any).toBe(false);
    expect(w.farmPlans.size).toBe(0);
  });

  it('a driveway is skipped by zoning, cut by a building, ends at a street built across it, and the bulldozer takes it away', () => {
    const w = landWorld(W);
    const h = rich(w);
    for (let y = 0; y < 40; y++) road(w, 30, y);
    place(h, 22, 10);
    const mid = 10 * W + 26;
    expect(drivewayAt(w, mid)).toBe(10 * W + 22);
    // Zoning skips a driveway as it skips a road (owner, 2026-12-15): nothing is painted, nothing is cut.
    expect(h.run(new PaintZoneCommand(26, 10, ZONE_R))).toBe(false);
    expect(w.layers.zone[mid]).toBe(0);
    expect(farmsteadAt(w, 22, 10)!.alive).toBe(true);
    expect(h.run(new PaintZoneCommand(26, 11, ZONE_R))).toBe(true); // beside it is ordinary land
    expect(h.undo()).toBeNull();
    expect(h.run(new PlaceBuildingCommand(26, 10, BUILDING_PARK))).toBe(true);
    expect(farmsteadAt(w, 22, 10)!.alive).toBe(false);              // a building on it cuts it
    expect(farmStatus(w).drive.some((v) => v === 1)).toBe(false);
    expect(h.undo()).toBeNull();
    expect(farmsteadAt(w, 22, 10)!.alive).toBe(true);
    expect(h.run(new BuildRoadCommand(26, 10))).toBe(true);         // a street across it: it ends there
    expect(farmsteadAt(w, 22, 10)!.alive).toBe(true);
    expect([...farmStatus(w).drive].reduce((n, v) => n + v, 0)).toBe(2);
    expect(h.undo()).toBeNull();
    const money = w.budget.money;
    expect(h.run(new BulldozeCommand(26, 10))).toBe(true);
    expect(w.budget.money).toBe(money - BALANCE.costs.bulldoze);
    expect(farmsteadAt(w, 22, 10)).toMatchObject({ alive: false, driveway: false });
    expect(drivewayAt(w, mid)).toBe(-1);
    expect(farmStatus(w).state[mid]).toBe(1);                       // the land is field again
    expect(h.undo()).toBeNull();
    expect(farmsteadAt(w, 22, 10)).toMatchObject({ alive: true, driveway: true });
    // Bulldozing the farmstead and undoing brings its driveway and its corner back.
    expect(h.run(new BulldozeCommand(22, 10))).toBe(true);
    expect(farmStatus(w).any).toBe(false);
    expect(h.undo()).toBeNull();
    expect(farmsteadAt(w, 22, 10)).toMatchObject({ alive: true, driveway: true });
  });

  it('keeps to clear land the city owns', () => {
    const w = landWorld(W);
    halfOwned(w, 28);
    for (let y = 0; y < 40; y++) w.layers.roadClass[y * W + 30] = ROAD_STREET;   // a street on land not owned
    expect(drivewayFor(w, 22, 10)).toBeNull();
    const open = landWorld(W);
    for (let y = 0; y < 40; y++) road(open, 30, y);
    for (let y = 0; y < 40; y++) if (y !== 14) open.layers.vegetation[y * W + 27] = 1;          // a wall of trees with one gap
    const path = drivewayFor(open, 22, 10)!;
    expect(path).toContain(14 * W + 27);
    expect(path.length).toBeLessThanOrEqual(BALANCE.farm.drivewayReach);
  });

  it('is saved: the corner and the driveway come back; a save with none loads as before', () => {
    const w = landWorld(W);
    const h = rich(w);
    for (let y = 0; y < 40; y++) road(w, 30, y);
    place(h, 22, 10);
    expect(w.placeBuilding(47, 47, BUILDING_FARMSTEAD)).toBe(true);  // one with nothing kept (as from an older save)
    const snap = serialize(w);
    expect(snap.farms).toEqual([[10 * W + 22, w.farmPlans.get(10 * W + 22)!.corner, 10 * W + 24, 10 * W + 25, 10 * W + 26, 10 * W + 27, 10 * W + 28, 10 * W + 29]]);
    const back = deserialize(snap);
    expect(farmsteadAt(back, 22, 10)).toEqual(farmsteadAt(w, 22, 10));
    expect(farmStatus(back).tiles).toBe(farmStatus(w).tiles);
    expect([...farmStatus(back).drive]).toEqual([...farmStatus(w).drive]);
    const old = deserialize({ ...snap, farms: undefined });
    expect(farmsteadAt(old, 22, 10)).toMatchObject({ alive: false, driveway: false });
    const odd = deserialize({ ...snap, farms: [[-1, 0], [5, 99999], 'x', [10 * W + 22, 6, W * W]] as unknown as number[][] });
    expect(odd.farmPlans.size).toBe(0);
    expect(serialize(landWorld(W)).farms).toBeUndefined();
  });
});
