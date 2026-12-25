// The stadium's people (render/clay/stadiumCrowd.ts): they follow the real crowd, and none are there between games.

import { describe, it, expect } from 'vitest';
import { findSeats, seated, seatSteps, walkRate } from '../render/clay/stadiumCrowd';
import type { EventStatus } from '../sim/eventDays';

const status = (o: Partial<EventStatus>): EventStatus => ({ eventToday: true, stage: 'peak', fans: 500, seats: 500, intensity: 1, ...o } as EventStatus);

describe('stadium crowd', () => {
  it('fills the seats as the fans do: none, a few, half, full, never over', () => {
    expect(seatSteps(0, 500)).toBe(0);
    expect(seatSteps(1, 500)).toBe(1);
    expect(seatSteps(250, 500)).toBe(12);
    expect(seatSteps(500, 500)).toBe(24);
    expect(seatSteps(900, 500)).toBe(24);
    expect(seatSteps(10, 0)).toBe(0);
  });
  it('empties as the game ends, even with more fans than seats', () => {
    expect(seated(status({}))).toBe(500);
    expect(seated(status({ stage: 'drain', intensity: 0.25 }))).toBe(125);
    expect(seated(status({ fans: 200 }))).toBe(200);          // a jam keeps the rest away
    expect(seated(status({ eventToday: false, stage: 'waiting' }))).toBe(0);
  });
  it('fans walk in as the crowd arrives and out as it leaves, few during the game, none otherwise', () => {
    expect(walkRate(status({ eventToday: false, stage: 'waiting' }))).toBe(0);
    expect(walkRate(status({ fans: 0 }))).toBe(0);
    expect(walkRate(status({ stage: 'ramp' }))).toBeGreaterThan(5 * walkRate(status({})));
    expect(walkRate(status({ stage: 'drain' }))).toBe(walkRate(status({ stage: 'ramp' })));
    expect(walkRate(status({ stage: 'ramp', fans: 50 }))).toBeLessThan(walkRate(status({ stage: 'ramp' })));
  });
  it('finds red seats, not grass or the soil edge below', () => {
    const w = 60, h = 60, px = new Uint8ClampedArray(w * h * 4);
    for (let y = 0; y < h; y++) for (let x = 0; x < w; x++) px.set(y < 20 || y > 50 ? [180, 50, 50, 255] : [110, 180, 90, 255], (y * w + x) * 4);
    const seats = findSeats(px, w, h, 48);
    expect(seats.length).toBeGreaterThan(20);
    expect(seats.every((s) => s.y < 22)).toBe(true);
  });
});
