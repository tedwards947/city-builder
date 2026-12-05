// The freeway art (render/freewayArt.ts) draws from the freeway layer and the piece list alone: nothing without a
// freeway, the demo run with its corner, every piece at every rotation, nothing out of view, and no images.

import { describe, it, expect, beforeAll } from 'vitest';
import { landWorld } from './pcTestWorld';
import { layTestFreeway } from '../sim/freewayDemo';
import { drawFreeway, DECK_M, FREEWAY_LIFT } from '../render/freewayArt';
import { hasFreeway, freewayLinks } from '../sim/freeway';

/** A canvas context that only counts what is drawn. */
function recorder() {
  const calls: string[] = [];
  const grad = { addColorStop() { /* none */ } };
  const ctx = new Proxy({} as Record<string, unknown>, {
    get: (_t, k: string) => k === 'createLinearGradient' ? () => grad : (..._a: unknown[]) => { calls.push(k); },
    set: () => true,
  });
  return { ctx: ctx as unknown as CanvasRenderingContext2D, calls };
}

beforeAll(() => {
  // Node has no Path2D; the art only builds paths and hands them to fill/stroke.
  if (!('Path2D' in globalThis)) (globalThis as Record<string, unknown>).Path2D = class { moveTo() {} lineTo() {} arc() {} rect() {} closePath() {} };
});

describe('freeway art', () => {
  it('stands the deck 9 m up, in the house metre (0.04 tile a metre)', () => {
    expect(DECK_M).toBe(9);
    expect(FREEWAY_LIFT).toBeCloseTo(0.36);
  });

  it('draws nothing when the city has no freeway', () => {
    const w = landWorld(64);
    const { ctx, calls } = recorder();
    drawFreeway(ctx, w, 0, 0, 24, 0, 0, 63, 63);
    expect(calls).toEqual([]);
  });

  it('draws the demo run with its corner, joined end to end', () => {
    const w = landWorld(64);
    expect(layTestFreeway(w, 30, 20)).toBe(10 + 1 + 10);
    expect(hasFreeway(w, w.grid.idx(25, 20))).toBe(true);
    expect(freewayLinks(w, w.grid.idx(25, 20)) & 2).toBe(2);
    const { ctx, calls } = recorder();
    drawFreeway(ctx, w, 0, 0, 24, 0, 0, 63, 63);
    expect(calls.filter((c) => c === 'fill' || c === 'fillRect').length).toBeGreaterThan(40);
    expect(calls).not.toContain('drawImage');
  });

  it('skips the detail when zoomed far out, and draws nothing out of view', () => {
    const w = landWorld(64);
    layTestFreeway(w, 30, 20);
    const near = recorder(), far = recorder(), off = recorder();
    drawFreeway(near.ctx, w, 0, 0, 24, 0, 0, 63, 63);
    drawFreeway(far.ctx, w, 0, 0, 4, 0, 0, 63, 63);
    drawFreeway(off.ctx, w, 0, 0, 24, 0, 0, 5, 5);
    expect(far.calls.length).toBeLessThan(near.calls.length);
    expect(off.calls).toEqual([]);
  });

  it('draws every piece at every rotation, with no images', () => {
    for (const kind of [34, 35, 36, 37]) for (let rot = 0; rot < 4; rot++) {
      if (kind === 37 && rot > 0) continue;   // the cloverleaf is never turned
      const w = landWorld(64);
      expect(w.placeBuilding(30, 30, kind, rot), `place ${kind} rot ${rot}`).toBe(true);
      const { ctx, calls } = recorder();
      drawFreeway(ctx, w, 0, 0, 24, 0, 0, 63, 63);
      expect(calls.filter((c) => c === 'fill' || c === 'fillRect').length, `kind ${kind} rot ${rot}`).toBeGreaterThan(2);
      expect(calls).not.toContain('drawImage');
      const off = recorder();
      drawFreeway(off.ctx, w, 0, 0, 24, 0, 0, 5, 5);
      expect(off.calls).toEqual([]);
    }
  });
});

describe('freeway traffic', () => {
  it('draws cars on a busy freeway, none without traffic data or when zoomed far out', async () => {
    const { makeTrafficData, freewayNode, freewayCapacity } = await import('../sim/TrafficData');
    const { isFreewayLead } = await import('../sim/freeway');
    const w = landWorld(64);
    layTestFreeway(w, 30, 20);
    const none = recorder();
    drawFreeway(none.ctx, w, 0, 0, 24, 0, 0, 63, 63, 1000);
    expect(none.calls).not.toContain('roundRect');
    const td = makeTrafficData(64 * 64);
    for (let i = 0; i < 64 * 64; i++) if (isFreewayLead(w, i)) td.jobs.volume[freewayNode(td, i)] = freewayCapacity() * 0.6;
    w.traffic = td;
    const busy = recorder(), far = recorder();
    drawFreeway(busy.ctx, w, 0, 0, 24, 0, 0, 63, 63, 1000);
    drawFreeway(far.ctx, w, 0, 0, 8, 0, 0, 63, 63, 1000);
    expect(busy.calls.filter((c) => c === 'roundRect').length).toBeGreaterThan(50);
    expect(far.calls).not.toContain('roundRect');
  });
});
