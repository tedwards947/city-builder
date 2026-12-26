// The marathon, PR 1 (sim/marathon.ts, sim/marathonRoutes.ts on sim/bigEvents.ts; docs/MARATHON_DESIGN.md): three
// routes on the city's roads, the debug gate, the bid with a route, the soft closure during a wave, the holds, and
// the course kept while preparing and held while running.

import { describe, it, expect, beforeEach, afterEach } from 'vitest';
import type { World } from '../sim/World';
import { TransitSystem } from '../sim/systems/TransitSystem';
import { ROAD_AVENUE, ZONE_R, ZONE_C, ZONE_I, BUILDING_HOSPITAL, RAIL_GROUND } from '../sim/constants';
import { registerBigEvent, bidBigEvent, bidBlocker, startBigEvent, tickBigEvents, cleanLoadedBigEvent, setBigEventDebug, heldForEvent } from '../sim/bigEvents';
import { MARATHON, MARATHON_DEF, courseOf, courseDoors, marathonView, waveOn, setMarathonChoosing } from '../sim/marathon';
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

beforeEach(() => { registerBigEvent(MARATHON_DEF); setBigEventDebug(true); });
afterEach(() => { setBigEventDebug(false); });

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
  it('is debug only: offered from 50k with ?debug=true, never without, and one saved in debug is dropped on a load without', () => {
    town(MARATHON.minPopulation - 1);
    expect(bidBlocker(w, 'marathon')).toBe('population');
    w.stats.population = MARATHON.minPopulation;
    expect(bidBlocker(w, 'marathon')).toBe(null);
    setBigEventDebug(false);
    expect(bidBlocker(w, 'marathon')).toBe('unknown');
    expect(bidBigEvent(w, 'marathon', 'short')).toBe(false);
    setBigEventDebug(true);
    expect(bidBigEvent(w, 'marathon', 'short')).toBe(true);
    const save = serialize(w);
    const back = deserialize(save);
    expect(back.bigEvent?.course?.tiles).toEqual(w.bigEvent!.course!.tiles);   // the course is saved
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
    expect(w.bigEvent!.course).toEqual({ size: 'medium', tiles: medium.tiles });
    expect(w.budget.money).toBe(money - MARATHON_DEF.bidMoney(w));
    expect(marathonView(w)).toMatchObject({ phase: 'preparing', tiles: medium.tiles, start: medium.tiles[0], wave: null });
  });

  it('the art sees the choice open while the card shows the offers', () => {
    town();
    expect(marathonView(w)).toBe(null);
    setMarathonChoosing(w, true);
    expect(marathonView(w)?.phase).toBe('choosing');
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
