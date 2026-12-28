// The Herculean Games (sim/games.ts on sim/bigEvents.ts; rules docs/GAMES_DESIGN.md), on the engine's pool and
// arena. The village's readiness is set by each test (setGamesSites), so a town needs no power plant or school.

import { describe, it, expect, beforeEach, afterEach } from 'vitest';
import type { World } from '../sim/World';
import { TransitSystem } from '../sim/systems/TransitSystem';
import { BUILDING_STADIUM, BUILDING_STADIUM_SMALL, BUILDING_SUBWAY_STATION, RAIL_SUBWAY, BUILDING_AQUATICS, BUILDING_ARENA, BUILDING_VILLAGE, BUILDING_GAMES_MONUMENT, ROAD_STREET, ZONE_R } from '../sim/constants';
import { BALANCE } from '../data/balance';
import { bidBigEvent, bidBlocker, startBigEvent, tickBigEvents, readyToStart, bigEventTargets, setBigEventDebug } from '../sim/bigEvents';
import { setGamesSites, resetGamesSites, gamesToolShown, venueJoinsCity, venueStats, gamesResult, gamesSeats, sessionVenues } from '../sim/games';
import { landWorld } from './pcTestWorld';
import { walkVenues } from '../sim/TrafficData';
import { NetworkSystem } from '../sim/systems/NetworkSystem';
import { serialize, deserialize } from '../persistence/Serializer';

const FLOW = BALANCE.transit.flowInterval;
const G = BALANCE.games;
const ROW = 30;
const LE = BALANCE.leisure as unknown as { gateways: Record<number, number> };
const shippedGateways = { ...LE.gateways };
let lacks: string[] | null = [];

let w: World;
let transit: TransitSystem;

/** A street along y = 30 with the stadium, the pool and the arena on it, and level-3 homes south of it. */
function city(opt: { pool?: boolean; arena?: boolean; stadium?: boolean } = {}): void {
  w = landWorld(96);
  for (let x = 2; x <= 93; x++) w.setRoad(x, ROW, ROAD_STREET);
  for (let k = 0; k < 60; k++) { const i = w.grid.idx(10 + k, ROW + 1); w.layers.zone[i] = ZONE_R; w.layers.devLevel[i] = 3; }
  if (opt.stadium !== false) expect(w.placeBuilding(60, 25, BUILDING_STADIUM_SMALL)).toBe(true);
  if (opt.pool !== false) expect(w.placeBuilding(20, 26, BUILDING_AQUATICS)).toBe(true);
  if (opt.arena !== false) expect(w.placeBuilding(40, 26, BUILDING_ARENA)).toBe(true);
  w.stats.population = 100_000;
  w.budget.money = 10_000_000;
  w.budget.politicalCapital = 5_000;
  w.tick = FLOW * 10;
  transit = new TransitSystem();
}

function run(n: number): void {
  for (let k = 0; k < n; k++) { w.tick++; transit.update(w); tickBigEvents(w); }
}
const wholeGames = G.sessions.length * G.sessionTicks + (G.sessions.length - 1) * G.breakTicks + 4;

beforeEach(() => {
  setBigEventDebug(true);
  LE.gateways = {};
  lacks = [];
  setGamesSites({ kinds: { stadium: [BUILDING_STADIUM, BUILDING_STADIUM_SMALL], aquatics: [BUILDING_AQUATICS], arena: [BUILDING_ARENA] }, villageLacks: () => lacks });
});
afterEach(() => { setBigEventDebug(false); LE.gateways = { ...shippedGateways }; resetGamesSites(); });

describe('the Herculean Games', () => {
  it('is debug only, from 100k, and costs $20 a resident', () => {
    city();
    setBigEventDebug(false);
    expect(bidBlocker(w, 'games')).toBe('unknown');
    setBigEventDebug(true);
    w.stats.population = 99_000;
    expect(bidBlocker(w, 'games')).toBe('population');
    w.stats.population = 100_000;
    expect(bidBigEvent(w, 'games')).toBe(true);
    expect(w.budget.money).toBe(10_000_000 - 2_000_000);
    expect(w.bigEvent!.deadlineTick - w.tick).toBe(360 * BALANCE.ticksPerDay);
    expect(gamesSeats(w)).toBe(875);
  });

  it('can be opened only with every venue built and the village ready', () => {
    city({ arena: false });
    lacks = ['power'];
    bidBigEvent(w, 'games');
    expect(bigEventTargets(w)!.map((t) => [t.key, t.done])).toEqual([['stadium', true], ['aquatics', true], ['arena', false], ['village', false]]);
    expect(readyToStart(w)).toBe(false);
    expect(w.placeBuilding(40, 26, BUILDING_ARENA)).toBe(true);
    expect(readyToStart(w)).toBe(false);
    lacks = [];
    expect(readyToStart(w)).toBe(true);
  });

  it('runs four sessions: the stadium, then the pool and the arena twice, then the stadium; each venue judged on its own', () => {
    city();
    bidBigEvent(w, 'games'); startBigEvent(w);
    expect(w.bigEvent!.missing).toEqual([]);
    run(wholeGames);
    const e = w.bigEvent!;
    expect(e.phase).toBe('done');
    expect(e.tallies.map((t) => Object.keys(t.venues ?? {}).sort())).toEqual([['stadium'], ['aquatics', 'arena'], ['aquatics', 'arena'], ['stadium']]);
    // The arena's places are its 45% of the session's.
    const s1 = e.tallies[1].venues!;
    expect(s1.arena.seats).toBeCloseTo(0.45 * Math.round(gamesSeats(w) * 1.1), 0);
    expect(e.medal).toBe(gamesResult(e.tallies.map((t) => t.medal!), 0));
    expect(w.bigEventLog.games?.medal).toBe(e.medal);
  });

  it('a venue missing at the start: its part is skipped, the other keeps its own share, a medal less', () => {
    city({ arena: false });
    bidBigEvent(w, 'games');
    run(360 * BALANCE.ticksPerDay + 1);   // the deadline opens it
    expect(w.bigEvent!.phase).toBe('running');
    expect(w.bigEvent!.missing).toEqual(['arena']);
    expect(sessionVenues(w, 1)).toEqual([{ v: 'aquatics', share: 0.55 }]);
    run(wholeGames);
    const e = w.bigEvent!;
    expect(Object.keys(e.tallies[1].venues!)).toEqual(['aquatics']);
    expect(e.medal).not.toBe('gold');
  });

  it('a village not ready at the deadline counts as a missing venue', () => {
    city();
    lacks = ['school'];
    bidBigEvent(w, 'games');
    run(360 * BALANCE.ticksPerDay + 1);
    expect(w.bigEvent!.missing).toEqual(['village']);
  });

  it('no stadium: called off, no refund', () => {
    city({ stadium: false });
    bidBigEvent(w, 'games');
    const money = w.budget.money;
    startBigEvent(w);
    expect(w.bigEvent!.calledOff).toBe(true);
    expect(w.budget.money).toBe(money);
  });

  it('a venue that goes mid-session makes that session bronze', () => {
    city();
    bidBigEvent(w, 'games'); startBigEvent(w);
    run(G.sessionTicks + G.breakTicks + 80);   // into swimming and gymnastics
    expect(w.bigEvent!.session).toBe(1);
    const arena = w.buildings.find((b) => b.kind === BUILDING_ARENA)!;
    expect(w.clearTile(arena.tx, arena.ty)).toBe(true);
    run(G.sessionTicks);
    expect(w.bigEvent!.tallies[1].lost).toBe(true);
    expect(w.bigEvent!.tallies[1].medal).toBe('bronze');
  });

  it('saved mid-session, it loads with its per-venue tallies and missing venues, as its own copy', () => {
    city({ arena: false });
    bidBigEvent(w, 'games'); startBigEvent(w);
    run(G.sessionTicks + G.breakTicks + 120);
    const before = w.bigEvent!.tallies[1].venues!.aquatics;
    const back = deserialize(serialize(w));
    expect(back.bigEvent!.missing).toEqual(['arena']);
    expect(back.bigEvent!.tallies[1].venues!.aquatics).toEqual(before);
    back.bigEvent!.tallies[1].venues!.aquatics.passes++;
    expect(w.bigEvent!.tallies[1].venues!.aquatics.passes).toBe(before.passes);
  });

  it('the toolbar offers the pool and the arena from the bid on, the village while preparing, the monument with a medal', () => {
    city({ pool: false, arena: false });
    const shown = () => [BUILDING_AQUATICS, BUILDING_ARENA, BUILDING_VILLAGE, BUILDING_GAMES_MONUMENT].map((k) => gamesToolShown(w, k));
    expect(shown()).toEqual([false, false, false, false]);
    bidBigEvent(w, 'games');
    expect(shown()).toEqual([true, true, true, false]);
    w.bigEvent = null;
    w.bigEventLog.games = { tick: w.tick, medal: 'silver', held: 1, best: 'silver' };
    expect(shown()).toEqual([true, true, false, true]);
    setBigEventDebug(false);
    expect(shown()).toEqual([false, false, false, false]);
  });

  it('the pool and the arena are walk-in places only while a Games session uses them, keeping their stations\' road exits', () => {
    city();
    const pool = w.buildings.find((b) => b.kind === BUILDING_AQUATICS)!, arena = w.buildings.find((b) => b.kind === BUILDING_ARENA)!;
    expect(walkVenues(w)).toEqual([]);   // standing, no Games
    bidBigEvent(w, 'games'); startBigEvent(w);
    run(20);
    expect(walkVenues(w)).toEqual([]);   // the opening, at the stadium
    run(G.sessionTicks + G.breakTicks);
    expect(walkVenues(w)).toEqual([
      { tiles: w.buildingTilesAt(pool.tx, pool.ty), gates: w.buildingAccessRoads(pool.tx, pool.ty), openExit: true },
      { tiles: w.buildingTilesAt(arena.tx, arena.ty), gates: w.buildingAccessRoads(arena.tx, arena.ty), openExit: true },
    ]);
    run(G.sessionTicks);
    expect(walkVenues(w)).toEqual([]);   // the break
  });

  it('a venue on a road the city does not reach is flagged for the card (not a target: it may still fill by train)', () => {
    city({ arena: false });
    for (let x = 40; x <= 50; x++) w.setRoad(x, 10, ROAD_STREET);
    expect(w.placeBuilding(42, 6, BUILDING_ARENA)).toBe(true);
    w.roadNetDirty = true; new NetworkSystem().update(w);   // the road networks, as each tick works them out
    expect(venueJoinsCity(w, 'aquatics')).toBe(true);
    expect(venueJoinsCity(w, 'arena')).toBe(false);
  });

  it('fans turned away at the nearer venue still reach the farther one (their second try judged on free-flow times)', () => {
    // CITY-ONCALL's review of #1127: on golden-1 the arena filled and the pool got 0 of 212, its fans stranded.
    // Homes in the west (streets y = 30, 33, 36, 39 off x = 2), the pool among them; the arena at the far east end
    // of y = 30, 80 tiles on. More fans than the pool's places: the rest are turned away and try the arena.
    w = landWorld(96);
    for (let x = 2; x <= 93; x++) w.setRoad(x, ROW, ROAD_STREET);
    for (const y of [33, 36, 39]) for (let x = 2; x <= 40; x++) w.setRoad(x, y, ROAD_STREET);
    for (let y = 30; y <= 39; y++) w.setRoad(2, y, ROAD_STREET);
    for (const y of [31, 32, 34, 35, 37, 38]) for (let x = 4; x <= 40; x++) { const i = w.grid.idx(x, y); w.layers.zone[i] = ZONE_R; w.layers.devLevel[i] = 3; }
    expect(w.placeBuilding(8, 26, BUILDING_AQUATICS)).toBe(true);
    expect(w.placeBuilding(86, 26, BUILDING_ARENA)).toBe(true);
    expect(w.placeBuilding(50, 25, BUILDING_STADIUM_SMALL)).toBe(true);
    w.stats.population = 100_000; w.budget.money = 10_000_000; w.budget.politicalCapital = 5_000; w.tick = FLOW * 10;
    transit = new TransitSystem();
    bidBigEvent(w, 'games');
    w.stats.population = 0;   // the base places (350 at the opening; the pool 212, the arena 173 on swimming)
    startBigEvent(w);
    run(2 * G.sessionTicks + G.breakTicks);
    const s = venueStats(w.bigEvent!.tallies[1]);
    expect(s.aquatics!.fill).toBeGreaterThan(0.5);
    expect(s.arena!.fill).toBeGreaterThan(0.5);
  });

  it('walkers lift only their own venue\'s jam (rule 2 per venue): a station by the pool does nothing for the arena', () => {
    // The homes (x 4–23) with a station (12, 29); a subway under y = 29 to a station (57, 29) by the pool (x 59–63);
    // the arena (x 70–73) and the stadium (x 82–85) further on, with no station near.
    w = landWorld(96);
    for (let x = 2; x <= 93; x++) w.setRoad(x, ROW, ROAD_STREET);
    for (let k = 0; k < 20; k++) { const i = w.grid.idx(4 + k, ROW + 1); w.layers.zone[i] = ZONE_R; w.layers.devLevel[i] = 3; }
    expect(w.placeBuilding(12, 29, BUILDING_SUBWAY_STATION, 0)).toBe(true);
    expect(w.placeBuilding(57, 29, BUILDING_SUBWAY_STATION, 0)).toBe(true);
    for (let x = 14; x <= 55; x++) w.layTrack(x, 29, RAIL_SUBWAY);
    expect(w.placeBuilding(59, 26, BUILDING_AQUATICS)).toBe(true);
    expect(w.placeBuilding(70, 26, BUILDING_ARENA)).toBe(true);
    expect(w.placeBuilding(82, 25, BUILDING_STADIUM_SMALL)).toBe(true);
    w.stats.population = 100_000; w.budget.money = 10_000_000; w.budget.politicalCapital = 5_000; w.tick = FLOW * 10;
    transit = new TransitSystem();
    bidBigEvent(w, 'games'); startBigEvent(w);
    run(2 * G.sessionTicks + G.breakTicks);
    const s = venueStats(w.bigEvent!.tallies[1]);
    expect(s.aquatics!.walk).toBeGreaterThan(0);
    expect(s.arena!.walk).toBe(0);
  });

  it('points: gold needs 11 (at most one silver), silver 6; a medal less per missing venue', () => {
    expect(gamesResult(['gold', 'gold', 'gold', 'gold'], 0)).toBe('gold');
    expect(gamesResult(['gold', 'gold', 'gold', 'silver'], 0)).toBe('gold');
    expect(gamesResult(['gold', 'gold', 'gold', 'bronze'], 0)).toBe('silver');
    expect(gamesResult(['bronze', 'silver', 'silver', 'bronze'], 0)).toBe('silver');
    expect(gamesResult(['bronze', 'silver', 'bronze', 'bronze'], 0)).toBe('bronze');
    expect(gamesResult(['gold', 'gold', 'gold', 'gold'], 1)).toBe('silver');
    expect(gamesResult(['gold', 'gold', 'gold', 'gold'], 3)).toBe('bronze');
  });
});
