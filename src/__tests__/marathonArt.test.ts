// The marathon's course as it is drawn (render/clay/marathonCourse.ts, render/marathonRoute.ts).

import { describe, it, expect } from 'vitest';
import { archPlace, courseAt, crossingCar, crossingTurn, inPack, layCourse } from '../render/clay/marathonCourse';
import { routeLine } from '../render/marathonRoute';
import { marathonCourse, marathonView } from '../render/marathonView';
import { bidBigEvent, setBigEventDebug, startBigEvent, tickBigEvents } from '../sim/bigEvents';
import { ROAD_AVENUE, ROAD_STREET } from '../sim/constants';
import { setMarathonChoosing } from '../sim/marathon';
import { suggestDraft } from '../sim/marathonDraw';
import { landWorld } from './pcTestWorld';

// A 20 × 12 loop of avenues at (5, 5), with a street straight across its top and bottom at x = 12 and one that ends at its left side.
const W = 60, loop: number[] = [];
for (let x = 5; x < 25; x++) loop.push(5 * W + x);
for (let y = 5; y < 17; y++) loop.push(y * W + 25);
for (let x = 25; x > 5; x--) loop.push(17 * W + x);
for (let y = 17; y > 5; y--) loop.push(y * W + 5);
const on = new Set(loop), road = (x: number, y: number): number => (on.has(y * W + x) ? 2 : x === 12 || (y === 10 && x < 5) ? 1 : 0);
const course = layCourse(loop, W, road);

describe('the marathon course', () => {
  it('finds the crossings and the side roads that only meet it', () => {
    expect(course.tiles.filter((t) => t.crossing).map((t) => [t.x, t.y])).toEqual([[12, 5], [12, 17]]);
    expect(course.tiles.filter((t) => !t.crossing && t.arms.some((a) => a > 0)).map((t) => [t.x, t.y])).toEqual([[5, 10]]);
    expect(course.approach.size).toBe(5);
    expect(course.tiles[course.at.get(5 * W + 14)!].corner).toBe(2);
  });
  it('puts the start line on a straight stretch, not on a corner or a crossing', () => {
    const s = course.tiles[course.start];   // the route's first tile is the loop's corner at (5, 5)
    expect([s.x, s.y]).toEqual([5, 6]);     // the nearest is up the left side, where the arch faces us
  });
  it('stands the arch where the player put it, clear of turning cars, with the crowd round it and its doors', () => {
    const k = loop.indexOf(5 * W + 12), c = layCourse(loop, W, road, { tile: loop[k], doors: [4 * W + 12, 18 * W + 12] });
    expect(c.start).toBe(k);                                                      // a crossing: it may stand there too
    const at = archPlace(c.tiles[k]);
    expect(at.upright).toBe(false); expect(at.x).toBeCloseTo(0.05);               // at the edge the runners come in by
    const bend = archPlace(c.tiles[loop.indexOf(17 * W + 25)]);
    expect(bend.upright).toBe(true); expect(bend.y).toBeCloseTo(0.05);            // on a bend, where it faces us
    expect([c.gather![k], c.gather![k + 3], c.gather![k + 20]]).toEqual([0, 3, 99]);
    expect(c.gather![loop.indexOf(17 * W + 12)]).toBe(0);                         // the crowd is at a door further round, too
    expect(course.gather).toBeNull();
    // Seen first in the player's hand (a load in mid-drag): no arch stands anywhere until it is put down.
    expect(layCourse(loop, W, road, { tile: loop[k], doors: [], moving: true })).toMatchObject({ start: -1, gather: null });
  });
  it('joins up from tile to tile, bends included', () => {
    course.tiles.forEach((t, k) => {
      const next = course.tiles[(k + 1) % course.tiles.length];
      for (const off of [-0.3, 0, 0.3]) {
        const a = courseAt(t.from, t.to, 1, off), b = courseAt(next.from, next.to, 0, off);
        expect(t.x + a.x).toBeCloseTo(next.x + b.x); expect(t.y + a.y).toBeCloseTo(next.y + b.y);
      }
    });
  });
  it('lets cars over a crossing only while no runner is on it, and every waiting car gets over', () => {
    const k = course.tiles.findIndex((t) => t.crossing);
    let crossed = 0, packs = 0;
    for (let sec = 0; sec < 300; sec += 0.05) {
      const turn = crossingTurn(course, k, sec);
      const runners = [0, 0.25, 0.5, 0.75, 0.999].some((f) => inPack(course, k + f, sec));
      if (runners) packs++;
      for (let q = 0; q < 3; q++) {
        const d = crossingCar(q, turn, 0.5);
        if (d !== null && Math.abs(d) < 0.5) { crossed++; expect(runners, `car ${q} at ${d.toFixed(2)}, ${turn.since.toFixed(1)} s`).toBe(false); }
      }
    }
    expect(crossed).toBeGreaterThan(100);
    expect(packs / 6000).toBeGreaterThan(0.6);
    // They never jump, but for coming and going at the outer edges.
    for (let q = 0; q < 3; q++) for (let sec = 0; sec < 120; sec += 0.05) {
      const a = crossingCar(q, crossingTurn(course, k, sec), 0.5), b = crossingCar(q, crossingTurn(course, k, sec + 0.05), 0.5);
      if (a !== null && b !== null && !(a > 1.3 && b < 0)) expect(Math.abs(b - a)).toBeLessThan(0.12);
      if (a === null && b !== null) expect(b).toBeLessThan(-1.35);
    }
  });
  it('draws the line through the corners, offsets pointing out of the loop either way round', () => {
    for (const tiles of [loop, [...loop].reverse()]) {
      const l = routeLine(tiles, W);
      expect(l.corners.length).toBe(4);
      for (const c of l.corners) { expect(Math.sign(c.ox)).toBe(Math.sign(c.x - 15)); expect(Math.sign(c.oy)).toBe(Math.sign(c.y - 11)); }
    }
  });
});

describe('the marathon view', () => {
  it('follows a bid from the choice to race day, and shows nothing without one', () => {
    setBigEventDebug(false);   // live since 2026-12-27: no ?debug=true needed
    const w = landWorld(96);
    for (let k = 0; k < 3; k++) for (let i = 8; i <= 80; i++) { w.setRoad(i, 10 + k * 25, ROAD_AVENUE); w.setRoad(8 + k * 30, Math.min(60, i), ROAD_AVENUE); }
    for (let x = 14; x < 66; x += 6) for (let y = 11; y < 60; y++) if (w.layers.roadClass[y * 96 + x] === 0) w.setRoad(x, y, ROAD_STREET);
    w.stats.population = 60_000; w.budget.money = 5_000_000; w.budget.politicalCapital = 1000; w.tick = 80;
    expect(marathonView(w)).toBeNull();
    setMarathonChoosing(w, true);
    // The route is drawn (2026-12-26): nothing on the map until a point, then the draft.
    expect(marathonView(w)).toMatchObject({ phase: 'choosing', routes: [] });
    expect(suggestDraft(w)).toBe(true);
    const drawn = marathonView(w)!.draw!;
    expect(drawn.ok).toBe(true);
    expect(drawn.loop.length).toBeGreaterThan(0);
    expect(bidBigEvent(w, 'marathon', { points: [...drawn.points] })).toBe(true);
    const ready = marathonView(w)!;
    expect(ready.phase).toBe('preparing');
    expect(ready.routes[0].tiles).toEqual(drawn.loop);
    expect(marathonView(w)!.routes[0].tiles).toBe(ready.routes[0].tiles);   // the same list each frame, so the course is laid once
    expect(marathonCourse(w, ready)!.tiles.length).toBe(ready.routes[0].tiles.length);
    expect(startBigEvent(w)).toBe(true);
    const seen: boolean[] = [];
    for (let k = 0; k < 800 && w.bigEvent?.phase === 'running'; k++) { w.tick++; tickBigEvents(w); const v = marathonView(w); if (v && v.wave !== seen[seen.length - 1]) seen.push(v.wave!); }
    expect(seen.filter(Boolean).length).toBe(2);        // two waves, open to cars between them
    expect(marathonView(w)?.phase).not.toBe('race');    // and over
  });
});
