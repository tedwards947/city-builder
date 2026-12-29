// A city begun before annexing gets one plot, the whole map, all owned (sim/annex.ts ownWholeMap; owner, 2026-12-29):
// it runs and looks as before, has nothing to buy, and has the Farmstead tool and the ground brushes.
import { describe, it, expect } from 'vitest';
import type { World } from '../sim/World';
import { BUILDING_FARMSTEAD, ROAD_STREET, TERRAIN_WATER } from '../sim/constants';
import { ownWholeMap, firstPlotAffordable } from '../sim/annex';
import { groundAt, GROUND_DESERT, GROUND_NONE } from '../sim/countryside';
import { farmsteadAt } from '../sim/farmland';
import { Scheduler } from '../sim/Scheduler';
import { createSystems } from '../sim/createSystems';
import { CommandHistory } from '../commands/CommandHistory';
import { PlaceBuildingCommand } from '../commands/PlaceBuildingCommand';
import { PaintGroundCommand } from '../commands/PaintGroundCommand';
import { countryside, countrysideSignature, C_FIELD, C_YARD, C_DRIVE, C_SAND } from '../render/countryside';
import { landToBuy, landToolsShown, LandPanel } from '../ui/LandPanel';
import { toolbarItems } from '../ui/Toolbar';
import { serialize, deserialize } from '../persistence/Serializer';
import { buildLivingCity } from './fixtures/testCity';
import { landWorld } from './pcTestWorld';

const W = 96;
const tilesOf = (w: World): number[] => [...countryside(w)!.tiles];
/** An open map with a street along y = 20 and a pond at (40–47, 40–47). */
function open(): World {
  const w = landWorld(W);
  for (let y = 40; y < 48; y++) for (let x = 40; x < 48; x++) w.layers.terrain[y * W + x] = TERRAIN_WATER;
  for (let x = 0; x < W; x++) w.setRoad(x, 20, ROAD_STREET);
  w.budget.money = 1e6;
  ownWholeMap(w);
  return w;
}

describe('a city begun before annexing', () => {
  it('RULE: runs exactly as it would with no plots', { timeout: 60000 }, () => {
    const run = (whole: boolean): object => {
      const w = buildLivingCity().world;
      if (whole) ownWholeMap(w);
      const s = new Scheduler(w, createSystems().systems);
      for (let k = 0; k < 200; k++) s.tick();
      const saved = serialize(w);
      expect(saved.annex).toBeUndefined();   // not saved either, until ground is painted
      return saved;
    };
    expect(run(true)).toEqual(run(false));
  });

  it('has nothing to buy and shows nothing on its ground; a city with plots is left alone', () => {
    const w = open();
    expect(landToBuy(w)).toBe(false);
    expect(firstPlotAffordable(w)).toBe(false);
    expect(tilesOf(w).every((v) => v === 0)).toBe(true);
    for (let i = 0; i < W * W; i += 7) expect(groundAt(w, i)).toBe(GROUND_NONE);
    const a = w.annex;
    ownWholeMap(w);
    expect(w.annex).toBe(a);
  });

  it('offers the Farmstead and the ground brushes, not the Land view; a city with no plots (the practice town) none of them', () => {
    const shown = (key: string): boolean => { const i = toolbarItems().find((q) => q.key === key)!; return i.shown === undefined || i.shown(); };
    const look = (w: World): void => LandPanel.prototype.update.call({ hooks: { getWorld: () => w }, on: false, shown: 'hidden' } as unknown as LandPanel);
    const tools = ['farmstead', 'groundGrass', 'groundScrub', 'groundDesert'];
    look(open());
    expect(landToolsShown()).toBe(true);
    for (const key of tools) expect(shown(key), key).toBe(true);
    expect(shown('landView')).toBe(false);
    look(landWorld(W));
    for (const key of [...tools, 'landView']) expect(shown(key), key).toBe(false);
  });

  it('draws a farmstead, its fields and driveway, redraws the hedge beside them, and undo leaves nothing', () => {
    const w = open(), h = new CommandHistory(w), before = countrysideSignature(w, 2, 0, 16);
    expect(h.run(new PlaceBuildingCommand(15, 15, BUILDING_FARMSTEAD))).toBe(true);
    const t = tilesOf(w);
    expect(t[5 * W + 5]).toBe(C_FIELD);
    expect(t[15 * W + 15]).toBe(C_YARD);
    expect([t[17 * W + 15], t[17 * W + 16]]).toContain(C_DRIVE);
    expect(countrysideSignature(w, 2, 0, 16)).not.toBe(before);   // beside the fields: half of their hedge is on it
    expect(farmsteadAt(w, 15, 15)).toMatchObject({ alive: true, driveway: true, outside: 0 });   // nothing to annex
    h.undo();
    expect(tilesOf(w).every((v) => v === 0)).toBe(true);
  });

  it('paints its ground, for money; kept by a save and put back by undo', () => {
    const w = open(), h = new CommandHistory(w), i = 60 * W + 60, money = w.budget.money;
    expect(h.run(new PaintGroundCommand([i], GROUND_DESERT))).toBe(true);
    expect(w.budget.money).toBeLessThan(money);
    expect(tilesOf(w)[i]).toBe(C_SAND);
    const again = deserialize(serialize(w));
    expect(groundAt(again, i)).toBe(GROUND_DESERT);
    expect(landToBuy(again)).toBe(false);
    h.undo();
    expect(w.budget.money).toBe(money);
    expect(tilesOf(w).every((v) => v === 0)).toBe(true);
  });
});
