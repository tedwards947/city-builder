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
//
// The road traffic is drawn on a layer of its own (render/vehicleLayer.ts). When nothing but the cars moves, the map
// is drawn at the rates above (at rest, its heartbeat) and the cars' layer alone at the rate it asks for
// (`vehicleRate`, frameReport.vehicles): `vehiclesDue` says when.
//
// `?fps=60` turns it off (a draw on every call, as before), to compare.

/** Draws a second in each state. ENGINEER 3 tunes these; `live` also caps a 120 Hz display, and `ambient` caps what the view asks for. */
export const FRAME_RATES = { live: 60, ambient: 30, rest: 2, covered: 2 };
/** How long after the last input the game keeps drawing at the live rate, ms (also covers sprites re-made after a zoom). */
export const LIVE_HOLD_MS = 400;
/** The HUD and panels are brought up to date at least this often when nothing they show is known to have changed, ms. */
export const HUD_IDLE_MS = 250;
/** The loop wakes at least this often when it has nothing to do, ms: for the few things that go by the clock alone (the title tour's next flight, autosave). */
export const IDLE_POLL_MS = 100;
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
}

export class FrameGovernor {
  /** Off: every frame is drawn. */
  on = true;
  private liveUntil = -Infinity;
  private lastDraw = -Infinity;
  private lastHud = -Infinity;
  private wait = 0;   // how long after the last decision's draw the next is due, ms
  private lastVehicles = -Infinity;
  private vehicleFps = 0;

  /** The player did something: draw at the live rate for a while. */
  poke(now: number): void { this.liveUntil = now + LIVE_HOLD_MS; }

  /** Within the live window after an input. */
  live(now: number): boolean { return now < this.liveUntil; }

  /** Whether to draw on this call of frame(). Call once per call; a true answer counts as a draw at `now`. */
  draw(now: number, s: FrameState): boolean {
    if (this.on) {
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
    this.lastVehicles = now;   // a full draw draws the cars too
    return true;
  }

  /** The rate the vehicle layer needs now (frameReport.vehicles; 0 for none, or while a dialog covers the map). Set before `draw`. */
  vehicleRate(fps: number): void { this.vehicleFps = fps > 0 ? Math.min(fps, FRAME_RATES.ambient) : 0; }

  /**
   * When `draw` said no: whether to repaint the vehicle layer alone on this call. A true answer counts as done at `now`.
   * Never with the governor off (every frame is a full draw then).
   */
  vehiclesDue(now: number): boolean {
    if (!this.on || this.vehicleFps <= 0) return false;
    if (now - this.lastVehicles < 1000 / this.vehicleFps - EARLY_MS) return false;
    this.lastVehicles = now;
    return true;
  }

  /** A full draw made although `draw` said no (the vehicle layer could not be drawn alone): counts as a draw at `now`. */
  drew(now: number): void { this.lastDraw = now; this.lastVehicles = now; }

  /**
   * How long the loop may sleep before its next call, in ms, after `draw` has been asked at `now`: until the
   * next draw is due or the sim has work (`simIn`, Scheduler.msToNextWork), and never more than IDLE_POLL_MS.
   * 0 = take the browser's next frame (the usual case while anything moves or a tick is in hand). So a city at
   * rest costs a few wake-ups a second instead of one per display frame; an input wakes it at once (the
   * caller's job).
   */
  sleep(now: number, simIn: number): number {
    if (!this.on) return 0;
    const cars = this.vehicleFps > 0 ? this.lastVehicles + 1000 / this.vehicleFps - now : Infinity;
    const wait = Math.min(this.lastDraw + this.wait - now, cars, simIn, IDLE_POLL_MS);
    return wait >= SLEEP_FROM_MS ? wait : 0;
  }

  /**
   * Whether to bring the HUD and panels up to date on this drawn frame: when something they show changed
   * (`changed`: the caller compares the tick, money, hover and so on), while the player is doing something,
   * and otherwise every HUD_IDLE_MS.
   */
  hud(now: number, changed: boolean): boolean {
    if (this.on && !changed && !this.live(now) && now - this.lastHud < HUD_IDLE_MS) return false;
    this.lastHud = now;
    return true;
  }
}
