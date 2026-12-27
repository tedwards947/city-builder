// The marathon (sim/marathon.ts, sim/marathonRoutes.ts on sim/bigEvents.ts; docs/MARATHON_DESIGN.md): three routes
// on the city's roads, the debug gate, the bid with a route, the soft closure during a wave, the holds, the course
// kept while preparing and held while running, and the finish arch the player moves (its crowd, stations and medal).

import { describe, it, expect, beforeEach, afterEach } from 'vitest';
import type { World } from '../sim/World';
import { TransitSystem } from '../sim/systems/TransitSystem';
import { ROAD_AVENUE, ZONE_R, ZONE_C, ZONE_I, BUILDING_HOSPITAL, RAIL_GROUND, RAIL_SUBWAY, BUILDING_SUBWAY_STATION, BUILDING_STADIUM_SMALL } from '../sim/constants';
import { registerBigEvent, bidBigEvent, bidBlocker, startBigEvent, tickBigEvents, cleanLoadedBigEvent, setBigEventDebug, heldForEvent } from '../sim/bigEvents';
import { MARATHON, MARATHON_DEF, courseOf, courseDoors, marathonView, waveOn, setMarathonChoosing, waveMedal, raceCause, tallyHeld, tallyCross, loadMult, packTimes, unpackTimes, raceSpots,
  finishSpots, finishIndex, finishTile, finishDoors, moveFinish, canMoveFinish, snapFinish, finishStations, finishPreview, finishReach, fewReached, setFinishDrag, marathonSeats } from '../sim/marathon';
import { walkVenues, railNode } from '../sim/TrafficData';
import { stationPlatform } from '../sim/buildingShapes';
import type { SessionTally } from '../sim/bigEvents';
import { eventStats as fairStats } from '../ui/events';
import { jamLine } from '../ui/jamInfo';
import { newEventClock, eventOn } from '../sim/eventDays';
import { t } from '../i18n';
import { eventResult as fairResult } from '../ui/events';
import { findMarathonRoutes, isThinLoop, mendCourse, courseIntact, MARATHON_ROUTES } from '../sim/marathonRoutes';
import { roadClosure, trafficHeld, trafficVolume } from '../sim/TrafficData';
import { goodsShortage } from '../sim/goods';
import { BulldozeCommand } from '../commands/BulldozeCommand';
import { serialize, deserialize } from '../persistence/Serializer';
import { landWorld } from './pcTestWorld';

const SIZE = 96, STEP = 12;
let w: World;
let transit: TransitSystem;

/**
 * Avenues every STEP tiles (x and y = 6, 18, … 90): a grid of 11×11 blocks. Homes line the avenues of the west
 * half, shops and jobs the east half, so trips cross the town. A city of `pop` residents (the stat, for the gate).
 */
function town(pop = MARATHON.minPopulation): void {
  w = landWorld(SIZE);
  for (let k = 6; k <= 90; k += STEP) for (let t = 6; t <= 90; t++) { w.setRoad(k, t, ROAD_AVENUE); w.setRoad(t, k, ROAD_AVENUE); }
  for (let y = 7; y < 90; y++) for (let x = 7; x < 90; x++) {
    const onEdge = (x - 6) % STEP === 1 || (x - 6) % STEP === STEP - 1 || (y - 6) % STEP === 1 || (y - 6) % STEP === STEP - 1;
    if (!onEdge || w.layers.roadClass[w.grid.idx(x, y)] !== 0) continue;
    const i = w.grid.idx(x, y);
    w.layers.zone[i] = x < 48 ? ZONE_R : (y < 48 ? ZONE_C : ZONE_I);
    w.layers.devLevel[i] = 2;
  }
  w.stats.population = pop;
  w.budget.money = 10_000_000;
  w.budget.politicalCapital = 1000;
  w.tick = 80;
  transit = new TransitSystem();
}
function run(n: number): void { for (let k = 0; k < n; k++) { w.tick++; transit.update(w); tickBigEvents(w); } }
const adjacent = (a: number, b: number) => Math.abs(a - b) === 1 && Math.floor(a / SIZE) === Math.floor(b / SIZE) || Math.abs(a - b) === SIZE;

// Live since 2026-12-27: every test runs without ?debug=true (setBigEventDebug stays off).
beforeEach(() => { registerBigEvent(MARATHON_DEF); setBigEventDebug(false); });
afterEach(() => { registerBigEvent(MARATHON_DEF); setBigEventDebug(false); });

describe('marathon routes', () => {
  it('finds a short, a medium and a long loop on the roads, each closed, simple, near its length and not thin', () => {
    town();
    const routes = findMarathonRoutes(w);
    expect(routes.map((r) => r.size)).toEqual(['short', 'medium', 'long']);
    for (const r of routes) {
      const n = r.tiles.length, target = MARATHON_ROUTES.lengths[r.size];
      expect(n).toBeGreaterThanOrEqual(target * MARATHON_ROUTES.minLen);
      expect(n).toBeLessThanOrEqual(target * MARATHON_ROUTES.maxLen);
      expect(new Set(r.tiles).size).toBe(n);                                    // no tile twice
      for (let k = 0; k < n; k++) expect(adjacent(r.tiles[k], r.tiles[(k + 1) % n])).toBe(true);   // a loop
      for (const t of r.tiles) expect(w.layers.roadClass[t]).not.toBe(0);
      expect(r.start).toBe(r.tiles[0]);
      expect(isThinLoop(r.tiles, SIZE)).toBe(false);
    }
    // Not three copies of one loop: any two share at most maxOverlap of the shorter one.
    for (const a of routes) for (const b of routes) {
      if (a === b) continue;
      const shared = a.tiles.filter((t) => new Set(b.tiles).has(t)).length;
      expect(shared / Math.min(a.tiles.length, b.tiles.length)).toBeLessThanOrEqual(MARATHON_ROUTES.maxOverlap);
    }
  });

  it('never runs on a level crossing, a bridge, or within 2 road tiles of a hospital door', () => {
    town();
    // A level crossing and a bridge on the avenues round the middle.
    const crossing = w.grid.idx(42, 42), bridge = w.grid.idx(54, 48);
    w.layers.rail[crossing] |= RAIL_GROUND;
    w.layers.terrain[bridge] = 1;
    expect(w.placeBuilding(43, 43, BUILDING_HOSPITAL)).toBe(true);   // on the corner of the avenues x = 42 and y = 42
    const door = w.buildingAccessRoads(43, 43);
    expect(door.length).toBeGreaterThan(0);
    const routes = findMarathonRoutes(w);
    expect(routes.length).toBeGreaterThan(0);
    for (const r of routes) {
      expect(r.tiles).not.toContain(crossing);
      expect(r.tiles).not.toContain(bridge);
      for (const d of door) for (const t of r.tiles) {
        const dx = Math.abs(t % SIZE - d % SIZE), dy = Math.abs(Math.floor(t / SIZE) - Math.floor(d / SIZE));
        expect(dx + dy).toBeGreaterThan(2);
      }
    }
  });

  it('rules out a thin loop: one street out and the next one back', () => {
    // Out along y = 10 and back along y = 12, 40 tiles each.
    const loop: number[] = [];
    for (let x = 10; x < 50; x++) loop.push(10 * SIZE + x);
    loop.push(11 * SIZE + 49);
    for (let x = 49; x >= 10; x--) loop.push(12 * SIZE + x);
    loop.push(11 * SIZE + 10);
    expect(isThinLoop(loop, SIZE)).toBe(true);
    // A 20×20 square of the same length is fine.
    const sq: number[] = [];
    for (let x = 10; x < 30; x++) sq.push(10 * SIZE + x);
    for (let y = 11; y < 30; y++) sq.push(y * SIZE + 29);
    for (let x = 28; x >= 10; x--) sq.push(29 * SIZE + x);
    for (let y = 28; y > 10; y--) sq.push(y * SIZE + 10);
    expect(isThinLoop(sq, SIZE)).toBe(false);
  });
});

describe('marathon bid', () => {
  it('is live: offered from 50k without ?debug=true, and one saved mid-way loads and carries on without it', () => {
    expect(MARATHON_DEF.debugOnly).toBeFalsy();
    town(MARATHON.minPopulation - 1);
    expect(bidBlocker(w, 'marathon')).toBe('population');
    w.stats.population = MARATHON.minPopulation;
    expect(bidBlocker(w, 'marathon')).toBe(null);
    expect(bidBigEvent(w, 'marathon', 'short')).toBe(true);
    const save = serialize(w);
    const back = deserialize(save);
    cleanLoadedBigEvent(back);
    expect(back.bigEvent?.kind).toBe('marathon');
    expect(back.bigEvent?.course?.tiles).toEqual(w.bigEvent!.course!.tiles);   // the course is saved
  });

  it('keeps the debug-only switch for a later kind: offered only with ?debug=true, and dropped on a load without', () => {
    registerBigEvent({ ...MARATHON_DEF, debugOnly: true });                    // a stand-in for a kind not yet approved
    town();
    expect(bidBlocker(w, 'marathon')).toBe('unknown');
    expect(bidBigEvent(w, 'marathon', 'short')).toBe(false);
    setBigEventDebug(true);
    expect(bidBigEvent(w, 'marathon', 'short')).toBe(true);
    const back = deserialize(serialize(w));
    setBigEventDebug(false);
    cleanLoadedBigEvent(back);
    expect(back.bigEvent).toBe(null);
  });

  it('stores the chosen route as its tiles; an unknown route refuses the bid and charges nothing', () => {
    town();
    const money = w.budget.money, pc = w.budget.politicalCapital;
    expect(bidBigEvent(w, 'marathon', 'huge')).toBe(false);
    expect(bidBigEvent(w, 'marathon')).toBe(false);
    expect(w.budget.money).toBe(money);
    expect(w.budget.politicalCapital).toBe(pc);
    expect(w.bigEvent).toBe(null);
    const medium = findMarathonRoutes(w).find((r) => r.size === 'medium')!;
    expect(bidBigEvent(w, 'marathon', 'medium')).toBe(true);
    expect(w.bigEvent!.course).toMatchObject({ size: 'medium', tiles: medium.tiles });
    expect(w.bigEvent!.course!.load).toBe(0);                                   // no traffic pass yet: no load
    expect(w.budget.money).toBe(money - MARATHON_DEF.bidMoney(w));
    expect(marathonView(w)).toMatchObject({ phase: 'preparing', routes: [{ tiles: medium.tiles, name: 'medium', slot: 1 }] });
    expect(marathonView(w)!.finish?.tile).toBe(courseOf(w)![finishIndex(w)]);
  });

  it('the art sees the choice open while the card shows the offer (the route is drawn: no offers on the map)', () => {
    town();
    expect(marathonView(w)).toBe(null);
    setMarathonChoosing(w, true);
    const view = marathonView(w)!;
    expect(view.phase).toBe('choosing');
    expect(view.routes).toEqual([]);
    expect(view.picked).toBe(-1);
    setMarathonChoosing(w, false);
    expect(marathonView(w)).toBe(null);
  });
});

describe('marathon course', () => {
  it('while preparing, a stretch the player bulldozes is mended by the way round', () => {
    town();
    bidBigEvent(w, 'marathon', 'short');
    const before = [...courseOf(w)!];
    const cut = before[Math.floor(before.length / 2)];
    expect(new BulldozeCommand(cut % SIZE, Math.floor(cut / SIZE)).execute(w)).toBe(true);
    expect(courseIntact(w, before)).toBe(false);
    tickBigEvents(w);
    const after = courseOf(w)!;
    expect(after).not.toContain(cut);
    expect(courseIntact(w, after)).toBe(true);
    for (let k = 0; k < after.length; k++) expect(adjacent(after[k], after[(k + 1) % after.length])).toBe(true);
    expect(mendCourse(w, after)).toEqual(after);    // nothing left to mend
  });

  it('marshals (a tuning trial) make their crossings cheaper, and the traffic crosses there', () => {
    town();
    run(8);
    bidBigEvent(w, 'marathon', 'short');
    const course = courseOf(w)!;
    startBigEvent(w);
    run(60);
    const at = (i: number) => trafficVolume(w.traffic!, i) - w.traffic!.event.volume[i];
    // The course tile with a side road that carries the most crossing traffic now.
    const pick = [...course].sort((a, b) => at(b) - at(a))[0];
    const before = at(pick);
    w.bigEvent!.marshals = [pick];
    expect(roadClosure(w)).toMatchObject({ cheap: [pick], cheapCost: MARATHON.marshalCost });
    run(60);
    expect(at(pick)).toBeGreaterThan(before);   // cheaper to cross here: more cross here
  });

  it("a home whose only road is the course is never counted held up: nothing the player builds could help it", () => {
    town();
    run(8);
    bidBigEvent(w, 'marathon', 'short');
    const course = courseOf(w)!, on = new Set(course);
    // A home on the course with no other road beside it.
    const W = SIZE, rc = w.layers.roadClass;
    const lone = w.index.zoned.slice(0, w.index.zonedCount).find((i) => {
      if (w.layers.zone[i] !== ZONE_R || w.layers.devLevel[i] === 0) return false;
      const ns = [i - 1, i + 1, i - W, i + W].filter((n) => rc[n] !== 0);
      return ns.length > 0 && ns.every((n) => on.has(n));
    });
    expect(lone).toBeDefined();
    startBigEvent(w);
    run(2);
    const bytes = unpackTimes(w.bigEvent!.before!, SIZE * SIZE);
    expect(bytes[lone!]).toBe(255);                                            // no time kept: never judged
  });

  it('closes softly during a wave: cars go round, the course is open in the break, and nothing is held before the gun', () => {
    town();
    run(8);
    bidBigEvent(w, 'marathon', 'short');
    const course = courseOf(w)!;
    const onCourse = () => course.reduce((s, i) => s + trafficVolume(w.traffic!, i), 0);
    run(4 * 8);
    const open = onCourse();
    expect(open).toBeGreaterThan(0);
    expect(roadClosure(w)).toBe(null);
    expect(trafficHeld(w)).toBe(false);
    expect(courseDoors(w).length).toBeGreaterThan(0);
    startBigEvent(w);
    run(2);
    expect(waveOn(w)).toBe(true);
    expect(roadClosure(w)?.tiles).toBe(course);
    expect(trafficHeld(w)).toBe(true);
    run(60);
    const closed = onCourse();
    expect(closed).toBeLessThan(open * 0.5);                 // most trips find a way round
    // The break: open again, still held.
    run(MARATHON.waveTicks);
    expect(waveOn(w)).toBe(false);
    expect(w.bigEvent!.phase).toBe('running');
    expect(roadClosure(w)).toBe(null);
    expect(trafficHeld(w)).toBe(true);
    run(60);
    expect(onCourse()).toBeGreaterThan(closed);
    // The course can't be bulldozed while the race is on.
    expect(heldForEvent(w, course[3])).toBe(true);
    const cmd = new BulldozeCommand(course[3] % SIZE, Math.floor(course[3] / SIZE));
    expect(cmd.execute(w)).toBe(false);
    expect(cmd.failReason).toBe('eventOn');
    // To the end: nothing closed or held any more.
    run(MARATHON.breakTicks + MARATHON.waveTicks + 10);
    expect(w.bigEvent!.phase).toBe('done');
    expect(roadClosure(w)).toBe(null);
    expect(trafficHeld(w)).toBe(false);
  });

  it('holds accessibility and the goods shortage at their value from before the race', () => {
    town();
    run(16);
    const access = new Uint8Array(w.layers.accessibility);
    const shortage = goodsShortage(w);
    bidBigEvent(w, 'marathon', 'long');
    startBigEvent(w);
    run(80);
    expect(trafficHeld(w)).toBe(true);
    expect(Array.from(w.layers.accessibility)).toEqual(Array.from(access));
    expect(goodsShortage(w)).toBe(shortage);
  });
});

describe('marathon race day', () => {
  const tally = (o: Partial<SessionTally>): SessionTally => ({ start: 0, judged: 10, wanted: 100, arrived: 100, seats: 100, stuckNow: 0, stuckSum: 0, pop: 10_000, jamSum: 0, medal: null, seen: 2 + 10, heldSum: 0, crossSum: 0, ...o });

  it('a wave is judged on the finish crowd\'s jam, with the spectators in a minimum; held up and crossing are information', () => {
    const g = MARATHON.medals;
    expect(waveMedal(tally({}))).toBe('gold');
    expect(waveMedal(tally({ crowdJamSum: 10 * (g.gold.jam + 0.01) }))).toBe('silver');
    expect(waveMedal(tally({ crowdJamSum: 10 * (g.silver.jam + 0.01) }))).toBe('bronze');
    expect(waveMedal(tally({ heldSum: 10 * 10_000 * g.silver.held * 5, crossSum: 10 }))).toBe('gold');   // information only
    expect(waveMedal(tally({ fillSum: 10 * 0.6 }))).toBe('silver');              // the minimum: under gold's spectators in
    expect(waveMedal(tally({ fillSum: 10 * 0.4 }))).toBe('bronze');              // under half
    expect(waveMedal(tally({ seen: 2 }))).toBe('bronze');                        // only settling passes: nothing judged
    // Few reached the finish: the jam alone would have earned more. Not when the jam is the worse.
    expect(fewReached(tally({ fillSum: 10 * 0.4 }))).toBe(true);
    expect(fewReached(tally({ fillSum: 10 * 0.4, crowdJamSum: 10 * 0.9 }))).toBe(false);
    expect(raceCause([tally({}), tally({ fillSum: 10 * 0.4 })])).toBe('reach');
    expect(raceCause([tally({ crowdJamSum: 10 * 0.9 })])).toBe('way');
    // The settling passes don't count towards the means.
    expect(tallyHeld(tally({ heldSum: 500 }))).toBeCloseTo(500 / 10 / 10_000);
    expect(tallyCross(tally({ crossSum: 3 }))).toBeCloseTo(0.3);
  });

  it('the crowd is in proportion to the city up to the fair\'s curve: 235k and up unchanged, a 50k city about half', () => {
    const curve = (p: number) => MARATHON.seatsScale * Math.pow(p, MARATHON.seatsPower);
    expect(marathonSeats(235_000)).toBe(Math.round(curve(235_000)));                  // the share is the curve's here
    expect(marathonSeats(400_000)).toBe(Math.round(curve(400_000)));
    expect(marathonSeats(50_000)).toBe(Math.round(MARATHON.seatsShare * 50_000));
    expect(marathonSeats(50_000) / curve(50_000)).toBeGreaterThan(0.45);
    expect(marathonSeats(50_000) / curve(50_000)).toBeLessThan(0.6);
    expect(marathonSeats(126_000)).toBeLessThan(curve(126_000));
  });

  it('a course that carried more traffic pays more', () => {
    expect(loadMult(MARATHON.loadPar)).toBe(1);
    expect(loadMult(0)).toBe(MARATHON.loadMin);
    expect(loadMult(1)).toBe(MARATHON.loadMax);
    expect(loadMult(MARATHON.loadPar * 1.2)).toBeCloseTo(1.2);
  });

  it('keeps the times from before the race in a few bytes, and gets them back', () => {
    const n = 512 * 512, bytes = new Uint8Array(n).fill(255);
    for (let k = 0; k < 3000; k++) bytes[(k * 7919) % n] = k % 255;
    const text = packTimes(bytes);
    expect(text.length).toBeLessThan(20_000);
    expect(Array.from(unpackTimes(text, n))).toEqual(Array.from(bytes));
  });

  it('says wave 1 waits for the stadium game under way, then starts when it ends', () => {
    town();
    let placed = false;
    for (let y = 8; y < 40 && !placed; y++) for (let x = 50; x < 80 && !placed; x++) placed = w.placeBuilding(x, y, BUILDING_STADIUM_SMALL);
    expect(placed).toBe(true);
    run(16);
    bidBigEvent(w, 'marathon', 'medium');
    w.eventClock = newEventClock(w.tick - 10);                                   // a game under way
    expect(eventOn(w)).toBe(true);
    startBigEvent(w);
    run(3);
    expect(w.bigEvent!.tallies[0].start).toBe(-1);
    expect(fairStats(w)!.head).toBe(t('ui.marathon.waitGame'));                  // not "wave 1 in 0 s"
    w.eventClock = newEventClock(w.tick + 100_000);                              // the game is over
    run(2);
    expect(w.bigEvent!.tallies[0].start).toBeGreaterThanOrEqual(0);
    expect(fairStats(w)!.head).not.toBe(t('ui.marathon.waitGame'));
  });

  it('runs two waves with spectators, judges them, pays, and shows the scoreboard; a save mid-race gives the same race', () => {
    town();
    let ended: Parameters<typeof fairResult>[1] | null = null;
    w.events.on('bigEventEnded', (p) => { ended = p as Parameters<typeof fairResult>[1]; });
    run(16);
    bidBigEvent(w, 'marathon', 'medium');
    expect(w.bigEvent!.course!.load).toBeGreaterThan(0);
    expect(fairStats(w)?.head).toContain('60');                                 // the days to the race, on the pin
    const spots = finishSpots(w), course = courseOf(w)!;
    expect(moveFinish(w, course[spots[spots.length >> 1]])).toBe(true);         // the arch moved before the race
    startBigEvent(w);
    run(80);
    const e = w.bigEvent!;
    expect(e.before).toBeTruthy();
    expect(e.courseBefore).toBeGreaterThan(0);
    const tal = e.tallies[0];
    expect(tal.seen).toBeGreaterThan(MARATHON.settlePasses);
    expect(tal.arrived).toBeGreaterThan(0);                                     // spectators came
    expect(tal.crossSum).toBeGreaterThan(0);
    expect(marathonView(w)).toMatchObject({ phase: 'race', wave: true });
    expect(marathonView(w)!.crowd).toBeGreaterThan(0);
    const st = fairStats(w)!;
    expect(st.progress).toBeGreaterThan(0);
    expect(st.gauges?.map((x) => x.medal).length).toBe(2);                    // spectators in, the jam at the finish
    expect(st.info).toBeTruthy();                                               // held up and crossing, for information
    expect(st.track?.medal).toBe(waveMedal(tal));
    expect(raceSpots(w)?.crossing).toBeGreaterThanOrEqual(0);
    // Mid-race: a save and a load, then both cities run to the end the same.
    const saved = serialize(w);
    const back = deserialize(saved), t2 = new TransitSystem();
    const until = w.tick + MARATHON.waveTicks + MARATHON.breakTicks + MARATHON.waveTicks;
    const pc = w.budget.politicalCapital;
    run(until - w.tick);
    t2.update(back);   // the loaded city's first pass
    for (let tick = back.tick + 1; tick <= until; tick++) { back.tick = tick; t2.update(back); tickBigEvents(back); }
    expect(w.bigEvent!.phase).toBe('done');
    expect(back.bigEvent!.phase).toBe('done');
    expect(back.bigEvent!.tallies.map((x) => x.medal)).toEqual(w.bigEvent!.tallies.map((x) => x.medal));
    expect(back.bigEvent!.medal).toBe(w.bigEvent!.medal);
    expect(back.bigEvent!.finish).toBe(course[spots[spots.length >> 1]]);       // the arch kept through the save
    // Paid: the medal's share of the cap × the course's load multiplier (the PC may go over the cap).
    expect(w.bigEvent!.pcReward).toBeGreaterThan(0);
    expect(w.budget.politicalCapital).toBeGreaterThan(pc);
    expect(['reach', 'way', 'coped']).toContain(w.bigEvent!.cause);
    // The best medal is kept in the log for good (the lasting bonus); the course is not (owner: no lasting route).
    expect(w.bigEventLog.marathon).toMatchObject({ best: w.bigEvent!.medal });
    expect(w.bigEventLog.marathon).not.toHaveProperty('course');
    expect(back.bigEventLog.marathon).toEqual(w.bigEventLog.marathon);
    // The end's event carries the best medal from before this race (none), though the log already has the new one.
    expect(ended).toMatchObject({ kind: 'marathon', medal: w.bigEvent!.medal, wasBest: null, pc: w.bigEvent!.pcReward });
    const card = fairResult(w, ended!)!;
    expect(card.sessions.length).toBe(2);
    expect(card.medal).toBe(w.bigEvent!.medal);
    expect(card.lasting?.text).toBe(t('ui.marathon.lastingWon.first', { pct: Math.round((MARATHON_DEF.rewards[w.bigEvent!.medal!].lasting!.shops! - 1) * 100) + '%', was: '', medal: t('ui.fair.medal.' + w.bigEvent!.medal) }));
  });
});

describe('marathon finish', () => {
  it('stands on a spot with enough doors; most spectators go to its doors', () => {
    town();
    run(16);
    bidBigEvent(w, 'marathon', 'medium');
    const course = courseOf(w)!, spots = finishSpots(w);
    expect(spots.length).toBeGreaterThan(4);
    const k = finishIndex(w);
    expect(spots).toContain(k);                                                 // the default is a spot…
    expect(w.bigEvent!.finish).toBeUndefined();                                 // …not saved until moved
    // …and, of the spots, the first where enough could reach it (or the first spot if none).
    const first = spots.find((s) => !finishPreview(w, s)!.few) ?? spots[0];
    expect(finishReach(w, k)).toBeGreaterThan(0);
    expect(k).toBe(first);
    expect(finishTile(w)).toBe(course[k]);
    const doors = finishDoors(w);
    expect(doors.length).toBeGreaterThanOrEqual(MARATHON.finishDoorsMin);
    expect(doors.length).toBeLessThanOrEqual(MARATHON.finishDoors);
    for (const d of doors) expect(course).not.toContain(d);
    const all = MARATHON_DEF.doors!(w), shares = MARATHON_DEF.doorShares!(w, all);
    expect(all.slice(0, doors.length)).toEqual(doors);
    expect(shares.slice(0, doors.length).reduce((a, b) => a + b, 0)).toBeCloseTo(MARATHON.finishShare);
    if (MARATHON.finishShare >= 1) expect(all).toEqual(doors);                  // the whole crowd at the finish
    expect(shares.reduce((a, b) => a + b, 0)).toBeCloseTo(1);
  });

  it('moves while preparing and in the break, never in a wave; a drop snaps to the nearest spot or keeps the arch', () => {
    town();
    run(16);
    bidBigEvent(w, 'marathon', 'medium');
    const course = courseOf(w)!, spots = finishSpots(w), W = SIZE;
    expect(canMoveFinish(w)).toBe(true);
    // A drop one tile off the course snaps onto it.
    const target = course[spots[spots.length >> 1]], tx = target % W, ty = Math.floor(target / W);
    const off = [target - 1, target + 1, target - W, target + W].find((i) => !course.includes(i))!;
    expect(snapFinish(w, off)).toBeGreaterThanOrEqual(0);
    expect(moveFinish(w, target)).toBe(true);
    expect(finishTile(w)).toBe(target);
    expect(w.bigEvent!.finish).toBe(target);
    // A drop far from the course is refused, and the arch stays.
    const far = w.grid.idx(tx < 48 ? 94 : 1, ty < 48 ? 94 : 1);
    expect(snapFinish(w, far)).toBe(-1);
    expect(moveFinish(w, far)).toBe(false);
    expect(finishTile(w)).toBe(target);
    // The view shows the arch, and where a drop would put it while dragging.
    expect(marathonView(w)!.finish).toMatchObject({ tile: target, at: course.indexOf(target) });
    setFinishDrag(w, course[spots[0]]);
    expect(marathonView(w)!.finish).toMatchObject({ tile: course[spots[0]], moving: true, ok: true });
    setFinishDrag(w, far);
    expect(marathonView(w)!.finish).toMatchObject({ tile: target, moving: true, ok: false, pointer: far });
    setFinishDrag(w, null);
    expect(marathonView(w)!.finish!.moving).toBeUndefined();
    // Not during a wave.
    startBigEvent(w);
    run(2);
    expect(waveOn(w)).toBe(true);
    expect(canMoveFinish(w)).toBe(false);
    expect(moveFinish(w, course[spots[0]])).toBe(false);
    expect(finishTile(w)).toBe(target);
    // The break: it moves, and wave 2 has the new doors and the walking links follow.
    run(MARATHON.waveTicks + 2);
    expect(waveOn(w)).toBe(false);
    expect(canMoveFinish(w)).toBe(true);
    expect(marathonView(w)!.crowd).toBeGreaterThan(0);                          // the crowd waits through the break (the art only)
    const before = [...finishDoors(w)];
    const other = spots.map((s) => course[s]).find((t) => Math.abs(t % W - tx) + Math.abs(Math.floor(t / W) - ty) > 20)!;
    expect(moveFinish(w, other)).toBe(true);
    expect(finishDoors(w)).not.toEqual(before);
    run(MARATHON.breakTicks + 4 * 8);
    expect(waveOn(w)).toBe(true);
    expect(w.bigEvent!.session).toBe(1);
    expect(MARATHON_DEF.doors!(w).slice(0, finishDoors(w).length)).toEqual(finishDoors(w));
    expect(walkVenues(w)[0]?.gates).toEqual(finishDoors(w));
    // The spectators came to the new finish.
    const ev = w.traffic!.event.field;
    expect(finishDoors(w).reduce((n, d) => n + ev.doorLoad[d], 0)).toBeGreaterThan(0);
  });

  it('a course mended under the arch moves it to the nearest spot; a save keeps it', () => {
    town();
    run(16);
    bidBigEvent(w, 'marathon', 'medium');
    const course = courseOf(w)!, spots = finishSpots(w);
    const at = course[spots[spots.length >> 1]];
    moveFinish(w, at);
    // Bulldoze the arch's own tile: the course is mended round it, and the arch goes to the nearest spot.
    new BulldozeCommand(at % SIZE, Math.floor(at / SIZE)).execute(w);
    run(2);
    const now = courseOf(w)!;
    expect(now).not.toContain(at);
    const k = finishIndex(w);
    expect(finishSpots(w)).toContain(k);
    expect(w.bigEvent!.finish).toBe(now[k]);                                    // written back while preparing
    const dist = (t: number) => Math.abs(t % SIZE - at % SIZE) + Math.abs(Math.floor(t / SIZE) - Math.floor(at / SIZE));
    expect(dist(now[k])).toBe(Math.min(...finishSpots(w).map((j) => dist(now[j]))));   // the nearest spot on the mended course
    const back = deserialize(serialize(w));
    expect(back.bigEvent!.finish).toBe(w.bigEvent!.finish);
    expect(finishTile(back)).toBe(finishTile(w));
  });

  it('a jam its crowd makes is called the marathon\'s, never the fair\'s', () => {
    town();
    run(16);
    bidBigEvent(w, 'marathon', 'medium');
    startBigEvent(w);
    run(24);
    const d = w.traffic!, lines: string[] = [];
    for (const i of finishDoors(w)) {                 // fill the roads at the finish with the crowd alone, so the line names it
      for (const m of d.markets) m.volume[i] = 0;
      d.event.volume[i] = 1e6;
      const l = jamLine(w, i % SIZE, Math.floor(i / SIZE));
      if (l) lines.push(l);
    }
    expect(lines.length).toBeGreaterThan(0);
    expect(lines.some((l) => l.includes('the marathon finish'))).toBe(true);
    expect(lines.join(' ')).not.toMatch(/fair/);
  });

  it('names the stations in walking distance of its doors, the rule the walking links use', () => {
    town();
    run(16);
    bidBigEvent(w, 'marathon', 'medium');
    expect(finishStations(w)).toEqual([]);
    const doors = finishDoors(w), W = SIZE, walk = 6;
    // A station on empty land within walking distance of a finish door (the inside of a block).
    let placed: { x: number; y: number } | null = null;
    for (const d of doors) for (let dy = -walk; dy <= walk && !placed; dy++) for (let dx = -walk; dx <= walk && !placed; dx++) {
      const x = d % W + dx, y = Math.floor(d / W) + dy;
      if (Math.abs(dx) + Math.abs(dy) > walk - 1) continue;
      const i = w.grid.idx(x, y);
      if (w.layers.roadClass[i] !== 0 || w.layers.zone[i] !== 0 || w.layers.building[i] !== 0) continue;
      if (w.placeBuilding(x, y, BUILDING_SUBWAY_STATION, 0)) placed = { x, y };
    }
    expect(placed).not.toBe(null);
    const st = finishStations(w);
    expect(st.map((s) => [s.tx, s.ty])).toContainEqual([placed!.x, placed!.y]);
    const p = finishPreview(w, finishIndex(w))!;
    expect(p.stations.length).toBe(st.length);
    // Used or not: just built, it isn't called unused; with a pass and no riders it is; with riders only getting off
    // or passing through (nobody boards: the owner's business-street station, 2026-12-26) it is in use.
    const carries = () => finishStations(w).find((s) => s.tx === placed!.x && s.ty === placed!.y)!.carries;
    expect(carries()).toBe(true);
    const d = w.traffic!, at = stationPlatform(BUILDING_SUBWAY_STATION, 0).map(([dx, dy]) => w.grid.idx(placed!.x + dx, placed!.y + dy));
    for (const i of at) w.layers.rail[i] |= RAIL_SUBWAY;
    d.rail.stations.push({ anchor: w.grid.idx(placed!.x, placed!.y), roads: [], boardings: 0 });
    expect(carries()).toBe(false);
    d.markets[0].volume[railNode(d, at[0], RAIL_SUBWAY)] = 5;
    expect(carries()).toBe(true);
    // The walking links measure from the same doors.
    startBigEvent(w);
    expect(walkVenues(w)).toEqual([{ tiles: finishDoors(w), gates: finishDoors(w) }]);
  });
});
