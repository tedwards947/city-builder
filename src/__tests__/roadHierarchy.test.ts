// Road hierarchy prototype (sim/roadHierarchy.ts): homes like quiet streets, shops like busy roads; off changes nothing.
import { describe, it, expect, beforeEach, afterEach } from 'vitest';
import { World } from '../sim/World';
import { BALANCE } from '../data/balance';
import { updateRoadFeel, roadLandValue, roadGrowthMult, busyAt, roadFeelIfAny, jamShares } from '../sim/roadHierarchy';
import { LandValueSystem } from '../sim/systems/LandValueSystem';
import { ZONE_R, ZONE_C, ROAD_STREET, ROAD_AVENUE, TERRAIN_WATER } from '../sim/constants';

const H = BALANCE.roads.hierarchy as { enabled: boolean };

function dryOrigin(w: World, size: number): { x: number; y: number } {
  for (let y = 2; y + size < w.grid.height; y++) for (let x = 2; x + size < w.grid.width; x++) {
    let ok = true;
    for (let dy = 0; dy < size && ok; dy++) for (let dx = 0; dx < size; dx++) if (w.getTerrain(x + dx, y + dy) === TERRAIN_WATER) { ok = false; break; }
    if (ok) return { x, y };
  }
  throw new Error('no dry land');
}

describe('road hierarchy', () => {
  let w: World, o: { x: number; y: number }, idx: (dx: number, dy: number) => number;
  // A street along row 0 and an avenue along row 6, homes and shops beside each.
  beforeEach(() => {
    H.enabled = true;
    w = new World(64, 64, 3);
    o = dryOrigin(w, 12);
    idx = (dx, dy) => w.grid.idx(o.x + dx, o.y + dy);
    for (let dx = 0; dx < 12; dx++) { w.setRoad(o.x + dx, o.y, ROAD_STREET); w.setRoad(o.x + dx, o.y + 6, ROAD_AVENUE); }
    w.setZone(o.x + 2, o.y + 1, ZONE_R);   // home on the street, 5 tiles from the avenue
    w.setZone(o.x + 4, o.y + 5, ZONE_R);   // home beside the avenue
    w.setZone(o.x + 4, o.y + 3, ZONE_R);   // home with no road beside it, 3 tiles from the avenue (out of reach)
    w.setZone(o.x + 6, o.y + 1, ZONE_C);   // shop on the street
    w.setZone(o.x + 8, o.y + 7, ZONE_C);   // shop beside the avenue
  });
  afterEach(() => { H.enabled = false; });

  const jam = (load: number) => { for (let dx = 0; dx < 12; dx++) w.layers.congestion[idx(dx, 6)] = load; };

  it('a quiet street home gets the full bonus; a home beside a jammed avenue loses noisePenalty; a shop there gains shopBonus, one on a street loses quietShopPenalty', () => {
    jam(255);
    const f = updateRoadFeel(w);
    expect(busyAt(w, idx(0, 6))).toBe(1);
    expect(roadLandValue(w, f, idx(2, 1))).toBeCloseTo(BALANCE.roads.hierarchy.quietBonus);
    expect(roadLandValue(w, f, idx(4, 5))).toBeCloseTo(-BALANCE.roads.hierarchy.noisePenalty);
    expect(roadLandValue(w, f, idx(8, 7))).toBeCloseTo(BALANCE.roads.hierarchy.shopBonus);
    expect(roadLandValue(w, f, idx(6, 1))).toBeCloseTo(-BALANCE.roads.hierarchy.quietShopPenalty);
    expect(roadGrowthMult(w, idx(2, 1))).toBeGreaterThan(1);
    expect(roadGrowthMult(w, idx(4, 5))).toBeLessThan(1);
    expect(roadGrowthMult(w, idx(8, 7))).toBeGreaterThan(1);
  });

  it('noise scales with the trips the avenue carries: an empty avenue does nothing, a light one a little', () => {
    jam(0);
    let f = updateRoadFeel(w);
    expect(roadLandValue(w, f, idx(4, 5))).toBe(0);
    expect(roadLandValue(w, f, idx(8, 7))).toBeCloseTo(-BALANCE.roads.hierarchy.quietShopPenalty);   // no passing trade
    jam(32);   // 1/8 full: 10 trips of the 80 that count as busy
    f = updateRoadFeel(w);
    const light = roadLandValue(w, f, idx(4, 5));
    expect(light).toBeLessThan(0);
    expect(light).toBeGreaterThan(-BALANCE.roads.hierarchy.noisePenalty / 4);
  });

  it('noise falls off with distance and stops past reach', () => {
    jam(255);
    const f = updateRoadFeel(w);
    expect(f.noise[idx(4, 5)]).toBe(1);
    expect(f.noise[idx(4, 4)]).toBeCloseTo(0.5);
    expect(f.noise[idx(4, 3)]).toBe(0);
  });

  it('jams weigh as before when shipped (streetJamShare 1); the knob still lightens a street\'s jam penalty', () => {
    // Shipped (owner 2026-12-07, option A): the jam penalty as before. The prototype's 0.5 tripled early income.
    const HJ = BALANCE.roads.hierarchy as { streetJamShare: number };
    expect(HJ.streetJamShare).toBe(1);
    expect(jamShares()).toEqual([0, 1, 1, 1]);
    const shipped = HJ.streetJamShare;
    HJ.streetJamShare = 0.5;
    const s = jamShares();
    expect(s[ROAD_STREET]).toBe(0.5);
    expect(s[ROAD_AVENUE]).toBe(1);
    expect(s[3]).toBe(1);
    // At 0.5 a home beside a jammed street keeps more land value with the hierarchy on.
    const run = (on: boolean) => {
      H.enabled = on;
      const x = new World(64, 64, 3);
      for (let dx = 0; dx < 12; dx++) x.setRoad(o.x + dx, o.y, ROAD_STREET);
      x.setZone(o.x + 4, o.y + 1, ZONE_R);
      for (let dx = 0; dx < 12; dx++) x.layers.congestion[x.grid.idx(o.x + dx, o.y)] = 255;
      const sys = new LandValueSystem();
      for (let k = 0; k < 40; k++) { sys.update(x); x.tick += BALANCE.growth.tickInterval; }
      return x.layers.landValue[x.grid.idx(o.x + 4, o.y + 1)];
    };
    try {
      expect(run(true) - run(false)).toBeGreaterThan(20);   // off: 60 − 89 jam, held at 0; on: 60 − 45 + 10 quiet
    } finally { HJ.streetJamShare = shipped; }
  });

  it('off: nothing is worked out, growth is ×1, and land value is exactly as before', () => {
    jam(255);
    H.enabled = false;
    const a = new World(64, 64, 3), b = new World(64, 64, 3);
    for (const x of [a, b]) for (let dx = 0; dx < 12; dx++) { x.setRoad(o.x + dx, o.y + 6, ROAD_AVENUE); x.setZone(o.x + dx, o.y + 5, ZONE_R); }
    new LandValueSystem().update(a);
    expect(roadFeelIfAny(a)).toBeNull();
    expect(roadGrowthMult(a, idx(4, 5))).toBe(1);
    H.enabled = true;
    new LandValueSystem().update(b);
    H.enabled = false;
    new LandValueSystem().update(b);   // the next run off undoes nothing it should not: compare a fresh off run
    const c = new World(64, 64, 3);
    for (let dx = 0; dx < 12; dx++) { c.setRoad(o.x + dx, o.y + 6, ROAD_AVENUE); c.setZone(o.x + dx, o.y + 5, ZONE_R); }
    new LandValueSystem().update(c);
    expect(Array.from(c.layers.landValue)).toEqual(Array.from(a.layers.landValue));
  });
});
