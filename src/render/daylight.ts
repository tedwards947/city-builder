// Day and night over the whole city (owner, 2026-12-30): a clock of its own, for the picture only.
//
// It follows real playing time: the same at every speed, stopped while the game is paused, a new session starting in
// the morning. It has nothing to do with the game's date: the sim never reads it, no save holds it, no world.rng.
//
// What draws the night asks `daylight()`: how dark it is and how warm the light is. Both are 0 (today's picture)
// until the feature is enabled (main.ts: ?debug=true for now) and while the menu's "Day and night" switch is off.

/** One whole cycle, in seconds of real playing time: about 10 minutes of day and 3 of night. */
export const DAY_SECONDS = 600;
export const NIGHT_SECONDS = 180;
export const CYCLE_SECONDS = DAY_SECONDS + NIGHT_SECONDS;
/** A sunset is the last of the day, a sunrise the last of the night, this long each. */
export const DUSK_SECONDS = 45;

export interface Daylight {
  /** 0 by day to 1 at night. */
  dark: number;
  /** How warm the light is: 0, rising to 1 half way through a sunset or a sunrise. */
  warm: number;
}

/** The light `seconds` into the cycle (0 is the morning, just after a sunrise). Pure. */
export function daylightAt(seconds: number): Daylight {
  const s = ((seconds % CYCLE_SECONDS) + CYCLE_SECONDS) % CYCLE_SECONDS;
  const ramp = (from: number): number => Math.min(1, Math.max(0, (s - from) / DUSK_SECONDS));
  const sunset = ramp(DAY_SECONDS - DUSK_SECONDS), sunrise = ramp(CYCLE_SECONDS - DUSK_SECONDS);
  const ease = (x: number): number => x * x * (3 - 2 * x);
  const turning = sunrise > 0 ? sunrise : sunset < 1 ? sunset : 0;
  return { dark: ease(sunset) - ease(sunrise), warm: 4 * turning * (1 - turning) };
}

const KEY = 'concretta.dayNight';
let on = ((): boolean => { try { return localStorage.getItem(KEY) !== '0'; } catch { return true; } })();
/** The menu's switch (remembered, like Reduce animation). Off: always day. */
export const dayNight = (): boolean => on;
export function setDayNight(next: boolean): void {
  on = next;
  try { if (next) localStorage.removeItem(KEY); else localStorage.setItem(KEY, '0'); } catch { /* private window: not remembered */ }
}

let enabled = false;
export function enableDaylight(next: boolean): void { enabled = next; }
export const daylightEnabled = (): boolean => enabled;

const clock = { sec: 0, at: -1, ran: false, held: null as number | null };
/** Longest gap between calls that counts as play: a hidden tab's absence does not. */
const MAX_GAP_MS = 2000;

/** Call every turn of the loop. `playing`: the city is in play and not paused. */
export function advanceDaylight(now: number, playing: boolean): void {
  if (playing && clock.ran) clock.sec = (clock.sec + Math.min(MAX_GAP_MS, Math.max(0, now - clock.at)) / 1000) % CYCLE_SECONDS;
  clock.at = now;
  clock.ran = playing;   // the gap after a pause is not play
}

/** PREVIEW BRANCH ONLY: a session starts here instead of in the morning. */
export function startDaylightAt(seconds: number): void { clock.sec = seconds; }

/** Where in the cycle the picture is, seconds. */
export const daylightTime = (): number => clock.held ?? clock.sec;
/** For testing (the debug panel): hold the picture at `seconds`, or null to let the clock run on from there. */
export function holdDaylight(seconds: number | null): void {
  if (seconds === null && clock.held !== null) clock.sec = clock.held;
  clock.held = seconds;
}
export const daylightHeld = (): boolean => clock.held !== null;

const DAY: Daylight = { dark: 0, warm: 0 };
/** The light to draw by now. */
export function daylight(): Daylight {
  return enabled && on ? daylightAt(daylightTime()) : DAY;
}
