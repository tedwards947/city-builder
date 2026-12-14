// Country roads and countryside farmsteads (sim/countryRoads.ts; docs/COUNTRYSIDE_ECOSYSTEM.md §4–5): section farms
// by a rule, the roads that serve them, no dead ends, streets through the city's own land, scenery until a plot is
// bought, and a bought farmstead alive at once. Each rule's test is named RULE.

import { describe, it, expect, afterEach } from 'vitest';
import { World } from '../sim/World';
import { BALANCE } from '../data/balance';
import { ROAD_NONE, ROAD_STREET, ROAD_HIGHWAY, TERRAIN_WATER, VEG_NONE, BUILDING_FARMSTEAD } from '../sim/constants';
import { startAnnex, ownedMask, buyPlot, plots, plotAt } from '../sim/annex';
import { crossingFrom } from '../sim/connections';
import { GROUND_FARMLAND, GROUND_FOREST, GROUND_DESERT, GROUND_SCRUB } from '../sim/countryside';
import { farmStatus, farmsteadCells, cellWithin, FIELD_CELL } from '../sim/farmland';
import { serialize, deserialize } from '../persistence/Serializer';
import type { MapType } from '../sim/terrainGen';

const shipped = { ...BALANCE.annex };
afterEach(() => { Object.assign(BALANCE.annex, shipped); });

function game(seed: number, mapType: MapType = 'coastal', size = 256, countryside: 'farmland' | 'mixed' | 'dry' | 'verydry' = 'farmland'): World {
  Object.assign(BALANCE.annex, { enabled: true });
  const w = new World(size, size, seed, { mapType, countryside });
  startAnnex(w);
  return w;
}
/** The country road tiles (scenery). */
const country = (w: World): number[] => { const r = w.annex!.roads; return r ? [...r.keys()].filter((i) => r[i] === 1) : []; };
const streetTiles = (w: World): number[] => [...w.layers.roadClass.keys()].filter((i) => w.layers.roadClass[i] === ROAD_STREET);

/** The four tiles of a countryside farmstead's yard. */
const yardOf = (f: { x: number; y: number }, W: number): number[] => [f.y * W + f.x, f.y * W + f.x + 1, (f.y + 1) * W + f.x, (f.y + 1) * W + f.x + 1];
const L = FIELD_CELL * BALANCE.annex.country.roadEvery;
const MAPS: [number, MapType][] = [[5, 'coastal'], [11, 'coastal'], [23, 'river'], [42, 'lakes'], [4, 'island']];
const groundAtTile = (w: World, i: number): number => { const a = w.annex!, W = w.grid.width; return a.ground[Math.floor(Math.floor(i / W) / a.size) * a.cols + Math.floor((i % W) / a.size)]; };

describe('country roads', () => {
  it('are on the section lines, on dry land the city does not own, with no tree on them', () => {
    for (const [seed, type] of MAPS) {
      const w = game(seed, type), W = 256, mask = ownedMask(w)!, laid = country(w);
      expect(laid.length, type).toBeGreaterThan(0);
      let offLine = 0;
      for (const i of laid) {
        expect(mask[i]).toBe(0);
        expect(w.layers.terrain[i]).not.toBe(TERRAIN_WATER);
        expect(w.layers.vegetation[i]).toBe(VEG_NONE);
        if (!((i % W) % L === 0 || Math.floor(i / W) % L === 0)) offLine++;
      }
      expect(offLine).toBeLessThan(L);                              // at most the one spur to the hub
    }
  });

  it('RULE: every road is joined to the hub (the highway from the edge; on an island, where the bridge lands) over roads and streets', () => {
    for (const [seed, type] of MAPS) {
      const w = game(seed, type), W = 256, roads = w.annex!.roads!, laid = country(w);
      const seen = new Uint8Array(W * W), queue: number[] = [];
      for (let i = 0; i < W * W; i++) if (w.layers.roadClass[i] === ROAD_HIGHWAY) { seen[i] = 1; queue.push(i); }
      if (queue.length === 0) { const sea = crossingFrom(w, w.connections[0]), landing = sea[sea.length - 1]; seen[landing] = 1; queue.push(landing); }
      expect(queue.length).toBeGreaterThan(0);
      for (let h = 0; h < queue.length; h++) {
        const i = queue[h], x = i % W;
        for (const j of [x > 0 ? i - 1 : -1, x < W - 1 ? i + 1 : -1, i - W, i + W]) {
          if (j >= 0 && j < W * W && !seen[j] && (roads[j] === 1 || w.layers.roadClass[j] !== ROAD_NONE)) { seen[j] = 1; queue.push(j); }
        }
      }
      for (const i of laid) expect(seen[i], type).toBe(1);
      for (const i of streetTiles(w)) expect(seen[i], type).toBe(1);
    }
  });

  it('RULE: no dead ends: a road ends only at a farmstead\'s gate, at another road or street, at the hub or at the map\'s edge', () => {
    let ends = 0;
    for (const [seed, type] of [...MAPS, [8, 'lakes'], [3, 'bay']] as [number, MapType][]) for (const choice of ['farmland', 'dry'] as const) {
      const w = game(seed, type, 256, choice), W = 256, a = w.annex!, roads = a.roads;
      if (!roads) continue;
      const gates = new Set<number>();
      for (const f of a.farmsteads) { const y = yardOf(f, W); gates.add(y[0] - 1); gates.add(y[0] - W); }
      const hub = new Set<number>();
      const sea = w.connections.map((c) => crossingFrom(w, c)).find((l) => l.length > 0);
      if (sea) hub.add(sea[sea.length - 1]);
      const road = (j: number): boolean => j >= 0 && j < W * W && (roads[j] === 1 || w.layers.roadClass[j] !== ROAD_NONE || hub.has(j));
      for (const i of country(w)) {
        const x = i % W, y = (i - x) / W;
        let k = x === 0 || y === 0 || x === W - 1 || y === W - 1 ? 1 : 0;
        for (const j of [x > 0 ? i - 1 : -1, x < W - 1 ? i + 1 : -1, i - W, i + W]) if (road(j)) k++;
        if (k >= 2) continue;
        ends++;
        expect(gates.has(i), `${type} ${choice} ${x},${y}`).toBe(true);
      }
    }
    expect(ends).toBeGreaterThan(0);                                // some roads do end at a farm's gate
  });

  it('RULE: where a road runs through the city\'s own land it is a real street; everywhere else it is scenery (no road tile, nothing in the road index)', () => {
    let streets = 0;
    for (const [seed, type] of MAPS) {
      const w = game(seed, type), mask = ownedMask(w)!;
      for (const i of country(w)) expect(w.layers.roadClass[i]).toBe(ROAD_NONE);
      for (const i of streetTiles(w)) {
        streets++;
        expect(mask[i]).toBe(1);                                      // streets only on the city's land
        expect(w.annex!.roads![i]).toBe(0);
      }
      const highway = w.layers.roadClass.reduce((n, r) => n + (r === ROAD_HIGHWAY ? 1 : 0), 0);
      expect(w.index.roadCount).toBe(highway + streetTiles(w).length);
    }
    expect(streets).toBeGreaterThan(0);
    expect(country(game(5)).length).toBeGreaterThan(500);
  });

  it('RULE: no long lonely roads: a long stretch over forest, scrub or desert must serve enough farmsteads, or they are not placed', () => {
    const wildOn = (w: World): number => country(w).filter((i) => { const g = groundAtTile(w, i); return g === GROUND_FOREST || g === GROUND_SCRUB || g === GROUND_DESERT; }).length;
    const C = BALANCE.annex.country as { wildFree: number; wildPerFarm: number }, was = { ...C };
    const make = (free: number, per: number): World => { C.wildFree = free; C.wildPerFarm = per; const w = game(3003, 'river', 256, 'dry'); Object.assign(C, was); return w; };
    const shippedMap = make(was.wildFree, was.wildPerFarm), strict = make(0, 0.001), any = make(1e9, 1);
    // Strict: no road crosses wild ground at all. Anything goes: the most roads and farms. Shipped: between.
    expect(wildOn(strict)).toBe(0);
    expect(strict.annex!.farmsteads.length).toBeLessThanOrEqual(shippedMap.annex!.farmsteads.length);
    expect(shippedMap.annex!.farmsteads.length).toBeLessThanOrEqual(any.annex!.farmsteads.length);
    // This dry river map's farm belt is across a desert from the highway: one road out to it is worth it.
    expect(shippedMap.annex!.farmsteads.length).toBeGreaterThan(5);
    expect(wildOn(shippedMap)).toBeGreaterThan(was.wildFree);
  });

  it('are the same for the same seed, and there are none with annexing off', () => {
    const a = game(5), b = game(5);
    expect(country(a)).toEqual(country(b));
    expect(a.annex!.farmsteads).toEqual(b.annex!.farmsteads);
    expect(streetTiles(a)).toEqual(streetTiles(b));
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
    expect(streetTiles(back)).toEqual(streetTiles(w));
    // As #881 saved it: street tiles on the map, no `roads` in the annex data.
    const old = game(11);
    for (const i of country(old)) old.setRoad(i % 256, Math.floor(i / 256), ROAD_STREET);
    old.annex!.roads = undefined;
    const oldSnap = serialize(old);
    expect(oldSnap.annex!.roads).toBeUndefined();
    const fixed = deserialize(oldSnap);
    expect(streetTiles(fixed)).toEqual(streetTiles(w));              // the city's own streets stay
    expect(country(fixed)).toEqual(country(w));
    // A damaged list is dropped, and the save still loads.
    expect(deserialize({ ...snap, annex: { ...snap.annex!, roads: [5, 5] } }).annex!.roads).toBeUndefined();
  });
});

describe('countryside farmsteads', () => {
  it('RULE: stand by the rule: just south-east of a field-grid corner on a section line, gate on a road, on farmland not owned, with a whole cell of their own plot', () => {
    let total = 0;
    for (const [seed, type] of MAPS) {
      const w = game(seed, type), W = 256, mask = ownedMask(w)!, roads = w.annex!.roads!, covered = new Set<number>();
      for (const f of w.annex!.farmsteads) {
        total++;
        const cx = f.x - 1, cy = f.y - 1;
        expect(cx % FIELD_CELL).toBe(0); expect(cy % FIELD_CELL).toBe(0);
        expect(cx % L === 0 || cy % L === 0).toBe(true);              // on a section line
        const yard = yardOf(f, W);
        for (const i of yard) { expect(mask[i]).toBe(0); expect(roads[i]).toBe(0); expect(w.layers.terrain[i]).not.toBe(TERRAIN_WATER); expect(groundAtTile(w, i)).toBe(GROUND_FARMLAND); }
        expect([yard[0] - 1, yard[0] - W].some((i) => roads[i] === 1)).toBe(true);
        expect(w.canPlaceBuilding(f.x, f.y, BUILDING_FARMSTEAD)).toBe(true);
        const plot = plotAt(w, yard[0]), cells = farmsteadCells(w, f.x, f.y).filter((q) => cellWithin(w, q, plot));
        expect(cells.length).toBeGreaterThanOrEqual(1);
        for (const q of cells) covered.add(q);
      }
      const s = farmStatus(w);
      if (w.annex!.farmsteads.length > 0) expect(s.country.some((v) => v === 1)).toBe(true);
      for (const i of country(w)) expect(s.country[i] ?? 0).toBe(0);   // a country road is no field
      // Every countryside field is in a cell one of them works: whole cells of one plot, never cut by a border.
      const cols = Math.ceil(W / FIELD_CELL);
      s.country.forEach((v, i) => { if (v) expect(covered.has(Math.floor(Math.floor(i / W) / FIELD_CELL) * cols + Math.floor((i % W) / FIELD_CELL))).toBe(true); });
      expect(s.tiles).toBe(0);                                      // none is the city's yet
    }
    expect(total).toBeGreaterThan(40);
  });

  it('RULE: fill a farm belt: on Farmland maps fields cover a good share of the farmland ground', () => {
    for (const [seed, type] of [[5, 'coastal'], [23, 'river'], [42, 'lakes'], [8, 'lakes'], [10, 'random']] as [number, MapType][]) {
      const w = game(seed, type), a = w.annex!, s = farmStatus(w);
      let fields = 0, farmland = 0;
      for (const v of s.country) fields += v;
      for (const g of a.ground) if (g === GROUND_FARMLAND) farmland += a.size * a.size;
      expect(a.farmsteads.length, type).toBeGreaterThan(15);
      expect(fields / farmland, type).toBeGreaterThan(0.3);
    }
    // (512 coastal 5 starts near the map's edge: the roads still reach across the map.)
    const big = game(5, 'coastal', 512);
    expect(country(big).length).toBeGreaterThan(512 * 3);
    expect(big.annex!.farmsteads.length).toBeGreaterThan(60);
  });

  it('RULE: a worked cell has no trees on its farmland, but for the line of trees along a river', () => {
    const reach = BALANCE.annex.ground.riparian.reach;
    let kept = 0;
    for (const [seed, type] of [[23, 'river'], [5, 'coastal'], [1001, 'river']] as [number, MapType][]) {
      Object.assign(BALANCE.annex, { enabled: true });
      const w = new World(256, 256, seed, { mapType: type, vegAmount: 'high' }), W = 256;
      startAnnex(w);
      const s = farmStatus(w), cols = Math.ceil(W / FIELD_CELL), worked = new Set<number>();
      s.country.forEach((v, i) => { if (v) worked.add(Math.floor(Math.floor(i / W) / FIELD_CELL) * cols + Math.floor((i % W) / FIELD_CELL)); });
      expect(worked.size).toBeGreaterThan(0);
      for (let i = 0; i < W * W; i++) {
        if (w.layers.vegetation[i] === VEG_NONE || groundAtTile(w, i) !== GROUND_FARMLAND || !worked.has(Math.floor(Math.floor(i / W) / FIELD_CELL) * cols + Math.floor((i % W) / FIELD_CELL))) continue;
        const x = i % W, y = (i - x) / W;
        let wet = false;
        for (let dy = -reach; dy <= reach && !wet; dy++) for (let dx = -reach; dx <= reach; dx++) { const nx = x + dx, ny = y + dy; if (nx >= 0 && ny >= 0 && nx < W && ny < W && w.layers.terrain[ny * W + nx] === TERRAIN_WATER) { wet = true; break; } }
        expect(wet, `${type} ${x},${y}`).toBe(true);
        kept++;
      }
      for (const f of w.annex!.farmsteads) expect(w.layers.vegetation[f.y * W + f.x]).toBe(VEG_NONE);
    }
    expect(kept).toBeGreaterThan(0);
  });

  it('is alive at once when its plot is bought: the plot\'s country roads are streets from then on', () => {
    const w = game(5);
    w.budget.money = 1e12; w.budget.politicalCapital = 1e9;
    const a = w.annex!, before = a.farmsteads.length, roadsBefore = country(w).length + streetTiles(w).length;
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
