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
import { BulldozeCommand } from '../commands/BulldozeCommand';
import { BuildRoadCommand } from '../commands/BuildRoadCommand';
import { PaintZoneCommand } from '../commands/PaintZoneCommand';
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
    const { world, ran, frames } = rig(40, 5);     // a 200 ms tick
    let most = 0, before = 0;
    const each = () => { most = Math.max(most, ran.length - before); before = ran.length; };
    frames(1010, each);                                 // tick 1, with no estimate yet, is late: tick 2 waits for it
    expect(world.tick).toBe(1);
    expect(most).toBe(1);                               // and its rest is not run in one frame when tick 2 comes due
    frames(190, each);                                  // tick 1 ends and sets the estimate; tick 2 begins
    expect(world.tick).toBe(2);
    frames(470, each);
    expect(ran.filter((r) => r.startsWith('2:')).length).toBe(40);
    most = 0;
    frames(490, each);                                  // tick 3, paced by what the last ones cost
    expect(ran.filter((r) => r.startsWith('3:')).length).toBe(40);
    expect(most * 5).toBeLessThanOrEqual(25);           // not 200 ms in one frame
    expect(world.tick).toBeLessThanOrEqual(4);          // (tick 1's lateness is made up: up to one tick's worth is banked)
  });

  it('the next tick waits for a late one: its rest is not run in one frame (a city too big for 3× runs slower, without a hitch each tick)', () => {
    const { world, scheduler, ran, frames } = rig(400, 1);    // more than the frames before the next tick can hold
    scheduler.setSpeed(3);
    let most = 0, before = 0;
    const each = () => { most = Math.max(most, ran.length - before); before = ran.length; };
    frames(700, each);                                  // four ticks' time
    expect(world.tick).toBe(1);
    expect(most).toBe(MIN_SLICE_MS);                    // no estimate yet: the least a frame, also once tick 2 is due
    frames(6000, each);
    expect(world.tick).toBeGreaterThanOrEqual(3);
    expect(ran.indexOf('2:0')).toBe(400);               // tick 2 began only after all of tick 1
    expect(ran.indexOf('3:0')).toBe(800);
    // Paced by what a tick costs (400 ms): about twice the even pace a frame at most, never all that is left.
    expect(most).toBeLessThanOrEqual(110);
    expect(most).toBeGreaterThan(40);
  });

  // Frames as in the game: each lasts what drawing costs plus the sim work done in it, at 3×. Every fourth tick
  // is heavy (a traffic pass). `scale` scales the work.
  const model = (spread: boolean, draw = 25, scale = 1) => {
    const world = new World(16, 16, 1);
    let clock = 0;
    const systems: System[] = [];
    // Each system works in steps of uneven cost: mostly small ones, every tenth one dear (a flood among sweeps).
    for (let k = 0; k < 5; k++) {
      const steps = function* (w: World): Steps {
        const heavy = w.tick % 4 === 0;
        for (let p = 0; p < 60; p++) { clock += 1.6 * (p % 10 === 9 ? 0.55 : 0.05) * (heavy ? 5 : 4 / 3) * scale; yield; }
      };
      systems.push({ update: (w) => runSteps(steps(w)), steps });
    }
    const scheduler = new Scheduler(world, systems, 500, () => clock);
    scheduler.spread = spread;
    const start = performance.now();
    scheduler.setSpeed(3);
    let at = performance.now() - start, last = 0, worst = 0, from = 0, fromAt = 0, frames = 0, slow = 0;
    while (at < 43_000) {
      at += draw + last;
      const before = clock;
      scheduler.update(start + at);
      last = clock - before;
      if (at > 3000 && from === 0) { from = world.tick; fromAt = at; }
      if (from > 0) { worst = Math.max(worst, draw + last); frames++; if (draw + last > 50) slow++; }
    }
    return { kept: (world.tick - from) / ((at - fromAt) / (500 / 3)), worst, slow: slow / frames };
  };

  it('3× on a city whose ticks fit the machine on average keeps up with the clock: a late heavy tick is made up by the light ones', () => {
    // Frames as in the game: each lasts what drawing costs (25 ms) plus the sim work done in it. Every fourth
    // tick is heavy (a traffic pass): 240 ms of work with a tick due every 167 ms cannot be done in time, but
    // the four together (432 ms of work in 667) can. (Without banking the lateness this kept 82% of the clock.)
    const spread = model(true);
    expect(spread.kept).toBeGreaterThanOrEqual(0.95);
    expect(spread.worst).toBeLessThanOrEqual(200);      // never the whole heavy tick (240 ms of work) in a frame
  });

  it('3× on a lighter city: making up a late tick gives no more frames over 50 ms than ticks run at once', () => {
    // The same city at a quarter of the work with 30 ms of drawing, and at three eighths with 20 ms: a light
    // tick fits a frame, a heavy one does not. At twice the even pace a banked tick made every one of its
    // frames a slow one (7.7% of frames over 50 ms against 5.4% at once in the first; ENGINEER 3 saw 14.9%
    // against 9.5% at 500k). At the even pace there are none, and the clock is still kept.
    for (const [draw, scale] of [[30, 0.25], [20, 0.375]]) {
      const spread = model(true, draw, scale), atOnce = model(false, draw, scale);
      expect(spread.kept).toBeGreaterThanOrEqual(0.98);
      expect(atOnce.slow).toBeGreaterThan(0.03);
      expect(spread.slow).toBeLessThanOrEqual(0.01);
      expect(spread.worst).toBeLessThanOrEqual(50);
    }
  });

  it('while the view moves (gentle) a frame gets at most 4 ms of the sim: the date slows, never stops, and does not race after', () => {
    const { world, scheduler, ran, frames } = rig(100, 1);   // a 100 ms tick
    scheduler.setSpeed(3);                                   // a tick is due every 167 ms: about 10 ms of it a frame
    let most = 0, before = 0;
    const each = () => { most = Math.max(most, ran.length - before); before = ran.length; };
    frames(2000);                                            // it learns the cost
    const usual = world.tick;
    frames(2000, each);
    const atPace = world.tick - usual;
    expect(atPace).toBeGreaterThanOrEqual(11);               // 12 are due in 2 s
    expect(most).toBeGreaterThan(4);
    // The player drags the map for 4 s.
    scheduler.gentle = true;
    most = 0;
    const dragFrom = world.tick;
    let stalled = 0, last = ran.length;
    frames(4000, () => { each(); if (ran.length === last) stalled++; last = ran.length; });
    expect(most).toBeLessThanOrEqual(4);                     // 1 ms pieces: never over the 4 ms
    expect(stalled).toBe(0);                                 // every frame does some of the tick
    const slow = world.tick - dragFrom;
    expect(slow).toBeGreaterThanOrEqual(8);                  // 100 ms at 4 ms a frame is 25 frames: 2.5 ticks a second
    expect(slow).toBeLessThan(atPace * 2);
    // They let go: the usual pace again, with at most the one banked tick made up.
    scheduler.gentle = false;
    const after = world.tick;
    frames(2000);
    expect(world.tick - after).toBeGreaterThanOrEqual(atPace - 1);
    expect(world.tick - after).toBeLessThanOrEqual(atPace + 2);
  });

  it('learns the frame time from slow frames while a tick is in hand (a big city drawn at 20 fps)', () => {
    const world = new World(16, 16, 1);
    let clock = 0;
    const ran: number[] = [];
    const systems: System[] = [];
    for (let k = 0; k < 60; k++) systems.push({ update: (w) => { clock += 2; ran.push(w.tick); } });   // a 120 ms tick
    const scheduler = new Scheduler(world, systems, 500, () => clock);
    scheduler.spread = true;
    const start = performance.now();
    scheduler.setSpeed(1);
    let at = performance.now() - start, late = 0;
    for (let f = 0; f < 200; f++) {                     // frames of 60 ms: ten seconds
      at += 60;
      const tick = world.tick, inTick = scheduler.inTick;
      scheduler.update(start + at);
      if (inTick && world.tick === tick && scheduler.msToNextWork() === 0 && at % 500 < 60 && f > 100) late++;
    }
    // Once the first tick (no estimate, so slow) is done, each is done within its own half second:
    // 6 frames of 60 ms hold 120 ms of work, and no tick is still in hand when the next comes due.
    expect(world.tick).toBeGreaterThanOrEqual(16);      // of 20 ticks' time
    expect(ran.length).toBeGreaterThanOrEqual(16 * 60 - 60);
    expect(late).toBeLessThanOrEqual(1);                // (a tick that does run over is made up at the even pace, over the next ones)
  });

  it('an edit or an undo lands between two systems: the tick in hand goes on after it, with a fresh index', () => {
    const world = new World(16, 16, 1);
    let clock = 0;
    const seen: string[] = [];
    const systems: System[] = [];
    for (let k = 0; k < 10; k++) systems.push({ update: (w) => { clock++; seen.push(`${k}:${w.index.roadCount}`); } });
    const scheduler = new Scheduler(world, systems, 500, () => clock);
    scheduler.spread = true;
    scheduler.setSpeed(1);
    const start = performance.now();
    let at = performance.now() - start;
    while (!scheduler.inTick) scheduler.update(start + (at += 16));
    const ranBefore = seen.length;
    expect(ranBefore).toBeLessThan(10);
    world.setRoad(3, 3, 1);                             // from outside the sim, mid-tick
    expect(scheduler.inTick).toBe(true);                // the tick did not run out
    expect(seen.length).toBe(ranBefore);
    expect(world.index.roadCount).toBe(1);              // readers see the city as it is
    const history = new CommandHistory(world);
    history.beforeChange = () => scheduler.beforeEdit();
    history.undo();
    expect(seen.length).toBe(ranBefore);
    while (scheduler.inTick) scheduler.update(start + (at += 16));
    expect(seen.length).toBe(10);
    expect(seen.slice(0, ranBefore).every((r) => r.endsWith(':0'))).toBe(true);
    expect(seen.slice(ranBefore).every((r) => r.endsWith(':1'))).toBe(true);   // the rest of the tick saw the road

    // With editsFinishTick, as before: the whole tick first.
    scheduler.editsFinishTick = true;
    while (!scheduler.inTick) scheduler.update(start + (at += 16));
    world.setRoad(4, 3, 1);
    expect(scheduler.inTick).toBe(false);
    expect(seen.length).toBe(20);
  });

  it('finishes it before a save and a whole tick; a pause lets it run on', async () => {
    const begin = () => {
      const r = rig(10, 1);
      r.frames(520);
      expect(r.scheduler.inTick).toBe(true);
      return r;
    };
    let r = begin();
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

  it('does not begin a piece that is not expected to fit in the frame, once it knows what the piece costs', () => {
    // A cheap system, then a dear one (50 ms), then a cheap one; each frame's budget is a few ms.
    const world = new World(16, 16, 1);
    let clock = 0;
    const perFrame: string[][] = [];
    let frame: string[] = [];
    const sys = (name: string, cost: number): System => ({ update: () => { clock += cost; frame.push(name); } });
    const scheduler = new Scheduler(world, [sys('a', 1), sys('DEAR', 50), sys('c', 1)], 500, () => clock);
    scheduler.spread = true;
    scheduler.setSpeed(1);
    const start = performance.now();
    let at = performance.now() - start;
    const runTick = (n: number) => {
      perFrame.length = 0;
      while (world.tick < n || scheduler.inTick) { frame = []; scheduler.update(start + (at += 16)); if (frame.length) perFrame.push(frame); }
      return perFrame.map((f) => f.join('+'));
    };
    expect(scheduler.msToNextWork()).toBeGreaterThan(0);
    expect(runTick(1)).toEqual(['a+DEAR', 'c']);         // the first tick: it does not know yet, and the dear one rides with the cheap
    expect(runTick(2)[1]).toBe('DEAR');                  // from then on the dear one has a frame to itself
    expect(runTick(2).length).toBe(0);
    expect(runTick(3).every((f) => f === 'DEAR' || !f.includes('DEAR'))).toBe(true);
    scheduler.setSpeed(0);
    expect(scheduler.msToNextWork()).toBe(Infinity);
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

  it('is run to its end before an edit; the systems after it when the tick must finish', () => {
    const { world, scheduler, ran } = stepped();
    world.setRoad(3, 3, 1);
    expect(ran).toEqual(['a', 'b1', 'b2', 'b3']);       // b was part done: it ends, and the edit lands before c
    expect(scheduler.inTick).toBe(true);
    scheduler.finishTick();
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
    // Spread: one system, or one step of one, a frame (a long tick and a clock that jumps, so the pace never
    // lets two through: every system in steps is met part done whatever the tick costs); each edit made mid-tick.
    const b = buildLivingCity().world;
    let clock = 0;
    const bSystems = createSystems().systems;
    const spread = new Scheduler(b, bSystems, 50_000, () => (clock += 1000));
    spread.spread = true;
    spread.setSpeed(1);
    const start = performance.now();
    let at = performance.now() - start, midTick = 0, edited = 0, frames = 0, paused = 0;
    const inner = spread as unknown as { next: number; steps: unknown };
    const done = new Set<number>();
    const landed: Record<number, number> = {};   // tick → the system the edit landed before
    let resumed = 0;
    while (!(b.tick === TICKS && !spread.inTick) && frames++ < 400_000) {
      at += 16;
      spread.update(start + at);
      if (spread.inTick) midTick++;
      const edit = EDITS[b.tick];
      const during = DURING[b.tick];
      if (edit && !done.has(b.tick) && (!during || (inner.steps !== null && bSystems[inner.next] instanceof during))) {
        if (during) paused++;
        if (spread.inTick) edited++;
        done.add(b.tick);
        const wasInTick = spread.inTick;
        edit(b);
        // The system part done ran out, and the edit landed before the next one.
        expect(inner.steps).toBe(null);
        landed[b.tick] = spread.inTick ? inner.next : bSystems.length;
        if (during) expect(bSystems[landed[b.tick] - 1]).toBeInstanceOf(during);
        if (wasInTick && landed[b.tick] < bSystems.length) resumed++;
      }
    }
    expect(resumed).toBeGreaterThan(0);                  // a tick went on after an edit

    // At once: each tick's systems in turn, each edit between the same two systems as above.
    const a = buildLivingCity().world;
    const aSystems = createSystems().systems;
    for (let k = 1; k <= TICKS; k++) {
      a.tick++;
      a.pinIndex();
      for (let q = 0; q < aSystems.length; q++) {
        if (landed[k] === q) { a.unpinIndex(); EDITS[k](a); a.pinIndex(); }
        aSystems[q].update(a);
      }
      a.unpinIndex();
      if (landed[k] === aSystems.length) EDITS[k](a);
    }
    expect(b.tick).toBe(TICKS);
    expect(midTick).toBeGreaterThan(TICKS * 3);          // it really was spread
    // The three made while a system was part done met a tick in hand; the first may land between two ticks
    // (the pace follows what the last ticks cost, so a light tick after a heavy one can end in its first frame).
    expect(edited).toBeGreaterThanOrEqual(Object.keys(DURING).length);
    expect(paused).toBe(3);                              // three of them with a system part done: traffic, vibe, growth
    expect(fingerprint(b)).toEqual(fingerprint(a));
  });

  it('many commands and undos at any moment of a tick: the city of the same commands made between the same systems at once', () => {
    // An action is picked by a number, from the city as it stands (the same city in both runs at that moment).
    const act = (w: World, h: CommandHistory, pick: number): void => {
      const ix = w.index, { width } = w.grid;
      const kind = pick % 5, r = Math.floor(pick / 5);
      if (kind === 4) { h.undo(); return; }
      if (kind === 2 && r % 2 === 0 && w.buildings.length > 0) { const bld = w.buildings[r % w.buildings.length]; h.run(new BulldozeCommand(bld.tx, bld.ty)); return; }   // a service building, a plant, a station
      if (kind === 3 && ix.zonedCount > 0) { const i = ix.zoned[r % ix.zonedCount]; h.run(new BulldozeCommand(i % width, (i / width) | 0)); return; }
      if (ix.roadCount === 0) return;
      const i = ix.roads[r % ix.roadCount], x = i % width, y = (i / width) | 0;
      if (kind === 0) h.run(new BulldozeCommand(x, y));
      else if (kind === 1) { h.beginBatch(); for (let d = 1; d <= 3; d++) h.run(new BuildRoadCommand(x, y - d)); h.endBatch(); }
      else h.run(new PaintZoneCommand(x + 1, y + 1, ZONE_R));
    };
    let seed = 12345;
    const rnd = () => (seed = (seed * 16807) % 2147483647);

    const b = buildLivingCity().world;
    b.budget.money = 1e9;
    let clock = 0;
    const bSystems = createSystems().systems;
    const spread = new Scheduler(b, bSystems, 500, () => clock++);
    spread.spread = true;
    spread.setSpeed(1);
    const bHistory = new CommandHistory(b);
    bHistory.beforeChange = () => spread.beforeEdit();
    const inner = spread as unknown as { next: number; steps: unknown };
    const made: { tick: number; before: number; pick: number }[] = [];
    const start = performance.now();
    let at = performance.now() - start, frames = 0, midSystem = 0;
    const LAST = 40;
    while (!(b.tick === LAST && !spread.inTick) && frames++ < 100_000) {
      at += 16;
      spread.update(start + at);
      if (b.tick < 2 || rnd() % 5 !== 0) continue;
      const pick = rnd();
      if (inner.steps !== null) midSystem++;
      spread.beforeEdit();                               // where the action will land (a command calls it again: nothing more to do)
      made.push({ tick: b.tick, before: spread.inTick ? inner.next : bSystems.length, pick });
      act(b, bHistory, pick);
    }
    expect(made.length).toBeGreaterThan(40);
    expect(midSystem).toBeGreaterThan(3);                // some met a system part done
    expect(made.filter((m) => m.before < bSystems.length).length).toBeGreaterThan(20);   // most landed mid-tick

    const a = buildLivingCity().world;
    a.budget.money = 1e9;
    const aSystems = createSystems().systems;
    const aHistory = new CommandHistory(a);
    let m = 0;
    const doMade = (tick: number, before: number) => {
      while (m < made.length && made[m].tick === tick && made[m].before === before) {
        a.unpinIndex();
        act(a, aHistory, made[m++].pick);
        if (before < aSystems.length) a.pinIndex();
      }
    };
    for (let k = 1; k <= LAST; k++) {
      a.tick++;
      a.pinIndex();
      for (let q = 0; q < aSystems.length; q++) { doMade(k, q); aSystems[q].update(a); }
      a.unpinIndex();
      doMade(k, aSystems.length);
    }
    expect(m).toBe(made.length);
    expect(fingerprint(b)).toEqual(fingerprint(a));
  });

  it("road edits mid-tick with the game's per-frame traffic refresh running: traffic settles to a pass made from scratch", () => {
    const w = buildLivingCity().world;
    w.budget.money = 1e9;
    let clock = 0;
    const { systems, transit } = createSystems();
    const spread = new Scheduler(w, systems, 500, () => clock++);
    spread.spread = true;
    spread.setSpeed(1);
    const history = new CommandHistory(w);
    history.beforeChange = () => spread.beforeEdit();
    let seed = 99;
    const rnd = () => (seed = (seed * 16807) % 2147483647);
    const start = performance.now();
    let at = performance.now() - start, frames = 0, midTick = 0;
    while (w.tick < 24 && frames++ < 100_000) {
      at += 16;
      spread.update(start + at);
      transit.refreshInFrames(w);                        // as main.ts does every frame
      if (w.tick < 2 || rnd() % 6 !== 0) continue;
      if (spread.inTick) midTick++;
      const ix = w.index, i = ix.roads[rnd() % ix.roadCount], x = i % w.grid.width, y = (i / w.grid.width) | 0;
      if (rnd() % 3 === 0) history.undo(); else history.run(new BulldozeCommand(x, y));
    }
    expect(midTick).toBeGreaterThan(10);
    // No more edits: let the tick and the after-edit pass end, then compare with a fresh system's pass on the same city.
    spread.setSpeed(0);
    for (let k = 0; k < 2000 && (spread.inTick || transit.settlingAfterEdit); k++) { spread.update(start + (at += 16)); transit.refreshInFrames(w); }
    expect(spread.inTick || transit.settlingAfterEdit).toBe(false);
    const roads = w.index.roadCount;
    let onRoads = 0, offRoads = 0;
    const rc = w.layers.roadClass;
    for (const m of w.traffic!.markets) {
      const vol = m.volume;                              // a tile's road is its first node
      for (let i = 0; i < rc.length; i++) {
        if (!Number.isFinite(vol[i])) throw new Error(`traffic not a number at ${i}`);
        if (vol[i] > 0) { if (rc[i] !== ROAD_NONE) onRoads++; else offRoads++; }
      }
    }
    expect(roads).toBeGreaterThan(0);
    expect(onRoads).toBeGreaterThan(0);
    expect(offRoads).toBe(0);                            // no traffic left where a road was bulldozed
  });
});
