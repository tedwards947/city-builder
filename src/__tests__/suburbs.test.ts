// Suburbs (sim/suburbs.ts): room nearby and nothing pushing the place upward. Read-only; nothing in the game calls it yet.
import { describe, it, expect, beforeEach } from 'vitest';
import { World } from '../sim/World';
import { BALANCE } from '../data/balance';
import { suburbAt, suburbRead, suburbMask, suburbSteps } from '../sim/suburbs';
import { mergeLot } from '../sim/lots';
import { ZONE_R, ZONE_C, ZONE_NONE, ROAD_STREET, TERRAIN_GRASS, BUILDING_PARK, BUILDING_POLICE, BUILDING_SUBWAY_STATION } from '../sim/constants';

const S = BALANCE.suburbs;

describe('suburbs', () => {
  let w: World;
  const zoneBox = (x0: number, y0: number, x1: number, y1: number, z: number) => { for (let y = y0; y <= y1; y++) for (let x = x0; x <= x1; x++) w.setZone(x, y, z); };
  /** Let a remembered answer that only growth could have changed go stale (World.growthKey). */
  const later = () => { w.tick += 80; };
  beforeEach(() => {
    w = new World(64, 64, 3);
    w.layers.terrain.fill(TERRAIN_GRASS);
    w.invalidateIndex();
  });

  it('a few homes in open country are a suburb; the middle of a fully zoned block is not', () => {
    zoneBox(30, 30, 33, 31, ZONE_R);
    expect(suburbAt(w, 30, 30)).toBe(true);
    expect(suburbRead(w, 30, 30)).toMatchObject({ station: false, shops: 0, towers: 0, pressure: false, together: 1, suburb: true });
    zoneBox(20, 20, 44, 44, ZONE_R);
    const mid = suburbRead(w, 32, 32);
    expect(mid.room).toBe(0);
    expect(mid.suburb).toBe(false);
    expect(suburbAt(w, 32, 32)).toBe(false);
  });

  it('room is a share of the land: a third open is enough, less is not; roads and water are left out', () => {
    // An 11 × 11 square round (32, 32): rows 27–37. Zone 7 full rows of 11: 77 of 121 used, 44 open (36%).
    zoneBox(27, 27, 37, 33, ZONE_R);
    expect(suburbRead(w, 32, 32).room).toBeCloseTo(44 / 121, 5);
    expect(suburbAt(w, 32, 32)).toBe(true);
    zoneBox(27, 34, 37, 34, ZONE_R);   // an eighth row: 33 open of 121 (27%)
    expect(suburbAt(w, 32, 32)).toBe(false);
    // The same land with a street through the open part: the street is not land, so the share is 22 of 110.
    for (let x = 27; x <= 37; x++) w.setRoad(x, 36, ROAD_STREET);
    expect(suburbRead(w, 32, 32).room).toBeCloseTo(22 / 110, 5);
  });

  it('a park leaves its land open; any other building uses it', () => {
    zoneBox(27, 27, 37, 33, ZONE_R);
    const before = suburbRead(w, 32, 32).room;
    expect(w.placeBuilding(32, 36, BUILDING_PARK)).toBe(true);
    expect(suburbRead(w, 32, 32).room).toBe(before);
    expect(w.placeBuilding(34, 36, BUILDING_POLICE)).toBe(true);
    expect(suburbRead(w, 32, 32).room).toBeLessThan(before);
  });

  it('a station close by, many shops, or a merged lot each end it', () => {
    zoneBox(30, 30, 33, 31, ZONE_R);
    expect(suburbAt(w, 30, 30)).toBe(true);

    // Shops: one fewer than `shops` is still a suburb.
    for (let k = 0; k < S.shops - 1; k++) w.setZone(27 + k % 8, 34 + Math.floor(k / 8), ZONE_C);
    expect(suburbAt(w, 30, 30)).toBe(true);
    w.setZone(34, 35, ZONE_C);
    expect(suburbRead(w, 30, 30)).toMatchObject({ shops: S.shops, pressure: true, suburb: false });
    for (let y = 34; y <= 36; y++) for (let x = 27; x <= 34; x++) w.setZone(x, y, ZONE_NONE);
    expect(suburbAt(w, 30, 30)).toBe(true);

    // A station just out of reach of every home, then one in reach of the nearest.
    const i = w.grid.idx(33 + S.stationReach + 1, 30);
    w.layers.building[i] = BUILDING_SUBWAY_STATION; w.invalidateIndex();
    expect(suburbAt(w, 33, 30)).toBe(true);
    w.layers.building[i] = 0; w.layers.building[i - 1] = BUILDING_SUBWAY_STATION; w.invalidateIndex();
    expect(suburbRead(w, 33, 30)).toMatchObject({ station: true, suburb: false });
    w.layers.building[i - 1] = 0; w.invalidateIndex();
    expect(suburbAt(w, 30, 30)).toBe(true);

    // A merged 2 × 2 of homes.
    for (const [x, y] of [[32, 30], [33, 30], [32, 31], [33, 31]]) w.layers.devLevel[w.grid.idx(x, y)] = 3;
    expect(mergeLot(w, 32, 30, true)).toBe(true);
    later();
    expect(suburbRead(w, 30, 30)).toMatchObject({ towers: 4, pressure: true, suburb: false });
  });

  it('lots growing, declining or emptying never move it', () => {
    zoneBox(24, 24, 40, 30, ZONE_R);
    zoneBox(24, 31, 29, 31, ZONE_C);
    const before = Uint8Array.from(suburbMask(w));
    expect(before.some((v) => v === 1)).toBe(true);
    expect(before.some((v, i) => v === 0 && w.layers.zone[i] === ZONE_R)).toBe(true);
    for (const level of [1, 2, 3, 0]) {
      for (let i = 0; i < w.layers.zone.length; i++) if (w.layers.zone[i] !== ZONE_NONE) { w.layers.devLevel[i] = level; w.layers.abandoned[i] = level === 2 ? 1 : 0; }
      later();
      expect(Array.from(suburbMask(w))).toEqual(Array.from(before));
    }
  });

  it('a place, not an edge: the outer rows of a dense grid facing open country are not a suburb', () => {
    zoneBox(10, 10, 50, 40, ZONE_R);
    const rim = suburbRead(w, 30, 40);
    expect(rim.room).toBeGreaterThan(S.room);
    expect(rim.pressure).toBe(false);
    expect(rim.together).toBeLessThan(S.together);
    expect(rim.suburb).toBe(false);
    // Along all four sides, away from the corners (a corner has open land on three sides of four, and stays one).
    for (let k = 18; k <= 42; k++) { expect(suburbAt(w, k, 10)).toBe(false); expect(suburbAt(w, k, 40)).toBe(false); }
    for (let k = 18; k <= 32; k++) { expect(suburbAt(w, 10, k)).toBe(false); expect(suburbAt(w, 50, k)).toBe(false); }
    // A loose group of homes beside it, across open land, still is one.
    zoneBox(20, 52, 23, 53, ZONE_R);
    expect(suburbAt(w, 21, 52)).toBe(true);
  });

  it('suburbSteps gives the same mask in steps, starts again if the map changes between two, and has nothing to do twice', () => {
    zoneBox(20, 20, 40, 36, ZONE_R);
    const steps = suburbSteps(w);
    let pauses = 0, r = steps.next();
    while (!r.done) { pauses++; if (pauses === 3) zoneBox(41, 20, 44, 30, ZONE_C); r = steps.next(); }
    expect(pauses).toBeGreaterThan(8);
    const stepped = Array.from(r.value);
    expect(suburbSteps(w).next().done).toBe(true);
    w.invalidateIndex();
    expect(Array.from(suburbMask(w))).toEqual(stepped);
  });

  it('off the map is not a suburb, and the map’s edge is cut, not wrapped', () => {
    expect(suburbAt(w, -1, 5)).toBe(false);
    expect(suburbAt(w, 5, 64)).toBe(false);
    expect(suburbRead(w, 70, 70).suburb).toBe(false);
    w.setZone(0, 0, ZONE_R);
    w.setZone(63, 0, ZONE_C);
    expect(suburbRead(w, 0, 0)).toMatchObject({ shops: 0, suburb: true });
  });

  it('suburbMask agrees with suburbRead on every tile', () => {
    zoneBox(20, 20, 40, 36, ZONE_R);
    zoneBox(41, 20, 44, 30, ZONE_C);
    for (let x = 10; x < 50; x++) w.setRoad(x, 19, ROAD_STREET);
    const m = suburbMask(w);
    for (let y = 0; y < 64; y++) for (let x = 0; x < 64; x++) expect(m[y * 64 + x] === 1).toBe(suburbRead(w, x, y).suburb);
  });
});
