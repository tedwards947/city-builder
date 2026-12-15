// Sprawl costs money (sim/sprawl.ts): road upkeep follows road per resident; each service kind lifts land value.

import { describe, it, expect, beforeEach, afterEach } from 'vitest';
import { World } from '../sim/World';
import { EconomySystem } from '../sim/systems/EconomySystem';
import { LandValueSystem } from '../sim/systems/LandValueSystem';
import { sprawlMult, roadUpkeep } from '../sim/sprawl';
import { budgetLines } from '../ui/EconPanel';
import { landValueServices } from '../ui/landValueInfo';
import { BALANCE } from '../data/balance';
import { ZONE_R, ZONE_C, ZONE_I, ROAD_STREET, TERRAIN_GRASS, VEG_NONE } from '../sim/constants';

const S = BALANCE.sprawl;

function land(size = 40): World {
  const w = new World(size, size, 1);
  w.layers.terrain.fill(TERRAIN_GRASS);
  w.layers.vegetation.fill(VEG_NONE);
  return w;
}

describe('sprawl: the multiplier', () => {
  it('is 1 for a small town however spread out, and for a city at or under the target', () => {
    expect(sprawlMult(5000, S.fadeFrom)).toBe(1);
    expect(sprawlMult(400, 500)).toBe(1);
    expect(sprawlMult(S.target * 10000, 10000)).toBe(1);
    expect(sprawlMult(S.target * 0.5 * 10000, 10000)).toBe(1);
    expect(sprawlMult(0, 10000)).toBe(1);
  });

  it("matches the lab's sprawler: halfway at 2,800 people and the cap from 3,600", () => {
    expect(sprawlMult(0.185 * 2800, 2800)).toBeCloseTo(1 + (S.cap - 1) / 2, 6);
    expect(sprawlMult(0.185 * 3600, 3600)).toBe(S.cap);
    expect(sprawlMult(0.185 * 5000, 5000)).toBe(S.cap);
    expect(sprawlMult(5 * 9000, 9000)).toBe(S.cap);
  });

  it("leaves the lab's planned cities alone at 3.6k and 5k", () => {
    expect(sprawlMult(0.115 * 3600, 3600)).toBe(1);   // planner at 3.6k
    expect(sprawlMult(0.105 * 5000, 5000)).toBe(1);   // planner at 5k
    expect(sprawlMult(0.109 * 3600, 3600)).toBe(1);   // chaser at 3.6k
  });

  it('rises smoothly with population and with road: no cliff', () => {
    // Up to +0.25 a step of 100 people. For the lab's sprawler (0.185 road tiles a head at $0.32 a day each), one more
    // resident adds at most about $0.71 a day of road upkeep (just under 3,600, the multiplier still rising), which is
    // still less than the roughly $1.08 a day that resident pays in. So growing never costs money by itself.
    let last = 1;
    for (let pop = S.fadeFrom; pop <= S.fadeTo; pop += 100) {
      const m = sprawlMult(0.185 * pop, pop);
      expect(m).toBeGreaterThanOrEqual(last);
      expect(m - last).toBeLessThan(0.25);
      last = m;
    }
  });

  it('is off when disabled', () => {
    Object.assign(S, { enabled: false });
    try { expect(sprawlMult(0.3 * 6000, 6000)).toBe(1); } finally { Object.assign(S, { enabled: true }); }
  });
});

describe('sprawl: frontage in the index', () => {
  it('counts road tiles with a zoned tile to a side, once each; a bare road is not frontage', () => {
    const w = land();
    for (let x = 2; x < 12; x++) w.layers.roadClass[w.grid.idx(x, 5)] = ROAD_STREET;   // 10 tiles
    expect(w.index.frontageCount).toBe(0);
    w.layers.zone[w.grid.idx(3, 4)] = ZONE_R;
    w.layers.zone[w.grid.idx(3, 6)] = ZONE_C;      // the same road tile from the other side
    w.layers.zone[w.grid.idx(7, 6)] = ZONE_I;
    w.layers.zone[w.grid.idx(20, 20)] = ZONE_R;    // on no road
    w.layers.zone[w.grid.idx(12, 4)] = ZONE_R;     // diagonal to the road's end: not beside it
    expect(w.index.frontageCount).toBe(2);
  });
});

describe('sprawl: the money', () => {
  /** `homes` level-3 homes, and `roadLen` tiles of street in rows, every tile of it fronted by a zoned tile. */
  function town(roadLen: number, homes: number): World {
    const w = land(80);
    for (let k = 0; k < roadLen; k++) {
      const x = 1 + (k % 78), y = 2 + 3 * Math.floor(k / 78);
      w.layers.roadClass[w.grid.idx(x, y)] = ROAD_STREET;
      w.layers.zone[w.grid.idx(x, y - 1)] = ZONE_I;
    }
    let placed = 0;
    for (let y = 50; y < 78 && placed < homes; y++) for (let x = 1; x < 78 && placed < homes; x++) {
      const i = w.grid.idx(x, y);
      w.layers.zone[i] = ZONE_R; w.layers.devLevel[i] = 3; placed++;
    }
    expect(placed).toBe(homes);
    return w;
  }
  const perHome = BALANCE.growth.popPerLevel[3];
  const street = BALANCE.roadClasses[1].maintenance;

  it('a spread-out city pays more for the same road; the Budget splits the extra out and still adds up', () => {
    const homes = Math.ceil((S.fadeTo + 500) / perHome);
    const dense = town(200, homes), spread = town(1000, homes);
    for (const w of [dense, spread]) { w.tick++; new EconomySystem().update(w); }
    const pop = dense.stats.population;
    expect(pop).toBeGreaterThan(S.fadeTo);
    expect(dense.index.frontageCount).toBe(200);
    expect(200 / pop).toBeLessThan(S.target);
    expect(roadUpkeep(dense)).toEqual({ mult: 1, extra: 0 });
    expect(budgetLines(dense).sprawl).toBe(0);

    const want = sprawlMult(1000, pop);
    expect(want).toBeGreaterThan(1.5);
    const r = roadUpkeep(spread);
    expect(r.mult).toBeCloseTo(want, 12);
    expect(r.extra).toBeCloseTo(1000 * street * (want - 1), 9);
    const l = budgetLines(spread);
    expect(l.sprawl).toBeCloseTo(r.extra, 9);
    expect(l.upkeep).toBeCloseTo(1000 * street, 9);
    expect(l.tax + l.visitors + l.farms + l.other - l.upkeep - l.sprawl - l.running - l.ordinances).toBeCloseTo(l.net, 6);
    expect(spread.budget.expenses - dense.budget.expenses).toBeCloseTo(800 * street + r.extra, 9);
  });

  it('a town under the fade pays plain upkeep however much road it has', () => {
    const w = town(1000, 10);
    w.tick++; new EconomySystem().update(w);
    expect(roadUpkeep(w).mult).toBe(1);
  });
});

describe('service reward: land value per service kind', () => {
  function settle(cover: (w: World, i: number) => void): { home: number; shop: number; factory: number; w: World } {
    const w = land(24);
    const at = { home: w.grid.idx(5, 5), shop: w.grid.idx(10, 5), factory: w.grid.idx(18, 18) };
    w.layers.zone[at.home] = ZONE_R; w.layers.zone[at.shop] = ZONE_C; w.layers.zone[at.factory] = ZONE_I;
    for (const i of Object.values(at)) { w.layers.devLevel[i] = 1; cover(w, i); }
    const lv = new LandValueSystem();
    for (let k = 0; k < 60; k++) { w.tick = k * BALANCE.growth.tickInterval; lv.update(w); }
    return { home: w.layers.landValue[at.home], shop: w.layers.landValue[at.shop], factory: w.layers.landValue[at.factory], w };
  }
  const LV = BALANCE.landValue;

  // Shipped at 0 (off: balance.ts says why). The mechanism is tested switched on, at the first pass's +4 a kind.
  const kinds = ['policeBonus', 'fireBonus', 'schoolBonus', 'hospitalBonus'] as const;
  const shipped = Object.fromEntries(kinds.map((k) => [k, LV[k]]));
  beforeEach(() => { Object.assign(LV, Object.fromEntries(kinds.map((k) => [k, 4]))); });
  afterEach(() => { Object.assign(LV, shipped); });

  it('is off as shipped: a covered home gets the first-service bonus only, and Inspect counts the kinds with no points', () => {
    Object.assign(LV, shipped);
    for (const k of kinds) expect(LV[k]).toBe(0);
    const all = settle((w, i) => { w.layers.services[i] = 1; w.layers.fireStation[i] = 1; w.layers.police[i] = 1; w.layers.school[i] = 1; w.layers.hospital[i] = 1; });
    const park = settle((w, i) => { w.layers.services[i] = 1; });
    expect(all.home).toBe(park.home);
    expect(landValueServices(all.w, 5, 5)).toEqual({ n: 4, points: 0 });
    expect(landValueServices(park.w, 5, 5)).toBeNull();
  });

  it('each kind covering a home or shop adds its bonus on top of the first-service bonus; industry gets none', () => {
    const one = settle((w, i) => { w.layers.services[i] = 1; w.layers.fireStation[i] = 1; });
    const all = settle((w, i) => { w.layers.services[i] = 1; w.layers.fireStation[i] = 1; w.layers.police[i] = 1; w.layers.school[i] = 1; w.layers.hospital[i] = 1; });
    const park = settle((w, i) => { w.layers.services[i] = 1; });
    const none = settle(() => {});
    const three = LV.policeBonus + LV.schoolBonus + LV.hospitalBonus;
    expect(one.home - park.home).toBe(LV.fireBonus);
    expect(all.home - one.home).toBe(three);
    expect(all.shop - one.shop).toBe(three);
    expect(all.factory).toBe(park.factory);
    expect(Math.abs(park.home - none.home - LV.serviceBonus)).toBeLessThanOrEqual(1);   // (eased in whole steps)
    expect(landValueServices(all.w, 5, 5)).toEqual({ n: 4, points: LV.fireBonus + three });
    expect(landValueServices(one.w, 10, 5)).toEqual({ n: 1, points: LV.fireBonus });
    expect(landValueServices(park.w, 5, 5)).toBeNull();
    expect(landValueServices(all.w, 18, 18)).toBeNull();
  });
});
