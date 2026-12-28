// The Herculean Games (sim/games.ts on sim/bigEvents.ts; rules docs/GAMES_DESIGN.md). Stand-in buildings for the
// pool (the fairground) and the arena (the museum) through setGamesSites, until the engine's venues are on main.

import { describe, it, expect, beforeEach, afterEach } from 'vitest';
import type { World } from '../sim/World';
import { TransitSystem } from '../sim/systems/TransitSystem';
import { BUILDING_STADIUM, BUILDING_STADIUM_SMALL, BUILDING_FAIRGROUND, BUILDING_MUSEUM, ROAD_STREET, ZONE_R } from '../sim/constants';
import { BALANCE } from '../data/balance';
import { bidBigEvent, bidBlocker, startBigEvent, tickBigEvents, readyToStart, bigEventTargets, setBigEventDebug } from '../sim/bigEvents';
import { setGamesSites, gamesSites, gamesResult, gamesSeats, sessionVenues, type GamesSites } from '../sim/games';
import { landWorld } from './pcTestWorld';
import { serialize, deserialize } from '../persistence/Serializer';

const FLOW = BALANCE.transit.flowInterval;
const G = BALANCE.games;
const ROW = 30;
const LE = BALANCE.leisure as unknown as { gateways: Record<number, number> };
const shippedGateways = { ...LE.gateways };
let shippedSites: GamesSites;
let lacks: string[] | null = [];

let w: World;
let transit: TransitSystem;

/** A street along y = 30 with the stadium, the stand-in pool and arena on it, and level-3 homes south of it. */
function city(opt: { pool?: boolean; arena?: boolean; stadium?: boolean } = {}): void {
  w = landWorld(96);
  for (let x = 2; x <= 93; x++) w.setRoad(x, ROW, ROAD_STREET);
  for (let k = 0; k < 60; k++) { const i = w.grid.idx(10 + k, ROW + 1); w.layers.zone[i] = ZONE_R; w.layers.devLevel[i] = 3; }
  if (opt.stadium !== false) expect(w.placeBuilding(60, 25, BUILDING_STADIUM_SMALL)).toBe(true);
  if (opt.pool !== false) expect(w.placeBuilding(20, 24, BUILDING_FAIRGROUND)).toBe(true);
  if (opt.arena !== false) expect(w.placeBuilding(40, 28, BUILDING_MUSEUM)).toBe(true);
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
  shippedSites = gamesSites();
  lacks = [];
  setGamesSites({ kinds: { stadium: [BUILDING_STADIUM, BUILDING_STADIUM_SMALL], aquatics: [BUILDING_FAIRGROUND], arena: [BUILDING_MUSEUM] }, villageLacks: () => lacks });
});
afterEach(() => { setBigEventDebug(false); LE.gateways = { ...shippedGateways }; setGamesSites(shippedSites); });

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
    expect(w.placeBuilding(40, 28, BUILDING_MUSEUM)).toBe(true);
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
    const museum = w.buildings.find((b) => b.kind === BUILDING_MUSEUM)!;
    expect(w.clearTile(museum.tx, museum.ty)).toBe(true);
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
