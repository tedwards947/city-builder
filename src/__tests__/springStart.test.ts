// A new game begins in spring (world.startDay; owner 2026-12-15): only the calendar moves, not the simulation's clock.

import { describe, it, expect } from 'vitest';
import { World } from '../sim/World';
import { BALANCE } from '../data/balance';
import { calendarDay, weekday } from '../sim/calendar';
import { serialize, deserialize } from '../persistence/Serializer';
import { farmSeason, SEASONS } from '../render/countryside';
import { landWorld } from './pcTestWorld';

describe('the day a game begins on', () => {
  it('is 1 Jan for a world as made (tests, the tutorial, the golden run) and 1 May for a new game', () => {
    const w = landWorld(32);
    expect(w.startDay).toBe(0);
    expect(calendarDay(w)).toBe(0);
    expect(BALANCE.calendar.newGameStartDay).toBe(4 * 30);          // day 1 of month 5
    w.startDay = BALANCE.calendar.newGameStartDay;
    expect(calendarDay(w)).toBe(120);
    expect(SEASONS[farmSeason(w)]).toBe('summer');                  // graphics' greens, from the first minute
    w.tick = 3 * BALANCE.ticksPerDay;
    expect(calendarDay(w)).toBe(123);
    // The simulation's clock is days played: day one is still a Monday, whatever the date.
    expect(weekday(0)).toBe(0);
    expect(weekday(w.tick)).toBe(3);
  });

  it('a new year comes after 240 days of a game begun on 1 May', () => {
    const w = landWorld(32);
    w.startDay = 120;
    w.tick = 239 * BALANCE.ticksPerDay;
    expect([Math.floor(calendarDay(w) / 360), calendarDay(w) % 360]).toEqual([0, 359]);
    w.tick = 240 * BALANCE.ticksPerDay;
    expect([Math.floor(calendarDay(w) / 360), calendarDay(w) % 360]).toEqual([1, 0]);
  });

  it('is saved; a save without it began on 1 Jan', () => {
    const w = new World(32, 32, 5, {}, false);
    expect(serialize(w).startDay).toBeUndefined();
    w.startDay = 120;
    const snap = serialize(w);
    expect(snap.startDay).toBe(120);
    expect(deserialize(snap).startDay).toBe(120);
    expect(deserialize({ ...snap, startDay: undefined }).startDay).toBe(0);
    for (const bad of [-1, 360, 1.5, 'x']) expect(deserialize({ ...snap, startDay: bad as number }).startDay).toBe(0);
  });
});
