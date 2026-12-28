// Rule 9's second part (owner, 2026-12-28, size S): the airport's passenger room and arrivals × the best Games medal's
// multiplier (sim/gamesVenues.ts airportPrize, BALANCE.games.airportPrize), and the sky number for the art.

import { describe, it, expect } from 'vitest';
import type { World } from '../sim/World';
import { TransitSystem } from '../sim/systems/TransitSystem';
import { BUILDING_AIRPORT, ROAD_AVENUE, ZONE_R } from '../sim/constants';
import { BALANCE } from '../data/balance';
import { buildingTripsAt } from '../sim/buildingTraffic';
import { recordMedal } from '../sim/bigEvents';
import { airportPrize, airportSkyBoost, awardMonument } from '../sim/gamesVenues';
import { serialize } from '../persistence/Serializer';
import { landWorld } from './pcTestWorld';

const P = BALANCE.games.airportPrize;
const ROW = BALANCE.transit.buildings[BUILDING_AIRPORT]!;

/** An avenue along y = 30, homes above it, and (with `airport`) the airport below it, its terminal on the avenue. */
function town(airport = true): { w: World; transit: TransitSystem } {
  const w = landWorld(64);
  for (let x = 2; x <= 60; x++) w.setRoad(x, 30, ROAD_AVENUE);
  for (let x = 4; x <= 58; x++) { const i = w.grid.idx(x, 29); w.layers.zone[i] = ZONE_R; w.layers.devLevel[i] = 3; }
  w.invalidateIndex();
  w.budget.money = 1e9;
  if (airport) expect(w.placeBuilding(10, 31, BUILDING_AIRPORT)).toBe(true);
  w.tick = BALANCE.transit.flowInterval * 10;
  return { w, transit: new TransitSystem() };
}
const run = (w: World, t: TransitSystem, n: number) => { for (let k = 0; k < n; k++) { w.tick++; t.update(w); } };
const air = (w: World) => w.buildings.find((b) => b.kind === BUILDING_AIRPORT)!;
const trips = (w: World) => buildingTripsAt(w, air(w).tx, air(w).ty)!;
const room = (w: World) => trips(w).takes.find((q) => q.market === 'visitors')!.capacity;
const arrivals = (w: World) => trips(w).sends.reduce((a, q) => a + q.trips, 0);

describe('the airport prize', () => {
  it('no medal: exactly as today, and a called-off Games is no medal', () => {
    const a = town(), b = town();
    expect(airportPrize(a.w)).toBe(1);
    expect(room(a.w)).toBe(ROW.takes!.visitors);
    expect(arrivals(a.w)).toBe(ROW.sends!.shopping! + ROW.sends!.jobs!);
    recordMedal(b.w, 'games', null);   // called off
    expect(airportPrize(b.w)).toBe(1);
    run(a.w, a.transit, 120); run(b.w, b.transit, 120);
    const strip = (w: World) => { const s = serialize(w) as unknown as Record<string, unknown>; delete s.bigEventLog; return JSON.stringify(s); };
    expect(strip(b.w)).toBe(strip(a.w));
    expect(airportSkyBoost(a.w)).toBe(0);
  });

  it('a better medal raises it, a worse one never lowers it', () => {
    const { w } = town();
    awardMonument(w, 'bronze');
    expect(airportPrize(w)).toBe(P.bronze);
    expect(room(w)).toBeCloseTo(ROW.takes!.visitors! * P.bronze, 9);
    expect(arrivals(w)).toBeCloseTo((ROW.sends!.shopping! + ROW.sends!.jobs!) * P.bronze, 9);
    awardMonument(w, 'gold');
    expect(room(w)).toBeCloseTo(ROW.takes!.visitors! * P.gold, 9);
    awardMonument(w, 'silver');   // a worse one later
    expect(airportPrize(w)).toBe(P.gold);
  });

  it('nothing without an airport; one built later gets it', () => {
    const { w } = town(false);
    awardMonument(w, 'silver');
    expect(w.buildings.some((b) => b.kind === BUILDING_AIRPORT)).toBe(false);
    expect(airportPrize(w)).toBe(P.silver);   // the medal's, waiting
    expect(airportSkyBoost(w)).toBe(0);   // no airport: nothing in the sky
    expect(w.placeBuilding(10, 31, BUILDING_AIRPORT)).toBe(true);
    expect(room(w)).toBeCloseTo(ROW.takes!.visitors! * P.silver, 9);
  });

  it('one airport per city: a second is refused, so the prize never doubles', () => {
    const { w } = town();
    awardMonument(w, 'gold');
    expect(w.placeBuilding(30, 36, BUILDING_AIRPORT)).toBe(false);
    expect(w.buildings.filter((b) => b.kind === BUILDING_AIRPORT).length).toBe(1);
  });

  it('the sky number: 0 with no medal, the prize\'s share × how busy, eased over about two game days', () => {
    const { w, transit } = town();
    run(w, transit, 64);
    expect(airportSkyBoost(w)).toBe(0);
    awardMonument(w, 'gold');
    expect(airportSkyBoost(w)).toBe(0);   // the same tick: it eases up from today's sky, never jumps
    w.tick += 1;
    const soon = airportSkyBoost(w);
    expect(soon).toBeGreaterThan(0);
    w.tick += 30 * BALANCE.ticksPerDay;
    const first = airportSkyBoost(w);
    expect(first).toBeGreaterThan(soon);
    const busy = (trips(w).takes[0].trips + arrivals(w)) / (ROW.takes!.visitors! + ROW.sends!.shopping! + ROW.sends!.jobs!);
    expect(first).toBeCloseTo(Math.min(1, busy), 2);   // gold: the prize's whole share × how busy
    // Down to bronze's share (a new world's log), it eases rather than jumps.
    w.bigEventLog.games = { tick: w.tick, medal: 'bronze', held: 1, best: 'bronze' };
    w.tick += 1;
    const busyNow = (trips(w).takes[0].trips + arrivals(w)) / (ROW.takes!.visitors! + ROW.sends!.shopping! + ROW.sends!.jobs!);
    const next = airportSkyBoost(w), target = (P.bronze - 1) / (P.gold - 1) * Math.min(1, busyNow);
    expect(next).toBeLessThan(first); expect(next).toBeGreaterThan(target);
    w.tick += 30 * BALANCE.ticksPerDay;
    expect(airportSkyBoost(w)).toBeCloseTo(target, 2);
  });
});
