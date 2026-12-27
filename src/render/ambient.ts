// The small life of the map (moving water, people on the pavements) and how much of it there is.
//
//   full    everything moves
//   saver   the player's "Reduce animation" choice, or the system's reduced-motion setting: the water lies still and
//           nobody walks, so a view with nothing else going on can rest (frameGovernor.ts)
const reduced = typeof matchMedia === 'function' ? matchMedia('(prefers-reduced-motion: reduce)') : null;
export const ambient = { level: 'full' as 'full' | 'saver', water: true, people: true, ships: true };
export const ambientMoves = (): boolean => ambient.level === 'full' && reduced?.matches !== true;

const clock = { at: -1, sec: 40 };
/** Seconds of ambient life: stands still while the game is paused or the saver is on, never quicker than life. */
export function ambientClock(now: number, speed: number): number {
  const dt = clock.at < 0 ? 0 : Math.max(0, Math.min(250, now - clock.at)) / 1000;
  clock.at = now;
  if (speed > 0 && ambientMoves()) clock.sec += dt;
  return clock.sec;
}
