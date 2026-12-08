// The daily traffic pass spread over ticks on a big road network (TransitSystem.update; owner
// 2026-11-29: a hitch each game day on a big city). Same rounds and the same result as one pass,
// at most one round a tick; a road change while a pass is under way finishes it at once.

import { describe, it, expect, afterEach } from 'vitest';
import type { World } from '../sim/World';
import { TransitSystem } from '../sim/systems/TransitSystem';
import { trafficVolume } from '../sim/TrafficData';
import { BALANCE } from '../data/balance';
import { ROAD_STREET, ZONE_R } from '../sim/constants';
import { buildCity } from './fixtures/testCity';

const interval = BALANCE.transit.flowInterval;
const shipped = TransitSystem.stagedFromRoads;
afterEach(() => { TransitSystem.stagedFromRoads = shipped; });

function twin(staged: boolean) {
  const { world: w } = buildCity();
  const sys = new TransitSystem();
  const rounds: number[] = [];
  let now = 0;
  // A round is _iterateSteps (the round in steps: System.steps); counted when it is begun.
  const S = sys as unknown as { _iterateSteps: (w: World) => unknown };
  const iterate = S._iterateSteps.bind(sys);
  S._iterateSteps = (x: World) => { now++; return iterate(x); };
  const tick = () => {
    TransitSystem.stagedFromRoads = staged ? 0 : Infinity;
    now = 0; w.tick++; w.pinIndex();
    try { sys.update(w); } finally { w.unpinIndex(); }
    rounds.push(now);
  };
  const day = () => { for (let k = 0; k < interval; k++) tick(); };
  w.tick = -1;                       // the first tick is a traffic tick
  day();                             // the first pass of a game runs whole either way
  rounds.length = 0;
  return { w, sys, tick, day, rounds };
}

/** Something the pass reads changes: a few homes level up. */
function grow(w: World) {
  let n = 0;
  for (let i = 0; i < w.layers.zone.length && n < 40; i++) if (w.layers.zone[i] === ZONE_R && w.layers.devLevel[i] > 0 && w.layers.devLevel[i] < 3) { w.layers.devLevel[i]++; n++; }
}

describe('the daily traffic pass on a big road network', () => {
  it('takes at most one round a tick, the same rounds in all, and ends where one whole pass does', () => {
    const a = twin(false), b = twin(true);
    for (let d = 0; d < 3; d++) {
      grow(a.w); grow(b.w);
      a.day(); b.day();
    }
    expect(Math.max(...b.rounds)).toBe(1);
    expect(b.rounds.reduce((s, x) => s + x, 0)).toBe(a.rounds.reduce((s, x) => s + x, 0));
    expect(Math.max(...a.rounds)).toBeGreaterThan(1);
    const L = a.w.layers;
    for (let i = 0; i < L.roadClass.length; i++) {
      if (!L.roadClass[i]) continue;
      expect(trafficVolume(b.w.traffic!, i)).toBeCloseTo(trafficVolume(a.w.traffic!, i), 4);
    }
    expect(Array.from(b.w.layers.accessibility)).toEqual(Array.from(L.accessibility));
    expect(Array.from(b.w.layers.congestion)).toEqual(Array.from(L.congestion));
  });

  it('does no traffic work on the tick after a growth pass, when the economy is at its dearest', () => {
    const b = twin(true);
    const versions: number[] = [];
    for (let d = 0; d < 2; d++) {
      grow(b.w);
      for (let k = 0; k < interval; k++) { b.tick(); versions.push(b.w.traffic!.version); }
    }
    const firstTick = interval;                          // twin() ran ticks 0..interval-1
    let work = 0;
    b.rounds.forEach((r, k) => {
      const tick = firstTick + k;
      const finished = versions[k] !== (k ? versions[k - 1] : versions[0] - 1);
      if (TransitSystem.economyTick(tick)) { expect(r).toBe(0); expect(finished).toBe(false); }
      work += r;
    });
    expect(work).toBeGreaterThan(0);
    expect([1, 5].every(t => TransitSystem.economyTick(t)) && ![0, 2, 3, 4].some(t => TransitSystem.economyTick(t))).toBe(true);
  });

  it('a road built while a pass is under way finishes the pass at once with the new road', () => {
    const b = twin(true);
    grow(b.w);
    b.tick();                                            // the pass starts: one round
    const v = b.w.traffic!.version;
    b.w.layers.roadClass[b.w.grid.idx(49, 60)] = ROAD_STREET;
    b.w.grid.markAllDirty();
    b.tick();                                            // finished whole, with the new road
    expect(b.w.traffic!.version).toBe(v + 1);
    for (let k = 0; k < interval - 2; k++) b.tick();
    expect(b.rounds.slice(2).every(x => x === 0)).toBe(true);   // nothing left owing until the next pass
  });

  it('a small road network still runs its pass whole, as before', () => {
    expect(TransitSystem.stagedFromRoads).toBe(2000);
  });
});
