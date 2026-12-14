// Country roads and countryside farmsteads (sim/countryRoads.ts): where they are, that they are scenery (no
// road tiles) until their plot is bought, that they join the highway from the edge, and that a bought
// farmstead is alive at once.

import { describe, it, expect, afterEach } from 'vitest';
import { World } from '../sim/World';
import { BALANCE } from '../data/balance';
import { ROAD_NONE, ROAD_STREET, ROAD_HIGHWAY, TERRAIN_WATER, VEG_NONE, BUILDING_FARMSTEAD } from '../sim/constants';
import { startAnnex, ownedMask, buyPlot, plots, plotAt } from '../sim/annex';
import { farmStatus, farmsteadCells, cellWithin, FIELD_CELL } from '../sim/farmland';
import { serialize, deserialize } from '../persistence/Serializer';
import type { MapType } from '../sim/terrainGen';

const shipped = { ...BALANCE.annex };
afterEach(() => { Object.assign(BALANCE.annex, shipped); });

function game(seed: number, mapType: MapType = 'coastal', size = 256): World {
  Object.assign(BALANCE.annex, { enabled: true });
  const w = new World(size, size, seed, { mapType });
  startAnnex(w);
  return w;
}
/** The country road tiles (scenery). */
const country = (w: World): number[] => { const r = w.annex!.roads; return r ? [...r.keys()].filter((i) => r[i] === 1) : []; };
const streetTiles = (w: World): number[] => [...w.layers.roadClass.keys()].filter((i) => w.layers.roadClass[i] === ROAD_STREET);

describe('country roads', () => {
  it('are on the section lines, on dry land the city does not own, all joined to the highway from the edge (or to the city\'s land, when the highway is all on it)', () => {
    for (const seed of [5, 11, 23, 42]) {
      const w = game(seed), W = 256, mask = ownedMask(w)!, laid = country(w), roads = w.annex!.roads!;
      expect(laid.length).toBeGreaterThan(0);
      const L = FIELD_CELL * BALANCE.annex.country.roadEvery;
      let offLine = 0;
      for (const i of laid) {
        expect(mask[i]).toBe(0);
        expect(w.layers.terrain[i]).not.toBe(TERRAIN_WATER);
        expect(w.layers.vegetation[i]).toBe(VEG_NONE);
        if (!((i % W) % L === 0 || Math.floor(i / W) % L === 0)) offLine++;
      }
      expect(offLine).toBeLessThan(L);                              // at most the one spur to the highway
      // Every country road is reached from the highway over road tiles and country roads.
      const seen = new Uint8Array(W * W), queue: number[] = [];
      const edgeStart = !w.layers.roadClass.some((r, i) => r === ROAD_HIGHWAY && mask[i] === 0);
      for (let i = 0; i < W * W; i++) if (w.layers.roadClass[i] === ROAD_HIGHWAY || (edgeStart && mask[i] === 1)) { seen[i] = 1; queue.push(i); }
      expect(queue.length).toBeGreaterThan(0);
      for (let h = 0; h < queue.length; h++) {
        const i = queue[h], x = i % W;
        for (const j of [x > 0 ? i - 1 : -1, x < W - 1 ? i + 1 : -1, i - W, i + W]) {
          if (j >= 0 && j < W * W && !seen[j] && (roads[j] === 1 || (edgeStart && mask[j] === 1))) { seen[j] = 1; queue.push(j); }
        }
      }
      for (const i of laid) expect(seen[i]).toBe(1);
    }
  });

  it('are scenery: no road tile, nothing in the road index, until the land is bought', () => {
    const w = game(5);
    expect(country(w).length).toBeGreaterThan(500);
    expect(streetTiles(w)).toEqual([]);
    for (const i of country(w)) expect(w.layers.roadClass[i]).toBe(ROAD_NONE);
    const highway = w.layers.roadClass.reduce((n, r) => n + (r === ROAD_HIGHWAY ? 1 : 0), 0);
    expect(w.index.roadCount).toBe(highway);
  });

  it('are the same for the same seed, and there are none with annexing off', () => {
    const a = game(5), b = game(5);
    expect(country(a)).toEqual(country(b));
    expect(a.annex!.farmsteads).toEqual(b.annex!.farmsteads);
    Object.assign(BALANCE.annex, { enabled: false });
    const plain = new World(256, 256, 5, { mapType: 'coastal' });
    startAnnex(plain);
    expect(plain.annex).toBeNull();
    expect(streetTiles(plain)).toEqual([]);
  });

  it('are saved and loaded; a save from when they were real street tiles has them made scenery', () => {
    const w = game(11);
    const snap = serialize(w);
    expect(snap.annex!.roads!.length).toBeLessThan(country(w).length);   // runs, not tiles
    const back = deserialize(snap);
    expect(country(back)).toEqual(country(w));
    expect(streetTiles(back)).toEqual([]);
    // As #881 saved it: street tiles on the map, no `roads` in the annex data.
    const old = game(11);
    for (const i of country(old)) old.setRoad(i % 256, Math.floor(i / 256), ROAD_STREET);
    old.annex!.roads = undefined;
    const oldSnap = serialize(old);
    expect(oldSnap.annex!.roads).toBeUndefined();
    const fixed = deserialize(oldSnap);
    expect(streetTiles(fixed)).toEqual([]);
    expect(country(fixed)).toEqual(country(w));
    // A damaged list is dropped, and the save still loads.
    expect(deserialize({ ...snap, annex: { ...snap.annex!, roads: [5, 5] } }).annex!.roads).toBeUndefined();
  });
});

describe('countryside farmsteads', () => {
  it('the roads reach across the map whatever the start: no pocket by the map\'s edge', () => {
    // 256 lakes 8 and 512 coastal 5 start near the edge: the highway alone joined 30 tiles of road there.
    for (const [seed, type, size] of [[8, 'lakes', 256], [10, 'random', 256], [5, 'coastal', 512]] as [number, MapType, number][]) {
      const w = game(seed, type, size);
      expect(country(w).length).toBeGreaterThan(size * 3);
      expect(w.annex!.farmsteads.length).toBeGreaterThan(4);
    }
  });

  it('stand on land not owned, beside a country road, each with cells of its own', () => {
    let total = 0;
    for (const seed of [5, 11, 23, 42]) {
      const w = game(seed), W = 256, mask = ownedMask(w)!, used = new Set<number>(), roads = w.annex!.roads!;
      for (const f of w.annex!.farmsteads) {
        total++;
        const yard = [f.y * W + f.x, f.y * W + f.x + 1, (f.y + 1) * W + f.x, (f.y + 1) * W + f.x + 1];
        for (const i of yard) { expect(mask[i]).toBe(0); expect(roads[i]).toBe(0); expect(w.layers.terrain[i]).not.toBe(TERRAIN_WATER); }
        expect([yard[0] - 1, yard[2] - 1, yard[0] - W, yard[1] - W].some((i) => roads[i] === 1)).toBe(true);
        expect(w.canPlaceBuilding(f.x, f.y, BUILDING_FARMSTEAD)).toBe(true);
        // It works whole cells of its own plot, at least two, and no other works them.
        const plot = plotAt(w, yard[0]), cells = farmsteadCells(w, f.x, f.y).filter((q) => cellWithin(w, q, plot));
        expect(cells.length).toBeGreaterThanOrEqual(BALANCE.annex.country.minCells);
        for (const q of cells) { expect(used.has(q)).toBe(false); used.add(q); }
      }
      const s = farmStatus(w);
      if (w.annex!.farmsteads.length > 0) expect(s.country.some((v) => v === 1)).toBe(true);
      for (const i of country(w)) expect(s.country[i] ?? 0).toBe(0);   // a country road is no field
      // Every countryside field is in a cell one of them works: whole cells of one plot, never cut by a border.
      const cols = Math.ceil(W / FIELD_CELL);
      s.country.forEach((v, i) => { if (v) expect(used.has(Math.floor(Math.floor(i / W) / FIELD_CELL) * cols + Math.floor((i % W) / FIELD_CELL))).toBe(true); });
      expect(s.tiles).toBe(0);                                      // none is the city's yet
    }
    expect(total).toBeGreaterThan(4);
  });

  it('are found on a leafy map too: trees on farmland do not rule a farmstead out, and its cells are cleared of them', () => {
    let total = 0;
    for (const seed of [5, 11, 23, 42]) {
      Object.assign(BALANCE.annex, { enabled: true });
      const w = new World(256, 256, seed, { mapType: 'coastal', vegAmount: 'high' });
      startAnnex(w);
      total += w.annex!.farmsteads.length;
      const s = farmStatus(w);
      for (const f of w.annex!.farmsteads) expect(w.layers.vegetation[f.y * 256 + f.x]).toBe(VEG_NONE);
      if (w.annex!.farmsteads.length > 0) expect(s.country.some((v) => v === 1)).toBe(true);
    }
    expect(total).toBeGreaterThan(4);
  });

  it('is alive at once when its plot is bought: the plot\'s country roads are streets from then on', () => {
    const w = game(5);
    w.budget.money = 1e12; w.budget.politicalCapital = 1e9;
    const a = w.annex!, before = a.farmsteads.length, roadsBefore = country(w).length;
    expect(before).toBeGreaterThan(0);
    // Buy outward until a plot with a farmstead is the city's.
    for (let k = 0; k < a.count && farmStatus(w).farms === 0; k++) {
      const next = plots(w).find((p) => !p.owned && p.neighbors.some((q) => a.owned[q] === 1));
      if (!next) break;
      expect(buyPlot(w, next.id)).toBeNull();
    }
    const s = farmStatus(w), mask = ownedMask(w)!;
    expect(s.farms).toBeGreaterThan(0);
    expect(s.aliveFarms).toBe(s.farms);
    expect(s.alive).toBeGreaterThan(0);
    expect(a.farmsteads.length).toBe(before - s.farms);
    const streets = streetTiles(w);
    expect(streets.length).toBeGreaterThan(0);
    for (const i of streets) expect(mask[i]).toBe(1);               // real streets only on the city's land
    for (const i of country(w)) expect(mask[i]).toBe(0);            // scenery only off it
    expect(streets.length + country(w).length).toBe(roadsBefore);
  });
});
