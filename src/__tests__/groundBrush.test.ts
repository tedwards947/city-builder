// The Ground brush (commands/PaintGroundCommand.ts; owner 2026-12-15): Grass, Scrub or Desert on the city's own
// land, whole 4 × 4 patches, for money, with undo. Looks only.

import { describe, it, expect } from 'vitest';
import { World } from '../sim/World';
import { BALANCE } from '../data/balance';
import { BUILDING_FARMSTEAD, ROAD_STREET, TERRAIN_WATER } from '../sim/constants';
import type { AnnexState } from '../sim/annex';
import { groundQuote, groundAt, GROUND_NONE, GROUND_FARMLAND, GROUND_GRASS, GROUND_SCRUB, GROUND_DESERT } from '../sim/countryside';
import { farmStatus } from '../sim/farmland';
import { CommandHistory } from '../commands/CommandHistory';
import { PaintGroundCommand } from '../commands/PaintGroundCommand';
import { groundForTool, isLandscapeTool } from '../input/InputController';
import { serialize, deserialize } from '../persistence/Serializer';
import { landWorld } from './pcTestWorld';

const W = 64, P = BALANCE.annex.ground.paint;
/** Open land, the west half owned (plot 0), the east not (plot 1); ground: desert west of x = 16, grass to x = 48, scrub beyond; a pond at (20–23, 20–23). */
function world(): World {
  const w = landWorld(W);
  const plotOf = new Int16Array(16 * 16), ground = new Uint8Array(16 * 16);
  for (let q = 0; q < 256; q++) { const px = q % 16; plotOf[q] = px < 8 ? 0 : 1; ground[q] = px < 4 ? GROUND_DESERT : px < 12 ? GROUND_GRASS : GROUND_SCRUB; }
  for (let y = 20; y < 24; y++) for (let x = 20; x < 24; x++) w.layers.terrain[y * W + x] = TERRAIN_WATER;
  ground[5 * 16 + 5] = GROUND_NONE;
  const a: AnnexState = { size: 4, cols: 16, rows: 16, plotOf, count: 2, owned: Uint8Array.of(1, 0), ground, farmsteads: [], version: 1 };
  w.annex = a;
  w.budget.money = 100000;
  return w;
}
const at = (x: number, y: number) => y * W + x;

describe('the Ground brush', () => {
  it('paints the whole 4 × 4 patch under each tile of the stroke, once', () => {
    const w = world(), h = new CommandHistory(w), a = w.annex!;
    expect(h.run(new PaintGroundCommand([at(1, 1), at(2, 2), at(5, 1)], GROUND_GRASS))).toBe(true);
    expect([a.ground[0], a.ground[1], a.ground[2]]).toEqual([GROUND_GRASS, GROUND_GRASS, GROUND_DESERT]);
    for (let y = 0; y < 4; y++) for (let x = 0; x < 8; x++) expect(groundAt(w, at(x, y))).toBe(GROUND_NONE);   // owned grass shows nothing of its own
    expect(groundAt(w, at(9, 1))).toBe(GROUND_DESERT);
  });

  it('costs by the dry tile: greener costs that ground\'s price, drier the cheap price; nothing if it would change nothing', () => {
    const w = world();
    expect(groundQuote(w, [at(1, 1)], GROUND_GRASS)).toEqual({ patches: [0], tiles: 16, cost: 16 * P.grass, affordable: true });
    expect(groundQuote(w, [at(1, 1)], GROUND_SCRUB).cost).toBe(16 * P.scrub);
    expect(groundQuote(w, [at(1, 1)], GROUND_DESERT)).toEqual({ patches: [], tiles: 0, cost: 0, affordable: true });   // desert already
    expect(groundQuote(w, [at(17, 1)], GROUND_DESERT).cost).toBe(16 * P.drier);
    expect(groundQuote(w, [at(17, 1)], GROUND_SCRUB).cost).toBe(16 * P.drier);
    expect(groundQuote(w, [at(21, 21)], GROUND_DESERT).patches).toEqual([]);          // a patch that is all water has no ground
    w.layers.terrain[at(17, 1)] = TERRAIN_WATER;
    expect(groundQuote(w, [at(17, 1)], GROUND_DESERT)).toMatchObject({ tiles: 15, cost: 15 * P.drier });   // water in a patch is not paid for
    const h = new CommandHistory(w), money = w.budget.money;
    expect(h.run(new PaintGroundCommand([at(1, 1), at(5, 5)], GROUND_GRASS))).toBe(true);
    expect(w.budget.money).toBe(money - 2 * 16 * P.grass);
    const again = new PaintGroundCommand([at(1, 1)], GROUND_GRASS);
    expect(again.execute(w)).toBe(false);
    expect(again.failReason ?? null).toBeNull();
  });

  it('is for the city\'s own land only, and is refused when the money is short', () => {
    const w = world();
    const off = new PaintGroundCommand([at(40, 5)], GROUND_DESERT);
    expect(off.execute(w)).toBe(false);
    expect(off.failReason).toBe('unowned');
    // A stroke over the border paints the owned side only.
    const over = new PaintGroundCommand([at(30, 5), at(33, 5)], GROUND_DESERT);
    expect(over.execute(w)).toBe(true);
    expect([w.annex!.ground[1 * 16 + 7], w.annex!.ground[1 * 16 + 8]]).toEqual([GROUND_DESERT, GROUND_GRASS]);
    w.budget.money = 10;
    const poor = new PaintGroundCommand([at(1, 1)], GROUND_GRASS);
    expect(poor.execute(w)).toBe(false);
    expect(poor.failReason).toBe('funds');
    const plain = landWorld(W);                                       // no land to buy: no ground to paint
    expect(new PaintGroundCommand([at(1, 1)], GROUND_GRASS).execute(plain)).toBe(false);
  });

  it('undo puts the ground and the money back; the change is saved', () => {
    const w = world(), h = new CommandHistory(w), a = w.annex!, before = [...a.ground], money = w.budget.money, version = a.version;
    expect(h.run(new PaintGroundCommand([at(1, 1), at(17, 9), at(25, 30)], GROUND_SCRUB))).toBe(true);
    expect(a.version).toBeGreaterThan(version);
    expect([...deserialize(serialize(w)).annex!.ground]).toEqual([...a.ground]);
    expect(h.undo()).toBeNull();
    expect([...a.ground]).toEqual(before);
    expect(w.budget.money).toBe(money);
    h.redo();
    expect(a.ground[0]).toBe(GROUND_SCRUB);
  });

  it('is looks only: a farmstead\'s fields are the same on desert as on grass', () => {
    const w = world(), h = new CommandHistory(w);
    w.annex!.ground.fill(GROUND_FARMLAND);
    expect(w.placeBuilding(15, 15, BUILDING_FARMSTEAD)).toBe(true);
    w.setRoad(17, 16, ROAD_STREET);
    const fields = farmStatus(w).tiles, alive = farmStatus(w).alive;
    const all: number[] = [];
    for (let y = 0; y < 32; y += 4) for (let x = 0; x < 32; x += 4) all.push(at(x, y));
    expect(h.run(new PaintGroundCommand(all, GROUND_DESERT))).toBe(true);
    expect([farmStatus(w).tiles, farmStatus(w).alive]).toEqual([fields, alive]);
    expect(fields).toBeGreaterThan(900);
  });

  it('has three brush tools', () => {
    expect([groundForTool('groundGrass'), groundForTool('groundScrub'), groundForTool('groundDesert'), groundForTool('trees')]).toEqual([GROUND_GRASS, GROUND_SCRUB, GROUND_DESERT, undefined]);
    for (const tool of ['groundGrass', 'groundScrub', 'groundDesert'] as const) expect(isLandscapeTool(tool)).toBe(true);
  });
});
