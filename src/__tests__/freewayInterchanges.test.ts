// Freeways phase 6 (FREEWAY_DESIGN.md): the cloverleaf (sim/freewayPieces.ts). The diamond that came with it
// was removed on 2026-12-05 (freewayDiamond.test.ts). A cloverleaf
// takes the end of a freeway or a highway on each side, and is the only way two freeways meet.

import { describe, it, expect, beforeEach, afterEach } from 'vitest';
import type { World } from '../sim/World';
import { TransitSystem } from '../sim/systems/TransitSystem';
import { freewayVolume, type TrafficData } from '../sim/TrafficData';
import {
  freewayPieceLinks, freewayPieceJoined, freewayPieceVolume, freewayPieceLoad, freewayPieceNumbers, isFreewayPiece,
} from '../sim/freewayPieces';
import { buildingShape, placementRules, CLOVERLEAF_SIZE } from '../sim/buildingShapes';
import { buildingUnlocked } from '../sim/leisure';
import { resetPlacementTurn } from '../input/placement';
import { buildingKindForPlacing } from '../input/InputController';
import {
  BUILDING_FREEWAY_CLOVERLEAF as CLOVER, BUILDING_FREEWAY_RAMP as RAMP,
  ROAD_STREET, ROAD_AVENUE, ROAD_HIGHWAY, ZONE_R, ZONE_C, ZONE_I,
} from '../sim/constants';
import { LINK_E, LINK_N, LINK_S, LINK_W } from '../sim/rail';
import { BALANCE } from '../data/balance';
import { landWorld } from './pcTestWorld';

const T = BALANCE.transit as unknown as { flowInterval: number; buildings: Record<number, unknown> };
const P = BALANCE.freeway.pieces;
const shipped = structuredClone(P);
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
/** A straight run heading east: leads on row `y`, partners on row `y + 1`, joined end to end. */
function runEast(x0: number, x1: number, y: number): void {
  for (let x = x0; x <= x1; x++) {
    expect(w.layFreeway(x, y, { kind: 'pair', side: LINK_S })).toBe(true);
    if (x > x0) expect(w.linkFreeway(idx(x, y), LINK_W)).toBe(true);
  }
}
/** A straight run heading south: leads on column `x`, partners on column `x + 1`, joined end to end. */
function runSouth(y0: number, y1: number, x: number): void {
  for (let y = y0; y <= y1; y++) {
    expect(w.layFreeway(x, y, { kind: 'pair', side: LINK_E })).toBe(true);
    if (y > y0) expect(w.linkFreeway(idx(x, y), LINK_N)).toBe(true);
  }
}
const links = (x: number, y: number, kind: number, rot = 0) => freewayPieceLinks(w, x, y, kind, rot);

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
afterEach(() => { for (const k in shipped) { for (const f of Object.keys(P[k])) delete (P[k] as Record<string, unknown>)[f]; Object.assign(P[k], structuredClone(shipped[k])); } T.buildings = shippedRows; });

describe('the cloverleaf as a building', () => {
  it('is a freeway piece with a shape, a price, traffic numbers and the freeway unlock', () => {
    expect(isFreewayPiece(CLOVER)).toBe(true);
    expect(isFreewayPiece(36)).toBe(false);                               // the diamond's old number
    expect(buildingShape(CLOVER).length).toBe(CLOVERLEAF_SIZE * CLOVERLEAF_SIZE);
    expect(placementRules(CLOVER).noRotation).toBe(true);
    expect(BALANCE.buildings[CLOVER].cost).toBeGreaterThan(0);
    expect(freewayPieceNumbers(CLOVER).capacity).toBeGreaterThan(freewayPieceNumbers(RAMP).capacity);
    w.politics.peakPopulation = 0;
    expect(buildingUnlocked(w, CLOVER)).toBe(false);
    expect(buildingKindForPlacing('freewayCloverleaf')).toBe(CLOVER);
  });
});

describe('what a cloverleaf joins', () => {
  // The block is (30, 30)–(35, 35). The middle two tiles beyond each side: east (36, 32–33), west (29, 32–33),
  // south (32–33, 36), north (32–33, 29).
  it('the end of a freeway on any side, a highway on any other', () => {
    runEast(36, 45, 32);                                                  // a run whose west end meets the east side
    runSouth(36, 45, 32);                                                 // a run whose north end meets the south side
    roadH(32, 20, 29, ROAD_HIGHWAY);                                      // a highway into the west side
    const c = links(30, 30, CLOVER);
    expect(c.leads.sort()).toEqual([idx(36, 32), idx(32, 36)].sort());
    expect(c.roads).toEqual([idx(29, 32)]);
    expect(freewayPieceJoined(c)).toBe(true);
  });

  it('two freeways and no road at all is enough; one freeway alone is not', () => {
    runEast(36, 45, 32);
    expect(freewayPieceJoined(links(30, 30, CLOVER))).toBe(false);
    runEast(20, 29, 32);                                                  // a second run ending at the west side
    const c = links(30, 30, CLOVER);
    expect(c.leads.length).toBe(2);
    expect(c.roads).toEqual([]);
    expect(freewayPieceJoined(c)).toBe(true);
  });

  it('not a run that passes its side, nor one out of line, nor an avenue', () => {
    runSouth(25, 40, 36);                                                 // a run passing the east side, side-on
    expect(links(30, 30, CLOVER).leads).toEqual([]);
    runEast(20, 29, 33);                                                  // a row too low: only one of its tiles meets the west side's middle
    expect(links(30, 30, CLOVER).leads).toEqual([]);
    roadV(32, 20, 29, ROAD_AVENUE);
    expect(links(30, 30, CLOVER).roads).toEqual([]);
  });
});

describe('in the traffic system', () => {
  // Homes and shops in the west, industry in the east.
  function homesAndJobs(): void {
    for (let x = 4; x <= 9; x++) zone(x, 9, ZONE_R, 2);
    for (let x = 4; x <= 6; x++) zone(x, 11, ZONE_C, 2);
    for (let x = 55; x <= 58; x++) zone(x, 9, ZONE_I, 3);
  }

  it('a cloverleaf carries traffic from one freeway to another', () => {
    // West: a street along y 10 (x 2–12) with a ramp (alongside, on row 31) onto a run going east along rows 32–33 to the
    // cloverleaf's west side. East: a run from its east side on to a ramp and a street to the jobs.
    homesAndJobs();
    roadH(10, 2, 12);
    roadH(10, 50, 60);
    roadV(11, 11, 31);                                                    // down to the road tile beyond the west ramp's stub (12, 31)
    roadV(51, 11, 31);
    runEast(10, 29, 32);
    runEast(36, 52, 32);
    expect(w.placeBuilding(12, 31, RAMP, 0)).toBe(true);                  // stub (12,31), merge tile (15,31), the run's lead row 32
    expect(w.placeBuilding(50, 31, RAMP, 2)).toBe(true);                  // stub (50,31), merge tile (47,31)
    expect(traffic().jobs.field.dist[idx(6, 10)]).toBe(Infinity);         // the two runs do not meet yet
    expect(w.placeBuilding(30, 30, CLOVER)).toBe(true);
    const t = traffic();
    expect(t.jobs.field.dist[idx(6, 10)]).toBeLessThan(Infinity);
    const through = freewayVolume(w, t, idx(20, 32));
    expect(through).toBeGreaterThan(1);
    expect(freewayPieceVolume(t, idx(30, 30))).toBeCloseTo(through, 3);   // all of it passes through the cloverleaf
    expect(freewayVolume(w, t, idx(45, 32))).toBeCloseTo(through, 3);
    expect(freewayPieceLoad(t, idx(30, 30), CLOVER)).toBeCloseTo(through / P[CLOVER].capacity, 5);
  });

  it('a cloverleaf joins a highway to a freeway as well', () => {
    homesAndJobs();
    roadH(10, 2, 12);
    roadH(10, 50, 60);
    roadV(12, 11, 31);
    roadH(32, 12, 29, ROAD_HIGHWAY);                                      // a highway into the cloverleaf's west side
    roadV(51, 11, 31);
    runEast(36, 52, 32);
    expect(w.placeBuilding(50, 31, RAMP, 2)).toBe(true);
    expect(w.placeBuilding(30, 30, CLOVER)).toBe(true);
    const t = traffic();
    expect(t.jobs.field.dist[idx(6, 10)]).toBeLessThan(Infinity);
    expect(freewayPieceVolume(t, idx(30, 30))).toBeGreaterThan(1);
  });

});

// (direction names kept for the reader's map of the layouts above)
void [LINK_S];
