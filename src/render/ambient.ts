// The small life of the map (moving water, people on the pavements), and the player's Reduce animation switch
// (Menu, the owner's "battery saver", 2026-12-27).
//
//   off   everything moves
//   on    the water lies still and nobody walks, and what still moves (cars, trains, smoke) is drawn SAVER_FPS times a
//         second at most (frameGovernor.ts), so a quiet view can rest. The system's reduced-motion setting stills the
//         water and the people too.

const KEY = 'concretta.reduceAnimation';
/** Draws a second for cars, trains and smoke while Reduce animation is on: half the usual. */
export const SAVER_FPS = 15;
const reduced = typeof matchMedia === 'function' ? matchMedia('(prefers-reduced-motion: reduce)') : null;

let saver = ((): boolean => { try { return localStorage.getItem(KEY) === '1'; } catch { return false; } })();
export const reduceAnimation = (): boolean => saver;
export function setReduceAnimation(on: boolean): void {
  saver = on;
  try { if (on) localStorage.setItem(KEY, '1'); else localStorage.removeItem(KEY); } catch { /* private window: not remembered */ }
}
/** Whether water and people move at all. */
export const ambientMoves = (): boolean => !saver && reduced?.matches !== true;

const clock = { at: -1, sec: 40 };
/** Seconds of ambient life: stands still while the game is paused or animation is reduced, and never runs quicker than life. */
export function ambientClock(now: number, speed: number): number {
  const dt = clock.at < 0 ? 0 : Math.max(0, Math.min(250, now - clock.at)) / 1000;
  clock.at = now;
  if (speed > 0 && ambientMoves()) clock.sec += dt;
  return clock.sec;
}
