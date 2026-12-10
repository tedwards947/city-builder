// Service coverage crosses freeways (sim/serviceWalk.ts; owner report 2026-12-10: an island joined to the city only
// by a freeway had power and water but no police, though the city had a Police Headquarters). The police, fire,
// schools and hospitals get on and off where cars do: ramps, freeway ends, cloverleafs. Parks do not cross.

import './pcOffBaseline';
import { describe, it, expect, beforeEach, afterEach } from 'vitest';
import type { World } from '../sim/World';
import { ServiceSystem, computeServiceCoverage, serviceCoverageTiles } from '../sim/systems/ServiceSystem';
import { serviceCrossesFreeways, serviceFreewayGraph } from '../sim/serviceWalk';
import { WHOLE_CITY } from '../sim/capstones';
import {
  BUILDING_FREEWAY_RAMP as RAMP, BUILDING_POLICE, BUILDING_POLICE_HQ, BUILDING_FIRE_HQ, BUILDING_PARK, BUILDING_SCHOOL, BUILDING_HOSPITAL, ROAD_STREET,
} from '../sim/constants';
import { LINK_S, LINK_W } from '../sim/rail';
import { BALANCE } from '../data/balance';
import { landWorld, home } from './pcTestWorld';

let w: World;
let sys: ServiceSystem;
const shipped = BALANCE.service.freewayTilesPerStep;
const idx = (x: number, y: number) => w.grid.idx(x, y);
const street = (x0: number, y0: number, x1: number, y1: number) => {
  for (let y = y0; y <= y1; y++) for (let x = x0; x <= x1; x++) expect(w.setRoad(x, y, ROAD_STREET)).toBe(true);
};
const policed = (x: number, y: number) => { sys.update(w); return w.layers.police[idx(x, y)] === 1; };

// West town: a street on row 10 (x 2–30). East town: a street on row 10 (x 60–90), homes south of it.
// A freeway on rows 20–21 (x 24–66) with a ramp at each end, and a street from each ramp's stub up to its town
// (x = 23 and x = 67, rows 11–19). No street stands beside a deck: only the ramps join it.
beforeEach(() => {
  w = landWorld(96);
  w.connections = [];
  w.budget.money = 10_000_000;
  w.politics.peakPopulation = 1_000_000;   // a city that has unlocked freeways
  sys = new ServiceSystem();
  street(2, 10, 30, 10);
  street(60, 10, 90, 10);
  for (let x = 70; x <= 88; x += 2) home(w, x, 11, 2);
});
afterEach(() => { Object.assign(BALANCE.service, { freewayTilesPerStep: shipped }); });

function freeway(): void {
  for (let x = 24; x <= 66; x++) {
    expect(w.layFreeway(x, 20, { kind: 'pair', side: LINK_S })).toBe(true);
    if (x > 24) expect(w.linkFreeway(idx(x, 20), LINK_W)).toBe(true);
  }
  street(23, 11, 23, 19);
  street(67, 11, 67, 19);
}
const ramps = () => {
  expect(w.placeBuilding(24, 19, RAMP, 0)).toBe(true);
  expect(w.placeBuilding(66, 19, RAMP, 2)).toBe(true);
};

describe('service coverage crosses freeways', () => {
  it('a Police Headquarters covers a town joined to it only by a freeway and its ramps, and loses it with the ramp or the deck', () => {
    expect(w.placeBuilding(4, 11, BUILDING_POLICE_HQ)).toBe(true);
    expect(policed(5, 9)).toBe(true);
    expect(policed(80, 11)).toBe(false);
    freeway();
    expect(serviceFreewayGraph(w)).toBeNull();                    // a deck with no way on joins nothing
    expect(policed(80, 11)).toBe(false);
    ramps();
    expect(policed(80, 11)).toBe(true);
    expect(policed(5, 9)).toBe(true);
    // The deck covers nothing itself: land beside it, away from any road, is not policed.
    expect(policed(45, 22)).toBe(false);
    expect(policed(45, 19)).toBe(false);

    // A deck pair goes from the middle (no road or building changed): the east town is on its own again at once.
    expect(w.removeFreeway(45, 20)).toBe(true);
    expect(policed(80, 11)).toBe(false);
    expect(w.layFreeway(45, 20, { kind: 'pair', side: LINK_S })).toBe(true);
    expect(w.linkFreeway(idx(45, 20), LINK_W)).toBe(true);
    expect(w.linkFreeway(idx(46, 20), LINK_W)).toBe(true);
    expect(policed(80, 11)).toBe(true);
    // A ramp goes.
    expect(w.clearTile(66, 19)).toBeTruthy();
    expect(policed(80, 11)).toBe(false);
    expect(policed(5, 9)).toBe(true);
  });

  it('a station reaches along a freeway by its range: deck tiles count as a fraction of a road step', () => {
    freeway();
    ramps();
    expect(w.placeBuilding(22, 9, BUILDING_POLICE)).toBe(true);
    // Shipped: 15 road steps. 9 or 10 to the ramp, 36 deck tiles (9 steps and a bit), 1 off: out of reach.
    expect(BALANCE.service.coverageRange[BUILDING_POLICE]).toBe(15);
    expect(policed(24, 12)).toBe(true);                           // beside the west ramp's street
    expect(policed(68, 18)).toBe(false);                          // beside the east ramp's street
    expect(policed(80, 11)).toBe(false);

    // The distance, read from a walk with a longer range.
    const dist = new Map<number, number>();
    computeServiceCoverage(w, 22, 9, BUILDING_POLICE, 40, dist);
    const on = dist.get(idx(23, 19))!;                            // the road at the west ramp's stub
    expect(on).toBeGreaterThanOrEqual(9);
    expect(on).toBeLessThanOrEqual(10);
    const off = dist.get(idx(67, 19))!;
    expect(off).toBeGreaterThanOrEqual(on + 10);                 // 36 deck tiles at 4 a step, and 1 off
    expect(off).toBeLessThanOrEqual(on + 12);
    expect(dist.get(idx(67, 10))).toBe(off + 8);                  // then by street again, a step a tile (a tile's distance is that of the nearest road tile it is on or beside: (67, 11))
    // A deck tile a full step: 10 + 36 and more.
    Object.assign(BALANCE.service, { freewayTilesPerStep: 1 });
    const slow = new Map<number, number>();
    computeServiceCoverage(w, 22, 9, BUILDING_POLICE, 60, slow);
    expect(slow.get(idx(67, 19))!).toBeGreaterThanOrEqual(47);
  });

  it('a station near a short freeway covers the far side within its range', () => {
    // A second, short run on rows 30–31 (x 24–36), ramps at its ends, streets from the stubs: (23, 22–29) west, east (37, 29) on to a street on row 28.
    for (let x = 24; x <= 36; x++) {
      expect(w.layFreeway(x, 30, { kind: 'pair', side: LINK_S })).toBe(true);
      if (x > 24) expect(w.linkFreeway(idx(x, 30), LINK_W)).toBe(true);
    }
    expect(w.placeBuilding(24, 29, RAMP, 0)).toBe(true);
    expect(w.placeBuilding(36, 29, RAMP, 2)).toBe(true);
    street(20, 29, 23, 29);
    street(37, 29, 37, 29);
    street(37, 28, 50, 28);
    home(w, 44, 27, 2);
    expect(policed(44, 27)).toBe(false);
    expect(w.placeBuilding(20, 28, BUILDING_POLICE)).toBe(true);  // 3 steps to the ramp, 6 deck tiles, 1 off, 8 along the street: inside 15
    expect(policed(44, 27)).toBe(true);
  });

  it('the three walks agree, and the fire service, schools and hospitals cross as the police do', () => {
    freeway();
    ramps();
    for (const kind of [BUILDING_POLICE_HQ, BUILDING_FIRE_HQ]) {
      const a = computeServiceCoverage(w, 22, 9, kind, WHOLE_CITY);
      const b = serviceCoverageTiles(w, 22, 9, kind, WHOLE_CITY);
      expect([...b].sort((x, y) => x - y)).toEqual([...a].sort((x, y) => x - y));
      expect(a.has(idx(80, 11))).toBe(true);
    }
    const dist = new Map<number, number>();
    const set = computeServiceCoverage(w, 22, 9, BUILDING_POLICE, 40, dist);
    expect(w.placeBuilding(22, 9, BUILDING_POLICE)).toBe(true);
    const saved = BALANCE.service.coverageRange[BUILDING_POLICE];
    BALANCE.service.coverageRange[BUILDING_POLICE] = 40;
    try {
      const reach = sys.reachOf(w, 22, 9, BUILDING_POLICE);
      expect([...reach.tiles]).toEqual([...set]);                 // the same tiles in the same order
      expect([...reach.dist]).toEqual([...reach.tiles].map((t) => dist.get(t)));
    } finally { BALANCE.service.coverageRange[BUILDING_POLICE] = saved; }
    for (const kind of [BUILDING_SCHOOL, BUILDING_HOSPITAL]) {
      expect(serviceCrossesFreeways(kind)).toBe(true);
      expect(computeServiceCoverage(w, 22, 9, kind, 60).has(idx(80, 11))).toBe(true);
    }
  });

  it('parks do not cross, and a street that only passes under a deck does not get on', () => {
    freeway();
    ramps();
    expect(serviceCrossesFreeways(BUILDING_PARK)).toBe(false);
    expect(computeServiceCoverage(w, 22, 9, BUILDING_PARK, 200).has(idx(80, 11))).toBe(false);
    expect(computeServiceCoverage(w, 22, 9, BUILDING_POLICE, 200).has(idx(80, 11))).toBe(true);
    // A third town south of the deck, its street running under the deck and stopping short of the others'.
    street(45, 14, 45, 40);
    home(w, 46, 38, 2);
    expect(computeServiceCoverage(w, 22, 9, BUILDING_POLICE, 200).has(idx(46, 38))).toBe(false);
  });
});
