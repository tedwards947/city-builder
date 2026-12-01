// Commuters (CONNECTIONS_DESIGN.md Q2 options B and C, sim/commuters.ts): people from
// the next town drive in at an open highway point (or ride in by rail) to fill jobs the city's own
// workers leave empty, and count as extra workers in the growth formula.

import { describe, it, expect, beforeEach, afterEach } from 'vitest';
import type { World } from '../sim/World';
import { BALANCE } from '../data/balance';
import { BUILDING_STATION, RAIL_GROUND, ROAD_HIGHWAY, ROAD_NONE, ROAD_STREET, ZONE_C, ZONE_I, ZONE_R } from '../sim/constants';
import { TransitSystem } from '../sim/systems/TransitSystem';
import { LandValueSystem } from '../sim/systems/LandValueSystem';
import { resetConnections } from '../sim/connections';
import { connectionTradeAt } from '../sim/connectionTraffic';
import { commuters, commuterWorkerLevels, roadEntries } from '../sim/commuters';
import { railNode, railVolume, roadCapacity, trafficVolume } from '../sim/TrafficData';
import { openRails } from '../sim/connectionRail';
import { landWorld } from './pcTestWorld';

const FLOW = BALANCE.transit.flowInterval;
const CM = BALANCE.connections.commuters as { perEntry: number; workerWeight: number; entryLoadMax: number; rail: number };
const SIZE = 128, ROW = 64;
const POINT = ROW * SIZE;
/** The first city road the highway meets: the end of the entry. */
const MEET = POINT + 9;

let w: World;
let transit: TransitSystem;
let pass = 0;
const saved = { ...CM };
const zone = (x: number, y: number, z: number, level: number) => {
  const i = w.grid.idx(x, y);
  w.layers.zone[i] = z; w.layers.devLevel[i] = level; w.layers.landValue[i] = 128;
};
const homes = (x: number, n: number, level = 2) => { for (let k = 0; k < n; k++) zone(x + k, ROW + 1, ZONE_R, level); };
const industry = (x: number, n: number, level = 2) => { for (let k = 0; k < n; k++) zone(x + k, ROW - 1, ZONE_I, level); };
const traffic = () => { w.tick = ++pass * FLOW; transit.update(w); return w.traffic!; };
/** Passes until the commuters stop changing (each pass decides from the one before). */
const settle = (n = 6) => { for (let k = 0; k < n; k++) traffic(); return commuters(w); };

// A highway in from the west edge (x 0–8), then a street along the row; homes below it, industry above.
beforeEach(() => {
  w = landWorld(SIZE);
  for (let x = 0; x <= 8; x++) w.setRoad(x, ROW, ROAD_HIGHWAY);
  for (let x = 9; x <= 110; x++) w.setRoad(x, ROW, ROAD_STREET);
  resetConnections(w);
  transit = new TransitSystem();
  pass = 0;
});
afterEach(() => { Object.assign(CM, saved); });

describe('commuters', () => {
  it('drive in at the open highway point to fill empty jobs, as job trips from its tile', () => {
    homes(40, 40, 3); industry(40, 60, 3);
    expect(roadEntries(w).map((c) => c.tile)).toEqual([POINT]);
    const c = settle();
    expect(c.emptyJobs).toBeGreaterThan(0);
    const n = c.byRoad.get(POINT) ?? 0;
    expect(n).toBeGreaterThan(0);
    expect(n).toBeLessThanOrEqual(CM.perEntry);
    expect(c.total).toBe(n);
    // They are on the road: the highway carries their job trips.
    expect(w.traffic!.jobs.volume[POINT + 1]).toBeGreaterThanOrEqual(n - 1e-6);
    expect(connectionTradeAt(w, POINT)).toMatchObject({ commutersIn: n, commutersCapacity: CM.perEntry });
  });

  it('never push the entry over its limit, and skip an entry already full', () => {
    homes(40, 40, 3); industry(40, 60, 3);
    homes(9, 6, 2);   // some traffic of the city's own on the street the highway meets
    const c = settle();
    expect(c.total).toBeGreaterThan(0);
    const t = w.traffic!, cap = roadCapacity(ROAD_STREET);
    for (const i of [POINT, MEET]) expect(trafficVolume(t, i) / roadCapacity(w.layers.roadClass[i])).toBeLessThanOrEqual(CM.entryLoadMax + 1e-6);
    // The street they meet (20 a tick) is the limit here, not the 30 a point.
    expect(c.total).toBeLessThan(CM.perEntry);
    // An entry already loaded past the limit by the city's own traffic gets none.
    const own = trafficVolume(t, MEET) - c.total;
    expect(own).toBeGreaterThan(0);
    CM.entryLoadMax = own / cap * 0.9;
    expect(settle().total).toBe(0);
  });

  it('no more than the empty job room', () => {
    homes(40, 10, 2);
    const c0 = settle();
    // Just enough industry for a few more trips than the homes send.
    industry(40, 3, 1);
    const c = settle();
    expect(c.total).toBeLessThanOrEqual(Math.floor(c.emptyJobs) + 1e-6);
    expect(c0.total).toBe(0);   // no industry, no jobs to fill
  });

  it('counted at workerWeight each, they never outnumber the local workers', () => {
    homes(40, 12, 2); industry(40, 60, 3);
    const c = settle();
    expect(c.total).toBeGreaterThan(0);
    expect(c.total * CM.workerWeight).toBeLessThanOrEqual(c.localWorkers + 1e-6);
  });

  it('count as workers in the growth formula: more industry demand, housing demand unchanged', () => {
    homes(40, 30, 2); industry(40, 60, 3);
    settle();
    expect(commuterWorkerLevels(w)).toBeGreaterThan(0);
    const lv = new LandValueSystem();
    lv.update(w);
    const on = { i: w.stats.iDemand, r: w.stats.rDemand };
    CM.perEntry = 0;
    lv.update(w);
    expect(commuterWorkerLevels(w)).toBe(0);
    expect(on.i).toBeGreaterThan(w.stats.iDemand);
    expect(on.r).toBe(w.stats.rDemand);
  });

  it('none without an open point, in the tutorial, or at perEntry 0', () => {
    homes(40, 40, 3); industry(40, 60, 3);
    expect(settle().total).toBeGreaterThan(0);
    CM.perEntry = 0;
    expect(settle().total).toBe(0);
    Object.assign(CM, saved);
    w.tutorial = { step: 0 };
    expect(settle().total).toBe(0);
    w.tutorial = undefined;
    w.setRoad(0, ROW, ROAD_NONE);
    expect(settle().total).toBe(0);
    expect(connectionTradeAt(w, POINT)).toMatchObject({ commutersIn: 0 });
  });

  it('a loaded city has none until its first traffic pass', () => {
    homes(40, 10, 1); industry(40, 60, 3);
    expect(commuters(w).total).toBe(0);
  });
});

// Option C: commuters riding in at a rail point. Track in from the west edge (x 0–29) to a station
// at x 30–32, a street along y = ROW − 2 (x 20–90) with homes below it and industry above.
describe('commuters by rail', () => {
  const RC = BALANCE.connections.rail as { visitors: number };
  const savedRail = { ...RC };
  beforeEach(() => {
    w = landWorld(SIZE);
    for (let x = 0; x <= 29; x++) expect(w.layTrack(x, ROW)).toBe(true);
    for (let x = 20; x <= 90; x++) w.setRoad(x, ROW - 2, ROAD_STREET);
    resetConnections(w);
    expect(w.placeBuilding(30, ROW, BUILDING_STATION)).toBe(true);
    expect(w.setRoad(31, ROW - 1, ROAD_STREET)).toBe(true);
    transit = new TransitSystem();
    pass = 0;
  });
  afterEach(() => { Object.assign(RC, savedRail); });
  const row = (y: number, x: number, n: number, z: number, level: number) => { for (let k = 0; k < n; k++) zone(x + k, y, z, level); };

  it('ride in from the rail point\'s track to fill empty jobs: riders on the line', () => {
    row(ROW - 1, 40, 40, ZONE_R, 3); row(ROW - 3, 40, 50, ZONE_I, 3);
    expect(openRails(w).map((c) => c.tile)).toEqual([POINT]);
    const c = settle(12);
    const n = c.byRail.get(POINT) ?? 0;
    expect(n).toBeGreaterThan(0);
    expect(n).toBeLessThanOrEqual(CM.rail);
    expect(c.byRoad.size).toBe(0);
    expect(c.total * CM.workerWeight).toBeLessThanOrEqual(c.localWorkers + 1e-6);
    // On the track: the line carries their job trips.
    expect(w.traffic!.jobs.volume[railNode(w.traffic!, POINT + 5, RAIL_GROUND)]).toBeGreaterThanOrEqual(n - 1e-6);
    expect(railVolume(w.traffic!, POINT + 5)).toBeGreaterThanOrEqual(n - 1e-6);
    expect(connectionTradeAt(w, POINT)).toMatchObject({ kind: 'rail', commutersIn: n, commutersCapacity: CM.rail });
  });

  it('share the point\'s room with the visitors, who come first', () => {
    row(ROW - 1, 40, 40, ZONE_R, 3); row(ROW - 3, 40, 50, ZONE_I, 3);
    row(ROW - 3, 20, 10, ZONE_C, 3);   // shops: day-trippers ride in too
    RC.visitors = 12;
    const c = settle(12);
    const visitors = connectionTradeAt(w, POINT)!;
    expect(visitors.dayTrippers).toBeGreaterThan(0);
    expect(c.byRail.get(POINT) ?? 0).toBeLessThanOrEqual(Math.floor(RC.visitors - visitors.visitorsIn - visitors.dayTrippers) + 1e-6);
    RC.visitors = Math.floor(visitors.dayTrippers);   // no room left
    expect(settle(12).byRail.get(POINT) ?? 0).toBe(0);
  });

  it('none at rail 0, or with the line not open', () => {
    row(ROW - 1, 40, 40, ZONE_R, 3); row(ROW - 3, 40, 50, ZONE_I, 3);
    CM.rail = 0;
    expect(settle(12).total).toBe(0);
    Object.assign(CM, saved);
    w.setRoad(31, ROW - 1, ROAD_NONE);   // the station loses its road: the line is not open
    expect(settle(12).total).toBe(0);
  });
});
