// Freeways phase 7b (FREEWAY_DESIGN.md §8; owner 2026-12-04): new maps get ONE highway point, their rail
// points, and freeway points by size, each locked until its population. Saves and the tutorial keep theirs.

import { describe, it, expect } from 'vitest';
import { World } from '../sim/World';
import {
  generateConnections, connectionCounts, freewayPointCount, connectionLocked, connectionStatus, connectionTiles, cleanConnections,
  openFreeways, freewayEntryLead, isJoined, isFreewayEntryTile, edgeOf, EDGE_W, type Connection,
} from '../sim/connections';
import { connectionTradeAt } from '../sim/connectionTraffic';
import { gatewayCapacity } from '../sim/leisureTraffic';
import { connectionRows } from '../ui/TileInfoPanel';
import { serialize, deserialize } from '../persistence/Serializer';
import { buildTutorialMap } from '../gen/tutorialMap';
import { TERRAIN_WATER, TERRAIN_SAND, ZONE_R } from '../sim/constants';
import { LINK_S, LINK_W } from '../sim/rail';
import { BALANCE } from '../data/balance';
import { landWorld } from './pcTestWorld';

const of = (w: World, kind: string) => w.connections.filter((c) => c.kind === kind);
const dist = (w: World, a: number, b: number) => Math.hypot(a % w.grid.width - b % w.grid.width, Math.floor(a / w.grid.width) - Math.floor(b / w.grid.width));

describe('how many freeway points a new map gets', () => {
  it('by size: 1 at 128, 2 at 256, 4 at 512, none on a smaller map', () => {
    expect(freewayPointCount(128, 128)).toBe(1);
    expect(freewayPointCount(256, 256)).toBe(2);
    expect(freewayPointCount(512, 512)).toBe(4);
    expect(freewayPointCount(1024, 1024)).toBe(4);
    expect(freewayPointCount(64, 64)).toBe(0);
    expect(freewayPointCount(512, 128)).toBe(1);                          // the smaller side
    expect(BALANCE.connections.freeway.unlockAt).toEqual([20000, 40000, 80000, 120000]);
  });

  it('a new map has one highway point, its rail points, and freeway points that open at 20k, 40k, 80k, 120k in order', () => {
    for (const [size, n] of [[128, 1], [256, 2], [512, 4]] as const) {
      const w = new World(size, size, 11, { mapType: 'river' });
      expect(of(w, 'highway')).toHaveLength(1);
      expect(of(w, 'rail')).toHaveLength(connectionCounts(size, size).rail);
      expect(of(w, 'freeway').map((c) => c.unlockAt)).toEqual([20000, 40000, 80000, 120000].slice(0, n));
    }
    expect(of(new World(64, 64, 11), 'freeway')).toHaveLength(0);
    expect(of(new World(64, 64, 11), 'highway')).toHaveLength(1);
  });

  it('the highway point and the rail points are where they were before freeway points existed', () => {
    for (const seed of [3, 11, 77]) {
      const w = new World(256, 256, seed, { mapType: 'river' });
      const before = generateConnections(w);                              // the rule for old maps: highways and rail by the counts table
      expect(before.filter((c) => c.kind === 'highway').length).toBe(3);
      expect(of(w, 'highway')[0]).toEqual(before.find((c) => c.kind === 'highway'));
      expect(of(w, 'rail')).toEqual(before.filter((c) => c.kind === 'rail'));
      expect(generateConnections(w, true)).toEqual(w.connections);        // the same map and seed, the same points
    }
  });
});

describe('where a freeway point goes', () => {
  it('a two-tile mouth on one edge, dry and clear, away from the corners and from every other point', () => {
    for (const seed of [1, 2, 3, 5, 8, 13]) {
      for (const mapType of ['river', 'classic'] as const) {
        const w = new World(256, 256, seed, { mapType });
        const gap = BALANCE.connections.minGap * 256;
        for (const c of of(w, 'freeway')) {
          const tiles = connectionTiles(w, c);
          expect(tiles).toHaveLength(2);
          for (const t of tiles) {
            expect(edgeOf(256, 256, t)).toBe(c.edge);
            expect(w.layers.terrain[t]).not.toBe(TERRAIN_WATER);
            expect(w.layers.terrain[t]).not.toBe(TERRAIN_SAND);
          }
          for (const o of w.connections) if (o !== c) expect(dist(w, o.tile, c.tile)).toBeGreaterThanOrEqual(gap / 2);
        }
      }
    }
  });

  it('the first (20k) point is 40–60 tiles from the highway point, the city\'s start (owner 2026-12-05)', () => {
    let inBand = 0, maps = 0;
    for (const size of [128, 256, 512]) {
      for (let seed = 1; seed <= 8; seed++) {
        for (const mapType of ['river', 'classic'] as const) {
          const w = new World(size, size, seed, { mapType });
          const fw = of(w, 'freeway').find((c) => c.unlockAt === 20000);
          if (!fw) continue;
          maps++;
          const d = dist(w, fw.tile, of(w, 'highway')[0].tile);
          expect(d).toBeGreaterThanOrEqual(30);
          expect(d).toBeLessThanOrEqual(90);                              // the wider band at worst
          if (d >= 40 && d <= 60) inBand++;
        }
      }
    }
    expect(maps).toBeGreaterThanOrEqual(40);
    expect(inBand / maps).toBeGreaterThanOrEqual(0.9);
  }, 60_000);   // 48 maps

  it('reserves only its two mouth tiles: the land in front is the player\'s', () => {
    const w = landWorld(64);
    w.connections = [{ kind: 'freeway', tile: w.grid.idx(0, 20), edge: EDGE_W, unlockAt: 20000 }];
    expect(w.setZone(0, 20, ZONE_R)).toBe(false);
    expect(w.setZone(0, 21, ZONE_R)).toBe(false);
    expect(w.setZone(1, 20, ZONE_R)).toBe(true);
    expect(w.setZone(0, 22, ZONE_R)).toBe(true);
  });
});

describe('a locked freeway point', () => {
  /** A land map with one freeway point on the west edge (mouth (0, 20) and (0, 21)) that opens at 20k, and a pair on it. */
  function joined(): { w: World; c: Connection } {
    const w = landWorld(64);
    w.connections = [{ kind: 'freeway', tile: w.grid.idx(0, 20), edge: EDGE_W, unlockAt: 20000 }];
    for (let x = 0; x <= 6; x++) {
      expect(w.layFreeway(x, 20, { kind: 'pair', side: LINK_S })).toBe(true);
      if (x > 0) expect(w.linkFreeway(w.grid.idx(x, 20), LINK_W)).toBe(true);
    }
    return { w, c: w.connections[0] };
  }

  it('is on the map from day one, shown locked, and carries nothing even with a freeway on it', () => {
    const { w, c } = joined();
    expect(connectionLocked(w, c)).toBe(true);
    expect(isJoined(w, c)).toBe(true);                                    // the freeway stands on it
    expect(freewayEntryLead(w, c)).toBe(-1);                              // but nothing enters or leaves
    expect(openFreeways(w)).toEqual([]);
    expect(isFreewayEntryTile(w, w.grid.idx(0, 20))).toBe(false);
    expect(gatewayCapacity(w)).toBe(0);
    expect(connectionStatus(w)[0]).toMatchObject({ kind: 'freeway', locked: true, unlockAt: 20000, joined: true, tiles: [w.grid.idx(0, 20), w.grid.idx(0, 21)] });
    expect(connectionTradeAt(w, w.grid.idx(0, 21))).toMatchObject({ locked: true, unlockAt: 20000, open: false });
  });

  it('opens when the city reaches its population, and stays open if the city shrinks', () => {
    const { w, c } = joined();
    w.stats.population = 19999;
    expect(connectionLocked(w, c)).toBe(true);
    w.stats.population = 20000;
    expect(connectionLocked(w, c)).toBe(false);
    expect(freewayEntryLead(w, c)).toBe(w.grid.idx(0, 20));
    expect(openFreeways(w)).toEqual([c]);
    expect(gatewayCapacity(w)).toBe(BALANCE.connections.freeway.visitors);
    expect(connectionStatus(w)[0].locked).toBe(false);
    w.politics.peakPopulation = 20000;
    w.stats.population = 12000;
    expect(connectionLocked(w, c)).toBe(false);
    // The 40k point of the same city is still locked.
    expect(connectionLocked(w, { kind: 'freeway', tile: w.grid.idx(63, 30), edge: 1, unlockAt: 40000 })).toBe(true);
    // A point with no lock (a debug one, a highway or rail point) is never locked.
    expect(connectionLocked(w, { kind: 'freeway', tile: 0, edge: EDGE_W })).toBe(false);
    expect(connectionLocked(w, { kind: 'highway', tile: 0, edge: EDGE_W, unlockAt: 99999999 })).toBe(false);
  });

  it('Inspect says when it opens, then how to join it, then what passes through', () => {
    const w = landWorld(64);
    w.connections = [{ kind: 'freeway', tile: w.grid.idx(0, 20), edge: EDGE_W, unlockAt: 40000 }];
    expect(connectionRows(w, w.grid.idx(0, 21))).toContain('Freeway link to the region. Opens at 40,000 people.');
    w.stats.population = 40000;
    expect(connectionRows(w, w.grid.idx(0, 20))).toContain('Freeway link to the region: not joined. Run a freeway here to connect.');
    expect(w.layFreeway(0, 20, { kind: 'pair', side: LINK_S })).toBe(true);
    expect(connectionRows(w, w.grid.idx(0, 20))).toContain('Joined to the outside');
  });
});

describe('saves, the tutorial and old maps', () => {
  it('a save keeps each point\'s population, and loads with the points it has', () => {
    const w = new World(256, 256, 5, { mapType: 'river' });
    const back = deserialize(serialize(w));
    expect(back.connections).toEqual(w.connections);
    expect(of(back, 'freeway').map((c) => c.unlockAt)).toEqual([20000, 40000]);
    expect(cleanConnections([{ kind: 'freeway', tile: 20 * 64, unlockAt: -5 }, { kind: 'highway', tile: 30 * 64, unlockAt: 20000 }], 64, 64))
      .toEqual([{ kind: 'freeway', tile: 20 * 64, edge: EDGE_W }, { kind: 'highway', tile: 30 * 64, edge: EDGE_W }]);
  });

  it('a save from before points, and a saved city with highway points only, get no freeway point', () => {
    const w = new World(256, 256, 5, { mapType: 'river' });
    const snap = serialize(w);
    const old = deserialize({ ...snap, connections: undefined });
    expect(of(old, 'freeway')).toHaveLength(0);
    expect(of(old, 'highway')).toHaveLength(3);                           // by the old counts
    const kept = deserialize({ ...snap, connections: [{ kind: 'highway', tile: 40 }, { kind: 'highway', tile: 90 }] });
    expect(kept.connections.map((c) => c.kind)).toEqual(['highway', 'highway']);
  });

  it('the tutorial map keeps its one highway point', () => {
    const t = buildTutorialMap();
    expect(of(t, 'freeway')).toHaveLength(0);
    expect(of(t, 'highway')).toHaveLength(1);
  });
});
