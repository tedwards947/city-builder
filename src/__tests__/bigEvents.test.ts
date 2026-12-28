// The shared big-event system (sim/bigEvents.ts, docs/EVENT_SYSTEM.md): bid, prepare, busy sessions with breaks,
// medals from the city's jam, rewards, stadium games held back, and saving mid-event. Tested with a stand-in kind
// hosted at the stadium, so it needs no new building: the county fair has its own tests.

import { describe, it, expect, beforeEach, afterEach } from 'vitest';
import type { World } from '../sim/World';
import { TransitSystem } from '../sim/systems/TransitSystem';
import { BUILDING_STADIUM_SMALL, ROAD_STREET, ZONE_R } from '../sim/constants';
import { BALANCE } from '../data/balance';
import { newEventClock, eventOn } from '../sim/eventDays';
import {
  registerBigEvent, bidBigEvent, bidBlocker, startBigEvent, tickBigEvents, bigSessionOn, visitorsIn,
  bigEventSpendingMult, bigEventLift, bigEventLifts, readyToStart, overallMedal, sessionMedal, repeatWaitDays, type BigEventDef,
} from '../sim/bigEvents';
import { serialize, deserialize } from '../persistence/Serializer';
import { landWorld } from './pcTestWorld';
import { pcCap } from '../sim/politics';

const FLOW = BALANCE.transit.flowInterval;
const SIZE = 96, ROW = 30;
const LE = BALANCE.leisure as unknown as { gateways: Record<number, number> };
const shippedGateways = { ...LE.gateways };

const DEF: BigEventDef = {
  kind: 'fair', minPopulation: 0, bidMoney: () => 1000, bidPcShare: 0.1, prepDays: 10, repeatDays: 30, repeatPcMult: 0.5,
  sessions: [{ ticks: 64, ramp: 16, drain: 16 }, { ticks: 64, ramp: 16, drain: 16 }], breakTicks: 32,
  venueKinds: [BUILDING_STADIUM_SMALL], seats: () => 300, fanScale: 1, wantShare: 1.1, touristFans: 0,
  targets: (w) => [{ key: 'venue', done: w.buildings.some((b) => b.kind === BUILDING_STADIUM_SMALL) }],
  medals: { gold: { fill: 0.75, stuck: 0.005, jam: 0.15 }, silver: { fill: 0.5, stuck: 0.02, jam: 0.35 } },
  jamRing: 4,
  rewards: { gold: { pcShare: 0.3, spending: 1.5, lift: 20 }, silver: { pcShare: 0.2, spending: 1.25, lift: 12 }, bronze: { pcShare: 0.1, spending: 1.1, lift: 0 } },
  boostDays: 5, liftRadius: 10,
};

let w: World;
let transit: TransitSystem;
const zone = (x: number, y: number, level: number) => { const i = w.grid.idx(x, y); w.layers.zone[i] = ZONE_R; w.layers.devLevel[i] = level; };

/** A street along y = 30; the small stadium north of it (its plaza on the street); `n` level-3 homes south of it. */
function town(n: number, stadium = true): void {
  w = landWorld(SIZE);
  for (let x = 2; x <= 93; x++) w.setRoad(x, ROW, ROAD_STREET);
  for (let k = 0; k < n; k++) zone(10 + k, ROW + 1, 3);
  if (stadium) expect(w.placeBuilding(60, 25, BUILDING_STADIUM_SMALL)).toBe(true);
  w.stats.population = n * 20;
  w.budget.money = 100_000;
  w.budget.politicalCapital = 100;
  w.tick = FLOW * 10;
  transit = new TransitSystem();
}

/** Run traffic and the big event, tick by tick, `n` ticks. */
function run(n: number, each?: () => void): void {
  for (let k = 0; k < n; k++) { w.tick++; transit.update(w); tickBigEvents(w); each?.(); }
}

beforeEach(() => { registerBigEvent(DEF); LE.gateways = {}; });
afterEach(() => { LE.gateways = { ...shippedGateways }; });

describe('big events', () => {
  it('a bid pays money and PC and always wins; one event at a time', () => {
    town(20);
    const pc = w.budget.politicalCapital;
    expect(bidBlocker(w, 'fair')).toBeNull();
    expect(bidBigEvent(w, 'fair')).toBe(true);
    expect(w.budget.money).toBe(99_000);
    expect(w.budget.politicalCapital).toBe(pc - Math.round(0.1 * pcCap(w)));
    expect(w.bigEvent?.phase).toBe('preparing');
    expect(bidBlocker(w, 'fair')).toBe('running');
    expect(bidBigEvent(w, 'fair')).toBe(false);
  });

  it('once an event is over another kind can be bid for at once, and the payoff it won runs its full time', () => {
    town(20);
    registerBigEvent({ ...DEF, kind: 'marathon' });
    bidBigEvent(w, 'fair'); startBigEvent(w);
    expect(bidBlocker(w, 'marathon')).toBe('running');
    run(64 + 32 + 64 + 2);
    const until = w.bigEvent!.payoffUntil, lift = bigEventLift(w);
    expect(w.bigEvent!.medal).toBe('gold');
    expect(lift?.amount).toBe(20);
    expect(bidBlocker(w, 'fair')).toBe('wait');        // the same kind still waits its turn
    expect(bidBlocker(w, 'marathon')).toBeNull();
    expect(bidBigEvent(w, 'marathon')).toBe(true);
    expect(w.bigEvent!.kind).toBe('marathon');
    w = deserialize(serialize(w));                     // and through a save
    transit = new TransitSystem();
    expect(bigEventSpendingMult(w)).toBe(1.5);
    expect(bigEventLift(w)).toEqual(lift);
    run(until - w.tick - 1);
    expect(bigEventSpendingMult(w)).toBe(1.5);
    run(1);
    expect(bigEventSpendingMult(w)).toBe(1);
    expect(bigEventLift(w)).toBeNull();
  });

  it('is refused for too few residents, money or PC, changing nothing', () => {
    town(20);
    registerBigEvent({ ...DEF, minPopulation: 10_000 });
    expect(bidBlocker(w, 'fair')).toBe('population');
    registerBigEvent(DEF);
    w.budget.money = 10;
    expect(bidBlocker(w, 'fair')).toBe('money');
    w.budget.money = 100_000; w.budget.politicalCapital = 0;
    expect(bidBlocker(w, 'fair')).toBe('pc');
    expect(bidBigEvent(w, 'fair')).toBe(false);
    expect(w.bigEvent).toBeNull();
  });

  it('starts when the player is ready, or at the deadline anyway', () => {
    town(20);
    bidBigEvent(w, 'fair');
    expect(readyToStart(w)).toBe(true);
    run(5);
    expect(w.bigEvent!.phase).toBe('preparing');      // ready, but the player has not started it
    run(10 * BALANCE.ticksPerDay);
    expect(w.bigEvent!.phase).toBe('running');        // the deadline started it
  });

  it('lift points: the boom lifts round each, its points kept through the next bid and a save; onFinish runs once with the medal', () => {
    town(20);
    const finished: (string | null)[] = [];
    registerBigEvent({ ...DEF, liftPoints: () => [{ x: 20, y: 20 }, { x: 70, y: 40 }], onFinish: (_w, e) => { finished.push(e.medal); } });
    registerBigEvent({ ...DEF, kind: 'marathon' });
    bidBigEvent(w, 'fair'); startBigEvent(w);
    run(64 + 32 + 64 + 2);
    expect(finished).toEqual(['gold']);
    const lifts = bigEventLifts(w);
    expect(lifts.map((l) => [l.x, l.y, l.amount, l.radius])).toEqual([[20, 20, 20, 10], [70, 40, 20, 10]]);
    expect(bidBigEvent(w, 'marathon')).toBe(true);   // the fair's payoff runs on, still round both points
    w = deserialize(serialize(w));
    expect(bigEventLifts(w)).toEqual(lifts);
    run(2);
    expect(finished).toEqual(['gold']);
  });

  it('with no venue at the start it is called off: no reward, no refund', () => {
    town(20, false);
    bidBigEvent(w, 'fair');
    const pc = w.budget.politicalCapital;
    expect(readyToStart(w)).toBe(false);
    startBigEvent(w);
    expect(w.bigEvent!.phase).toBe('done');
    expect(w.bigEvent!.calledOff).toBe(true);
    expect(w.budget.politicalCapital).toBe(pc);
    expect(w.bigEventLog.fair?.held).toBe(0);
  });

  it('runs its sessions with breaks: visitors come only during a session, to the venue', () => {
    town(20);
    bidBigEvent(w, 'fair');
    startBigEvent(w);
    let inSession = 0, seen = 0, between = 0;
    run(64 + 32 + 64 + 2, () => {
      if (bigSessionOn(w)) { inSession++; seen = Math.max(seen, visitorsIn(w)); }
      else if (w.bigEvent?.phase === 'running' && (w.traffic?.event.field.demand ?? 0) > 0) between++;
    });
    expect(inSession).toBe(128);
    expect(seen).toBeGreaterThan(0);
    expect(w.bigEvent!.tallies.map((t) => t.medal)).not.toContain(null);
    expect(w.bigEvent!.phase).toBe('done');
  });

  it('a quiet town takes gold and its rewards; a jammed one does worse', () => {
    town(20);
    bidBigEvent(w, 'fair'); startBigEvent(w);
    run(64 + 32 + 64 + 2);
    expect(w.bigEvent!.medal).toBe('gold');
    expect(w.bigEvent!.pcReward).toBeCloseTo(0.3 * pcCap(w), 0);
    expect(bigEventSpendingMult(w)).toBe(1.5);
    expect(bigEventLift(w)?.amount).toBe(20);
    run(5 * BALANCE.ticksPerDay + 1);
    expect(w.bigEvent).toBeNull();                    // the payoff ran out
    expect(bigEventSpendingMult(w)).toBe(1);
    expect(w.bigEventLog.fair?.medal).toBe('gold');
    expect(repeatWaitDays(w, DEF)).toBeGreaterThan(0);
    expect(bidBlocker(w, 'fair')).toBe('wait');

    // Many more visitors than the one street can carry: stuck homes and jam time cost medals.
    town(80);
    registerBigEvent({ ...DEF, fanScale: 40, seats: () => 3000 });
    bidBigEvent(w, 'fair'); startBigEvent(w);
    run(64 + 32 + 64 + 2);
    expect(w.bigEvent!.tallies.some((t) => t.stuckSum > 0)).toBe(true);
    expect(w.bigEvent!.medal).not.toBe('gold');
  });

  it('medals: the fill is a minimum, stuck and jam time decide; the average of the sessions', () => {
    const t = { start: 0, judged: 10, wanted: 400, arrived: 300, seats: 300, stuckNow: 0, stuckSum: 0, pop: 1000, jamSum: 0, medal: null };
    expect(sessionMedal(DEF, t)).toBe('gold');
    expect(sessionMedal(DEF, { ...t, stuckSum: 10 * 10 })).toBe('silver');          // 1% stuck
    expect(sessionMedal(DEF, { ...t, jamSum: 10 * 0.25 })).toBe('silver');          // a quarter of its streets jammed
    expect(sessionMedal(DEF, { ...t, arrived: 100 })).toBe('bronze');               // a third in, however calm
    expect(overallMedal(['bronze', 'silver', 'gold'])).toBe('silver');
    expect(overallMedal(['silver', 'gold'])).toBe('gold');                          // half rounds up
    expect(overallMedal(['bronze', 'bronze', 'silver'])).toBe('bronze');
  });

  it('a repeat pays half the PC', () => {
    town(20);
    w.bigEventLog.fair = { tick: -100_000, medal: 'gold', held: 1 };
    bidBigEvent(w, 'fair'); startBigEvent(w);
    run(64 + 32 + 64 + 2);
    expect(w.bigEvent!.medal).toBe('gold');
    expect(w.bigEvent!.pcReward).toBeCloseTo(0.15 * pcCap(w), 0);
  });

  it('holds stadium games back while running, and waits for one that is on', () => {
    town(20);
    bidBigEvent(w, 'fair'); startBigEvent(w);
    w.eventClock = newEventClock(w.tick + 40);        // a game due in the middle of the first session
    run(2);
    expect(w.eventClock.start).toBeGreaterThan(w.tick + 64 + 32 + 64);

    town(20);
    bidBigEvent(w, 'fair');
    w.eventClock = newEventClock(w.tick - 10);         // a game under way
    expect(eventOn(w)).toBe(true);
    startBigEvent(w);
    run(3);
    expect(w.bigEvent!.tallies[0].start).toBe(-1);    // the first session waits for it
  });

  it('saves and loads in the middle of a session', () => {
    town(20);
    bidBigEvent(w, 'fair'); startBigEvent(w);
    run(40);
    const back = deserialize(serialize(w));
    expect(back.bigEvent).toEqual(w.bigEvent);
    expect(back.bigEventLog).toEqual(w.bigEventLog);
    const plain = deserialize(serialize(landWorld(32)));
    expect(plain.bigEvent).toBeNull();
    expect(plain.bigEventLog).toEqual({});
  });
});
