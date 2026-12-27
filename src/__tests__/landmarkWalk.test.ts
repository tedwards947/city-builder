// Landmarks filled by train (BALANCE.landmarks.stationWalk; TransitSystem "Walking in"): workers who get off at a
// station within leisure.event.walk.tiles of a landmark walk in to its gates and load no street. With no station
// near, or with the switch off, nothing changes; and the order things are built in doesn't matter.

import { describe, it, expect, afterEach } from 'vitest';
import type { World } from '../sim/World';
import { TransitSystem } from '../sim/systems/TransitSystem';
import { BUILDING_SUBWAY_STATION, RAIL_SUBWAY, ROAD_STREET, ZONE_R, ZONE_I } from '../sim/constants';
import { BALANCE } from '../data/balance';
import { landmarkKinds, landmarkRow } from '../sim/landmarks';
import { landWorld } from './pcTestWorld';
import { saveCityText, loadCityText } from '../bench/harness';

const L = BALANCE.landmarks as { stationWalk: number; stationHeadStart: { max: number; getOff: number } };
const shipped = L.stationWalk, shippedHead = { ...L.stationHeadStart };
afterEach(() => { L.stationWalk = shipped; Object.assign(L.stationHeadStart, shippedHead); });
const OFFICE = landmarkKinds().find((k) => landmarkRow(k)!.id === 'officeTower')!;
const ROW = 30;
let w: World, transit: TransitSystem;
const idx = (x: number, y: number) => w.grid.idx(x, y);
const settle = () => { for (let k = 1; k <= 8; k++) { w.tick = 8 * k; transit.update(w); } return w.traffic!; };

/** A street along y = 30, 20 homes at its west end, the Office Tower at (60, 31) below it; a subway under y = 29 from a station by the homes to one `nearX` (57: 5 tiles from the tower; 40: too far). */
function town(nearX = 57, order: 'towerLast' | 'towerFirst' = 'towerFirst'): void {
  w = landWorld(96);
  w.politics.peakPopulation = 60_000; w.budget.money = 1e9; w.budget.politicalCapital = 1000;
  const Ly = w.layers;
  for (const layer of [Ly.power, Ly.water, Ly.sewage, Ly.services, Ly.school, Ly.hospital, Ly.police, Ly.fireStation]) layer.fill(1);
  for (let x = 2; x <= 93; x++) w.setRoad(x, ROW, ROAD_STREET);
  for (let k = 0; k < 20; k++) { Ly.zone[idx(4 + k, ROW + 1)] = ZONE_R; Ly.devLevel[idx(4 + k, ROW + 1)] = 3; }
  const tower = () => { if (!w.placeBuilding(60, 31, OFFICE)) throw new Error('tower not placed: ' + w.placeBlocker(60, 31, OFFICE)); };
  const rail = () => { expect(w.placeBuilding(12, 29, BUILDING_SUBWAY_STATION, 0)).toBe(true); expect(w.placeBuilding(nearX, 29, BUILDING_SUBWAY_STATION, 0)).toBe(true); for (let x = 14; x <= nearX - 2; x++) w.layTrack(x, 29, RAIL_SUBWAY); };
  transit = new TransitSystem();
  if (order === 'towerFirst') { tower(); rail(); }
  else { rail(); settle(); tower(); }
}
const walked = (t: NonNullable<World['traffic']>): number => { let s = 0; const a = t.rail.landmarkWalkAt; if (a) for (let i = 0; i < a.length; i++) s += a[i]; return s; };
const onStreet = (t: NonNullable<World['traffic']>): number => t.jobs.volume[idx(58, ROW)] + t.jobs.volume[idx(59, ROW)];
const arrived = (t: NonNullable<World['traffic']>): number => t.jobs.field.doorLoad[idx(60, ROW)] + t.jobs.field.doorLoad[idx(61, ROW)];

describe('walking in to a landmark from a station', () => {
  it('workers who ride get off, walk in and leave the street by the tower alone; as many arrive', () => {
    L.stationWalk = 0; town();
    const off = settle(); const offStreet = onStreet(off), offArrived = arrived(off);
    expect(walked(off)).toBe(0);
    expect(offArrived).toBeGreaterThan(0);
    L.stationWalk = 1; town();
    const on = settle();
    expect(walked(on)).toBeGreaterThan(0);
    expect(onStreet(on)).toBeLessThan(offStreet * 0.75);   // some riders still leave the station by road: the two ways are about as quick
    expect(arrived(on)).toBeGreaterThanOrEqual(offArrived - 1e-3);
  });

  it('a station too far away changes nothing', () => {
    L.stationWalk = 0; town(40);
    const off = settle(); const a = onStreet(off), b = arrived(off);
    L.stationWalk = 1; town(40);
    const on = settle();
    expect(walked(on)).toBe(0);
    expect(onStreet(on)).toBeCloseTo(a, 4);
    expect(arrived(on)).toBeCloseTo(b, 4);
  });

  it('a tower built after its station and line gets the walking links at once', () => {
    town(57, 'towerFirst'); const first = walked(settle());
    town(57, 'towerLast');
    const last = walked(settle());
    expect(first).toBeGreaterThan(0);
    expect(last).toBeGreaterThan(first * 0.9);   // the same links; the passes before the tower stood leave the routes a little differently settled
  });

  it('riders get a head start: with work nearer home too, the line still brings them to the tower, and never more than it holds', () => {
    // Industry beside the homes: by travel time alone, nobody would ride the length of the line to the tower.
    const jobsByHome = () => { for (let k = 0; k < 12; k++) { w.layers.zone[idx(26 + k, ROW - 1)] = ZONE_I; w.layers.devLevel[idx(26 + k, ROW - 1)] = 3; } };
    const long = () => { for (let k = 1; k <= 40; k++) { w.tick = 8 * k; transit.update(w); } return w.traffic!; };
    L.stationHeadStart.max = 0; L.stationHeadStart.getOff = 0; town(); jobsByHome();
    const plain = walked(long());
    Object.assign(L.stationHeadStart, shippedHead); town(); jobsByHome();
    const t = long(), head = walked(t);
    expect(head).toBeGreaterThan(plain + 1);
    expect(head).toBeGreaterThan(plain * 1.5);
    // Its doors hold what arrived: no more than their room (a little slack for the round the trim is behind by).
    let load = 0, cap = 0;
    for (const r of w.buildingAccessRoads(60, 31)) { load += t.jobs.field.doorLoad[r]; cap += t.jobs.field.doorCap[r]; }
    expect(load).toBeLessThanOrEqual(cap * Math.max(1, t.jobs.field.demandRatio) * 1.1);
    // Inspect's reading: the landmark has a station within a walk, and its line is not full.
    expect(t.rail.landmarkLine?.get(idx(60, 31))).toBeLessThan(L.stationHeadStart.max);
  });

  it('the head start is saved: a loaded city brings as many by train at once', () => {
    const jobsByHome = () => { for (let k = 0; k < 12; k++) { w.layers.zone[idx(26 + k, ROW - 1)] = ZONE_I; w.layers.devLevel[idx(26 + k, ROW - 1)] = 3; } };
    town(); jobsByHome();
    for (let k = 1; k <= 40; k++) { w.tick = 8 * k; transit.update(w); }
    const before = walked(w.traffic!), head = w.landmarkHead;
    expect(head).not.toBeNull();
    expect(w.traffic!.rail.landmarkByTrain?.get(idx(60, 31))).toBeGreaterThan(0);
    w = loadCityText(saveCityText(w, 'landmark'));
    expect(w.landmarkHead).toEqual(head);
    { const Ly = w.layers; for (const layer of [Ly.power, Ly.water, Ly.sewage, Ly.services, Ly.school, Ly.hospital, Ly.police, Ly.fireStation]) layer.fill(1); }   // (cover is worked out by other systems, not saved)
    transit = new TransitSystem();
    for (let k = 41; k <= 44; k++) { w.tick = 8 * k; transit.update(w); }
    expect(walked(w.traffic!)).toBeGreaterThan(before * 0.7);
  });

  it('with no station within a walk there is no reading for Inspect', () => {
    town(40);
    expect(settle().rail.landmarkLine?.get(idx(60, 31))).toBeUndefined();
  });
});
