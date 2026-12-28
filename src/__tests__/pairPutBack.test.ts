// A pair of shops whose own art has not loaded shows its two one-tile pictures: both must go back over a freeway behind
// them, though the pair (drawing nothing yet) is put back at the tile of one of them (render/lateDraws.ts).

import { afterEach, describe, it, expect, vi } from 'vitest';

const drawn = vi.hoisted(() => [] as string[]);
vi.mock('../render/clay/ClaySprites', async (real) => ({
  ...(await real<object>()),
  pickClaySprite: () => ({}),
  drawClaySprite: (_c: unknown, _s: unknown, x: number, y: number) => { drawn.push(`${x},${y}`); },
}));
vi.mock('../render/freewayArt', async (real) => ({ ...(await real<object>()), drawFreeway: () => {} }));   // needs a real canvas

import { CanvasRenderer } from '../render/CanvasRenderer';
import { ZONE_C } from '../sim/constants';
import { mergeLot } from '../sim/lots';
import { LINK_S } from '../sim/rail';
import { landWorld } from './pcTestWorld';

const g = globalThis as { __liveStructures?: boolean };
afterEach(() => { delete g.__liveStructures; });

describe('a pair of shops in front of a freeway, its own art not loaded', () => {
  for (const [shape, other] of [['wide', [10, 7]], ['tall', [9, 8]]] as const) it(`${shape}: puts both shops back over it`, () => {
    const w = landWorld(24);
    w.connections = []; w.budget.money = 1_000_000; w.politics.peakPopulation = 1_000_000;
    for (let x = 6; x <= 14; x++) expect(w.layFreeway(x, 5, { kind: 'pair', side: LINK_S })).toBe(true);   // rows 5 and 6
    for (const [x, y] of [[9, 7], other]) w.layers.zone[w.grid.idx(x, y)] = ZONE_C;
    expect(mergeLot(w, 9, 7, true, shape)).toBe(true);
    const ctx = new Proxy({}, {
      get: (_t, k) => (k === 'measureText' ? () => ({ width: 10 }) : k === 'getTransform' ? () => ({ a: 1, d: 1 }) : k === 'canvas' ? { width: 1, height: 1 } : /^create/.test(String(k)) ? () => ({ addColorStop: () => {} }) : () => {}),
      set: () => true,
    }) as CanvasRenderingContext2D;
    const r = new CanvasRenderer({ getContext: () => ctx, width: 384, height: 384 } as unknown as HTMLCanvasElement);
    r.chunks.update = () => {}; r.chunks.draw = () => {};
    g.__liveStructures = true;
    drawn.length = 0;
    r.render(w, { visibleTileBounds: () => ({ x0: 0, y0: 0, x1: 23, y1: 23 }), worldToScreenX: (x: number) => x, worldToScreenY: (y: number) => y, zoom: 1, x: 0, y: 0, viewportW: 384, viewportH: 384 } as never, { now: 1000, bare: true });
    // Once in the lots pass, and once over the freeway.
    for (const [x, y] of [[9, 7], other]) expect(drawn.filter((d) => d === `${x * 16},${y * 16}`)).toHaveLength(2);
  });
});
