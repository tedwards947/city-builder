// Saved cities on a few random sequences in the svc and taxdebt suites (ENGINEER 3, 2026-11-29): their cells
// are graded like the fresh map's seeds, and the city stays one entry in the report.
import { describe, it, expect } from 'vitest';
import { combineFreshSeeds, SEEDED_SAVE_SUITES, type Report } from './lab';
import { loadCity } from './world';
import { saveCityText } from '../bench/harness';
import { World } from '../sim/World';

describe('saved cities graded over seeds', () => {
  it('combines a save\'s seeds into the save\'s own cell, without a second entry for the city', () => {
    const r = {
      cities: [{ id: 'golden-1', kind: 'save', population: 35_000 }, { id: 'golden-1@s0', kind: 'save', population: 35_000 }, { id: 'golden-1@s1', kind: 'save', population: 35_000 }, { id: 'golden-1@s2', kind: 'save', population: 35_000 }],
      targets: [
        { id: 'tax.low', suite: 'taxdebt', results: { shipped: { 'golden-1@s0': { value: -0.006, pass: false, miss: 0.1 }, 'golden-1@s1': { value: -0.002, pass: true, miss: 0 }, 'golden-1@s2': { value: 0.001, pass: true, miss: 0 } } } },
        { id: 'econ.sink', suite: 'econ', results: { shipped: { 'golden-1': { value: 1, pass: true } } } },
      ],
    } as unknown as Report;
    combineFreshSeeds(r);
    expect(r.cities.map(c => c.id)).toEqual(['golden-1']);
    expect(r.cities[0].kind).toBe('save');
    const cell = r.targets[0].results.shipped['golden-1'];
    expect(cell.pass).toBe(true);
    expect(cell.note).toContain('2 of 3 seeds pass');
    expect(Object.keys(r.targets[0].results.shipped)).toEqual(['golden-1']);
    expect(r.targets[1].results.shipped['golden-1'].pass).toBe(true);
  });

  it('runs in the services and tax suites', () => {
    expect(SEEDED_SAVE_SUITES).toEqual(['svc', 'taxdebt']);
  });

  it('a seed offset gives the same city with another random sequence; 0 is the save as it is', () => {
    const w = new World(32, 32, 5);
    const text = saveCityText(w, 'x', 0);
    const a = loadCity({ id: 'x', kind: 'save', text }), b = loadCity({ id: 'x@s0', kind: 'save', text, seedOffset: 0 }), c = loadCity({ id: 'x@s1', kind: 'save', text, seedOffset: 1 });
    expect(Array.from(c.layers.terrain)).toEqual(Array.from(a.layers.terrain));
    const draws = (x: World) => [x.rng(), x.rng(), x.rng()];
    expect(draws(b)).toEqual(draws(a));
    const fa = loadCity({ id: 'x', kind: 'save', text });
    expect(draws(c)).not.toEqual(draws(fa));
  });
});
