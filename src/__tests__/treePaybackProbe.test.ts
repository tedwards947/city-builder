// The Balance Lab's land.treePayback probe (src/balance/landscape.ts) settles land value exactly on its targets, so
// its answer doesn't hang on where land value happened to rest inside the ±2 band that easing-and-rounding leaves.
// ENGINEER 3, 2026-12-07: testcity1 read 130 days with the road hierarchy off and 39 with it on (11 of the 16 homes
// in reach did not move when off); 35 days either way at the target.

import { describe, it, expect } from 'vitest';
import { BALANCE } from '../data/balance';
import { ROAD_STREET, VEG_TREE_1, ZONE_R } from '../sim/constants';
import { landscapeResult, settleLandValue } from '../balance/landscape';
import { landWorld } from './pcTestWorld';

/** A street with a row of level-3 homes each side and a free tile among them for the tree. */
function town() {
  const w = landWorld(40);
  for (let x = 4; x <= 30; x++) w.setRoad(x, 20, ROAD_STREET);
  for (let x = 6; x <= 28; x++) for (const y of [19, 21]) {
    if (x === 16 && y === 19) continue;            // the free tile
    const i = w.grid.idx(x, y);
    w.layers.zone[i] = ZONE_R; w.layers.devLevel[i] = 3; w.layers.power[i] = 1; w.layers.water[i] = 1;
  }
  return w;
}
const HOME = (w: ReturnType<typeof town>) => w.grid.idx(16, 21);   // a home beside the free tile

describe('land.treePayback probe', () => {
  it('settles land value onto its targets whichever side it came from; easing stops anywhere in a band', () => {
    // Easing down from far above rests just above the target; easing up from 0 rests just below.
    const settle = (start: number, exact: boolean, tree: boolean) => {
      const w = town();
      if (tree) w.layers.vegetation[w.grid.idx(16, 19)] = VEG_TREE_1;
      w.layers.landValue.fill(start);
      settleLandValue(w, exact);
      return w.layers.landValue[HOME(w)];
    };
    expect(settle(250, false, false)).toBeGreaterThan(settle(0, false, false));   // the band, as in play
    expect(settle(250, true, false)).toBe(settle(0, true, false));                // exact: the target
    // So a tree's +3 reads +3 either way when settled exactly, but not when eased.
    expect(settle(250, true, true) - settle(250, true, false)).toBe(BALANCE.landValue.treeBonus);
    expect(settle(0, true, true) - settle(0, true, false)).toBe(BALANCE.landValue.treeBonus);
    expect(BALANCE.landValue.smoothing).toBe(0.25);                              // the game's own easing is untouched
  });

  it('reports a payback for a tree among level-3 homes', () => {
    const p = landscapeResult(town()).payback;
    expect(p.homes).toBeGreaterThan(0);
    expect(p.days).toBeGreaterThan(0);
  });
});
