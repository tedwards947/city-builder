// How often the game draws (frameGovernor.ts): 60 a second while the player does something, 30 for ambient
// motion, a heartbeat when nothing can move, and at once when the city changes.

import { describe, it, expect } from 'vitest';
import { FrameGovernor, FRAME_RATES, LIVE_HOLD_MS, HUD_IDLE_MS, type FrameState } from '../frameGovernor';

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
});
