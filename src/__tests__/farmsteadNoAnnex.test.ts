// Farmsteads in a city with no land to buy (begun before annexing; owner, 2026-12-29): the tool is offered, the fields
// are drawn, and the city looks as it did until one is placed and again once it is gone.
import { describe, it, expect } from 'vitest';
import { BUILDING_FARMSTEAD, ROAD_STREET } from '../sim/constants';
import { farmsteadAt } from '../sim/farmland';
import { CommandHistory } from '../commands/CommandHistory';
import { PlaceBuildingCommand } from '../commands/PlaceBuildingCommand';
import { countryside, countrysideSignature, C_FIELD, C_YARD, C_DRIVE, C_NONE } from '../render/countryside';
import { toolbarItems } from '../ui/Toolbar';
import { landViewShown } from '../ui/LandPanel';
import { serialize, deserialize } from '../persistence/Serializer';
import { landWorld } from './pcTestWorld';

const W = 96, S = 16;
const sig = (w: ReturnType<typeof landWorld>, cx: number, cy: number): number => countrysideSignature(w, cx, cy, S);

describe('a farmstead in a city with no land to buy', () => {
  it('is offered, while the Land view and the ground brushes are not', () => {
    expect(landViewShown()).toBe(false);
    const shown = (key: string) => { const i = toolbarItems().find((q) => q.key === key)!; return i.shown === undefined || i.shown(); };
    expect(shown('farmstead')).toBe(true);
    for (const key of ['landView', 'groundGrass', 'groundScrub', 'groundDesert']) expect(shown(key), key).toBe(false);
  });

  it('draws its fields, yard and driveway, redraws only the chunks near them, and undo leaves nothing', () => {
    const w = landWorld(W);
    expect(w.annex).toBeNull();
    for (let x = 0; x < W; x++) w.setRoad(x, 20, ROAD_STREET);
    expect(countryside(w)).toBeNull();
    expect(sig(w, 0, 0)).toBe(0);
    w.grid.dirtyChunks.clear();
    const h = new CommandHistory(w);
    expect(h.run(new PlaceBuildingCommand(15, 15, BUILDING_FARMSTEAD))).toBe(true);
    const c = countryside(w)!, at = (x: number, y: number) => c.tiles[y * W + x];
    expect(at(5, 5)).toBe(C_FIELD);
    expect(at(15, 15)).toBe(C_YARD);
    expect([at(15, 17), at(16, 17)]).toContain(C_DRIVE);
    expect(at(60, 60)).toBe(C_NONE);
    expect(w.grid.dirtyChunks.size).toBe(w.grid.chunkCols * w.grid.chunkRows);
    expect(sig(w, 0, 0)).not.toBe(0);
    expect(sig(w, 2, 0)).not.toBe(0);   // beside the fields: half of their hedge is on it
    expect(sig(w, 4, 4)).toBe(0);
    // Inspect asks nobody to annex anything.
    expect(farmsteadAt(w, 15, 15)).toMatchObject({ alive: true, driveway: true, outside: 0 });

    const again = deserialize(serialize(w));
    expect(again.annex).toBeNull();
    expect([...countryside(again)!.tiles]).toEqual([...c.tiles]);

    w.grid.dirtyChunks.clear();
    h.undo();
    expect(countryside(w)).toBeNull();
    expect(w.grid.dirtyChunks.size).toBe(w.grid.chunkCols * w.grid.chunkRows);
    expect(sig(w, 0, 0)).toBe(0);
  });
});
