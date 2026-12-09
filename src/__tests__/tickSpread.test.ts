// A sim tick spread over frames (sim/Scheduler.ts `spread`): the same systems in the same order, a few a frame;
// an edit, an undo or a save finishes the tick in hand first; and the city comes out exactly as it does from
// ticks run at once.

import { describe, it, expect } from 'vitest';
import { World } from '../sim/World';
import { Scheduler, MIN_SLICE_MS, NEXT_FRAME, runSteps, type System, type Steps } from '../sim/Scheduler';
import { vibeTargets, vibeTargetSteps } from '../sim/vibeTargets';
import { createSystems } from '../sim/createSystems';
import { CommandHistory } from '../commands/CommandHistory';
import { SaveManager } from '../persistence/SaveManager';
import { restoreTile, snapshotTile } from '../commands/Command';
import { ROAD_NONE, ZONE_NONE, BUILDING_NONE, ZONE_R } from '../sim/constants';
import { buildLivingCity } from './fixtures/testCity';
import { BALANCE } from '../data/balance';
import { VibeSystem } from '../sim/systems/VibeSystem';
import { TransitSystem } from '../sim/systems/TransitSystem';
import { ZoneGrowthSystem } from '../sim/systems/ZoneGrowthSystem';

/** A scheduler over `count` systems that each take `cost` ms on a fake clock, and the order they ran in. */
function rig(count = 10, cost = 1) {
  const world = new World(16, 16, 1);
  let clock = 0;
  const ran: string[] = [];
  const systems: System[] = [];
  for (let k = 0; k < count; k++) systems.push({ update: (w) => { clock += cost; ran.push(`${w.tick}:${k}`); } });
  const scheduler = new Scheduler(world, systems, 500, () => clock);
  scheduler.spread = true;
  const start = performance.now();
  scheduler.setSpeed(1);
  let at = performance.now() - start;
  /** Frames of 16 ms until `ms` more have passed. */
  const frames = (ms: number, each?: () => void) => {
    const end = at + ms;
    while (at + 16 <= end) { at += 16; scheduler.update(start + at); each?.(); }
  };
  return { world, scheduler, ran, frames, start };
}

describe('a tick spread over frames', () => {
  it('runs a few systems a frame, in order, and is done before the next tick', () => {
    const { world, scheduler, ran, frames } = rig(10, 1);
    let most = 0, before = 0;
    frames(520, () => { most = Math.max(most, ran.length - before); before = ran.length; });
    expect(world.tick).toBe(1);
    expect(most).toBe(MIN_SLICE_MS);                    // 1 ms each on a 2 ms budget
    expect(ran).toEqual(Array.from({ length: 10 }, (_, k) => `1:${k}`).slice(0, ran.length));
    frames(460);
    expect(ran.length).toBe(10);
    expect(scheduler.inTick).toBe(false);
    frames(520);
    expect(world.tick).toBe(2);
    expect(ran.slice(10)).toEqual(Array.from({ length: ran.length - 10 }, (_, k) => `2:${k}`));
  });

  it('paces a costly tick to finish in time, well under the whole of it a frame', () => {
    const { world, scheduler, ran, frames } = rig(40, 5);     // a 200 ms tick
    let most = 0, before = 0;
    const each = () => { most = Math.max(most, ran.length - before); before = ran.length; };
    frames(1010, each);                                 // ticks 1 and 2 begin; the first sets the estimate
    expect(world.tick).toBe(2);
    frames(470, each);
    expect(ran.filter((r) => r.startsWith('2:')).length).toBe(40);
    most = 0;
    frames(490, each);                                  // tick 3, paced by what the last ones cost
    expect(ran.filter((r) => r.startsWith('3:')).length).toBe(40);
    expect(most * 5).toBeLessThanOrEqual(25);           // not 200 ms in one frame
    expect(scheduler.inTick).toBe(false);
  });

  it('finishes the tick in hand when the next comes due (3× on a slow machine keeps up)', () => {
    const { world, scheduler, ran, frames } = rig(400, 1);    // more than the frames before the next tick can hold
    scheduler.setSpeed(3);
    frames(700);
    expect(world.tick).toBeGreaterThanOrEqual(3);
    const done = ran.filter((r) => r.startsWith('1:')).length;
    expect(done).toBe(400);
    expect(ran.indexOf('2:0')).toBe(400);               // tick 2 began only after all of tick 1
  });

  it('finishes it before an edit, a command, an undo and a save; a pause lets it run on', async () => {
    const begin = () => {
      const r = rig(10, 1);
      r.frames(520);
      expect(r.scheduler.inTick).toBe(true);
      return r;
    };
    let r = begin();
    r.world.setRoad(3, 3, 1);
    expect(r.scheduler.inTick).toBe(false);
    expect(r.ran.length).toBe(10);

    r = begin();
    const history = new CommandHistory(r.world);
    history.beforeChange = () => r.scheduler.finishTick();
    history.undo();
    expect(r.ran.length).toBe(10);

    r = begin();
    const manager = new SaveManager({ save: async () => {} } as never);
    manager.beforeSave = () => r.scheduler.finishTick();
    manager.exportGame(r.world, 'x');
    expect(r.ran.length).toBe(10);

    r = begin();
    r.scheduler.tick();                                 // a whole tick asked for: the one in hand first
    expect(r.ran.length).toBe(20);
    expect(r.ran[10]).toBe('2:0');

    r = begin();
    const had = r.ran.length;
    r.scheduler.setSpeed(0);
    r.frames(200);
    expect(r.world.tick).toBe(1);
    expect(r.ran.length).toBe(10);
    expect(had).toBeLessThan(10);
  });

  it('a system that edits the city during its own turn does not re-enter the tick', () => {
    const world = new World(16, 16, 1);
    const ran: number[] = [];
    const systems: System[] = [
      { update: (w) => { ran.push(0); w.setRoad(2, 2, 1); } },
      { update: () => { ran.push(1); } },
    ];
    let clock = 0;
    const scheduler = new Scheduler(world, systems, 500, () => (clock += 5));
    scheduler.spread = true;
    scheduler.setSpeed(1);
    const start = performance.now();
    let at = performance.now() - start;
    while (world.tick === 0) scheduler.update(start + (at += 16));
    expect(ran).toEqual([0]);                           // the budget was spent on the first; the edit did not run the second
    scheduler.update(start + (at += 16));
    expect(ran).toEqual([0, 1]);
  });
});

describe('a system in steps', () => {
  /** Systems a, b (in three steps, the second asking for the next frame), c; each call 1 ms on a fake clock. */
  function stepped() {
    const world = new World(16, 16, 1);
    let clock = 0;
    const ran: string[] = [];
    const b: System & { steps(w: World): Steps } = {
      update(w) { runSteps(this.steps(w)); },
      *steps() { clock++; ran.push('b1'); yield; clock++; ran.push('b2'); yield NEXT_FRAME; clock++; ran.push('b3'); },
    };
    const systems: System[] = [{ update: () => { clock++; ran.push('a'); } }, b, { update: () => { clock++; ran.push('c'); } }];
    const scheduler = new Scheduler(world, systems, 500, () => clock);
    scheduler.spread = true;
    scheduler.setSpeed(1);
    const start = performance.now();
    let at = performance.now() - start;
    const frame = () => scheduler.update(start + (at += 16));
    while (world.tick === 0) frame();
    return { world, scheduler, ran, frame, setClockStep: (ms: number) => { clock += ms; } };
  }

  it('pauses between steps when the frame is out of time, and at NEXT_FRAME whatever the time', () => {
    const { scheduler, ran, frame } = stepped();
    expect(ran).toEqual(['a', 'b1']);                   // 2 ms: a and the first step of b
    frame();
    expect(ran).toEqual(['a', 'b1', 'b2']);             // b asked for the next frame with time to spare
    expect(scheduler.inTick).toBe(true);
    frame();
    expect(ran).toEqual(['a', 'b1', 'b2', 'b3', 'c']);  // b ended, and c fitted in the same frame
    expect(scheduler.inTick).toBe(false);
  });

  it('is run to its end, and the systems after it, when the tick must finish', () => {
    const { world, scheduler, ran } = stepped();
    world.setRoad(3, 3, 1);
    expect(ran).toEqual(['a', 'b1', 'b2', 'b3', 'c']);
    expect(scheduler.inTick).toBe(false);
    scheduler.tick();                                   // a tick at once goes through update()
    expect(ran.slice(5)).toEqual(['a', 'b1', 'b2', 'b3', 'c']);
  });

  it('vibe targets in steps are the targets worked out at once', () => {
    const a = buildLivingCity().world, b = buildLivingCity().world;
    const once = vibeTargets(a);
    const steps = vibeTargetSteps(b);
    let pauses = 0, r = steps.next();
    while (!r.done) { pauses++; r = steps.next(); }
    expect(pauses).toBeGreaterThan(10);
    expect(r.value).toEqual(once);
  });
});

describe('traffic in steps', () => {
  it('leaves the frame refresh alone while a round is part done', () => {
    const { world } = buildLivingCity();
    const sys = new TransitSystem();
    sys.recompute(world);
    const S = sys as unknown as { _inSteps: boolean; _stage: number };
    world.tick = BALANCE.transit.flowInterval;          // a traffic tick
    world.layers.devLevel[world.index.zoned[0]] = 3;    // something the pass reads changed: it has work to do
    world.pinIndex();
    const steps = sys.steps(world);
    expect(steps.next().done).toBe(false);
    expect(S._inSteps).toBe(true);
    const version = world.traffic!.version;
    for (let k = 0; k < 50; k++) sys.refreshInFrames(world);
    expect(world.traffic!.version).toBe(version);
    let pauses = 1;
    while (!steps.next().done) pauses++;
    world.unpinIndex();
    expect(pauses).toBeGreaterThan(5);                  // a pause a market and a flood
    expect(S._inSteps).toBe(false);
  });
});

describe('the city index on spread ticks', () => {
  it('is scanned again only after a road, zone or building changed', () => {
    const w = new World(32, 32, 1);
    w.setRoad(4, 4, 1);
    w.pinIndex(true);
    const ix = w.index;
    expect(ix.roadCount).toBe(1);
    w.unpinIndex();
    // Nothing changed: a direct write is NOT seen (which is why the caller must say so).
    w.layers.roadClass[w.grid.idx(9, 9)] = 1;
    w.pinIndex(true);
    expect(w.index.roadCount).toBe(1);
    w.unpinIndex();
    w.invalidateIndex();
    w.pinIndex(true);
    expect(w.index.roadCount).toBe(2);
    w.unpinIndex();
    for (const edit of [
      () => w.setRoad(5, 4, 1),
      () => w.setZone(6, 6, ZONE_R),
      () => w.clearTile(5, 4),
      () => { const snap = snapshotTile(w, 4, 4); w.clearTile(4, 4); w.pinIndex(true); w.unpinIndex(); restoreTile(w, 4, 4, snap); },
    ]) {
      edit();
      w.pinIndex(true);
      const pinned = { roads: w.index.roadCount, zoned: w.index.zonedCount };
      w.unpinIndex();
      expect(pinned).toEqual({ roads: w.index.roadCount, zoned: w.index.zonedCount });   // unpinned: a fresh scan
    }
  });

  it('the scheduler sees a layer written directly between ticks, if the tile was marked for drawing', () => {
    const world = new World(32, 32, 1);
    const seen: number[] = [];
    const scheduler = new Scheduler(world, [{ update: (w) => { seen.push(w.index.roadCount); } }], 500, () => 0);
    scheduler.spread = true;
    scheduler.setSpeed(1);
    const start = performance.now();
    let at = performance.now() - start;
    while (world.tick < 1) scheduler.update(start + (at += 16));
    world.layers.roadClass[world.grid.idx(9, 9)] = 1;
    world.grid.markDirty(9, 9);
    while (world.tick < 2) scheduler.update(start + (at += 16));
    expect(seen).toEqual([0, 1]);
  });

  it('between ticks in the game, is scanned again only on change (indexOnChange)', () => {
    const w = new World(32, 32, 1);
    expect(w.indexOnChange).toBe(false);
    new Scheduler(w, [], 500, () => 0).spread = true;
    expect(w.indexOnChange).toBe(true);
    w.setRoad(4, 4, 1);
    const ix = w.index;
    let scans = 0;
    const rebuild = ix.rebuild.bind(ix);
    ix.rebuild = (world) => { scans++; rebuild(world); };
    for (let k = 0; k < 100; k++) expect(w.index.roadCount).toBe(1);
    expect(scans).toBe(0);                               // the first read above scanned; these did not
    const edits: [() => void, number, number][] = [
      [() => w.setRoad(5, 4, 1), 2, 0],
      [() => w.setZone(6, 6, ZONE_R), 2, 1],
      [() => w.clearTile(5, 4), 1, 1],
      [() => { const snap = snapshotTile(w, 4, 4); w.clearTile(4, 4); void w.index; restoreTile(w, 4, 4, snap); }, 1, 1],
      [() => { w.layers.roadClass[w.grid.idx(9, 9)] = 1; w.grid.markDirty(9, 9); }, 2, 1],   // a direct write, marked for drawing
    ];
    for (const [edit, roads, zoned] of edits) {
      edit();
      expect([w.index.roadCount, w.index.zonedCount]).toEqual([roads, zoned]);
      const before = scans;
      void w.index; void w.index;
      expect(scans).toBe(before);
    }
    // What a tick's systems mark dirty (a tile grew) is not a change to the index.
    w.pinIndex(true);
    w.grid.markDirty(1, 1);
    w.unpinIndex();
    const before = scans;
    void w.index;
    expect(scans).toBe(before);
  });

  it("the traffic's road check does not hash the road tiles again while nothing changed, and still sees every change", () => {
    const hashOf = (w: World, sys: TransitSystem) => (sys as unknown as { _roadHash(w: World): number })._roadHash(w);
    const { world } = buildLivingCity();
    const fresh = () => hashOf(world, new TransitSystem());   // no memory: the hash worked out in full
    new Scheduler(world, [], 500, () => 0).spread = true;
    const sys = new TransitSystem();
    expect(hashOf(world, sys)).toBe(fresh());
    const ix = world.index, i = ix.roads[ix.roadCount >> 1], x = i % world.grid.width, y = (i / world.grid.width) | 0;
    const cls = world.layers.roadClass[i];
    world.layers.roadClass[i] = cls + 1;                  // a direct write, not marked: not seen (the caller must say so)
    expect(hashOf(world, sys)).not.toBe(fresh());
    world.layers.roadClass[i] = cls;
    const h0 = hashOf(world, sys);
    world.setRoad(x, y, cls + 1);                         // an upgrade
    const h1 = hashOf(world, sys);
    expect(h1).not.toBe(h0);
    expect(h1).toBe(fresh());
    const snap = snapshotTile(world, x, y);
    world.clearTile(x, y);
    const h2 = hashOf(world, sys);
    expect(h2).not.toBe(h1);
    expect(h2).toBe(fresh());
    restoreTile(world, x, y, snap);                       // undo
    expect(hashOf(world, sys)).toBe(h1);
    world.layers.roadClass[i] = cls; world.grid.markDirty(x, y);   // a direct write, marked for drawing
    expect(hashOf(world, sys)).toBe(h0);
  });
});

function hash(a: ArrayBufferView): string {
  const bytes = new Uint8Array(a.buffer, a.byteOffset, a.byteLength);
  let h = 0x811c9dc5;
  for (let i = 0; i < bytes.length; i++) { h ^= bytes[i]; h = Math.imul(h, 0x01000193); }
  return (h >>> 0).toString(16).padStart(8, '0');
}

function fingerprint(w: World): Record<string, unknown> {
  const layers: Record<string, string> = {};
  for (const [name, layer] of Object.entries(w.layers)) layers[name] = hash(layer as ArrayBufferView);
  const traffic: Record<string, string> = {};
  for (const m of w.traffic?.markets ?? []) traffic[m.def.key] = hash(m.volume);
  return { tick: w.tick, buildings: w.buildings.length, stats: JSON.stringify(w.stats), budget: JSON.stringify(w.budget), pc: JSON.stringify(w.politics ?? null), layers, traffic };
}

/** The player's edits, by the tick they follow: each is worked out from the city as it stands, the same way in both runs. */
const EDITS: Record<number, (w: World) => void> = {
  5: (w) => {            // a new street off the first road with open land beside it, and homes along it
    const { width } = w.grid;
    const ix = w.index;
    for (let k = 0; k < ix.roadCount; k++) {
      const i = ix.roads[k], x = i % width, y = (i - x) / width;
      let free = true;
      for (let d = 1; d <= 4 && free; d++) { const j = i - d * width; free = y - d > 1 && w.layers.roadClass[j] === ROAD_NONE && w.layers.zone[j] === ZONE_NONE && w.layers.building[j] === BUILDING_NONE && w.isBuildable(x, y - d); }
      if (!free) continue;
      for (let d = 1; d <= 3; d++) w.setRoad(x, y - d, 1);
      w.setZone(x + 1, y - 2, ZONE_R);
      return;
    }
    throw new Error('no room for the test street');
  },
  16: (w) => {           // a road tile bulldozed in the middle of the network
    const ix = w.index, i = ix.roads[ix.roadCount >> 1];
    w.clearTile(i % w.grid.width, (i - (i % w.grid.width)) / w.grid.width);
  },
  20: (w) => {           // a few lots bulldozed
    const ix = w.index;
    for (const k of [3, ix.zonedCount >> 1, ix.zonedCount - 2]) { const i = ix.zoned[k]; w.clearTile(i % w.grid.width, (i - (i % w.grid.width)) / w.grid.width); }
  },
  24: (w) => {           // one more lot bulldozed
    const i = w.index.zoned[5];
    w.clearTile(i % w.grid.width, (i - (i % w.grid.width)) / w.grid.width);
  },
};
const TICKS = 30;
/** The system an edit waits for: it is made while that system is part done, paused between two of its steps. */
const DURING: Record<number, new () => System> = { 16: TransitSystem, 20: VibeSystem, 24: ZoneGrowthSystem };

describe('spread ticks against ticks run at once', { timeout: 120_000 }, () => {
  it('give the same city, edits and all', () => {
    // At once: each edit between two ticks.
    const a = buildLivingCity().world;
    const once = new Scheduler(a, createSystems().systems);
    for (let k = 1; k <= TICKS; k++) { once.tick(); EDITS[k]?.(a); }

    // Spread: two systems a frame; each edit made while its tick is still in hand.
    const b = buildLivingCity().world;
    let clock = 0;
    const bSystems = createSystems().systems;
    const spread = new Scheduler(b, bSystems, 500, () => clock++);
    spread.spread = true;
    spread.setSpeed(1);
    const start = performance.now();
    let at = performance.now() - start, midTick = 0, edited = 0, frames = 0, paused = 0;
    const inner = spread as unknown as { next: number; steps: unknown };
    const done = new Set<number>();
    while (!(b.tick === TICKS && !spread.inTick) && frames++ < 100_000) {
      at += 16;
      spread.update(start + at);
      if (spread.inTick) midTick++;
      const edit = EDITS[b.tick];
      const during = DURING[b.tick];
      if (edit && !done.has(b.tick) && (!during || (inner.steps !== null && bSystems[inner.next] instanceof during))) {
        if (during) paused++;
        if (spread.inTick) edited++;
        done.add(b.tick);
        edit(b);
        expect(spread.inTick).toBe(false);
      }
    }
    expect(b.tick).toBe(TICKS);
    expect(midTick).toBeGreaterThan(TICKS * 3);          // it really was spread
    expect(edited).toBe(Object.keys(EDITS).length);      // and every edit met a tick in hand
    expect(paused).toBe(3);                              // three of them with a system part done: traffic, vibe, growth
    expect(fingerprint(b)).toEqual(fingerprint(a));
  });
});
