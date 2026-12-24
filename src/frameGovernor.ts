// How often the game draws (main.ts frame()), to save battery: the owner, 2026-12-08, "it's a simple game, it
// should be as efficient as possible"; the benchmark is play at 1×, not a paused game.
//
// The browser calls frame() at the display's rate (60 or 120 a second). The simulation, key panning and the
// title tour run on every call, so the sim keeps its own timing; the DRAW (the canvas, and the HUD and panels
// after it) is what costs, and it is done only as often as what is on screen needs:
//
//   live     the player is doing something (a pointer, key or wheel event in the last LIVE_HOLD_MS), or the
//            camera moved by itself (the title tour, the tutorial): FRAME_RATES.live
//   changed  the city changed since the last draw (a tick, an edit, tiles to repaint): draw now
//   ambient  nothing but ambient motion: the rate the view needs, as the renderer reports it after each draw
//            (render/frameReport.ts: 30 with cars or trains in view, 10 with only smoke or fire, 1 for a
//            countdown), never above FRAME_RATES.ambient
//   rest     the renderer says nothing in view can move and it has no work left: FRAME_RATES.rest, a
//            heartbeat that keeps time-driven bits of the HUD from sticking
//   covered  a dialog covers the map: FRAME_RATES.covered
//   asleep   the clock is stopped (paused, game over) and the view has been at rest for STILL_AFTER_MS: no draws
//            at all, and the loop wakes only every STILL_POLL_MS to look round. Anything the player does, an
//            edit or a new city ends it at once. (ENGINEER 3, 2026-12-23: a paused, idle game woke 26 times a
//            second and drew twice, about 7% of a throttled phone's main thread, for nothing.)
//
// `?fps=60` turns it off (a draw on every call, as before), to compare.

/** Draws a second in each state. ENGINEER 3 tunes these; `live` also caps a 120 Hz display, and `ambient` caps what the view asks for. */
export const FRAME_RATES = { live: 60, ambient: 30, rest: 2, covered: 2 };
/** How long after the last input the game keeps drawing at the live rate, ms (also covers sprites re-made after a zoom). */
export const LIVE_HOLD_MS = 400;
/** The HUD and panels are brought up to date at least this often when nothing they show is known to have changed, ms. */
export const HUD_IDLE_MS = 250;
/** While only the camera moves (a pan), the HUD is brought up to date this often, ms: just the Camera figures change (2026-12-23: a third or more of a pan frame's main-thread time on a phone with a GPU went on it). */
export const HUD_PAN_MS = 250;
/** The loop wakes at least this often when it has nothing to do, ms: for the few things that go by the clock alone (the title tour's next flight, autosave). */
export const IDLE_POLL_MS = 100;
/** A stopped game at rest keeps its heartbeat this long, then sleeps, ms: longer than anything in the HUD that settles by the clock (the PC arrow's hold, HUD_IDLE_MS). */
export const STILL_AFTER_MS = 2000;
/** Asleep, the loop still wakes this often, ms: a cheap look for anything that changed without an input (a city loaded from a file, say). No draw unless something did. */
export const STILL_POLL_MS = 1000;
/** A wait shorter than this is left to the browser's own frames; a longer one is slept through on a timer. */
export const SLEEP_FROM_MS = 40;
/** A frame this much early still counts as due, ms: the browser's frame times jitter, and a rate must not fall to the next slower one. */
const EARLY_MS = 4;

export interface FrameState {
  /** Something moves by itself that must be smooth: the camera changed since the last draw, a key pans. */
  moving: boolean;
  /** The city or what is shown of it changed since the last draw. */
  changed: boolean;
  /** Draws a second the view's ambient motion needs (the renderer's report); 0 when nothing in view can move. */
  fps: number;
  /** A dialog covers the map. */
  covered: boolean;
  /**
   * The clock is stopped and nothing else goes by the clock either (no title tour, tutorial or autosave waiting):
   * once the view has rested a moment, the heartbeat can stop too.
   */
  still?: boolean;
}

export class FrameGovernor {
  /** Off: every frame is drawn. */
  on = true;
  private liveUntil = -Infinity;
  private actedUntil = -Infinity;
  private lastDraw = -Infinity;
  private lastHud = -Infinity;
  private wait = 0;   // how long after the last decision's draw the next is due, ms
  private busyAt = -Infinity;   // the last call on which anything was going on
  private asleep = false;

  /** The player did something: draw at the live rate for a while. */
  poke(now: number): void { this.liveUntil = now + LIVE_HOLD_MS; }

  /** The player pressed, released or scrolled something (not just moved the pointer or held a key): the HUD follows on every drawn frame for a while, even in a pan. */
  act(now: number): void { this.actedUntil = now + LIVE_HOLD_MS; }

  /** Within the live window after an input. */
  live(now: number): boolean { return now < this.liveUntil; }

  /** Whether to draw on this call of frame(). Call once per call; a true answer counts as a draw at `now`. */
  draw(now: number, s: FrameState): boolean {
    if (this.on) {
      // A stopped game with nothing moving, changed or covered, and the player's hands off: after a moment of
      // that, no heartbeat either.
      const resting = !!s.still && !s.moving && !s.changed && s.fps <= 0 && !s.covered && !this.live(now);
      if (!resting || this.busyAt === -Infinity) this.busyAt = now;
      this.asleep = resting && now - this.busyAt >= STILL_AFTER_MS;
      if (this.asleep) { this.wait = Infinity; return false; }
      const since = now - this.lastDraw;
      const rate = s.covered ? FRAME_RATES.covered
        : s.moving || this.live(now) ? FRAME_RATES.live
        : s.fps > 0 ? Math.min(s.fps, FRAME_RATES.ambient)
        : FRAME_RATES.rest;
      // A change is drawn at once, but no faster than the live rate.
      const wait = s.changed && !s.covered ? 1000 / FRAME_RATES.live : rate > 0 ? 1000 / rate : Infinity;
      this.wait = wait;
      if (since < wait - EARLY_MS) return false;
    }
    this.lastDraw = now;
    return true;
  }

  /**
   * How long the loop may sleep before its next call, in ms, after `draw` has been asked at `now`: until the
   * next draw is due or the sim has work (`simIn`, Scheduler.msToNextWork), and never more than IDLE_POLL_MS
   * (STILL_POLL_MS asleep).
   * 0 = take the browser's next frame (the usual case while anything moves or a tick is in hand). So a city at
   * rest costs a few wake-ups a second instead of one per display frame; an input wakes it at once (the
   * caller's job).
   */
  sleep(now: number, simIn: number): number {
    if (!this.on) return 0;
    const wait = Math.min(this.lastDraw + this.wait - now, simIn, this.asleep ? STILL_POLL_MS : IDLE_POLL_MS);
    return wait >= SLEEP_FROM_MS ? wait : 0;
  }

  /**
   * Whether to bring the HUD and panels up to date on this drawn frame: when something they show changed
   * (`changed`: the caller compares the tick, money, hover and so on), while the player is doing something,
   * and otherwise every HUD_IDLE_MS. While the map is being panned (`panning`: the camera moved within the last
   * moment) and nothing else changed, every HUD_PAN_MS; the caller counts the camera's new place as a change once it
   * holds still, so the figures end up right.
   */
  hud(now: number, changed: boolean, panning = false): boolean {
    if (this.on && !changed) {
      const since = now - this.lastHud;
      if (panning ? now >= this.actedUntil && since < HUD_PAN_MS : !this.live(now) && since < HUD_IDLE_MS) return false;
    }
    this.lastHud = now;
    return true;
  }
}
