// How neighbourhoods change over the years (sim/peopleChange.ts). Debug only, and off unless PEOPLE_CHANGE.enabled.
import { describe, it, expect, afterEach, beforeAll } from 'vitest';
import { World } from '../sim/World';
import { Scheduler } from '../sim/Scheduler';
import { createSystems } from '../sim/createSystems';
import { serialize, deserialize } from '../persistence/Serializer';
import { BALANCE } from '../data/balance';
import { PEOPLE_CHANGE } from '../data/peopleChange';
import { FEELS, PeopleSystem, peopleMap, settlePeople } from '../sim/people';
import { changeFeel, quirkOf } from '../sim/peopleChange';
import { ROAD_STREET, TERRAIN_GRASS, ZONE_C, ZONE_I, ZONE_R } from '../sim/constants';
import { buildLivingCity } from './fixtures/testCity';

const DEFAULTS = { ...PEOPLE_CHANGE };
afterEach(() => { Object.assign(PEOPLE_CHANGE, DEFAULTS); });

/** people.test.ts's town: homes west, shops in the middle, more homes, industry east, a street every fifth row. Cheap homes by the factories. */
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
const DAY = BALANCE.ticksPerDay, YEAR = 360;
const live = (w: World, sys: PeopleSystem, days: number): void => { for (let k = 0; k < days * DAY; k++) { w.tick++; sys.update(w); } };
const GEN = FEELS.indexOf('gentrified');

describe('neighbourhood change', () => {
  it('does nothing while it is off: nothing kept, nothing saved', () => {
    const w = town(), sys = new PeopleSystem();
    live(w, sys, 30);
    expect(w.peopleChange).toBeNull();
    expect('peopleChange' in serialize(w)).toBe(false);
  });

  it('a city loaded without its numbers starts with no scene and nothing done up', () => {
    PEOPLE_CHANGE.enabled = true;
    const w = town();
    settlePeople(w);
    expect(w.peopleChange).not.toBeNull();
    expect(w.peopleChange!.scene.every((v) => v === 0)).toBe(true);
    expect(w.peopleChange!.doneUp.every((v) => v === 0)).toBe(true);
  });

  it('a scene grows where artists gather, techies follow, and homes there are done up while they arrive', () => {
    PEOPLE_CHANGE.enabled = true;
    const w = town(), sys = new PeopleSystem();
    live(w, sys, 1);
    const tecBefore = Array.from(peopleMap(w)!.mix.filter((_, k) => k % 8 === 3));
    live(w, sys, 2 * YEAR);
    const m = peopleMap(w)!, c = w.peopleChange!;
    let best = -1;
    for (let q = 0; q < m.top.length; q++) if (m.top[q] !== 255 && (best < 0 || c.scene[q] > c.scene[best])) best = q;
    expect(c.scene[best]).toBeGreaterThan(0.5);
    expect(m.mix[best * 8 + 3]).toBeGreaterThan(tecBefore[best] + 0.02);   // techies came
    expect(Math.max(...c.doneUp)).toBeGreaterThan(0);
    expect(Math.max(...c.scene)).toBeLessThanOrEqual(PEOPLE_CHANGE.sceneMax);
    expect(Math.max(...c.doneUp)).toBeLessThanOrEqual(PEOPLE_CHANGE.doneUpMax);
  });

  it('Post-gentrified needs a place to have been done up', () => {
    PEOPLE_CHANGE.enabled = true;
    const w = town();
    settlePeople(w);   // nothing done up anywhere yet
    expect(Array.from(peopleMap(w)!.feel).filter((f) => f === GEN)).toEqual([]);
    // And with every group's share at its most for that feel, the score is still nothing without it.
    const scores = new Float64Array(FEELS.length), round = new Float32Array([0, 0, 0, 0.9, 0, 0, 0.1, 0]);
    changeFeel(w, 0, round, 0, scores);
    expect(scores[GEN]).toBe(0);
  });

  it('saves its numbers only while it is on, and a save brings them back', () => {
    PEOPLE_CHANGE.enabled = true;
    const w = town(), sys = new PeopleSystem();
    live(w, sys, YEAR);
    const snap = serialize(w);
    expect(snap.peopleChange!.patches.length).toBeGreaterThan(0);
    const back = deserialize(structuredClone(snap));
    for (let q = 0; q < w.peopleChange!.scene.length; q++) {
      expect(Math.abs(back.peopleChange!.scene[q] - w.peopleChange!.scene[q])).toBeLessThan(PEOPLE_CHANGE.sceneMax / 255 + 1e-6);
      expect(Math.abs(back.peopleChange!.doneUp[q] - w.peopleChange!.doneUp[q])).toBeLessThan(PEOPLE_CHANGE.doneUpMax / 255 + 1e-6);
    }
    PEOPLE_CHANGE.enabled = false;
    expect('peopleChange' in serialize(w)).toBe(false);
  });

  it('each place\'s quirk comes from where it is, between −1 and 1', () => {
    const a = [quirkOf(3, 4, 0), quirkOf(3, 4, 5), quirkOf(90, 2, 0)];
    expect([quirkOf(3, 4, 0), quirkOf(3, 4, 5), quirkOf(90, 2, 0)]).toEqual(a);
    for (let k = 0; k < 500; k++) { const v = quirkOf(k % 37, k % 53, k % 8); expect(v).toBeGreaterThanOrEqual(-1); expect(v).toBeLessThan(1); }
  });

  describe('beside the simulation, on', () => {
    let plain: World, watched: World;
    beforeAll(() => {
      const run = (people: boolean): World => {
        const w = buildLivingCity().world, systems = createSystems().systems;
        if (people) systems.push(new PeopleSystem());
        const s = new Scheduler(w, systems);
        for (let k = 0; k < 200; k++) s.tick();
        return w;
      };
      PEOPLE_CHANGE.enabled = true;
      plain = run(false); watched = run(true);
      PEOPLE_CHANGE.enabled = false;
    }, 60_000);

    it('changes nothing in the city but its own saved numbers, and draws nothing from world.rng', () => {
      PEOPLE_CHANGE.enabled = true;
      const { peopleChange: _a, ...a } = serialize(watched), { peopleChange: _b, ...b } = serialize(plain);
      expect(a).toEqual(b);
      expect(watched.rng()).toBe(plain.rng());
    });
  });
});
