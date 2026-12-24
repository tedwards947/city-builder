import { describe, it, expect } from 'vitest';
import { World } from '../sim/World';
import { CommandHistory } from '../commands/CommandHistory';
import { BatchCommand } from '../commands/BatchCommand';
import { PaintZoneCommand } from '../commands/PaintZoneCommand';
import { BuildRoadCommand } from '../commands/BuildRoadCommand';
import { landWorld, homes, displacementCost } from './pcTestWorld';
import { ZONE_NONE, ZONE_R, ZONE_C, ROAD_NONE, ROAD_STREET, TERRAIN_WATER } from '../sim/constants';

/** First horizontal run of `len` dry, empty tiles. */
function dryRun(w: World, len: number): { tx: number; ty: number }[] {
  for (let ty = 0; ty < w.grid.height; ty++) {
    for (let tx = 0; tx + len <= w.grid.width; tx++) {
      let ok = true;
      for (let d = 0; d < len && ok; d++) {
        if (w.getTerrain(tx + d, ty) === TERRAIN_WATER) ok = false;
      }
      if (ok) return Array.from({ length: len }, (_, d) => ({ tx: tx + d, ty }));
    }
  }
  throw new Error('no dry run found');
}

describe('CommandHistory batching', () => {
  it('undoes a whole batch as one step and refunds it', () => {
    const w = new World(64, 64, 1);
    const tiles = dryRun(w, 5);
    const h = new CommandHistory(w);
    const before = w.budget.money;

    h.beginBatch();
    for (const t of tiles) h.run(new BuildRoadCommand(t.tx, t.ty, ROAD_STREET));
    h.endBatch();
    for (const t of tiles) expect(w.getRoad(t.tx, t.ty)).toBe(ROAD_STREET);
    expect(w.budget.money).toBeLessThan(before);

    h.undo();
    for (const t of tiles) expect(w.getRoad(t.tx, t.ty)).toBe(ROAD_NONE);
    expect(w.budget.money).toBe(before);
    expect(h.canUndo).toBe(false);
  });

  it('leaves earlier steps intact when a batch is undone', () => {
    const w = new World(64, 64, 1);
    const tiles = dryRun(w, 4);
    const h = new CommandHistory(w);
    h.run(new PaintZoneCommand(tiles[0].tx, tiles[0].ty, ZONE_R));
    h.beginBatch();
    for (const t of tiles.slice(1)) h.run(new PaintZoneCommand(t.tx, t.ty, ZONE_C));
    h.endBatch();

    h.undo();
    expect(w.getZone(tiles[0].tx, tiles[0].ty)).toBe(ZONE_R);
    for (const t of tiles.slice(1)) expect(w.getZone(t.tx, t.ty)).toBe(ZONE_NONE);
    h.undo();
    expect(w.getZone(tiles[0].tx, tiles[0].ty)).toBe(ZONE_NONE);
  });

  it('pushes nothing for an empty batch or a batch of only failed commands', () => {
    const w = new World(64, 64, 1);
    const [t] = dryRun(w, 1);
    const h = new CommandHistory(w);
    h.beginBatch();
    h.endBatch();
    expect(h.canUndo).toBe(false);

    w.budget.money = -1;   // in debt: zoning is refused
    h.beginBatch();
    expect(h.run(new PaintZoneCommand(t.tx, t.ty, ZONE_R))).toBe(false);
    h.endBatch();
    expect(h.canUndo).toBe(false);
  });

  it('cancelBatch reverts the batch and leaves no undo step', () => {
    const w = new World(64, 64, 1);
    const tiles = dryRun(w, 3);
    const h = new CommandHistory(w);
    const before = w.budget.money;
    h.beginBatch();
    for (const t of tiles) h.run(new BuildRoadCommand(t.tx, t.ty, ROAD_STREET));
    h.cancelBatch();
    for (const t of tiles) expect(w.getRoad(t.tx, t.ty)).toBe(ROAD_NONE);
    expect(w.budget.money).toBe(before);
    expect(h.canUndo).toBe(false);
    expect(h.isBatching).toBe(false);
  });

  it('undo during an open batch does nothing; the batch stays open', () => {
    const w = new World(64, 64, 1);
    const tiles = dryRun(w, 3);
    const h = new CommandHistory(w);
    h.beginBatch();
    for (const t of tiles) h.run(new BuildRoadCommand(t.tx, t.ty, ROAD_STREET));
    h.undo();
    for (const t of tiles) expect(w.getRoad(t.tx, t.ty)).toBe(ROAD_STREET);
    expect(h.isBatching).toBe(true);
    h.endBatch();
    h.undo();
    for (const t of tiles) expect(w.getRoad(t.tx, t.ty)).toBe(ROAD_NONE);
  });

  it('BatchCommand undoes members in reverse order', () => {
    const w = new World(64, 64, 1);
    const [t] = dryRun(w, 1);
    // Two commands on the same tile: only reverse-order undo restores the original.
    const a = new PaintZoneCommand(t.tx, t.ty, ZONE_R);
    const b = new PaintZoneCommand(t.tx, t.ty, ZONE_C);
    const batch = new BatchCommand([a, b]);
    expect(batch.execute(w)).toBe(true);
    expect(w.getZone(t.tx, t.ty)).toBe(ZONE_C);
    batch.undo(w);
    expect(w.getZone(t.tx, t.ty)).toBe(ZONE_NONE);
  });
});

describe('CommandHistory redo', () => {
  it('redo re-applies an undone command, and undo reverts it again', () => {
    const w = new World(64, 64, 1);
    const [t] = dryRun(w, 1);
    const h = new CommandHistory(w);
    const before = w.budget.money;
    h.run(new PaintZoneCommand(t.tx, t.ty, ZONE_R));
    const after = w.budget.money;
    h.undo();
    expect(h.canRedo).toBe(true);
    h.redo();
    expect(w.getZone(t.tx, t.ty)).toBe(ZONE_R);
    expect(w.budget.money).toBe(after);
    expect(h.canRedo).toBe(false);
    h.undo();
    expect(w.getZone(t.tx, t.ty)).toBe(ZONE_NONE);
    expect(w.budget.money).toBe(before);
  });

  it('redo re-applies a whole batch', () => {
    const w = new World(64, 64, 1);
    const tiles = dryRun(w, 4);
    const h = new CommandHistory(w);
    h.beginBatch();
    for (const t of tiles) h.run(new BuildRoadCommand(t.tx, t.ty, ROAD_STREET));
    h.endBatch();
    h.undo();
    h.redo();
    for (const t of tiles) expect(w.getRoad(t.tx, t.ty)).toBe(ROAD_STREET);
    h.undo();
    for (const t of tiles) expect(w.getRoad(t.tx, t.ty)).toBe(ROAD_NONE);
  });

  it('a new command clears the redo stack', () => {
    const w = new World(64, 64, 1);
    const tiles = dryRun(w, 2);
    const h = new CommandHistory(w);
    h.run(new PaintZoneCommand(tiles[0].tx, tiles[0].ty, ZONE_R));
    h.undo();
    h.run(new PaintZoneCommand(tiles[1].tx, tiles[1].ty, ZONE_C));
    expect(h.canRedo).toBe(false);
    h.redo();
    expect(w.getZone(tiles[0].tx, tiles[0].ty)).toBe(ZONE_NONE);
  });

  it('redo is a no-op with nothing undone, and drops a step that no longer applies', () => {
    const w = new World(64, 64, 1);
    const [t] = dryRun(w, 1);
    const h = new CommandHistory(w);
    expect(() => h.redo()).not.toThrow();

    h.run(new PaintZoneCommand(t.tx, t.ty, ZONE_R));
    h.undo();
    w.budget.money = -1; // in debt: it no longer applies
    h.redo();
    expect(w.getZone(t.tx, t.ty)).toBe(ZONE_NONE);
    expect(h.canUndo).toBe(false);
    expect(h.canRedo).toBe(false);
  });
});

describe('undo while a stroke is open, and after homes grew', () => {
  it('ignores undo and redo while a batch is open, so the stroke stays one step', () => {
    const w = new World(64, 64, 1);
    const [a, b, c] = dryRun(w, 3);
    const h = new CommandHistory(w);
    h.run(new PaintZoneCommand(a.tx, a.ty, ZONE_R));
    h.beginBatch();
    h.run(new PaintZoneCommand(b.tx, b.ty, ZONE_R));
    h.undo();
    expect(h.isBatching).toBe(true);
    expect(w.layers.zone[w.grid.idx(a.tx, a.ty)]).toBe(ZONE_R);
    h.run(new PaintZoneCommand(c.tx, c.ty, ZONE_R));
    h.endBatch();
    h.undo();
    expect(w.layers.zone[w.grid.idx(b.tx, b.ty)]).toBe(ZONE_NONE);
    expect(w.layers.zone[w.grid.idx(c.tx, c.ty)]).toBe(ZONE_NONE);
    expect(w.layers.zone[w.grid.idx(a.tx, a.ty)]).toBe(ZONE_R);
  });

  it('charges displacement for homes that grew on a zone stroke, and refuses when it cannot pay', () => {
    const w = new World(64, 64, 1);
    const [a] = dryRun(w, 1);
    const i = w.grid.idx(a.tx, a.ty);
    const h = new CommandHistory(w);
    h.run(new PaintZoneCommand(a.tx, a.ty, ZONE_R));
    w.layers.devLevel[i] = 1;   // a home grew
    const pc = w.budget.politicalCapital;
    w.budget.politicalCapital = 0;
    expect(h.undo()).toBe('politicalCapital');
    expect(w.layers.zone[i]).toBe(ZONE_R);
    expect(h.canUndo).toBe(true);
    w.budget.politicalCapital = pc;
    expect(h.undo()).toBeNull();
    expect(w.layers.zone[i]).toBe(ZONE_NONE);
    expect(w.budget.politicalCapital).toBeLessThan(pc);
  });
});

// Audit 2026-12-24: redo re-runs a stroke against today's money and political capital, so part of it can fail.
describe('a stroke that only partly comes back on redo', () => {
  it('undo refunds only the streets the redo built', () => {
    const w = landWorld(32);
    const h = new CommandHistory(w);
    const start = w.budget.money;
    h.beginBatch();
    for (let x = 4; x < 24; x++) h.run(new BuildRoadCommand(x, 10, ROAD_STREET));
    h.endBatch();
    const each = (start - w.budget.money) / 20;
    h.undo();
    expect(w.budget.money).toBe(start);

    w.budget.money = each * 3 + 1;                                   // spent since (a plot, upkeep): three tiles' worth left
    h.redo();
    expect(w.index.roadCount).toBe(3);
    expect(w.budget.money).toBe(1);
    h.undo();
    expect(w.index.roadCount).toBe(0);
    expect(w.budget.money).toBe(each * 3 + 1);                       // not the whole street's price

    w.budget.money = start;                                          // and the stroke is whole again once it can be paid
    h.redo();
    expect(w.index.roadCount).toBe(20);
    h.undo();
    expect(w.budget.money).toBe(start);
    expect(w.index.roadCount).toBe(0);
  });

  it('undo gives back only the political capital the redo charged', () => {
    const w = landWorld(48);
    homes(w, 20, 22, 30, 22, 3);
    w.budget.money = 1e5; w.budget.politicalCapital = 150;
    const h = new CommandHistory(w);
    h.beginBatch();
    for (let x = 20; x <= 30; x++) h.run(new PaintZoneCommand(x, 22, ZONE_C));
    h.endBatch();
    expect(w.budget.politicalCapital).toBeLessThan(150);
    h.undo();
    expect(w.budget.politicalCapital).toBe(150);

    const left = displacementCost(3) * 2.5;                          // spent since (an ordinance, a plot): enough for two homes
    w.budget.politicalCapital = left;
    h.redo();
    expect(w.budget.politicalCapital).toBeLessThan(left);
    expect(w.getZone(30, 22)).toBe(ZONE_R);                          // most of the stroke could not be paid for
    h.undo();
    expect(w.budget.politicalCapital).toBe(left);
    for (let x = 20; x <= 30; x++) { expect(w.getZone(x, 22)).toBe(ZONE_R); expect(w.layers.devLevel[w.grid.idx(x, 22)]).toBe(3); }
  });
});
