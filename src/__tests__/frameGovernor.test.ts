// How often the game draws (frameGovernor.ts): 60 a second while the player does something, 30 for ambient
// motion, a heartbeat when nothing can move, and at once when the city changes.

import { describe, it, expect } from 'vitest';
import { FrameGovernor, FRAME_RATES, LIVE_HOLD_MS, HUD_IDLE_MS, HUD_PAN_MS, IDLE_POLL_MS, SLEEP_FROM_MS, STILL_AFTER_MS, STILL_POLL_MS, type FrameState } from '../frameGovernor';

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

  it('a stopped game at rest keeps its heartbeat a moment, then sleeps: no draws, a look round a second', () => {
    const g = new FrameGovernor();
    const still: FrameState = { moving: false, changed: false, fps: 0, covered: false, still: true };
    expect(g.draw(0, still)).toBe(true);                             // the first frame is always drawn
    expect(draws(g, 16, STILL_AFTER_MS - 32, 60, still)).toBe(Math.floor(STILL_AFTER_MS / 1000 * FRAME_RATES.rest) - 1);   // the heartbeat, for now
    expect(g.sleep(STILL_AFTER_MS - 100, Infinity)).toBeLessThanOrEqual(IDLE_POLL_MS);
    expect(draws(g, STILL_AFTER_MS, 10_000, 60, still)).toBe(0);     // asleep
    expect(g.sleep(STILL_AFTER_MS + 10_000, Infinity)).toBe(STILL_POLL_MS);
    // A change (an edit, a city loaded) is drawn on the first call that sees it, and the heartbeat is back for a while.
    const t = STILL_AFTER_MS + 11_000;
    expect(g.draw(t, { ...still, changed: true })).toBe(true);
    expect(g.sleep(t, Infinity)).toBeLessThanOrEqual(IDLE_POLL_MS);
    expect(draws(g, t + 16, STILL_AFTER_MS - 32, 60, still)).toBeGreaterThan(0);
    expect(draws(g, t + STILL_AFTER_MS + 16, 5000, 60, still)).toBe(0);
    // So does the player: a pointer move draws at once.
    const u = t + 20_000;
    g.poke(u);
    expect(g.draw(u, still)).toBe(true);
    // Never asleep while anything goes by the clock: the clock running, ambient motion, a dialog up.
    expect(draws(new FrameGovernor(), 0, 10_000, 60, { ...still, still: false })).toBe(10 * FRAME_RATES.rest);
    expect(draws(new FrameGovernor(), 0, 10_000, 60, { ...still, fps: 1 })).toBe(10);
    expect(draws(new FrameGovernor(), 0, 10_000, 60, { ...still, covered: true })).toBe(10 * FRAME_RATES.covered);
    // Off: every frame, as ever.
    const off = new FrameGovernor();
    off.on = false;
    expect(draws(off, 0, 5000, 60, still)).toBe(300);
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

  it('in a pan, updates the HUD a few times a second, though the pointer keeps it live', () => {
    const g = new FrameGovernor();
    let n = 0;
    for (let k = 0; k < 120; k++) { const t = 1000 + k * 1000 / 60; g.poke(t); if (g.hud(t, false, true)) n++; }   // two seconds of dragging
    expect(n).toBeGreaterThanOrEqual(2000 / HUD_PAN_MS - 1);
    expect(n).toBeLessThanOrEqual(2000 / HUD_PAN_MS + 1);
    expect(g.hud(3001, false, false)).toBe(true);        // the camera held still: at once, not at the next quarter second
  });

  it('in a pan, still updates the HUD at once for a change or a press', () => {
    const g = new FrameGovernor();
    g.hud(1000, false, true);
    expect(g.hud(1016, false, true)).toBe(false);
    expect(g.hud(1033, true, true)).toBe(true);          // the money changed
    expect(g.hud(1050, false, true)).toBe(false);
    g.act(1060);                                         // a click or a key
    expect(g.hud(1066, false, true)).toBe(true);
    expect(g.hud(1083, false, true)).toBe(true);
    expect(g.hud(1060 + LIVE_HOLD_MS, false, true)).toBe(true);   // a quarter second since the last one at 1083
    expect(g.hud(1060 + LIVE_HOLD_MS + 16, false, true)).toBe(false);
  });

  it('with ?fps=60, updates the HUD on every frame, panning or not', () => {
    const g = new FrameGovernor();
    g.on = false;
    expect(g.hud(1000, false, true) && g.hud(1001, false, true)).toBe(true);
  });
});
