// ChunkCache's options for a second layer over the same world (the standing layer, render/structurePainter.ts):
// dirty marks fed in from outside, a budget for content repaints, a memory cap that drops the least recently seen
// off-screen chunks, and dropping off-screen chunks when the zoom settles at a new size.

import { describe, it, expect, beforeAll, afterAll } from 'vitest';
import { World } from '../sim/World';
import { ChunkCache, type ChunkPainter } from '../render/ChunkCache';
import { CHUNK_SIZE } from '../sim/Grid';

const g = globalThis as Record<string, unknown>;
let hadDocument = false;
beforeAll(() => {
  hadDocument = 'document' in g;
  // Canvases that only remember their size.
  if (!hadDocument) g.document = { createElement: () => ({ width: 300, height: 150, getContext: () => ({}) }) };
});
afterAll(() => { if (!hadDocument) delete g.document; });

function setup(opts: ConstructorParameters<typeof ChunkCache>[1]) {
  const world = new World(128, 128, 1);
  const sig = new Map<string, number>();
  const painted: string[] = [];
  const painter: ChunkPainter = {
    signature: (_w, cx, cy) => sig.get(`${cx},${cy}`) ?? 0,
    paint: (_c, _w, cx, cy) => { painted.push(`${cx},${cy}`); },
  };
  const cache = new ChunkCache(painter, opts);
  let now = 0;
  /** One frame showing chunks (cx0..cx1, cy0..cy1) at `zoom`; returns the chunks painted. */
  const frame = (cx0: number, cy0: number, cx1: number, cy1: number, zoom = 1) => {
    painted.length = 0;
    now += 1000;
    cache.update(world, { x0: cx0 * CHUNK_SIZE, y0: cy0 * CHUNK_SIZE, x1: cx1 * CHUNK_SIZE + CHUNK_SIZE - 1, y1: cy1 * CHUNK_SIZE + CHUNK_SIZE - 1 }, zoom, now);
    return [...painted];
  };
  return { world, cache, sig, frame };
}

describe('ChunkCache options', () => {
  it('takes dirty marks from markStale, not from the grid, with externalDirty', () => {
    const { world, cache, sig, frame } = setup({ externalDirty: true });
    expect(frame(0, 0, 1, 0).length).toBe(2);
    sig.set('0,0', 5);
    world.grid.markAllDirty();
    expect(frame(0, 0, 1, 0)).toEqual([]);          // the grid's marks are someone else's
    expect(world.grid.dirtyChunks.size).toBeGreaterThan(0);
    cache.markStale(0);
    expect(frame(0, 0, 1, 0)).toEqual(['0,0']);
  });

  it('repaints at most contentBudget changed chunks a frame, the rest on later frames', () => {
    const { cache, sig, frame } = setup({ externalDirty: true, contentBudget: 2 });
    expect(frame(0, 0, 3, 0).length).toBe(4);
    for (let cx = 0; cx < 4; cx++) { sig.set(`${cx},0`, 9); cache.markStale(cx); }
    expect(frame(0, 0, 3, 0).length).toBe(2);
    expect(frame(0, 0, 3, 0).length).toBe(2);
    expect(frame(0, 0, 3, 0)).toEqual([]);
  });

  it('keeps under its memory cap by dropping the chunks seen longest ago, never one on screen', () => {
    // A chunk at zoom 1 is (16 × 16 + 1)² px × 4 bytes ≈ 264 kB; cap at three of them.
    const chunk = (CHUNK_SIZE * 16 + 1) ** 2 * 4;
    const { cache, frame } = setup({ capBytes: chunk * 3 });
    frame(0, 0, 0, 0); frame(1, 0, 1, 0); frame(2, 0, 2, 0); frame(3, 0, 3, 0);
    expect(cache.bytes).toBeLessThanOrEqual(chunk * 3);
    expect(cache.hasPicture(0)).toBe(false);          // seen first: dropped
    expect(cache.hasPicture(3)).toBe(true);
    frame(0, 0, 5, 0);                                 // six on screen: all kept, over the cap for now
    for (let id = 0; id < 6; id++) expect(cache.hasPicture(id)).toBe(true);
    expect(cache.peakBytes).toBeGreaterThanOrEqual(chunk * 6);
  });

  it('drops the off-screen chunks when the zoom settles at a new size, with evictOnZoom', () => {
    const { cache, frame } = setup({ evictOnZoom: true });
    frame(0, 0, 3, 0);
    frame(0, 0, 0, 0);                                 // pan back to one chunk: the others stay
    expect(cache.hasPicture(3)).toBe(true);
    frame(0, 0, 0, 0, 0.5);                            // a new zoom...
    expect(cache.hasPicture(3)).toBe(true);
    frame(0, 0, 0, 0, 0.5);                            // ...that has held still
    expect(cache.hasPicture(0)).toBe(true);
    expect(cache.hasPicture(3)).toBe(false);
  });
});
