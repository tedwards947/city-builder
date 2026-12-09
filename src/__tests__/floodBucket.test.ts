// The flood's bucket queue (TransitSystem.floodQueue = 'bucket', the default; 'heap' is the old binary heap). The same flood made with the heap and
// with the buckets gives the same travel time to every node, to the bit; only which of two equal ways is kept
// and the listing order of near-equal nodes may differ, and every parent is still listed before its children.

import { describe, it, expect, afterEach } from 'vitest';
import type { World } from '../sim/World';
import { TransitSystem } from '../sim/systems/TransitSystem';
import { makeTrafficField, type TrafficField } from '../sim/TrafficData';
import { ZONE_R, ZONE_C, ZONE_I } from '../sim/constants';
import { buildLivingCity } from './fixtures/testCity';

const shipped = { queue: TransitSystem.floodQueue, buckets: TransitSystem.floodBuckets, pops: TransitSystem.floodPopsAStep };
afterEach(() => { TransitSystem.floodQueue = shipped.queue; TransitSystem.floodBuckets = shipped.buckets; TransitSystem.floodPopsAStep = shipped.pops; });

type Inner = {
  _flood(world: World, zoneType: number, field: TrafficField, capPerLevel: number): void;
  _n: number; _bCount: number; _heapSize: number;
};

/** A city with a traffic pass behind it (so its roads carry congestion and unequal costs), and its system. */
function city(): { w: World; sys: Inner; field: () => TrafficField } {
  const w = buildLivingCity().world;
  const t = new TransitSystem();
  for (let k = 0; k < 8; k++) { w.tick = k; w.pinIndex(); t.update(w); w.unpinIndex(); }
  w.pinIndex();
  const sys = t as unknown as Inner;
  const nodes = w.traffic!.toR.dist.length;
  return { w, sys, field: () => { const f = makeTrafficField(nodes); f.dist.fill(Infinity); return f; } };
}

/** Every listed node leads by `parent` to a door, each parent listed before its child, the time never rising toward the door. */
function sound(f: TrafficField): boolean {
  const at = new Map<number, number>();
  for (let q = 0; q < f.count; q++) at.set(f.order[q], q);
  if (at.size !== f.count) return false;               // a node listed twice
  for (let q = 0; q < f.count; q++) {
    const node = f.order[q], p = f.parent[node];
    if (!(f.dist[node] < Infinity)) return false;
    if (p < 0) { if (!(f.doorCap[node] > 0)) return false; continue; }
    const pq = at.get(p);
    if (pq === undefined || pq >= q) return false;
    if (!(f.dist[p] <= f.dist[node])) return false;
  }
  return true;
}

describe('the flood bucket queue', { timeout: 120_000 }, () => {
  it('is the default', () => {
    expect(shipped.queue).toBe('bucket');
  });

  for (const [name, buckets, pops] of [['all in buckets', 1 << 16, 4096], ['most keys past the last bucket, on the heap', 24, 4096], ['paused every 40 nodes', 1 << 16, 40]] as const) {
    it(`gives the heap's travel times to the bit: ${name}`, () => {
      const { w, sys, field } = city();
      TransitSystem.floodPopsAStep = pops;
      let bucketed = 0, heaped = 0;
      for (const zone of [ZONE_R, ZONE_C, ZONE_I]) {
        TransitSystem.floodQueue = 'heap';
        const a = field();
        sys._flood(w, zone, a, 1);
        TransitSystem.floodQueue = 'bucket';
        TransitSystem.floodBuckets = buckets;
        const b = field();
        sys._flood(w, zone, b, 1);
        bucketed += sys._bCount;
        expect(a.count).toBeGreaterThan(50);
        expect(b.count).toBe(a.count);
        expect(sound(a)).toBe(true);
        expect(sound(b)).toBe(true);
        let differ = 0;
        for (let i = 0; i < a.dist.length; i++) if (a.dist[i] !== b.dist[i]) differ++;
        expect(differ).toBe(0);
        expect([...b.order.subarray(0, b.count)].sort((x, y) => x - y)).toEqual([...a.order.subarray(0, a.count)].sort((x, y) => x - y));
        heaped += a.count;
      }
      expect(bucketed).toBeGreaterThan(buckets > 100 ? heaped : 0);   // the buckets were used (every node at least once when all fit)
      w.unpinIndex();
    });
  }

  it('a city runs on it: every market map is sound after passes with edits', () => {
    TransitSystem.floodQueue = 'bucket';
    const w = buildLivingCity().world;
    const t = new TransitSystem();
    for (let k = 0; k <= 16; k++) {
      w.tick = k;
      if (k === 5) { const i = w.index.roads[w.index.roadCount >> 1]; w.clearTile(i % w.grid.width, (i / w.grid.width) | 0); }
      w.pinIndex(); t.update(w); w.unpinIndex();
    }
    let checked = 0;
    for (const m of w.traffic!.markets) if (m.field.count > 0) { expect(sound(m.field), m.def.key).toBe(true); checked++; }
    expect(checked).toBeGreaterThan(1);
    expect(w.traffic!.markets.some((m) => m.field.demand > 0)).toBe(true);
  });
});
