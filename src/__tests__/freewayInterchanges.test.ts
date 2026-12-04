// Freeways phase 6 (FREEWAY_DESIGN.md): the diamond and the cloverleaf (sim/freewayPieces.ts).
// A diamond joins a road that passes under a freeway, and its signals slow that road. A cloverleaf
// takes the end of a freeway or a highway on each side, and is the only way two freeways meet.

import { describe, it, expect, beforeEach, afterEach } from 'vitest';
import type { World } from '../sim/World';
import { TransitSystem } from '../sim/systems/TransitSystem';
import { freewayVolume, trafficVolume, type TrafficData } from '../sim/TrafficData';
import {
  freewayPieceLinks, freewayPieceJoined, freewayPieceCrossing, freewayPieceFeet, freewayPieceVolume, freewayPieceLoad, freewayPieceNumbers, isFreewayPiece,
} from '../sim/freewayPieces';
import { buildingShape, placementRules, CLOVERLEAF_SIZE } from '../sim/buildingShapes';
import { buildingUnlocked } from '../sim/leisure';
import { placementFor, resetPlacementTurn } from '../input/placement';
import { buildingKindForPlacing } from '../input/InputController';
import {
  BUILDING_FREEWAY_DIAMOND as DIAMOND, BUILDING_FREEWAY_CLOVERLEAF as CLOVER, BUILDING_FREEWAY_RAMP as RAMP,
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

describe('the two pieces as buildings', () => {
  it('are freeway pieces with a shape, a price, traffic numbers and the freeway unlock', () => {
    expect(isFreewayPiece(DIAMOND) && isFreewayPiece(CLOVER)).toBe(true);
    // Four 1×4 ramps: rows 0 and 3, columns 0–3 and 5–8 (column 4 is the crossing road's).
    expect(buildingShape(DIAMOND).length).toBe(16);
    expect(buildingShape(DIAMOND).every(([dx, dy]) => (dy === 0 || dy === 3) && dx >= 0 && dx <= 8 && dx !== 4)).toBe(true);
    expect(placementRules(DIAMOND).twoWay).toBe(true);
    expect(buildingShape(CLOVER).length).toBe(CLOVERLEAF_SIZE * CLOVERLEAF_SIZE);
    expect(placementRules(CLOVER).noRotation).toBe(true);
    for (const kind of [DIAMOND, CLOVER]) {
      expect(BALANCE.buildings[kind].cost).toBeGreaterThan(0);
      expect(freewayPieceNumbers(kind).capacity).toBeGreaterThan(0);
    }
    expect(freewayPieceNumbers(DIAMOND).signalDelay).toBeGreaterThan(0);
    expect(freewayPieceNumbers(RAMP).signalDelay).toBe(0);
    expect(freewayPieceNumbers(CLOVER).capacity).toBeGreaterThan(freewayPieceNumbers(DIAMOND).capacity);   // the cloverleaf flows, the diamond is compact
    expect(BALANCE.buildings[CLOVER].cost).toBeGreaterThan(BALANCE.buildings[DIAMOND].cost);
    w.politics.peakPopulation = 0;
    expect(buildingUnlocked(w, DIAMOND)).toBe(false);
    expect(buildingUnlocked(w, CLOVER)).toBe(false);
    expect(buildingKindForPlacing('freewayDiamond')).toBe(DIAMOND);
    expect(buildingKindForPlacing('freewayCloverleaf')).toBe(CLOVER);
  });

  it('a diamond is four separate ramps: placed, found from any of them, and cleared as one', () => {
    runEast(10, 30, 20);
    roadV(20, 15, 26, ROAD_AVENUE);                                       // an avenue passing under the run at x 20
    expect(w.placeBuilding(16, 19, DIAMOND, 0)).toBe(true);               // ramps on rows 19 and 22, x 16–19 and x 21–24
    const tiles = [19, 22].flatMap((y) => [16, 17, 18, 19, 21, 22, 23, 24].map((x) => [x, y]));
    for (const [x, y] of tiles) expect(w.getBuilding(x, y)).toBe(DIAMOND);
    expect(w.getBuilding(20, 19)).toBe(0);                                // the road tile between the ramps is not the building's
    expect(w.getRoad(20, 20)).toBe(ROAD_AVENUE);
    expect(w.buildingTilesAt(21, 22).length).toBe(16);
    expect(w.buildings.filter((b) => b.kind === DIAMOND).length).toBe(1);
    expect(w.clearTile(21, 22)).toBe(true);
    for (const [x, y] of tiles) expect(w.getBuilding(x, y)).toBe(0);
    expect(w.buildings.length).toBe(0);
  });
});

describe('what a diamond joins', () => {
  it('a road passing under a freeway: the freeway alongside its ramps and the road outside the deck', () => {
    runEast(10, 30, 20);
    roadV(20, 15, 26, ROAD_AVENUE);
    const d = links(16, 19, DIAMOND, 0);
    expect(d.lead).toBe(idx(20, 20));
    expect(d.leads).toEqual([idx(20, 20)]);
    expect(d.roads.sort()).toEqual([idx(20, 19), idx(20, 22)].sort());
    expect(freewayPieceJoined(d)).toBe(true);
    expect(freewayPieceCrossing(w, 16, 19, DIAMOND, 0).sort()).toEqual([idx(20, 20), idx(20, 21)].sort());
    // Its feet: the four stubs beside the road, each facing it.
    expect(freewayPieceFeet(w, 16, 19, DIAMOND, 0)).toEqual([
      { tile: idx(19, 19), dir: LINK_E }, { tile: idx(21, 19), dir: LINK_W }, { tile: idx(19, 22), dir: LINK_E }, { tile: idx(21, 22), dir: LINK_W },
    ]);
  });

  it('turned, a freeway running north–south over a road running east–west', () => {
    runSouth(10, 30, 20);                                                 // lead column 20, partner column 21
    roadH(20, 15, 26, ROAD_HIGHWAY);                                      // a highway passing under at y 20
    // Rotation 1 turns (dx, dy) to (−dy, dx): the ramps are in columns 22 and 19, y 16–19 and y 21–24.
    const d = links(22, 16, DIAMOND, 1);
    expect(d.lead).toBe(idx(20, 20));
    expect(d.roads.sort()).toEqual([idx(19, 20), idx(22, 20)].sort());
    expect(freewayPieceCrossing(w, 22, 16, DIAMOND, 1).sort()).toEqual([idx(20, 20), idx(21, 20)].sort());
  });

  it('only an avenue or a highway, and only where the freeway runs straight alongside its ramps', () => {
    runEast(10, 30, 20);
    roadV(20, 15, 26, ROAD_STREET);
    expect(links(16, 19, DIAMOND, 0).roads).toEqual([]);                  // a street is not enough for a diamond
    expect(links(16, 19, DIAMOND, 0).lead).toBe(idx(20, 20));
    expect(freewayPieceJoined(links(16, 19, DIAMOND, 0))).toBe(false);
    expect(links(23, 19, DIAMOND, 0).lead).toBe(-1);                      // the run ends at x 30: no pair at x 31
    expect(links(16, 18, DIAMOND, 0).lead).toBe(-1);                      // a row too high
    expect(links(16, 19, DIAMOND, 1).lead).toBe(-1);                      // turned the wrong way
  });

  it('held on the road under the deck, it finds its own place and turn', () => {
    runSouth(10, 30, 20);
    roadH(20, 15, 26, ROAD_AVENUE);
    const p = placementFor(w, DIAMOND, 20, 20);
    expect(p.check.ok).toBe(true);
    expect(freewayPieceJoined(freewayPieceLinks(w, p.tx, p.ty, DIAMOND, p.rot))).toBe(true);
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

  it('a diamond lets the crossing road onto the freeway', () => {
    // Homes on an avenue that runs south under the freeway at x 20; jobs at the freeway's far end.
    for (let y = 4; y <= 9; y++) zone(19, y, ZONE_R, 2);
    roadV(20, 2, 30, ROAD_AVENUE);
    runEast(10, 50, 20);
    roadH(10, 50, 60);
    for (let x = 55; x <= 58; x++) zone(x, 9, ZONE_I, 3);
    roadV(50, 11, 19);
    expect(w.placeBuilding(49, 19, RAMP, 2)).toBe(true);                  // the far end's way down: stub (49,19), merge tile (46,19)
    expect(traffic().jobs.field.dist[idx(20, 6)]).toBe(Infinity);
    expect(w.placeBuilding(16, 19, DIAMOND, 0)).toBe(true);
    const t = traffic();
    expect(t.jobs.field.dist[idx(20, 6)]).toBeLessThan(Infinity);
    const on = freewayPieceVolume(t, idx(16, 19));
    expect(on).toBeGreaterThan(1);
    expect(freewayVolume(w, t, idx(35, 20))).toBeCloseTo(on, 3);
    expect(freewayVolume(w, t, idx(15, 20))).toBe(0);                      // nothing goes west: nothing is there
  });

  it('a busy diamond slows the road under it: its signals', () => {
    // As above, plus shops further down the avenue, so there is through traffic on the road under the deck.
    for (let y = 4; y <= 9; y++) zone(19, y, ZONE_R, 2);
    for (let y = 26; y <= 29; y++) zone(19, y, ZONE_C, 3);
    roadV(20, 2, 30, ROAD_AVENUE);
    runEast(10, 50, 20);
    roadH(10, 50, 60);
    for (let x = 55; x <= 58; x++) zone(x, 9, ZONE_I, 3);
    roadV(50, 11, 19);
    expect(w.placeBuilding(49, 19, RAMP, 2)).toBe(true);
    expect(w.placeBuilding(16, 19, DIAMOND, 0)).toBe(true);
    const under = idx(20, 21), above = idx(20, 18), below = idx(20, 23);
    const across = (t: TrafficData) => t.shopping.field.dist[above] - t.shopping.field.dist[below];   // the shoppers' time through the crossing
    P[DIAMOND].signalDelay = 0;
    const quiet = traffic();
    expect(trafficVolume(quiet, under)).toBeGreaterThan(1);               // shoppers drive under the deck
    const base = across(quiet);
    // Signals on, the diamond full and the avenue busy (small capacities make both loads reach 1).
    P[DIAMOND].signalDelay = 4;
    P[DIAMOND].capacity = 1;
    const savedCap = BALANCE.roadClasses[ROAD_AVENUE].capacity;
    BALANCE.roadClasses[ROAD_AVENUE].capacity = 1;
    transit = new TransitSystem();
    const busy = traffic();
    BALANCE.roadClasses[ROAD_AVENUE].capacity = savedCap;
    const noSignal = (() => { P[DIAMOND].signalDelay = 0; BALANCE.roadClasses[ROAD_AVENUE].capacity = 1; transit = new TransitSystem(); const t = traffic(); BALANCE.roadClasses[ROAD_AVENUE].capacity = savedCap; return across(t); })();
    // The signals add time to the two tiles under the deck: up to 4 each, scaled by how full the diamond is
    // (traffic leaves a slow diamond, so it settles below the full 8).
    expect(across(busy) - noSignal).toBeGreaterThan(1);
    expect(across(busy) - noSignal).toBeLessThanOrEqual(8.01);
    expect(base).toBeGreaterThan(0);
  });
});

// (direction names kept for the reader's map of the layouts above)
void [LINK_S];
