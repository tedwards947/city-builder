// The look of a merged lot (sim/lotLook.ts): the sim's view of it matches the drawing's, and a downtown merge takes a
// tall design that doesn't repeat nearby, with the vibe design at most once.

import { describe, it, expect } from 'vitest';
import { BALANCE } from '../data/balance';
import { ZONE_C, ZONE_R } from '../sim/constants';
import { mergeLot } from '../sim/lots';
import { PAIR_TALL, canShowVibe, isTowerLook, pairDesign, towerDesign } from '../sim/lotLook';
import { planBigLot, planPair } from '../render/clay/bigLots';
import { landWorld } from './pcTestWorld';

describe('the sim reads the look as the drawing does', () => {
  it('a 2×2 is a tower exactly when isTowerLook says so, and towerDesign tells its design', () => {
    for (const zone of [ZONE_R, ZONE_C]) {
      const art = new Map<number, string>();
      for (let v = 0; v < 256; v++) {
        const plan = planBigLot(zone, v);
        expect(plan.form === 'tower').toBe(isTowerLook(zone, v));
        if (plan.form !== 'tower') continue;
        const d = towerDesign(zone, v);
        if (!art.has(d)) art.set(d, plan.art);
        expect(plan.art).toBe(art.get(d));
      }
      expect(art.size).toBe(9);   // every design is reached, and none more
    }
  });

  it('pairDesign tells a pair\'s design, and PAIR_TALL are its designs of 5 floors or more', () => {
    for (const shape of ['wide', 'tall'] as const) {
      const floors = new Map<number, number>();
      for (let v = 0; v < 256; v++) floors.set(pairDesign(v), planPair(shape, v).floors);
      expect(floors.size).toBe(4);
      expect([...floors].filter(([, f]) => f >= 5).map(([d]) => d).sort()).toEqual([...PAIR_TALL]);
    }
  });
});

describe('a downtown merge takes a tall look', () => {
  const block = (w: ReturnType<typeof landWorld>, x: number, y: number, zone: number) => {
    for (const [dx, dy] of [[0, 0], [1, 0], [0, 1], [1, 1]]) { w.setZone(x + dx, y + dy, zone); w.layers.devLevel[w.grid.idx(x + dx, y + dy)] = BALANCE.growth.maxLevel; }
  };
  const spots = [[10, 10], [13, 10], [16, 10], [10, 13], [13, 13], [16, 13], [10, 16], [13, 16], [16, 16]];

  it('nine downtown towers side by side: all towers, nine different designs, and at most one that can show the vibe', () => {
    for (const zone of [ZONE_R, ZONE_C]) {
      const w = landWorld(48);
      const designs: number[] = [];
      let vibe = 0;
      for (const [x, y] of spots) {
        block(w, x, y, zone);
        expect(mergeLot(w, x, y, true, 'square', true)).toBe(true);
        const i = w.grid.idx(x, y), v = w.layers.visualVariant[i];
        expect(isTowerLook(zone, v)).toBe(true);
        designs.push(towerDesign(zone, v));
        if (canShowVibe(i, v)) vibe++;
      }
      expect(new Set(designs).size).toBe(9);
      expect(vibe).toBeLessThanOrEqual(1);
    }
  });

  it('a downtown pair of shops takes one of the taller pair designs, and never one that can show a vibe (some are low)', () => {
    // The reason: a vibe's pair design can be low, whatever the everyday one is.
    expect(planPair('tall', 0, 'gritty').floors).toBeLessThan(5);
    expect(planPair('wide', 0, 'communal').floors).toBeLessThan(5);
    for (const shape of ['wide', 'tall'] as const) {
      const w = landWorld(48);
      for (let k = 0; k < 8; k++) {
        const x = 4 + 4 * k, y = 10, tiles = shape === 'wide' ? [[x, y], [x + 1, y]] : [[x, y], [x, y + 1]];
        for (const [tx, ty] of tiles) { w.setZone(tx, ty, ZONE_C); w.layers.devLevel[w.grid.idx(tx, ty)] = BALANCE.growth.maxLevel; }
        w.layers.visualVariant[w.grid.idx(x, y)] = k * 61;
        expect(mergeLot(w, x, y, true, shape, true)).toBe(true);
        const i = w.grid.idx(x, y), v = w.layers.visualVariant[i];
        expect(PAIR_TALL).toContain(pairDesign(v));
        expect(canShowVibe(i, v)).toBe(false);   // so it draws its everyday design, 5 floors or more, in any vibe
        expect(planPair(shape, v).floors).toBeGreaterThanOrEqual(5);
      }
    }
  });

  it('elsewhere the look stays as it was', () => {
    const w = landWorld(32);
    block(w, 10, 10, ZONE_R);
    const i = w.grid.idx(10, 10), before = w.layers.visualVariant[i];
    expect(mergeLot(w, 10, 10, true, 'square')).toBe(true);
    expect(w.layers.visualVariant[i]).toBe(before);
  });
});
