import { newEventClock, eventStatus, tickEvents } from '../sim/eventDays';
// The Herculean Games (sim/games.ts on sim/bigEvents.ts; rules docs/GAMES_DESIGN.md), on the engine's pool and
// arena. The village's readiness is set by each test (setGamesSites), so a town needs no power plant or school.

import { describe, it, expect, beforeEach, afterEach } from 'vitest';
import type { World } from '../sim/World';
import { TransitSystem } from '../sim/systems/TransitSystem';
import { BUILDING_STADIUM, BUILDING_STADIUM_SMALL, BUILDING_SUBWAY_STATION, RAIL_SUBWAY, BUILDING_AQUATICS, BUILDING_ARENA, BUILDING_VILLAGE, BUILDING_VILLAGE_HOMES, BUILDING_GAMES_MONUMENT, ROAD_STREET, ROAD_AVENUE, ZONE_R } from '../sim/constants';
import { BALANCE } from '../data/balance';
import { bidBigEvent, bidBlocker, startBigEvent, tickBigEvents, readyToStart, bigEventTargets, setBigEventDebug, repeatWaitDays, cleanLoadedBigEvent, visitorsIn, bigSessionOn } from '../sim/bigEvents';
import { eventOn } from '../sim/eventDays';
import { pcCap } from '../sim/politics';
import { setGamesSites, resetGamesSites, gamesToolShown, venueJoinsCity, setGamesSplit, gamesSplit, canSplit, extraStranded, venueStats, adviseVenue, stationHint, streetsJammed, mainNetShare, cutOffShare, gamesResult, gamesPoints, gamesMaxPoints, gamesSeats, sessionVenues, gamesReadiness, splitBlocker, splitToward, venuesSharedStreets, sessionKey, liftedJam, reachedGates, gamesVenue, GAMES_DEF } from '../sim/games';
import { landWorld } from './pcTestWorld';
import { ROAD_NONE } from '../sim/constants';
import { walkVenues } from '../sim/TrafficData';
import { cityPull } from '../sim/leisureTraffic';
import { BulldozeCommand } from '../commands/BulldozeCommand';
import { heldTiles, MEDAL_POINTS, tallyStuck, bigEventLifts, type SessionTally, type Medal } from '../sim/bigEvents';
import { NetworkSystem } from '../sim/systems/NetworkSystem';
import { serialize, deserialize } from '../persistence/Serializer';
import { broadcastLine, gamesView } from '../ui/gamesView';
import { eventUi } from '../ui/events';
import { t } from '../i18n';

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
/** Session k's length in ticks. */
const len = (k: number): number => G.sessions[k].ticks ?? G.sessionTicks;
/** Ticks from the start to when session k begins (the opening at once; a break between each). */
const at = (k: number): number => { let n = 0; for (let j = 0; j < k; j++) n += len(j) + G.breakTicks; return n; };
/** Ticks from the start to a moment in the break before session k. */
const brk = (k: number): number => at(k) - G.breakTicks + 2;
const wholeGames = at(G.sessions.length - 1) + len(G.sessions.length - 1) + 4;
/** The programme's sessions by key, for reading the tests. */
const S = Object.fromEntries(G.sessions.map((x, k) => [x.key, k])) as Record<string, number>;

beforeEach(() => {
  setBigEventDebug(true);
  LE.gateways = {};
  lacks = [];
  setGamesSites({ kinds: { stadium: [BUILDING_STADIUM, BUILDING_STADIUM_SMALL], aquatics: [BUILDING_AQUATICS], arena: [BUILDING_ARENA] }, villageLacks: () => lacks });
});
afterEach(() => { setBigEventDebug(false); LE.gateways = { ...shippedGateways }; resetGamesSites(); });

describe('the Herculean Games', () => {
  it('is live (no debug), from 100k, and costs $20 a resident', () => {
    city();
    setBigEventDebug(false);
    expect(GAMES_DEF.debugOnly).toBeFalsy();
    w.stats.population = 99_000;
    expect(bidBlocker(w, 'games')).toBe('population');
    w.stats.population = 100_000;
    expect(bidBigEvent(w, 'games')).toBe(true);
    expect(w.budget.money).toBe(10_000_000 - 2_000_000);
    expect(w.bigEvent!.deadlineTick - w.tick).toBe(360 * BALANCE.ticksPerDay);
    expect(gamesSeats(w)).toBe(875);
  });

  it('pays the broadcast rights once at the end: the bid\'s cash at gold, half at silver, nothing at bronze; not again after a save and load', () => {
    city();
    bidBigEvent(w, 'games'); startBigEvent(w);
    const paid = w.bigEvent!.moneyPaid;
    expect(paid).toBe(2_000_000);
    run(wholeGames - 6);
    expect(w.bigEvent!.phase).toBe('running');
    // The toy town's own medal is bronze: the sessions before the closing won, so the result pays.
    w.bigEvent!.tallies.slice(0, -1).forEach((x) => { x.medal = 'gold'; });
    const before = w.budget.money;
    run(6);
    const e = w.bigEvent!;
    expect(e.phase).toBe('done');
    const sum = Math.round(G.broadcast[e.medal!] * paid);
    expect(sum).toBeGreaterThan(0);
    expect(e.broadcast).toBe(sum);
    // Other money moves over those few ticks (upkeep, tickets): the payment is the step.
    expect(w.budget.money - before).toBeGreaterThan(sum - 50_000);
    expect(w.budget.money - before).toBeLessThan(sum + 50_000);
    const back = deserialize(serialize(w));
    cleanLoadedBigEvent(back);
    expect(back.bigEvent!.broadcast).toBe(sum);
    const m = back.budget.money;
    w = back;
    run(20);
    expect(Math.abs(w.budget.money - m)).toBeLessThan(50_000);   // nothing paid twice
    expect(G.broadcast).toEqual({ gold: 1, silver: 0.5, bronze: 0 });
  });

  it('names the broadcast rights on the result and the finished card', () => {
    city();
    bidBigEvent(w, 'games'); startBigEvent(w);
    run(wholeGames);
    const e = w.bigEvent!;
    e.medal = 'gold'; e.broadcast = 4_712_000;
    expect(broadcastLine(4_712_000)).toBe(t('ui.games.broadcast', { money: '$4.7M' }));
    expect(gamesView(w)!.lines.map((l) => l.text)).toContain(broadcastLine(4_712_000));
    const r = eventUi('games')!.result(w, { kind: 'games', medal: 'gold', wasBest: null, pc: 0, boostDays: 360, tx: 0, ty: 0 } as never)!;
    expect(r.won).toContain(broadcastLine(4_712_000));
    e.broadcast = 0;
    expect(gamesView(w)!.lines.map((l) => l.text).some((x) => x.includes('+$'))).toBe(false);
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

  it('runs the seven sessions, each at its own venues, each venue judged on its own', () => {
    city();
    bidBigEvent(w, 'games'); startBigEvent(w);
    expect(w.bigEvent!.missing).toEqual([]);
    run(wholeGames);
    const e = w.bigEvent!;
    expect(e.phase).toBe('done');
    expect(e.tallies.map((t) => Object.keys(t.venues ?? {}).sort())).toEqual([
      ['stadium'], ['aquatics'], ['arena', 'stadium'], ['aquatics'], ['arena'], ['aquatics', 'arena', 'stadium'], ['stadium'],
    ]);
    // At athletics and gymnastics the arena's places are its 40% of the session's.
    expect(e.tallies[S.athletics].venues!.arena.seats).toBeCloseTo(0.4 * Math.round(gamesSeats(w) * 1.5), 0);
    expect(e.medal).toBe(gamesResult(e.tallies.map((t) => t.medal!), 0));
    expect(w.bigEventLog.games?.medal).toBe(e.medal);
  });

  it('all or nothing (rule 6): a venue missing at the deadline calls the Games off, no medal, no refund, the buildings kept', () => {
    city({ arena: false });
    bidBigEvent(w, 'games');
    const money = w.budget.money, pc = w.budget.politicalCapital, buildings = w.buildings.length;
    run(360 * BALANCE.ticksPerDay);   // the deadline: called off
    expect(w.bigEvent!.calledOff).toBe(true);
    expect(w.bigEvent!.tallies).toEqual([]);   // no sessions
    run(1);
    expect(w.bigEvent).toBeNull();   // no payoff to run on
    expect(w.bigEventLog.games).toMatchObject({ medal: null, held: 0, lacked: ['arena'] });
    expect(w.budget.money).toBe(money);
    expect(w.budget.politicalCapital).toBe(pc);
    expect(w.buildings.length).toBe(buildings);
    // The wait before the next bid is its own number (calledOffDays), from the day it was called off.
    expect(repeatWaitDays(w, GAMES_DEF)).toBe(G.calledOffDays);
    expect(bidBlocker(w, 'games')).toBe('wait');
  });

  it('at the end, with a medal: the village becomes homes, and the boom lifts the land round each venue', () => {
    city();
    expect(w.placeBuilding(75, 31, BUILDING_VILLAGE)).toBe(true);
    bidBigEvent(w, 'games'); startBigEvent(w);
    run(wholeGames);
    const e = w.bigEvent!;
    expect(e.phase).toBe('done');
    expect(e.medal).not.toBeNull();
    expect(w.buildings.some((b) => b.kind === BUILDING_VILLAGE_HOMES)).toBe(true);
    expect(w.buildings.some((b) => b.kind === BUILDING_VILLAGE)).toBe(false);
    // The boom's points: each venue's middle (the pool x 20–24, the arena x 40–43, the stadium x 60–63).
    expect(GAMES_DEF.liftPoints!(w).map((p) => p.x)).toEqual([61.5, 22, 41.5]);
    const lifts = bigEventLifts(w);
    if (G.rewards[e.medal!].lift > 0) {
      expect(lifts.length).toBe(3);   // the stadium, the pool and the arena
      expect(lifts.map((l) => l.x)).toEqual([61.5, 22, 41.5]);
    } else expect(lifts).toEqual([]);
  });

  it('called off, the village stays empty for the next bid', () => {
    city({ arena: false });
    expect(w.placeBuilding(75, 31, BUILDING_VILLAGE)).toBe(true);
    bidBigEvent(w, 'games');
    run(360 * BALANCE.ticksPerDay);
    expect(w.bigEvent!.calledOff).toBe(true);
    expect(w.buildings.some((b) => b.kind === BUILDING_VILLAGE)).toBe(true);
    expect(bigEventLifts(w)).toEqual([]);
  });

  it('a village not ready at the deadline calls them off too, and says what lacked', () => {
    city();
    lacks = ['school'];
    bidBigEvent(w, 'games');
    run(360 * BALANCE.ticksPerDay);
    expect(w.bigEvent!.calledOff).toBe(true);
    expect(w.bigEventLog.games).toMatchObject({ medal: null, lacked: ['village'] });
  });

  it('while preparing, the card gets each venue\'s and the village\'s lacks and the days left', () => {
    city({ arena: false });
    lacks = ['power', 'school'];
    expect(gamesReadiness(w)).toBeNull();
    bidBigEvent(w, 'games');
    run(30 * BALANCE.ticksPerDay);
    expect(gamesReadiness(w)).toEqual({ daysLeft: 330, lacks: { stadium: [], aquatics: [], arena: ['build'], village: ['power', 'school'] } });
    expect(w.placeBuilding(40, 23, BUILDING_ARENA)).toBe(true);   // off the street: built, no gate on a road
    expect(gamesReadiness(w)!.lacks.arena).toEqual(['road']);
    lacks = null;
    expect(gamesReadiness(w)!.lacks.village).toEqual(['build']);
  });

  it('no stadium: called off, no refund', () => {
    city({ stadium: false });
    bidBigEvent(w, 'games');
    const money = w.budget.money;
    startBigEvent(w);
    expect(w.bigEvent!.calledOff).toBe(true);
    expect(w.budget.money).toBe(money);
    expect(w.bigEventLog.games!.lacked).toEqual(['stadium']);   // the card says why
  });

  it('a stadium no road reaches: called off, and says so', () => {
    city({ stadium: false });
    expect(w.placeBuilding(60, 22, BUILDING_STADIUM_SMALL)).toBe(true);   // off the street
    bidBigEvent(w, 'games');
    startBigEvent(w);
    expect(w.bigEvent!.calledOff).toBe(true);
    expect(w.bigEventLog.games!.lacked).toEqual(['stadium']);
  });

  it('a venue that goes mid-session makes that session bronze', () => {
    city();
    bidBigEvent(w, 'games'); startBigEvent(w);
    run(at(S.volleyball) + 80);   // into volleyball, at the arena
    expect(w.bigEvent!.session).toBe(S.volleyball);
    const arena = w.buildings.find((b) => b.kind === BUILDING_ARENA)!;
    expect(w.clearTile(arena.tx, arena.ty)).toBe(true);
    run(len(S.volleyball));
    expect(w.bigEvent!.tallies[S.volleyball].lost).toBe(true);
    expect(w.bigEvent!.tallies[S.volleyball].medal).toBe('bronze');
  });

  it('an old debug save in the middle of a four-session Games: dropped on load, its bid refunded, nothing logged', () => {
    city();
    w.budget.politicalCapital = Math.round(pcCap(w) * 0.9);   // under the cap, so the refund shows
    const money = w.budget.money, pc = w.budget.politicalCapital;
    bidBigEvent(w, 'games'); startBigEvent(w);
    expect(w.bigEvent!.pcPaid).toBeGreaterThan(0);
    run(at(S.swimming) + 30);
    // As the four-session programme saved it: no programme number, four tallies, in its second session.
    const e = w.bigEvent!;
    delete e.programme;
    e.tallies.length = 4;
    const back = deserialize(serialize(w));
    cleanLoadedBigEvent(back);   // what a load does (main.ts)
    expect(back.bigEvent).toBeNull();
    expect(back.budget.money).toBe(money);
    expect(back.budget.politicalCapital).toBeGreaterThanOrEqual(pc - 1);   // the PC paid comes back (regrowth meanwhile aside)
    expect(back.budget.politicalCapital).toBeLessThanOrEqual(pcCap(back));
    expect(back.bigEventLog.games).toBeUndefined();   // no called-off entry, so no four-year wait
    expect(bidBlocker(back, 'games')).toBeNull();
  });

  it('the refund of an old save never lowers PC that was already over the cap', () => {
    city();
    bidBigEvent(w, 'games'); startBigEvent(w);
    run(at(S.swimming) + 30);
    const e = w.bigEvent!;
    delete e.programme;
    e.tallies.length = 4;
    const back = deserialize(serialize(w));
    const over = pcCap(back) + 50;
    back.budget.politicalCapital = over;
    cleanLoadedBigEvent(back);
    expect(back.bigEvent).toBeNull();
    expect(back.budget.politicalCapital).toBe(over);
  });

  it('an old four-session Games finished in a save keeps its own session names', () => {
    const done = { medal: 'gold' } as SessionTally;
    const old = { tallies: [done, done, done, done] };
    expect([0, 1, 2, 3].map((k) => sessionKey(k, old))).toEqual(['opening', 'swimming', 'finals', 'closing']);
    const now = { programme: G.programme, tallies: G.sessions.map(() => done) };
    expect(G.sessions.map((_, k) => sessionKey(k, now))).toEqual(G.sessions.map((x) => x.key));
  });

  it('a save of this programme mid-session loads and carries on', () => {
    city();
    bidBigEvent(w, 'games'); startBigEvent(w);
    run(at(S.athletics) + 30);
    const back = deserialize(serialize(w));
    cleanLoadedBigEvent(back);
    expect(back.bigEvent!.session).toBe(S.athletics);
    expect(back.bigEvent!.tallies).toHaveLength(G.sessions.length);
  });

  it('the stadium three times (athletics, finals night, the closing): each crowd is gone before the next, and no league game comes between', () => {
    city();
    bidBigEvent(w, 'games'); startBigEvent(w);
    let leagueGame = false;
    const inBreak: number[] = [];
    for (let k = 0; k < wholeGames; k++) {
      run(1);
      if (eventOn(w)) leagueGame = true;
      // The last tick of every break: nobody left from the session before.
      const e = w.bigEvent!;
      if (e.phase === 'running' && e.tallies[e.session].start < 0 && e.nextStart - w.tick === 1) inBreak.push(visitorsIn(w) + (bigSessionOn(w) ? 1 : 0));
    }
    expect(w.bigEvent!.phase).toBe('done');
    expect(leagueGame).toBe(false);
    expect(inBreak).toHaveLength(G.sessions.length - 1);
    expect(inBreak.every((n) => n === 0)).toBe(true);
  });

  it('saved mid-session, it loads with its per-venue tallies and missing venues, as its own copy', () => {
    city();
    bidBigEvent(w, 'games'); startBigEvent(w);
    run(at(S.swimming) + 120);
    w.bigEvent!.missing = ['village'];
    const before = w.bigEvent!.tallies[1].venues!.aquatics;
    const back = deserialize(serialize(w));
    expect(back.bigEvent!.missing).toEqual(['village']);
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
    setBigEventDebug(false);   // live: the same without debug
    expect(shown()).toEqual([true, true, false, true]);
  });

  it('the pool and the arena are walk-in places only while the Games run, keeping their stations\' road exits', () => {
    city();
    const pool = w.buildings.find((b) => b.kind === BUILDING_AQUATICS)!, arena = w.buildings.find((b) => b.kind === BUILDING_ARENA)!;
    const both = () => [
      { tiles: w.buildingTilesAt(pool.tx, pool.ty), gates: w.buildingAccessRoads(pool.tx, pool.ty), openExit: true },
      { tiles: w.buildingTilesAt(arena.tx, arena.ty), gates: w.buildingAccessRoads(arena.tx, arena.ty), openExit: true },
    ];
    expect(walkVenues(w)).toEqual([]);   // standing, no Games
    bidBigEvent(w, 'games');
    expect(walkVenues(w)).toEqual([]);   // preparing
    startBigEvent(w);
    run(20);
    expect(walkVenues(w)).toEqual(both());   // the opening: the same list all through (no relink at each session)
    run(at(S.swimming));
    expect(walkVenues(w)).toEqual(both());
    run(wholeGames);
    expect(w.bigEvent!.phase).toBe('done');
    expect(walkVenues(w)).toEqual([]);   // over
  });

  it('a venue on a road the city does not reach is flagged for the card (not a target: it may still fill by train)', () => {
    city({ arena: false });
    for (let x = 40; x <= 50; x++) w.setRoad(x, 10, ROAD_STREET);
    expect(w.placeBuilding(42, 6, BUILDING_ARENA)).toBe(true);
    w.roadNetDirty = true; new NetworkSystem().update(w);   // the road networks, as each tick works them out
    expect(venueJoinsCity(w, 'aquatics')).toBe(true);
    expect(venueJoinsCity(w, 'arena')).toBe(false);
  });

  describe('in the breaks (rule 5): the ticket split', () => {
    /** A station within walking distance of the arena's gates (x 40–43 on y = 30), far from the stadium's (x 60–63). */
    const stationByArena = () => expect(w.placeBuilding(45, 27, BUILDING_SUBWAY_STATION, 0)).toBe(true);
    /** And one by the stadium, far from the arena. */
    const stationByStadium = () => expect(w.placeBuilding(65, 27, BUILDING_SUBWAY_STATION, 0)).toBe(true);

    it('moves the tickets of a two-venue session (athletics and gymnastics), up to 80/20, only in the break before it', () => {
      city();
      stationByArena();
      bidBigEvent(w, 'games');
      expect(canSplit(w)).toBe(false);   // preparing
      startBigEvent(w);
      run(10);
      expect(setGamesSplit(w, 'arena', 0.7)).toBe(false);   // the opening is on
      run(brk(S.swimming));
      expect(canSplit(w)).toBe(false);   // before swimming: one venue
      run(brk(S.athletics) - brk(S.swimming));
      expect(w.bigEvent!.session).toBe(S.athletics);
      expect(canSplit(w)).toBe(true);
      expect(splitToward(w)).toBe('arena');   // the card points toward the venue with the station
      expect(gamesSplit(w).stadium).toBeCloseTo(0.6, 9);
      expect(setGamesSplit(w, 'aquatics', 0.7)).toBe(false);   // not one of this session's venues
      expect(setGamesSplit(w, 'arena', 0.95)).toBe(true);
      expect(gamesSplit(w).arena).toBeCloseTo(0.8, 9);
      expect(setGamesSplit(w, 'arena', 0.7)).toBe(true);
      expect(sessionVenues(w, S.athletics)).toEqual([{ v: 'stadium', share: expect.closeTo(0.3, 9) }, { v: 'arena', share: expect.closeTo(0.7, 9) }]);
      run(at(S.athletics) + len(S.athletics) - brk(S.athletics));
      expect(w.bigEvent!.tallies[S.athletics].venues!.arena.seats).toBeCloseTo(0.7 * Math.round(gamesSeats(w) * 1.5), 6);
      run(brk(S.finals) - (at(S.athletics) + len(S.athletics)));
      expect(w.bigEvent!.session).toBe(S.finals);
      expect(canSplit(w)).toBe(false);   // finals night: three venues, no split
    });

    it('only where exactly one venue has a station: equally placed, it could only make the jam worse', () => {
      city();
      bidBigEvent(w, 'games'); startBigEvent(w);
      run(brk(S.athletics));
      expect(splitBlocker(w)).toBe('evenlyPlaced');   // no station at either
      expect(splitToward(w)).toBeNull();
      stationByArena();
      expect(splitBlocker(w)).toBeNull();
      stationByStadium();
      expect(splitBlocker(w)).toBe('evenlyPlaced');
      expect(setGamesSplit(w, 'arena', 0.8)).toBe(false);
    });

    it('a second station built in the break after choosing: the session goes back to the programme\'s 60/40', () => {
      city();
      stationByArena();
      bidBigEvent(w, 'games'); startBigEvent(w);
      run(brk(S.athletics));
      expect(setGamesSplit(w, 'arena', 0.8)).toBe(true);
      stationByStadium();
      run(G.breakTicks);
      expect(w.bigEvent!.tallies[S.athletics].start).toBeGreaterThanOrEqual(0);
      expect(gamesSplit(w, S.athletics).stadium).toBeCloseTo(0.6, 9);
      expect(sessionVenues(w, S.athletics)).toEqual([{ v: 'stadium', share: 0.6 }, { v: 'arena', share: 0.4 }]);
    });

    it('a split kept when nothing changed in the break', () => {
      city();
      stationByArena();
      bidBigEvent(w, 'games'); startBigEvent(w);
      run(brk(S.athletics));
      expect(setGamesSplit(w, 'arena', 0.8)).toBe(true);
      run(G.breakTicks);
      expect(w.bigEvent!.tallies[S.athletics].start).toBeGreaterThanOrEqual(0);
      expect(gamesSplit(w, S.athletics).arena).toBeCloseTo(0.8, 9);
    });

    it('not with a venue gone since the start', () => {
      city();
      stationByArena();
      bidBigEvent(w, 'games'); startBigEvent(w);
      run(brk(S.athletics));
      expect(canSplit(w)).toBe(true);
      const arena = w.buildings.find((b) => b.kind === BUILDING_ARENA)!;
      expect(w.clearTile(arena.tx, arena.ty)).toBe(true);
      expect(splitBlocker(w)).toBe('venueGone');
      expect(setGamesSplit(w, 'arena', 0.8)).toBe(false);
    });

    it('not when the two venues share their streets: moving tickets between them can\'t lower either\'s jam', () => {
      city({ arena: false });
      expect(w.placeBuilding(65, 26, BUILDING_ARENA)).toBe(true);   // beside the stadium
      bidBigEvent(w, 'games'); startBigEvent(w);
      run(brk(S.athletics));
      expect(venuesSharedStreets(w, 'stadium', 'arena')).toBeGreaterThanOrEqual(G.splitShared);
      expect(splitBlocker(w)).toBe('shareStreets');
      expect(setGamesSplit(w, 'arena', 0.8)).toBe(false);
    });

    it('the shipped town\'s stadium and arena, 17 tiles apart, share too little of their streets to block it', () => {
      city();
      expect(venuesSharedStreets(w, 'stadium', 'arena')).toBeLessThan(G.splitShared);
    });
  });

  describe('locks (rule 7)', () => {
    it('holds the venues, their gates and the village from the start to the end', () => {
      city();
      expect(w.placeBuilding(76, 24, BUILDING_VILLAGE)).toBe(true);
      bidBigEvent(w, 'games');
      expect(heldTiles(w)).toEqual([]);
      startBigEvent(w);
      const held = new Set(heldTiles(w));
      for (const kind of [BUILDING_STADIUM_SMALL, BUILDING_AQUATICS, BUILDING_ARENA, BUILDING_VILLAGE]) {
        const b = w.buildings.find((x) => x.kind === kind)!;
        for (const i of w.buildingTilesAt(b.tx, b.ty)) expect(held.has(i)).toBe(true);
        if (kind !== BUILDING_VILLAGE) for (const g of w.buildingAccessRoads(b.tx, b.ty)) expect(held.has(g)).toBe(true);
      }
      const pool = w.buildings.find((x) => x.kind === BUILDING_AQUATICS)!;
      const cmd = new BulldozeCommand(pool.tx, pool.ty);
      expect(cmd.execute(w)).toBe(false);
      expect(cmd.failReason).toBe('eventOn');
      run(G.sessionTicks + 10);   // in a break too
      expect(new BulldozeCommand(pool.tx, pool.ty).execute(w)).toBe(false);
    });

    it('the pool and the arena take no everyday visitors while they host a session, and do in the breaks', () => {
      city();
      const open = cityPull(w);
      bidBigEvent(w, 'games'); startBigEvent(w);
      run(100);   // the opening, at the stadium: the pool and the arena stay open
      expect(cityPull(w)).toBe(open);
      run(at(S.swimming));   // swimming: the pool closes, the arena stays open
      expect(w.bigEvent!.session).toBe(S.swimming);
      expect(cityPull(w)).toBe(open - 15);
      run(len(S.swimming));   // the break after it
      expect(cityPull(w)).toBe(open);
      run(at(S.finals) - at(S.swimming) - len(S.swimming) + 100);   // finals night: both close
      expect(w.bigEvent!.session).toBe(S.finals);
      expect(cityPull(w)).toBe(open - 15 - 20);
    });

    it('cutting a district off in a break: its residents count as stuck from then on', () => {
      city();
      bidBigEvent(w, 'games'); startBigEvent(w);
      run(2 * G.sessionTicks + G.breakTicks + 10);
      expect(w.bigEvent!.session).toBe(2);
      expect(w.clearTile(46, ROW)).toBe(true);   // the homes east of it (x 47–69) on a piece of their own
      run(G.breakTicks + G.sessionTicks);
      expect(tallyStuck(w.bigEvent!.tallies[1])).toBeLessThan(0.01);
      expect(tallyStuck(w.bigEvent!.tallies[2])).toBeGreaterThan(0.3);
      expect(w.bigEvent!.tallies[2].medal).toBe('bronze');
    });
  });

  describe('the review\'s medal tricks', () => {
    it('CITY-ONCALL\'s one-tile cut after the start (40 homes cut off from the stadium\'s side) wins nothing', () => {
      // Their probe: no NetworkSystem runs, only traffic and the event, so the cut must be seen from the roads themselves.
      const games = (cut: boolean) => {
        city();
        bidBigEvent(w, 'games'); startBigEvent(w);
        if (cut) w.setRoad(50, ROW, ROAD_NONE);
        run(wholeGames);
        const e = w.bigEvent!;
        return { medals: e.tallies.map((t) => t.medal), points: e.tallies.reduce((p, t) => p + MEDAL_POINTS[t.medal!], 0) };
      };
      const without = games(false), withCut = games(true);
      expect(withCut.points).toBeLessThanOrEqual(without.points);
      for (let k = 0; k < 4; k++) expect(MEDAL_POINTS[withCut.medals[k]!]).toBeLessThanOrEqual(MEDAL_POINTS[without.medals[k]!]);
    });

    it('only homes on the main network at the bid that lose it count: an island town, its growth and a bridge never do', () => {
      city();
      // An island town north: its own street (y = 12) and 80 homes, more than the 60 on the main street, so at the bid
      // the island is the biggest piece; the 60 homes by the venues are the other one.
      for (let x = 2; x <= 93; x++) w.setRoad(x, 12, ROAD_STREET);
      for (let x = 5; x <= 84; x++) { const i = w.grid.idx(x, 13); w.layers.zone[i] = ZONE_R; w.layers.devLevel[i] = 3; }
      w.invalidateIndex();
      bidBigEvent(w, 'games');
      expect(cutOffShare(w)).toBe(0);
      startBigEvent(w);
      run(20);
      expect(cutOffShare(w)).toBe(0);
      // The island grows (homes on its other side): still nothing.
      for (let x = 5; x <= 84; x++) { const i = w.grid.idx(x, 11); w.layers.zone[i] = ZONE_R; w.layers.devLevel[i] = 3; }
      w.invalidateIndex();
      expect(cutOffShare(w)).toBe(0);
      // A bridge joins the two: still nothing.
      for (let y = 13; y <= 29; y++) w.setRoad(90, y, ROAD_STREET);
      expect(cutOffShare(w)).toBe(0);
      // Now a cut on the island's own street, splitting off 30 of its bid-time homes from the rest of them: those count.
      expect(w.clearTile(34, 12)).toBe(true);
      w.setRoad(34, 12, 0);
      expect(cutOffShare(w)).toBeGreaterThan(0);
    });

    it('the result names the cut as what cost the most, so the tip can say to join the homes up again', () => {
      city();
      bidBigEvent(w, 'games'); startBigEvent(w);
      w.setRoad(50, ROW, ROAD_NONE);
      run(wholeGames);
      expect(w.bigEvent!.cause).toBe('cutOff');
    });

    it('a village that stops being ready (its power cut) counts as missing from the next session on', () => {
      city();
      bidBigEvent(w, 'games'); startBigEvent(w);
      run(10);
      expect(w.bigEvent!.missing).toEqual([]);
      lacks = ['power'];
      run(G.sessionTicks + G.breakTicks);
      expect(w.bigEvent!.session).toBe(1);
      expect(w.bigEvent!.missing).toEqual(['village']);
    });

    it('a session is judged from its own traffic round on: the round that began in the break is not counted', () => {
      city();
      bidBigEvent(w, 'games'); startBigEvent(w);
      run(G.sessionTicks + G.breakTicks + G.sessionTicks);
      const t = w.bigEvent!.tallies[1];
      expect(t.gamesPasses).toBeGreaterThan(0);
      expect(t.gamesPasses).toBeLessThan(t.judged);
      expect(t.venues!.aquatics.passes).toBe(t.gamesPasses);
    });

    it('the fill is the mean of the full-crowd passes, not the best one (a reload\'s first pass can read high)', () => {
      const t: SessionTally = { start: 0, judged: 12, wanted: 100, arrived: 100, seats: 100, stuckNow: 0, stuckSum: 0, pop: 1, jamSum: 0, medal: null,
        venues: { aquatics: { crowd: 10, jammed: 0, passes: 12, seats: 55, fillMax: 0.9, fillSum: 7.2, fillPasses: 10 } } };
      expect(venueStats(t).aquatics!.fill).toBeCloseTo(0.72, 9);   // gold needs 0.75; the best pass alone said 0.9
    });

    it('cutting a district off before the start counts too: against the city at the bid', () => {
      city();
      expect(mainNetShare(w)).toBe(1);
      bidBigEvent(w, 'games');
      expect(cutOffShare(w)).toBe(0);
      expect(w.clearTile(46, ROW)).toBe(true);
      expect(mainNetShare(w)).toBeCloseTo(36 / 60, 2);
      startBigEvent(w);
      run(2 * G.sessionTicks + G.breakTicks + 4);
      expect(tallyStuck(w.bigEvent!.tallies[1])).toBeGreaterThan(0.3);
      expect(w.bigEvent!.tallies[1].medal).toBe('bronze');
    });
  });

  describe('card helpers', () => {
    it('advice in a break is only about the next session\'s venues, by how each did last time; a station hint needs rail', () => {
      city();
      bidBigEvent(w, 'games'); startBigEvent(w);
      const e = w.bigEvent!;
      expect(adviseVenue(w)).toBeNull();   // the opening is next... and on
      run(brk(S.swimming));
      expect(adviseVenue(w)).toBeNull();   // the pool hasn't been used yet
      run(brk(S.diving) - brk(S.swimming));
      // Say the pool jammed on swimming, and the stadium at the opening.
      e.tallies[S.swimming].venues = { aquatics: { crowd: 10, jammed: 6, passes: 1, seats: 50, fillMax: 1 } };
      e.tallies[0].venues = { stadium: { crowd: 10, jammed: 9, passes: 1, seats: 50, fillMax: 1 } };
      expect(e.session).toBe(S.diving);
      expect(adviseVenue(w)).toBe('aquatics');   // not the stadium, which did worse but isn't next
      expect(stationHint(w)).toBeNull();          // no rail in this town
      run(brk(S.closing) - brk(S.diving));
      e.tallies[S.finals].venues = { stadium: { crowd: 10, jammed: 9, passes: 1, seats: 50, fillMax: 1 } };
      expect(e.session).toBe(S.closing);
      expect(adviseVenue(w)).toBe('stadium');   // the closing: judged on the stadium's last use, finals night
    });

    it('says when everyday traffic already jams a venue\'s streets', () => {
      city();
      run(FLOW * 2);
      expect(streetsJammed(w)).toEqual([]);
      const t = w.traffic!;
      for (const m of t.markets) m.volume.fill(0);
      // Jam the streets round the pool with everyday traffic.
      const pool = w.buildings.find((b) => b.kind === BUILDING_AQUATICS)!;
      for (let x = pool.tx - 8; x <= pool.tx + 12; x++) { const i = w.grid.idx(x, ROW); if (w.layers.roadClass[i]) t.markets[0].volume[i] = 1e6; }
      expect(streetsJammed(w)).toContain('aquatics');
    });

    it('also when everyday traffic jams half a venue\'s gates, the streets round it clear', () => {
      city();
      run(FLOW * 2);
      const t = w.traffic!;
      for (const m of t.markets) m.volume.fill(0);
      const pool = w.buildings.find((b) => b.kind === BUILDING_AQUATICS)!;
      for (const g of w.buildingAccessRoads(pool.tx, pool.ty)) t.markets[0].volume[g] = 1e6;
      expect(streetsJammed(w)).toContain('aquatics');
    });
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
    run(at(S.finals) + len(S.finals));
    // Finals night: the pool fills from the homes round it, and those it turns away fill the stadium further on.
    // (The arena, furthest, gets none here: a fan has two tries, and the second ends at the stadium.)
    const s = venueStats(w.bigEvent!.tallies[S.finals]);
    expect(s.aquatics!.fill).toBeGreaterThan(0.5);
    expect(s.stadium!.fill).toBeGreaterThan(0.5);
  });

  it('a station built by the pool in a break never lowers that session\'s medal', () => {
    // The homes (x 4–23) with a station (12, 29) and a subway under y = 29 to x 55; the pool (x 59–63) at its end,
    // the arena (x 70–73) and the stadium (x 82–85) further on. With `build`, a station (57, 29) goes in at the line's
    // end, by the pool, in the break before diving.
    const finals = (build: boolean) => {
      w = landWorld(96);
      for (let x = 2; x <= 93; x++) w.setRoad(x, ROW, ROAD_STREET);
      for (let k = 0; k < 20; k++) { const i = w.grid.idx(4 + k, ROW + 1); w.layers.zone[i] = ZONE_R; w.layers.devLevel[i] = 3; }
      expect(w.placeBuilding(12, 29, BUILDING_SUBWAY_STATION, 0)).toBe(true);
      for (let x = 14; x <= 55; x++) w.layTrack(x, 29, RAIL_SUBWAY);
      expect(w.placeBuilding(59, 26, BUILDING_AQUATICS)).toBe(true);
      expect(w.placeBuilding(70, 26, BUILDING_ARENA)).toBe(true);
      expect(w.placeBuilding(82, 25, BUILDING_STADIUM_SMALL)).toBe(true);
      w.stats.population = 100_000; w.budget.money = 10_000_000; w.budget.politicalCapital = 5_000; w.tick = FLOW * 10;
      transit = new TransitSystem();
      bidBigEvent(w, 'games'); startBigEvent(w);
      run(brk(S.diving));
      expect(w.bigEvent!.session).toBe(S.diving);
      if (build) expect(w.placeBuilding(57, 29, BUILDING_SUBWAY_STATION, 0)).toBe(true);
      run(at(S.diving) + len(S.diving) - brk(S.diving) + 4);
      const t = w.bigEvent!.tallies[S.diving];
      return { medal: MEDAL_POINTS[t.medal!], pool: venueStats(t).aquatics! };
    };
    const without = finals(false), withStation = finals(true);
    expect(withStation.pool.walk).toBeGreaterThan(0);
    expect(withStation.medal).toBeGreaterThanOrEqual(without.medal);
    expect(withStation.pool.fill).toBeGreaterThanOrEqual(without.pool.fill - 0.02);
  });

  it('fans a full venue turns away never count against the fill, though the bigger diving session turns away more', () => {
    // The far-arena town again: more fans than places, and diving's crowd 1.3 times swimming's.
    w = landWorld(96);
    for (let x = 2; x <= 93; x++) w.setRoad(x, ROW, ROAD_STREET);
    for (const y of [33, 36, 39]) for (let x = 2; x <= 40; x++) w.setRoad(x, y, ROAD_STREET);
    for (let y = 30; y <= 39; y++) w.setRoad(2, y, ROAD_STREET);
    for (const y of [31, 32, 34, 35, 37, 38]) for (let x = 4; x <= 40; x++) { const i = w.grid.idx(x, y); w.layers.zone[i] = ZONE_R; w.layers.devLevel[i] = 3; }
    expect(w.placeBuilding(8, 26, BUILDING_AQUATICS)).toBe(true);
    expect(w.placeBuilding(56, 26, BUILDING_ARENA)).toBe(true);
    expect(w.placeBuilding(70, 25, BUILDING_STADIUM_SMALL)).toBe(true);
    w.stats.population = 100_000; w.budget.money = 10_000_000; w.budget.politicalCapital = 5_000; w.tick = FLOW * 10;
    transit = new TransitSystem();
    bidBigEvent(w, 'games');
    w.stats.population = 0;
    startBigEvent(w);
    run(at(S.diving) + len(S.diving));
    const swim = w.bigEvent!.tallies[S.swimming], fin = w.bigEvent!.tallies[S.diving];
    expect(fin.wanted).toBeGreaterThan(fin.seats);   // fans were turned away
    expect(extraStranded(swim)).toBe(0);
    expect(extraStranded(fin)).toBeLessThan(0.02);
  });

  it('more of the crowd with no way within reach than when the venues were last used costs the fill (a cut sending homes the long way round)', () => {
    const t = (base: number, mean: number): SessionTally => ({ start: 0, judged: 10, gamesPasses: 10, wanted: 100, arrived: 100, seats: 100, stuckNow: 0, stuckSum: 0, pop: 1, jamSum: 0, medal: null,
      unreachSum: 10 * mean, unreachBase: base, venues: { aquatics: { crowd: 10, jammed: 0, passes: 10, seats: 55, fillMax: 1 } } });
    expect(extraStranded(t(-1, 0.4))).toBe(0);   // their first session: nothing to compare with
    expect(extraStranded(t(0.1, 0.1))).toBe(0);
    expect(extraStranded(t(0.1, 0.4))).toBeCloseTo(0.3, 9);
    expect(venueStats(t(0.1, 0.4)).aquatics!.fill).toBeCloseTo(0.7, 9);
  });

  it('rule 2 lifts the jam by the session\'s mean walk share, so a crowd swinging between train and car from pass to pass isn\'t cut', () => {
    // The owner's 184k: 2,173, 0, 2,168, 0 of about 2,700 walked in at the closing. Capped pass by pass the lift was a
    // mean of 0.5, 0, 0.5, 0 = 0.25; the session's mean share is 0.4.
    const walk = [0.8, 0, 0.8, 0], raw = 4 * 50;
    expect(liftedJam(raw, walk.reduce((a, b) => a + b, 0), walk.length) / raw).toBeCloseTo(0.6, 9);
    expect(liftedJam(raw, 0.9 * 4, 4) / raw).toBeCloseTo(1 - BALANCE.games.walkLiftMax, 9);   // still at most walkLiftMax
    expect(liftedJam(raw, 0, 0)).toBe(raw);
  });

  it('places go to the gates people reach, and adding gates or a station never takes from the walkers or the fill', () => {
    // The owner's 235k: the arena reached by one road on its west side (two gates), then 13 avenue tiles round it, the
    // south row meeting the east side only corner to corner: 14 gates, four of them on a piece of road no home drives
    // from. With an equal share each, a quarter of the places stood empty and the fill fell from 94% to 71% here.
    const fillWith = (ring: boolean | 'joined', station: boolean | 'north' = false) => {
      w = landWorld(96);
      for (let x = 2; x <= 93; x++) w.setRoad(x, ROW, ROAD_STREET);
      for (let r = 0; r < 25; r++) {
        if (r > 0 && r % 2 === 0) for (let x = 2; x <= 93; x++) w.setRoad(x, ROW + 1 + r, ROAD_STREET);
        else for (let k = 0; k < 70; k++) { const i = w.grid.idx(8 + k, ROW + 1 + r); w.layers.zone[i] = ZONE_R; w.layers.devLevel[i] = 3; }
      }
      for (let y = ROW; y <= ROW + 25; y++) { w.setRoad(2, y, ROAD_STREET); w.setRoad(93, y, ROAD_STREET); }
      for (let y = 14; y <= 19; y++) w.setRoad(39, y, ROAD_STREET);
      for (let x = 2; x <= 93; x++) w.setRoad(x, 14, ROAD_STREET);
      for (let y = 14; y < ROW; y++) for (const x of [2, 10, 30, 50, 70, 90]) w.setRoad(x, y, ROAD_STREET);
      expect(w.placeBuilding(60, 25, BUILDING_STADIUM_SMALL)).toBe(true);
      expect(w.placeBuilding(20, 26, BUILDING_AQUATICS)).toBe(true);
      expect(w.placeBuilding(40, 18, BUILDING_ARENA)).toBe(true);   // x 40–43, y 18–21
      w.stats.population = 100_000; w.budget.money = 10_000_000; w.budget.politicalCapital = 5_000; w.tick = FLOW * 10;
      transit = new TransitSystem();
      bidBigEvent(w, 'games'); startBigEvent(w);
      if (ring) {
        for (let x = 40; x <= 44; x++) w.setRoad(x, 17, ROAD_AVENUE);
        for (let y = 18; y <= 21; y++) w.setRoad(44, y, ROAD_AVENUE);
        if (ring === true) for (let x = 40; x <= 43; x++) w.setRoad(x, 22, ROAD_AVENUE);   // the row joined to nothing
      }
      if (station === 'north') {
        // The 235k's new station, by the ring's north row: its entrance touches that row (a way out onto a gate).
        expect(w.placeBuilding(41, 16, BUILDING_SUBWAY_STATION, 0)).toBe(true);
        for (let x = 43; x <= 84; x++) w.layTrack(x, 16, RAIL_SUBWAY);
        for (let y = 17; y <= 38; y++) w.layTrack(84, y, RAIL_SUBWAY);
        expect(w.placeBuilding(84, 40, BUILDING_SUBWAY_STATION, 1)).toBe(true);
      } else if (station) {
        // A subway station 2 tiles south of the arena, its walk reaching the cut-off row and one tile of the east side;
        // its line east and down into the homes to a second station.
        expect(w.placeBuilding(41, 24, BUILDING_SUBWAY_STATION, 0)).toBe(true);
        for (let x = 43; x <= 82; x++) w.layTrack(x, 24, RAIL_SUBWAY);
        for (let y = 25; y <= 38; y++) w.layTrack(82, y, RAIL_SUBWAY);
        expect(w.placeBuilding(82, 40, BUILDING_SUBWAY_STATION, 1)).toBe(true);
      }
      const gates = gamesVenue(w, 'arena')!.gates;
      run(at(S.volleyball) + 120);
      const cap = w.traffic!.event.field.doorCap, stub = gates.filter((g) => Math.floor(g / w.grid.width) === 22);
      run(len(S.volleyball) - 120 + 4);
      const s = venueStats(w.bigEvent!.tallies[S.volleyball]).arena!;
      return { gates: gates.length, stubCap: stub.reduce((a, g) => a + cap[g], 0), stubs: stub.length, fill: s.fill, walk: s.walk, jam: s.jam };
    };
    const plain = fillWith(false), ringed = fillWith(true);
    expect([plain.gates, ringed.gates, ringed.stubs]).toEqual([2, 14, 4]);
    expect(ringed.stubCap).toBe(0);
    expect(reachedGates(w, gamesVenue(w, 'arena')!).size).toBe(10);
    expect(plain.fill).toBeGreaterThan(0.9);
    expect(ringed.fill).toBeGreaterThanOrEqual(plain.fill - 0.02);
    // With a station whose walk reaches only that row (and a corner): its walkers still find room there, so the ring
    // costs the station nothing. Leaving the row out altogether took the walk-in from 39% to none in a town like this.
    const station = fillWith(false, true), both = fillWith(true, true);
    // Only the gates its walkers are linked to count as reached on foot: the 3 nearest the station (walk.gates), so the
    // cut-off row's fourth tile, in reach but linked to no walker, holds no places (CITY-ONCALL's review of #1162).
    const tile = (x: number, y: number) => w.grid.idx(x, y), reached = reachedGates(w, gamesVenue(w, 'arena')!);
    expect([40, 41, 42].every((x) => reached.has(tile(x, 22)))).toBe(true);
    expect(reached.has(tile(43, 22))).toBe(false);
    expect(both.fill).toBeGreaterThan(0.97);
    expect(station.walk).toBeGreaterThan(0.2);
    expect(both.walk).toBeGreaterThan(station.walk - 0.05);
    expect(both.jam).toBeLessThan(station.jam + 0.03);
    expect(both.fill).toBeGreaterThan(0.9);

    // Adding joined gates by a station takes nothing from its walkers: 2 gates to 10, the station by the new row.
    // The 235k's arena: 9 avenue tiles round it, all joined (dead at the far corner), so cars reach every gate; the new
    // station's entrance touches the new north row. Its fans stepped off straight onto that gate road and came in as
    // traffic: 44% walking in became 17%, and the jam went from 23% to 41% (bronze).
    const north = fillWith(false, 'north'), joined = fillWith('joined', 'north');
    expect([north.gates, joined.gates]).toEqual([2, 10]);
    expect(north.walk).toBeGreaterThan(0.2);
    expect(joined.walk).toBeGreaterThan(north.walk - 0.05);
    expect(joined.jam).toBeLessThan(north.jam + 0.03);
    expect(joined.fill).toBeGreaterThan(0.95);

  });

  it('a station\'s fans walk in to its venue whatever road lies between: only those going on to another venue leave by road', () => {
    // The 235k's old station, 6 tiles from the arena, its way out on an avenue that runs to the arena's gates (and on
    // along a ring's north row). Its fans stepped off and drove the last tiles: 40% walking in became 29% (30% with the
    // ring). The town: avenues, the arena (x 40–43, y 18–21) reached by one avenue down its west side.
    const walkWith = (avenue: boolean, ring: boolean) => {
      w = landWorld(96);
      for (let x = 2; x <= 93; x++) { w.setRoad(x, ROW, ROAD_AVENUE); w.setRoad(x, 14, ROAD_AVENUE); }
      for (let r = 0; r < 13; r++) {
        if (r > 0 && r % 2 === 0) for (let x = 2; x <= 93; x++) w.setRoad(x, ROW + 1 + r, ROAD_STREET);
        else for (let k = 0; k < 70; k++) { const i = w.grid.idx(8 + k, ROW + 1 + r); w.layers.zone[i] = ZONE_R; w.layers.devLevel[i] = 3; }
      }
      for (let y = ROW; y <= ROW + 13; y++) { w.setRoad(2, y, ROAD_AVENUE); w.setRoad(93, y, ROAD_AVENUE); }
      for (let y = 14; y < ROW; y++) for (const x of [2, 20, 60, 80, 93]) w.setRoad(x, y, ROAD_AVENUE);
      for (let y = 14; y <= 19; y++) w.setRoad(39, y, ROAD_AVENUE);
      expect(w.placeBuilding(66, 15, BUILDING_STADIUM_SMALL)).toBe(true);
      expect(w.placeBuilding(24, 26, BUILDING_AQUATICS)).toBe(true);
      expect(w.placeBuilding(40, 18, BUILDING_ARENA)).toBe(true);
      w.stats.population = 100_000; w.budget.money = 50_000_000; w.budget.politicalCapital = 5_000; w.tick = FLOW * 10;
      transit = new TransitSystem();
      bidBigEvent(w, 'games'); startBigEvent(w);
      if (avenue) for (let x = 30; x <= 38; x++) w.setRoad(x, 17, ROAD_AVENUE);   // the station's way out, on to the west road
      expect(w.placeBuilding(36, 16, BUILDING_SUBWAY_STATION, 0)).toBe(true);   // 6 tiles from the arena
      for (let x = 38; x <= 84; x++) w.layTrack(x, 16, RAIL_SUBWAY);
      for (let y = 17; y <= 38; y++) w.layTrack(84, y, RAIL_SUBWAY);
      expect(w.placeBuilding(84, 40, BUILDING_SUBWAY_STATION, 1)).toBe(true);
      if (ring) {
        for (let x = 40; x <= 44; x++) w.setRoad(x, 17, ROAD_AVENUE);   // the avenue on along the north row
        for (let y = 18; y <= 21; y++) w.setRoad(44, y, ROAD_AVENUE);
      }
      run(at(S.volleyball) + len(S.volleyball) + 4);
      return venueStats(w.bigEvent!.tallies[S.volleyball]).arena!;
    };
    const walkOnly = walkWith(false, false), byRoad = walkWith(true, false), byRing = walkWith(true, true);
    expect(walkOnly.walk).toBeGreaterThan(0.3);
    expect(byRoad.walk).toBeGreaterThan(walkOnly.walk - 0.04);
    expect(byRing.walk).toBeGreaterThan(walkOnly.walk - 0.04);
    expect(byRing.jam).toBeLessThan(walkOnly.jam + 0.03);
  });

  it('a venue with no gate on a piece of road any home drives from keeps all its gates (a road island, filled by train)', () => {
    w = landWorld(48);
    for (let x = 2; x <= 20; x++) w.setRoad(x, 10, ROAD_STREET);
    expect(w.placeBuilding(4, 6, BUILDING_ARENA)).toBe(true);   // gates on y 10; no homes anywhere
    const gates = gamesVenue(w, 'arena')!.gates;
    expect(gates.length).toBeGreaterThan(0);
    expect([...reachedGates(w, gamesVenue(w, 'arena')!)].sort()).toEqual([...gates].sort());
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
    run(at(S.finals) + len(S.finals));
    const s = venueStats(w.bigEvent!.tallies[S.finals]);
    expect(s.aquatics!.walk).toBeGreaterThan(0);
    expect(s.arena!.walk).toBe(0);
    // The trains: the pool has a station within walking distance (its line far from full here), the arena none.
    expect(s.aquatics!.linesFull).toBe(0);
    expect(s.arena!.linesFull).toBeNull();
    const vt = w.bigEvent!.tallies[S.finals].venues!.aquatics!;
    expect(vt.walkMean).toBe(true);
    expect(vt.jammed).toBeCloseTo(liftedJam(vt.rawJammed!, vt.walkSum!, vt.passes), 6);
  });

  it('points: finals night counts twice, 24 at most; gold at 23 (one ordinary silver at most, no bronze), silver at 15', () => {
    const all = (m: Medal) => Array<Medal>(7).fill(m);
    const with_ = (base: Medal, at: Record<number, Medal>) => all(base).map((m, k) => at[k] ?? m);
    expect(gamesMaxPoints()).toBe(24);
    expect(gamesPoints(all('gold'))).toBe(24);
    expect(gamesResult(all('gold'), 0)).toBe('gold');
    expect(gamesResult(with_('gold', { [S.swimming]: 'silver' }), 0)).toBe('gold');                         // 23
    expect(gamesResult(with_('gold', { [S.closing]: 'silver' }), 0)).toBe('gold');                          // 23
    expect(gamesResult(with_('gold', { [S.swimming]: 'silver', [S.diving]: 'silver' }), 0)).toBe('silver');   // 22
    expect(gamesResult(with_('gold', { [S.finals]: 'silver' }), 0)).toBe('silver');                         // 22
    // A bronze session never leaves gold (CITY-ONCALL's review: at 22, six golds and a bronze closing were gold).
    for (const k of G.sessions.keys()) expect(gamesResult(with_('gold', { [k]: 'bronze' }), 0)).toBe('silver');
    expect(gamesResult(with_('gold', { [S.swimming]: 'silver', [S.diving]: 'silver', [S.volleyball]: 'silver' }), 0)).toBe('silver');   // 21
    expect(gamesResult(with_('gold', { [S.swimming]: 'bronze', [S.diving]: 'silver' }), 0)).toBe('silver');   // 21
    expect(gamesPoints(all('silver'))).toBe(16);
    expect(gamesResult(all('silver'), 0)).toBe('silver');
    expect(gamesResult(with_('silver', { [S.opening]: 'bronze' }), 0)).toBe('silver');   // 15
    expect(gamesResult(with_('silver', { [S.opening]: 'bronze', [S.closing]: 'bronze' }), 0)).toBe('bronze');   // 14
    expect(gamesResult(all('gold'), 1)).toBe('silver');
    expect(gamesResult(all('gold'), 3)).toBe('bronze');
  });
});

describe('league football during the Games', () => {
  /** A tick as the game runs it: the event, then the stadium's clock. */
  function play(n: number): void { for (let k = 0; k < n; k++) { run(1); tickEvents(w); } }
  const back = Math.round(BALANCE.leisure.event.gapMin / 4);

  it('is suspended from the start to the end of the closing, breaks included, and comes back after a wait', () => {
    for (const due of [40, wholeGames + 20]) {   // due in the opening, and due just after the closing
      city();
      expect(bidBigEvent(w, 'games')).toBe(true);
      expect(startBigEvent(w)).toBe(true);
      w.eventClock = newEventClock(w.tick + due);
      let kickoffs = 0, ended = 0;
      w.events.on('eventStarted', () => { kickoffs++; });
      for (let n = 0; n < wholeGames + 40 && !ended; n++) {
        play(1);
        if (w.bigEvent!.phase === 'done') ended = w.tick;
        else expect(eventStatus(w)).toMatchObject({ suspended: true, eventToday: false });
      }
      expect(ended).toBeGreaterThan(0);
      expect(eventStatus(w)!.suspended).toBe(false);
      expect(w.eventClock!.start - ended).toBeGreaterThanOrEqual(back - 4);
      expect(kickoffs).toBe(0);
    }
  });

  it('lets a game already on finish before the opening', () => {
    city();
    expect(bidBigEvent(w, 'games')).toBe(true);
    w.eventClock = newEventClock(w.tick - 10);
    startBigEvent(w);
    play(3);
    expect(w.bigEvent!.tallies[0].start).toBe(-1);
    expect(eventStatus(w)).toMatchObject({ suspended: false, eventToday: true });
    play(BALANCE.leisure.event.duration);
    expect(w.bigEvent!.tallies[0].start).toBeGreaterThan(0);
    expect(eventStatus(w)).toMatchObject({ suspended: true, eventToday: false });
  });
});
