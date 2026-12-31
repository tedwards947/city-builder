// Who lives where, and what a place feels like (sim/people.ts). Debug only: nothing in the simulation may read it.
import { describe, it, expect, beforeAll } from 'vitest';
import { World } from '../sim/World';
import { Scheduler } from '../sim/Scheduler';
import { createSystems } from '../sim/createSystems';
import { serialize } from '../persistence/Serializer';
import { BALANCE } from '../data/balance';
import { PEOPLE } from '../data/people';
import { FEELS, PeopleSystem, RESIDENTS, cityPeople, feelAt, feelClusters, groupSizes, peopleAt, peopleMap, settlePeople, touristsAt } from '../sim/people';
import { BUILDING_UNIVERSITY, ROAD_STREET, TERRAIN_GRASS, ZONE_C, ZONE_I, ZONE_R } from '../sim/constants';
import { buildLivingCity } from './fixtures/testCity';

/** A 96 × 96 town on grass: homes west, shops in the middle, industry east, a street every fifth row. */
function town(): World {
  const w = new World(96, 96, 3);
  w.layers.terrain.fill(TERRAIN_GRASS); w.layers.vegetation.fill(0);
  for (let y = 20; y < 68; y++) for (let x = 12; x < 84; x++) {
    if (y % 5 === 0) { w.setRoad(x, y, ROAD_STREET); continue; }
    w.setZone(x, y, x < 44 ? ZONE_R : x < 52 ? ZONE_C : x < 60 ? ZONE_R : ZONE_I);
    const i = w.grid.idx(x, y);
    w.layers.devLevel[i] = 3; w.layers.landValue[i] = 60 + x;
  }
  w.stats.population = 60_000;
  w.invalidateIndex();
  return w;
}
const DAY = BALANCE.ticksPerDay;
const live = (w: World, sys: PeopleSystem, days: number): void => { for (let k = 0; k < days * DAY; k++) { w.tick++; sys.update(w); } };

describe('people and feels', () => {
  it('say nothing while they are not running', () => {
    const w = town();
    expect([peopleAt(w, 20, 22), feelAt(w, 20, 22), peopleMap(w), cityPeople(w), touristsAt(w, 20, 22)]).toEqual([null, null, null, null, 0]);
    expect(feelClusters(w)).toEqual([]);
  });

  it('shares add up in every place with homes, and each group is about as big as the city makes it', () => {
    const w = town();
    settlePeople(w);
    const m = peopleMap(w)!, got = RESIDENTS.map(() => 0);
    let places = 0;
    for (let q = 0; q < m.top.length; q++) {
      if (m.top[q] === 255) continue;
      const mix = RESIDENTS.map((_, j) => m.mix[q * RESIDENTS.length + j]);
      expect(mix.reduce((a, b) => a + b, 0)).toBeCloseTo(1, 4);
      mix.forEach((v, j) => { got[j] += v; });
      places++;
    }
    expect(places).toBeGreaterThan(80);
    RESIDENTS.forEach((g, j) => expect(Math.abs(got[j] / places - cityPeople(w)![g]), g).toBeLessThan(0.05));
    expect(peopleAt(w, 75, 30)).toBeNull();                 // factories: nobody lives there
    expect(feelAt(w, 75, 30)!.feel).toBe('industrial');
    expect(feelAt(w, 2, 2)).toBeNull();
  });

  it('a small town is mostly families, and students follow a university', () => {
    const small = groupSizes(8_000, 0), big = groupSizes(200_000, 1, 0.8), stu = RESIDENTS.indexOf('students');
    const families = (s: Float64Array): number => s[RESIDENTS.indexOf('working')] + s[RESIDENTS.indexOf('comfortable')];
    expect(families(small)).toBeGreaterThan(0.8);
    expect(families(big)).toBeLessThan(0.55);
    expect(big[stu]).toBeGreaterThan(4 * groupSizes(200_000, 0)[stu]);
    // Stations bring young singles and techies.
    for (const g of ['singles', 'techies'] as const) expect(big[RESIDENTS.indexOf(g)]).toBeGreaterThan(1.4 * groupSizes(200_000, 1)[RESIDENTS.indexOf(g)]);
    for (const s of [small, big]) expect(s.reduce((a, b) => a + b, 0)).toBeCloseTo(1, 9);
  });

  it('people move over a few minutes when a university is built, not at once, and then settle', () => {
    const w = town(), sys = new PeopleSystem();
    live(w, sys, 1);
    const students = (): number => peopleAt(w, 14, 66)!.students, before = students();
    w.placeBuilding(4, 74, BUILDING_UNIVERSITY);
    live(w, sys, PEOPLE.lookEveryDays + 2);
    const soon = students();
    live(w, sys, 60);                                        // 4 real minutes at 1×
    const later = students();
    live(w, sys, 200);
    const end = students();
    expect(end).toBeGreaterThan(before + 0.2);
    expect(soon - before).toBeLessThan(0.3 * (end - before));
    expect(later - before).toBeGreaterThan(0.85 * (end - before));
    const version = peopleMap(w)!.version;
    live(w, sys, 60);
    expect(peopleMap(w)!.version).toBe(version);             // nothing left to redraw
  });

  it('is the same every time, however the ticks are cut up', () => {
    const a = town(), b = town(), sys = new PeopleSystem();
    live(a, new PeopleSystem(), 30);
    for (let k = 0; k < 30 * DAY; k++) { b.tick++; const steps = sys.steps(b); while (!steps.next().done); }
    expect(peopleMap(b)!.mix).toEqual(peopleMap(a)!.mix);
    expect(peopleMap(b)!.feel).toEqual(peopleMap(a)!.feel);
  });

  describe('beside the simulation', () => {
    let plain: World, watched: World;
    beforeAll(() => {
      const run = (people: boolean): World => {
        const w = buildLivingCity().world, systems = createSystems().systems;
        if (people) systems.push(new PeopleSystem());
        const s = new Scheduler(w, systems);
        for (let k = 0; k < 200; k++) s.tick();
        return w;
      };
      plain = run(false); watched = run(true);
    }, 60_000);

    it('it changes nothing in the city or its save', () => {
      expect(peopleMap(watched)).not.toBeNull();
      expect(serialize(watched)).toEqual(serialize(plain));
      expect(watched.rng()).toBe(plain.rng());
    });
  });

  it('clusters are connected places of one feel, with a label spot inside', () => {
    const w = town();
    settlePeople(w);
    const list = feelClusters(w);
    expect(list.length).toBeGreaterThan(0);
    for (const c of list) { expect(feelAt(w, Math.floor(c.x), Math.floor(c.y))!.feel).toBe(c.feel); expect(FEELS).toContain(c.feel); }
  });
});
