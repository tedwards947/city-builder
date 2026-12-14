// How often the game draws (frameGovernor.ts): 60 a second while the player does something, 30 for ambient
// motion, a heartbeat when nothing can move, and at once when the city changes.

import { describe, it, expect } from 'vitest';
import { FrameGovernor, FRAME_RATES, LIVE_HOLD_MS, HUD_IDLE_MS, IDLE_POLL_MS, SLEEP_FROM_MS, type FrameState } from '../frameGovernor';

const idle: FrameState = { moving: false, changed: false, fps: 30, covered: false };

/** Draws in `ms` of frames `hz` a second, in state `s` (a function of the time, or fixed). */
function draws(g: FrameGovernor, from: number, ms: number, hz: number, s: FrameState | ((t: number) => FrameState)): number {
  let n = 0;
  for (let k = 0; k * 1000 / hz < ms; k++) { const t = from + k * 1000 / hz; if (g.draw(t, typeof s === 'function' ? s(t) : s)) n++; }
  return n;
}

describe('the frame governor', () => {
  it('draws ambient motion at 30 a second, on a 60 Hz or a 120 Hz display', () => {
    expect(draws(new FrameGovernor(), 0, 1000, 60, idle)).toBe(30);
    expect(draws(new FrameGovernor(), 0, 1000, 120, idle)).toBe(30);
    expect(FRAME_RATES.ambient).toBe(30);
  });

  it('draws at 60 while the player does something and for a moment after, and caps a 120 Hz display at 60', () => {
    const g = new FrameGovernor();
    let n = 0;
    for (let k = 0; k < 60; k++) { const t = k * 1000 / 60; g.poke(t); if (g.draw(t, idle)) n++; }   // a pointer moving
    expect(n).toBe(60);
    const after = draws(g, 1000, 1000, 60, idle);       // the hold, then ambient
    expect(after).toBeGreaterThan(30);
    expect(after).toBeLessThanOrEqual(30 + Math.ceil(LIVE_HOLD_MS * 0.03) + 1);
    const h = new FrameGovernor();
    n = 0;
    for (let k = 0; k < 120; k++) { const t = k * 1000 / 120; h.poke(t); if (h.draw(t, idle)) n++; }
    expect(n).toBe(60);
  });

  it('draws ambient motion at the rate the view needs: 10 for smoke, 1 for a countdown, never above 30', () => {
    expect(draws(new FrameGovernor(), 0, 2000, 60, { ...idle, fps: 10 })).toBe(20);
    expect(draws(new FrameGovernor(), 0, 3000, 60, { ...idle, fps: 1 })).toBe(3);
    expect(draws(new FrameGovernor(), 0, 1000, 60, { ...idle, fps: 60 })).toBe(30);
    expect(draws(new FrameGovernor(), 0, 2000, 120, { ...idle, fps: 10 })).toBe(20);
  });

  it('draws every frame while the camera moves by itself', () => {
    expect(draws(new FrameGovernor(), 0, 1000, 60, { ...idle, moving: true })).toBe(60);
  });

  it('rests at a heartbeat when nothing can move, and draws a change at once', () => {
    const g = new FrameGovernor();
    const rest = { ...idle, fps: 0 };
    expect(draws(g, 0, 2000, 60, rest)).toBe(2 * FRAME_RATES.rest);
    // A tick lands at 2100 ms: drawn on that frame, then rest again.
    const tickAt = 2100;
    let drawnAt = -1, n = 0;
    for (let k = 0; k < 60; k++) {
      const t = 2000 + k * 1000 / 60;
      const changed = t >= tickAt && drawnAt < 0;
      if (g.draw(t, { ...rest, changed })) { n++; if (changed) drawnAt = t; }
    }
    expect(drawnAt).toBeGreaterThanOrEqual(tickAt);
    expect(drawnAt - tickAt).toBeLessThan(17);
    expect(n).toBeLessThanOrEqual(FRAME_RATES.rest + 2);
  });

  it('draws slowly behind a dialog, whatever else goes on', () => {
    const g = new FrameGovernor();
    let n = 0;
    for (let k = 0; k < 60; k++) { const t = k * 1000 / 60; g.poke(t); if (g.draw(t, { moving: true, changed: true, fps: 30, covered: true })) n++; }
    expect(n).toBe(FRAME_RATES.covered);
  });

  it('switched off, draws every frame and updates the HUD every frame', () => {
    const g = new FrameGovernor();
    g.on = false;
    expect(draws(g, 0, 1000, 60, { ...idle, fps: 0, covered: true })).toBe(60);
    expect(g.hud(0, false) && g.hud(1, false)).toBe(true);
  });

  it('lets the loop sleep when nothing is due soon, and never past the next tick or the idle poll', () => {
    const g = new FrameGovernor();
    const rest = { ...idle, fps: 0 };
    expect(g.draw(0, rest)).toBe(true);                  // drawn at 0; the next is the heartbeat, 500 ms on
    expect(g.sleep(0, Infinity)).toBe(IDLE_POLL_MS);     // paused: wake to look round, a few times a second
    expect(g.sleep(0, 70)).toBe(70);                     // a tick is due in 70 ms: wake for it
    expect(g.sleep(0, 20)).toBe(0);                      // due within a frame or two: take the browser's frames
    expect(g.sleep(0, 0)).toBe(0);                       // a tick in hand
    // Ambient motion at 30 a second, or the player doing something: the browser's frames.
    const h = new FrameGovernor();
    expect(h.draw(0, idle)).toBe(true);
    expect(h.sleep(0, Infinity)).toBe(0);
    // Only smoke (10 a second): sleep to the next draw.
    const s = new FrameGovernor();
    expect(s.draw(0, { ...idle, fps: 10 })).toBe(true);
    expect(s.sleep(0, Infinity)).toBe(100);
    expect(s.draw(50, { ...idle, fps: 10 })).toBe(false);
    expect(s.sleep(50, Infinity)).toBe(50);
    // Off: never.
    const off = new FrameGovernor();
    off.on = false;
    off.draw(0, rest);
    expect(off.sleep(0, Infinity)).toBe(0);
    expect(SLEEP_FROM_MS).toBeLessThan(IDLE_POLL_MS);
  });

  it('updates the HUD on a change, while the player does something, and otherwise a few times a second', () => {
    const g = new FrameGovernor();
    expect(g.hud(1000, false)).toBe(true);
    expect(g.hud(1033, false)).toBe(false);
    expect(g.hud(1066, true)).toBe(true);                // the money changed
    expect(g.hud(1100, false)).toBe(false);
    expect(g.hud(1066 + HUD_IDLE_MS, false)).toBe(true);
    g.poke(2000);
    expect(g.hud(2010, false)).toBe(true);
    expect(g.hud(2020, false)).toBe(true);
  });

  // The road traffic on its own layer (render/vehicleLayer.ts): with only cars moving, the map rests and the layer
  // alone is drawn at the cars' rate.
  it('draws the vehicle layer alone at its rate while the map rests, and wakes for it', () => {
    const g = new FrameGovernor(), still: FrameState = { ...idle, fps: 0 };
    let full = 0, cars = 0;
    for (let k = 0; k < 120; k++) {
      const t = k * 1000 / 60;
      g.vehicleRate(20);
      if (g.draw(t, still)) full++;
      else if (g.vehiclesDue(t)) cars++;
    }
    expect(full).toBe(2 * FRAME_RATES.rest);   // the map's heartbeat, 2 s
    expect(full + cars).toBe(40);              // the cars at 20 a second: a full draw draws them too
    // Asleep between car frames, never past the next one.
    const h = new FrameGovernor();
    h.vehicleRate(20); h.draw(0, still);
    expect(h.sleep(1, Infinity)).toBeLessThanOrEqual(50);
    // No cars: no car frames, and the loop sleeps as long as at rest.
    const n = new FrameGovernor();
    n.vehicleRate(0); n.draw(0, still);
    expect(n.vehiclesDue(500)).toBe(false);
    expect(n.sleep(1, Infinity)).toBe(IDLE_POLL_MS);
  });

  it('draws no car frames under a dialog, or with the governor off', () => {
    const g = new FrameGovernor();
    g.vehicleRate(0);   // main.ts passes 0 while covered
    g.draw(0, { ...idle, fps: 0, covered: true });
    expect(g.vehiclesDue(100)).toBe(false);
    const off = new FrameGovernor();
    off.on = false;
    off.vehicleRate(20);
    expect(off.vehiclesDue(100)).toBe(false);
  });
});
