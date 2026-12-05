// Fuzz test for the freeway system (see fixtures/freewayFuzz.ts). A small always-on smoke set keeps CI fast;
// the heavy run is behind an env flag:
//
//   FREEWAY_FUZZ=1 npx vitest run freewayFuzz                              (60 seeds × 150 steps on each world)
//   FREEWAY_FUZZ=1 FREEWAY_FUZZ_SEEDS=300 FREEWAY_FUZZ_STEPS=300 npx vitest run freewayFuzz
//   FREEWAY_FUZZ_SEED=17 FREEWAY_FUZZ_KIND=town npx vitest run freewayFuzz   (one seed, with the shrunk steps printed)
//
// A failure prints the seed, the world, the first thing that broke, and a shortened list of steps that reproduces it.

import { describe, it, expect, beforeEach, afterEach } from 'vitest';
import { BALANCE } from '../data/balance';
import { env, fuzzOnce, replay, shrink, type WorldKind } from './fixtures/freewayFuzz';

const heavy = env('FREEWAY_FUZZ') === '1';
const seeds = Number(env('FREEWAY_FUZZ_SEEDS') ?? 60);
const steps = Number(env('FREEWAY_FUZZ_STEPS') ?? 150);
const onlySeed = env('FREEWAY_FUZZ_SEED') !== undefined ? Number(env('FREEWAY_FUZZ_SEED')) : null;
const onlyKind = env('FREEWAY_FUZZ_KIND') as WorldKind | undefined;

const T = BALANCE.transit as unknown as { buildings: Record<number, unknown> };
const shippedRows = T.buildings;
beforeEach(() => { T.buildings = {}; });      // no building trips: the traffic pass stays quick, and freeways still carry the homes' trips
afterEach(() => { T.buildings = shippedRows; });

function check(kind: WorldKind, seed: number, n: number, tally?: Record<string, number>): void {
  const bad = fuzzOnce(kind, seed, n, tally);
  if (!bad) return;
  const small = shrink(kind, bad.ops, bad.failure);
  throw new Error(
    `freeway fuzz: world "${kind}", seed ${seed}, ${n} steps\n${bad.failure}\n` +
    `shrunk to ${small.length} of ${bad.ops.length} steps (replay with replay("${kind}", ops)):\n${JSON.stringify(small)}\n` +
    `fails again: ${replay(kind, small) !== null}`,
  );
}

describe('freeway fuzz: smoke', { timeout: 120_000 }, () => {
  for (const kind of ['blank', 'town'] as const) {
    for (const seed of [1, 2, 3]) {
      it(`${kind} seed ${seed}: 60 random steps keep every invariant`, () => { check(kind, seed, 60); });
    }
  }
});

describe('freeway fuzz: not vacuous', { timeout: 120_000 }, () => {
  it('over a few seeds it lays decks, places every kind of piece, bulldozes, undoes and redoes', () => {
    const tally: Record<string, number> = {};
    for (const seed of [11, 12, 13, 14, 15, 16]) { check('blank', seed, 120, tally); check('town', seed, 120, tally); }
    for (const what of ['drag', 'bulldoze', 'undo', 'redo', 'saveload', 'traffic']) expect(tally[what] ?? 0, what).toBeGreaterThan(0);
    expect(tally.jog ?? 0, 'two-corner drags (jogs) that were laid').toBeGreaterThan(0);
    expect(tally.freewayRamp ?? 0, 'ramps').toBeGreaterThan(0);
    expect(tally.freewayCloverleaf ?? 0, 'cloverleafs').toBeGreaterThan(0);
  });
});

describe('freeway fuzz: failures found, kept as tests', { timeout: 120_000 }, () => {
  it('bulldozing one pair of a run that lies over a freeway point\'s mouth (town, seed 139; 2026-12-05)', () => {
    expect(replay('town', [
      { t: 'entry', x: 75, y: 95 },
      { t: 'drag', sx: 85, sy: 89, ex: 71, ey: 94, axis: 'x', via: [[77, 89], [77, 94]] },
      { t: 'bulldoze', x: 76, y: 94 },
    ])).toBeNull();
  });
});

describe.skipIf(!heavy)('freeway fuzz: heavy', { timeout: 3_600_000 }, () => {
  for (const kind of (onlyKind ? [onlyKind] : ['blank', 'town', 'city'] as const)) {
    it(`${kind}: ${onlySeed !== null ? 'seed ' + onlySeed : seeds + ' seeds'} × ${steps} steps`, () => {
      const list = onlySeed !== null ? [onlySeed] : Array.from({ length: kind === 'city' ? Math.max(3, Math.floor(seeds / 6)) : seeds }, (_, k) => 100 + k);
      for (const seed of list) check(kind, seed, steps);
      expect(true).toBe(true);
    });
  }
});
