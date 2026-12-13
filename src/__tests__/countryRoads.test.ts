// Country roads and countryside farmsteads (sim/countryRoads.ts): where they are laid, that they join the
// highway from the edge, and that a bought farmstead is alive at once.

import { describe, it, expect, afterEach } from 'vitest';
import { World } from '../sim/World';
import { BALANCE } from '../data/balance';
import { ROAD_NONE, ROAD_STREET, ROAD_HIGHWAY, TERRAIN_WATER, BUILDING_FARMSTEAD } from '../sim/constants';
import { startAnnex, ownedMask, buyPlot, plots } from '../sim/annex';
import { farmStatus, farmsteadCells, FIELD_CELL } from '../sim/farmland';
import { EconomySystem } from '../sim/systems/EconomySystem';
import type { MapType } from '../sim/terrainGen';

const shipped = { ...BALANCE.annex };
afterEach(() => { Object.assign(BALANCE.annex, shipped); });

function game(seed: number, mapType: MapType = 'coastal', size = 256): World {
  Object.assign(BALANCE.annex, { enabled: true });
  const w = new World(size, size, seed, { mapType });
  startAnnex(w);
  return w;
}
const streets = (w: World): number[] => [...w.layers.roadClass.keys()].filter((i) => w.layers.roadClass[i] === ROAD_STREET);

describe('country roads', () => {
  it('are streets on the section lines, on dry land the city does not own, all joined to the highway from the edge (or to the city\'s land, when the highway is all on it)', () => {
    let withRoads = 0;
    for (const seed of [5, 11, 23, 42]) {
      const w = game(seed), W = 256, mask = ownedMask(w)!, laid = streets(w);
      if (laid.length === 0) continue;
      withRoads++;
      const L = FIELD_CELL * BALANCE.annex.country.roadEvery;
      let offLine = 0;
      for (const i of laid) {
        expect(mask[i]).toBe(0);
        expect(w.layers.terrain[i]).not.toBe(TERRAIN_WATER);
        if (!((i % W) % L === 0 || Math.floor(i / W) % L === 0)) offLine++;
      }
      expect(offLine).toBeLessThan(L);                              // at most the one spur to the highway
      // Every street is reached from the highway over road tiles.
      const seen = new Uint8Array(W * W), queue: number[] = [];
      const edgeStart = !w.layers.roadClass.some((r, i) => r === ROAD_HIGHWAY && mask[i] === 0);
      for (let i = 0; i < W * W; i++) if (w.layers.roadClass[i] === ROAD_HIGHWAY || (edgeStart && mask[i] === 1)) { seen[i] = 1; queue.push(i); }
      expect(queue.length).toBeGreaterThan(0);
      for (let h = 0; h < queue.length; h++) {
        const i = queue[h], x = i % W;
        for (const j of [x > 0 ? i - 1 : -1, x < W - 1 ? i + 1 : -1, i - W, i + W]) {
          if (j >= 0 && j < W * W && !seen[j] && (w.layers.roadClass[j] !== ROAD_NONE || (edgeStart && mask[j] === 1))) { seen[j] = 1; queue.push(j); }
        }
      }
      for (const i of laid) expect(seen[i]).toBe(1);
    }
    expect(withRoads).toBe(4);
  });

  it('cost the city nothing while the land is not its own', () => {
    const w = game(5);
    expect(streets(w).length).toBeGreaterThan(0);
    new EconomySystem().update(w);
    const withThem = w.budget.expenses;
    for (const i of streets(w)) w.setRoad(i % 256, Math.floor(i / 256), ROAD_NONE);
    new EconomySystem().update(w);
    expect(w.budget.expenses).toBe(withThem);
  });

  it('are the same for the same seed, and there are none with annexing off', () => {
    const a = game(5), b = game(5);
    expect(streets(a)).toEqual(streets(b));
    expect(a.annex!.farmsteads).toEqual(b.annex!.farmsteads);
    Object.assign(BALANCE.annex, { enabled: false });
    const plain = new World(256, 256, 5, { mapType: 'coastal' });
    startAnnex(plain);
    expect(plain.annex).toBeNull();
    expect(streets(plain)).toEqual([]);
  });
});

describe('countryside farmsteads', () => {
  it('stand on land not owned, beside a street, each with cells of its own', () => {
    let total = 0;
    for (const seed of [5, 11, 23, 42]) {
      const w = game(seed), W = 256, mask = ownedMask(w)!, used = new Set<number>();
      for (const f of w.annex!.farmsteads) {
        total++;
        const yard = [f.y * W + f.x, f.y * W + f.x + 1, (f.y + 1) * W + f.x, (f.y + 1) * W + f.x + 1];
        for (const i of yard) { expect(mask[i]).toBe(0); expect(w.layers.roadClass[i]).toBe(ROAD_NONE); expect(w.layers.terrain[i]).not.toBe(TERRAIN_WATER); }
        expect([yard[0] - 1, yard[2] - 1, yard[0] - W, yard[1] - W].some((i) => w.layers.roadClass[i] === ROAD_STREET)).toBe(true);
        expect(w.canPlaceBuilding(f.x, f.y, BUILDING_FARMSTEAD)).toBe(true);
        for (const q of farmsteadCells(w, f.x, f.y)) { expect(used.has(q)).toBe(false); used.add(q); }
      }
      if (w.annex!.farmsteads.length > 0) expect(farmStatus(w).country.some((v) => v === 1)).toBe(true);
      expect(farmStatus(w).tiles).toBe(0);                          // none is the city's yet
    }
    expect(total).toBeGreaterThan(4);
  });

  it('is alive at once when its plot is bought', () => {
    const w = game(5);
    w.budget.money = 1e12; w.budget.politicalCapital = 1e9;
    const a = w.annex!, before = a.farmsteads.length;
    expect(before).toBeGreaterThan(0);
    // Buy outward until a plot with a farmstead is the city's.
    for (let k = 0; k < a.count && farmStatus(w).farms === 0; k++) {
      const next = plots(w).find((p) => !p.owned && p.neighbors.some((q) => a.owned[q] === 1));
      if (!next) break;
      expect(buyPlot(w, next.id)).toBeNull();
    }
    const s = farmStatus(w);
    expect(s.farms).toBeGreaterThan(0);
    expect(s.aliveFarms).toBe(s.farms);
    expect(s.alive).toBeGreaterThan(0);
    expect(a.farmsteads.length).toBe(before - s.farms);
  });
});
