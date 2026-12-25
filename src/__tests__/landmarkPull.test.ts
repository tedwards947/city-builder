// A landmark's jobs and shops pull trips from beyond the homes it is the nearest door for (owner 2026-12-24: the
// Research Park and the Brewery drew no traffic). BALANCE.landmarks.pull is the head start, in street tiles.
import { describe, it, expect, beforeEach, afterEach } from 'vitest';
import { landWorld } from './pcTestWorld';
import type { World } from '../sim/World';
import { BALANCE } from '../data/balance';
import { startCity } from '../bench/harness';
import { buildingTripsAt } from '../sim/buildingTraffic';
import { travelTime } from '../sim/TrafficData';
import { ZONE_R, ZONE_I, ROAD_AVENUE } from '../sim/constants';

const BREWERY = 42, OFFICE = 41;
const L = BALANCE.landmarks as { pull: number; doorLimit: number };
const T = BALANCE.transit as { tripsVisitors: number };
const was = L.pull, wasLimit = L.doorLimit, wasVisitors = T.tripsVisitors;
// These tests are about the mechanics, at a door limit of the road's whole capacity; the shipped limit is lower.
beforeEach(() => { L.doorLimit = 1; });
afterEach(() => { L.pull = was; L.doorLimit = wasLimit; T.tripsVisitors = wasVisitors; });

/** An avenue along y = 20: homes at x 4–33, factories at x 36–45, and (with `landmark`) the Brewery at x 60–64. */
function town(landmark: boolean, second = false): World {
  const w = landWorld(96);
  for (let x = 2; x < 80; x++) w.setRoad(x, 20, ROAD_AVENUE);
  const lot = (x: number, y: number, zone: number) => { w.setZone(x, y, zone); w.layers.devLevel[w.grid.idx(x, y)] = 3; };
  for (let x = 4; x <= 33; x++) { lot(x, 19, ZONE_R); lot(x, 21, ZONE_R); }
  for (let x = 36; x <= 45; x++) { lot(x, 19, ZONE_I); lot(x, 21, ZONE_I); }
  if (landmark) {
    w.politics.peakPopulation = 60_000;                              // the Big City rung
    const S = w.layers;
    for (const layer of [S.power, S.water, S.sewage, S.services, S.school, S.hospital, S.police, S.fireStation]) layer.fill(1);
    if (!w.placeBuilding(60, 21, BREWERY, 0)) throw new Error('not placed: ' + w.placeBlocker(60, 21, BREWERY, 0));
    // The Office Tower just past it: every home is nearer the Brewery's doors.
    if (second && !w.placeBuilding(66, 21, OFFICE, 0)) throw new Error('not placed: ' + w.placeBlocker(66, 21, OFFICE, 0));
  }
  w.invalidateIndex();
  return w;
}
function settle(w: World): World { const c = startCity(w); for (let k = 0; k < 6; k++) c.transit.recompute(w); return w; }
const jobsAt = (w: World) => buildingTripsAt(w, 60, 21)!.takes.find((t) => t.market === 'jobs')!;

describe('a landmark\'s jobs', () => {
  it('THE CAUSE: with no head start it gets only the homes it is the nearest door for, whatever its room', () => {
    L.pull = 0;
    const w = settle(town(true));
    const j = jobsAt(w);
    expect(j.capacity).toBeGreaterThan(100);                        // room for far more than the town sends
    expect(j.trips).toBe(0);                                        // every home has a factory nearer
    expect(w.traffic!.jobs.field.demand).toBeGreaterThan(50);       // and the town does send job trips
  });

  it('with a head start it takes the homes within it, and the trips are the same trips', () => {
    L.pull = 0;
    const before = settle(town(true)).traffic!.jobs.field.demand;
    L.pull = 40;
    const w = settle(town(true));
    const j = jobsAt(w), f = w.traffic!.jobs.field;
    expect(j.trips).toBeGreaterThan(20);
    expect(j.trips).toBeLessThanOrEqual(j.capacity + 1e-6);
    expect(f.demand).toBeCloseTo(before, 3);                        // no trip made or lost
    expect(f.stranded).toBeCloseTo(0, 3);
    expect(w.traffic!.jobs.volume[w.grid.idx(52, 20)]).toBeGreaterThan(1);   // and they are on the road to it
  });

  it('a head start no home is within changes nothing', () => {
    L.pull = 5;
    expect(jobsAt(settle(town(true))).trips).toBe(0);
  });

  it('a city with no landmark is the same whatever the number', () => {
    L.pull = 0;
    const a = settle(town(false));
    L.pull = 80;
    const b = settle(town(false));
    expect(Array.from(b.traffic!.jobs.volume)).toEqual(Array.from(a.traffic!.jobs.volume));
    expect(Array.from(b.layers.congestion)).toEqual(Array.from(a.layers.congestion));
    expect(b.traffic!.jobs.field.base).toBe(0);
  });

  it('landmarks close together share what arrives in proportion to their room', () => {
    L.pull = 40;
    const alone = jobsAt(settle(town(true))).trips;
    const w = settle(town(true, true));
    const brewery = jobsAt(w), tower = buildingTripsAt(w, 66, 21)!.takes.find((t) => t.market === 'jobs')!;
    expect(tower.trips).toBeGreaterThan(1);                                   // behind the Brewery, and not at 0
    expect(tower.trips / tower.capacity).toBeCloseTo(brewery.trips / brewery.capacity, 2);
    expect(brewery.trips + tower.trips).toBeCloseTo(alone, 1);                // the same arrivals, shared
    expect(w.traffic!.jobs.field.stranded).toBeCloseTo(0, 3);
  });

  it('the time of a trip does not include the head start', () => {
    L.pull = 0;
    const plain = settle(town(true)), at = plain.grid.idx(30, 20);
    const before = travelTime(plain.traffic!.jobs.field, at);                  // to the factories
    L.pull = 5;                                                               // too little to reach any home
    const w = settle(town(true));
    expect(w.traffic!.jobs.field.base).toBe(5);
    expect(w.traffic!.jobs.field.dist[at]).toBeCloseTo(before + 5, 3);        // the map holds the start
    expect(travelTime(w.traffic!.jobs.field, at)).toBeCloseTo(before, 3);     // the reader does not
    expect(Array.from(w.layers.accessibility)).toEqual(Array.from(plain.layers.accessibility));
  });
});

describe('a landmark\'s doors', () => {
  it('take no more jobs than the roads at them carry', () => {
    L.pull = 40;
    L.doorLimit = 0;
    const open = jobsAt(settle(town(true)));
    L.doorLimit = 1;
    const w = settle(town(true));
    const j = jobsAt(w);
    const doors = w.buildingAccessRoads(60, 21).length;
    expect(open.capacity).toBeGreaterThan(doors * 80);               // its row asks more than its avenue doors carry
    expect(j.capacity).toBeCloseTo(doors * 80, 3);                   // an avenue carries 80
    expect(j.trips).toBeLessThanOrEqual(j.capacity + 1e-6);
    expect(w.traffic!.jobs.field.stranded).toBeCloseTo(0, 3);        // the rest work at the factories, as before
    L.doorLimit = 0.5;
    expect(jobsAt(settle(town(true))).capacity).toBeCloseTo(doors * 40, 3);
  });
});

describe('visitors a full landmark turns away', () => {
  const MARKET_HALL = 40, MEGA_MALL = 45, GRAND_HOTEL = 46;
  /** Homes at x 4–33; the Market Hall, the Mega Mall and the Grand Hotel further and further along the avenue, too far apart to be one place. */
  function visitorTown(): World {
    const w = landWorld(96);
    for (let x = 2; x < 92; x++) w.setRoad(x, 20, ROAD_AVENUE);
    for (let x = 4; x <= 33; x++) for (const y of [19, 21]) { w.setZone(x, y, ZONE_R); w.layers.devLevel[w.grid.idx(x, y)] = 3; }
    w.politics.peakPopulation = 300_000;                              // the Metropolis rung
    const S = w.layers;
    for (const layer of [S.power, S.water, S.sewage, S.services, S.school, S.hospital, S.police, S.fireStation]) layer.fill(1);
    for (const [x, kind] of [[38, MARKET_HALL], [56, MEGA_MALL], [76, GRAND_HOTEL]]) {
      if (!w.placeBuilding(x, 21, kind, 0)) throw new Error('not placed: ' + w.placeBlocker(x, 21, kind, 0));
    }
    w.invalidateIndex();
    return w;
  }
  const visitorsAt = (w: World, x: number) => buildingTripsAt(w, x, 21)!.takes.find((t) => t.market === 'visitors')!;

  it('try the next landmark, and the one after: none stays home while there is room', () => {
    L.pull = 0;
    const first = settle(visitorTown()).traffic!.visitors.field;
    const hall = visitorsAt(settle(visitorTown()), 38).capacity, mall = visitorsAt(settle(visitorTown()), 56).capacity;
    // Enough visitors to fill the nearest two and leave some for the third.
    T.tripsVisitors *= (hall + mall + 60) / (first.demand + first.stranded);
    const w = settle(visitorTown());
    const f = w.traffic!.visitors.field;
    expect(visitorsAt(w, 38).trips).toBeCloseTo(hall, 0);
    expect(visitorsAt(w, 56).trips).toBeCloseTo(mall, 0);
    expect(visitorsAt(w, 76).trips).toBeGreaterThan(40);              // before: 0, and these stayed home
    expect(f.stranded).toBeCloseTo(0, 3);
  });
});

describe('trips a full building door passes on', () => {
  const POLICE = 4;
  /** Homes at x 4–33, a police station between them and a few factories at x 46–52, and the Brewery at x 54, within the spill's reach of them. */
  function capturedTown(): World {
    const w = landWorld(96);
    for (let x = 2; x < 80; x++) w.setRoad(x, 20, ROAD_AVENUE);
    const lot = (x: number, y: number, zone: number) => { w.setZone(x, y, zone); w.layers.devLevel[w.grid.idx(x, y)] = 3; };
    for (let x = 4; x <= 33; x++) { lot(x, 19, ZONE_R); lot(x, 21, ZONE_R); }
    for (let x = 46; x <= 52; x++) lot(x, 19, ZONE_I);
    w.politics.peakPopulation = 60_000;
    const S = w.layers;
    for (const layer of [S.power, S.water, S.sewage, S.services, S.school, S.hospital, S.police, S.fireStation]) layer.fill(1);
    if (!w.placeBuilding(36, 21, POLICE, 0)) throw new Error('not placed: ' + w.placeBlocker(36, 21, POLICE, 0));
    if (!w.placeBuilding(54, 21, BREWERY, 0)) throw new Error('not placed: ' + w.placeBlocker(54, 21, BREWERY, 0));
    w.invalidateIndex();
    return w;
  }

  const at = (w: World) => buildingTripsAt(w, 54, 21)!.takes.find((x) => x.market === 'jobs')!;

  it('still overflow from the full factories beside a landmark into it, as with no pull', () => {
    // Every home's nearest job door is the police station's (room for 1 trip): the rest are passed on to the
    // factories by a map of the zones only, and the factories' overflow is the Brewery's.
    L.doorLimit = 0;
    L.pull = 0;
    const before = at(settle(capturedTown())).trips;
    expect(before).toBeGreaterThan(5);
    L.pull = 8;                                                       // the factories are inside the head start, the homes are not
    const w = settle(capturedTown());
    expect(at(w).trips).toBeGreaterThanOrEqual(before - 1);       // before the fix: 0
    expect(w.traffic!.jobs.field.stranded).toBeCloseTo(0, 3);
  });
});

