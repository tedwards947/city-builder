// The one message about districts: the first named one, once per city; never for a city that comes with its own.
import { describe, it, expect, afterEach, beforeEach } from 'vitest';
import { World } from '../sim/World';
import { BALANCE } from '../data/balance';
import { ZONE_R, TERRAIN_GRASS } from '../sim/constants';
import { updateDistricts } from '../sim/districts';
import { DISTRICT_NAMES } from '../data/districtNames';
import { serialize, deserialize } from '../persistence/Serializer';
import { firstDistrictFormed } from '../ui/firstDistrict';

const NAMES = ['Old Town', 'Midway', 'Easton'].map((name) => ({ name, tags: 'neutral' as const }));
beforeEach(() => { Object.assign(BALANCE.districts, { enabled: true }); DISTRICT_NAMES.en = NAMES; });
afterEach(() => { Object.assign(BALANCE.districts, { enabled: false }); for (const k of Object.keys(DISTRICT_NAMES)) delete DISTRICT_NAMES[k]; });

function build(w: World, x0: number): void {
  for (let y = 8; y < 20; y++) for (let x = x0; x < x0 + 12; x++) { const i = y * w.grid.width + x; w.layers.zone[i] = ZONE_R; w.layers.devLevel[i] = 1; }
  w.invalidateIndex();
}
function city(): World { const w = new World(96, 72, 7); w.layers.terrain.fill(TERRAIN_GRASS); return w; }
/** Lives `days` more days as the game does (the pass, then a look); the days on which the message came, with its name index. */
function live(w: World, days: number): number[] {
  const out: number[] = [];
  for (let k = 0; k < days; k++) {
    w.tick += BALANCE.ticksPerDay;
    updateDistricts(w);
    if (firstDistrictFormed(w)) out.push(Math.floor(w.tick / BALANCE.ticksPerDay));
    expect(firstDistrictFormed(w)).toBeNull();   // a second look the same day
  }
  return out;
}

describe('the first district message', () => {
  it('comes once, when the first district forms; a second district is silent', () => {
    const w = city();
    expect(firstDistrictFormed(w)).toBeNull();
    expect(live(w, 10)).toEqual([]);
    build(w, 8);
    expect(live(w, 40)).toEqual([30]);
    build(w, 60);
    expect(live(w, 60)).toEqual([]);
    expect(w.districts.length).toBeGreaterThan(1);
  });

  it('does not come for a loaded city that has its districts, nor for an older save given its first set', () => {
    const w = city(); build(w, 8); live(w, 30);
    expect(w.districts.length).toBe(1);
    const loaded = deserialize(serialize(w));
    firstDistrictFormed(loaded);
    expect(live(loaded, 60)).toEqual([]);

    const old = city(); build(old, 8); old.tick = 500 * BALANCE.ticksPerDay;
    firstDistrictFormed(old);
    expect(live(old, 60)).toEqual([]);
    expect(old.districts.length).toBe(1);
  });

  it('still comes for a small city saved before it had one', () => {
    const w = city(); live(w, 5);
    const loaded = deserialize(serialize(w));
    firstDistrictFormed(loaded);
    expect(live(loaded, 4)).toEqual([]);
    build(loaded, 8);
    expect(live(loaded, 40)).toHaveLength(1);
  });
});
