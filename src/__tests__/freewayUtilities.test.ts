// Freeways carry power, water and sewage (owner 2026-12-10; NetworkSystem): a freeway run and the interchange
// pieces make ONE utility network of the road networks they join. The deck itself feeds no lot.

import './pcOffBaseline';
import { describe, it, expect, beforeEach } from 'vitest';
import type { World } from '../sim/World';
import { createSystems, refreshCoverage, type SimSystems } from '../sim/createSystems';
import { spreadUncached } from '../sim/systems/utilityCoverage';
import { freewayPieceLinks } from '../sim/freewayPieces';
import {
  BUILDING_FREEWAY_RAMP as RAMP, BUILDING_POWER_PLANT, BUILDING_WATER_TOWER, BUILDING_SEWAGE_PLANT, ROAD_STREET,
} from '../sim/constants';
import { LINK_S, LINK_W } from '../sim/rail';
import { BALANCE } from '../data/balance';
import { landWorld, home } from './pcTestWorld';

let w: World;
let sim: SimSystems;
const idx = (x: number, y: number) => w.grid.idx(x, y);
const street = (x0: number, y0: number, x1: number, y1: number) => {
  for (let y = y0; y <= y1; y++) for (let x = x0; x <= x1; x++) expect(w.setRoad(x, y, ROAD_STREET)).toBe(true);
};
/** A straight run heading east: leads on row `y`, partners on row `y + 1`, joined end to end. */
function runEast(x0: number, x1: number, y: number): void {
  for (let x = x0; x <= x1; x++) {
    expect(w.layFreeway(x, y, { kind: 'pair', side: LINK_S })).toBe(true);
    if (x > x0) expect(w.linkFreeway(idx(x, y), LINK_W)).toBe(true);
  }
}
const refresh = () => refreshCoverage(w, sim);
const powered = (x: number, y: number) => w.layers.power[idx(x, y)] === 1;

beforeEach(() => {
  w = landWorld(64);
  w.connections = [];
  w.budget.money = 10_000_000;
  w.politics.peakPopulation = 1_000_000;   // a city that has unlocked freeways
  sim = createSystems();
});

/** West town: a street on row 10 (x 2–20) with a power plant, a water tower and a sewage plant. East town: a street on row 10 (x 44–60) with homes and no plant. */
function twoTowns(): void {
  street(2, 10, 20, 10);
  street(44, 10, 60, 10);
  expect(w.placeBuilding(4, 9, BUILDING_POWER_PLANT)).toBe(true);
  expect(w.placeBuilding(8, 9, BUILDING_WATER_TOWER)).toBe(true);
  expect(w.placeBuilding(11, 9, BUILDING_SEWAGE_PLANT)).toBe(true);
  for (let x = 46; x <= 58; x += 2) home(w, x, 11, 2);
}

describe('freeways carry the utilities', () => {
  it('two towns joined only by a freeway and its ramps share one plant: power, water and sewage', () => {
    twoTowns();
    refresh();
    expect(powered(5, 11)).toBe(true);
    expect(powered(50, 11)).toBe(false);                          // the east town has no plant
    // A freeway between them (row 20), a ramp at each end, and a street from each ramp's stub up to its town.
    // The run begins and ends at the ramps, so no street stands beside a deck: only the ramps join it.
    runEast(14, 48, 20);
    expect(w.placeBuilding(14, 19, RAMP, 0)).toBe(true);
    expect(w.placeBuilding(48, 19, RAMP, 2)).toBe(true);
    street(13, 11, 13, 19);
    street(49, 11, 49, 19);
    for (const [x, rot] of [[14, 0], [48, 2]]) {
      const l = freewayPieceLinks(w, x, 19, RAMP, rot);
      expect(l.leads.length).toBeGreaterThan(0);
      expect(l.roads.length).toBeGreaterThan(0);
    }
    refresh();
    for (const layer of [w.layers.power, w.layers.water, w.layers.sewage]) {
      expect(layer[idx(50, 11)]).toBe(1);
      expect(layer[idx(5, 11)]).toBe(1);
    }
    expect(w.layers.roadNet[idx(50, 10)]).toBe(w.layers.roadNet[idx(5, 10)]);

    // Take a ramp away: the east town is on its own again, at once (no road changed).
    expect(w.clearTile(48, 19)).toBeTruthy();
    refresh();
    expect(powered(50, 11)).toBe(false);
    expect(powered(5, 11)).toBe(true);
    expect(w.layers.roadNet[idx(50, 10)]).not.toBe(w.layers.roadNet[idx(5, 10)]);
  });

  it('a freeway across a city does not split its grid: streets that end at the deck on each side are one network', () => {
    street(2, 10, 30, 10);
    street(30, 11, 30, 19);                                       // down to the deck's north edge
    street(30, 22, 30, 30);                                       // on from its south edge: no road under the deck
    street(20, 30, 40, 30);
    expect(w.placeBuilding(4, 9, BUILDING_POWER_PLANT)).toBe(true);
    for (let x = 22; x <= 38; x += 2) home(w, x, 31, 2);
    refresh();
    expect(powered(26, 31)).toBe(false);                          // two networks, the south one without a plant
    runEast(10, 50, 20);                                          // the deck over rows 20 and 21
    refresh();
    expect(powered(26, 31)).toBe(true);
    // The freeway goes: split again (a freeway change alone rebuilds the networks and the coverage).
    for (let x = 10; x <= 50; x++) expect(w.removeFreeway(x, 20)).toBe(true);
    refresh();
    expect(powered(26, 31)).toBe(false);
  });

  it('a road passing under the deck joins it too, and the deck itself feeds no lot', () => {
    street(2, 10, 20, 10);
    expect(w.placeBuilding(4, 9, BUILDING_POWER_PLANT)).toBe(true);
    street(20, 11, 20, 24);                                       // under the deck at rows 20 and 21
    runEast(10, 50, 20);
    street(50, 23, 50, 30);                                       // a far street that only touches the deck's south side… no: one row off
    street(50, 22, 50, 22);                                       // …now it does
    home(w, 51, 28, 2);
    refresh();
    expect(powered(51, 28)).toBe(true);                           // fed through the freeway
    // Beside the deck, far from any road: nothing, though the deck is live.
    const range = BALANCE.power.propagationRange;
    expect(powered(35, 19 - range)).toBe(false);
    expect(powered(35, 19)).toBe(false);
    expect(powered(35, 22)).toBe(false);
  });

  it('two freeways side by side that are not joined do not conduct to each other', () => {
    street(2, 10, 12, 10);
    expect(w.placeBuilding(4, 9, BUILDING_POWER_PLANT)).toBe(true);
    street(12, 11, 12, 19);
    runEast(12, 30, 20);                                          // joined to the plant's street
    runEast(12, 30, 22);                                          // a second run right beside it, joined to nothing
    street(30, 24, 30, 30);                                       // a street at the second run's south edge
    home(w, 31, 28, 2);
    refresh();
    expect(powered(31, 28)).toBe(false);
  });

  it('the kept coverage agrees with coverage worked out afresh after every freeway change', () => {
    twoTowns();
    const check = () => {
      refresh();
      const kept = Array.from(w.layers.power);
      const fresh = new Uint8Array(w.layers.power.length);
      spreadUncached(w, fresh, { [BUILDING_POWER_PLANT]: BALANCE.power.plantOutput }, 0, BALANCE.power.propagationRange);
      expect(kept).toEqual(Array.from(fresh));
    };
    check();
    street(13, 11, 13, 19); street(49, 11, 49, 19);
    check();
    runEast(13, 49, 20);
    check();
    expect(powered(50, 11)).toBe(true);
    expect(w.removeFreeway(30, 20)).toBe(true);                   // a gap in the middle
    check();
    expect(powered(50, 11)).toBe(false);
  });
});
