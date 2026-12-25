// No trip is lost on the way: every trip a market puts on the road reaches a door. (Trips that never set out are
// counted apart, in the field's `stranded`.) 2026-12-25: with the bucket queue the sweep handed part of a stream to
// a tile whose turn had passed, and 1–12% of a market's trips never arrived.
import { describe, it, expect } from 'vitest';
import { Scheduler } from '../sim/Scheduler';
import { createSystems } from '../sim/createSystems';
import { buildLivingCity } from './fixtures/testCity';

describe('the traffic sweep', () => {
  it('brings every trip that sets out to a door, in every market', () => {
    const { world } = buildLivingCity();
    const scheduler = new Scheduler(world, createSystems().systems);
    for (let k = 0; k < 60; k++) scheduler.tick();
    let busy = 0;
    for (const m of world.traffic!.markets) {
      const f = m.field;
      if (!(f.demand > 0)) continue;
      busy++;
      let arrived = 0;
      for (let i = 0; i < f.doorLoad.length; i++) arrived += f.doorLoad[i];
      // Float32 sums over thousands of tiles: a thousandth of the trips is rounding, a lost stream is far more.
      expect(Math.abs(arrived - f.demand), `${m.def.key}: ${f.demand} set out, ${arrived} arrived`).toBeLessThan(f.demand * 1e-3 + 0.01);
      expect(f.stranded).toBeGreaterThanOrEqual(0);
    }
    expect(busy).toBeGreaterThanOrEqual(3);
  }, 120_000);
});
