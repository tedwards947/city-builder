// Farmland (sim/farmland.ts; EXPANSION_DESIGN.md): farm tiles, alive blobs, their income, and the save field.

import { describe, it, expect, afterEach } from 'vitest';
import { World } from '../sim/World';
import { BALANCE } from '../data/balance';
import { ROAD_STREET, ZONE_R, VEG_TREE_1, TERRAIN_WATER, BUILDING_PARK } from '../sim/constants';
import { startAnnex, plots, buyPlot } from '../sim/annex';
import { GROUND_FARMLAND } from '../sim/countryside';
import { farmStatus, farmIncome, farmable, packFarm, unpackFarm } from '../sim/farmland';
import { EconomySystem } from '../sim/systems/EconomySystem';
import { serialize, deserialize } from '../persistence/Serializer';
import { CommandHistory } from '../commands/CommandHistory';
import { BuildRoadCommand } from '../commands/BuildRoadCommand';
import { PaintZoneCommand } from '../commands/PaintZoneCommand';
import { PlaceBuildingCommand } from '../commands/PlaceBuildingCommand';
import { ZoneFarmlandCommand } from '../commands/ZoneFarmlandCommand';
import { pcQuote } from '../sim/politics';
import { commandForTool, isPaintTool } from '../input/InputController';
import type { AnnexState } from '../sim/annex';
import { landWorld } from './pcTestWorld';

const shipped = { ...BALANCE.annex };
afterEach(() => { Object.assign(BALANCE.annex, shipped); });

const W = 64;
/** Open land with farm tiles on the given boxes (x0, y0, x1, y1: inclusive). */
function farmWorld(...boxes: [number, number, number, number][]): World {
  const w = landWorld(W);
  w.farm = new Uint8Array(W * W);
  for (const [x0, y0, x1, y1] of boxes) for (let y = y0; y <= y1; y++) for (let x = x0; x <= x1; x++) w.farm[y * W + x] = 1;
  w.farmVersion++;
  return w;
}
function road(w: World, x: number, y: number): void { w.layers.roadClass[y * W + x] = ROAD_STREET; w.grid.markDirty(x, y); }

describe('a farm blob', () => {
  it('is alive, all of it, when one of its tiles is beside a road; a blob with no road beside it is not', () => {
    const w = farmWorld([4, 4, 13, 13], [30, 30, 34, 34]);
    let s = farmStatus(w);
    expect([s.tiles, s.alive, s.blobs, s.aliveBlobs]).toEqual([125, 0, 2, 0]);
    expect(farmIncome(w)).toBe(0);
    road(w, 14, 9);                                                 // beside the first blob's east side
    s = farmStatus(w);
    expect([s.tiles, s.alive, s.blobs, s.aliveBlobs]).toEqual([125, 100, 2, 1]);
    expect(s.state[4 * W + 4]).toBe(2);                            // its far corner too
    expect(s.state[30 * W + 30]).toBe(1);
    expect(s.state[0]).toBe(0);
    expect(farmIncome(w)).toBeCloseTo(100 * BALANCE.farm.incomePerTileDay / BALANCE.ticksPerDay, 10);
    road(w, 36, 36);                                               // a corner away is not beside
    expect(farmStatus(w).alive).toBe(100);
    road(w, 35, 32);
    expect(farmStatus(w).alive).toBe(125);
  });

  it('loses the tiles that are built on, and is cut in two by a road through it', () => {
    const w = farmWorld([4, 4, 13, 13]);
    for (let y = 4; y <= 13; y++) road(w, 9, y);                    // a street down the middle
    let s = farmStatus(w);
    expect([s.tiles, s.alive, s.blobs]).toEqual([90, 90, 2]);
    expect(w.farm![4 * W + 9]).toBe(0);
    w.layers.zone[5 * W + 5] = ZONE_R; w.layers.vegetation[6 * W + 5] = VEG_TREE_1; w.layers.terrain[7 * W + 5] = TERRAIN_WATER;
    w.grid.markDirty(5, 5);
    s = farmStatus(w);
    expect(s.tiles).toBe(87);
    expect(farmable(w, 5 * W + 5)).toBe(false);
    // Gone for good: clearing the land again does not bring the farm back.
    w.layers.zone[5 * W + 5] = 0; w.grid.markDirty(5, 5);
    expect(farmStatus(w).tiles).toBe(87);
  });

  it('pays into the budget each tick, and a city with no farmland is paid nothing', () => {
    const w = farmWorld([4, 4, 13, 13]);
    road(w, 14, 9);
    const plain = landWorld(W);
    plain.layers.roadClass[9 * W + 14] = ROAD_STREET;
    w.budget.money = plain.budget.money = 1000;
    new EconomySystem().update(w); new EconomySystem().update(plain);
    expect(w.budget.income - plain.budget.income).toBeCloseTo(100 * BALANCE.farm.incomePerTileDay / BALANCE.ticksPerDay, 10);
    expect(w.budget.expenses).toBe(plain.budget.expenses);
    expect(plain.farm).toBeNull();
  });
});

describe('in a game with land to buy', () => {
  it('the start plot has no farms; a bought plot\'s farmland becomes farm tiles where the land is clear', () => {
    Object.assign(BALANCE.annex, { enabled: true });
    const w = new World(256, 256, 5, { mapType: 'coastal' });
    startAnnex(w);
    expect(w.farm).toBeNull();
    expect(farmStatus(w).tiles).toBe(0);
    const a = w.annex!, info = plots(w);
    const next = info.filter((p) => !p.owned && p.neighbors.some((k) => a.owned[k])).sort((x, y) => y.farmland - x.farmland)[0];
    expect(next.farmland).toBeGreaterThan(0);
    w.budget.money = 1e9; w.budget.politicalCapital = 1e6;
    expect(buyPlot(w, next.id)).toBeNull();
    const s = farmStatus(w);
    expect(s.tiles).toBeGreaterThan(0);
    expect(s.tiles).toBeLessThanOrEqual(next.farmland);
    for (let i = 0; i < 256 * 256; i++) if (w.farm![i]) {
      const q = Math.floor(Math.floor(i / 256) / a.size) * a.cols + Math.floor((i % 256) / a.size);
      expect(a.plotOf[q]).toBe(next.id);
      expect(a.ground[q]).toBe(GROUND_FARMLAND);
      expect(farmable(w, i)).toBe(true);
    }
  });

  it('is saved and loaded; a save without it, or with it damaged, has no farmland', () => {
    const w = farmWorld([4, 4, 13, 13], [30, 30, 34, 34]);
    const snap = serialize(w);
    expect(snap.farmland).toEqual(packFarm(w));
    expect(snap.farmland!.length).toBeLessThan(40);
    expect([...deserialize(snap).farm!]).toEqual([...w.farm!]);
    expect(serialize(landWorld(W)).farmland).toBeUndefined();
    expect(deserialize(serialize(landWorld(W))).farm).toBeNull();
    for (const bad of [undefined, 'x', [5], [W * W + 1], [1.5, W * W - 1.5], [-1, W * W + 1]]) expect(unpackFarm(w, bad)).toBeNull();
  });
});

describe('building over farmland', () => {
  const P = BALANCE.farm.pavePc;

  it('costs a little political capital a tile, and undo gives back the capital and the farm', () => {
    const w = farmWorld([4, 4, 13, 13]);
    w.budget.money = 1e6; w.budget.politicalCapital = 50;
    const h = new CommandHistory(w);
    expect(pcQuote(w, { type: 'road', tx: 6, ty: 6, roadClass: ROAD_STREET }).cost).toBeCloseTo(P, 10);
    expect(pcQuote(w, { type: 'zone', tx: 6, ty: 6, zone: ZONE_R }).cost).toBeCloseTo(P, 10);
    expect(pcQuote(w, { type: 'road', tx: 20, ty: 20, roadClass: ROAD_STREET }).cost).toBe(0);   // not farmland
    expect(pcQuote(w, { type: 'bulldoze', tx: 6, ty: 6 }).cost).toBe(0);

    expect(h.run(new BuildRoadCommand(6, 6))).toBe(true);
    expect(w.budget.politicalCapital).toBeCloseTo(50 - P, 10);
    expect(farmStatus(w).tiles).toBe(99);
    expect(h.run(new PaintZoneCommand(8, 8, ZONE_R))).toBe(true);
    expect(h.run(new PlaceBuildingCommand(10, 10, BUILDING_PARK))).toBe(true);
    expect(w.budget.politicalCapital).toBeCloseTo(50 - 3 * P, 10);
    expect(farmStatus(w).tiles).toBe(97);
    expect(h.undo()).toBeNull(); expect(h.undo()).toBeNull(); expect(h.undo()).toBeNull();
    expect(w.budget.politicalCapital).toBeCloseTo(50, 10);
    expect(farmStatus(w).tiles).toBe(100);
    expect(w.farm![6 * W + 6]).toBe(1);
  });

  it('is refused when the city has no political capital to spare', () => {
    const w = farmWorld([4, 4, 13, 13]);
    w.budget.money = 1e6; w.budget.politicalCapital = -1;
    const cmd = new BuildRoadCommand(6, 6);
    expect(cmd.execute(w)).toBe(false);
    expect(cmd.failReason).toBe('politicalCapital');
    expect(new BuildRoadCommand(20, 20).execute(w)).toBe(true);     // plain land is still free to build on
  });

  it('costs nothing, and quotes nothing, in a city with no farmland', () => {
    const w = landWorld(W);
    w.budget.money = 1e6; w.budget.politicalCapital = 50;
    expect(pcQuote(w, { type: 'road', tx: 6, ty: 6, roadClass: ROAD_STREET }).parts).toEqual([]);
    expect(new BuildRoadCommand(6, 6).execute(w)).toBe(true);
    expect(w.budget.politicalCapital).toBe(50);
    expect(w.farm).toBeNull();
  });
});

describe('zoning farmland', () => {
  it('makes clear, empty land farmland, free; not water, trees, roads, zones or a tile that is already farmland; undo takes it away', () => {
    const w = landWorld(W);
    w.budget.money = 1000; w.budget.politicalCapital = 50;
    const h = new CommandHistory(w);
    for (let x = 4; x <= 8; x++) expect(h.run(new ZoneFarmlandCommand(x, 4))).toBe(true);
    expect(farmStatus(w).tiles).toBe(5);
    expect([w.budget.money, w.budget.politicalCapital]).toEqual([1000, 50]);
    expect(new ZoneFarmlandCommand(4, 4).execute(w)).toBe(false);
    w.layers.terrain[10 * W + 10] = TERRAIN_WATER; w.layers.vegetation[10 * W + 11] = VEG_TREE_1; w.layers.roadClass[10 * W + 12] = ROAD_STREET; w.layers.zone[10 * W + 13] = ZONE_R;
    for (let x = 10; x <= 13; x++) expect(new ZoneFarmlandCommand(x, 10).execute(w)).toBe(false);
    expect(new ZoneFarmlandCommand(-1, 4).execute(w)).toBe(false);
    expect(h.undo()).toBeNull();
    expect(farmStatus(w).tiles).toBe(4);
    expect(w.farm![4 * W + 8]).toBe(0);
    // Zoned farmland beside a road earns like any other.
    road(w, 4, 5);
    expect(farmIncome(w)).toBeCloseTo(4 * BALANCE.farm.incomePerTileDay / BALANCE.ticksPerDay, 10);
  });

  it('is refused on land the city does not own, and is what the Farmland tool issues', () => {
    const w = landWorld(W);
    const plotOf = new Int16Array(16 * 16);
    for (let q = 0; q < plotOf.length; q++) plotOf[q] = q % 16 < 8 ? 0 : 1;
    const a: AnnexState = { size: 4, cols: 16, rows: 16, plotOf, count: 2, owned: Uint8Array.of(1, 0), ground: new Uint8Array(16 * 16), version: 1 };
    w.annex = a;
    const far = new ZoneFarmlandCommand(40, 10);
    expect(far.execute(w)).toBe(false);
    expect(far.failReason).toBe('unowned');
    expect(isPaintTool('farmland')).toBe(true);
    const cmd = commandForTool('farmland', 10, 10, w)!;
    expect(cmd).toBeInstanceOf(ZoneFarmlandCommand);
    expect(cmd.execute(w)).toBe(true);
    expect(w.farm![10 * W + 10]).toBe(1);
  });
});
