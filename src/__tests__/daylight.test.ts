// Day and night (render/daylight.ts): the cycle, the clock that runs it and the switch.
import { describe, it, expect, afterEach } from 'vitest';
import {
  CYCLE_SECONDS, DAY_SECONDS, DUSK_SECONDS, advanceDaylight, daylight, daylightAt, daylightTime,
  enableDaylight, holdDaylight, setDayNight,
} from '../render/daylight';

afterEach(() => { enableDaylight(false); setDayNight(true); holdDaylight(null); });

describe('day and night', () => {
  it('starts in the morning, turns at the end of the day, and again at the end of the night', () => {
    expect(daylightAt(0)).toEqual({ dark: 0, warm: 0 });
    expect(daylightAt(DAY_SECONDS - DUSK_SECONDS).dark).toBe(0);
    expect(daylightAt(DAY_SECONDS - DUSK_SECONDS / 2)).toEqual({ dark: 0.5, warm: 1 });
    expect(daylightAt(DAY_SECONDS)).toEqual({ dark: 1, warm: 0 });
    expect(daylightAt(CYCLE_SECONDS - DUSK_SECONDS / 2)).toEqual({ dark: 0.5, warm: 1 });
    expect(daylightAt(CYCLE_SECONDS)).toEqual(daylightAt(0));
  });

  it('never jumps', () => {
    for (let s = 0; s < CYCLE_SECONDS + 1; s += 0.1) expect(Math.abs(daylightAt(s + 0.1).dark - daylightAt(s).dark)).toBeLessThan(0.01);
  });

  it('runs only while playing, and counts neither a pause nor an absence', () => {
    const before = daylightTime();
    advanceDaylight(1000, true);
    advanceDaylight(2000, true);
    expect(daylightTime() - before).toBeCloseTo(1);
    advanceDaylight(2500, false);           // paused
    advanceDaylight(60_000, true);          // play again: the pause is not counted
    expect(daylightTime() - before).toBeCloseTo(1);
    advanceDaylight(600_000, true);         // away for minutes: at most two seconds
    expect(daylightTime() - before).toBeCloseTo(3);
  });

  it('is day unless enabled and switched on; a held time shows whatever the clock says', () => {
    holdDaylight(DAY_SECONDS);
    expect(daylight().dark).toBe(0);
    enableDaylight(true);
    expect(daylight().dark).toBe(1);
    setDayNight(false);
    expect(daylight()).toEqual({ dark: 0, warm: 0 });
  });
});
