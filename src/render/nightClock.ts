// When each light goes on and off (pure): seconds into the evening, from the start of the sunset to the end of the sunrise.

import { CYCLE_SECONDS, DAY_SECONDS, DUSK_SECONDS, NIGHT_SECONDS, daylightTime } from './daylight';
import type { NightUse } from './clay/nightDesigns';

/** From the start of the sunset to the end of the sunrise. */
export const EVENING_SECONDS = DUSK_SECONDS + NIGHT_SECONDS;
const DAWN = EVENING_SECONDS - DUSK_SECONDS;

/** Seconds since this evening's sunset began; -1 by day. */
export function eveningTime(seconds = daylightTime()): number {
  const s = ((seconds % CYCLE_SECONDS) + CYCLE_SECONDS) % CYCLE_SECONDS - (DAY_SECONDS - DUSK_SECONDS);
  return s >= 0 ? s : -1;
}

/** A fixed draw for (a, b), 0 to 1: never the sim's random numbers. */
export function draw(a: number, b: number): number {
  let h = (Math.imul(a, 374761393) + Math.imul(b, 668265263)) | 0;
  h = Math.imul(h ^ (h >>> 13), 1274126177);
  return ((h ^ (h >>> 16)) >>> 0) / 4294967296;
}

/** By use: the last second a light comes on; the share that go off during the night, and between which seconds. */
const HOURS: Record<NightUse | 'house' | 'lamp', [number, number, number, number]> = {
  home: [62, 0.65, 85, 175], house: [48, 0.45, 110, 180], shop: [32, 0.35, 140, 185], office: [44, 0.6, 75, 170], civic: [38, 0.3, 110, 180], lamp: [30, 0, 0, 0],
};
const FIRST = 14;

/** When a light with draws `a` and `b` is on: from the second `on` until `off`. All are off again before the sunrise ends. */
export function lightHours(use: NightUse | 'house' | 'lamp', a: number, b: number): { on: number; off: number } {
  const [last, early, from, to] = HOURS[use];
  const on = Math.round(FIRST + a * (last - FIRST));
  return { on, off: Math.round(b < early ? from + b / early * (to - from) : DAWN + 6 + (b - early) / (1 - early) * (DUSK_SECONDS - 16)) };
}
