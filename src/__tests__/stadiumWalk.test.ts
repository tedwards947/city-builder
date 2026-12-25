// Stations pay back at the stadium (owner 2026-12-24; sim/eventDays.ts, TransitSystem "Walking in to the stadium"):
// only fans with a seat set out, the seats grow with the city, fans who get off at a station within
// BALANCE.leisure.event.walk.tiles of the stadium walk in and load no street, and each pays a game-day fare.

import { describe, it, expect, afterEach } from 'vitest';
import type { World } from '../sim/World';
import { TransitSystem } from '../sim/systems/TransitSystem';
import { BUILDING_STADIUM_SMALL as BUILDING_STADIUM, BUILDING_SUBWAY_STATION, RAIL_SUBWAY, ROAD_STREET, ZONE_R, ZONE_C } from '../sim/constants';
import { BALANCE } from '../data/balance';
import { eventRailIncome, eventSeats, eventStatus, eventTicketIncome, fansByTrain, newEventClock, stationNearVenue, tickEvents } from '../sim/eventDays';
import { serialize, deserialize } from '../persistence/Serializer';
import { landWorld } from './pcTestWorld';
import { transitIsFree } from '../sim/ordinances';

const EV = BALANCE.leisure.event;
const shipped = JSON.parse(JSON.stringify(EV));
const FLOW = BALANCE.transit.flowInterval;
const ROW = 30, START = 800;

let w: World;
let transit: TransitSystem;
const idx = (x: number, y: number) => w.grid.idx(x, y);
const at = (tick: number) => { w.tick = tick; transit.update(w); return w.traffic!; };
/** A few passes at the peak of the test event, so the routes settle. */
const peak = () => { let t = at(START + EV.ramp + FLOW); for (let k = 2; k <= 6; k++) t = at(START + EV.ramp + k * FLOW); return t; };

// A street along y = 30. The stadium (bowl x 60–63, y 25–28, plaza (61, 29), (62, 29)) touches it at (61, 30) and
// (62, 30). `homes` level-3 lots along the south side from x = 4. A subway under y = 29: a station at the homes
// (entrance (12, 29)) and, if `nearX` is given, one near the stadium (entrance (nearX, 29)).
function town(homes: number, nearX: number | null = 57, farStation = true): void {
  w = landWorld(96);
  for (let x = 2; x <= 93; x++) w.setRoad(x, ROW, ROAD_STREET);
  for (let k = 0; k < homes; k++) { w.layers.zone[idx(4 + k, ROW + 1)] = ZONE_R; w.layers.devLevel[idx(4 + k, ROW + 1)] = 3; }
  expect(w.placeBuilding(60, 25, BUILDING_STADIUM)).toBe(true);
  if (farStation) expect(w.placeBuilding(12, 29, BUILDING_SUBWAY_STATION, 0)).toBe(true);
  if (nearX !== null) {
    expect(w.placeBuilding(nearX, 29, BUILDING_SUBWAY_STATION, 0)).toBe(true);
    for (let x = 14; x <= nearX - 2; x++) w.layTrack(x, 29, RAIL_SUBWAY);
  }
  w.stats.population = 0;   // the base seats, unless a test says otherwise
  w.eventClock = newEventClock(START);
  transit = new TransitSystem();
}
const crowd = (t: NonNullable<World['traffic']>, x: number): number => t.event.volume[idx(x, ROW)];

afterEach(() => { Object.assign(EV, JSON.parse(JSON.stringify(shipped))); });

describe('seats grow with the city', () => {
  it('500 up to 40,000 residents, 1.25 per 100 after that', () => {
    town(4, null, false);
    for (const [pop, seats] of [[0, 500], [20_000, 500], [40_000, 500], [80_000, 1000], [153_820, 1923]]) {
      w.stats.population = pop;
      expect(eventSeats(w)).toBe(seats);
    }
  });
});

describe('only fans with a seat set out', () => {
  it('a crowd bigger than the seats sends the seats\' worth and leaves the rest at home', () => {
    EV.seats = 20;
    town(60, null, false);   // 60 lots × 3 levels × 0.27 = 48.6 fans for 20 seats
    const t = peak();
    expect(t.event.field.demand).toBeCloseTo(20, 1);
    expect(t.event.field.stranded).toBeCloseTo(60 * 3 * EV.fansPerLevel - 20, 1);
    expect(eventStatus(w)!.fans).toBeCloseTo(20, 1);
    // The street by the homes carries no more than the seats' worth of fans.
    expect(crowd(t, 40)).toBeLessThanOrEqual(20.01);
  });
});

describe('walking in from a station by the stadium', () => {
  it('fans who ride get off, walk in and load no street; every seat they fill is counted', () => {
    EV.seats = 40;
    town(40);   // 32.4 fans
    const t = peak();
    const walked = t.rail.eventWalkIn!;
    expect(walked).toBeGreaterThan(5);
    expect(fansByTrain(w)).toBeCloseTo(walked, 3);
    // One pool of seats: everyone who set out is in the seats, by road or on foot.
    const s = eventStatus(w)!;
    expect(s.fans).toBeCloseTo(t.event.field.demand, 1);
    expect(s.fans).toBeCloseTo(40 * 3 * EV.fansPerLevel, 1);
    expect(s.byTrain).toBeCloseTo(walked, 3);
    expect(eventTicketIncome(w)).toBeCloseTo(s.fans * EV.ticket, 3);
    // The streets between the station (57, 30) and the gates (61, 30), (62, 30) carry the fans who drove all the way
    // and nobody off the train; nor does the gate tile.
    const drove = s.fans - walked;
    expect(crowd(t, 59)).toBeLessThanOrEqual(drove + 0.05);
    expect(crowd(t, 61)).toBeLessThanOrEqual(drove + 0.05);
    expect(crowd(t, 62)).toBeLessThanOrEqual(drove + 0.05);
    expect(crowd(t, 61) + crowd(t, 62)).toBeLessThan(s.fans - walked / 2);
  });

  it('walkers at a full gate go round to the next gate on foot, not by road', () => {
    EV.seats = 30; EV.walk.gates = 1;   // every walker comes in at one gate, which has half the seats
    town(60);   // 48.6 fans for 30 seats
    const t = peak();
    const s = eventStatus(w)!;
    const walked = t.rail.eventWalkIn!;
    expect(walked).toBeGreaterThan(5);
    expect(s.fans).toBeCloseTo(30, 1);
    // The gate at (61, 30) holds 15 and gets everyone, so 15 go on to (62, 30): the walkers first, on foot.
    expect(crowd(t, 62)).toBeLessThanOrEqual(15 - walked + 0.1);
  });

  it('without walking the same riders drive the last tiles', () => {
    EV.seats = 40; EV.walk.tiles = 0;
    town(40);
    const t = peak();
    expect(t.rail.eventWalkIn ?? 0).toBe(0);
    expect(fansByTrain(w)).toBe(0);
    expect(crowd(t, 59)).toBeGreaterThan(5);   // the riders, off the train at (57, 30) and on the street
  });

  it('with more fans than seats the walkers and the drivers share the one pool: nobody is lost, nobody is extra', () => {
    EV.seats = 20;
    town(60);   // 48.6 fans for 20 seats
    const t = peak();
    const s = eventStatus(w)!;
    expect(t.event.field.demand).toBeCloseTo(20, 1);
    expect(s.fans).toBeCloseTo(20, 1);
    expect(s.byTrain).toBeGreaterThan(0);
    expect(s.byTrain).toBeLessThanOrEqual(20.01);
  });

  it('a stadium built after its station and line gets the walking links at once, with no road edit', () => {
    town(20);
    const first = Math.round(peak().rail.eventWalkIn ?? 0);
    expect(first).toBeGreaterThan(0);
    // The same town in the other order: road, homes, stations and track, a pass, and only then the stadium.
    w = landWorld(96);
    for (let x = 2; x <= 93; x++) w.setRoad(x, ROW, ROAD_STREET);
    for (let k = 0; k < 20; k++) { w.layers.zone[idx(4 + k, ROW + 1)] = ZONE_R; w.layers.devLevel[idx(4 + k, ROW + 1)] = 3; }
    expect(w.placeBuilding(12, 29, BUILDING_SUBWAY_STATION, 0)).toBe(true);
    expect(w.placeBuilding(57, 29, BUILDING_SUBWAY_STATION, 0)).toBe(true);
    for (let x = 14; x <= 55; x++) w.layTrack(x, 29, RAIL_SUBWAY);
    w.stats.population = 0;
    transit = new TransitSystem();
    at(8); at(16);
    expect(w.placeBuilding(60, 25, BUILDING_STADIUM)).toBe(true);
    w.eventClock = newEventClock(START);
    expect(Math.round(peak().rail.eventWalkIn ?? 0)).toBe(first);
  });

  it('a stadium bulldozed and built again elsewhere moves the walking links with it', () => {
    town(20);
    const first = Math.round(peak().rail.eventWalkIn ?? 0);
    expect(first).toBeGreaterThan(0);
    expect(w.clearTile(60, 25)).toBe(true);
    expect(w.buildings.some((b) => b.kind === BUILDING_STADIUM)).toBe(false);
    expect(w.placeBuilding(80, 25, BUILDING_STADIUM)).toBe(true);        // 20 tiles on: too far from the station to walk
    w.setRoad(2, 40, ROAD_STREET);                                        // a road edit far away: the links are rebuilt for the new place
    w.eventClock = newEventClock(START);
    let t = peak();
    expect(t.event.field.demand).toBeGreaterThan(0);
    expect(t.rail.eventWalkIn ?? 0).toBe(0);
    // And back beside the station, with no road edit in between: the links come back.
    expect(w.clearTile(80, 25)).toBe(true);
    expect(w.placeBuilding(60, 25, BUILDING_STADIUM)).toBe(true);
    w.eventClock = newEventClock(START);
    t = peak();
    expect(Math.round(t.rail.eventWalkIn ?? 0)).toBe(first);
  });

  it('a station too far from the stadium is an ordinary station: its riders drive on', () => {
    EV.seats = 40;
    town(40, 45);   // (45, 29) is 15 tiles from the bowl
    const t = peak();
    expect(stationNearVenue(w)).toBe(false);
    expect(t.rail.eventWalkIn ?? 0).toBe(0);
  });

  it('one station by the stadium with no line feeds nobody', () => {
    EV.seats = 40;
    town(40, 57, false);   // no station at the homes: nobody can board
    const t = peak();
    expect(stationNearVenue(w)).toBe(true);
    expect(t.rail.eventWalkIn ?? 0).toBe(0);
    expect(eventRailIncome(w)).toBe(0);
    expect(eventStatus(w)!.fans).toBeCloseTo(40 * 3 * EV.fansPerLevel, 1);   // they all drove
  });

  it('other trips never use the walking links: the same city between games is the same with or without them', () => {
    const volumes = (tiles: number): number[] => {
      EV.walk.tiles = tiles;
      town(40);
      for (let x = 70; x < 80; x++) { w.layers.zone[idx(x, ROW + 1)] = ZONE_C; w.layers.devLevel[idx(x, ROW + 1)] = 3; }
      w.eventClock = newEventClock(100_000);   // no game
      let t = at(FLOW);
      for (let k = 2; k <= 5; k++) t = at(k * FLOW);
      return t.markets.flatMap((m) => [...m.volume]).concat(t.rail.boardings);
    };
    const withLinks = volumes(6), without = volumes(0);
    expect(withLinks).toEqual(without);
    expect(withLinks.some((v) => v > 0)).toBe(true);
  });
});

describe('the game-day fare', () => {
  it('is paid by walkers only, for no more fans than the seats the city has added', () => {
    EV.seats = 40;
    town(40);
    peak();
    const walked = fansByTrain(w);
    expect(walked).toBeGreaterThan(5);
    // A small city has only the base seats: no fare.
    expect(eventSeats(w)).toBe(40);
    expect(eventRailIncome(w)).toBe(0);
    // 3 added seats: 3 fares, however many walked in.
    w.stats.population = Math.round(43 / EV.seatsPerResident);
    expect(eventSeats(w)).toBe(43);
    expect(eventRailIncome(w)).toBeCloseTo(3 * EV.railFare, 6);
    // Plenty of added seats: every walker pays.
    w.stats.population = Math.round(400 / EV.seatsPerResident);
    expect(eventRailIncome(w)).toBeCloseTo(walked * EV.railFare, 3);
    // Free Transit does not waive it.
    w.politics.ordinances.active.push('freeTransit');
    expect(transitIsFree(w)).toBe(true);
    expect(eventRailIncome(w)).toBeCloseTo(walked * EV.railFare, 3);
  });

  it('the game\'s result and a save keep the fans who came by train and the fares', () => {
    EV.seats = 40;
    town(40);
    w.stats.population = Math.round(400 / EV.seatsPerResident);
    w.budget.politicalCapital = 50;
    for (let tick = START - FLOW; tick <= START + EV.ramp + 3 * FLOW; tick++) {
      w.tick = tick; transit.update(w); tickEvents(w);
      const fare = eventRailIncome(w);
      if (fare > 0) w.eventClock!.fares = (w.eventClock!.fares ?? 0) + fare;
    }
    expect(w.eventClock!.byTrain).toBeGreaterThan(5);
    expect(w.eventClock!.fares).toBeGreaterThan(0);
    const back = deserialize(serialize(w));
    expect(back.eventClock).toEqual(w.eventClock);
    // A clock saved before these counts existed loads, and the game goes on.
    const old = serialize(w);
    delete old.eventClock!.byTrain; delete old.eventClock!.fares;
    const loaded = deserialize(old);
    expect(loaded.eventClock!.byTrain).toBeUndefined();
    const t2 = new TransitSystem();
    for (let tick = loaded.tick + 1; tick <= START + EV.duration + 1; tick++) { loaded.tick = tick; t2.update(loaded); tickEvents(loaded); }
    expect(loaded.lastEvent!.byTrain).toBeGreaterThan(5);
    expect(loaded.lastEvent!.fares).toBe(0);
  });
});
