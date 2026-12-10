// Named districts (sim/districts.ts): built-up blocks, their character from the vibe layers, and names that
// are picked once, seeded, unique, and kept through a save and a change of language.

import { describe, it, expect, afterEach, beforeEach } from 'vitest';
import { World } from '../sim/World';
import { BALANCE } from '../data/balance';
import { ZONE_R, ZONE_I, TERRAIN_GRASS, TERRAIN_WATER } from '../sim/constants';
import { districts, districtAt, districtName, updateDistricts, districtCharacter, districtNameTag, pickDistrictName, cleanDistricts } from '../sim/districts';
import { DistrictSystem } from '../sim/systems/DistrictSystem';
import { DISTRICT_NAMES, listOf, loadDistrictNames, districtNameList, type DistrictNameEntry } from '../data/districtNames';
import { serialize, deserialize } from '../persistence/Serializer';
import { districtLine, districtRow } from '../ui/TileInfoPanel';

const CS = BALANCE.districts.cellSize;
const LIST: DistrictNameEntry[] = [
  { name: 'Old Town', tags: 'neutral', geo: 'center' },
  { name: 'Willow Park', tags: 'leafy' },
  { name: 'Elm Grove', tags: 'leafy' },
  { name: 'Foundry Row', tags: 'industrial' },
  { name: 'Regent Hill', tags: 'upscale' },
  { name: 'Harborside', tags: ['neutral', 'industrial'], geo: ['water'] },
  { name: 'Midway', tags: 'neutral' },
  { name: 'Easton', tags: 'neutral' },
];
beforeEach(() => {
  Object.assign(BALANCE.districts, { enabled: true });
  DISTRICT_NAMES.en = LIST;
  DISTRICT_NAMES.zh = LIST.map((e) => ({ ...e, name: `zh ${e.name}` }));
  DISTRICT_NAMES.ja = LIST.map((e) => ({ ...e, name: `ja ${e.name}` }));
});
afterEach(() => {
  for (const k of Object.keys(DISTRICT_NAMES)) delete DISTRICT_NAMES[k];
  Object.assign(BALANCE.districts, { enabled: false });
});

function city(seed = 7): World {
  const w = new World(CS * 4, CS * 3, seed);
  w.layers.terrain.fill(TERRAIN_GRASS);
  return w;
}
/** `n` developed lots in block (bx, by), in rows from its corner + 2; vibe bytes as given (128 = neutral). */
function build(w: World, bx: number, by: number, n: number, vibe: { green?: number; planned?: number; egalitarian?: number; lv?: number; pollution?: number } = {}, zone = ZONE_R): void {
  const W = w.grid.width;
  for (let k = 0; k < n; k++) {
    const i = (by * CS + 2 + Math.floor(k / 8)) * W + bx * CS + 2 + (k % 8);
    w.layers.zone[i] = zone; w.layers.devLevel[i] = 1;
    w.layers.vibeGreen[i] = vibe.green ?? 128;
    w.layers.vibePlanned[i] = vibe.planned ?? 128;
    w.layers.vibeEgalitarian[i] = vibe.egalitarian ?? 128;
    w.layers.landValue[i] = vibe.lv ?? 100;
    w.layers.pollution[i] = vibe.pollution ?? 0;
  }
  w.invalidateIndex();
}
/** A game day's pass. */
function day(w: World, sys = new DistrictSystem()): void {
  for (let k = 0; k < BALANCE.ticksPerDay; k++) { w.tick++; sys.update(w); }
}
const names = (w: World) => districts(w).map((d) => districtName(d, 'en'));

describe('districts', () => {
  it('only built-up blocks are districts; one forms at minLots and stays listed down to keepLots', () => {
    const w = city();
    build(w, 0, 0, BALANCE.districts.minLots - 1);
    build(w, 2, 1, 40);
    day(w);
    expect(districts(w).length).toBe(1);
    const d = districts(w)[0];
    expect(d.lots).toBe(40);
    expect(d.bounds).toEqual({ x0: 2 * CS + 2, y0: CS + 2, x1: 2 * CS + 9, y1: CS + 6 });
    expect(d.labelX).toBeCloseTo(2 * CS + 2 + 3.5 + 0.5, 5);
    expect(d.labelY).toBeCloseTo(CS + 2 + 2 + 0.5, 5);
    expect(districtAt(w, 2 * CS + 20, CS + 20)).toBe(d);          // anywhere in its block
    expect(districtAt(w, 3, 3)).toBeNull();                        // too few lots
    expect(districtAt(w, 3 * CS + 3, 3)).toBeNull();               // empty land

    // Most of it comes down: still listed at keepLots, gone below; its name is kept for when it is rebuilt.
    const name = names(w)[0];
    expect(name).not.toBeNull();
    const W = w.grid.width;
    const clear = (keep: number) => {
      for (let k = keep; k < 40; k++) w.layers.devLevel[(CS + 2 + Math.floor(k / 8)) * W + 2 * CS + 2 + (k % 8)] = 0;
      w.invalidateIndex();
    };
    clear(BALANCE.districts.keepLots); day(w);
    expect(names(w)).toEqual([name]);
    clear(BALANCE.districts.keepLots - 1); day(w);
    expect(districts(w)).toEqual([]);
    build(w, 2, 1, 40); day(w);
    expect(names(w)).toEqual([name]);
    expect(w.districts.length).toBe(1);
  });

  it('reads its character from the vibe layers: a trait for each axis that leans, the strongest lean and its strength', () => {
    const w = city();
    build(w, 0, 0, 30, { green: 128 + 64, planned: 128 - 32, egalitarian: 128 - 96, lv: 200 });
    build(w, 1, 0, 30);
    build(w, 2, 0, 30, { green: 128 - 80 }, ZONE_I);
    day(w);
    const [a, b, c] = districts(w);
    expect(a.axes.green).toBeCloseTo(0.5, 5);
    expect(a.axes.planned).toBeCloseTo(-0.25, 5);
    expect(a.axes.affordable).toBeCloseTo(-0.75, 5);
    expect(a.traits).toEqual(['green', 'organic', 'upscale']);
    expect(a.lean).toBe('upscale');
    expect(a.strength).toBeCloseTo(0.75, 5);
    expect(b.traits).toEqual([]);
    expect(b.lean).toBeNull();
    expect(b.strength).toBe(0);
    expect(c.traits).toEqual(['industrial']);
    expect(c.lean).toBe('industrial');
    expect(districtCharacter({ green: 0.05, planned: 0.09, affordable: -0.02 }).traits).toEqual([]);
    expect(districtNameTag({ green: 0.5, planned: 0, affordable: 0 })).toBe('leafy');
    expect(districtNameTag({ green: -0.5, planned: 0.9, affordable: 0.6 })).toBe('industrial');
    expect(districtNameTag({ green: 0.3, planned: 0, affordable: -0.5 })).toBe('upscale');
    expect(districtNameTag({ green: 0.02, planned: 0.9, affordable: 0.9 })).toBe('neutral');
  });

  it('an end is named only where the city bears it out: no parks alone is not Industrial, uneven values alone not Upscale', () => {
    const w = city();
    const low = { green: 128 - 36 };                               // what the layer reads with no parks and no industry
    build(w, 0, 0, 30, low);                                       // homes, no parks, nothing near
    build(w, 2, 0, 30, { ...low, pollution: BALANCE.districts.pollutionAt });   // the same, polluted
    build(w, 0, 2, 30, low);                                       // the same, beside industry…
    build(w, 1, 2, BALANCE.districts.minLots, { green: 60 }, ZONE_I);           // …here
    build(w, 3, 2, 30, { egalitarian: 30 });                       // uneven values, but no dearer than the city
    build(w, 3, 0, 30, { egalitarian: 220, lv: 240 });             // even values, but dear: not Affordable
    day(w);
    const at = (bx: number, by: number) => districtAt(w, bx * CS + 1, by * CS + 1)!;
    expect(at(0, 0).axes.green).toBe(0);
    expect(at(0, 0).traits).toEqual([]);
    expect(at(2, 0).traits).toEqual(['industrial']);
    expect(at(0, 2).traits).toEqual(['industrial']);
    expect(at(1, 2).traits).toEqual(['industrial']);
    expect(at(1, 2).axes.affordable).toBe(0);                      // no homes: neither Affordable nor Upscale
    expect(at(3, 2).traits).toEqual([]);
    expect(at(3, 0).traits).toEqual([]);
    expect(at(3, 0).axes.affordable).toBe(0);
    // Fewer industry lots than industryLots near, and little pollution: still not Industrial.
    const v = city();
    build(v, 0, 0, 30, low);
    build(v, 1, 0, BALANCE.districts.industryLots - 1, { green: 60 }, ZONE_I);
    day(v);
    expect(districtAt(v, 1, 1)!.traits).toEqual([]);
    // Green is as the layer has it: it already needs real trees and parks.
    const g = city();
    build(g, 0, 0, 30, { green: 200 }); day(g);
    expect(districtAt(g, 1, 1)!.traits).toEqual(['green']);
  });

  it('is off unless enabled: nothing forms, nothing is named, no Inspect row; a city named while on keeps its records', () => {
    const w = city();
    build(w, 1, 1, 60); day(w);
    expect(w.districts.length).toBe(1);
    Object.assign(BALANCE.districts, { enabled: false });
    expect(districts(w)).toEqual([]);
    expect(districtAt(w, CS + 1, CS + 1)).toBeNull();
    expect(districtRow(w, CS + 3, CS + 3)).toBe('');
    build(w, 0, 0, 40); day(w);
    expect(w.districts.length).toBe(1);                            // nothing new formed
    expect(serialize(w).namedDistricts).toEqual(w.districts);     // and what it had is kept in the save
    const u = city();
    build(u, 1, 1, 60); day(u);
    expect(u.districts).toEqual([]);
    Object.assign(BALANCE.districts, { enabled: true });
    expect(districtRow(w, CS + 3, CS + 3)).toContain('Old Town');
  });

  it('names a district to suit it: center for the first, then by character, water names only by water', () => {
    const w = city();
    build(w, 1, 1, 60);                                            // the first, and the biggest
    day(w);
    expect(names(w)).toEqual(['Old Town']);
    build(w, 0, 0, 30, { green: 200 });
    build(w, 2, 0, 30, { green: 40 }, ZONE_I);
    build(w, 3, 0, 30, { egalitarian: 30, lv: 220 });
    w.layers.terrain[(2 * CS + 20) * w.grid.width + 5] = TERRAIN_WATER;   // water in block (0, 2)
    build(w, 0, 2, 30);
    build(w, 3, 2, 30);
    day(w);
    const at = (bx: number, by: number) => districtName(districtAt(w, bx * CS + 1, by * CS + 1)!, 'en');
    expect(['Willow Park', 'Elm Grove']).toContain(at(0, 0));
    expect(at(2, 0)).toBe('Foundry Row');
    expect(at(3, 0)).toBe('Regent Hill');
    expect(at(0, 2)).toBe('Harborside');                           // neutral, by water
    expect(['Midway', 'Easton']).toContain(at(3, 2));              // neutral, no water: never Harborside
    expect(at(1, 1)).toBe('Old Town');
    expect(new Set(names(w)).size).toBe(6);                        // no name twice
  });

  it('keeps its name when its character changes, and the pick is the same for the same city', () => {
    const run = (seed: number) => {
      const w = city(seed);
      build(w, 1, 1, 60); day(w);
      for (let b = 0; b < 3; b++) build(w, b === 1 ? 3 : b, b === 1 ? 2 : 0, 30);
      day(w);
      return w;
    };
    const a = run(7), b = run(7);
    expect(names(a)).toEqual(names(b));
    expect(a.districts).toEqual(b.districts);
    const before = names(a);
    for (let i = 0; i < a.layers.vibeGreen.length; i++) a.layers.vibeGreen[i] = 250;
    day(a);
    expect(names(a)).toEqual(before);
    expect(districts(a).every((d) => d.traits.includes('green'))).toBe(true);
    // Another seed may draw the neutral names in another order, but from the same names.
    expect([...names(run(8))].sort()).toEqual([...before].sort());
  });

  it('a district waits unnamed when no name is left, and is named once the list has one', () => {
    DISTRICT_NAMES.en = LIST.slice(0, 2);
    const w = city();
    build(w, 0, 0, 30); build(w, 1, 0, 25); build(w, 2, 0, 22);
    day(w);
    expect(names(w).filter((n) => n === null).length).toBe(1);
    expect(new Set(names(w).filter(Boolean)).size).toBe(2);
    expect(districtLine(districts(w).find((d) => d.nameIndex < 0)!)).toBe('Unnamed district · Mixed');
    const had = w.districts.map((d) => d.name);
    DISTRICT_NAMES.en = LIST;
    day(w);
    expect(names(w).every(Boolean)).toBe(true);
    w.districts.forEach((d, k) => { if (had[k] >= 0) expect(d.name).toBe(had[k]); });

    // No list at all: districts form, unnamed.
    for (const k of Object.keys(DISTRICT_NAMES)) delete DISTRICT_NAMES[k];
    const u = city();
    build(u, 0, 0, 30); day(u);
    expect(districts(u).length).toBe(1);
    expect(names(u)).toEqual([null]);
  });

  it('is saved and loaded, and a change of language keeps each district the same one', () => {
    const w = city();
    build(w, 1, 1, 60, { green: 200, egalitarian: 30, lv: 220 }); day(w);
    build(w, 0, 0, 30, { green: 200 }); day(w);
    const loaded = deserialize(serialize(w));
    expect(loaded.districts).toEqual(w.districts);
    expect(loaded.districts[0]).not.toBe(w.districts[0]);
    expect(names(loaded)).toEqual(names(w));                       // before any tick
    const en = districts(loaded).map((d) => districtName(d, 'en'));
    expect(districts(loaded).map((d) => districtName(d, 'zh'))).toEqual(en.map((n) => `zh ${n}`));
    expect(districts(loaded).map((d) => districtName(d, 'ja'))).toEqual(en.map((n) => `ja ${n}`));
    expect(districtLine(districtAt(loaded, CS + 1, CS + 1)!)).toBe('Old Town · Green · Upscale');
    // A city with no districts writes nothing; a save from before districts loads with none.
    expect('districts' in serialize(city())).toBe(false);
    expect(cleanDistricts(undefined, 100)).toEqual([]);
    // The key #818 wrote (`districts`: names given to every player, before the trait checks) is not read.
    const old = serialize(w) as unknown as Record<string, unknown>;
    old.districts = old.namedDistricts; delete old.namedDistricts;
    expect(deserialize(old as never).districts).toEqual([]);
    expect(cleanDistricts([{ tile: 5, name: 2, day: 3 }, { tile: 5, name: 3, day: 3 }, { tile: 6, name: 2, day: 4 }, { tile: 999, name: 1, day: 1 }, null], 100))
      .toEqual([{ tile: 5, name: 2, day: 3 }, { tile: 6, name: -1, day: 4 }]);
  });

  it('draws nothing from the city\'s random numbers and changes no layer', () => {
    const a = city(), b = city();
    build(a, 1, 1, 60); build(b, 1, 1, 60);
    const layers = JSON.stringify([...a.layers.zone, ...a.layers.devLevel, ...a.layers.vibeGreen]);
    day(a);
    updateDistricts(a);
    expect(a.rng()).toBe(b.rng());
    expect(JSON.stringify([...a.layers.zone, ...a.layers.devLevel, ...a.layers.vibeGreen])).toBe(layers);
  });

  it('the seeded pick: best match first, never a used name, -1 when none is left', () => {
    expect(pickDistrictName(1, 10, 'industrial', false, false, new Set())).toBe(3);
    expect(pickDistrictName(1, 10, 'industrial', true, false, new Set())).toBe(5);       // industrial and by water
    expect(pickDistrictName(1, 10, 'industrial', false, false, new Set([3]))).toBeGreaterThan(0);   // any other, but never the center name
    expect(pickDistrictName(1, 10, 'upscale', false, true, new Set())).toBe(0);          // the first district: the center name
    expect(pickDistrictName(1, 10, 'leafy', false, false, new Set([1, 2, 3, 4, 6, 7]))).toBe(-1);   // only center and water names left
    const picks = new Set<number>();
    for (let tile = 0; tile < 200; tile++) picks.add(pickDistrictName(3, tile, 'leafy', false, false, new Set()));
    expect([...picks].sort()).toEqual([1, 2]);                     // both leafy names come up
  });
});

describe('the shipped district name lists', () => {
  it('are parallel: the same length, and the same tags and geo at every index (a city saves the index)', async () => {
    for (const k of Object.keys(DISTRICT_NAMES)) delete DISTRICT_NAMES[k];
    expect(await loadDistrictNames('xx')).toBe(false);
    expect(districtNameList()).toEqual([]);                        // nothing is loaded until asked for
    for (const locale of ['en', 'zh', 'ja']) expect(await loadDistrictNames(locale), locale).toBe(true);
    const shipped = { ...DISTRICT_NAMES };
    const en = shipped.en ?? [];
    for (const [locale, list] of Object.entries(shipped)) {
      expect(list.length, locale).toBe(en.length);
      list.forEach((e, k) => {
        expect(typeof e.name === 'string' && e.name.trim().length > 0, `${locale} ${k}`).toBe(true);
        expect([e.tags].flat(), `${locale} ${k} tags`).toEqual([en[k].tags].flat());
        expect(listOf(e.geo), `${locale} ${k} geo`).toEqual(listOf(en[k].geo));
        for (const tag of [e.tags].flat()) expect(['leafy', 'industrial', 'upscale', 'neutral'], `${locale} ${k}`).toContain(tag);
        for (const geo of listOf(e.geo)) expect(['water', 'center'], `${locale} ${k}`).toContain(geo);
      });
      expect(new Set(list.map((e) => e.name)).size, `${locale}: a name twice`).toBe(list.length);
    }
    if (en.length) for (const locale of ['zh', 'ja']) expect(shipped[locale]?.length, locale).toBe(en.length);
    // Enough of each kind for a full Large map (about 100 districts).
    expect(en.length).toBeGreaterThanOrEqual(120);
    for (const tag of ['leafy', 'industrial', 'upscale', 'neutral']) expect(en.filter((e) => listOf(e.tags).includes(tag as never) && !e.geo).length, tag).toBeGreaterThanOrEqual(25);
    expect(en.filter((e) => listOf(e.geo).includes('center')).length).toBeGreaterThanOrEqual(1);
  });
});
