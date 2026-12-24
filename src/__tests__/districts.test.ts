// Named districts (sim/districts.ts): groups of patches that share a vibe, drawn by a pass that only edits
// the saved outlines; their character checked against the city; names picked once, seeded, unique, and kept
// through a save and a change of language.

import { describe, it, expect, afterEach, beforeEach } from 'vitest';
import { World } from '../sim/World';
import { BALANCE } from '../data/balance';
import { ZONE_R, ZONE_I, TERRAIN_GRASS, TERRAIN_WATER } from '../sim/constants';
import {
  districts, districtAt, districtName, updateDistricts, redrawDistricts, districtCharacter, districtNameTag, pickDistrictName,
  cleanDistricts, districtStabilityProbe, districtBorderHash, districtPatches, unpackDistrictPatches,
} from '../sim/districts';
import { DistrictSystem } from '../sim/systems/DistrictSystem';
import { DISTRICT_NAMES, listOf, loadDistrictNames, districtNameList, type DistrictNameEntry } from '../data/districtNames';
import { serialize, deserialize } from '../persistence/Serializer';
import { districtLine, districtRow } from '../ui/TileInfoPanel';

const D = BALANCE.districts;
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

const W = 96, H = 72;
function city(seed = 7): World {
  const w = new World(W, H, seed);
  w.layers.terrain.fill(TERRAIN_GRASS);
  return w;
}
interface Look { green?: number; planned?: number; egalitarian?: number; lv?: number; pollution?: number }
/** Develop every tile of x0..x1-1 × y0..y1-1; vibe bytes as given (128 = neutral). */
function fill(w: World, x0: number, y0: number, x1: number, y1: number, look: Look = {}, zone = ZONE_R): void {
  for (let y = y0; y < y1; y++) for (let x = x0; x < x1; x++) {
    const i = y * W + x;
    w.layers.zone[i] = zone; w.layers.devLevel[i] = 1;
    w.layers.vibeGreen[i] = look.green ?? 128;
    w.layers.vibePlanned[i] = look.planned ?? 128;
    w.layers.vibeEgalitarian[i] = look.egalitarian ?? 128;
    w.layers.landValue[i] = look.lv ?? 100;
    w.layers.pollution[i] = look.pollution ?? 0;
  }
  w.invalidateIndex();
}
function clear(w: World, x0: number, y0: number, x1: number, y1: number): void {
  for (let y = y0; y < y1; y++) for (let x = x0; x < x1; x++) w.layers.devLevel[y * W + x] = 0;
  w.invalidateIndex();
}
/** A 14 × 14 neighbourhood (196 lots) with its corner at (x, y). */
const hood = (w: World, x: number, y: number, look: Look = {}, zone = ZONE_R) => fill(w, x, y, x + 14, y + 14, look, zone);
/** A day passes and the outlines are edited (as on a monthly pass), then the daily pass names and lists. */
function pass(w: World, times = 1): void {
  for (let k = 0; k < times; k++) {
    w.tick += BALANCE.ticksPerDay;
    if (Math.floor(w.tick / BALANCE.ticksPerDay) % D.evalEveryDays === 0) w.tick += BALANCE.ticksPerDay;
    redrawDistricts(w);
    updateDistricts(w);
  }
}
const names = (w: World) => districts(w).map((d) => districtName(d, 'en'));
const lastEval = (w: World) => districtStabilityProbe(w).evaluations.at(-1)!;

describe('drawing districts', () => {
  it('a like-vibed built-up area of minLots lots is a district; a small one and empty land have none', () => {
    const w = city();
    hood(w, 4, 4);
    fill(w, 40, 40, 46, 46);                                       // 36 lots: too small
    pass(w);
    expect(districts(w).length).toBe(1);
    const d = districts(w)[0];
    expect(d.lots).toBe(196);
    expect(d.patches).toBe(16);
    expect(d.bounds).toEqual({ x0: 4, y0: 4, x1: 19, y1: 19 });    // whole patches
    expect(d.labelX).toBeCloseTo(11, 5);
    expect(d.labelY).toBeCloseTo(11, 5);
    expect(districtAt(w, 5, 5)).toBe(d);
    expect(districtAt(w, 42, 42)).toBeNull();
    expect(districtAt(w, 60, 5)).toBeNull();
    expect(districtAt(w, -1, 5)).toBeNull();
    expect(w.districts).toEqual([{ tile: 10 * W + 10, name: 0, day: 1 }]);   // anchored at the lot nearest the middle of its lots
    const own = districtPatches(w);
    expect(own.size).toBe(4);
    expect(own.own[1 * own.cols + 1]).toBe(d.index);
    expect(own.own[10 * own.cols + 10]).toBe(-1);

    // Most of it comes down: listed while it has keepShare × minLots lots, then not; its name waits for it.
    const name = names(w)[0];
    clear(w, 4, 10, 18, 18); pass(w);                              // 84 lots left
    expect(names(w)).toEqual([name]);
    clear(w, 4, 9, 18, 10); pass(w);                               // 70
    expect(districts(w)).toEqual([]);
    hood(w, 4, 4); pass(w);
    expect(names(w)).toEqual([name]);
    expect(districts(w)[0].lots).toBe(196);
    expect(w.districts.length).toBe(1);
  });

  it('areas of different vibe side by side are two districts; of one vibe, one', () => {
    const w = city();
    fill(w, 4, 4, 20, 20, { green: 200 });
    fill(w, 20, 4, 36, 20);
    pass(w);
    expect(districts(w).length).toBe(2);
    expect(districtAt(w, 19, 10)).not.toBe(districtAt(w, 20, 10));
    expect(districtAt(w, 5, 5)).toBe(districtAt(w, 19, 18));
    expect(districtAt(w, 20, 5)).toBe(districtAt(w, 35, 18));
    expect(districts(w).map((d) => d.lots)).toEqual([256, 256]);

    const one = city();
    fill(one, 4, 4, 36, 20);
    pass(one);
    expect(districts(one).map((d) => d.lots)).toEqual([512]);
  });

  it('a district stops at maxLots: a very large like-vibed area is several', () => {
    const w = city();
    fill(w, 4, 4, 36, 36);                                         // 1,024 lots
    pass(w);
    expect(districts(w).length).toBeGreaterThanOrEqual(2);
    for (const d of districts(w)) expect(d.lots).toBeLessThanOrEqual(D.maxLots);
    expect(districts(w).reduce((s, d) => s + d.lots, 0)).toBe(1024);
    pass(w, 3);
    for (const d of districts(w)) expect(d.lots).toBeLessThanOrEqual(D.maxLots);
  });

  it('a city that does not change keeps its outlines: no patch moves, pass after pass, nor on load', () => {
    const w = city();
    fill(w, 4, 4, 20, 20, { green: 200 });
    fill(w, 20, 4, 36, 20);
    hood(w, 60, 40, { planned: 200 });
    pass(w);
    const hash = districtBorderHash(w), list = JSON.stringify(districts(w));
    pass(w, 6);
    expect(districtBorderHash(w)).toBe(hash);
    for (const e of districtStabilityProbe(w).evaluations.slice(1)) {
      expect(e).toMatchObject({ districts: 3, patchesSwitched: 0, lotsSwitched: 0, patchesJoined: 0, patchesLeft: 0, births: 0, deaths: 0, revived: 0, anchorMoves: 0, flips: 0 });
    }
    expect(districtStabilityProbe(w).evaluations[0]).toMatchObject({ births: 3, districts: 3 });
    expect(districtStabilityProbe(w).evaluations.length).toBe(7);

    const loaded = deserialize(serialize(w));
    expect(districtBorderHash(loaded)).toBe(hash);
    expect(JSON.stringify(districts(loaded))).toBe(list);          // listed before any pass
    pass(loaded, 2);
    expect(districtBorderHash(loaded)).toBe(hash);
    expect(lastEval(loaded)).toMatchObject({ patchesSwitched: 0, patchesJoined: 0, births: 0 });
  });

  it('a border moves only for a clear change, a ring of patches a pass, and never back and forth', () => {
    const w = city();
    fill(w, 4, 4, 20, 20, { green: 200 });
    fill(w, 20, 4, 36, 20);
    pass(w);
    const a = districtAt(w, 5, 5)!.index, b = districtAt(w, 30, 10)!.index, hash = districtBorderHash(w);
    const ownerAt = (x: number, y: number) => districtPatches(w).own[Math.floor(y / 4) * districtPatches(w).cols + Math.floor(x / 4)];

    fill(w, 20, 4, 24, 20, { green: 150 });                        // the column on B's side leans a little green
    pass(w, 4);
    expect(districtBorderHash(w)).toBe(hash);                      // not enough: within the hysteresis

    fill(w, 20, 4, 24, 20, { green: 200 });                        // now it is as green as A
    pass(w);
    expect(ownerAt(21, 9)).toBe(a);                                // the middle of the front first…
    expect(ownerAt(21, 5)).toBe(b);
    expect(lastEval(w)).toMatchObject({ patchesSwitched: 2, lotsSwitched: 32, flips: 0 });
    pass(w);
    expect(ownerAt(21, 5)).toBe(a);                                // …then its ends
    expect(ownerAt(21, 17)).toBe(a);
    expect(ownerAt(25, 9)).toBe(b);                                // and no further
    pass(w, 4);
    expect(districtStabilityProbe(w).evaluations.reduce((s, e) => s + e.flips, 0)).toBe(0);
    expect(districtAt(w, 21, 9)!.lots).toBe(256 + 64);
  });

  it('two districts that come to share a vibe stay two: nothing merges, anchors and names stay put', () => {
    const w = city();
    fill(w, 4, 4, 20, 20, { green: 200 });
    fill(w, 20, 4, 36, 20);
    pass(w);
    const before = w.districts.map((d) => ({ ...d })), hash = districtBorderHash(w), was = names(w);
    fill(w, 20, 4, 36, 20, { green: 200 });                        // B becomes as green as A
    pass(w, 12);
    expect(districtBorderHash(w)).toBe(hash);                      // no patch is nearer to the other by the hysteresis
    expect(w.districts).toEqual(before);
    expect(names(w)).toEqual(was);
    expect(districtStabilityProbe(w).evaluations.every((e) => e.anchorMoves === 0 && e.patchesSwitched === 0)).toBe(true);
  });

  it('an area redeveloped into something else peels off whole and is a district of its own at once; the old one keeps its name', () => {
    const w = city();
    fill(w, 4, 4, 36, 20);                                         // one district of 512 lots
    pass(w);
    expect(districts(w).length).toBe(1);
    const old = { ...w.districts[0] }, name = names(w)[0];
    fill(w, 24, 4, 36, 20, { green: 0 }, ZONE_I);                  // its east end becomes heavy industry, lot for lot (192 lots)
    pass(w);
    expect(lastEval(w)).toMatchObject({ patchesPeeled: 0 });       // one pass is not enough: it must hold
    expect(districts(w).length).toBe(1);
    pass(w);
    expect(lastEval(w)).toMatchObject({ patchesPeeled: 12, lotsPeeled: 192, births: 1, patchesSwitched: 0 });   // the whole block, its blurred rim too, in one go
    expect(districts(w).length).toBe(2);
    const born = districtAt(w, 34, 10)!, kept = districtAt(w, 6, 10)!;
    expect(born.index).toBe(1);
    expect(born.lots).toBe(192);
    expect(districtAt(w, 25, 10)).toBe(born);
    expect(kept.index).toBe(0);
    expect(kept.lots).toBe(320);
    expect(districtName(kept, 'en')).toBe(name);
    expect(w.districts[0]).toEqual(old);                           // same anchor, same name
    pass(w);
    expect(districtAt(w, 34, 10)!.traits).toContain('industrial');
    expect(districtName(districtAt(w, 34, 10)!, 'en')).toBe('Foundry Row');
    const hash = districtBorderHash(w);
    pass(w, 4);
    expect(districtBorderHash(w)).toBe(hash);                      // and then it is still
    const evs = districtStabilityProbe(w).evaluations;
    expect(evs.reduce((s, e) => s + e.flips, 0)).toBe(0);
    expect(evs.reduce((s, e) => s + e.anchorMoves, 0)).toBe(0);
    expect(evs.reduce((s, e) => s + e.lotsPeeled, 0)).toBe(192);
    expect(evs.reduce((s, e) => s + e.births, 0)).toBe(2);
  });

  it('a patch or two of something else is noise and does not peel; a small group stays too; an anchor that peels moves', () => {
    const w = city();
    fill(w, 4, 4, 36, 20);
    pass(w);
    fill(w, 8, 8, 12, 12, { green: 0 }, ZONE_I);                   // one patch of industry inside it
    fill(w, 28, 8, 32, 16, { green: 0 }, ZONE_I);                  // and two more, elsewhere
    pass(w, 5);
    expect(districts(w).length).toBe(1);
    expect(districtStabilityProbe(w).evaluations.reduce((s, e) => s + e.patchesPeeled, 0)).toBe(0);

    const u = city();
    fill(u, 4, 4, 36, 20);
    pass(u);
    fill(u, 24, 8, 32, 16, { green: 0, planned: 0 }, ZONE_I);      // a block of four patches, unlike it on two axes; 64 lots: under keepShare × minLots
    pass(u, 4);
    expect(D.peelMinLots).toBeGreaterThanOrEqual(D.keepShare * D.minLots);   // whatever peels is a district at once
    expect(districtStabilityProbe(u).evaluations.reduce((s, e) => s + e.patchesPeeled, 0)).toBe(0);
    expect(districts(u).length).toBe(1);                           // too small to be a place of its own: it stays
    expect(districtAt(u, 26, 10)).not.toBeNull();
    expect(districts(u)[0].lots).toBe(512);

    const v = city();
    fill(v, 4, 4, 36, 20);
    pass(v);
    const name = v.districts[0].name, anchor = v.districts[0].tile;
    expect(anchor % W).toBe(19);                                   // in the middle
    fill(v, 12, 4, 24, 20, { green: 0 }, ZONE_I);                  // the middle of it, anchor and all, is redeveloped
    pass(v, 3);
    expect(districts(v).length).toBe(2);
    expect(v.districts[0].name).toBe(name);                        // the old name stays with what remains…
    expect(v.districts[0].tile).not.toBe(anchor);                  // …whose anchor has moved into it
    const own = districtPatches(v), at = v.districts[0].tile;
    expect(own.own[Math.floor(Math.floor(at / W) / 4) * own.cols + Math.floor((at % W) / 4)]).toBe(0);
    expect(districtAt(v, 18, 10)!.index).toBe(1);                  // the redeveloped middle is the new district
    expect(districtAt(v, 18, 10)!.lots).toBe(192);
    expect(districtName(districtAt(v, 18, 10)!, 'en')).not.toBe(districtName(districtAt(v, 6, 10)!, 'en'));
    const evs = districtStabilityProbe(v).evaluations;
    expect(evs.reduce((s, e) => s + e.anchorMoves, 0)).toBe(1);
    expect(evs.reduce((s, e) => s + e.flips, 0)).toBe(0);
  });

  it('new building beside a district joins it at the next pass; a district that loses all its lots is gone', () => {
    const w = city();
    hood(w, 4, 4);
    hood(w, 60, 40);
    pass(w);
    const d = districtAt(w, 5, 5)!;
    fill(w, 18, 4, 26, 18);
    expect(districtAt(w, 24, 10)).toBeNull();                      // not until a pass
    pass(w);
    expect(districtAt(w, 24, 10)!.id).toBe(d.id);
    expect(districtAt(w, 24, 10)!.lots).toBe(196 + 112);
    expect(lastEval(w).patchesJoined).toBeGreaterThan(0);
    clear(w, 60, 40, 74, 54);
    pass(w);
    expect(districts(w).length).toBe(1);
    expect(lastEval(w)).toMatchObject({ deaths: 1, districts: 1, revived: 0 });
    expect(w.districts.length).toBe(2);                            // dormant: its record and name wait
    const dormant = w.districts[1], name = dormant.name;
    expect(dormant.gone).toBe(Math.floor(w.tick / BALANCE.ticksPerDay));
    expect(deserialize(serialize(w)).districts[1]).toEqual(dormant);
    hood(w, 80, 4);                                                // a new district elsewhere never gets the dormant name
    pass(w);
    expect(w.districts.length).toBe(3);
    expect(w.districts[2].name).not.toBe(name);
    expect(w.districts[1].gone).toBeDefined();
    hood(w, 60, 40);                                               // rebuilt on its old spot: the old district, name and all
    pass(w);
    expect(lastEval(w)).toMatchObject({ revived: 1, births: 0 });
    expect(w.districts.length).toBe(3);
    expect(w.districts[1]).toEqual({ tile: dormant.tile, name, day: dormant.day });
    expect(districtAt(w, 61, 41)!.nameIndex).toBe(name);
  });

  it('the system draws on the first day and then every evalEveryDays', () => {
    const w = city();
    const sys = new DistrictSystem();
    const days = (n: number) => { for (let k = 0; k < n * BALANCE.ticksPerDay; k++) { w.tick++; sys.update(w); } };
    hood(w, 4, 4);
    days(1);
    expect(districts(w).length).toBe(1);
    expect(names(w)).toEqual(['Old Town']);
    hood(w, 60, 40);
    days(D.evalEveryDays - 2);
    expect(districts(w).length).toBe(1);                           // day 29: not redrawn yet
    days(1);
    expect(districts(w).length).toBe(2);                           // day 30
    expect(districtStabilityProbe(w).evaluations.map((e) => e.day)).toEqual([1, 30]);
  });
});

describe('a district\'s character', () => {
  it('a trait for each axis that leans; the strongest lean and its strength', () => {
    const w = city();
    hood(w, 4, 50, { green: 200, planned: 128 - 32 });
    hood(w, 44, 50);
    pass(w);
    const a = districtAt(w, 5, 51)!, b = districtAt(w, 45, 51)!;
    expect(a.axes.green).toBeCloseTo(72 / 128, 5);
    expect(a.axes.planned).toBeCloseTo(-0.25, 5);
    expect(a.traits).toEqual(['green', 'organic']);
    expect(a.lean).toBe('green');
    expect(a.strength).toBeCloseTo(72 / 128, 5);
    expect(b.traits).toEqual([]);
    expect(b.lean).toBeNull();
    expect(b.strength).toBe(0);
    expect(b.density).toBe(1);                                     // level 1 homes
    expect(b.wealth).toBeCloseTo(1, 5);                            // the city's typical home value
    expect(districtLine(b)).toMatch(/ · Mixed$/);
    expect(districtCharacter({ green: 0.05, planned: 0.09, affordable: -0.02 }).traits).toEqual([]);
    expect(districtNameTag({ green: 0.5, planned: 0, affordable: 0 })).toBe('leafy');
    expect(districtNameTag({ green: -0.5, planned: 0.9, affordable: 0.6 })).toBe('industrial');
    expect(districtNameTag({ green: 0.3, planned: 0, affordable: -0.5 })).toBe('upscale');
    expect(districtNameTag({ green: 0.02, planned: 0.9, affordable: 0.9 })).toBe('neutral');
  });

  it('an end is named only where the city bears it out', () => {
    const w = city();
    const low = { green: 128 - 36 };                               // what the layer reads with no parks and no industry
    hood(w, 4, 4, low);                                            // homes, no parks, nothing near
    hood(w, 24, 4, { ...low, pollution: D.pollutionAt });          // the same, polluted
    hood(w, 4, 28, low);                                           // the same, with a little industry of its own (4 lots of 200: 2%)
    fill(w, 18, 28, 20, 30, { green: 128 - 36 }, ZONE_I);
    hood(w, 80, 28, low);                                          // the same, a tenth of it industry
    fill(w, 80, 28, 94, 30, low, ZONE_I);                          // 28 of 196 lots
    hood(w, 44, 4, { egalitarian: 30 });                           // uneven home values, but no dearer than the city
    hood(w, 64, 4, { egalitarian: 220, lv: 240 });                 // even values, but dear
    hood(w, 44, 28, { egalitarian: 30, lv: 240 });                 // uneven and dear
    hood(w, 64, 28, { egalitarian: 220 });                         // leans Affordable, and its homes are cheap for this city
    hood(w, 80, 50, { egalitarian: 220, lv: 140 });                // leans Affordable, but its homes are typical: neither
    hood(w, 24, 50, { green: 60 }, ZONE_I);                        // an industrial estate: no homes
    pass(w);
    const traits = (x: number, y: number) => districtAt(w, x + 1, y + 1)!.traits;
    expect(traits(4, 4)).toEqual([]);
    expect(districtAt(w, 5, 5)!.axes.green).toBe(0);
    expect(traits(24, 4)).toEqual(['industrial']);
    expect(traits(4, 28)).toEqual([]);                             // under industryShare: not Industrial
    expect(districtAt(w, 5, 29)!.lots).toBe(200);                  // (the 4 lots are its own)
    expect(traits(80, 28)).toEqual(['industrial']);
    expect(traits(44, 4)).toEqual([]);
    expect(traits(64, 4)).toEqual([]);
    expect(traits(44, 28)).toEqual(['upscale']);
    expect(traits(64, 28)).toEqual(['affordable']);
    expect(districtAt(w, 65, 29)!.wealth).toBeLessThan(1 / D.upscaleLandValue);
    expect(traits(80, 50)).toEqual([]);                            // (ENGINEER 3: every typical district read Affordable)
    expect(districtAt(w, 81, 51)!.wealth).toBeGreaterThan(1 / D.upscaleLandValue);
    expect(districtAt(w, 81, 51)!.wealth).toBeLessThan(D.upscaleLandValue);
    expect(traits(24, 50)).toEqual(['industrial']);
    expect(districtAt(w, 25, 51)!.axes.affordable).toBe(0);        // no homes: neither Affordable nor Upscale
  });

  it('is Historic when most of its lots are established', () => {
    const w = city();
    hood(w, 4, 4, { green: 200 });
    hood(w, 44, 4);
    w.tick = 2 * 360 * BALANCE.ticksPerDay;                        // two game years in
    for (let y = 4; y < 18; y++) for (let x = 4; x < 18; x++) w.developedSince[y * W + x] = y < 12 ? 1 : 700;   // 8 of 14 rows old
    for (let y = 4; y < 18; y++) for (let x = 44; x < 58; x++) w.developedSince[y * W + x] = y < 10 ? 1 : 700;  // 6 of 14
    pass(w);
    expect(districtAt(w, 5, 5)!.historic).toBe(true);
    expect(districtAt(w, 45, 5)!.historic).toBe(false);
    expect(districtLine(districtAt(w, 5, 5)!)).toBe('Old Town · Historic · Green');
  });
});

describe('district names', () => {
  it('suit the district: center for the first, then by character, water names only by water', () => {
    const w = city();
    hood(w, 44, 28);                                               // the first
    pass(w);
    expect(names(w)).toEqual(['Old Town']);
    hood(w, 4, 4, { green: 200 });
    hood(w, 24, 4, { green: 40 }, ZONE_I);
    hood(w, 64, 4, { egalitarian: 30, lv: 240 });
    w.layers.terrain[64 * W + 5] = TERRAIN_WATER;                  // water in the patch below the next one
    hood(w, 4, 50);
    hood(w, 64, 50);
    pass(w);
    const at = (x: number, y: number) => districtName(districtAt(w, x + 1, y + 1)!, 'en');
    expect(['Willow Park', 'Elm Grove']).toContain(at(4, 4));
    expect(at(24, 4)).toBe('Foundry Row');
    expect(at(64, 4)).toBe('Regent Hill');
    expect(at(4, 50)).toBe('Harborside');                          // neutral, by water
    expect(['Midway', 'Easton']).toContain(at(64, 50));            // neutral, no water: never Harborside
    expect(at(44, 28)).toBe('Old Town');
    expect(new Set(names(w)).size).toBe(6);                        // no name twice
  });

  it('are kept when the character changes, and the same city picks the same names', () => {
    const run = (seed: number) => {
      const w = city(seed);
      hood(w, 44, 28); pass(w);
      hood(w, 4, 4); hood(w, 64, 4);
      pass(w);
      return w;
    };
    const a = run(7), b = run(7);
    expect(names(a)).toEqual(names(b));
    expect(a.districts).toEqual(b.districts);
    expect(districtBorderHash(a)).toBe(districtBorderHash(b));
    const before = names(a);
    for (let i = 0; i < a.layers.vibeGreen.length; i++) a.layers.vibeGreen[i] = 250;
    pass(a);
    expect(names(a)).toEqual(before);
    expect(districts(a).every((d) => d.traits.includes('green'))).toBe(true);
    expect([...names(run(8))].sort()).toEqual([...before].sort()); // another seed: the same names, maybe in another order
  });

  it('a district waits unnamed when no name is left, and is named once the list has one', () => {
    DISTRICT_NAMES.en = LIST.slice(0, 2);
    const w = city();
    hood(w, 4, 4); hood(w, 44, 4); hood(w, 4, 50);
    pass(w);
    expect(names(w).filter((n) => n === null).length).toBe(1);
    expect(new Set(names(w).filter(Boolean)).size).toBe(2);
    expect(districtLine(districts(w).find((d) => d.nameIndex < 0)!)).toBe('Unnamed district · Mixed');
    const had = w.districts.map((d) => d.name);
    DISTRICT_NAMES.en = LIST;
    w.tick += BALANCE.ticksPerDay; updateDistricts(w);             // the next day, not a redraw
    expect(names(w).every(Boolean)).toBe(true);
    w.districts.forEach((d, k) => { if (had[k] >= 0) expect(d.name).toBe(had[k]); });

    for (const k of Object.keys(DISTRICT_NAMES)) delete DISTRICT_NAMES[k];    // no list at all: districts form, unnamed
    const u = city();
    hood(u, 4, 4); pass(u);
    expect(districts(u).length).toBe(1);
    expect(names(u)).toEqual([null]);
  });

  it('are saved and loaded with the outlines, and a change of language keeps each district the same one', () => {
    const w = city();
    hood(w, 44, 28, { green: 200, egalitarian: 30, lv: 240 }); pass(w);
    hood(w, 4, 4, { green: 200 }); pass(w);
    const snap = serialize(w);
    expect(snap.districtPatches!.size).toBe(4);
    expect(snap.districtPatches!.runs.length).toBeLessThan(60);    // runs, not a number a patch
    const loaded = deserialize(snap);
    expect(loaded.districts).toEqual(w.districts);
    expect(loaded.districts[0]).not.toBe(w.districts[0]);
    expect([...loaded.districtOwn]).toEqual([...w.districtOwn]);
    expect(names(loaded)).toEqual(names(w));                       // before any tick
    const en = districts(loaded).map((d) => districtName(d, 'en'));
    expect(districts(loaded).map((d) => districtName(d, 'zh'))).toEqual(en.map((n) => `zh ${n}`));
    expect(districts(loaded).map((d) => districtName(d, 'ja'))).toEqual(en.map((n) => `ja ${n}`));
    expect(districtLine(districtAt(loaded, 45, 29)!)).toBe('Old Town · Green · Upscale');
    // A city with no districts writes nothing; a save from before districts loads with none.
    expect('namedDistricts' in serialize(city())).toBe(false);
    expect('districtPatches' in serialize(city())).toBe(false);
    expect(cleanDistricts(undefined, 100)).toEqual([]);
    expect(cleanDistricts([{ tile: 5, name: 2, day: 3 }, { tile: 5, name: 3, day: 3 }, { tile: 6, name: 2, day: 4 }, { tile: 999, name: 1, day: 1 }, null], 100))
      .toEqual([{ tile: 5, name: 2, day: 3 }, { tile: 6, name: -1, day: 4 }]);
    // The key #818 wrote (`districts`: names given to every player, before the trait checks) is not read.
    const old = serialize(w) as unknown as Record<string, unknown>;
    old.districts = old.namedDistricts; delete old.namedDistricts; delete old.districtPatches;
    expect(deserialize(old as never).districts).toEqual([]);
    // Outlines that do not fit (another patch size, a district the save does not have, a wrong length) are
    // dropped, and the next pass draws from the anchors: the names stay where they were.
    expect(unpackDistrictPatches(w, { size: 8, runs: snap.districtPatches!.runs }).length).toBe(0);
    expect(unpackDistrictPatches(w, { size: 4, runs: [5, 432] }).length).toBe(0);
    expect(unpackDistrictPatches(w, { size: 4, runs: [-1, 10] }).length).toBe(0);
    expect(unpackDistrictPatches(w, undefined).length).toBe(0);
    const bare = serialize(w);
    delete bare.districtPatches;
    const redrawn = deserialize(bare);
    expect(districts(redrawn)).toEqual([]);                        // nothing drawn yet
    pass(redrawn);
    expect(names(redrawn)).toEqual(names(w));
    expect(redrawn.districts).toEqual(w.districts);
    expect(districtAt(redrawn, 45, 29)!.lots).toBe(196);
  });

  it('are off unless enabled: nothing forms, nothing is named, no Inspect row; a city named while on keeps its records', () => {
    const w = city();
    hood(w, 44, 28); pass(w);
    expect(w.districts.length).toBe(1);
    Object.assign(BALANCE.districts, { enabled: false });
    expect(districts(w)).toEqual([]);
    expect(districtAt(w, 45, 29)).toBeNull();
    expect(districtRow(w, 45, 29)).toBe('');
    expect(districtPatches(w).own.every((k) => k === -1)).toBe(true);
    hood(w, 4, 4);
    const sys = new DistrictSystem();
    for (let k = 0; k < 40 * BALANCE.ticksPerDay; k++) { w.tick++; sys.update(w); }
    expect(w.districts.length).toBe(1);                            // nothing new formed
    expect(serialize(w).namedDistricts).toEqual(w.districts);     // and what it had is kept in the save
    expect(serialize(w).districtPatches).toBeDefined();
    const u = city();
    hood(u, 44, 28);
    for (let k = 0; k < 40 * BALANCE.ticksPerDay; k++) { u.tick++; sys.update(u); }
    expect(u.districts).toEqual([]);
    Object.assign(BALANCE.districts, { enabled: true });
    expect(districtRow(w, 45, 29)).toContain('Old Town');
  });

  it('a save from before districts gets its outlines on the first daily pass, even if the map was drawn first', () => {
    const w = city();
    hood(w, 44, 28);
    w.tick = 7 * BALANCE.ticksPerDay;                              // not a monthly mark
    expect(districtPatches(w).own.every((k) => k === -1)).toBe(true);   // the renderer asks first: this sizes the saved array
    expect(w.districtOwn.length).toBeGreaterThan(0);
    updateDistricts(w);
    expect(districts(w).length).toBe(1);
    expect(districtAt(w, 45, 29)).not.toBeNull();
  });

  it('draw nothing from the city\'s random numbers and change no layer', () => {
    const a = city(), b = city();
    hood(a, 44, 28); hood(b, 44, 28);
    const layers = JSON.stringify([...a.layers.zone, ...a.layers.devLevel, ...a.layers.vibeGreen]);
    pass(a, 3);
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

describe('name flavors are spread out', () => {
  // Every name that suits the waterside is French; the plain names are not for the water.
  const FLAVORED: DistrictNameEntry[] = [
    ...Array.from({ length: 12 }, (_, k): DistrictNameEntry => ({ name: `Quai ${k}`, tags: 'neutral', geo: 'water', flavor: 'fr' })),
    ...Array.from({ length: 12 }, (_, k): DistrictNameEntry => ({ name: `Plain ${k}`, tags: 'neutral' })),
    ...Array.from({ length: 4 }, (_, k): DistrictNameEntry => ({ name: `Gracht ${k}`, tags: 'leafy', flavor: 'nl' })),
  ];
  const flavorOf = (k: number) => FLAVORED[k]?.flavor ?? 'us';

  it('the pick: a flavor the city is full of, or that a district nearby has, gives way to a plain name', () => {
    DISTRICT_NAMES.en = FLAVORED;
    const none = { named: 0, counts: new Map<string, number>(), near: new Set<string>() };
    expect(flavorOf(pickDistrictName(1, 10, 'neutral', true, false, new Set(), none))).toBe('fr');           // the first French name is welcome
    expect(flavorOf(pickDistrictName(1, 10, 'neutral', true, false, new Set(), { ...none, near: new Set(['fr']) }))).toBe('us');
    expect(flavorOf(pickDistrictName(1, 10, 'neutral', true, false, new Set(), { named: 6, counts: new Map([['fr', 1]]), near: new Set() }))).toBe('us');   // 2 of 7 would be over a quarter
    expect(flavorOf(pickDistrictName(1, 10, 'neutral', true, false, new Set(), { named: 7, counts: new Map([['fr', 1]]), near: new Set() }))).toBe('fr');   // 2 of 8 is not
    // Flavor never leaves a district unnamed, and gives way before the kind of name does.
    const plainUsed = new Set(FLAVORED.map((_, k) => k).filter((k) => flavorOf(k) === 'us'));
    expect(flavorOf(pickDistrictName(1, 10, 'neutral', true, false, plainUsed, { named: 12, counts: new Map([['fr', 9]]), near: new Set(['fr']) }))).toBe('fr');
    expect(flavorOf(pickDistrictName(1, 10, 'leafy', false, false, new Set(), { named: 3, counts: new Map([['nl', 2]]), near: new Set(['nl']) }))).toBe('nl');
    // Near gives way before the share: with both French and Dutch to choose from by kind, the one only nearby wins.
    DISTRICT_NAMES.en = [{ name: 'A', tags: 'leafy', flavor: 'fr' }, { name: 'B', tags: 'leafy', flavor: 'nl' }];
    expect(pickDistrictName(1, 10, 'leafy', false, false, new Set(), { named: 3, counts: new Map([['fr', 3]]), near: new Set(['nl']) })).toBe(1);
  });

  it('a city on the water does not name every district in French', () => {
    DISTRICT_NAMES.en = FLAVORED;
    const build = (): World => {
      const w = city();
      for (const y of [18, 19, 56, 57]) for (let x = 0; x < W; x++) w.layers.terrain[y * W + x] = TERRAIN_WATER;
      for (const y of [2, 40]) for (const x of [2, 22, 42, 62]) hood(w, x, y);
      pass(w);
      return w;
    };
    const w = build();
    const ds = districts(w);
    expect(ds.length).toBe(8);
    expect(ds.every((d) => d.nameIndex >= 0)).toBe(true);
    const french = ds.filter((d) => flavorOf(d.nameIndex) === 'fr');
    expect(french.length).toBeGreaterThanOrEqual(1);
    expect(french.length).toBeLessThanOrEqual(2);                  // a quarter of 8
    for (const a of french) for (const b of french) if (a !== b) {
      expect(Math.max(Math.abs(a.id % W - b.id % W), Math.abs(Math.floor(a.id / W) - Math.floor(b.id / W)))).toBeGreaterThan(24);   // not side by side
    }
    // Without the rule every one of them would be: each touches water, and the waterside names are all French.
    Object.assign(BALANCE.districts, { flavorShare: 1, flavorNear: -1 });
    try { expect(districts(build()).every((d) => flavorOf(d.nameIndex) === 'fr')).toBe(true); }
    finally { Object.assign(BALANCE.districts, { flavorShare: 0.25, flavorNear: 6 }); }
  });
});

describe('the shipped district name lists', () => {
  it('are parallel: the same length, and the same tags, geo and flavor at every index (a city saves the index)', async () => {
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
        expect(e.flavor, `${locale} ${k} flavor`).toBe(en[k].flavor);
        expect(['us', 'es', 'fr', 'nl', 'de', 'en'], `${locale} ${k} flavor`).toContain(e.flavor);
        for (const tag of [e.tags].flat()) expect(['leafy', 'industrial', 'upscale', 'neutral'], `${locale} ${k}`).toContain(tag);
        for (const geo of listOf(e.geo)) expect(['water', 'center'], `${locale} ${k}`).toContain(geo);
      });
      expect(new Set(list.map((e) => e.name)).size, `${locale}: a name twice`).toBe(list.length);
    }
    expect(en.length).toBeGreaterThanOrEqual(120);                 // enough of each kind for a full Large map
    for (const tag of ['leafy', 'industrial', 'upscale', 'neutral']) expect(en.filter((e) => listOf(e.tags).includes(tag as never) && !e.geo).length, tag).toBeGreaterThanOrEqual(25);
    expect(en.filter((e) => listOf(e.geo).includes('center')).length).toBeGreaterThanOrEqual(1);
  });
});
