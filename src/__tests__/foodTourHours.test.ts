import { afterEach, describe, expect, it } from 'vitest';
import { CYCLE_SECONDS, DAY_SECONDS, enableDaylight, holdDaylight } from '../render/daylight';
import { foodOpen, lateStep } from '../render/clay/foodTourProps';

const lots = Array.from({ length: 200 }, (_, i) => i * 13);
const openAt = (seconds: number): number => { holdDaylight(seconds); return lots.filter(foodOpen).length; };

describe('the food street hours', () => {
  afterEach(() => { holdDaylight(null); enableDaylight(false); });

  it('is always open without day and night', () => {
    holdDaylight(DAY_SECONDS + 120);
    expect(lateStep()).toBe(0);
    expect(lots.every(foodOpen)).toBe(true);
  });

  it('stays open into the evening, shuts a few at a time, and opens again by morning', () => {
    enableDaylight(true);
    expect(openAt(0)).toBe(lots.length);
    expect(openAt(DAY_SECONDS + 30)).toBe(lots.length);
    const later = openAt(DAY_SECONDS + 75);
    expect(later).toBeGreaterThan(0);
    expect(later).toBeLessThan(lots.length);
    expect(openAt(DAY_SECONDS + 120)).toBe(0);
    expect(openAt(CYCLE_SECONDS - 1)).toBe(lots.length);
  });
});
