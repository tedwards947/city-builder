// After an edit the countryside's drawing is worked out again only round what changed (render/countryside.ts). It must
// be what a build from nothing gives, and every chunk that would now be drawn differently must be asked to look again.
import { describe, it, expect, afterEach } from 'vitest';
import { World } from '../sim/World';
import { BALANCE } from '../data/balance';
import { BUILDING_FARMSTEAD, BUILDING_PARK, ROAD_STREET, ROAD_AVENUE, ZONE_R, ZONE_C } from '../sim/constants';
import { startAnnex, ownWholeMap, buyPlot } from '../sim/annex';
import { GROUND_DESERT, GROUND_GRASS, GROUND_SCRUB } from '../sim/countryside';
import { mulberry32 } from '../sim/rng';
import { CommandHistory } from '../commands/CommandHistory';
import { BuildRoadCommand } from '../commands/BuildRoadCommand';
import { PaintZoneCommand } from '../commands/PaintZoneCommand';
import { PlaceBuildingCommand } from '../commands/PlaceBuildingCommand';
import { BulldozeCommand } from '../commands/BulldozeCommand';
import { PlantTreesCommand } from '../commands/TreeCommands';
import { EditWaterCommand } from '../commands/EditWaterCommand';
import { PaintGroundCommand } from '../commands/PaintGroundCommand';
import { countryside, countrysideSignature } from '../render/countryside';
import { landWorld } from './pcTestWorld';

const N = 128, CHUNK = 16;
/** A build from nothing: the memo is kept by world, so a stand-in for the same world has none. */
const fresh = (w: World): ReturnType<typeof countryside> => countryside(Object.create(w) as World);
const signatures = (w: World): number[] => Array.from({ length: w.grid.chunkCols * w.grid.chunkRows }, (_, id) => countrysideSignature(w, id % w.grid.chunkCols, Math.floor(id / w.grid.chunkCols), CHUNK));

/** Random edits by the game's own tools, each compared with a build from nothing. Returns how many changed the drawing. */
function play(w: World, seed: number, edits: number): number {
  const rng = mulberry32(seed), pick = (n: number): number => Math.floor(rng() * n), h = new CommandHistory(w);
  let changed = 0;
  countryside(w);
  for (let k = 0; k < edits; k++) {
    w.budget.money = 1e9; w.budget.politicalCapital = 1e6;
    const x = pick(N - 8), y = pick(N - 8), i = y * N + x, brush = [i, i + 1, i + N, i + N + 1, i + 2, i + 3];
    const before = signatures(w), version = w.annex!.version, old = [...countryside(w)!.tiles];
    w.grid.clearDirty();
    switch (pick(12)) {
      case 0: case 1: { const along = rng() < 0.5; h.beginBatch(); for (let q = 0; q < 8; q++) h.run(new BuildRoadCommand(x + (along ? q : 0), y + (along ? 0 : q), rng() < 0.8 ? ROAD_STREET : ROAD_AVENUE)); h.endBatch(); break; }
      case 2: h.run(new PaintZoneCommand(x, y, rng() < 0.5 ? ZONE_R : ZONE_C)); break;
      case 3: case 4: h.run(new PlaceBuildingCommand(x, y, BUILDING_FARMSTEAD)); break;
      case 5: { const b = w.buildings.length > 0 ? w.buildings[pick(w.buildings.length)] : { tx: x, ty: y }; h.run(new BulldozeCommand(b.tx, b.ty)); break; }
      case 6: h.run(new PlantTreesCommand(brush, 1)); break;
      case 7: h.run(new EditWaterCommand(brush, rng() < 0.6)); break;
      case 8: h.run(new PaintGroundCommand(brush, [GROUND_DESERT, GROUND_SCRUB, GROUND_GRASS][pick(3)] as typeof GROUND_GRASS)); break;
      case 9: h.undo(); break;
      case 10: h.run(new PlaceBuildingCommand(x, y, BUILDING_PARK)); break;
      default: if (rng() < 0.2) buyPlot(w, pick(w.annex!.count)); else { w.startDay = (w.startDay + 30) % 360; h.run(new BulldozeCommand(x, y)); }
    }
    const now = countryside(w)!, all = fresh(w)!;
    for (const part of ['tiles', 'roles', 'kinds'] as const) expect(now[part].every((v, q) => v === all[part][q]), `${part} after edit ${k}`).toBe(true);
    expect(now.steads, `steads after edit ${k}`).toEqual(all.steads);
    expect(now.season).toBe(all.season);
    const differs = now.tiles.some((v, q) => v !== old[q]);
    if (differs) changed++;
    // Land bought or ground painted is in every chunk's signature: they all look again if anything changed, and need not if nothing did.
    if (w.annex!.version !== version) { if (differs) expect(w.grid.dirtyChunks.size, `edit ${k}`).toBe(before.length); continue; }
    signatures(w).forEach((s, id) => { if (s !== before[id]) expect(w.grid.dirtyChunks.has(id), `chunk ${id} after edit ${k}`).toBe(true); });
  }
  return changed;
}

describe('the countryside after an edit', () => {
  afterEach(() => { Object.assign(BALANCE.annex, { enabled: false }); });

  it('RULE: is what a build from nothing gives, in a city with land to buy', { timeout: 120000 }, () => {
    Object.assign(BALANCE.annex, { enabled: true });
    for (const land of ['farmland', 'dry'] as const) {
      const w = new World(N, N, 11, { waterAmount: 'low', vegAmount: 'low', countryside: land });
      startAnnex(w);
      for (let p = 0; p < w.annex!.count; p += 2) w.annex!.owned[p] = 1;   // some of it owned, so the tools have room
      w.annex!.version++;
      expect(play(w, 5, 150)).toBeGreaterThan(25);
    }
  });

  it('RULE: the same in a city that owns the whole map', { timeout: 120000 }, () => {
    const w = landWorld(N);
    ownWholeMap(w);
    expect(play(w, 9, 200)).toBeGreaterThan(50);
  });

  it('asks for nothing when an edit changes none of it, and has every chunk look again when one does', () => {
    const w = landWorld(N), h = new CommandHistory(w);
    w.budget.money = 1e6;
    ownWholeMap(w);
    h.run(new PlaceBuildingCommand(15, 15, BUILDING_FARMSTEAD));
    h.run(new PaintGroundCommand([100 * N + 100], GROUND_DESERT));
    const c = countryside(w);
    w.grid.clearDirty();
    h.run(new BuildRoadCommand(60, 60, ROAD_STREET));
    expect(countryside(w)).toBe(c);   // nothing of it changed: not even a new object
    expect(w.grid.dirtyChunks.size).toBe(1);
    h.run(new BuildRoadCommand(101, 101, ROAD_STREET));
    expect(countryside(w)).not.toBe(c);
    expect(w.grid.dirtyChunks.size).toBe(w.grid.chunkCols * w.grid.chunkRows);
  });
});
