// Waterfront land value prototype (sim/waterfront.ts): homes and shops near water of a real body; off changes nothing.
import { describe, it, expect, beforeEach, afterEach } from 'vitest';
import { BALANCE } from '../data/balance';
import { freshWorld } from '../balance/world';
import { waterDistance, waterfrontLandValue, waterDistanceIfOn, waterShare, shoreScans } from '../sim/waterfront';
import { waterfrontText } from '../ui/roadFeelInfo';
import { LandValueSystem } from '../sim/systems/LandValueSystem';
import { ZONE_R, ZONE_C, ZONE_I, TERRAIN_WATER } from '../sim/constants';
import type { World } from '../sim/World';

const WF = BALANCE.waterfront as { enabled: boolean };
const water = (w: World, x0: number, y0: number, x1: number, y1: number) => {
  for (let y = y0; y <= y1; y++) for (let x = x0; x <= x1; x++) w.layers.terrain[w.grid.idx(x, y)] = TERRAIN_WATER;
};

describe('waterfront', () => {
  let w: World;
  beforeEach(() => { WF.enabled = true; w = freshWorld(64, 1); });
  afterEach(() => { WF.enabled = false; });

  // ENGINEER 3, 2026-12-08 (docs/SCALE_LAB.md): every tile's lookup used to scan the whole map to check the cache:
  // 1.6–1.9 s a land value pass at 250k–1M residents, +30 ms on golden-1. A pass now scans it a fixed number of times.
  it('a land value pass scans the map a fixed number of times, however many homes are near water, with the same values', () => {
    water(w, 10, 10, 50, 13);                                            // a long lake
    for (let x = 8; x <= 52; x++) for (const y of [7, 8, 9, 14, 15, 16]) w.setZone(x, y, x % 3 ? ZONE_R : ZONE_C);
    const lvs = new LandValueSystem();
    lvs.update(w);                                                       // the first, whole-map run
    const before = shoreScans;
    w.tick += BALANCE.growth.tickInterval;
    lvs.update(w);
    expect(shoreScans - before).toBeLessThanOrEqual(2);                 // the distances and the shares, once each
    // The same values whether the shares are passed in or looked up tile by tile.
    const d = waterDistance(w), shares = waterShare(w);
    for (let x = 8; x <= 52; x++) for (const y of [7, 8, 9, 14, 15, 16]) {
      const i = w.grid.idx(x, y);
      expect(waterfrontLandValue(w, d, i, shares)).toBe(waterfrontLandValue(w, d, i));
    }
  });

  it('homes and shops get bonus[d − 1] by distance to a lake (diagonals count as beside it); industry gets nothing', () => {
    water(w, 15, 20, 24, 25);   // a 60-tile lake: the full bonus
    for (const [x, y, z] of [[25, 21, ZONE_R], [26, 21, ZONE_C], [27, 21, ZONE_R], [28, 21, ZONE_R], [25, 26, ZONE_R], [25, 22, ZONE_I]] as const) w.setZone(x, y, z);
    const d = waterDistance(w), b = BALANCE.waterfront.bonus, view = BALANCE.waterfront.view * BALANCE.landValue.neighborBonus;
    const at = (x: number, y: number) => waterfrontLandValue(w, d, w.grid.idx(x, y));
    expect(at(25, 21)).toBe(b[0] + 3 * view);   // on the shore: three water tiles beside it count as neighbours
    expect(at(26, 21)).toBe(b[1]);
    expect(at(27, 21)).toBe(b[2]);
    expect(at(28, 21)).toBe(0);
    expect(at(25, 26)).toBe(b[0] + view);   // diagonal to the lake's corner: one water tile beside it
    expect(at(25, 22)).toBe(0);      // industry
  });

  it('a pond smaller than minBody does nothing; a small body gives size / fullBody; joined to big water it gives all; canals do not add up', () => {
    const { minBody: n, fullBody: full, bonus } = BALANCE.waterfront;
    const shore = bonus[0] + 3 * BALANCE.waterfront.view * BALANCE.landValue.neighborBonus;   // three water tiles beside it (the most that count)
    water(w, 10, 10, 10, 10 + n - 2);   // one tile short
    w.setZone(11, 12, ZONE_R);
    const at = () => waterfrontLandValue(w, waterDistance(w), w.grid.idx(11, 12));
    expect(at()).toBe(0);
    water(w, 10, 10 + n - 1, 10, 10 + n - 1);   // now minBody long: a standalone canal
    expect(at()).toBeCloseTo(shore * n / full);
    water(w, 12, 10, 12, 10 + n - 1);   // a second canal on the other side: the nearest body counts, never both, and the view is capped
    expect(at()).toBeCloseTo(shore * n / full);
    water(w, 0, 10 + n, 40, 10 + n + 1);   // a river the first canal now joins
    expect(waterShare(w)[w.grid.idx(11, 12)]).toBe(1);
    expect(at()).toBe(shore);
  });

  it('shows in Inspect while on; off: no layer, no row, and land value exactly as before', () => {
    water(w, 15, 20, 24, 25);
    w.setZone(26, 21, ZONE_R);
    expect(waterfrontText(w, 26, 21)).toBe(`Waterfront: +${BALANCE.waterfront.bonus[1]} land value (water 2 tiles away)`);
    WF.enabled = false;
    expect(waterDistanceIfOn(w)).toBeNull();
    expect(waterfrontText(w, 26, 21)).toBe('');
    const run = (on: boolean) => {
      WF.enabled = on;
      const x = freshWorld(64, 1);
      water(x, 15, 20, 24, 25);
      for (let k = 0; k < 6; k++) x.setZone(25 + k, 21, ZONE_R);
      new LandValueSystem().update(x);
      return Array.from(x.layers.landValue);
    };
    const off1 = run(false), on = run(true), off2 = run(false);
    expect(off2).toEqual(off1);
    expect(on).not.toEqual(off1);
  });
});
