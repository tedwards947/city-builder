// Land value and services in steps (System.steps): they pause many times in a pass, and leave exactly what a
// pass run whole leaves.

import { describe, it, expect, afterEach } from 'vitest';
import type { World } from '../sim/World';
import { LandValueSystem } from '../sim/systems/LandValueSystem';
import { ServiceSystem } from '../sim/systems/ServiceSystem';
import { BALANCE } from '../data/balance';
import { buildLivingCity } from './fixtures/testCity';

const shipped = [LandValueSystem.tilesAStep, LandValueSystem.scatterTilesAStep];
afterEach(() => { [LandValueSystem.tilesAStep, LandValueSystem.scatterTilesAStep] = shipped; });

function hash(a: ArrayBufferView): string {
  const bytes = new Uint8Array(a.buffer, a.byteOffset, a.byteLength);
  let h = 0x811c9dc5 | 0;
  for (let i = 0; i < bytes.length; i++) { h = Math.imul(h ^ bytes[i], 0x01000193); }
  return (h >>> 0).toString(16);
}

function left(w: World): string {
  const L = w.layers, s = w.stats;
  return [hash(L.landValue), hash(L.services), hash(L.police), hash(L.fireStation), hash(L.school), hash(L.hospital),
    s.avgLandValue, s.rDemand, s.cDemand, s.iDemand, s.servicesCoveredZones].join('|');
}

/** Run a system's pass by its steps, counting the pauses. */
function stepped(sys: { steps(w: World): Generator<unknown, void, void> }, w: World): number {
  let pauses = 0;
  const steps = sys.steps(w);
  for (let r = steps.next(); !r.done; r = steps.next()) pauses++;
  return pauses;
}

describe('land value and services in steps', { timeout: 120_000 }, () => {
  it('pause inside their passes, and leave what passes run whole leave', () => {
    const a = buildLivingCity().world, b = buildLivingCity().world;
    const lvA = new LandValueSystem(), lvB = new LandValueSystem();
    const svA = new ServiceSystem(), svB = new ServiceSystem();
    LandValueSystem.tilesAStep = 512;
    LandValueSystem.scatterTilesAStep = 128;
    let lvPauses = 0, svPauses = 0;
    const every = BALANCE.growth.tickInterval;
    for (let k = 0; k < 6 * every; k++) {
      for (const w of [a, b]) {
        w.tick = k;
        if (k === 2 * every + 1) {                       // roads change between passes: a new walk, other land value
          const i = w.index.roads[w.index.roadCount >> 1];
          w.clearTile(i % w.grid.width, (i / w.grid.width) | 0);
        }
        w.pinIndex();
        if (w === a) { svA.update(w); lvA.update(w); }
        else { svPauses += stepped(svB, w); lvPauses += stepped(lvB, w); }
        w.unpinIndex();
      }
      expect(left(b), `tick ${k}`).toBe(left(a));
    }
    expect(lvPauses).toBeGreaterThan(6 * 20);            // many bands a pass
    expect(svPauses).toBeGreaterThan(6 * every);         // at least one every tick, more on a walk or a seating
  });
});
