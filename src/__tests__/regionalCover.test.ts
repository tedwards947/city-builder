// Regional cover (sim/regionalCover.ts; owner 2026-12-14): a small town is not punished for having no police
// station or hospital. Cover fades out as the town grows, and a big city never sees it.

import { describe, it, expect } from 'vitest';
import { BALANCE } from '../data/balance';
import { ZONE_R, ZONE_C } from '../sim/constants';
import type { World } from '../sim/World';
import { regionalCover, coverOf, alertsQuiet } from '../sim/regionalCover';
import { CrimeSystem } from '../sim/systems/CrimeSystem';
import { HealthcareSystem } from '../sim/systems/HealthcareSystem';
import { crimeProblem, healthProblem } from '../render/clay/problemPins';
import { PoliticsSystem } from '../sim/systems/PoliticsSystem';
import { pickRequestSteps } from '../sim/requests';
import { runSteps } from '../sim/Scheduler';
import { landWorld } from './pcTestWorld';

const C = BALANCE.regionalCover;
/** A 6 × 6 block of level-2 homes with a row of level-2 shops, no police or hospital, and `pop` people counted. */
function town(pop: number): World {
  const w = landWorld(16);
  for (let y = 2; y < 8; y++) for (let x = 2; x < 8; x++) { const i = w.grid.idx(x, y); w.layers.zone[i] = y === 2 ? ZONE_C : ZONE_R; w.layers.devLevel[i] = 2; }
  w.grid.edits++;
  w.stats.population = pop;
  return w;
}
const shop = (w: World) => w.grid.idx(3, 2), home = (w: World) => w.grid.idx(3, 4);
function settle(w: World, ticks = 200): void { const s = new CrimeSystem(); for (let k = 0; k < ticks; k++) s.update(w); }
function count(w: World, event: 'crimeSpike' | 'healthcareCrisis', run: () => void): number {
  let n = 0;
  w.events.on(event, () => { n++; });
  run();
  return n;
}

describe('regional cover', () => {
  it('is full up to `full` people, fades in a straight line, and is gone at `none`', () => {
    expect([regionalCover(0), regionalCover(C.full), regionalCover((C.full + C.none) / 2), regionalCover(C.none), regionalCover(50000)]).toEqual([1, 1, 0.5, 0, 0]);
    expect(C.alertsFrom).toBeGreaterThan(C.full);
    expect(C.alertsFrom).toBeLessThan(C.none);
  });

  it('is not given to the tutorial city, to a city nobody has counted yet, or with the rule off', () => {
    const w = town(400);
    expect(coverOf(w)).toBe(1);
    w.stats.population = 0;
    expect(coverOf(w)).toBe(0);
    w.stats.population = 400;
    w.tutorial = {} as World['tutorial'];
    expect(coverOf(w)).toBe(0);
    w.tutorial = undefined;
    Object.assign(C, { enabled: false });
    try { expect([coverOf(w), alertsQuiet(w)]).toEqual([0, false]); } finally { Object.assign(C, { enabled: true }); }
  });

  it('cuts crime in a small town by about what a police station does, and not at all in a big one', () => {
    const small = town(400), mid = town((C.full + C.none) / 2), big = town(C.none + 1000);
    for (const w of [small, mid, big]) settle(w);
    const at = (w: World) => w.layers.crime[shop(w)];
    expect(at(big)).toBeGreaterThan(BALANCE.crime.growthThreshold);                    // unpoliced shops: a real problem
    expect(at(small)).toBeLessThan(at(big) * (1 - C.crimeStrength) + 2);
    expect(at(small)).toBeLessThan(BALANCE.crime.alertThreshold);
    expect(at(mid)).toBeGreaterThan(at(small));
    expect(at(mid)).toBeLessThan(at(big));
  });

  it('stops sickness building up in a small town and lets it ease; a big town is as before', () => {
    const run = (pop: number, start: number, roll: number): number => {
      const w = town(pop), s = new HealthcareSystem();
      w.layers.sickness[home(w)] = start;
      w.rng = () => roll;
      s.update(w);
      return w.layers.sickness[home(w)];
    };
    expect(run(C.none + 1, 50, 0)).toBe(51);          // no cover: sickens on a low roll
    expect(run(C.none + 1, 50, 0.999)).toBe(50);      // and never eases without a hospital
    expect(run(400, 50, 0)).toBe(50);                 // full cover: never sickens
    expect(run(400, 50, 0.999)).toBe(49);             // and eases on a high roll
    expect(run(400, 0, 0.999)).toBe(0);
    expect(run(400, 255, 0.999)).toBe(254);
    const half = (C.full + C.none) / 2;               // half cover: both, each half as likely
    expect(run(half, 50, BALANCE.healthcare.sicknessProbability * 0.5 - 0.01)).toBe(51);
    expect(run(half, 50, BALANCE.healthcare.sicknessProbability * 0.5 + 0.01)).toBe(50);
    expect(run(half, 50, 1 - BALANCE.healthcare.recoveryProbability * 0.5 + 0.01)).toBe(49);
  });

  it('a sick small town gets well with no hospital', () => {
    const w = town(400), s = new HealthcareSystem();
    for (let y = 3; y < 8; y++) for (let x = 2; x < 8; x++) w.layers.sickness[w.grid.idx(x, y)] = 255;
    for (let k = 0; k < 60 * 24; k++) s.update(w);     // 60 game days
    let sum = 0;
    for (let y = 3; y < 8; y++) for (let x = 2; x < 8; x++) sum += w.layers.sickness[w.grid.idx(x, y)];
    expect(sum / 30).toBeLessThan(10);
  });

  it('shows no crime or sickness toasts or pins below `alertsFrom` people, and shows them from there', () => {
    for (const [pop, quiet] of [[400, true], [C.alertsFrom - 1, true], [C.alertsFrom, false], [C.none + 1000, false]] as const) {
      const w = town(pop);
      for (let y = 2; y < 8; y++) for (let x = 2; x < 8; x++) { const i = w.grid.idx(x, y); w.layers.crime[i] = 250; if (y > 2) w.layers.sickness[i] = 250; }
      expect(alertsQuiet(w)).toBe(quiet);
      expect([crimeProblem(w, shop(w)), healthProblem(w, home(w))]).toEqual([!quiet, !quiet]);
      w.rng = () => 0.5;
      expect(count(w, 'crimeSpike', () => new CrimeSystem().update(w))).toBe(quiet ? 0 : 1);
      expect(count(w, 'healthcareCrisis', () => new HealthcareSystem().update(w))).toBe(quiet ? 0 : 1);
    }
  });

  it('counts an unserved home as part-served in satisfaction: a tiny town with no services sits just above neutral, a big one well below', () => {
    const neutral = BALANCE.politicalCapital.neutralSatisfaction;
    const sat = (pop: number, served = 0): number => {
      const w = town(pop);
      for (let y = 2; y < 8; y++) for (let x = 2; x < 8; x++) { const i = w.grid.idx(x, y); w.layers.power[i] = 1; w.layers.water[i] = 1; }
      for (let x = 2; x < 2 + served; x++) for (let y = 3; y < 8; y++) w.layers.services[w.grid.idx(x, y)] = 1;
      return new PoliticsSystem().satisfaction(w);
    };
    expect(sat(400)).toBeGreaterThan(neutral);
    expect(sat(400)).toBeLessThan(neutral + 0.12);                 // modest: not an easy game
    expect(sat(C.none + 1000)).toBeLessThan(neutral - 0.05);       // a big city with no services loses PC, as before
    expect(sat(400, 6)).toBeCloseTo(sat(C.none + 1000, 6), 10);    // every home served: cover adds nothing
    expect(sat(400, 6)).toBeGreaterThan(sat(400) + 0.2);           // and real services are worth far more
    expect(sat(400, 3)).toBeGreaterThan(sat(400));
  });

  it('a covered town does not ask for a police station or a hospital; a big one does', () => {
    const kinds = (pop: number): Set<string> => {
      const w = town(pop), seen = new Set<string>();
      for (let y = 2; y < 8; y++) for (let x = 2; x < 8; x++) { const i = w.grid.idx(x, y); w.layers.power[i] = 1; w.layers.water[i] = 1; }
      let seed = 1;
      const rng = () => (seed = (seed * 16807) % 2147483647) / 2147483647;
      for (let k = 0; k < 200; k++) { const pick = runSteps(pickRequestSteps(w, rng)); if (pick) seen.add(pick.kind); }
      return seen;
    };
    const big = kinds(C.none + 1000), small = kinds(400);
    // (A hospital request opens on some days' readings, which this bare town has none of; it is scaled on the same line.)
    expect(big.has('police')).toBe(true);
    expect(small.has('police') || small.has('hospital')).toBe(false);
    expect(small.size).toBeGreaterThan(0);                         // it still asks for the other things
  });
});
