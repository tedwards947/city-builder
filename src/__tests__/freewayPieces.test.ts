// Freeways phase 3 (FREEWAY_DESIGN.md): the interchange pieces (sim/freewayPieces.ts). A piece is a
// building; where it stands decides what it joins; in the traffic system it is one node with its
// own capacity and delay. Ramp and trumpet only.

import { describe, it, expect, beforeEach, afterEach } from 'vitest';
import type { World } from '../sim/World';
import { TransitSystem } from '../sim/systems/TransitSystem';
import { freewayNode, freewayVolume, trafficVolume, type TrafficData } from '../sim/TrafficData';
import {
  freewayPieceLinks, freewayPieceJoined, freewayPieces, freewayPieceLoad, freewayPieceVolume, freewayPieceNumbers, isFreewayPiece,
} from '../sim/freewayPieces';
import { buildingShape } from '../sim/buildingShapes';
import {
  BUILDING_FREEWAY_RAMP as RAMP, BUILDING_FREEWAY_TRUMPET as TRUMPET, BUILDING_PARK,
  ROAD_STREET, ROAD_AVENUE, ROAD_HIGHWAY, ZONE_R, ZONE_C, ZONE_I,
} from '../sim/constants';
import { LINK_E, LINK_N, LINK_S, LINK_W } from '../sim/rail';
import { PlaceBuildingCommand } from '../commands/PlaceBuildingCommand';
import { BulldozeCommand } from '../commands/BulldozeCommand';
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
const road = (y: number, x0: number, x1: number, rc = ROAD_STREET) => { for (let x = x0; x <= x1; x++) expect(w.setRoad(x, y, rc)).toBe(true); };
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
const links = (x: number, y: number, kind: number, rot: number) => freewayPieceLinks(w, x, y, kind, rot);

beforeEach(() => {
  T.buildings = {};
  w = landWorld(64);
  w.connections = [];
  w.budget.money = 10_000_000;
  w.politics.peakPopulation = 1_000_000;   // a city that has unlocked freeways
  transit = new TransitSystem();
  pass = 0;
});
afterEach(() => { for (const k in shipped) Object.assign(P[k], structuredClone(shipped[k])); T.buildings = shippedRows; });

describe('the pieces as buildings', () => {
  it('are building kinds with a shape, a price and traffic numbers', () => {
    expect(isFreewayPiece(RAMP) && isFreewayPiece(TRUMPET)).toBe(true);
    expect(isFreewayPiece(BUILDING_PARK)).toBe(false);
    expect(buildingShape(RAMP).length).toBe(2);
    expect(buildingShape(TRUMPET).length).toBe(4);
    for (const kind of [RAMP, TRUMPET]) {
      expect(BALANCE.buildings[kind].cost).toBeGreaterThan(0);
      expect(freewayPieceNumbers(kind).capacity).toBeGreaterThan(0);
    }
    expect(freewayPieceNumbers(BUILDING_PARK)).toEqual({ capacity: 1, time: 0, roads: [], signalDelay: 0 });
  });

  it('are placed, charged, bulldozed and undone like any building, and need no freeway to be placed', () => {
    const money = w.budget.money;
    const place = new PlaceBuildingCommand(10, 10, RAMP, 0);
    expect(place.execute(w)).toBe(true);
    expect(w.budget.money).toBe(money - BALANCE.buildings[RAMP].cost);
    expect(w.getBuilding(11, 10)).toBe(RAMP);
    expect(freewayPieces(w)).toEqual([{ anchor: idx(10, 10), kind: RAMP, links: { lead: -1, leads: [], roads: [] } }]);
    const doze = new BulldozeCommand(11, 10);
    expect(doze.execute(w)).toBe(true);
    expect(w.getBuilding(10, 10)).toBe(0);
    doze.undo(w);
    expect(w.getBuilding(10, 10)).toBe(RAMP);
    place.undo(w);
    expect(w.getBuilding(10, 10)).toBe(0);
    expect(w.budget.money).toBe(money);
  });

  it('cannot stand under a freeway, on a road, or over a building', () => {
    runEast(10, 20, 20);
    road(30, 10, 20);
    expect(w.canPlaceBuilding(12, 20, RAMP, 1)).toBe(false);
    expect(w.canPlaceBuilding(12, 29, TRUMPET, 0)).toBe(false);   // its lower row is the road
    expect(w.canPlaceBuilding(12, 24, TRUMPET, 0)).toBe(true);
  });
});

describe('what a ramp joins', () => {
  // The run: leads on row 20, partners on row 21, x 10–30.
  beforeEach(() => runEast(10, 30, 20));

  it('a freeway beside its high end, on either side of the run, and the roads at its low end', () => {
    // South of the run: high end (15, 22) under the partner row, low end (15, 23). Rotation 3 points the high end north.
    road(24, 10, 20);
    const south = links(15, 23, RAMP, 3);
    expect(south.lead).toBe(idx(15, 20));           // the lead of the pair it stands beside, though it touches the partner
    expect(south.roads).toEqual([idx(15, 24)]);
    expect(freewayPieceJoined(south)).toBe(true);
    // North of the run: high end (18, 19) beside the lead row, low end (18, 18). Rotation 1 points the high end south.
    road(17, 16, 20);
    const north = links(18, 18, RAMP, 1);
    expect(north.lead).toBe(idx(18, 20));
    expect(north.roads).toEqual([idx(18, 17)]);
  });

  it('the roads on either side of its low end too, but none beside its high end', () => {
    w.setRoad(14, 23, ROAD_STREET); w.setRoad(16, 23, ROAD_AVENUE); w.setRoad(14, 22, ROAD_STREET);
    expect(links(15, 23, RAMP, 3).roads.sort()).toEqual([idx(14, 23), idx(16, 23)].sort());
  });

  it('nothing when it is not side-on to a straight pair: a gap, the end of the run in line, a corner', () => {
    expect(links(15, 24, RAMP, 3).lead).toBe(-1);                 // one tile short: (15, 22) is empty
    expect(links(33, 20, RAMP, 2).lead).toBe(-1);                 // in line with the run's east end, high end (32, 20): not side-on
    expect(w.layFreeway(40, 40, { kind: 'corner', inner: 0, leadInner: true })).toBe(true);
    expect(links(40, 43, RAMP, 3).lead).toBe(-1);                 // high end (40, 42) under a corner block
  });

  it('only the road classes its row allows', () => {
    road(24, 10, 20);
    P[RAMP].roads = [ROAD_AVENUE, ROAD_HIGHWAY];
    expect(links(15, 23, RAMP, 3).roads).toEqual([]);
    P[RAMP].roads = [ROAD_STREET];
    expect(links(15, 23, RAMP, 3).roads).toEqual([idx(15, 24)]);
  });
});

describe('what a trumpet joins', () => {
  it('the free end of a run, in line, and a highway on its other side', () => {
    runEast(20, 30, 20);
    // West end of the run: the block (18, 20)–(19, 21) at rotation 0 has the run to its east and the road ports to its west.
    road(20, 10, 17, ROAD_HIGHWAY);
    const t = links(18, 20, TRUMPET, 0);
    expect(t.lead).toBe(idx(20, 20));
    expect(t.roads).toEqual([idx(17, 20)]);
    // East end: turned half round, its anchor is the block's south-east tile.
    road(21, 33, 40, ROAD_HIGHWAY);
    const e = links(32, 21, TRUMPET, 2);
    expect(e.lead).toBe(idx(30, 20));
    expect(e.roads).toEqual([idx(33, 21)]);
  });

  it('a highway only: a street or an avenue at its port joins nothing', () => {
    runEast(20, 30, 20);
    road(20, 10, 17, ROAD_AVENUE);
    expect(links(18, 20, TRUMPET, 0).roads).toEqual([]);
    expect(freewayPieceJoined(links(18, 20, TRUMPET, 0))).toBe(false);
  });

  it('nothing when the run does not end there: off by a row, beside the run, or the run goes on', () => {
    runEast(20, 30, 20);
    expect(links(18, 21, TRUMPET, 0).lead).toBe(-1);              // one row down: only one of its two tiles meets the run
    expect(links(24, 22, TRUMPET, 3).lead).toBe(-1);              // under the run, facing it side-on
    // A run that continues past the block's place is not an end.
    runEast(20, 30, 40);
    expect(w.removeFreeway(25, 40)).toBe(true);
    expect(w.removeFreeway(24, 40)).toBe(true);                   // a 2-tile hole at x 24–25: (23) and (26) are free ends
    expect(links(24, 40, TRUMPET, 0).lead).toBe(idx(26, 40));
    expect(links(25, 41, TRUMPET, 2).lead).toBe(idx(23, 40));
  });

  it('a run whose lead is on the other row joins too', () => {
    for (let x = 20; x <= 30; x++) {
      expect(w.layFreeway(x, 21, { kind: 'pair', side: LINK_N })).toBe(true);
      if (x > 20) expect(w.linkFreeway(idx(x, 21), LINK_W)).toBe(true);
    }
    expect(links(18, 20, TRUMPET, 0).lead).toBe(idx(20, 21));
  });
});

describe('pieces in the traffic system', () => {
  // Homes and shops in the west, industry in the east, on one long street along y = 10. A freeway
  // along y = 20 (partners y = 21), x 12–50. A ramp at each end, north of the run: low end on row 18,
  // high end on row 19, and a street from the low end up to the main street.
  const WEST = () => idx(14, 18), EAST = () => idx(48, 18);
  const MID_STREET = () => idx(30, 10), MID_LEAD = () => idx(30, 20);
  function town(): void {
    road(10, 2, 60);
    for (let x = 4; x <= 9; x++) zone(x, 9, ZONE_R, 2);
    for (let x = 4; x <= 6; x++) zone(x, 11, ZONE_C, 2);
    for (let x = 55; x <= 58; x++) zone(x, 9, ZONE_I, 3);
  }
  function freewayWithRamps(): void {
    runEast(12, 50, 20);
    for (const x of [14, 48]) {
      expect(w.placeBuilding(x, 18, RAMP, 1)).toBe(true);
      for (let y = 11; y <= 17; y++) expect(w.setRoad(x, y, ROAD_STREET)).toBe(true);
    }
  }

  it('two ramps carry the through traffic onto the freeway and off it', () => {
    town();
    const streetWas = trafficVolume(traffic(), MID_STREET());
    freewayWithRamps();
    const t = traffic();
    const onFreeway = freewayVolume(w, t, MID_LEAD());
    expect(onFreeway).toBeGreaterThan(1);
    expect(trafficVolume(t, MID_STREET())).toBeLessThan(streetWas * 0.5);
    // Everything on the freeway came through the west ramp and left through the east one.
    expect(freewayPieceVolume(t, WEST())).toBeCloseTo(onFreeway, 3);
    expect(freewayPieceVolume(t, EAST())).toBeCloseTo(onFreeway, 3);
    expect(freewayPieceLoad(t, WEST(), RAMP)).toBeCloseTo(onFreeway / P[RAMP].capacity, 5);
    expect(t.goods.volume[freewayNode(t, WEST())]).toBeGreaterThan(0);     // freight takes the ramp too
  });

  it('a ramp is where it jams: a small ramp sheds traffic back to the street though the freeway is empty', () => {
    town();
    freewayWithRamps();
    P[RAMP].capacity = 100000;
    const free = traffic();
    const wide = freewayVolume(w, free, MID_LEAD());
    const timeWide = free.jobs.field.dist[idx(6, 10)];
    P[RAMP].capacity = 1;
    transit = new TransitSystem();   // from scratch: costs ease toward a new balance number, they do not jump
    const tight = traffic();
    expect(freewayPieceLoad(tight, WEST(), RAMP)).toBeGreaterThan(1);
    expect(freewayVolume(w, tight, MID_LEAD())).toBeLessThan(wide * 0.9);
    expect(trafficVolume(tight, MID_STREET())).toBeGreaterThan(trafficVolume(free, MID_STREET()) + 0.5);
    expect(tight.jobs.field.dist[idx(6, 10)]).toBeGreaterThan(timeWide);
  });

  it('a piece\'s delay is what passing through it costs', () => {
    town();
    freewayWithRamps();
    P[RAMP].capacity = 100000;
    P[RAMP].time = 2;
    const a = traffic().jobs.field.dist[idx(14, 17)];              // the street tile at the west ramp's low end
    P[RAMP].time = 3;
    transit = new TransitSystem();   // from scratch, as above
    const b = traffic().jobs.field.dist[idx(14, 17)];
    expect(b - a).toBeCloseTo(2, 3);                                // two ramps, 1 tile more each
  });

  it('bulldozing a ramp cuts the freeway off at once, and undo joins it again', () => {
    town();
    freewayWithRamps();
    const t = traffic();
    expect(freewayVolume(w, t, MID_LEAD())).toBeGreaterThan(1);
    const version = t.version;
    const doze = new BulldozeCommand(48, 18);
    expect(doze.execute(w)).toBe(true);
    transit.refreshIfRoadsChanged(w);                              // a piece coming or going counts as a road edit
    expect(w.traffic!.version).toBeGreaterThan(version);
    const cut = traffic();
    expect(freewayVolume(w, cut, MID_LEAD())).toBe(0);
    expect(freewayPieceVolume(cut, EAST())).toBe(0);
    expect(freewayPieceVolume(cut, WEST())).toBe(0);                // a dead end carries nothing
    doze.undo(w);
    expect(freewayVolume(w, traffic(), MID_LEAD())).toBeGreaterThan(1);
  });

  it('a ramp built before its freeway joins when the freeway arrives', () => {
    town();
    for (const x of [14, 48]) {
      expect(w.placeBuilding(x, 18, RAMP, 1)).toBe(true);
      for (let y = 11; y <= 17; y++) expect(w.setRoad(x, y, ROAD_STREET)).toBe(true);
    }
    expect(trafficVolume(traffic(), freewayNode(w.traffic!, WEST()))).toBe(0);
    runEast(12, 50, 20);
    expect(freewayVolume(w, traffic(), MID_LEAD())).toBeGreaterThan(1);
  });

  it('a trumpet ends the freeway into a highway', () => {
    // The main street stops at x 20 and starts again at x 44; between them only the freeway joins west to east.
    road(10, 2, 20);
    road(10, 44, 60);
    for (let x = 4; x <= 9; x++) zone(x, 9, ZONE_R, 2);
    for (let x = 55; x <= 58; x++) zone(x, 9, ZONE_I, 3);
    expect(traffic().jobs.field.dist[idx(6, 10)]).toBe(Infinity);
    // Highways lead from each street down to row 20, where a trumpet meets each end of the run (x 26–38).
    for (let y = 11; y <= 20; y++) { w.setRoad(20, y, ROAD_HIGHWAY); w.setRoad(44, y, ROAD_HIGHWAY); }
    road(20, 21, 23, ROAD_HIGHWAY);
    road(20, 41, 43, ROAD_HIGHWAY);
    runEast(26, 38, 20);
    expect(w.placeBuilding(24, 20, TRUMPET, 0)).toBe(true);        // block x 24–25, run to its east, highway (23, 20) to its west
    expect(w.placeBuilding(40, 21, TRUMPET, 2)).toBe(true);        // block x 39–40, run to its west, highway (41, 21)… see below
    w.setRoad(41, 21, ROAD_HIGHWAY);
    const t = traffic();
    expect(t.jobs.field.dist[idx(6, 10)]).toBeLessThan(Infinity);
    const through = freewayVolume(w, t, idx(32, 20));
    expect(through).toBeGreaterThan(1);
    expect(freewayPieceVolume(t, idx(24, 20))).toBeCloseTo(through, 3);
    expect(freewayPieceVolume(t, idx(40, 21))).toBeCloseTo(through, 3);
    expect(freewayPieceLoad(t, idx(24, 20), TRUMPET)).toBeCloseTo(through / P[TRUMPET].capacity, 5);
  });

  it('with no freeway anywhere, a piece on its own changes nothing on the roads', () => {
    town();
    const before = Array.from(traffic().jobs.volume.subarray(0, w.traffic!.tiles));
    expect(w.placeBuilding(14, 18, RAMP, 1)).toBe(true);
    expect(Array.from(traffic().jobs.volume.subarray(0, w.traffic!.tiles))).toEqual(before);
  });
});

// Keep the direction names used (a reader's map of the rotations above).
void [LINK_N, LINK_E];
