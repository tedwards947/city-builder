// Fixed-rate sim tick loop, decoupled from rendering.
// Rendering runs at display refresh. Sim runs at a fixed tick rate scaled by
// the speed multiplier (0=paused, 1/2/3 = 1×/2×/3×).
//
// A tick's work can be SPREAD over the frames before the next tick is due
// (`spread`, on in the game): on a big city a tick is 100–250 ms, and run in
// one frame that is a freeze every tick. Spread, each frame runs a few
// systems on a budget, paced so the tick is done in time. The results are
// exactly those of a tick run at once:
//   - the systems run in the same order, each one finished before the next begins (a costly one may pause
//     between its own steps: System.steps);
//   - nothing changes the city between them: a player's edit, an undo or a
//     save first finishes the tick in hand (finishTick; World.beforeEdit and
//     CommandHistory.beforeChange call it). The next tick coming due waits for a late one (update).
// So an edit lands between ticks, as it always did, and the price of one
// while a tick is in hand is at most the hitch every tick used to be.

import type { World } from './World';

/** What a system's step may ask for when it pauses: nothing (go on if the frame has time left), or the next frame. */
export const NEXT_FRAME = 1;
export type StepPause = void | typeof NEXT_FRAME;
/** A system's work in steps: see System.steps. */
export type Steps<T = void> = Generator<StepPause, T, void>;

export interface System {
  update(world: World): void;
  /**
   * The same work as update(), pausing (`yield`) wherever a spread tick may leave off until a later frame, so
   * one costly system does not hold a frame. `yield NEXT_FRAME` always waits for the next frame (to spread
   * what the work makes the renderer redo). Nothing else changes the city during a pause: no other system
   * runs and no edit lands (the scheduler runs the steps out first), so the results are those of update().
   * A system that has it implements update() as `runSteps(this.steps(world))`.
   */
  steps?(world: World): Steps;
}

/** Run a system's steps to the end at once, and give what they return. */
export function runSteps<T>(steps: Steps<T>): T {
  let r = steps.next();
  while (!r.done) r = steps.next();
  return r.value;
}

/** Longest real-time gap between frames that is credited to the sim. */
export const MAX_FRAME_GAP_MS = 250;
/** The least sim work a frame does on a spread tick, in ms (it always runs at least one system). */
export const MIN_SLICE_MS = 2;
/** A spread tick aims to be done this far through the time to the next tick. */
const DONE_BY = 0.75;
/** A tick behind its pace gets at most the even pace a frame (or what fits LATE_FRAME_MS), and at least LATE_SLICE_MS (ms). */
const LATE_SLICE_MS = 4;
/** A late tick may also take what keeps the whole frame near this, ms (30 fps). */
const LATE_FRAME_MS = 33;
/** While the view moves (`gentle`), the most sim work a frame does on a spread tick, ms. */
const GENTLE_SLICE_MS = 4;
/** How many past ticks' costs the pacing remembers; the dearest is the estimate (the 4-tick passes are in it). */
const REMEMBERED = 8;

export class Scheduler {
  private readonly world: World;
  private readonly systems: System[];
  readonly baseTickMs: number;
  private readonly clock: () => number;
  private accumulator = 0;
  private lastTime = performance.now();
  speed = 1;

  /** Spread each tick over the frames before the next (see the top of the file). Off: update() runs whole ticks. */
  private _spread = false;
  private next = -1;                 // the system to run next in the tick in hand; -1 = no tick in hand
  private steps: Steps | null = null;   // that system's steps, if it has begun and is paused
  private working = false;           // inside a system's update
  private spent = 0;                 // ms of work on the tick in hand so far
  private readonly costs: number[] = [];   // what the last few ticks cost, ms
  private frameMs = 16;              // a running average of the time between frames
  private otherMs = 8;               // a running average of a frame's time apart from the sim's work in it
  private lastSpent = 0;             // ms of sim work since the last update()
  private editsSeen = -1;            // grid.edits when the last spread tick ended
  private readonly pieceCost: number[] = [];   // what a call into each system (its update, or one of its steps) has lately cost, ms: see _run
  private repin = false;             // the index was unpinned for an edit mid-tick: pin it again before the next system
  /**
   * An edit from outside the simulation waits for the whole of the tick in hand (true), or only for the
   * system that is part done (false, the default): see beforeEdit. For comparing (`?edits=wait` in the game).
   */
  editsFinishTick = false;
  /**
   * The player is moving the view (the game sets it each frame): a frame's share of a spread tick is at most
   * GENTLE_SLICE_MS, so the map moves smoothly, and a tick that does not fit its time runs late. Late is bounded as
   * ever (update banks at most two ticks), so the date slows a little at the fastest speeds on a big city and picks
   * up at the usual pace after; it never stands still and never races. The results are the same either way: this
   * only changes which frame a piece of a tick runs in.
   */
  gentle = false;

  constructor(world: World, systems: System[], baseTickMs = 500, clock: () => number = () => performance.now()) {
    this.world = world;
    this.systems = systems;
    this.baseTickMs = baseTickMs;
    this.clock = clock;
  }

  get spread(): boolean { return this._spread; }
  set spread(on: boolean) {
    if (!on) this.finishTick();
    this._spread = on;
    this.world.beforeEdit = on ? () => this.beforeEdit() : null;
    this.world.indexOnChange = on;
  }

  /** True while no ticks run: paused, or the game is over. (A spread tick in hand is still finished.) */
  get stopped(): boolean { return this.speed === 0 || this.world.budget.gameOver; }

  /** A spread tick has begun and not all its systems have run yet. */
  get inTick(): boolean { return this.next >= 0; }

  setSpeed(s: number): void {
    this.speed = s;
    this.accumulator = 0;
    this.lastTime = performance.now();
  }

  update(now: number): void {
    // Clamp the frame gap. requestAnimationFrame stops while the tab is hidden,
    // so the first frame back sees the whole absence as one dt; unclamped, that
    // queues minutes of ticks which then drain at 10 per frame and stall
    // rendering. Time spent hidden (or in a long hitch) is simply not simulated.
    const dt = Math.min(now - this.lastTime, MAX_FRAME_GAP_MS);
    this.lastTime = now;
    // (A long gap with no tick in hand is the loop asleep between ticks, not a slow frame: it is not what a
    // tick's frames will be. With a tick in hand the loop was awake, so a long gap IS a slow frame: a big city
    // drawn at 20 fps. Leaving those out kept the pace at 60 fps' worth of frames that never came, and the tick
    // ran late: ENGINEER 3, 1M, 2026-12-09.)
    if (dt > 0 && (dt <= 50 || this.next >= 0)) this.frameMs += (Math.max(dt, 4) - this.frameMs) * 0.1;
    // What a frame costs apart from the sim's share of it (drawing, the UI): learnt while a tick is in hand.
    if (dt > 0 && this.next >= 0) this.otherMs += (Math.max(0, dt - this.lastSpent) - this.otherMs) * 0.1;
    this.lastSpent = 0;
    // Game over is final: the city stands still (only the debug revive clears it).
    const running = !(this.speed === 0 || this.world.budget.gameOver);
    if (running) {
      this.accumulator += dt * this.speed;
      let ticks = 0;
      while (this.accumulator >= this.baseTickMs && ticks < 10) {
        if (this._spread) {
          // The tick in hand is late. The next one waits for it rather than have its rest run in this one frame
          // (a ~19 ms hitch each tick at 1M); the frames go on at the late pace (_slice). No time is banked
          // beyond one tick's worth (so a tick that was a little late is made up by the next ones): a city too
          // big for the speed runs slower, it does not stutter.
          if (this.next >= 0) { this.accumulator = Math.min(this.accumulator, 2 * this.baseTickMs); break; }
          this.accumulator -= this.baseTickMs;
          this._begin();
        } else {
          this.accumulator -= this.baseTickMs;
          this.tick();
        }
        ticks++;
      }
    }
    // A tick in hand goes on to its end even once the clock is stopped: it began before the pause.
    if (this.next >= 0) this._slice(running);
  }

  /** Run one sim tick now, whatever the clock or speed says (tests and benchmarks). */
  tick(): void {
    this.finishTick();
    this.world.tick++;
    // One scan of the map for the whole tick; every system shares it.
    this.world.pinIndex();
    try {
      for (const sys of this.systems) sys.update(this.world);
    } finally {
      this.world.unpinIndex();
    }
  }

  /**
   * Run what is left of the spread tick in hand, now. Call before anything that reads the city whole (a save)
   * or works on what a system keeps (traffic's recompute). An edit calls beforeEdit instead. Does nothing with
   * no tick in hand, or from inside a system.
   */
  finishTick(): void {
    if (this.next < 0 || this.working) return;
    this._run(Infinity);
  }

  /**
   * Call before anything that changes the city from outside the simulation (a command, an undo, a tool's
   * World call). With a spread tick in hand, the system that is part done runs its steps out (a system never
   * meets an edit halfway through its work), and the edit then lands BETWEEN two systems: the tick's remaining
   * systems run on the coming frames and see it, with a fresh city index. So an edit on a big city waits for
   * what is left of one system, not of the whole tick (which was the old tick hitch moved to the click: up to
   * ~270 ms on a full Large map, docs/TICK_SPREAD_LAB.md). The city comes out as from a tick run at once with
   * the edit made between those two systems. Does nothing with no tick in hand, or from inside a system.
   */
  beforeEdit(): void {
    if (this.next < 0 || this.working) return;
    if (this.editsFinishTick) { this._run(Infinity); return; }
    if (this.steps) this._run(Infinity, true);
    if (this.next < 0) return;
    // The edit, and whatever reads the index before the tick goes on, see the city as it is.
    this.world.unpinIndex();
    this.repin = true;
  }

  private _begin(): void {
    const world = this.world;
    // Something drew on the map outside a tick and outside World's own calls (a tool writing layers directly).
    if (world.grid.edits !== this.editsSeen) world.invalidateIndex();
    world.tick++;
    world.pinIndex(true);
    this.next = 0;
    this.spent = 0;
    if (this.systems.length === 0) this._end();
  }

  private _end(): void {
    this.next = -1;
    this.repin = false;
    this.world.unpinIndex();
    this.editsSeen = this.world.grid.edits;
    this.costs.push(this.spent);
    if (this.costs.length > REMEMBERED) this.costs.shift();
  }

  /** Remember what a piece of system `k` cost: the dearest lately, fading, so one slow step is expected again for a while. */
  private _learn(k: number, ms: number): void {
    const was = this.pieceCost[k] ?? 0;
    this.pieceCost[k] = ms >= was ? ms : was * 0.9 + ms * 0.1;
  }

  /**
   * How long until the sim next has work, in ms of real time: 0 with a tick in hand, the time to the next tick
   * while the clock runs, Infinity while it is stopped. For the frame loop, which need not wake before then.
   */
  msToNextWork(): number {
    if (this.next >= 0) return 0;
    if (this.stopped) return Infinity;
    return Math.max(0, (this.baseTickMs - this.accumulator) / this.speed);
  }

  /** This frame's share of the tick in hand. */
  private _slice(running: boolean): void {
    let budget = MIN_SLICE_MS;
    if (running) {
      let est = 0;
      for (const c of this.costs) if (c > est) est = c;
      // Past the estimate, keep the pace up rather than fall back to the least.
      const left = Math.max(est - this.spent, est * 0.25);
      const msLeft = Math.max(0, DONE_BY - this.accumulator / this.baseTickMs) * this.baseTickMs / this.speed;
      const frames = Math.max(1, msLeft / this.frameMs);
      // A late tick does not catch up in one frame. It gets the most of: the even pace (a tick's cost over the
      // frames a tick has), and what keeps the whole frame near LATE_FRAME_MS given what the rest of a frame
      // costs here. Faster than the even pace only inside that frame cap: a banked tick begins late, so at
      // twice the even pace EVERY frame of it was a big one (3× at 500k: frames over 50 ms 9.5% -> 14.9%,
      // ENGINEER 3 2026-12-09). The lateness is made up over more frames: the pace is the dearest recent
      // tick's, so the lighter ticks end early and the next begins at once.
      const even = est / Math.max(1, DONE_BY * this.baseTickMs / this.speed / this.frameMs);
      budget = Math.max(MIN_SLICE_MS, Math.min(left / frames, this.gentle ? GENTLE_SLICE_MS : Math.max(even, LATE_SLICE_MS, LATE_FRAME_MS - this.otherMs)));
    }
    this._run(budget);
  }

  /**
   * Run the tick's next systems, or steps of one, until `budgetMs` is used up (always at least one).
   * `oneSystem`: stop when the system that is part done ends.
   */
  private _run(budgetMs: number, oneSystem = false): void {
    const t0 = this.clock();
    let t = t0;
    this.working = true;
    try {
      // An edit was made since the last system ran (beforeEdit): the rest of the tick shares a fresh index.
      if (this.repin) { this.repin = false; this.world.pinIndex(true); }
      do {
        const k = this.next;
        // Not the frame's first piece, and it is not expected to fit in what is left of the budget: next frame.
        // (Checking only after a piece let a cheap one be followed by a dear one in the same frame: 50–100 ms
        // frames on a full Large map, ENGINEER 3 2026-12-09.)
        if (t !== t0 && budgetMs !== Infinity && t - t0 + (this.pieceCost[k] ?? 0) > budgetMs) break;
        const sys = this.systems[k];
        if (!this.steps && !sys.steps) { sys.update(this.world); this.next++; }
        else {
          const steps = this.steps ??= sys.steps!(this.world);
          const r = steps.next();
          if (r.done) { this.steps = null; this.next++; }
          else if (r.value === NEXT_FRAME && budgetMs !== Infinity) { this._learn(k, this.clock() - t); t = this.clock(); break; }
        }
        const after = this.clock();
        this._learn(k, after - t);
        t = after;
      } while (this.next < this.systems.length && t - t0 < budgetMs && !(oneSystem && !this.steps));
    } catch (e) {
      // As with a tick run at once: the rest of the tick is dropped and the error goes up.
      this.next = this.systems.length;
      const left = this.steps;
      this.steps = null;
      try { left?.return(undefined); } catch { /* the first error is the one to report */ }
      throw e;
    } finally {
      this.working = false;
      this.spent += t - t0;
      this.lastSpent += t - t0;
      if (this.next >= this.systems.length) this._end();
    }
  }
}
