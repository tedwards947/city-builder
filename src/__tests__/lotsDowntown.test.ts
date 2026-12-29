// Downtown (BALANCE.lots.downtown): homes and shops near stations in use merge into towers sooner, at most areaCap new
// towers a game year in each 16×16, and the year's towers are kept in the save.

import { describe, it, expect } from 'vitest';
import { World } from '../sim/World';
import { BALANCE } from '../data/balance';
import { BUILDING_STATION, ZONE_I, ZONE_R } from '../sim/constants';
import { areaFull, downtownScore, mergeLot } from '../sim/lots';
import { serialize, deserialize } from '../persistence/Serializer';
import { landWorld } from './pcTestWorld';

const D = BALANCE.lots.downtown;
const YEAR = 360 * BALANCE.ticksPerDay;

/** A station on a row of track at (x, y), or null. */
function station(w: World, x: number, y: number): number | null {
  for (let k = -2; k <= 4; k++) w.layTrack(x + k, y);
  return w.placeBuilding(x, y, BUILDING_STATION, 0) ? w.grid.idx(x, y) : null;
}
/** What a traffic pass would say of the stations: `boardings` each, and a road. */
function traffic(w: World, stations: { anchor: number; boardings: number }[], version = 1): void {
  (w as unknown as { traffic: unknown }).traffic = { version, rail: { stations: stations.map((s) => ({ ...s, roads: [s.anchor] })) } };
}

describe('downtown: the stations that count', () => {
  it('two stations carrying riders count twice where both reach; one closer than `apart` to another counts once', () => {
    const w = landWorld(64);
    const a = station(w, 10, 20)!, b = station(w, 20, 20)!, c = station(w, 12, 40)!;
    expect(a !== null && b !== null && c !== null).toBe(true);
    traffic(w, [{ anchor: a, boardings: 5 }, { anchor: b, boardings: 5 }, { anchor: c, boardings: 5 }]);
    const s = downtownScore(w)!;
    expect(s[w.grid.idx(15, 22)]).toBe(2);   // within reach of both
    expect(s[w.grid.idx(40, 20)]).toBe(0);
    // Side by side: the second is one with the first.
    const w2 = landWorld(64);
    const p = station(w2, 10, 20)!, q = station(w2, 10, 22)!;   // 2 tiles apart, under `apart`
    expect(D.apart).toBeGreaterThan(2);
    traffic(w2, [{ anchor: p, boardings: 5 }, { anchor: q, boardings: 5 }]);
    expect(downtownScore(w2)![w2.grid.idx(11, 22)]).toBe(1);
  });

  it('a station counts once its line carries riders, but stations on a stub of track nobody uses count for nothing', () => {
    const w = landWorld(64);
    const a = station(w, 10, 20)!, b = station(w, 30, 40)!, c = station(w, 40, 40)!;
    for (let x = 30; x <= 40; x++) w.layTrack(x, 40);   // b and c on one stub
    traffic(w, [{ anchor: a, boardings: 0 }, { anchor: b, boardings: 0 }, { anchor: c, boardings: 0 }]);
    expect(downtownScore(w)).toBeNull();
    // A rider at c: its track carries riders, so b on the same track counts too; a, alone and idle, still doesn't.
    traffic(w, [{ anchor: a, boardings: 0 }, { anchor: b, boardings: 0 }, { anchor: c, boardings: 3 }], 2);
    const s = downtownScore(w)!;
    expect(s[w.grid.idx(35, 42)]).toBe(2);
    expect(s[w.grid.idx(10, 22)]).toBe(0);
  });
});

describe('downtown: the area cap', () => {
  const towers = (w: World, n: number, x: number, y: number, tick = w.tick) => { for (let k = 0; k < n; k++) w.recentTowers.push({ tick, x: x + k, y }); };

  it(`at most ${D.areaCap} new towers a game year in the ${D.areaSize}×${D.areaSize} round a block`, () => {
    expect(D.areaCap).toBe(6);
    const w = landWorld(64);
    w.tick = 2 * YEAR;
    towers(w, D.areaCap - 1, 20, 20);
    expect(areaFull(w, 22, 22)).toBe(false);
    towers(w, 1, 26, 20);
    expect(areaFull(w, 22, 22)).toBe(true);
    expect(areaFull(w, 22 + D.areaSize, 22)).toBe(false);   // another area
    // A year on, they no longer count.
    w.tick += YEAR + 1;
    expect(areaFull(w, 22, 22)).toBe(false);
  });

  it('a new home or shop tower is recorded, an industrial one is not, and the record keeps only the last game year', () => {
    const w = landWorld(32);
    const block = (x: number, y: number, zone: number) => { for (const [dx, dy] of [[0, 0], [1, 0], [0, 1], [1, 1]]) { w.setZone(x + dx, y + dy, zone); w.layers.devLevel[w.grid.idx(x + dx, y + dy)] = BALANCE.growth.maxLevel; } };
    w.tick = 10;
    w.recentTowers.push({ tick: 0, x: 1, y: 1 });
    w.tick = YEAR + 50;
    block(4, 4, ZONE_R);
    expect(mergeLot(w, 4, 4, true)).toBe(true);
    expect(w.recentTowers).toEqual([{ tick: YEAR + 50, x: 4, y: 4 }]);   // the old one gone
    block(10, 10, ZONE_I);
    expect(mergeLot(w, 10, 10, true)).toBe(true);
    expect(w.recentTowers).toHaveLength(1);
  });
});

describe('downtown: the save', () => {
  it('keeps the year\'s towers across a save and load, so a reload does not forget the cap', () => {
    const w = landWorld(64);
    w.tick = YEAR;
    for (let k = 0; k < D.areaCap; k++) w.recentTowers.push({ tick: w.tick - k, x: 20 + k, y: 20 });
    expect(areaFull(w, 22, 22)).toBe(true);
    const back = deserialize(serialize(w));
    expect(back.recentTowers).toEqual(w.recentTowers);
    expect(areaFull(back, 22, 22)).toBe(true);
  });

  it('an old save, with no record, loads unchanged and with none; a city with no tower writes none', () => {
    const w = landWorld(32);
    const snap = serialize(w);
    expect('recentTowers' in snap).toBe(false);
    const back = deserialize(snap);
    expect(back.recentTowers).toEqual([]);
    expect(serialize(back)).toEqual(snap);
    // A damaged record: only whole, sane entries are read.
    const bad = { ...snap, recentTowers: [5, 1, 2, 7, 1.5, 3, 9] } as typeof snap;
    expect(deserialize(bad).recentTowers).toEqual([{ tick: 5, x: 1, y: 2 }]);
  });
});
