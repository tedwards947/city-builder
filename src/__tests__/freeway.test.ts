// Freeways phase 1 (FREEWAY_DESIGN.md): the freeway layer, where it may go, laying, joining,
// removing, cost, the commands and the save field (sim/freeway.ts). Nothing routes on it yet.

import { describe, it, expect, beforeEach } from 'vitest';
import type { World } from '../sim/World';
import { BALANCE } from '../data/balance';
import {
  BUILDING_PARK, BUILDING_STATION_ELEVATED, RAIL_ELEVATED, RAIL_GROUND, RAIL_SUBWAY, ROAD_HIGHWAY, ROAD_STREET,
  TERRAIN_WATER, VEG_NONE, ZONE_NONE, ZONE_R,
} from '../sim/constants';
import { LINK_E, LINK_N, LINK_S, LINK_W, trackBlocker } from '../sim/rail';
import {
  canLinkFreeway, freewayBlocker, freewayBuildCost, freewayLinks, freewayMaintenance, freewayShapeBlocker, freewaySide,
  freewayUnit, hasFreeway, isFreewayCorner, isFreewayLead, type FreewayShape,
} from '../sim/freeway';
import { BuildFreewayCommand, RemoveFreewayCommand } from '../commands/BuildFreewayCommand';
import { BulldozeCommand } from '../commands/BulldozeCommand';
import { BuildRoadCommand } from '../commands/BuildRoadCommand';
import { serialize, deserialize } from '../persistence/Serializer';
import { encodeSaveFile, decodeSaveFile } from '../persistence/SaveFile';
import { canHoldTree } from '../sim/landscaping';
import { EconomySystem } from '../sim/systems/EconomySystem';
import { landWorld } from './pcTestWorld';

const F = BALANCE.freeway;
const SOUTH: FreewayShape = { kind: 'pair', side: LINK_S };
const EAST: FreewayShape = { kind: 'pair', side: LINK_E };
let w: World;
const at = (x: number, y: number) => w.grid.idx(x, y);
const lay = (x: number, y: number, shape: FreewayShape = SOUTH) => expect(w.layFreeway(x, y, shape)).toBe(true);
/** A straight run heading east: leads on row `y`, partners on row `y + 1`, joined end to end. */
function runEast(x0: number, x1: number, y: number): void {
  for (let x = x0; x <= x1; x++) { lay(x, y); if (x > x0) expect(w.linkFreeway(at(x, y), LINK_W)).toBe(true); }
}

beforeEach(() => { w = landWorld(24); w.connections = []; w.budget.money = 1_000_000; w.politics.peakPopulation = 1_000_000; });   // a city that has unlocked freeways

describe('where a freeway may go', () => {
  it('over land, water, any road and ground track; not over a building, a zone or elevated track', () => {
    w.setRoad(5, 5, ROAD_STREET); w.setRoad(6, 5, ROAD_HIGHWAY);
    w.layers.terrain[at(7, 5)] = TERRAIN_WATER;
    w.layTrack(8, 5, RAIL_GROUND);
    w.layTrack(9, 5, RAIL_SUBWAY);
    for (let x = 4; x <= 9; x++) expect(freewayBlocker(w, x, 5), `x ${x}`).toBeNull();
    w.placeBuilding(10, 5, BUILDING_PARK);
    w.setZone(11, 5, ZONE_R);
    w.layTrack(12, 5, RAIL_ELEVATED);
    for (let x = 10; x <= 12; x++) expect(freewayBlocker(w, x, 5), `x ${x}`).toBe('blocked');
    expect(freewayBlocker(w, 24, 5)).toBe('offMap');
    lay(5, 5);
    expect(freewayBlocker(w, 5, 5)).toBe('hasFreeway');
    expect(freewayBlocker(w, 5, 6)).toBe('hasFreeway');
    expect(w.getRoad(5, 5)).toBe(ROAD_STREET);   // the street under it stays
  });

  it('not on an outside connection point', () => {
    w.connections = [{ kind: 'highway', tile: at(0, 8), edge: 3 }];
    expect(freewayBlocker(w, 0, 8)).toBe('blocked');
  });

  it('a pair needs both tiles; a corner all four', () => {
    w.setZone(5, 6, ZONE_R);
    expect(freewayShapeBlocker(w, 5, 5, SOUTH)).toBe('blocked');
    expect(freewayShapeBlocker(w, 5, 5, EAST)).toBeNull();
    expect(freewayShapeBlocker(w, 4, 5, { kind: 'corner', inner: 0, leadInner: true })).toBe('blocked');
    expect(freewayShapeBlocker(w, 23, 5, EAST)).toBe('offMap');
    expect(w.layFreeway(5, 5, SOUTH)).toBe(false);
    expect(hasFreeway(w, at(5, 5))).toBe(false);
  });

  it('what may go under it afterwards: a road and ground track, but no zone, building, tree or elevated rail', () => {
    for (let x = 4; x <= 9; x++) lay(x, 5);
    expect(new BuildRoadCommand(4, 5, ROAD_STREET).execute(w)).toBe(true);
    expect(w.layTrack(5, 5, RAIL_GROUND)).toBe(true);
    expect(w.layTrack(5, 6, RAIL_SUBWAY)).toBe(true);
    expect(w.setZone(6, 5, ZONE_R)).toBe(false);
    expect(w.placeBuilding(7, 5, BUILDING_PARK)).toBe(false);
    expect(canHoldTree(w, at(8, 5))).toBe(false);
    expect(trackBlocker(w, 8, 5, RAIL_ELEVATED)).toBe('blocked');
    expect(w.canPlaceBuilding(8, 5, BUILDING_STATION_ELEVATED)).toBe(false);
    expect(hasFreeway(w, at(4, 5))).toBe(true);   // none of that touched the freeway
  });

  it('laying clears the trees under both tiles', () => {
    w.layers.vegetation[at(5, 5)] = 2; w.layers.vegetation[at(5, 6)] = 3;
    lay(5, 5);
    expect(w.getVegetation(5, 5)).toBe(VEG_NONE);
    expect(w.getVegetation(5, 6)).toBe(VEG_NONE);
  });
});

describe('pairs', () => {
  it('a pair is one lead and one partner that know each other', () => {
    lay(5, 5);
    expect(isFreewayLead(w, at(5, 5))).toBe(true);
    expect(isFreewayLead(w, at(5, 6))).toBe(false);
    expect(hasFreeway(w, at(5, 6))).toBe(true);
    expect(freewaySide(w, at(5, 5))).toBe(LINK_S);
    expect(freewaySide(w, at(5, 6))).toBe(LINK_N);
    expect(freewayUnit(w, at(5, 6))).toEqual([at(5, 5), at(5, 6)]);
    expect(freewayLinks(w, at(5, 5))).toBe(0);
  });

  it('pairs next to each other are not joined until asked; a join links both lines', () => {
    const v = w.freewayVersion;
    lay(5, 5); lay(6, 5);
    expect(freewayLinks(w, at(5, 5))).toBe(0);
    expect(w.linkFreeway(at(6, 6), LINK_W)).toBe(true);   // from any tile of the unit
    expect(freewayLinks(w, at(5, 5))).toBe(LINK_E);
    expect(freewayLinks(w, at(6, 5))).toBe(LINK_W);
    expect(freewayLinks(w, at(5, 6))).toBe(LINK_E);
    expect(freewayLinks(w, at(6, 6))).toBe(LINK_W);
    expect(w.linkFreeway(at(6, 5), LINK_W)).toBe(false);  // already joined
    expect(w.freewayVersion).toBeGreaterThan(v);
  });

  it('two freeways side by side never join, and a lead never joins a partner', () => {
    lay(5, 5); lay(5, 7);                                  // rows 5–6 and 7–8, one above the other
    expect(canLinkFreeway(w, at(5, 6), LINK_S)).toBe(false);
    expect(canLinkFreeway(w, at(5, 5), LINK_S)).toBe(false);
    lay(6, 6, { kind: 'pair', side: LINK_N });             // lead on row 6, beside the first pair's partner
    expect(canLinkFreeway(w, at(5, 5), LINK_E)).toBe(false);
    expect(canLinkFreeway(w, at(5, 5), LINK_W)).toBe(false);  // nothing there
    lay(7, 6, EAST);                                       // a pair lying the other way
    expect(canLinkFreeway(w, at(6, 6), LINK_E)).toBe(false);
  });
});

describe('corners', () => {
  // A run heading east (lead row 5, partner row 6) turns south at the block (8, 5)–(9, 6).
  // The inside of the bend is the south-west quarter, so the lead takes the outside.
  const TURN: FreewayShape = { kind: 'corner', inner: 2, leadInner: false };

  it('a corner block: one inner tile, three outer tiles joined to each other', () => {
    lay(8, 5, TURN);
    expect([at(8, 5), at(9, 5), at(8, 6), at(9, 6)].every((i) => isFreewayCorner(w, i))).toBe(true);
    expect(isFreewayLead(w, at(8, 6))).toBe(false);                       // the inner tile is the partner
    expect(freewayUnit(w, at(8, 6))).toEqual([at(8, 5), at(9, 5), at(9, 6), at(8, 6)]);
    expect(freewayLinks(w, at(8, 5))).toBe(LINK_E);
    expect(freewayLinks(w, at(9, 5))).toBe(LINK_W | LINK_S);
    expect(freewayLinks(w, at(9, 6))).toBe(LINK_N);
    expect(freewayLinks(w, at(8, 6))).toBe(0);
  });

  it('joins a run on each of its two open sides, and on no other', () => {
    runEast(5, 7, 5);
    lay(8, 5, TURN);
    lay(9, 7, { kind: 'pair', side: LINK_W });                            // heading south: lead column 9, partner column 8
    expect(w.linkFreeway(at(8, 5), LINK_W)).toBe(true);
    expect(w.linkFreeway(at(8, 5), LINK_S)).toBe(true);
    expect(freewayLinks(w, at(8, 5))).toBe(LINK_E | LINK_W);              // the lead line: west into the run, east round the bend
    expect(freewayLinks(w, at(9, 6))).toBe(LINK_N | LINK_S);
    expect(freewayLinks(w, at(8, 6))).toBe(LINK_W | LINK_S);              // the partner line turns on the inner tile
    expect(freewayLinks(w, at(8, 7))).toBe(LINK_N);
    lay(10, 5, EAST); lay(8, 3, { kind: 'pair', side: LINK_E });
    expect(canLinkFreeway(w, at(9, 5), LINK_E)).toBe(false);              // the outside of the bend is closed
    expect(canLinkFreeway(w, at(9, 5), LINK_N)).toBe(false);
  });

  it('the lead may take the inside instead, and then joins a run whose lead is on that side', () => {
    lay(8, 5, { kind: 'corner', inner: 2, leadInner: true });
    lay(7, 6, { kind: 'pair', side: LINK_N });                            // lead on row 6
    lay(6, 5, SOUTH);                                                     // lead on row 5: the wrong way round
    expect(isFreewayLead(w, at(8, 6))).toBe(true);
    expect(w.linkFreeway(at(7, 6), LINK_E)).toBe(true);
    expect(freewayLinks(w, at(8, 6))).toBe(LINK_W);
    expect(canLinkFreeway(w, at(6, 5), LINK_E)).toBe(false);
  });

  it('every one of the four turns is a closed outer line of three', () => {
    for (let inner = 0; inner < 4; inner++) {
      const x = 2 + inner * 4;
      lay(x, 12, { kind: 'corner', inner, leadInner: false });
      const tiles = [at(x, 12), at(x + 1, 12), at(x, 13), at(x + 1, 13)];
      const bits = (n: number) => [LINK_N, LINK_E, LINK_S, LINK_W].filter((d) => n & d).length;
      expect(tiles.map((i) => bits(freewayLinks(w, i))).sort(), `inner ${inner}`).toEqual([0, 1, 1, 2]);
      expect(freewayLinks(w, tiles[inner])).toBe(0);
      expect(bits(freewayLinks(w, tiles[3 - inner]))).toBe(2);
    }
  });
});

describe('removing', () => {
  it('takes the partner too, leaves the ground alone, and opens the ends it was joined to', () => {
    w.setRoad(6, 5, ROAD_STREET);
    runEast(5, 7, 5);
    expect(w.removeFreeway(6, 6)).toBe(true);                              // from the partner tile
    expect(hasFreeway(w, at(6, 5))).toBe(false);
    expect(hasFreeway(w, at(6, 6))).toBe(false);
    expect(w.getRoad(6, 5)).toBe(ROAD_STREET);
    for (const [x, y] of [[5, 5], [5, 6], [7, 5], [7, 6]]) expect(freewayLinks(w, at(x, y))).toBe(0);
    expect(w.removeFreeway(6, 6)).toBe(false);
  });

  it('a corner goes whole', () => {
    lay(8, 5, { kind: 'corner', inner: 2, leadInner: false });
    lay(7, 5);
    w.linkFreeway(at(7, 5), LINK_E);
    expect(w.removeFreeway(9, 5)).toBe(true);
    for (const [x, y] of [[8, 5], [9, 5], [8, 6], [9, 6]]) expect(hasFreeway(w, at(x, y))).toBe(false);
    expect(freewayLinks(w, at(7, 5))).toBe(0);
    expect(freewayLinks(w, at(7, 6))).toBe(0);
  });

  it('clearing the tile under a freeway leaves the freeway', () => {
    w.setRoad(5, 5, ROAD_STREET);
    lay(5, 5);
    expect(w.clearTile(5, 5)).toBe(true);
    expect(w.getRoad(5, 5)).toBe(0);
    expect(hasFreeway(w, at(5, 5))).toBe(true);
  });
});

describe('money', () => {
  it('costs per tile, and a tile over water costs times the bridge multiplier', () => {
    expect(freewayBuildCost(w, 5, 5, SOUTH)).toBe(2 * F.costPerTile);
    w.layers.terrain[at(5, 6)] = TERRAIN_WATER;
    expect(freewayBuildCost(w, 5, 5, SOUTH)).toBe(F.costPerTile * (1 + BALANCE.costs.bridgeMultiplier));
    expect(freewayBuildCost(w, 8, 8, { kind: 'corner', inner: 0, leadInner: true })).toBe(4 * F.costPerTile);
    w.setZone(12, 5, ZONE_R);
    expect(freewayBuildCost(w, 12, 5, SOUTH)).toBeNull();
  });

  it('upkeep is per tile and joins the road upkeep', () => {
    expect(freewayMaintenance(w)).toBe(0);
    const spend = () => { const m = w.budget.money; new EconomySystem().update(w); return m - w.budget.money; };
    const before = spend();
    runEast(5, 7, 5);
    expect(freewayMaintenance(w)).toBeCloseTo(6 * F.maintenancePerTile);
    expect(spend() - before).toBeCloseTo(6 * F.maintenancePerTile);
    w.removeFreeway(5, 5);
    expect(freewayMaintenance(w)).toBeCloseTo(4 * F.maintenancePerTile);
  });
});

describe('commands', () => {
  it('build: charges, joins what it was asked to, and undo puts everything back', () => {
    lay(5, 5);
    w.layers.vegetation[at(6, 6)] = 4;
    const money = w.budget.money;
    const cmd = new BuildFreewayCommand(6, 5, SOUTH, LINK_W);
    expect(cmd.execute(w)).toBe(true);
    expect(w.budget.money).toBe(money - 2 * F.costPerTile);
    expect(freewayLinks(w, at(5, 5))).toBe(LINK_E);
    expect(freewayLinks(w, at(6, 6))).toBe(LINK_W);
    cmd.undo(w);
    expect(w.budget.money).toBe(money);
    expect(hasFreeway(w, at(6, 5))).toBe(false);
    expect(w.getVegetation(6, 6)).toBe(4);
    expect(freewayLinks(w, at(5, 5))).toBe(0);
    expect(freewayLinks(w, at(5, 6))).toBe(0);
    expect(cmd.execute(w)).toBe(true);                                     // redo
    expect(freewayLinks(w, at(5, 5))).toBe(LINK_E);
  });

  it('build: refused without the money, where blocked, or when a join it needs cannot be made', () => {
    w.budget.money = 2 * F.costPerTile - 1;
    const poor = new BuildFreewayCommand(5, 5, SOUTH);
    expect(poor.execute(w)).toBe(false);
    expect(poor.failReason).toBe('funds');
    w.budget.money = 1_000_000;
    w.setZone(9, 9, ZONE_R);
    expect(new BuildFreewayCommand(9, 9, SOUTH).execute(w)).toBe(false);
    const money = w.budget.money;
    w.layers.vegetation[at(5, 5)] = 2;
    expect(new BuildFreewayCommand(5, 5, SOUTH, LINK_W).execute(w)).toBe(false);   // nothing to the west to join
    expect(hasFreeway(w, at(5, 5))).toBe(false);
    expect(w.getVegetation(5, 5)).toBe(2);
    expect(w.budget.money).toBe(money);
  });

  it('remove: charges the bulldoze price, and undo brings the unit and its joins back', () => {
    runEast(5, 7, 5);
    const words = Array.from(w.layers.freeway);
    const money = w.budget.money;
    const cmd = new RemoveFreewayCommand(6, 5);
    expect(cmd.execute(w)).toBe(true);
    expect(w.budget.money).toBe(money - BALANCE.costs.bulldoze);
    expect(hasFreeway(w, at(6, 6))).toBe(false);
    cmd.undo(w);
    expect(Array.from(w.layers.freeway)).toEqual(words);
    expect(w.budget.money).toBe(money);
    expect(new RemoveFreewayCommand(12, 12).execute(w)).toBe(false);
  });

  it('the bulldozer takes what is on the ground first, then the freeway over it', () => {
    w.setRoad(6, 5, ROAD_STREET);
    runEast(5, 7, 5);
    const words = Array.from(w.layers.freeway);
    const first = new BulldozeCommand(6, 5);
    expect(first.execute(w)).toBe(true);
    expect(w.getRoad(6, 5)).toBe(0);
    expect(Array.from(w.layers.freeway)).toEqual(words);                   // the freeway stayed
    const money = w.budget.money;
    const second = new BulldozeCommand(6, 5);
    expect(second.execute(w)).toBe(true);
    expect(hasFreeway(w, at(6, 5))).toBe(false);
    expect(hasFreeway(w, at(6, 6))).toBe(false);
    expect(w.budget.money).toBe(money - BALANCE.costs.bulldoze);
    second.undo(w);
    expect(Array.from(w.layers.freeway)).toEqual(words);
    expect(w.budget.money).toBe(money);
    first.undo(w);
    expect(w.getRoad(6, 5)).toBe(ROAD_STREET);
    expect(Array.from(w.layers.freeway)).toEqual(words);
    expect(new BulldozeCommand(15, 15).execute(w)).toBe(false);            // bare land: nothing to do
  });

  it('a road built and undone under a freeway leaves the freeway as it was', () => {
    runEast(5, 7, 5);
    const words = Array.from(w.layers.freeway), v = w.freewayVersion;
    const road = new BuildRoadCommand(6, 5, ROAD_STREET);
    expect(road.execute(w)).toBe(true);
    road.undo(w);
    expect(Array.from(w.layers.freeway)).toEqual(words);
    expect(w.freewayVersion).toBe(v);
    expect(w.getZone(6, 5)).toBe(ZONE_NONE);
  });
});

describe('saves', () => {
  it('the layer is saved and loaded, through a save file too', () => {
    runEast(5, 7, 5);
    lay(8, 5, { kind: 'corner', inner: 2, leadInner: false });
    w.linkFreeway(at(8, 5), LINK_W);
    const words = Array.from(w.layers.freeway);
    const snap = serialize(w);
    expect(Array.from(deserialize(snap).layers.freeway)).toEqual(words);
    const meta = { name: 't', savedAt: 0, tick: 0, population: 0, money: 0 };
    const file = decodeSaveFile(encodeSaveFile(meta as never, snap));
    expect(Array.from(deserialize(file.snapshot).layers.freeway)).toEqual(words);
  });

  it('a save from before freeways loads with none', () => {
    const snap = serialize(w);
    delete (snap.layers as { freeway?: Uint16Array }).freeway;
    const loaded = deserialize(snap);
    expect(loaded.layers.freeway.every((f) => f === 0)).toBe(true);
    expect(freewayMaintenance(loaded)).toBe(0);
  });
});
