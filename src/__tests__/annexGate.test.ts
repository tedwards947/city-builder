// Annexing, part 2 (sim/annex.ts, commands/owned.ts): no command changes land the city does not own; roads there
// cost no upkeep; a new game gets a highway laid from the edge to its start.

import './pcOffBaseline';
import { describe, it, expect, beforeEach, afterEach } from 'vitest';
import { World } from '../sim/World';
import { BALANCE } from '../data/balance';
import {
  BUILDING_POLICE, BUILDING_POLICE_HQ, RAIL_GROUND, RAIL_SUBWAY, ROAD_HIGHWAY, ROAD_NONE, ROAD_STREET, TERRAIN_WATER, VEG_NONE, VEG_TREE_1, ZONE_NONE, ZONE_R,
} from '../sim/constants';
import { LINK_S } from '../sim/rail';
import type { AnnexState } from '../sim/annex';
import { startAnnex, tileOwned, layEdgeHighway } from '../sim/annex';
import { isJoined } from '../sim/connections';
import { EconomySystem } from '../sim/systems/EconomySystem';
import type { Command } from '../commands/Command';
import { PaintZoneCommand } from '../commands/PaintZoneCommand';
import { BuildRoadCommand } from '../commands/BuildRoadCommand';
import { BulldozeCommand } from '../commands/BulldozeCommand';
import { PlaceBuildingCommand } from '../commands/PlaceBuildingCommand';
import { BuildTrackCommand, RemoveSubwayCommand } from '../commands/BuildTrackCommand';
import { BuildFreewayCommand, RemoveFreewayCommand } from '../commands/BuildFreewayCommand';
import { EditWaterCommand } from '../commands/EditWaterCommand';
import { PlantTreesCommand, ClearTreesCommand } from '../commands/TreeCommands';
import { landWorld } from './pcTestWorld';

const shipped = { ...BALANCE.annex };
afterEach(() => { Object.assign(BALANCE.annex, shipped); });

let w: World;
const idx = (x: number, y: number) => w.grid.idx(x, y);

/** A 64 × 64 land map in two plots: the west half (x < 32) owned, the east half not. */
function halves(): void {
  w = landWorld(64);
  w.connections = [];
  w.budget.money = 1_000_000;
  w.politics.peakPopulation = 1_000_000;   // freeways unlocked
  const plotOf = new Int16Array(16 * 16);
  for (let q = 0; q < plotOf.length; q++) plotOf[q] = q % 16 < 8 ? 0 : 1;
  const a: AnnexState = { size: 4, cols: 16, rows: 16, plotOf, count: 2, owned: Uint8Array.of(1, 0), ground: new Uint8Array(16 * 16), farmsteads: [], version: 1 };
  w.annex = a;
}
beforeEach(halves);

/** The command is refused as unowned, and takes no money. */
function refused(cmd: Command): void {
  const money = w.budget.money;
  expect(cmd.execute(w)).toBe(false);
  expect(cmd.failReason).toBe('unowned');
  expect(w.budget.money).toBe(money);
}

describe('land the city does not own', () => {
  it('takes no zone, road, building, track or freeway, and none on the owned side is refused', () => {
    expect(tileOwned(w, idx(31, 10))).toBe(true);
    expect(tileOwned(w, idx(32, 10))).toBe(false);

    refused(new PaintZoneCommand(40, 10, ZONE_R));
    expect(w.layers.zone[idx(40, 10)]).toBe(ZONE_NONE);
    refused(new BuildRoadCommand(40, 12, ROAD_STREET));
    expect(w.layers.roadClass[idx(40, 12)]).toBe(ROAD_NONE);
    refused(new PlaceBuildingCommand(40, 14, BUILDING_POLICE));
    refused(new BuildTrackCommand(40, 16, RAIL_GROUND));
    refused(new BuildTrackCommand(40, 16, RAIL_SUBWAY));
    expect(w.layers.rail[idx(40, 16)]).toBe(0);
    refused(new BuildFreewayCommand(40, 20, { kind: 'pair', side: LINK_S }));
    expect(w.layers.freeway[idx(40, 20)]).toBe(0);

    for (const cmd of [
      new PaintZoneCommand(20, 10, ZONE_R), new BuildRoadCommand(20, 12, ROAD_STREET), new PlaceBuildingCommand(20, 13, BUILDING_POLICE),
      new BuildTrackCommand(20, 16, RAIL_GROUND), new BuildFreewayCommand(20, 20, { kind: 'pair', side: LINK_S }),
    ]) { expect(cmd.execute(w)).toBe(true); expect(cmd.failReason).toBeNull(); }
  });

  it('a building or a freeway pair that would straddle the border is refused whole', () => {
    for (let x = 20; x <= 31; x++) expect(w.setRoad(x, 12, ROAD_STREET)).toBe(true);
    // A Police Headquarters is 4 × 4: anchored at x = 30 its east half is over the border.
    refused(new PlaceBuildingCommand(30, 13, BUILDING_POLICE_HQ));
    // A pair lying east-west across the border (lead at x = 31, its partner at x = 32).
    refused(new BuildFreewayCommand(31, 40, { kind: 'pair', side: 2 }));
    expect(w.layers.freeway[idx(31, 40)]).toBe(0);
  });

  it('keeps what stands on it: no bulldozing, no removing a freeway or a subway', () => {
    // Things that were there before (as the highway from the edge is): placed straight on the map.
    expect(w.setRoad(40, 12, ROAD_HIGHWAY)).toBe(true);
    expect(w.layTrack(40, 16, RAIL_SUBWAY)).toBe(true);
    expect(w.layFreeway(40, 20, { kind: 'pair', side: LINK_S })).toBe(true);
    refused(new BulldozeCommand(40, 12));
    expect(w.layers.roadClass[idx(40, 12)]).toBe(ROAD_HIGHWAY);
    refused(new RemoveSubwayCommand(40, 16));
    expect(w.layers.rail[idx(40, 16)] & RAIL_SUBWAY).toBe(RAIL_SUBWAY);
    refused(new RemoveFreewayCommand(40, 20));
    refused(new BulldozeCommand(40, 20));                          // the bulldozer on a bare tile under a deck takes the deck
    expect(w.layers.freeway[idx(40, 20)]).not.toBe(0);
    // Once the plot is bought it is the city's to clear.
    w.annex!.owned[1] = 1; w.annex!.version++;
    expect(new BulldozeCommand(40, 12).execute(w)).toBe(true);
    expect(w.layers.roadClass[idx(40, 12)]).toBe(ROAD_NONE);
    expect(new RemoveFreewayCommand(40, 20).execute(w)).toBe(true);
  });

  it('a brush stroke over the border works on the owned tiles only; one wholly outside is refused', () => {
    const row = [29, 30, 31, 32, 33, 34].map((x) => idx(x, 50));
    const plant = new PlantTreesCommand(row, VEG_TREE_1);
    expect(plant.execute(w)).toBe(true);
    expect(row.map((i) => w.layers.vegetation[i])).toEqual([VEG_TREE_1, VEG_TREE_1, VEG_TREE_1, VEG_NONE, VEG_NONE, VEG_NONE]);
    refused(new PlantTreesCommand(row.slice(3), VEG_TREE_1));
    for (const i of row) w.layers.vegetation[i] = VEG_TREE_1;
    expect(new ClearTreesCommand(row).execute(w)).toBe(true);
    expect(row.map((i) => w.layers.vegetation[i])).toEqual([VEG_NONE, VEG_NONE, VEG_NONE, VEG_TREE_1, VEG_TREE_1, VEG_TREE_1]);
    refused(new ClearTreesCommand(row.slice(3)));

    const wet = [29, 30, 31, 32, 33, 34].map((x) => idx(x, 56));
    expect(new EditWaterCommand(wet, true).execute(w)).toBe(true);
    expect(wet.map((i) => w.layers.terrain[i] === TERRAIN_WATER)).toEqual([true, true, true, false, false, false]);
    refused(new EditWaterCommand(wet.slice(3), true));
  });

  it('with the whole map owned nothing is ever refused as unowned', () => {
    w.annex = null;
    const cmd = new BuildRoadCommand(40, 12, ROAD_STREET);
    expect(cmd.execute(w)).toBe(true);
    expect(new PaintZoneCommand(40, 13, ZONE_R).execute(w)).toBe(true);
  });

  it('roads on it cost no upkeep', () => {
    const expensesWith = (x: number): number => {
      halves();
      for (let y = 10; y < 30; y++) expect(w.setRoad(x, y, ROAD_HIGHWAY)).toBe(true);
      w.pinIndex();
      try { new EconomySystem().update(w); } finally { w.unpinIndex(); }
      return w.budget.expenses;
    };
    const owned = expensesWith(20), unowned = expensesWith(40);
    expect(unowned).toBe(0);
    expect(owned).toBeCloseTo(20 * BALANCE.roadClasses[ROAD_HIGHWAY].maintenance);
  });
});

describe('the highway from the edge', () => {
  it('is laid on a new game from the highway point to the start, joined from day one, and stays until its land is bought', () => {
    Object.assign(BALANCE.annex, { enabled: true });
    for (const [size, seed, mapType] of [[128, 7, 'classic'], [256, 3, 'classic'], [256, 5, 'coastal'], [256, 9, 'lakes'], [512, 2, 'river']] as const) {
      const g = new World(size, size, seed, { mapType });
      const money = g.budget.money;
      startAnnex(g);
      const point = g.connections.find((c) => c.kind === 'highway')!;
      const road = g.layers.roadClass, tiles: number[] = [];
      for (let i = 0; i < road.length; i++) if (road[i] === ROAD_HIGHWAY) tiles.push(i);
      expect(tiles).toContain(point.tile);
      expect(isJoined(g, point)).toBe(true);
      expect(g.budget.money).toBe(money);                          // free
      // One line from the point: every tile but the two ends has exactly two highway neighbours, and the far end is on owned dry land.
      const near = (i: number) => [i - size, i + size, i % size > 0 ? i - 1 : -1, i % size < size - 1 ? i + 1 : -1].filter((j) => j >= 0 && j < road.length && road[j] === ROAD_HIGHWAY);
      const ends = tiles.filter((i) => near(i).length === 1);
      if (tiles.length > 1) {
        expect(ends.length).toBe(2);
        expect(ends).toContain(point.tile);
        for (const i of tiles) expect(near(i).length).toBeLessThanOrEqual(2);
        const far = ends.find((i) => i !== point.tile)!;
        expect(tileOwned(g, far)).toBe(true);
        expect(g.layers.terrain[far]).not.toBe(TERRAIN_WATER);
        // It stops as it arrives: only its last tile is on owned land (unless the point itself is).
        expect(tiles.filter((i) => tileOwned(g, i)).length).toBeLessThanOrEqual(tileOwned(g, point.tile) ? tiles.length : 1);
      }
      // Mostly straight.
      let turns = 0;
      for (const i of tiles) { const nb = near(i); if (nb.length === 2 && Math.abs(nb[0] - i) !== Math.abs(nb[1] - i)) turns++; }
      expect(turns).toBeLessThanOrEqual(6);
      // Nothing else was built.
      expect(g.buildings.length).toBe(0);
      const unowned = tiles.find((i) => !tileOwned(g, i));
      if (unowned !== undefined) {
        const cmd = new BulldozeCommand(unowned % size, (unowned / size) | 0);
        expect(cmd.execute(g)).toBe(false);
        expect(cmd.failReason).toBe('unowned');
      }
      // Laying it again changes nothing.
      const before = tiles.length;
      layEdgeHighway(g);
      let after = 0;
      for (let i = 0; i < road.length; i++) if (road[i] === ROAD_HIGHWAY) after++;
      expect(after).toBe(before);
    }
  });
});
