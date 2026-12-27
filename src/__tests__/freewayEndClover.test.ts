// A freeway end squarely against a cloverleaf's side, with no run between them (owner 2026-12-26: "this should
// be allowed"; before, neither piece recognised the other and both showed "not joined"). The two join each
// other: road ↔ end ↔ cloverleaf ↔ the cloverleaf's freeways. See sim/freewayPieces.ts.

import { describe, it, expect, beforeEach, afterEach } from 'vitest';
import type { World } from '../sim/World';
import { TransitSystem } from '../sim/systems/TransitSystem';
import { createSystems, refreshCoverage, type SimSystems } from '../sim/createSystems';
import { freewayVolume, type TrafficData } from '../sim/TrafficData';
import { freewayPieceLinks, freewayPieceJoined, freewayPieceVolume, freewayGapFill } from '../sim/freewayPieces';
import { serviceFreewayGraph } from '../sim/serviceWalk';
import { freewayUnjoinedSpots } from '../render/freewayArt';
import { placementFor, resetPlacementTurn } from '../input/placement';
import {
  BUILDING_FREEWAY_CLOVERLEAF as CLOVER, BUILDING_FREEWAY_END as END, BUILDING_FREEWAY_RAMP as RAMP,
  ROAD_STREET, ROAD_AVENUE, ZONE_R, ZONE_C, ZONE_I,
} from '../sim/constants';
import { LINK_E, LINK_N, LINK_S, LINK_W } from '../sim/rail';
import { BALANCE } from '../data/balance';
import { saveCityText, loadCityText } from '../bench/harness';
import { landWorld } from './pcTestWorld';

const T = BALANCE.transit as unknown as { flowInterval: number; buildings: Record<number, unknown> };
const shippedRows = T.buildings;

let w: World;
let transit: TransitSystem;
let pass = 0;
const idx = (x: number, y: number) => w.grid.idx(x, y);
const zone = (x: number, y: number, z: number, level: number) => {
  w.layers.zone[idx(x, y)] = z; w.layers.devLevel[idx(x, y)] = level; w.layers.landValue[idx(x, y)] = 128;
};
const roadH = (y: number, x0: number, x1: number, rc = ROAD_STREET) => { for (let x = x0; x <= x1; x++) expect(w.setRoad(x, y, rc), `road ${x},${y}`).toBe(true); };
const roadV = (x: number, y0: number, y1: number, rc = ROAD_STREET) => { for (let y = y0; y <= y1; y++) expect(w.setRoad(x, y, rc), `road ${x},${y}`).toBe(true); };
const traffic = (): TrafficData => {
  for (let k = 0; k < 12; k++) { w.tick = ++pass * T.flowInterval; transit.update(w); }
  return w.traffic!;
};
function runEast(x0: number, x1: number, y: number): void {
  for (let x = x0; x <= x1; x++) {
    expect(w.layFreeway(x, y, { kind: 'pair', side: LINK_S })).toBe(true);
    if (x > x0) expect(w.linkFreeway(idx(x, y), LINK_W)).toBe(true);
  }
}
function runSouth(y0: number, y1: number, x: number): void {
  for (let y = y0; y <= y1; y++) {
    expect(w.layFreeway(x, y, { kind: 'pair', side: LINK_E })).toBe(true);
    if (y > y0) expect(w.linkFreeway(idx(x, y), LINK_N)).toBe(true);
  }
}
const endLinks = (x: number, y: number, rot: number) => freewayPieceLinks(w, x, y, END, rot);
const cloverLinks = () => freewayPieceLinks(w, 30, 30, CLOVER, 0);

beforeEach(() => {
  T.buildings = {};
  w = landWorld(64);
  w.connections = [];
  w.budget.money = 100_000_000;
  w.politics.peakPopulation = 1_000_000;
  transit = new TransitSystem();
  pass = 0;
  resetPlacementTurn();
});
afterEach(() => { T.buildings = shippedRows; });

// The cloverleaf below is (30, 30)–(35, 35): middle rows 32 and 33, middle columns 32 and 33.
// A freeway end squarely against each side, its high side to the cloverleaf: anchor, turn, one of its road tiles,
// and a run to lay into the opposite side.
const SIDES: { name: string; x: number; y: number; rot: number; road: [number, number]; run: () => void; off: [number, number] }[] = [
  { name: 'west', x: 28, y: 32, rot: 0, road: [27, 32], run: () => runEast(36, 45, 32), off: [0, 1] },
  { name: 'east', x: 37, y: 33, rot: 2, road: [38, 32], run: () => runEast(20, 29, 32), off: [0, 1] },
  { name: 'north', x: 33, y: 28, rot: 1, road: [32, 27], run: () => runSouth(36, 45, 32), off: [1, 0] },
  { name: 'south', x: 32, y: 37, rot: 3, road: [33, 38], run: () => runSouth(20, 29, 32), off: [1, 0] },
];

describe('a freeway end squarely against a cloverleaf', () => {
  for (const s of SIDES) {
    it(`joins it on the ${s.name} side, and both carry once the cloverleaf has a run and the end a road`, () => {
      expect(w.placeBuilding(30, 30, CLOVER)).toBe(true);
      expect(w.placeBuilding(s.x, s.y, END, s.rot)).toBe(true);
      // Against each other, but no freeway anywhere: neither is a working freeway.
      expect(endLinks(s.x, s.y, s.rot).pieces).toEqual([idx(30, 30)]);
      expect(cloverLinks().pieces).toEqual([idx(s.x, s.y)]);
      expect(freewayPieceJoined(endLinks(s.x, s.y, s.rot))).toBe(false);
      expect(freewayPieceJoined(cloverLinks())).toBe(false);
      expect(w.setRoad(s.road[0], s.road[1], ROAD_AVENUE)).toBe(true);
      expect(freewayPieceJoined(endLinks(s.x, s.y, s.rot))).toBe(false);
      expect(freewayPieceJoined(cloverLinks())).toBe(false);
      expect(freewayUnjoinedSpots(w).length).toBe(2);
      // A run into the opposite side: the cloverleaf has its freeway and a way on (the end's road), the end reaches the run.
      s.run();
      expect(cloverLinks().leads.length).toBe(1);
      expect(freewayPieceJoined(endLinks(s.x, s.y, s.rot))).toBe(true);
      expect(freewayPieceJoined(cloverLinks())).toBe(true);
      // No pin on either piece (the run's far end still has one).
      const tiles = new Set([...w.buildingTilesAt(30, 30), ...w.buildingTilesAt(s.x, s.y)].map((i) => `${i % w.grid.width},${Math.floor(i / w.grid.width)}`));
      expect(freewayUnjoinedSpots(w).some((p) => tiles.has(`${Math.floor(p.x)},${Math.floor(p.y)}`))).toBe(false);
    });

    it(`does not join one row off the ${s.name} side`, () => {
      expect(w.placeBuilding(30, 30, CLOVER)).toBe(true);
      expect(w.placeBuilding(s.x + s.off[0], s.y + s.off[1], END, s.rot)).toBe(true);
      s.run();
      expect(w.setRoad(s.road[0] + s.off[0], s.road[1] + s.off[1], ROAD_AVENUE)).toBe(true);
      expect(endLinks(s.x + s.off[0], s.y + s.off[1], s.rot).pieces).toEqual([]);
      expect(cloverLinks().pieces).toEqual([]);
      expect(freewayPieceJoined(endLinks(s.x + s.off[0], s.y + s.off[1], s.rot))).toBe(false);
      expect(freewayPieceJoined(cloverLinks())).toBe(false);
    });
  }

  it('does not join turned any other way (its foot or its flank to the cloverleaf)', () => {
    expect(w.placeBuilding(30, 30, CLOVER)).toBe(true);
    runEast(36, 45, 32);
    // West of the cloverleaf on its middle rows, but turned so its high side faces west, south or north.
    for (const [x, y, rot] of [[29, 33, 2], [29, 32, 1], [28, 33, 3]] as const) {
      expect(w.placeBuilding(x, y, END, rot), `turn ${rot}`).toBe(true);
      expect(w.getBuilding(29, 32) === END && w.getBuilding(28, 33) === END).toBe(true);
      expect(endLinks(x, y, rot).pieces).toEqual([]);
      expect(cloverLinks().pieces).toEqual([]);
      expect(w.clearTile(x, y)).toBeTruthy();
    }
  });

  it('an end with no road does not make the cloverleaf carry; laying nothing in the gap either', () => {
    expect(w.placeBuilding(30, 30, CLOVER)).toBe(true);
    runEast(36, 45, 32);
    expect(w.placeBuilding(28, 32, END, 0)).toBe(true);
    expect(endLinks(28, 32, 0).reach).toBe(1);                 // it reaches the run through the cloverleaf...
    expect(freewayPieceJoined(endLinks(28, 32, 0))).toBe(false);   // ...but has no road
    expect(freewayPieceJoined(cloverLinks())).toBe(false);
    expect(freewayGapFill(w, 28, 32, END, 0).pairs).toEqual([]);
    expect(freewayGapFill(w, 30, 30, CLOVER, 0).pairs.every((p) => p.tx > 35)).toBe(true);
  });

  it('the placement preview turns the end to face the cloverleaf', () => {
    expect(w.placeBuilding(30, 30, CLOVER)).toBe(true);
    // The pointer on the end's block west of the cloverleaf's middle, whatever turn the player has chosen.
    const p = placementFor(w, END, 28, 32);
    expect(p.check.ok).toBe(true);
    expect(freewayPieceLinks(w, p.tx, p.ty, END, p.rot).pieces).toEqual([idx(30, 30)]);
  });
});

describe('traffic, the network and the services through an end against a cloverleaf', () => {
  // Homes and shops in the west on a street along y 10, industry in the east. West: a street down column 12 and
  // along row 32 to the end's foot at (27, 32). East: a run from the cloverleaf's east side to a ramp and a street.
  function town(): void {
    for (let x = 4; x <= 9; x++) zone(x, 9, ZONE_R, 2);
    for (let x = 4; x <= 6; x++) zone(x, 11, ZONE_C, 2);
    for (let x = 55; x <= 58; x++) zone(x, 9, ZONE_I, 3);
    roadH(10, 2, 12);
    roadH(10, 50, 60);
    roadV(12, 11, 32);
    roadH(32, 13, 27);
    roadV(51, 11, 31);
    runEast(36, 52, 32);
    expect(w.placeBuilding(50, 31, RAMP, 2)).toBe(true);
  }
  const checkCarries = (): void => {
    const t = traffic();
    expect(t.jobs.field.dist[idx(6, 10)]).toBeLessThan(Infinity);
    const through = freewayVolume(w, t, idx(45, 32));
    expect(through).toBeGreaterThan(1);
    expect(freewayPieceVolume(t, idx(28, 32))).toBeCloseTo(through, 3);   // all of it passes through the end...
    expect(freewayPieceVolume(t, idx(30, 30))).toBeCloseTo(through, 3);   // ...and through the cloverleaf
  };

  it('carries commuters road ↔ end ↔ cloverleaf ↔ freeway, the cloverleaf built first', () => {
    town();
    expect(w.placeBuilding(30, 30, CLOVER)).toBe(true);
    expect(traffic().jobs.field.dist[idx(6, 10)]).toBe(Infinity);
    expect(w.placeBuilding(28, 32, END, 0)).toBe(true);
    checkCarries();
    // Take the end away: cut off again.
    expect(w.clearTile(28, 32)).toBeTruthy();
    expect(traffic().jobs.field.dist[idx(6, 10)]).toBe(Infinity);
  });

  it('the same with the end built first', () => {
    town();
    expect(w.placeBuilding(28, 32, END, 0)).toBe(true);
    expect(traffic().jobs.field.dist[idx(6, 10)]).toBe(Infinity);
    expect(w.placeBuilding(30, 30, CLOVER)).toBe(true);
    checkCarries();
  });

  it('a saved city with this layout works on load', () => {
    town();
    expect(w.placeBuilding(30, 30, CLOVER)).toBe(true);
    expect(w.placeBuilding(28, 32, END, 0)).toBe(true);
    w = loadCityText(saveCityText(w, 'end against a cloverleaf'));
    transit = new TransitSystem();
    expect(freewayPieceJoined(endLinks(28, 32, 0))).toBe(true);
    checkCarries();
  });

  it('the road network and the services reach across', () => {
    const sim: SimSystems = createSystems();
    town();
    expect(w.placeBuilding(30, 30, CLOVER)).toBe(true);
    refreshCoverage(w, sim);
    expect(w.layers.roadNet[idx(55, 10)]).not.toBe(w.layers.roadNet[idx(5, 10)]);
    expect(w.placeBuilding(28, 32, END, 0)).toBe(true);
    refreshCoverage(w, sim);
    expect(w.layers.roadNet[idx(55, 10)]).toBe(w.layers.roadNet[idx(5, 10)]);
    // The services' freeway graph: the end's road and the east ramp's road are joined through the pieces.
    const g = serviceFreewayGraph(w);
    expect(g).not.toBeNull();
  });

  it('two ends against a cloverleaf with no run join nothing: no freeway, no network', () => {
    const sim: SimSystems = createSystems();
    roadH(32, 13, 27);
    roadH(32, 38, 50);
    expect(w.placeBuilding(30, 30, CLOVER)).toBe(true);
    expect(w.placeBuilding(28, 32, END, 0)).toBe(true);
    expect(w.placeBuilding(37, 33, END, 2)).toBe(true);
    expect(cloverLinks().pieces.length).toBe(2);
    expect(freewayPieceJoined(cloverLinks())).toBe(false);
    expect(freewayPieceJoined(endLinks(28, 32, 0))).toBe(false);
    refreshCoverage(w, sim);
    expect(w.layers.roadNet[idx(20, 32)]).not.toBe(w.layers.roadNet[idx(45, 32)]);
    expect(serviceFreewayGraph(w)).toBeNull();
  });
});

void [LINK_W];
