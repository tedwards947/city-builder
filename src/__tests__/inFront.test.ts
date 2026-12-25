// Which buildings are redrawn over the track or freeway behind them (render/inFront.ts).

import { describe, it, expect, beforeEach } from 'vitest';
import type { World } from '../sim/World';
import { RAIL_GROUND } from '../sim/constants';
import { LINK_S } from '../sim/rail';
import { lateBehind, lateRise } from '../render/inFront';
import { landWorld } from './pcTestWorld';

let w: World;
beforeEach(() => { w = landWorld(24); w.connections = []; w.budget.money = 1_000_000; w.politics.peakPopulation = 1_000_000; });

describe('a building in front of a freeway', () => {
  beforeEach(() => { for (let x = 8; x <= 12; x++) expect(w.layFreeway(x, 5, { kind: 'pair', side: LINK_S })).toBe(true); });   // rows 5 and 6

  it('is put back over it when the freeway is up to three rows behind', () => {
    expect(lateBehind(w, 9, 11, 7)).toBe(true);
    expect(lateBehind(w, 9, 11, 9)).toBe(true);
    expect(lateBehind(w, 9, 11, 10)).toBe(false);
  });
  it('is left alone when the freeway is in front of it or off to the side', () => {
    expect(lateBehind(w, 9, 11, 4)).toBe(false);
    expect(lateBehind(w, 4, 7, 7)).toBe(false);
    expect(lateBehind(w, 14, 16, 7)).toBe(false);
  });
  it('is put back over the shadow too, one tile to the right of the freeway', () => {
    expect(lateBehind(w, 13, 15, 7)).toBe(true);
  });
});

it('track still counts, and bare ground does not', () => {
  expect(lateRise(w, w.grid.idx(5, 5))).toBe(0);
  w.layers.rail[w.grid.idx(5, 5)] = RAIL_GROUND;
  expect(lateRise(w, w.grid.idx(5, 5))).toBeGreaterThan(0);
  expect(lateBehind(w, 5, 5, 6)).toBe(true);
});
