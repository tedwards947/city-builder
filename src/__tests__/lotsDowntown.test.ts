// Downtown (BALANCE.lots.downtown): homes and shops near stations in use merge into towers sooner, at most areaCap new
// towers a game year in each 16×16, and the year's towers are kept in the save.

import { describe, it, expect } from 'vitest';
import { World } from '../sim/World';
import { BALANCE } from '../data/balance';
import { BUILDING_RAMP_SUBWAY, BUILDING_STATION, BUILDING_SUBWAY_STATION, RAIL_SUBWAY, ZONE_I, ZONE_R } from '../sim/constants';
import { areaCapFor, areaFull, downtownScore, mergeLot } from '../sim/lots';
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

  it('track follows its own level: a stub crossing over a busy subway carries nobody, one joined to it by a ramp does', () => {
    const w = landWorld(64);
    // A subway line north to south at x 30, a station at each end, both busy.
    for (let y = 12; y <= 53; y++) expect(w.layTrack(30, y, RAIL_SUBWAY)).toBe(true);
    expect(w.placeBuilding(30, 10, BUILDING_SUBWAY_STATION, 1)).toBe(true);   // platform y 9–11
    expect(w.placeBuilding(30, 55, BUILDING_SUBWAY_STATION, 1)).toBe(true);   // platform y 54–56
    const north = w.grid.idx(30, 10), south = w.grid.idx(30, 55);
    // A ground stub west to east over it at y 30, a station either side, nobody on it.
    const a = station(w, 20, 30)!, b = station(w, 40, 30)!;
    for (let x = 18; x <= 44; x++) w.layTrack(x, 30);
    expect(w.getRail(30, 30) & RAIL_SUBWAY).not.toBe(0);
    traffic(w, [{ anchor: north, boardings: 50 }, { anchor: south, boardings: 50 }, { anchor: a, boardings: 0 }, { anchor: b, boardings: 0 }]);
    let s = downtownScore(w)!;
    expect(s[w.grid.idx(30, 12)]).toBe(1);   // the busy north station counts
    expect(s[w.grid.idx(20, 32)]).toBe(0);   // the stub's stations don't: their track only crosses the subway
    expect(s[w.grid.idx(40, 32)]).toBe(0);
    // A ground line west of x 30 at y 48 that goes down a ramp into the subway: its station counts.
    const c = station(w, 14, 48)!;
    for (let x = 19; x <= 25; x++) expect(w.layTrack(x, 48)).toBe(true);
    expect(w.placeBuilding(26, 48, BUILDING_RAMP_SUBWAY, 0)).toBe(true);    // low end x 26, deep end x 27
    for (let x = 28; x <= 29; x++) expect(w.layTrack(x, 48, RAIL_SUBWAY)).toBe(true);
    traffic(w, [{ anchor: north, boardings: 50 }, { anchor: south, boardings: 50 }, { anchor: a, boardings: 0 }, { anchor: b, boardings: 0 }, { anchor: c, boardings: 0 }], 2);
    s = downtownScore(w)!;
    expect(s[w.grid.idx(14, 50)]).toBe(1);
    expect(s[w.grid.idx(20, 32)]).toBe(0);
  });
});

describe('downtown: the score is the same however it is asked', () => {
  it('two cities asked in turn, and again after a traffic pass, give the scores each gives fresh', () => {
    const make = (n: number) => {
      const w = landWorld(64);
      const st = Array.from({ length: n }, (_, k) => station(w, 8 + 12 * (k % 4), 10 + 12 * Math.floor(k / 4))!);
      traffic(w, st.map((a) => ({ anchor: a, boardings: 5 })));
      return w;
    };
    // b has one station, so a's stations would take the numbers of their neighbours from a's last call if they repeated.
    const fresh = [Array.from(downtownScore(make(9))!), Array.from(downtownScore(make(1))!)];
    const a = make(9), b = make(1);
    for (let round = 0; round < 3; round++) {
      expect(Array.from(downtownScore(a)!)).toEqual(fresh[0]);
      expect(Array.from(downtownScore(b)!)).toEqual(fresh[1]);
      for (const w of [a, b]) (w.traffic as unknown as { version: number }).version++;
    }
  });
});

describe('downtown: the area cap', () => {
  const towers = (w: World, n: number, x: number, y: number, tick = w.tick) => { for (let k = 0; k < n; k++) w.recentTowers.push({ tick, x: x + k, y }); };

  it(`a tower counts against every new one within ${D.areaSize - 1} tiles across and down`, () => {
    expect(D.areaCap).toBe(6);
    expect(D.areaSize).toBe(16);
    const w = landWorld(64);
    w.tick = 2 * YEAR;
    towers(w, D.areaCap - 1, 20, 20);
    expect(areaFull(w, 22, 22)).toBe(false);
    towers(w, 1, 26, 20);
    expect(areaFull(w, 22, 22)).toBe(true);
    expect(areaFull(w, 20 + 15, 20 + 15)).toBe(true);    // 15 from the first five: all six still count
    expect(areaFull(w, 20 + 16, 20 - 15)).toBe(false);   // 16 across from x 20: that one no longer counts
    // They count for a game year, 360 days: on the day before the year is out still, from the same day a year on no more.
    w.tick += YEAR - 1;
    expect(areaFull(w, 22, 22)).toBe(true);
    w.tick += 1;
    expect(areaFull(w, 22, 22)).toBe(false);
  });

  it(`filled greedily at downtown spacing, no ${D.areaSize}×${D.areaSize} square gets more than ${D.areaCap} a year`, () => {
    const w = landWorld(96);
    w.tick = YEAR;
    // 2×2 towers one tile apart (a 3-tile pitch), over a 60×60 area, in three orders.
    const spots: [number, number][] = [];
    for (let y = 10; y < 70; y += 3) for (let x = 10; x < 70; x += 3) spots.push([x, y]);
    const orders = [spots, [...spots].reverse(), [...spots].sort((a, b) => Math.max(Math.abs(a[0] - 40), Math.abs(a[1] - 40)) - Math.max(Math.abs(b[0] - 40), Math.abs(b[1] - 40)))];
    for (const order of orders) {
      w.recentTowers = [];
      for (const [x, y] of order) if (!areaFull(w, x, y)) w.recentTowers.push({ tick: w.tick, x, y });
      const t = w.recentTowers;
      expect(t.length).toBeGreaterThan(D.areaCap);
      let busiest = 0;
      for (const a of t) for (const b of t) busiest = Math.max(busiest, t.filter((m) => m.x >= a.x && m.x < a.x + D.areaSize && m.y >= b.y && m.y < b.y + D.areaSize).length);
      expect(busiest).toBe(D.areaCap);
    }
  });

  it('the cap grows with the stations (6, 9, 12), and no 16×16 holds more than the highest number among its towers', () => {
    {
      expect(D.capByStations).toEqual([6, 9, 12]);
      expect([0, 1, 2, 3, 4, 7].map(areaCapFor)).toEqual([D.areaCap, D.areaCap, 6, 9, 12, 12]);
      const w = landWorld(96);
      w.tick = YEAR;
      // Four stations' worth in the west (x < 40), two stations' in the east, filled greedily in turn.
      const spots: [number, number][] = [];
      for (let y = 10; y < 70; y += 3) for (let x = 10; x < 70; x += 3) spots.push([x, y]);
      const capAt = (x: number) => areaCapFor(x < 40 ? 4 : 2);
      for (const [x, y] of spots) if (!areaFull(w, x, y, capAt(x))) w.recentTowers.push({ tick: w.tick, x, y });
      const t = w.recentTowers;
      let worst = 0;
      for (const a of t) for (const b of t) {
        const inside = t.filter((m) => m.x >= a.x && m.x < a.x + 16 && m.y >= b.y && m.y < b.y + 16);
        if (inside.length === 0) continue;
        worst = Math.max(worst, inside.length - Math.max(...inside.map((m) => capAt(m.x))));
        expect(inside.length).toBeLessThanOrEqual(Math.max(...inside.map((m) => capAt(m.x))));
      }
      expect(worst).toBe(0);   // some square is full to its number
      expect(t.filter((m) => m.x < 40).length).toBeGreaterThan(t.filter((m) => m.x >= 40).length);
    }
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
    for (let k = 0; k < D.areaCap; k++) w.recentTowers.push({ tick: w.tick - (D.areaCap - 1 - k), x: 20 + k, y: 20 });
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
    const bad = { ...snap, tick: 100, recentTowers: [5, 1, 2, 7, 1.5, 3, 9] } as typeof snap;
    expect(deserialize(bad).recentTowers).toEqual([{ tick: 5, x: 1, y: 2 }]);
  });

  it('a damaged record loads clean: off the map, in the future, older than a year or out of order', () => {
    const w = landWorld(32);
    w.tick = 2 * YEAR;
    const snap = serialize(w);
    const t = w.tick;
    const bad = { ...snap, recentTowers: [
      t - 10, 3, 3,          // kept
      t + 5, 4, 4,           // after the save's own tick
      t - YEAR, 5, 5,        // a year old: no longer counts
      t - 20, 40, 2,         // off the map
      t - 30, -1, 2,         // off the map
      t - 30, 6, 6,          // kept, out of order
      Number.NaN, 7, 7,
    ] } as typeof snap;
    const back = deserialize(bad);
    expect(back.recentTowers).toEqual([{ tick: t - 30, x: 6, y: 6 }, { tick: t - 10, x: 3, y: 3 }]);
    // A future tick at the front no longer stops the year's pruning.
    back.tick = t + YEAR - 20;
    for (const [dx, dy] of [[0, 0], [1, 0], [0, 1], [1, 1]]) { back.setZone(10 + dx, 10 + dy, ZONE_R); back.layers.devLevel[back.grid.idx(10 + dx, 10 + dy)] = BALANCE.growth.maxLevel; }
    expect(mergeLot(back, 10, 10, true)).toBe(true);
    expect(back.recentTowers).toEqual([{ tick: t - 10, x: 3, y: 3 }, { tick: t + YEAR - 20, x: 10, y: 10 }]);
  });
});
