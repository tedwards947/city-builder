// The Island map type (sim/terrainGen.ts; owner 2026-12-15): one island, sea all round, and one outside
// connection: a freeway point out at sea.

import { describe, it, expect, afterEach } from 'vitest';
import { World } from '../sim/World';
import { BALANCE } from '../data/balance';
import { TERRAIN_WATER } from '../sim/constants';
import { MAP_KINDS, ISLAND_LAND, mapKindFor, landFromStart } from '../sim/terrainGen';
import { connectionTiles, crossingFrom, isJoined, EDGE_N, EDGE_S, EDGE_W } from '../sim/connections';
import { LINK_N, LINK_E, LINK_S, LINK_W } from '../sim/rail';
import { startAnnex, ownedMask, plotAt } from '../sim/annex';
import { serialize, deserialize } from '../persistence/Serializer';

const island = (size: number, seed: number, waterAmount: 'low' | 'medium' | 'high' = 'medium'): World => new World(size, size, seed, { mapType: 'island', waterAmount });
const annex = BALANCE.annex as { enabled: boolean }, was = annex.enabled;
afterEach(() => { annex.enabled = was; });

describe('an island map', () => {
  it('is one island with sea on every side, the same share of the map at every size', { timeout: 30000 }, () => {
    for (const size of [128, 256, 512]) for (const water of ['low', 'medium', 'high'] as const) for (const seed of [1, 2]) {
      if (size === 512 && (seed > 1 || water !== 'medium')) continue;
      const w = island(size, seed, water), t = w.layers.terrain, n = size * size;
      let land = 0, nearEdge = 0;
      for (let i = 0; i < n; i++) {
        if (t[i] === TERRAIN_WATER) continue;
        land++;
        const x = i % size, y = (i - x) / size;
        if (Math.min(x, y, size - 1 - x, size - 1 - y) < 3) nearEdge++;
      }
      expect(nearEdge).toBe(0);                                                 // no land within 3 tiles of the edge
      expect(Math.abs(land / n - ISLAND_LAND[water])).toBeLessThan(0.03);
      // Nearly all of it is the one island the middle of the map is on (the rest: at most two islets).
      expect(landFromStart(t, size, size) / land).toBeGreaterThan(0.95);
    }
  });

  it('is the same map for the same seed, and Random never picks it', () => {
    expect([...island(128, 9).layers.terrain]).toEqual([...island(128, 9).layers.terrain]);
    expect(MAP_KINDS).not.toContain('island');
    for (let seed = 0; seed < 200; seed++) expect(mapKindFor('random', seed)).not.toBe('island');
    expect(mapKindFor('island', 5)).toBe('island');
  });

  it('has exactly one outside connection: a freeway point out at sea, a straight bridge from the island', { timeout: 30000 }, () => {
    for (const size of [128, 256, 512]) for (const seed of [1, 2, 3, 4]) {
      if (size === 512 && seed > 2) continue;
      const w = island(size, seed), t = w.layers.terrain;
      expect(w.connections.map((c) => c.kind)).toEqual(['freeway']);
      const c = w.connections[0];
      expect(c.unlockAt).toBe(BALANCE.connections.freeway.unlockAt[0]);      // the ordinary rule
      for (const i of connectionTiles(w, c)) expect(t[i]).toBe(TERRAIN_WATER);
      const line = crossingFrom(w, c);
      expect(line.length).toBeGreaterThan(3);
      expect(line.length).toBeLessThan(size / 4);
      expect(t[line[line.length - 1]]).not.toBe(TERRAIN_WATER);                // it comes ashore
      for (const i of line.slice(0, -1)) expect(t[i]).toBe(TERRAIN_WATER);
      // The second column of the mouth is open water as far (within a tile).
      const along = connectionTiles(w, c)[1] - c.tile;
      for (const i of line.slice(0, -2)) expect(t[i + along]).toBe(TERRAIN_WATER);
    }
    // The other map types are as they were: a highway point and no sea crossing.
    const river = new World(256, 256, 3, { mapType: 'river' });
    expect(river.connections.some((c) => c.kind === 'highway')).toBe(true);
    expect(river.connections.every((c) => crossingFrom(river, c).length === 0)).toBe(true);
  });

  it('with land to buy: the city starts where the bridge comes ashore and owns the sea it must cross', { timeout: 30000 }, () => {
    annex.enabled = true;
    for (const seed of [1, 2, 3]) {
      const w = island(256, seed);
      startAnnex(w);
      const a = w.annex!, mask = ownedMask(w)!, c = w.connections[0], line = crossingFrom(w, c);
      expect(a.owned[plotAt(w, line[line.length - 1])]).toBe(1);
      const along = connectionTiles(w, c)[1] - c.tile;
      for (const i of line) { expect(mask[i]).toBe(1); expect(mask[i + along]).toBe(1); }
      let ownedLand = 0;
      for (let i = 0; i < mask.length; i++) if (mask[i] && w.layers.terrain[i] !== TERRAIN_WATER) ownedLand++;
      expect(ownedLand).toBeGreaterThan(500);
      expect(w.layers.roadClass.some((v) => v === 3)).toBe(false);             // no highway laid from the edge
      expect(a.farmsteads.length).toBeGreaterThan(0);                          // the countryside is still made
    }
  });

  it('is joined by a freeway bridge laid straight across the water to its mouth', () => {
    for (const seed of [1, 2, 3, 4]) {
      const w = island(128, seed), c = w.connections[0], line = crossingFrom(w, c), W = w.grid.width;
      w.politics.peakPopulation = 1_000_000;                                  // open
      expect(isJoined(w, c)).toBe(false);
      const side = c.edge === EDGE_N || c.edge === EDGE_S ? LINK_E : LINK_S;
      const back = c.edge === EDGE_N ? LINK_N : c.edge === EDGE_S ? LINK_S : c.edge === EDGE_W ? LINK_W : LINK_E;
      line.forEach((i, k) => {
        expect(w.layFreeway(i % W, Math.floor(i / W), { kind: 'pair', side })).toBe(true);
        if (k > 0) expect(w.linkFreeway(i, back)).toBe(true);
      });
      expect(isJoined(w, c)).toBe(true);
    }
  });

  it('saves and loads with its one point', () => {
    const w = island(128, 4);
    const back = deserialize(serialize(w), undefined, { mapType: 'island' });
    expect(back.connections).toEqual(w.connections);
  });
});
