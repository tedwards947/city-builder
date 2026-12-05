// A freeway piece's feet make the road beside them draw a junction (render/drawnRoads.ts). The road may be in
// the next chunk, so placing, bulldozing or undoing a piece must mark that chunk for redrawing too (owner,
// 2026-12-05: a bulldozed freeway end left its junction on the highway).

import { describe, it, expect, beforeEach } from 'vitest';
import type { World } from '../sim/World';
import { CommandHistory } from '../commands/CommandHistory';
import { PlaceBuildingCommand } from '../commands/PlaceBuildingCommand';
import { BulldozeCommand } from '../commands/BulldozeCommand';
import { drawnRoadsAround } from '../render/drawnRoads';
import { BUILDING_FREEWAY_END as END, BUILDING_FREEWAY_RAMP as RAMP, ROAD_HIGHWAY, ROAD_NONE } from '../sim/constants';
import { landWorld } from './pcTestWorld';

let w: World;
let history: CommandHistory;
// The highway runs down column 15, the last column of the first chunk (chunks are 16 tiles); the piece stands
// at x = 16, in the next chunk, with its ground end facing west onto the highway.
const ROAD_X = 15, Y = 20;
const roadChunk = () => w.grid.chunkIdOf(ROAD_X, Y);
const junction = () => drawnRoadsAround(w, ROAD_X, Y)[1] !== ROAD_NONE;       // something to the east to join
const redrawn = () => { const hit = w.grid.dirtyChunks.has(roadChunk()); w.grid.dirtyChunks.clear(); return hit; };

beforeEach(() => {
  w = landWorld(48);
  w.connections = [];
  w.budget.money = 10_000_000;
  w.politics.peakPopulation = 1_000_000;                                    // past the freeway unlock
  history = new CommandHistory(w);
  for (let y = 10; y <= 30; y++) w.setRoad(ROAD_X, y, ROAD_HIGHWAY);
  w.grid.dirtyChunks.clear();
  expect(w.grid.chunkIdOf(16, Y)).not.toBe(roadChunk());
  expect(junction()).toBe(false);
});

describe.each([['freeway end', END], ['ramp', RAMP]])('the road beside a %s in the next chunk', (_name, kind) => {
  it('is redrawn when the piece is placed and when it is cleared', () => {
    expect(w.placeBuilding(16, Y, kind, 0)).toBe(true);
    expect(junction()).toBe(true);
    expect(redrawn()).toBe(true);
    expect(w.clearTile(16, Y)).toBe(true);
    expect(junction()).toBe(false);
    expect(redrawn()).toBe(true);
  });

  it('is redrawn when a placement is undone and redone', () => {
    expect(history.run(new PlaceBuildingCommand(16, Y, kind, 0))).toBe(true);
    expect(junction()).toBe(true);
    expect(redrawn()).toBe(true);
    history.undo();
    expect(junction()).toBe(false);
    expect(redrawn()).toBe(true);
    history.redo();
    expect(junction()).toBe(true);
    expect(redrawn()).toBe(true);
  });

  it('is redrawn when the piece is bulldozed and when that is undone', () => {
    expect(w.placeBuilding(16, Y, kind, 0)).toBe(true);
    w.grid.dirtyChunks.clear();
    expect(history.run(new BulldozeCommand(16, Y))).toBe(true);
    expect(junction()).toBe(false);
    expect(redrawn()).toBe(true);
    history.undo();
    expect(junction()).toBe(true);
    expect(redrawn()).toBe(true);
  });
});

it('an ordinary building still marks only its own chunk', () => {
  expect(w.placeBuilding(16, Y, 1, 0)).toBe(true);
  expect(redrawn()).toBe(false);
});
