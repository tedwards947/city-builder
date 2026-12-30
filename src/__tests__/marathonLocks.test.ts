// The marathon's locks (sim/marathon.ts, commands/CommandHistory.ts): a loop with nowhere for the finish can't be bid
// for; a pass with no finish door is the worst jam, never a free-flowing crowd; the course's roads and (during a wave)
// the finish's side roads survive every command, undo and redo; the arch never moves during a wave; and what is
// remembered about routes is kept while lots only grow.

import { describe, it, expect, beforeEach, afterEach } from 'vitest';
import type { World } from '../sim/World';
import { TransitSystem } from '../sim/systems/TransitSystem';
import { ROAD_AVENUE, ROAD_STREET, ROAD_NONE, ZONE_R, ZONE_C, ZONE_I, BUILDING_PARK } from '../sim/constants';
import { registerBigEvent, bidBigEvent, startBigEvent, tickBigEvents, setBigEventDebug, heldForEvent, heldTiles } from '../sim/bigEvents';
import { MARATHON, MARATHON_DEF, courseOf, waveOn, waveMedal, tallyCrowdJam, finishSpots, finishIndex, finishTile, finishDoors, moveFinish, courseHasFinish } from '../sim/marathon';
import { joinPoints, addDraftPoint, drawnRoute, clearDraft } from '../sim/marathonDraw';
import { routeKey, routeContext } from '../sim/marathonRoutes';
import { CommandHistory } from '../commands/CommandHistory';
import { BulldozeCommand } from '../commands/BulldozeCommand';
import { BuildRoadCommand } from '../commands/BuildRoadCommand';
import { PlaceBuildingCommand } from '../commands/PlaceBuildingCommand';
import { drawWhy } from '../ui/MarathonDrawBar';
import { t } from '../i18n';
import { landWorld } from './pcTestWorld';
import { expectUndoRefusedExactly, expectLikeTwin } from './heldUndoHelper';

const SIZE = 128, STEP = 12;
let w: World;
let transit: TransitSystem;
const at = (x: number, y: number) => w.grid.idx(x, y);

/** marathon.test.ts's town (avenues every 12 tiles from 6 to 90, homes west, shops and jobs east) on a wider map: the east is empty land. */
function town(): void {
  w = landWorld(SIZE);
  for (let k = 6; k <= 90; k += STEP) for (let q = 6; q <= 90; q++) { w.setRoad(k, q, ROAD_AVENUE); w.setRoad(q, k, ROAD_AVENUE); }
  for (let y = 7; y < 90; y++) for (let x = 7; x < 90; x++) {
    const onEdge = (x - 6) % STEP === 1 || (x - 6) % STEP === STEP - 1 || (y - 6) % STEP === 1 || (y - 6) % STEP === STEP - 1;
    if (!onEdge || w.layers.roadClass[at(x, y)] !== 0) continue;
    w.layers.zone[at(x, y)] = x < 48 ? ZONE_R : (y < 48 ? ZONE_C : ZONE_I);
    w.layers.devLevel[at(x, y)] = 2;
  }
  w.stats.population = MARATHON.minPopulation;
  w.budget.money = 10_000_000;
  w.budget.politicalCapital = 1000;
  w.tick = 80;
  w.invalidateIndex();
  transit = new TransitSystem();
}
function run(n: number): void { for (let k = 0; k < n; k++) { w.tick++; transit.update(w); tickBigEvents(w); } }
/** Run to the break between the waves. */
function toBreak(): void { for (let k = 0; k < 400 && !(w.bigEvent!.session === 1 && !waveOn(w)); k++) run(1); expect(w.bigEvent!.session).toBe(1); expect(waveOn(w)).toBe(false); }
/** Run until wave 2 is on. */
function toWave2(): void { for (let k = 0; k < 400 && !(w.bigEvent!.session === 1 && waveOn(w)); k++) run(1); expect(waveOn(w)).toBe(true); }
/** Every side road of the course (a road beside it that isn't on it). */
function sideRoads(): number[] {
  const course = courseOf(w)!, on = new Set(course), out = new Set<number>();
  for (const c of course) for (const n of [c - 1, c + 1, c - SIZE, c + SIZE]) if (!on.has(n) && w.layers.roadClass[n] !== ROAD_NONE) out.add(n);
  return [...out];
}

/** A ring of streets in the empty east (x 100–120, y 20–40: 80 tiles), joined to the town by one road along y = 30. */
function ring(): number[] {
  for (let x = 100; x <= 120; x++) { w.setRoad(x, 20, ROAD_STREET); w.setRoad(x, 40, ROAD_STREET); }
  for (let y = 20; y <= 40; y++) { w.setRoad(100, y, ROAD_STREET); w.setRoad(120, y, ROAD_STREET); }
  for (let x = 91; x < 100; x++) w.setRoad(x, 30, ROAD_STREET);
  return [at(100, 20), at(120, 20), at(120, 40), at(100, 40)];
}

beforeEach(() => { registerBigEvent(MARATHON_DEF); setBigEventDebug(false); });   // live: no debug (#1108)
afterEach(() => { setBigEventDebug(false); });

describe('a finish needs side roads', () => {
  it('a loop joined to the city by one road is refused, with the reason, and can\'t be bid for; a second side road near it makes it a route', () => {
    town();
    const points = ring();
    run(16);
    const r = joinPoints(w, points);
    expect(r.tiles.length).toBe(80);
    expect(r.ok).toBe(false);
    expect(r.refusal).toBe('noFinish');
    expect(drawWhy('noFinish')).toBe(t('ui.marathon.draw.why.noFinish'));
    expect(courseHasFinish(w, r.tiles)).toBe(false);
    const money = w.budget.money;
    expect(bidBigEvent(w, 'marathon', { points })).toBe(false);
    expect(w.bigEvent).toBeNull();
    expect(w.budget.money).toBe(money);
    // A second road to the town four tiles along: the ring has a spot.
    for (let x = 91; x < 100; x++) w.setRoad(x, 34, ROAD_STREET);
    for (let y = 30; y <= 34; y++) w.setRoad(91, y, ROAD_STREET);
    const r2 = joinPoints(w, points);
    expect(r2.ok).toBe(true);
    expect(bidBigEvent(w, 'marathon', { points })).toBe(true);
    expect(finishIndex(w)).toBeGreaterThanOrEqual(0);
  });

  it('a pass with no finish door is judged as the worst jam (bronze), never as a free-flowing crowd', () => {
    town();
    run(16);
    bidBigEvent(w, 'marathon', 'medium');
    startBigEvent(w);
    toBreak();
    // In the break the side roads are the player's to change: all but one go, so no spot is left (a spot needs two).
    const sides = sideRoads();
    for (const s of sides.slice(1)) w.clearTile(s % SIZE, Math.floor(s / SIZE));
    expect(finishSpots(w)).toEqual([]);
    expect(finishIndex(w)).toBe(-1);
    toWave2();
    run(60);
    const tal = w.bigEvent!.tallies[1];
    expect(finishDoors(w)).toEqual([]);
    expect(tal.seen! - (tal.skipped ?? 0)).toBeGreaterThan(0);
    expect(tallyCrowdJam(tal)).toBe(1);
    expect(waveMedal(tal)).toBe('bronze');
    // The last one gone too: the wave can't be judged at all, which was bronze already (bigEvents' `lost`).
    w.clearTile(sides[0] % SIZE, Math.floor(sides[0] / SIZE));
    run(8);
    expect(w.bigEvent!.tallies[1].lost).toBe(true);
  });
});

describe('what the race holds survives every command', () => {
  it('during a wave the finish\'s side roads can\'t be bulldozed; in the break they can, and the course never', () => {
    town();
    run(16);
    bidBigEvent(w, 'marathon', 'medium');
    const h = new CommandHistory(w);
    startBigEvent(w);
    run(40);
    expect(waveOn(w)).toBe(true);
    const doors = finishDoors(w), course = courseOf(w)!, arch = finishTile(w);
    expect(doors.length).toBeGreaterThanOrEqual(2);
    for (const d of doors) {
      expect(heldForEvent(w, d)).toBe(true);
      const cmd = new BulldozeCommand(d % SIZE, Math.floor(d / SIZE));
      expect(h.run(cmd)).toBe(false);
      expect(cmd.failReason).toBe('eventOn');
      expect(w.layers.roadClass[d]).not.toBe(ROAD_NONE);
    }
    // The arch stands even if its side roads go by some other way (nothing that changes in a wave moves it).
    for (const d of doors.slice(0, 2)) w.clearTile(d % SIZE, Math.floor(d / SIZE));
    expect(finishTile(w)).toBe(arch);
    for (const d of doors.slice(0, 2)) w.setRoad(d % SIZE, Math.floor(d / SIZE), ROAD_AVENUE);
    expect(h.canUndo).toBe(false);
    toBreak();
    expect(heldForEvent(w, doors[0])).toBe(false);
    expect(h.run(new BulldozeCommand(doors[0] % SIZE, Math.floor(doors[0] / SIZE)))).toBe(true);
    const c = new BulldozeCommand(course[5] % SIZE, Math.floor(course[5] / SIZE));
    expect(h.run(c)).toBe(false);
    expect(c.failReason).toBe('eventOn');
  });

  it('a building placed on a course road is refused: the road stays, nothing is charged, nobody hears of it', () => {
    town();
    run(16);
    bidBigEvent(w, 'marathon', 'medium');
    const h = new CommandHistory(w), course = courseOf(w)!;
    // While preparing it is the player's road to build on (the course is then mended round it).
    startBigEvent(w);
    run(40);
    const tile = course[7], money = w.budget.money, pc = w.budget.politicalCapital, buildings = w.buildings.length;
    const heard: string[] = [];
    for (const type of ['buildingPlaced', 'tileCleared', 'roadLost', 'pcAction', 'pcChanged']) w.events.on(type, () => heard.push(type));
    const cmd = new PlaceBuildingCommand(tile % SIZE, Math.floor(tile / SIZE), BUILDING_PARK);
    expect(h.run(cmd)).toBe(false);
    expect(cmd.failReason).toBe('eventOn');
    expect(w.layers.roadClass[tile]).toBe(ROAD_AVENUE);
    expect(w.layers.building[tile]).toBe(0);
    expect(w.buildings.length).toBe(buildings);
    expect(w.budget.money).toBe(money);
    expect(w.budget.politicalCapital).toBe(pc);
    expect(heard).toEqual([]);
    expect(h.canUndo).toBe(false);
    // Off the course the same command goes through, and is heard.
    const free = at(60, 60);
    expect(w.layers.roadClass[free]).toBe(ROAD_NONE);
    w.layers.zone[free] = 0; w.layers.devLevel[free] = 0;
    expect(h.run(new PlaceBuildingCommand(60, 60, BUILDING_PARK))).toBe(true);
    expect(h.canUndo).toBe(true);
  });

  it('undoing the road the course runs on is refused during the race and keeps its place in the history; afterwards it undoes', () => {
    town();
    // The player builds a stretch of avenue by command (a gap in the town's grid), then something else.
    const gap = [at(30, 18), at(31, 18), at(32, 18)];
    for (const g of gap) w.clearTile(g % SIZE, Math.floor(g / SIZE));
    const h = new CommandHistory(w);
    h.beginBatch();
    for (const g of gap) expect(h.run(new BuildRoadCommand(g % SIZE, Math.floor(g / SIZE), ROAD_AVENUE))).toBe(true);
    h.endBatch();
    run(16);
    // A loop round four blocks that runs over it.
    const points = [at(18, 18), at(42, 18), at(42, 42), at(18, 42)];
    expect(bidBigEvent(w, 'marathon', { points })).toBe(true);
    const course = courseOf(w)!;
    for (const g of gap) expect(course).toContain(g);
    startBigEvent(w);
    run(40);
    const money = w.budget.money;
    expect(h.undo()).toBe('eventOn');
    for (const g of gap) expect(w.layers.roadClass[g]).toBe(ROAD_AVENUE);
    expect(w.budget.money).toBe(money);
    expect(h.canUndo).toBe(true);
    expect(h.canRedo).toBe(false);
    expect(h.undo()).toBe('eventOn');                                           // and again: the step is still there
    // A step made during the race undoes as usual, and the held one is next again.
    expect(h.run(new BuildRoadCommand(60, 60, ROAD_STREET))).toBe(true);
    expect(h.undo()).toBeNull();
    expect(w.layers.roadClass[at(60, 60)]).toBe(ROAD_NONE);
    expect(h.undo()).toBe('eventOn');
    // Redo of a step that would break the course is refused too, and stays to redo.
    w.bigEvent = null;
    expect(h.undo()).toBeNull();
    for (const g of gap) expect(w.layers.roadClass[g]).toBe(ROAD_NONE);
    expect(h.canRedo).toBe(true);
    expect(h.redo()).toBeNull();
    for (const g of gap) expect(w.layers.roadClass[g]).toBe(ROAD_AVENUE);
  });

  it('holds nothing with no race on: commands and undo are as ever', () => {
    town();
    const h = new CommandHistory(w);
    expect(heldTiles(w)).toEqual([]);
    expect(h.run(new BulldozeCommand(30, 18))).toBe(true);
    expect(h.undo()).toBeNull();
    expect(w.layers.roadClass[at(30, 18)]).toBe(ROAD_AVENUE);
    expect(h.redo()).toBeNull();
    expect(w.layers.roadClass[at(30, 18)]).toBe(ROAD_NONE);
  });
});

describe('the arch during a wave', () => {
  it('is saved where it stands at the gun, and stays whatever its side roads do', () => {
    town();
    run(16);
    bidBigEvent(w, 'marathon', 'medium');
    expect(w.bigEvent!.finish).toBeUndefined();                                 // never placed: the default
    const arch = finishTile(w);
    startBigEvent(w);
    run(40);
    expect(w.bigEvent!.finish).toBe(arch);
    const doors = finishDoors(w);
    for (const d of doors) w.clearTile(d % SIZE, Math.floor(d / SIZE));         // not by a command: they are held
    expect(finishTile(w)).toBe(arch);
    run(8);
    expect(finishTile(w)).toBe(arch);
    // In the break it may move again (the player's, or to the nearest spot left).
    toBreak();
    const spots = finishSpots(w), course = courseOf(w)!;
    expect(moveFinish(w, course[spots[spots.length >> 1]])).toBe(true);
  });
});

describe('what is remembered about routes', () => {
  it('is kept while lots grow and tiles are only redrawn, and worked out again at once after a road edit', () => {
    town();
    run(16);
    const key = routeKey(w), ctx = routeContext(w);
    for (const p of [at(18, 18), at(42, 18), at(42, 42), at(18, 42)]) expect(addDraftPoint(w, p).ok).toBe(true);
    const route = drawnRoute(w)!;
    expect(route.ok).toBe(true);
    // Growth and the districts: tiles marked dirty, a lot a level up.
    for (let k = 0; k < 50; k++) w.grid.markDirty(10 + k, 10);
    w.layers.devLevel[at(7, 7)] = 3;
    expect(w.grid.edits).toBeGreaterThan(0);
    expect(routeKey(w)).toBe(key);
    expect(routeContext(w)).toBe(ctx);
    expect(drawnRoute(w)).toBe(route);
    // A road of the loop bulldozed by command: the draft shows it at once.
    const h = new CommandHistory(w);
    expect(h.run(new BulldozeCommand(30, 18))).toBe(true);
    expect(routeKey(w)).not.toBe(key);
    const after = drawnRoute(w)!;
    expect(after).not.toBe(route);
    expect(after.tiles).not.toContain(at(30, 18));
    // Undone: the first loop again (a new join).
    expect(h.undo()).toBeNull();
    expect(drawnRoute(w)!.tiles).toEqual(route.tiles);
    // And a new road by World's own call.
    const k2 = routeKey(w);
    w.setRoad(100, 100, ROAD_STREET);
    expect(routeKey(w)).not.toBe(k2);
    // What grows by itself is seen within refreshTicks.
    const k3 = routeKey(w);
    w.tick += 80;
    expect(routeKey(w)).not.toBe(k3);
    clearDraft(w);
  });
});

// CITY-ONCALL on #1177 (live in 1.1): the put-back of a refused undo could itself be refused in debt, half work in a
// stroke, and kept the political capital charged for stranded homes.
describe('an undo the marathon refuses leaves the city exactly as it was', () => {
  /** The course tile (its 8th) the same town's marathon runs on: found on a town of its own, as the map is the same every time. */
  function courseTile(): number {
    town(); run(16);
    bidBigEvent(w, 'marathon', 'medium');
    return courseOf(w)![7];
  }
  /** A wave running, with course tile `t` laid by `lay` as the newest step. */
  function raceOn(t: number, lay: (h: CommandHistory) => void): CommandHistory {
    town();
    const h = new CommandHistory(w);
    expect(w.clearTile(t % SIZE, Math.floor(t / SIZE))).toBe(true);
    lay(h);
    run(16);
    bidBigEvent(w, 'marathon', 'medium');
    startBigEvent(w);
    run(40);
    expect(w.bigEvent?.phase).toBe('running');
    expect(courseOf(w)).toContain(t);
    return h;
  }
  const lay = (t: number) => (h: CommandHistory) => { expect(h.run(new BuildRoadCommand(t % SIZE, Math.floor(t / SIZE), ROAD_AVENUE))).toBe(true); };

  it('in debt, however deep', () => {
    const t = courseTile();
    for (const money of [-500, -1, 0]) {
      const h = raceOn(t, lay(t));
      w.budget.money = money;
      expectUndoRefusedExactly(w, h);
      expect(w.layers.roadClass[t]).toBe(ROAD_AVENUE);
    }
  });

  it('in a stroke with a road in the empty east, in debt, whichever was laid first', () => {
    const t = courseTile();
    for (const first of [true, false]) for (const money of [-5, 1000]) {
      const h = raceOn(t, (h) => {
        h.beginBatch();
        if (first) lay(t)(h);
        expect(h.run(new BuildRoadCommand(110, 60, ROAD_STREET))).toBe(true);
        if (!first) lay(t)(h);
        h.endBatch();
      });
      w.budget.money = money;
      expectUndoRefusedExactly(w, h);
      expect(w.layers.roadClass[t]).toBe(ROAD_AVENUE);
      expect(w.layers.roadClass[at(110, 60)]).toBe(ROAD_STREET);
    }
  });

  // The twin that never pressed undo (CITY-ONCALL on #1179): after the race, the real undo pays out the same.
  function after(t: number, layIt: (h: CommandHistory) => void, during: () => void = () => {}): (press: boolean) => { w: World; h: CommandHistory } {
    return (press) => {
      const h = raceOn(t, layIt);
      during();
      if (press) for (let k = 0; k < 3; k++) expect(h.undo()).toBe('eventOn');
      run(20);
      w.budget.politicalCapital += 1;
      w.bigEvent = null;
      expect(h.undo()).toBeNull();
      return { w, h };
    };
  }

  it('runs on like a twin that never pressed undo: a course road, one in a half-redone stroke, one beside homes that grew, one paved over a home', () => {
    const t = courseTile();
    expectLikeTwin(after(t, lay(t)));
    // MF1: the stroke redone with money for only one of its two roads.
    expectLikeTwin(after(t, (h) => {
      const paid = w.budget.money;
      h.beginBatch(); lay(t)(h); expect(h.run(new BuildRoadCommand(110, 60, ROAD_STREET))).toBe(true); h.endBatch();
      const both = paid - w.budget.money;
      expect(h.undo()).toBeNull();
      const money = w.budget.money;
      w.budget.money = both - 1;   // the avenue, not quite the street after it
      expect(h.redo()).toBeNull();
      expect(w.layers.roadClass[t]).toBe(ROAD_AVENUE);
      expect(w.layers.roadClass[at(110, 60)]).toBe(ROAD_NONE);
      w.budget.money = money;
    }));
    // MF2: homes beside it grew since.
    expectLikeTwin(after(t, lay(t), () => { for (const n of [t - 1, t + 1, t - SIZE, t + SIZE]) if (w.layers.roadClass[n] === ROAD_NONE) { w.layers.zone[n] = ZONE_R; w.layers.devLevel[n] = 3; } }));
    // MF3: paved over a home.
    expectLikeTwin(after(t, (h) => { w.layers.zone[t] = ZONE_R; w.layers.devLevel[t] = 2; lay(t)(h); }));
  });

  it('with homes it would strand: no political capital is charged', () => {
    const t = courseTile();
    const h = raceOn(t, lay(t));
    // The homes beside the tile grew since it was laid: taller now than the step remembers.
    let grown = 0;
    for (const n of [t - 1, t + 1, t - SIZE, t + SIZE]) if (w.layers.roadClass[n] === ROAD_NONE) { w.layers.zone[n] = ZONE_R; w.layers.devLevel[n] = 3; grown++; }
    expect(grown).toBeGreaterThan(0);
    const pc = w.budget.politicalCapital;
    expectUndoRefusedExactly(w, h);
    expect(w.budget.politicalCapital).toBe(pc);
  });
});
