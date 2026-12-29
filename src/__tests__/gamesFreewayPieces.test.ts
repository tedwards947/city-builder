// The Games' road pieces (sim/games.ts on sim/roadNets.ts) join across a freeway where cars can: through its
// interchange pieces, not from a road under or beside a deck. The owner's 184k stadium stands on an island whose only
// road link is a freeway ramp; read as cut off, its gates held places only where a station was near.

import { describe, it, expect, beforeEach } from 'vitest';
import type { World } from '../sim/World';
import { NetworkSystem } from '../sim/systems/NetworkSystem';
import { mainNetShare } from '../sim/games';
import { fillRoadNetworks } from '../sim/roadNets';
import { BUILDING_FREEWAY_RAMP as RAMP, BUILDING_FREEWAY_CLOVERLEAF as CLOVER, ROAD_HIGHWAY, ROAD_STREET, ZONE_R } from '../sim/constants';
import { freewayPieceLinks, freewayPieceJoined } from '../sim/freewayPieces';
import { LINK_S, LINK_W } from '../sim/rail';
import { landWorld } from './pcTestWorld';

let w: World;
const idx = (x: number, y: number) => w.grid.idx(x, y);
const home = (x: number, y: number) => { w.layers.zone[idx(x, y)] = ZONE_R; w.layers.devLevel[idx(x, y)] = 2; };
const roadH = (y: number, x0: number, x1: number) => { for (let x = x0; x <= x1; x++) expect(w.setRoad(x, y, ROAD_STREET)).toBe(true); };
const roadV = (x: number, y0: number, y1: number) => { for (let y = y0; y <= y1; y++) expect(w.setRoad(x, y, ROAD_STREET)).toBe(true); };

/** Two towns, west (6 homes) and east (4 homes), each a street down to row 31; a freeway run east along rows 32–33 beneath both. */
function twoTowns(ramps: boolean): void {
  w = landWorld(64);
  w.connections = [];
  w.budget.money = 100_000_000;
  w.politics.peakPopulation = 1_000_000;
  roadH(10, 2, 12); roadV(11, 11, 31);
  roadH(10, 50, 60); roadV(51, 11, 31);
  for (let x = 4; x <= 9; x++) home(x, 9);
  for (let x = 55; x <= 58; x++) home(x, 9);
  for (let x = 10; x <= 52; x++) {
    expect(w.layFreeway(x, 32, { kind: 'pair', side: LINK_S })).toBe(true);
    if (x > 10) expect(w.linkFreeway(idx(x, 32), LINK_W)).toBe(true);
  }
  if (ramps) {
    expect(w.placeBuilding(12, 31, RAMP, 0)).toBe(true);   // stub (12,31) by the west street's end (11,31)
    expect(w.placeBuilding(50, 31, RAMP, 2)).toBe(true);   // stub (50,31) by the east street's end (51,31)
  }
}

describe('the Games\' road pieces across a freeway', () => {
  beforeEach(() => { w = landWorld(8); });

  it('two towns joined only by a freeway and its ramps are one network for the Games', () => {
    twoTowns(true);
    expect(mainNetShare(w)).toBe(1);
  });

  it('but not where a street only ends beside the deck: no ramp, no way on for cars (the utilities do join there)', () => {
    twoTowns(false);
    expect(mainNetShare(w)).toBeCloseTo(6 / 10, 6);
    // NetworkSystem, for power and water, joins a road beside a deck: one network there.
    w.roadNetDirty = true; new NetworkSystem().update(w);
    expect(w.layers.roadNet[idx(11, 10)]).toBe(w.layers.roadNet[idx(51, 10)]);
    // The shared fill without the decks: two.
    const net = new Int32Array(w.grid.width * w.grid.height);
    fillRoadNetworks(w, net, false);
    expect(net[idx(11, 10)]).not.toBe(net[idx(51, 10)]);
  });

  it('a cloverleaf with no freeway carries no cars: the highways at its sides are not one piece (the utilities do join there)', () => {
    w = landWorld(64);
    w.connections = [];
    w.politics.peakPopulation = 1_000_000;
    // A highway along rows 32–33 with a gap, and the cloverleaf (22,30)–(27,35) in the gap: no freeway run anywhere.
    for (let x = 10; x <= 40; x++) if (x < 22 || x > 27) for (const y of [32, 33]) expect(w.setRoad(x, y, ROAD_HIGHWAY)).toBe(true);
    expect(w.placeBuilding(22, 30, CLOVER, 0)).toBe(true);
    const l = freewayPieceLinks(w, 22, 30, CLOVER, 0);
    expect(l.roads.length).toBe(4);
    expect(freewayPieceJoined(l)).toBe(false);   // TransitSystem skips such a piece
    const cars = new Int32Array(w.grid.width * w.grid.height), pipes = new Int32Array(w.grid.width * w.grid.height);
    fillRoadNetworks(w, cars, false); fillRoadNetworks(w, pipes, true);
    expect(cars[idx(21, 32)]).not.toBe(cars[idx(28, 32)]);
    expect(pipes[idx(21, 32)]).toBe(pipes[idx(28, 32)]);
  });
});
