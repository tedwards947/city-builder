// Freeways phase 2 (FREEWAY_DESIGN.md): the freeway in the traffic system (TransitSystem). A lead
// tile is a node cars drive on, a run joins the roads only at a join, people and freight both use
// it, it has its own speed and capacity, and a partner tile shows its lead's traffic.

import { describe, it, expect, beforeEach, afterEach } from 'vitest';
import type { World } from '../sim/World';
import { TransitSystem } from '../sim/systems/TransitSystem';
import {
  addFreewayJoinProvider, freewayLoad, freewayNode, freewayVolume, freewayLeadFor, freewayCapacity, isCarNode,
  railVolume, trafficVolume, NODES_PER_TILE, type TrafficData,
} from '../sim/TrafficData';
import { routeFrom, routeTile } from '../render/TrafficOverlay';
import { BUILDING_STATION, ROAD_STREET, ZONE_R, ZONE_C, ZONE_I } from '../sim/constants';
import { LINK_E, LINK_N, LINK_S, LINK_W } from '../sim/rail';
import { BALANCE } from '../data/balance';
import { landWorld } from './pcTestWorld';
import { buildFreeway } from '../input/InputController';
import { isFreewayLead } from '../sim/freeway';
import { CommandHistory } from '../commands/CommandHistory';

const T = BALANCE.transit as unknown as { flowInterval: number; buildings: Record<number, unknown> };
const F = BALANCE.freeway as { capacity: number; speedMult: number };
const shipped = { ...F };
const shippedRows = T.buildings;

let w: World;
let transit: TransitSystem;
let pass = 0;
let joins: [number, number, number][] = [];
let unjoin: () => void = () => {};
const idx = (x: number, y: number) => w.grid.idx(x, y);
const zone = (x: number, y: number, z: number, level: number) => {
  w.layers.zone[idx(x, y)] = z; w.layers.devLevel[idx(x, y)] = level; w.layers.landValue[idx(x, y)] = 128;
};
const street = (y: number, x0: number, x1: number) => { for (let x = x0; x <= x1; x++) expect(w.setRoad(x, y, ROAD_STREET)).toBe(true); };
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

// Homes (and a few shops) in the west and industry in the east, on one long street along y = 10.
// A freeway runs beside it along y = 20 (partners on y = 21), from x 12 to x 50.
const HOME_ROAD = () => idx(6, 10);
const MID_STREET = () => idx(30, 10);
const MID_LEAD = () => idx(30, 20);
function town(): void {
  street(10, 2, 60);
  for (let x = 4; x <= 9; x++) zone(x, 9, ZONE_R, 2);
  for (let x = 4; x <= 6; x++) zone(x, 11, ZONE_C, 2);
  for (let x = 55; x <= 58; x++) zone(x, 9, ZONE_I, 3);
}
/** The freeway's two ends joined to the street, a tile's worth of ramp each. */
const joinEnds = () => { joins = [[idx(12, 20), idx(12, 10), 1], [idx(50, 20), idx(50, 10), 1]]; };

beforeEach(() => {
  T.buildings = {};
  w = landWorld(64);
  w.connections = [];
  transit = new TransitSystem();
  pass = 0;
  joins = [];
  unjoin = addFreewayJoinProvider((_world, add) => { for (const [lead, road, time] of joins) add(lead, road, time); });
});
afterEach(() => { unjoin(); Object.assign(F, shipped); T.buildings = shippedRows; });

describe('a freeway with nothing joining it', () => {
  it('carries nothing, and the roads are exactly as without it', () => {
    town();
    const before = traffic();
    const jobs = Array.from(before.jobs.volume.subarray(0, before.tiles));
    const time = before.jobs.field.dist[HOME_ROAD()];
    runEast(12, 50, 20);
    const t = traffic();
    expect(freewayVolume(w, t, MID_LEAD())).toBe(0);
    expect(Array.from(t.jobs.volume.subarray(0, t.tiles))).toEqual(jobs);
    expect(t.jobs.field.dist[HOME_ROAD()]).toBe(time);
    expect(t.jobs.field.dist[freewayNode(t, MID_LEAD())]).toBe(Infinity);
  });

  it('a join to something that is not a lead tile or not a road is ignored', () => {
    town();
    runEast(12, 50, 20);
    joins = [[idx(12, 21), idx(12, 10), 1], [idx(50, 20), idx(50, 12), 1], [idx(40, 30), idx(40, 10), 1]];   // a partner tile; no road; no freeway
    expect(freewayVolume(w, traffic(), MID_LEAD())).toBe(0);
  });
});

describe('a freeway joined to the street at both ends', () => {
  it('takes the through traffic off the street, people and freight alike', () => {
    town();
    const before = traffic();
    const streetWas = trafficVolume(before, MID_STREET());
    const timeWas = before.jobs.field.dist[HOME_ROAD()];
    expect(streetWas).toBeGreaterThan(1);
    runEast(12, 50, 20);
    joinEnds();
    const t = traffic();
    expect(t.jobs.volume[freewayNode(t, MID_LEAD())]).toBeGreaterThan(1);     // commuters
    expect(t.goods.volume[freewayNode(t, MID_LEAD())]).toBeGreaterThan(0.5);  // and the shops' goods: freight drives on it too
    expect(trafficVolume(t, MID_STREET())).toBeLessThan(streetWas * 0.2);
    expect(t.jobs.field.dist[HOME_ROAD()]).toBeLessThan(timeWas * 0.7);
    // The street between a home and the first join still carries them.
    expect(trafficVolume(t, idx(10, 10))).toBeGreaterThan(1);
  });

  it('a partner tile shows its lead tile\'s traffic, and a tile with no freeway shows none', () => {
    town();
    runEast(12, 50, 20);
    joinEnds();
    const t = traffic();
    const lead = trafficVolume(t, freewayNode(t, MID_LEAD()));
    expect(lead).toBeGreaterThan(1);
    expect(freewayVolume(w, t, idx(30, 21))).toBe(lead);
    expect(freewayLeadFor(w, idx(30, 21))).toBe(MID_LEAD());
    expect(trafficVolume(t, freewayNode(t, idx(30, 21)))).toBe(0);            // the partner is no node
    expect(freewayLoad(w, t, idx(30, 21))).toBeCloseTo(lead / freewayCapacity());
    expect(freewayVolume(w, t, idx(30, 25))).toBe(0);
    expect(freewayLeadFor(w, idx(30, 25))).toBe(-1);
  });

  it('a route over it holds car nodes that are not road tiles', () => {
    town();
    runEast(12, 50, 20);
    joinEnds();
    const t = traffic();
    const path = routeFrom(t.jobs.field, HOME_ROAD());
    const onFreeway = path.filter((node) => node >= t.tiles);
    expect(onFreeway.length).toBeGreaterThan(30);
    expect(onFreeway.every((node) => isCarNode(node, t.tiles))).toBe(true);
    expect(onFreeway.every((node) => Math.floor(routeTile(t.jobs.field, node) / 64) === 20)).toBe(true);
    expect(isCarNode(idx(5, 5), t.tiles)).toBe(true);
    for (const slot of [1, 2, 3]) expect(isCarNode(slot * t.tiles + 7, t.tiles)).toBe(false);   // track
    expect(t.jobs.field.dist.length).toBe(NODES_PER_TILE * t.tiles);
  });

  it('only stored links carry traffic: a gap in the run stops it', () => {
    town();
    for (let x = 12; x <= 50; x++) {
      expect(w.layFreeway(x, 20, { kind: 'pair', side: LINK_S })).toBe(true);
      if (x > 12 && x !== 31) expect(w.linkFreeway(idx(x, 20), LINK_W)).toBe(true);   // tiles 30 and 31 touch but are not joined
    }
    joinEnds();
    expect(freewayVolume(w, traffic(), MID_LEAD())).toBe(0);
    expect(w.linkFreeway(idx(31, 20), LINK_W)).toBe(true);
    expect(freewayVolume(w, traffic(), MID_LEAD())).toBeGreaterThan(1);
  });

  it('goes through a jog: two corner blocks back to back, as the tool lays them (owner 2026-12-05)', () => {
    town();
    w.budget.money = 10_000_000;
    w.politics.peakPopulation = 1_000_000;
    // East along rows 20–21, off south at x 30, and on east along rows 22–23: the tightest jog, two tiles sideways.
    const trail: { tx: number; ty: number }[] = [];
    for (let x = 12; x <= 30; x++) trail.push({ tx: x, ty: 20 });
    trail.push({ tx: 30, ty: 21 });
    for (let x = 30; x <= 50; x++) trail.push({ tx: x, ty: 22 });
    expect(buildFreeway(w, new CommandHistory(w), { tx: 12, ty: 20 }, { tx: 50, ty: 22 }, 'x', trail)).toBeNull();
    const cornerTiles = Array.from(w.layers.freeway.keys()).filter((i) => (w.layers.freeway[i] & 0x110) === 0x110);
    expect(cornerTiles.length).toBe(8);
    expect(isFreewayLead(w, idx(50, 22))).toBe(true);
    joins = [[idx(12, 20), idx(12, 10), 1], [idx(50, 22), idx(50, 10), 1]];
    const t = traffic();
    for (const i of cornerTiles) expect(freewayVolume(w, t, i)).toBeGreaterThan(1);
    expect(freewayVolume(w, t, idx(20, 20))).toBeGreaterThan(1);
    expect(freewayVolume(w, t, idx(40, 22))).toBeGreaterThan(1);
    expect(freewayLinksOk()).toBe(true);
  });

  it('goes round a corner', () => {
    town();
    // East along rows 20–21 to x 39, a corner at (40, 20)–(41, 21), then north up columns 40–41 to y 14.
    runEast(12, 39, 20);
    expect(w.layFreeway(40, 20, { kind: 'corner', inner: 0, leadInner: true })).toBe(true);
    expect(w.linkFreeway(idx(40, 20), LINK_W)).toBe(true);
    for (let y = 19; y >= 14; y--) {
      expect(w.layFreeway(40, y, { kind: 'pair', side: LINK_E })).toBe(true);
      expect(w.linkFreeway(idx(40, y), LINK_S)).toBe(true);
    }
    joins = [[idx(12, 20), idx(12, 10), 1], [idx(40, 14), idx(40, 10), 1]];
    const t = traffic();
    expect(freewayVolume(w, t, idx(40, 20))).toBeGreaterThan(1);      // the corner's lead tile
    expect(freewayVolume(w, t, idx(41, 21))).toBeGreaterThan(1);      // and its outer tiles show it
    expect(freewayVolume(w, t, idx(40, 16))).toBeGreaterThan(1);
    expect(freewayLinksOk()).toBe(true);
  });

  it('is faster than a street by its speed, and slows when over its capacity', () => {
    town();
    runEast(12, 50, 20);
    joinEnds();
    F.capacity = 100000;
    const free = traffic();
    const a = freewayNode(free, idx(20, 20)), b = freewayNode(free, idx(40, 20));
    expect(free.jobs.field.dist[a] - free.jobs.field.dist[b]).toBeCloseTo(20 / F.speedMult, 3);
    const fullFlow = trafficVolume(free, freewayNode(free, MID_LEAD()));
    const streetFree = trafficVolume(free, MID_STREET());
    F.capacity = 2;
    const jammed = traffic();
    expect(jammed.jobs.field.dist[a] - jammed.jobs.field.dist[b]).toBeGreaterThan(20 / F.speedMult * 1.5);
    expect(freewayLoad(w, jammed, MID_LEAD())).toBeGreaterThan(1);
    // Slow enough (barely faster than a street when empty), a jammed freeway sends traffic back to the street.
    F.speedMult = 1.1;
    const slow = traffic();
    expect(trafficVolume(slow, freewayNode(slow, MID_LEAD()))).toBeLessThan(fullFlow * 0.9);
    expect(trafficVolume(slow, MID_STREET())).toBeGreaterThan(streetFree + 0.5);
  });

  it('taking it down puts the traffic back on the street at once', () => {
    town();
    const streetWas = trafficVolume(traffic(), MID_STREET());
    runEast(12, 50, 20);
    joinEnds();
    const t = traffic();
    expect(trafficVolume(t, MID_STREET())).toBeLessThan(streetWas * 0.2);
    const version = t.version;
    expect(w.removeFreeway(30, 20)).toBe(true);
    transit.refreshIfRoadsChanged(w);                                  // a freeway edit counts as a road edit
    expect(w.traffic!.version).toBeGreaterThan(version);
    const after = traffic();
    expect(trafficVolume(after, MID_STREET())).toBeCloseTo(streetWas, 3);
    for (let x = 12; x <= 50; x++) expect(trafficVolume(after, freewayNode(after, idx(x, 20)))).toBe(0);
  });
});

describe('freeways and rail together', () => {
  it('riders still board where a freeway join stands on the same street, and freight still never rides', () => {
    // A suburb and a town joined only by rail (as in railTraffic.test.ts), plus a freeway that leads nowhere.
    street(10, 2, 12);
    for (let x = 4; x <= 9; x++) zone(x, 9, ZONE_R, 2);
    for (let x = 10; x <= 11; x++) zone(x, 9, ZONE_C, 2);
    street(10, 48, 60);
    for (let x = 55; x <= 58; x++) zone(x, 9, ZONE_I, 3);
    for (const x of [4, 50]) {
      expect(w.placeBuilding(x, 12, BUILDING_STATION)).toBe(true);
      expect(w.layTrack(x + 3, 12)).toBe(true);
      expect(w.setRoad(x + 1, 11, ROAD_STREET)).toBe(true);
    }
    for (let x = 8; x <= 49; x++) expect(w.layTrack(x, 12)).toBe(true);
    runEast(5, 30, 20);
    joins = [[idx(5, 20), idx(5, 10), 1]];                             // on the street the station's stub meets
    const t = traffic();
    expect(railVolume(t, idx(30, 12))).toBeGreaterThan(1);             // commuters ride
    expect(t.goods.volume[t.tiles + idx(30, 12)]).toBe(0);             // goods do not
    expect(t.goods.field.stranded).toBeGreaterThan(0);
    expect(freewayVolume(w, t, idx(20, 20))).toBe(0);                  // a dead end carries nothing
    expect(t.jobs.field.dist[freewayNode(t, idx(20, 20))]).toBeLessThan(Infinity);   // though it can be reached
  });
});

/** Every lead tile's links point at lead tiles that link back. */
function freewayLinksOk(): boolean {
  const fw = w.layers.freeway, width = w.grid.width;
  for (let i = 0; i < fw.length; i++) {
    if (!(fw[i] & 0x10)) continue;
    for (const [bit, step, back] of [[LINK_N, -width, LINK_S], [LINK_S, width, LINK_N], [LINK_E, 1, LINK_W], [LINK_W, -1, LINK_E]] as const) {
      if ((fw[i] & bit) && (!(fw[i + step] & back) || ((fw[i] ^ fw[i + step]) & 0x20))) return false;
    }
  }
  return true;
}
