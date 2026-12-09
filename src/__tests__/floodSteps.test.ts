// A flood in steps (TransitSystem._floodSteps): it pauses inside one flood, a reader never sees a half-made
// map while it is paused, and the traffic comes out as from floods run whole.

import { describe, it, expect, afterEach } from 'vitest';
import type { World } from '../sim/World';
import { TransitSystem } from '../sim/systems/TransitSystem';
import { ROAD_NONE } from '../sim/constants';
import { buildLivingCity } from './fixtures/testCity';

const shipped = TransitSystem.floodPopsAStep;
afterEach(() => { TransitSystem.floodPopsAStep = shipped; });

function hash(a: ArrayBufferView): string {
  const bytes = new Uint8Array(a.buffer, a.byteOffset, a.byteLength);
  let h = 0x811c9dc5 | 0;
  for (let i = 0; i < bytes.length; i++) { h = Math.imul(h ^ bytes[i], 0x01000193); }
  return (h >>> 0).toString(16);
}

/** What a pass leaves, for comparing two runs: every market's ways and traffic, and the layers traffic writes. */
function left(w: World): string {
  const t = w.traffic!;
  const parts: string[] = [hash(w.layers.congestion), hash(w.layers.accessibility)];
  for (const m of t.markets) parts.push(m.def.key, hash(m.volume), hash(m.field.dist), String(m.field.count), String(m.field.demand), String(m.field.stranded));
  for (const f of [t.toR, t.toShops, t.toJobs, t.toCustomers, t.toWorkers]) parts.push(hash(f.dist), String(f.count));
  return parts.join('|');
}

/** Whether a field is a whole map: every road it reaches leads, by `parent`, to a door, with the travel time falling all the way. */
function whole(w: World, field: { dist: Float32Array; parent: Int32Array; order: Int32Array; count: number; doorCap: Float32Array; handicapped: boolean }): boolean {
  const rc = w.layers.roadClass;
  for (let q = 0; q < field.count; q++) {
    const start = field.order[q];
    if (!(field.dist[start] < Infinity)) return false;
    let node = start, steps = 0;
    while (field.parent[node] >= 0) {
      const next = field.parent[node];
      if (!(field.dist[next] <= field.dist[node])) return false;
      node = next;
      if (++steps > field.count) return false;
    }
    if (!(field.doorCap[node] > 0)) return false;       // it ends at a door
    if (node < rc.length && rc[node] === ROAD_NONE) return false;
  }
  return true;
}

describe('a flood in steps', { timeout: 120_000 }, () => {
  it('pauses inside a flood; at every pause each market holds a whole map; the pass ends as one run whole', () => {
    // Whole floods.
    const a = buildLivingCity().world;
    const once = new TransitSystem();
    a.tick = 0; a.pinIndex(); once.update(a); a.unpinIndex();

    // A city whose floods fit in one step never makes the spare arrays.
    expect((once as unknown as { _spare: unknown })._spare).toBe(null);

    // The same pass, a few nodes a step.
    TransitSystem.floodPopsAStep = 40;
    const b = buildLivingCity().world;
    const sys = new TransitSystem();
    b.tick = 0; b.pinIndex();
    const steps = sys.steps(b);
    let pauses = 0, midFlood = 0, checked = 0;
    const heap = sys as unknown as { _heapSize: number; _bLive: number };   // the flood's queue: the buckets, and the heap past them
    for (let r = steps.next(); !r.done; r = steps.next()) {
      pauses++;
      if (heap._heapSize > 0 || heap._bLive > 0) {
        midFlood++;                                      // paused with a flood part done
        const t = (sys as unknown as { _data: NonNullable<World['traffic']> })._data;   // (not published to world.traffic until the first pass ends)
        for (const m of t.markets) { if (m.field.count > 0) { expect(whole(b, m.field), m.def.key).toBe(true); checked++; } }
      }
    }
    b.unpinIndex();
    expect(midFlood).toBeGreaterThan(20);
    expect(checked).toBeGreaterThan(20);
    expect(pauses).toBeGreaterThan(midFlood);
    expect((sys as unknown as { _spare: unknown })._spare).not.toBe(null);
    expect(left(b)).toBe(left(a));

    // And the next passes, with the spare arrays having been through every field.
    for (const [w, s] of [[a, once], [b, sys]] as const) {
      for (let k = 1; k <= 16; k++) { w.tick = k; if (k === 5) { const i = w.index.roads[w.index.roadCount >> 1]; w.clearTile(i % w.grid.width, (i / w.grid.width) | 0); } w.pinIndex(); s.update(w); w.unpinIndex(); }
    }
    expect(left(b)).toBe(left(a));
  });
});
