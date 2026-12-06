// Freeways phase 7a (FREEWAY_DESIGN.md §8): a freeway entry point at the map's edge. A connection kind
// with a 2-tile mouth, joined by the end pair of a run, whose trips (export trucks, residents going out,
// day-trippers, tourists) enter and leave on the freeway's node. Debug-only: no map generates one.

import { describe, it, expect, beforeEach, afterEach } from 'vitest';
import type { World } from '../sim/World';
import { World as WorldClass } from '../sim/World';
import { TransitSystem } from '../sim/systems/TransitSystem';
import { freewayNode, freewayVolume, trafficVolume, type TrafficData } from '../sim/TrafficData';
import {
  addFreewayConnection, cleanConnections, connectionOn, connectionStatus, connectionTiles, connectionCounts, freewayEntryLead,
  isFreewayEntryTile, isJoined, openFreeways, openHighways, EDGE_W, EDGE_N,
} from '../sim/connections';
import { connectionExportIncome, connectionTradeAt, dayTrippers, regionalShoppers, visitorSpendingIncome } from '../sim/connectionTraffic';
import { commuters } from '../sim/commuters';
import { freewayPieceNumbers } from '../sim/freewayPieces';
import { gatewayCapacity, gatewayRoads } from '../sim/leisureTraffic';
import { freewayBlocker } from '../sim/freeway';
import { serialize, deserialize } from '../persistence/Serializer';
import { connectionRows, freewayRows } from '../ui/TileInfoPanel';
import { BUILDING_FREEWAY_RAMP as RAMP, BUILDING_PARK, ROAD_HIGHWAY, ROAD_STREET, ZONE_R, ZONE_C, ZONE_I } from '../sim/constants';
import { LINK_E, LINK_S, LINK_W } from '../sim/rail';
import { BALANCE } from '../data/balance';
import { landWorld } from './pcTestWorld';
import { CommandHistory } from '../commands/CommandHistory';
import { planFreeway } from '../input/freewayPlan';
import { buildFreeway } from '../input/InputController';

const T = BALANCE.transit as unknown as { flowInterval: number; buildings: Record<number, unknown> };
const F = BALANCE.connections.freeway;
const shippedRows = T.buildings;

let w: World;
let transit: TransitSystem;
let pass = 0;
const idx = (x: number, y: number) => w.grid.idx(x, y);
const zone = (x: number, y: number, z: number, level: number) => {
  w.layers.zone[idx(x, y)] = z; w.layers.devLevel[idx(x, y)] = level; w.layers.landValue[idx(x, y)] = 128;
};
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
// The point used below: on the west edge, its mouth the tiles (0, 20) and (0, 21).
const MOUTH = () => idx(0, 20);

beforeEach(() => {
  T.buildings = {};
  w = landWorld(64);
  w.connections = [];
  w.budget.money = 10_000_000;
  w.politics.peakPopulation = 1_000_000;
  transit = new TransitSystem();
  pass = 0;
});
afterEach(() => { T.buildings = shippedRows; });

describe('a freeway point', () => {
  it('is two edge tiles: its tile and the next one along the edge', () => {
    expect(addFreewayConnection(w, MOUTH())).toBe(true);
    const c = w.connections[0];
    expect(c).toEqual({ kind: 'freeway', tile: MOUTH(), edge: EDGE_W });
    expect(connectionTiles(w, c)).toEqual([idx(0, 20), idx(0, 21)]);
    expect(connectionOn(w, idx(0, 21))).toBe(c);                          // either tile finds it
    expect(addFreewayConnection(w, idx(30, 0))).toBe(true);               // on the north edge the mouth runs east
    expect(connectionTiles(w, w.connections[1])).toEqual([idx(30, 0), idx(31, 0)]);
    expect(w.connections[1].edge).toBe(EDGE_N);
    const s = connectionStatus(w).find((p) => p.tile === MOUTH())!;
    expect(s.tiles).toEqual([idx(0, 20), idx(0, 21)]);
    expect(s.joined).toBe(false);
  });

  it('cannot be added inside the map, at a corner, or over another point', () => {
    expect(addFreewayConnection(w, idx(10, 10))).toBe(false);
    expect(addFreewayConnection(w, idx(0, 62))).toBe(false);              // its second tile would be the corner
    expect(addFreewayConnection(w, MOUTH())).toBe(true);
    expect(addFreewayConnection(w, MOUTH())).toBe(false);
    expect(addFreewayConnection(w, idx(0, 19))).toBe(false);              // its second tile is the first point's
    expect(addFreewayConnection(w, idx(0, 21))).toBe(false);
    expect(w.connections.length).toBe(1);
    w.connections = [{ kind: 'highway', tile: idx(0, 41), edge: EDGE_W }];
    expect(addFreewayConnection(w, idx(0, 40))).toBe(false);              // a highway point is on its second tile
  });

  it('its mouth takes a freeway and nothing else; no other point takes a freeway', () => {
    expect(addFreewayConnection(w, MOUTH())).toBe(true);
    for (const y of [20, 21]) {
      expect(freewayBlocker(w, 0, y)).toBeNull();
      expect(w.setRoad(0, y, ROAD_HIGHWAY)).toBe(false);
      expect(w.setRoad(0, y, ROAD_STREET)).toBe(false);
      expect(w.setZone(0, y, ZONE_R)).toBe(false);
      expect(w.placeBuilding(0, y, BUILDING_PARK)).toBe(false);
      expect(w.layTrack(0, y)).toBe(false);
    }
    w.connections.push({ kind: 'highway', tile: idx(0, 40), edge: EDGE_W });
    expect(freewayBlocker(w, 0, 40)).toBe('blocked');
  });

  it('is joined by one pair lying across the mouth: the end of a run that comes to the edge', () => {
    expect(addFreewayConnection(w, MOUTH())).toBe(true);
    const c = w.connections[0];
    expect(isJoined(w, c)).toBe(false);
    runEast(0, 10, 20);                                                   // lead (0, 20), partner (0, 21): across the mouth
    expect(isJoined(w, c)).toBe(true);
    expect(freewayEntryLead(w, c)).toBe(idx(0, 20));
    expect(isFreewayEntryTile(w, idx(0, 20))).toBe(true);
    expect(isFreewayEntryTile(w, idx(0, 21))).toBe(false);                // the partner is no node
    expect(isFreewayEntryTile(w, idx(1, 20))).toBe(false);
    expect(openFreeways(w)).toEqual([c]);
    expect(openHighways(w)).toEqual([]);
  });

  it('is not joined by a pair that only touches it, or lies along the edge the other way', () => {
    expect(addFreewayConnection(w, MOUTH())).toBe(true);
    const c = w.connections[0];
    runEast(1, 10, 20);                                                   // stops one tile short of the edge
    expect(isJoined(w, c)).toBe(false);
    expect(w.layFreeway(0, 21, { kind: 'pair', side: LINK_S })).toBe(true);   // tiles (0, 21) and (0, 22): half on the mouth
    expect(isJoined(w, c)).toBe(false);
    w.removeFreeway(0, 21);
    expect(w.layFreeway(0, 20, { kind: 'pair', side: LINK_E })).toBe(false);  // (1, 20) already has the run
  });

  it('is saved and loaded, and a bad one is dropped on load', () => {
    expect(addFreewayConnection(w, MOUTH())).toBe(true);
    runEast(0, 5, 20);
    const loaded = deserialize(serialize(w));
    expect(loaded.connections).toEqual([{ kind: 'freeway', tile: MOUTH(), edge: EDGE_W }]);
    expect(isJoined(loaded, loaded.connections[0])).toBe(true);
    const W = 64, at = (x: number, y: number) => y * W + x;
    expect(cleanConnections([{ kind: 'freeway', tile: at(0, 62) }, { kind: 'freeway', tile: at(10, 10) }, { kind: 'freeway', tile: at(0, 30) }, { kind: 'rail', tile: at(0, 31) }, { kind: 'freeway', tile: at(0, 29) }], W, W))
      .toEqual([{ kind: 'freeway', tile: at(0, 30), edge: EDGE_W }]);     // a corner mouth, an inland one, then: a rail point on the mouth and a mouth overlapping it are both dropped
  });

  it('a small new map generates none; the size table knows only highway and rail points (freeway points: freewayPoints.test.ts)', () => {
    const fresh = new WorldClass(64, 64, 7);
    expect(fresh.connections.some((c) => c.kind === 'freeway')).toBe(false);
    expect(Object.keys(connectionCounts(128, 128)).sort()).toEqual(['highway', 'rail']);
  });
});

describe('what travels through an open freeway point', () => {
  // A street along y = 10 with homes, shops and industry on it. A street at x 15 leads down to a ramp (x 16–19, row 19) onto a freeway
  // along rows 20–21 that runs west to the map's edge, where the point is.
  function town(): void {
    for (let x = 2; x <= 40; x++) expect(w.setRoad(x, 10, ROAD_STREET)).toBe(true);
    for (let x = 4; x <= 9; x++) zone(x, 9, ZONE_R, 2);
    for (let x = 4; x <= 9; x++) zone(x, 11, ZONE_C, 3);
    for (let x = 30; x <= 35; x++) zone(x, 9, ZONE_I, 3);
    for (let y = 11; y <= 19; y++) expect(w.setRoad(15, y, ROAD_STREET)).toBe(true);
    expect(w.placeBuilding(16, 19, RAMP, 0)).toBe(true);                  // stub (16, 19) at the street's end, merge tile (19, 19) beside the lead row 20
  }

  it('export trucks drive out along the freeway, up to its room, and earn as at a highway point', () => {
    town();
    expect(addFreewayConnection(w, MOUTH())).toBe(true);
    expect(connectionExportIncome(w)).toBe(0);
    runEast(0, 20, 20);
    const t = traffic();
    const node = freewayNode(t, idx(0, 20));
    expect(t.exports.field.doorCap[node]).toBeCloseTo(F.exportTrucks * BALANCE.port.truckWeight, 5);
    expect(t.exports.field.doorLoad[node]).toBeGreaterThan(0);
    expect(t.exports.volume[freewayNode(t, idx(8, 20))]).toBeGreaterThan(0);   // the trucks are on the freeway
    const trade = connectionTradeAt(w, idx(0, 21))!;                      // asked at the mouth's second tile
    expect(trade.kind).toBe('freeway');
    expect(trade.open).toBe(true);
    expect(trade.exports).toBeGreaterThan(0);
    expect(trade.exports).toBeLessThanOrEqual(F.exportTrucks + 1e-6);
    expect(trade.exportCapacity).toBe(F.exportTrucks);
    expect(connectionExportIncome(w)).toBeCloseTo(trade.exports * BALANCE.port.exportIncomePerTrip, 5);
    expect(trade.commutersCapacity).toBe(BALANCE.connections.commuters.perFreeway);
  });

  it('residents travel out through it, and no more set out than it takes', () => {
    town();
    expect(addFreewayConnection(w, MOUTH())).toBe(true);
    runEast(0, 20, 20);
    const cfg = F as { residentsOut: number };
    const saved = cfg.residentsOut;
    try {
      const all = traffic();
      const node = freewayNode(all, idx(0, 20));
      const wanted = all.visitors.field.doorLoad[node];                   // with room to spare: everyone who wants to go
      expect(wanted).toBeGreaterThan(0);
      expect(all.visitors.field.stranded).toBeCloseTo(0, 6);
      cfg.residentsOut = wanted / 2;                                      // now room for half of them
      transit = new TransitSystem();
      const t = traffic();
      expect(t.visitors.field.doorLoad[node]).toBeGreaterThan(0);
      expect(t.visitors.field.doorLoad[node]).toBeLessThanOrEqual(wanted / 2 + wanted * 0.05);
      expect(t.visitors.field.stranded).toBeGreaterThan(wanted * 0.4);    // the rest stayed home
      expect(connectionTradeAt(w, MOUTH())!.residentsOut).toBeGreaterThan(0);
    } finally { cfg.residentsOut = saved; }
  });

  it('day-trippers and tourists come in on the freeway', () => {
    town();
    expect(addFreewayConnection(w, MOUTH())).toBe(true);
    expect(dayTrippers(w)).toBe(0);                                       // not joined: nobody comes
    expect(gatewayCapacity(w)).toBe(0);
    runEast(0, 20, 20);
    expect(gatewayCapacity(w)).toBe(F.visitors);
    expect(gatewayRoads(w)).toEqual([{ capacity: F.visitors, roads: [idx(0, 20)], level: 8 }]);
    const point = w.connections.find((c) => c.kind === 'freeway')!;
    const trips = dayTrippers(w) + regionalShoppers(w, point);
    expect(trips).toBeGreaterThan(0);
    const t = traffic();
    // The shoppers from outside drive the freeway from the edge to the ramp.
    expect(t.shopping.volume[freewayNode(t, idx(5, 20))]).toBeCloseTo(trips, 3);
    expect(freewayVolume(w, t, idx(5, 21))).toBeGreaterThan(0);
    expect(connectionTradeAt(w, MOUTH())!.dayTrippers).toBeCloseTo(trips, 5);
    expect(trafficVolume(t, idx(15, 14))).toBeGreaterThan(trips * 0.9);   // and come down the ramp's street
  });

  it('brings regional shoppers of its own on top of the day-trippers, up to its room (owner 2026-12-05)', () => {
    town();
    expect(addFreewayConnection(w, MOUTH())).toBe(true);
    const point = w.connections.find((c) => c.kind === 'freeway')!;
    expect(regionalShoppers(w, point)).toBe(0);                           // not joined: nobody comes
    runEast(0, 20, 20);
    const cfg = F as { shopPull: number; visitors: number };
    const saved = { ...cfg };
    try {
      const local = dayTrippers(w), regional = regionalShoppers(w, point);
      expect(regional).toBeGreaterThan(0);
      expect(regional).toBeGreaterThanOrEqual(local);                     // the local pull again, on top, while there is room
      expect(visitorSpendingIncome(w)).toBeCloseTo((local + regional) * BALANCE.connections.visitorSpend, 6);   // they all spend
      cfg.shopPull = 0;
      expect(regionalShoppers(w, point)).toBe(0);                         // off
      expect(dayTrippers(w)).toBe(local);                                 // the day-trippers do not depend on it
      cfg.shopPull = 100;
      expect(regionalShoppers(w, point)).toBeLessThanOrEqual(Math.floor(cfg.visitors - local));   // never past the point's room
      cfg.visitors = Math.floor(local);
      expect(regionalShoppers(w, point)).toBe(0);                         // no room left
      cfg.visitors = saved.visitors;
      point.unlockAt = 2_000_000;
      expect(regionalShoppers(w, point)).toBe(0);                         // locked
    } finally { cfg.shopPull = saved.shopPull; cfg.visitors = saved.visitors; point.unlockAt = 0; }
  });

  it('commuters drive in on the freeway to fill empty jobs, once the point is open and joined, and never past the ramp', () => {
    town();
    for (let x = 10; x <= 28; x++) zone(x, 9, ZONE_R, 3);               // enough local workers that outsiders may come
    for (let x = 30; x <= 39; x++) zone(x, 11, ZONE_I, 3);              // and more jobs than the town's homes fill
    expect(addFreewayConnection(w, MOUTH())).toBe(true);
    const mouth = w.connections.find((c) => c.kind === 'freeway')!;
    const settle = () => { for (let k = 0; k < 6; k++) traffic(); return commuters(w); };
    expect(settle().byFreeway.size).toBe(0);                             // not joined: nobody comes
    runEast(0, 20, 20);
    mouth.unlockAt = 2_000_000;                                           // joined but locked: nobody comes
    expect(settle().byFreeway.size).toBe(0);
    mouth.unlockAt = 0;
    const c = settle();
    const n = c.byFreeway.get(MOUTH()) ?? 0;
    expect(n).toBeGreaterThan(0);
    expect(n).toBeLessThanOrEqual(BALANCE.connections.commuters.perFreeway);
    expect(w.traffic!.jobs.volume[freewayNode(w.traffic!, idx(5, 20))]).toBeGreaterThanOrEqual(n - 1e-6);   // on the freeway
    expect(connectionTradeAt(w, MOUTH())!.commutersIn).toBe(n);
    // However many may come, they stop at what the ramp takes.
    const CM = BALANCE.connections.commuters as { perFreeway: number };
    const saved = CM.perFreeway;
    try {
      CM.perFreeway = 100_000;
      const big = settle().byFreeway.get(MOUTH()) ?? 0;
      const ramp = freewayPieceNumbers(RAMP).capacity * BALANCE.connections.commuters.entryLoadMax;
      expect(big).toBeLessThanOrEqual(ramp);
    } finally { CM.perFreeway = saved; }
  });

  it('carries nothing while the run does not reach the city, or in the tutorial city', () => {
    town();
    expect(addFreewayConnection(w, MOUTH())).toBe(true);
    runEast(0, 10, 20);                                                   // stops short of the ramp's merge tile at x 19
    const t = traffic();
    expect(t.exports.field.doorLoad[freewayNode(t, idx(0, 20))]).toBe(0);
    expect(connectionExportIncome(w)).toBe(0);
    runEast(11, 20, 20);
    expect(w.linkFreeway(idx(11, 20), LINK_W)).toBe(true);
    expect(traffic().exports.field.doorLoad[freewayNode(w.traffic!, idx(0, 20))]).toBeGreaterThan(0);
    w.tutorial = { step: 0 };
    expect(openFreeways(w)).toEqual([]);
    expect(connectionTradeAt(w, MOUTH())!.open).toBe(false);
  });

  it('the tool lines a run up with the mouth, whichever way it is drawn', () => {
    expect(addFreewayConnection(w, MOUTH())).toBe(true);                  // mouth (0, 20) and (0, 21)
    const history = new CommandHistory(w);
    // Drawn from inland to the edge along row 20: by the right-hand rule its second lane would be row 19,
    // half on the mouth. The plan puts it on row 21 instead.
    const plan = planFreeway(w, { tx: 10, ty: 20 }, { tx: 0, ty: 20 }, 'x');
    expect(plan.ok).toBe(true);
    expect(plan.tiles).toContainEqual({ tx: 0, ty: 21 });
    expect(plan.tiles).not.toContainEqual({ tx: 0, ty: 19 });
    expect(buildFreeway(w, history, { tx: 10, ty: 20 }, { tx: 0, ty: 20 }, 'x')).toBeNull();
    expect(isJoined(w, w.connections[0])).toBe(true);
    // Drawn along row 21, the lower mouth tile: also lined up (lead on row 21, partner on row 20).
    history.undo();
    expect(buildFreeway(w, history, { tx: 10, ty: 21 }, { tx: 0, ty: 21 }, 'x')).toBeNull();
    expect(isJoined(w, w.connections[0])).toBe(true);
    // Drawn out from the edge, it already lined up.
    history.undo();
    expect(buildFreeway(w, history, { tx: 0, ty: 20 }, { tx: 10, ty: 20 }, 'x')).toBeNull();
    expect(isJoined(w, w.connections[0])).toBe(true);
  });

  it('Inspect says how to join it, then what passes through', () => {
    town();
    expect(addFreewayConnection(w, MOUTH())).toBe(true);
    expect(connectionRows(w, idx(0, 21))).toContain('Run a freeway');
    runEast(0, 20, 20);
    traffic();
    expect(connectionRows(w, MOUTH())).not.toContain('Run a freeway');
  });
});

void LINK_E;

describe('Inspect on a joined freeway entry point', () => {
  it('the mouth shows the connection, not the open-end hint; the far open end shows the hint', () => {
    expect(addFreewayConnection(w, MOUTH())).toBe(true);
    runEast(0, 6, 20);
    expect(freewayEntryLead(w, w.connections[0])).toBeGreaterThanOrEqual(0);   // joined
    const hint = 'Open end';
    for (const y of [20, 21]) {
      const mouth = idx(0, y);
      expect(connectionRows(w, mouth)).toContain('Joined');
      expect(freewayRows(w, mouth)).not.toContain(hint);
    }
    // The run's far end is open: the hint is there, on both of its tiles.
    for (const y of [20, 21]) expect(freewayRows(w, idx(6, y))).toContain(hint);
    // The pairs between carry no hint.
    expect(freewayRows(w, idx(3, 20))).not.toContain(hint);
  });

  it('a run that does not reach a joined mouth still hints at its open end on the edge tile', () => {
    runEast(0, 6, 20);   // no point here: the end at the edge is an open end like any other
    expect(freewayRows(w, idx(0, 20))).toContain('Open end');
  });
});
