// Undo and political capital (audit 2026-12-24): undo must not be a cheaper bulldozer, and must not leave part of a building.
import { describe, it, expect } from 'vitest';
import { landWorld, homes, displacementCost } from './pcTestWorld';
import { CommandHistory } from '../commands/CommandHistory';
import { BuildRoadCommand } from '../commands/BuildRoadCommand';
import { PaintZoneCommand } from '../commands/PaintZoneCommand';
import { mergeLot } from '../sim/lots';
import { pcQuote } from '../sim/politics';
import { ZONE_R, ZONE_NONE, ROAD_NONE, ROAD_STREET, ROAD_AVENUE } from '../sim/constants';

const W = 48;
function street(h: CommandHistory, x0: number, x1: number, y: number): void {
  h.beginBatch();
  for (let x = x0; x <= x1; x++) h.run(new BuildRoadCommand(x, y));
  h.endBatch();
}

describe('undoing a street', () => {
  it('is free at once, and beside homes that were there before it', () => {
    const w = landWorld(W); w.budget.money = 1e6; w.budget.politicalCapital = 100;
    homes(w, 5, 9, 14, 9, 3);                                       // homes with no road yet
    const h = new CommandHistory(w);
    street(h, 5, 14, 10);
    expect(h.undo()).toBeNull();
    expect(w.budget.politicalCapital).toBe(100);
    expect(w.budget.money).toBe(1e6);
    expect(w.index.roadCount).toBe(0);
  });

  it('charges for the homes that came to depend on it, as bulldozing it would', () => {
    const w = landWorld(W); w.budget.money = 1e6; w.budget.politicalCapital = 1000;
    const h = new CommandHistory(w);
    street(h, 5, 14, 10);
    homes(w, 5, 9, 14, 9, 3);                                       // ten homes move in, each with only the tile below it
    const one = pcQuote(w, { type: 'bulldoze', tx: 8, ty: 10 }).cost;
    expect(one).toBeGreaterThan(0);
    expect(h.undo()).toBeNull();
    expect(w.budget.politicalCapital).toBeCloseTo(1000 - 10 * displacementCost(3), 6);
    expect(w.index.roadCount).toBe(0);
    expect(w.layers.devLevel[w.grid.idx(8, 9)]).toBe(3);            // the homes stand, without a road, as after a bulldozer
  });

  it('is refused when the city cannot pay for it', () => {
    const w = landWorld(W); w.budget.money = 1e6; w.budget.politicalCapital = 100;
    const h = new CommandHistory(w);
    street(h, 5, 14, 10);
    homes(w, 5, 9, 14, 9, 3);
    w.budget.politicalCapital = displacementCost(3) * 2;
    expect(h.undo()).toBe('politicalCapital');
    expect(w.index.roadCount).toBe(10);
    expect(w.budget.politicalCapital).toBe(displacementCost(3) * 2);
  });

  it('counts a home once when two tiles of the stroke serve it, and not at all when another road does', () => {
    const w = landWorld(W); w.budget.money = 1e6; w.budget.politicalCapital = 1000;
    const h = new CommandHistory(w);
    w.setRoad(20, 12, ROAD_STREET);                                 // an older street
    h.beginBatch();
    for (const [x, y] of [[5, 10], [6, 10], [6, 9], [20, 10]]) h.run(new BuildRoadCommand(x, y));
    h.endBatch();
    homes(w, 5, 9, 5, 9, 3);                                        // beside (5, 10) and (6, 9): both in the stroke
    homes(w, 20, 11, 20, 11, 3);                                    // between the stroke's (20, 10) and the older street
    expect(h.undo()).toBeNull();
    expect(w.budget.politicalCapital).toBeCloseTo(1000 - displacementCost(3), 6);
  });

  it('an upgrade taken back costs nothing: the street is still there', () => {
    const w = landWorld(W); w.budget.money = 1e6; w.budget.politicalCapital = 100;
    const h = new CommandHistory(w);
    w.setRoad(8, 10, ROAD_STREET);
    h.run(new BuildRoadCommand(8, 10, ROAD_AVENUE));
    homes(w, 8, 9, 8, 9, 3);
    expect(h.undo()).toBeNull();
    expect(w.budget.politicalCapital).toBe(100);
    expect(w.getRoad(8, 10)).toBe(ROAD_STREET);
  });
});

describe('undoing a zone after its lot merged', () => {
  const SQUARE = [[5, 5], [6, 5], [5, 6], [6, 6]] as const;
  function merged(pc: number): { w: ReturnType<typeof landWorld>; h: CommandHistory } {
    const w = landWorld(W); w.budget.money = 1e6; w.budget.politicalCapital = pc;
    const h = new CommandHistory(w);
    for (const [x, y] of SQUARE) h.run(new PaintZoneCommand(x, y, ZONE_R));   // four steps, one a tile
    for (const [x, y] of SQUARE) w.layers.devLevel[w.grid.idx(x, y)] = 3;
    expect(mergeLot(w, 5, 5, true)).toBe(true);
    return { w, h };
  }

  it('takes the whole building down, never a part of it, and charges for all of it once', () => {
    const { w, h } = merged(1000);
    const whole = pcQuote(w, { type: 'bulldoze', tx: 6, ty: 6 }).cost;   // what a bulldozer on any of its tiles costs
    expect(whole).toBeGreaterThan(0);
    expect(h.undo()).toBeNull();
    for (const [x, y] of SQUARE) {
      const i = w.grid.idx(x, y);
      expect(w.layers.lot[i]).toBe(0);
      expect(w.layers.devLevel[i]).toBe(0);
      expect(w.lotTilesAt(i).length).toBe(0);
    }
    expect(w.getZone(6, 6)).toBe(ZONE_NONE);                        // the step undone
    expect(w.getZone(5, 5)).toBe(ZONE_R);                           // the others: empty lots, still zoned
    expect(w.budget.politicalCapital).toBeCloseTo(1000 - whole, 6);
    const after = w.budget.politicalCapital;
    for (let k = 0; k < 3; k++) expect(h.undo()).toBeNull();        // the rest is empty land: free
    expect(w.budget.politicalCapital).toBe(after);
    for (const [x, y] of SQUARE) expect(w.getZone(x, y)).toBe(ZONE_NONE);
    expect(w.getRoad(5, 5)).toBe(ROAD_NONE);
  });

  it('a stroke over all four counts the building once', () => {
    const w = landWorld(W); w.budget.money = 1e6; w.budget.politicalCapital = 1000;
    const h = new CommandHistory(w);
    h.beginBatch(); for (const [x, y] of SQUARE) h.run(new PaintZoneCommand(x, y, ZONE_R)); h.endBatch();
    for (const [x, y] of SQUARE) w.layers.devLevel[w.grid.idx(x, y)] = 3;
    expect(mergeLot(w, 5, 5, true)).toBe(true);
    const before = w.budget.politicalCapital;
    expect(h.undo()).toBeNull();
    const stroke = before - w.budget.politicalCapital;
    const { w: w2, h: h2 } = merged(1000);
    h2.undo();
    expect(stroke).toBeCloseTo(1000 - w2.budget.politicalCapital, 6);
    for (const [x, y] of SQUARE) expect(w.getZone(x, y)).toBe(ZONE_NONE);
  });

  it('is refused whole when the city cannot pay', () => {
    const { w, h } = merged(1);
    expect(h.undo()).toBe('politicalCapital');
    for (const [x, y] of SQUARE) expect(w.layers.lot[w.grid.idx(x, y)]).not.toBe(0);
  });
});
