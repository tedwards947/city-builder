// A landmark's jobs and shops pull trips from beyond the homes it is the nearest door for (owner 2026-12-24: the
// Research Park and the Brewery drew no traffic). BALANCE.landmarks.pull is the head start, in street tiles.
import { describe, it, expect, afterEach } from 'vitest';
import { landWorld } from './pcTestWorld';
import type { World } from '../sim/World';
import { BALANCE } from '../data/balance';
import { startCity } from '../bench/harness';
import { buildingTripsAt } from '../sim/buildingTraffic';
import { travelTime } from '../sim/TrafficData';
import { ZONE_R, ZONE_I, ROAD_AVENUE } from '../sim/constants';

const BREWERY = 42, OFFICE = 41;
const L = BALANCE.landmarks as { pull: number };
const was = L.pull;
afterEach(() => { L.pull = was; });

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
