// The traffic hooks events use (sim/TrafficData.ts: closed roads, held results, walk-in places) take several
// providers: one registering never drops another's, and with one provider the results are that provider's own.

import { describe, it, expect, afterEach } from 'vitest';
import type { World } from '../sim/World';
import { setRoadClosure, roadClosure, setTrafficHold, trafficHeld, setWalkVenues, walkVenues, type RoadClosure, type WalkVenue } from '../sim/TrafficData';
import { TransitSystem } from '../sim/systems/TransitSystem';
import { ROAD_AVENUE, ZONE_R, ZONE_C } from '../sim/constants';
import { landWorld } from './pcTestWorld';
import '../sim/marathon';   // the marathon's own providers are registered too: with no race they give nothing

const undo: (() => void)[] = [];
afterEach(() => { while (undo.length) undo.pop()!(); });
const w = landWorld(32);

describe('closed roads', () => {
  it('one provider: its own closure, untouched', () => {
    const c: RoadClosure = { tiles: [5, 6, 7], cost: 24, cheap: [6], cheapCost: 6 };
    undo.push(setRoadClosure(() => c));
    expect(roadClosure(w)).toBe(c);
    expect(roadClosure(w)!.costs).toBeUndefined();
  });

  it('two providers: every tile either closes, each at the highest cost put on it', () => {
    const a: RoadClosure = { tiles: [5, 6, 7], cost: 24, cheap: [6], cheapCost: 6 };
    const b: RoadClosure = { tiles: [7, 8, 6], cost: 10 };
    undo.push(setRoadClosure(() => a), setRoadClosure(() => b));
    const c = roadClosure(w)!;
    const at = new Map(c.tiles.map((t, k) => [t, c.costs![k]]));
    expect([...at.keys()].sort()).toEqual([5, 6, 7, 8]);
    expect(at.get(5)).toBe(24);
    expect(at.get(6)).toBe(10);                                              // a's marshalled crossing (6) under b's 10
    expect(at.get(7)).toBe(24);                                              // the overlap: the higher
    expect(at.get(8)).toBe(10);
    expect(c.cost).toBe(24);
  });

  it('a provider with nothing closed (null, no tiles, no cost) leaves the other\'s as it gave it; none at all is null', () => {
    const a: RoadClosure = { tiles: [5], cost: 24 };
    undo.push(setRoadClosure(() => null), setRoadClosure(() => a), setRoadClosure(() => ({ tiles: [], cost: 9 })), setRoadClosure(() => ({ tiles: [3], cost: 0 })));
    expect(roadClosure(w)).toBe(a);
    undo.splice(1, 1)[0]();                                                  // a's remover takes a away, and only a
    expect(roadClosure(w)).toBeNull();
  });

  it('removing one provider leaves the other registered (the last to register no longer wins)', () => {
    const a: RoadClosure = { tiles: [5], cost: 24 }, b: RoadClosure = { tiles: [9], cost: 3 };
    const offA = setRoadClosure(() => a), offB = setRoadClosure(() => b);
    undo.push(offA, offB);
    offB();
    expect(roadClosure(w)).toBe(a);
    offB();                                                                  // twice does nothing
    expect(roadClosure(w)).toBe(a);
  });
});

describe('closures that could break the roads', () => {
  it('a cost that is not a real number closes nothing (it could never be taken off the road again)', () => {
    for (const bad of [Infinity, NaN, -Infinity]) {
      const off = setRoadClosure(() => ({ tiles: [5, 6], cost: bad }));
      expect(roadClosure(w)).toBeNull();
      off();
    }
    const off = setRoadClosure(() => ({ tiles: [5, 6], cost: 24, cheap: [6], cheapCost: Infinity }));
    expect(roadClosure(w)).toBeNull();
    off();
    // Beside a good one, the bad one is left out and the good one comes back as it was given.
    const good: RoadClosure = { tiles: [9], cost: 3 };
    undo.push(setRoadClosure(() => ({ tiles: [5], cost: Infinity })), setRoadClosure(() => good));
    expect(roadClosure(w)).toBe(good);
  });

  it('after an infinite closure comes and goes, the road carries its cars again', () => {
    const t = landWorld(48);
    for (let x = 4; x <= 44; x++) { t.setRoad(x, 10, ROAD_AVENUE); t.setRoad(x, 20, ROAD_AVENUE); }
    for (let y = 10; y <= 20; y++) { t.setRoad(4, y, ROAD_AVENUE); t.setRoad(44, y, ROAD_AVENUE); }
    for (let x = 6; x <= 14; x++) { t.setZone(x, 9, ZONE_R); t.layers.devLevel[t.grid.idx(x, 9)] = 3; }
    for (let x = 34; x <= 42; x++) { t.setZone(x, 9, ZONE_C); t.layers.devLevel[t.grid.idx(x, 9)] = 3; }
    const transit = new TransitSystem(), probe = t.grid.idx(24, 10);
    const cars = () => { let c = 0; for (const m of t.traffic!.markets) c += m.volume[probe]; return c; };
    const run = (n: number) => { for (let k = 0; k < n; k++) { t.tick++; transit.update(t); } };
    run(80);
    const before = cars();
    expect(before).toBeGreaterThan(0);
    const off = setRoadClosure(() => ({ tiles: Array.from({ length: 9 }, (_, k) => 10 * 48 + 20 + k), cost: Infinity }));
    run(40);
    off();
    run(120);
    expect(Number.isFinite(cars())).toBe(true);
    expect(cars()).toBe(before);
  });

  it('two very long closures join without overflowing the stack', () => {
    const n = 200_000;
    const a: RoadClosure = { tiles: Array.from({ length: n }, (_, k) => k), cost: 5 };
    const b: RoadClosure = { tiles: Array.from({ length: n }, (_, k) => k + n / 2), cost: 9 };
    undo.push(setRoadClosure(() => a), setRoadClosure(() => b));
    const c = roadClosure(w)!;
    expect(c.tiles.length).toBe(n * 1.5);
    expect(c.cost).toBe(9);
    expect(c.costs![0]).toBe(5);
    expect(c.costs![c.tiles.indexOf(n - 1)]).toBe(9);
  });

  it('the same function registered twice: one remover, called twice, takes one registration away', () => {
    let calls = 0;
    const f = () => { calls++; return null; };
    const offA = setRoadClosure(f), offB = setRoadClosure(f);
    undo.push(offA, offB);
    offA(); offA();
    calls = 0; roadClosure(w);
    expect(calls).toBe(1);
    offB();
    calls = 0; roadClosure(w);
    expect(calls).toBe(0);
  });
});

describe('held results and walk-in places', () => {
  it('held if any provider holds', () => {
    expect(trafficHeld(w)).toBe(false);
    let a = false, b = false;
    undo.push(setTrafficHold(() => a), setTrafficHold(() => b));
    expect(trafficHeld(w)).toBe(false);
    b = true; expect(trafficHeld(w)).toBe(true);
    a = true; b = false; expect(trafficHeld(w)).toBe(true);
    a = false; expect(trafficHeld(w)).toBe(false);
  });

  it('walk-in places are joined in the order registered; one provider\'s list is its own', () => {
    const a: WalkVenue[] = [{ tiles: [1], gates: [2] }], b: WalkVenue[] = [{ tiles: [3], gates: [4] }, { tiles: [5], gates: [6] }];
    expect(walkVenues(w)).toEqual([]);
    undo.push(setWalkVenues(() => a));
    expect(walkVenues(w)).toBe(a);
    undo.push(setWalkVenues(() => []), setWalkVenues(() => b));
    expect(walkVenues(w)).toEqual([...a, ...b]);
    expect(a.length).toBe(1);                                                // the providers' own lists are not changed
  });
});

describe('in the traffic pass', () => {
  /** An avenue with a parallel one two blocks south, homes west and shops east. The cars on tile `probe` of the north avenue. */
  function carsWith(closures: RoadClosure[]): number {
    const t: World = landWorld(48);
    for (let x = 4; x <= 44; x++) { t.setRoad(x, 10, ROAD_AVENUE); t.setRoad(x, 20, ROAD_AVENUE); }
    for (let y = 10; y <= 20; y++) { t.setRoad(4, y, ROAD_AVENUE); t.setRoad(44, y, ROAD_AVENUE); }
    for (let x = 6; x <= 14; x++) { t.setZone(x, 9, ZONE_R); t.layers.devLevel[t.grid.idx(x, 9)] = 3; }
    for (let x = 34; x <= 42; x++) { t.setZone(x, 9, ZONE_C); t.layers.devLevel[t.grid.idx(x, 9)] = 3; }
    const offs = closures.map((c) => setRoadClosure(() => c));
    const transit = new TransitSystem();
    for (let k = 0; k < 80; k++) { t.tick++; transit.update(t); }
    offs.forEach((f) => f());
    const data = t.traffic!;
    let cars = 0;
    for (const m of data.markets) cars += m.volume[t.grid.idx(24, 10)];
    return cars;
  }
  const row = (y: number, x0: number, x1: number) => Array.from({ length: x1 - x0 + 1 }, (_, k) => y * 48 + x0 + k);

  it('two closures side by side act as one closure of both stretches', () => {
    const open = carsWith([]);
    const whole = carsWith([{ tiles: row(10, 20, 28), cost: 40 }]);
    const halves = carsWith([{ tiles: row(10, 20, 24), cost: 40 }, { tiles: row(10, 25, 28), cost: 40 }]);
    expect(open).toBeGreaterThan(0);
    expect(whole).toBeLessThan(open);
    expect(halves).toBe(whole);
  });

  it('where two overlap the higher cost counts, not the sum and not the last registered', () => {
    const high = carsWith([{ tiles: row(10, 20, 28), cost: 40 }]);
    expect(carsWith([{ tiles: row(10, 20, 28), cost: 40 }, { tiles: row(10, 20, 28), cost: 5 }])).toBe(high);
    expect(carsWith([{ tiles: row(10, 20, 28), cost: 5 }, { tiles: row(10, 20, 28), cost: 40 }])).toBe(high);
  });
});
