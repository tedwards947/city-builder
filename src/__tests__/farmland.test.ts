// Farmland (sim/farmland.ts; EXPANSION_DESIGN.md): farm tiles, alive blobs, their income, and the save field.

import { describe, it, expect, afterEach } from 'vitest';
import { World } from '../sim/World';
import { BALANCE } from '../data/balance';
import { ROAD_STREET, ZONE_R, VEG_TREE_1, TERRAIN_WATER } from '../sim/constants';
import { startAnnex, plots, buyPlot } from '../sim/annex';
import { GROUND_FARMLAND } from '../sim/countryside';
import { farmStatus, farmIncome, farmable, packFarm, unpackFarm } from '../sim/farmland';
import { EconomySystem } from '../sim/systems/EconomySystem';
import { serialize, deserialize } from '../persistence/Serializer';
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
