// The freeway placeholder art draws from the freeway layer alone, draws nothing without one, and the debug
// demo lays a joined run with a corner.

import { describe, it, expect } from 'vitest';
import { landWorld } from './pcTestWorld';
import { layTestFreeway } from '../sim/freewayDemo';
import { drawFreewayPlaceholder } from '../render/freewayPlaceholder';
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

describe('freeway placeholder art', () => {
  it('draws nothing when the city has no freeway', () => {
    const w = landWorld(64);
    const { ctx, calls } = recorder();
    drawFreewayPlaceholder(ctx, w, 0, 0, 24, 0, 0, 63, 63);
    expect(calls).toEqual([]);
  });

  it('the demo lays a run with a corner, joined end to end, and the art draws it', () => {
    const w = landWorld(64);
    const laid = layTestFreeway(w, 30, 20);
    expect(laid).toBe(10 + 1 + 10);
    expect(hasFreeway(w, w.grid.idx(25, 20))).toBe(true);
    expect(freewayLinks(w, w.grid.idx(25, 20)) & 2).toBe(2);   // joined east, towards the corner
    const { ctx, calls } = recorder();
    drawFreewayPlaceholder(ctx, w, 0, 0, 24, 0, 0, 63, 63);
    expect(calls.filter((c) => c === 'fillRect').length).toBeGreaterThan(40);
    expect(calls).not.toContain('drawImage');   // code only, no images
  });

  it('skips the detail when zoomed far out, and only draws tiles in view', () => {
    const w = landWorld(64);
    layTestFreeway(w, 30, 20);
    const near = recorder(), far = recorder(), off = recorder();
    drawFreewayPlaceholder(near.ctx, w, 0, 0, 24, 0, 0, 63, 63);
    drawFreewayPlaceholder(far.ctx, w, 0, 0, 4, 0, 0, 63, 63);
    drawFreewayPlaceholder(off.ctx, w, 0, 0, 24, 0, 0, 5, 5);
    expect(far.calls.length).toBeLessThan(near.calls.length);
    expect(off.calls).toEqual([]);
  });

  it('draws a ramp and a trumpet at every rotation, from the building list, with no images', () => {
    for (const kind of [34, 35, 36, 37]) for (let rot = 0; rot < 4; rot++) {
      if (kind === 37 && rot > 0) continue;   // the cloverleaf is never turned
      const w = landWorld(64);
      expect(w.placeBuilding(30, 30, kind, rot), `place ${kind} rot ${rot}`).toBe(true);
      const { ctx, calls } = recorder();
      drawFreewayPlaceholder(ctx, w, 0, 0, 24, 0, 0, 63, 63);
      expect(calls.filter((c) => c === 'fill' || c === 'fillRect').length, `kind ${kind} rot ${rot}`).toBeGreaterThan(3);
      expect(calls).not.toContain('drawImage');
      const off = recorder();
      drawFreewayPlaceholder(off.ctx, w, 0, 0, 24, 0, 0, 5, 5);   // out of view: nothing
      expect(off.calls.filter((c) => c.startsWith('fill'))).toEqual([]);
    }
  });
});
