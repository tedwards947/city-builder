// Annexing, part 1 (sim/annex.ts; EXPANSION_DESIGN.md): the map's plots, which the city owns, and the save field.

import { pcCap } from '../sim/politics';
import { describe, it, expect, afterEach } from 'vitest';
import { World } from '../sim/World';
import { BALANCE } from '../data/balance';
import { TERRAIN_WATER, VEG_TREE_1 } from '../sim/constants';
import {
  annexEnabled, makePlots, startAnnex, plots, plotAt, plotNeighbors, tileOwned, ownedMask, ownedPlotCount, packAnnex, unpackAnnex, plotSideFor, startPlotsFor, plotPrice, plotBlocker, buyPlot,
} from '../sim/annex';
import { serialize, deserialize } from '../persistence/Serializer';
import { landWorld } from './pcTestWorld';

const shipped = { ...BALANCE.annex };
const on = () => Object.assign(BALANCE.annex, { enabled: true });
afterEach(() => { Object.assign(BALANCE.annex, shipped); });

/** Whether every plot is one piece (patches joined edge to edge). */
function onePieceEach(a: { cols: number; rows: number; plotOf: Int16Array; count: number }): boolean {
  const seen = new Uint8Array(a.plotOf.length), started = new Set<number>();
  for (let q0 = 0; q0 < a.plotOf.length; q0++) {
    if (seen[q0]) continue;
    if (started.has(a.plotOf[q0])) return false;
    started.add(a.plotOf[q0]);
    const stack = [q0];
    seen[q0] = 1;
    while (stack.length) {
      const q = stack.pop()!, x = q % a.cols, y = (q - x) / a.cols;
      for (const [dx, dy] of [[1, 0], [-1, 0], [0, 1], [0, -1]]) {
        const nx = x + dx, ny = y + dy;
        if (nx < 0 || ny < 0 || nx >= a.cols || ny >= a.rows) continue;
        const r = ny * a.cols + nx;
        if (!seen[r] && a.plotOf[r] === a.plotOf[q0]) { seen[r] = 1; stack.push(r); }
      }
    }
  }
  return started.size === a.count;
}

describe('annexing is off as shipped', () => {
  it('a new map is fully owned, and nothing about it is saved', () => {
    expect(annexEnabled()).toBe(false);
    const w = new World(128, 128, 5);
    expect(w.annex).toBeNull();
    startAnnex(w);
    expect(w.annex).toBeNull();
    expect(tileOwned(w, 0)).toBe(true);
    expect(ownedMask(w)).toBeNull();
    expect(plotAt(w, 0)).toBe(-1);
    expect(plots(w)).toEqual([]);
    expect(ownedPlotCount(w)).toBe(0);
    expect('annex' in serialize(w)).toBe(false);
    expect(deserialize(serialize(w)).annex).toBeNull();
  });
});

describe('plots', () => {
  it('cover the map, each in one piece, none a runt, about the size aimed for, on every size and kind of map', () => {
    for (const [size, seed, mapType] of [[128, 7, 'classic'], [128, 11, 'river'], [256, 3, 'classic'], [256, 5, 'coastal'], [256, 9, 'lakes'], [256, 4, 'bay'], [512, 2, 'classic']] as const) {
      const w = new World(size, size, seed, { mapType });
      const a = makePlots(w);
      expect(a.size).toBe(BALANCE.districts.patchSize);            // the districts' patches
      expect(a.cols * a.rows).toBe(a.plotOf.length);
      expect(Math.min(...a.plotOf)).toBe(0);
      expect(Math.max(...a.plotOf)).toBe(a.count - 1);
      expect(onePieceEach(a)).toBe(true);
      const side = plotSideFor(size, size) / a.size, target = side * side;
      const sizes = new Int32Array(a.count);
      for (const k of a.plotOf) sizes[k]++;
      expect(Math.min(...sizes)).toBeGreaterThanOrEqual(Math.floor(BALANCE.annex.minShare * target));
      expect(Math.max(...sizes)).toBeLessThanOrEqual(3 * target);
      const aimed = (size / plotSideFor(size, size)) ** 2;
      expect(a.count).toBeGreaterThanOrEqual(0.6 * aimed);
      expect(a.count).toBeLessThanOrEqual(1.3 * aimed);
      // Every plot touches another, and touching goes both ways.
      const near = plotNeighbors(a);
      near.forEach((list, k) => { expect(list.length).toBeGreaterThan(0); for (const j of list) expect(near[j]).toContain(k); });
    }
  });

  it('are the same for the same map, and leave the world\'s random numbers alone', () => {
    const a = new World(256, 256, 21), b = new World(256, 256, 21), c = new World(256, 256, 22);
    const pa = makePlots(a);
    expect([...makePlots(b).plotOf]).toEqual([...pa.plotOf]);
    expect([...makePlots(c).plotOf]).not.toEqual([...pa.plotOf]);
    const fresh = new World(256, 256, 21);
    expect(a.rng()).toBe(fresh.rng());
  });

  it('an edge settles in a river: no plot holds much land on both banks', () => {
    const w = landWorld(128);
    Object.defineProperty(w, 'seed', { value: 77 });
    for (let y = 0; y < 128; y++) for (let x = 62; x <= 65; x++) w.layers.terrain[y * 128 + x] = TERRAIN_WATER;
    const a = makePlots(w);
    const west = new Int32Array(a.count), east = new Int32Array(a.count);
    for (let y = 0; y < 128; y++) for (let x = 0; x < 128; x++) {
      if (w.layers.terrain[y * 128 + x] === TERRAIN_WATER) continue;
      const k = a.plotOf[(y >> 2) * a.cols + (x >> 2)];
      if (x < 62) west[k]++; else east[k]++;
    }
    for (let k = 0; k < a.count; k++) expect(Math.min(west[k], east[k])).toBeLessThanOrEqual(0.1 * (west[k] + east[k]));
  });

  it('an edge follows a forest\'s edge where one is close', () => {
    // A forest over the west 36 tiles of an open map, near where an edge would fall anyway (plots here are about
    // 45 across): with no forest that edge wanders; with it, x = 36 is a border for over half the map's height.
    const count = (forest: boolean): number => {
      const w = landWorld(128);
      Object.defineProperty(w, 'seed', { value: 78 });
      if (forest) for (let y = 0; y < 128; y++) for (let x = 0; x < 36; x++) w.layers.vegetation[y * 128 + x] = VEG_TREE_1;
      const a = makePlots(w);
      let border = 0;
      for (let py = 0; py < a.rows; py++) if (a.plotOf[py * a.cols + 8] !== a.plotOf[py * a.cols + 9]) border++;
      return border;
    };
    expect(count(true)).toBeGreaterThanOrEqual(16);                // of 32 rows of patches
    expect(count(false)).toBeLessThanOrEqual(8);
    expect(count(true)).toBeGreaterThan(count(false));
  });
});

describe('a new game with annexing on', () => {
  it('owns its starting plots, joined together, within reach of the highway point', () => {
    on();
    for (const [size, seed] of [[128, 7], [256, 3], [512, 2]] as const) {
      const w = new World(size, size, seed);
      startAnnex(w);
      const a = w.annex!, info = plots(w);
      const want = startPlotsFor(size, size);
      expect(want).toBe(1);
      expect(ownedPlotCount(w)).toBe(want);
      const owned = info.filter((p) => p.owned);
      // Joined: each owned plot reaches the first through owned plots.
      const reach = new Set([owned[0].id]), queue = [owned[0].id];
      while (queue.length) for (const k of info[queue.pop()!].neighbors) if (a.owned[k] && !reach.has(k)) { reach.add(k); queue.push(k); }
      expect(reach.size).toBe(want);
      // Near the highway point: its plot, or one touching it.
      const home = info.find((p) => p.connections.some((k) => w.connections[k].kind === 'highway'))!;
      expect(home).toBeDefined();
      const hops = new Map([[home.id, 0]]), q2 = [home.id];
      for (let h = 0; h < q2.length; h++) for (const k of info[q2[h]].neighbors) if (!hops.has(k)) { hops.set(k, hops.get(q2[h])! + 1); q2.push(k); }
      expect(Math.min(...owned.map((p) => hops.get(p.id)!))).toBeLessThanOrEqual(1);
      // Land to build on.
      expect(owned.reduce((s, p) => s + p.clear, 0)).toBeGreaterThan(0.3 * owned.reduce((s, p) => s + p.tiles, 0));
    }
  });

  it('knows tile by tile what is owned, and what each plot holds', () => {
    on();
    const w = new World(256, 256, 3);
    startAnnex(w);
    const a = w.annex!, info = plots(w), mask = ownedMask(w)!;
    expect(info.reduce((s, p) => s + p.tiles, 0)).toBe(256 * 256);
    let ownedTiles = 0;
    for (let i = 0; i < 256 * 256; i += 7) {
      const p = plotAt(w, i);
      expect(tileOwned(w, i)).toBe(a.owned[p] === 1);
      expect(mask[i]).toBe(a.owned[p]);
    }
    for (let i = 0; i < mask.length; i++) ownedTiles += mask[i];
    expect(ownedTiles).toBe(info.filter((p) => p.owned).reduce((s, p) => s + p.tiles, 0));
    for (const p of info) {
      expect(p.land + p.water).toBe(p.tiles);
      expect(p.clear + p.forest).toBe(p.land);
      expect(plotAt(w, p.tile)).toBe(p.id);                        // its middle is on it
      if (p.land > 0) expect(w.layers.terrain[p.tile]).not.toBe(TERRAIN_WATER);
    }
    expect(info.flatMap((p) => p.connections).sort((x, y) => x - y)).toEqual(w.connections.map((_, k) => k));
    // Buying one more (a later PR does this through a command): the mask follows the version.
    const next = info.find((p) => !p.owned && p.neighbors.some((k) => a.owned[k]))!;
    a.owned[next.id] = 1; a.version++;
    expect(tileOwned(w, next.tile)).toBe(true);
    expect(ownedMask(w)).not.toBe(mask);
  });

  it('saves and loads the plots and what is owned; a save without them, or with damaged ones, is fully owned', () => {
    on();
    const w = new World(128, 128, 7);
    startAnnex(w);
    const snap = serialize(w);
    expect(snap.annex).toEqual(packAnnex(w));
    const back = deserialize(snap);
    expect([...back.annex!.plotOf]).toEqual([...w.annex!.plotOf]);
    expect([...back.annex!.owned]).toEqual([...w.annex!.owned]);
    expect(back.annex!.count).toBe(w.annex!.count);
    // The plots are the saved ones, not worked out again from land that has since changed.
    back.layers.terrain.fill(TERRAIN_WATER);
    expect([...deserialize(serialize(back)).annex!.plotOf]).toEqual([...w.annex!.plotOf]);
    // Loading does not depend on the flag: a city begun with annexing keeps its borders.
    Object.assign(BALANCE.annex, { enabled: false });
    expect(deserialize(snap).annex).not.toBeNull();

    const good = packAnnex(w)!;
    expect(unpackAnnex(w, JSON.parse(JSON.stringify(good)))).not.toBeNull();
    for (const bad of [
      undefined, null, 7, {}, { ...good, runs: good.runs.slice(2) }, { ...good, cols: good.cols + 1 }, { ...good, size: 8 },
      { ...good, owned: [] }, { ...good, owned: [9999] }, { ...good, runs: [...good.runs.slice(0, -1), 0.5] }, { ...good, runs: 'x' },
    ]) expect(unpackAnnex(w, bad)).toBeNull();
  });
});

describe('buying a plot', () => {
  it('needs a plot touching owned land, the money and the political capital; pays both; costs more each time; has no undo', () => {
    on();
    const w = new World(256, 256, 3);
    startAnnex(w);
    const a = w.annex!, info = plots(w);
    const next = info.find((p) => !p.owned && p.neighbors.some((k) => a.owned[k]))!;
    const far = info.find((p) => !p.owned && !p.neighbors.some((k) => a.owned[k]))!;
    const mine = info.find((p) => p.owned)!;
    const price = plotPrice(w, next.id);
    expect(price.money).toBeGreaterThan(0);
    expect(price.pc).toBe(BALANCE.annex.price.pc);                 // the first plot bought: the base price
    expect(plotBlocker(w, mine.id)).toBe('owned');
    expect(plotBlocker(w, far.id)).toBe('notAdjacent');
    expect(plotBlocker(w, 9999)).toBe('none');
    expect(buyPlot(w, far.id)).toBe('notAdjacent');

    w.budget.money = price.money - 1; w.budget.politicalCapital = 1000;
    expect(buyPlot(w, next.id)).toBe('funds');
    w.budget.money = 1_000_000; w.budget.politicalCapital = price.pc - 1;
    expect(buyPlot(w, next.id)).toBe('politicalCapital');
    expect(a.owned[next.id]).toBe(0);
    expect(w.budget.money).toBe(1_000_000);

    w.budget.politicalCapital = 1000;
    const version = a.version;
    expect(buyPlot(w, next.id)).toBeNull();
    expect(a.owned[next.id]).toBe(1);
    expect(a.version).toBeGreaterThan(version);
    expect(w.budget.money).toBe(1_000_000 - price.money);
    expect(w.budget.politicalCapital).toBe(1000 - price.pc);
    expect(tileOwned(w, next.tile)).toBe(true);
    expect(buyPlot(w, next.id)).toBe('owned');
    // The next one is dearer, in both.
    const third = plots(w).find((p) => !p.owned && p.neighbors.some((k) => a.owned[k]))!;
    expect(plotPrice(w, third.id).pc).toBe(Math.round(BALANCE.annex.price.pc * BALANCE.annex.price.factor));
    // What was far may now touch; and the purchase is in the save.
    expect(deserialize(serialize(w)).annex!.owned[next.id]).toBe(1);
  });

  it('the price compounds: ×1.5 for every plot bought; the political capital stops at half the cap', () => {
    on();
    const w = new World(256, 256, 3);
    startAnnex(w);
    const a = w.annex!, c = BALANCE.annex.price;
    expect(c.factor).toBe(1.5);
    expect(c.pcCapShare).toBe(0.5);
    const start = ownedPlotCount(w), cap = pcCap(w);
    const info = plots(w);
    const dry = [...info].filter((p) => !p.owned).sort((x, y) => y.land / y.tiles - x.land / x.tiles)[0];
    const landShare = Math.max(c.minLandShare, dry.land / dry.tiles);
    const money: number[] = [], pc: number[] = [];
    for (let bought = 0; bought < 8; bought++) {
      // Mark `bought` more plots as owned: the price reads only how many.
      a.owned.fill(0);
      let n = 0;
      for (let k = 0; k < a.count && n < start + bought; k++) if (k !== dry.id) { a.owned[k] = 1; n++; }
      a.version++;
      expect(ownedPlotCount(w)).toBe(start + bought);
      const price = plotPrice(w, dry.id, info);
      money.push(price.money); pc.push(price.pc);
      expect(price.money).toBe(Math.round(c.money * Math.pow(1.5, bought) * landShare / 100) * 100);
      expect(price.pc).toBe(Math.round(Math.min(c.pc * Math.pow(1.5, bought), 0.5 * cap)));
      expect(price.pc).toBeLessThanOrEqual(cap / 2);
    }
    if (landShare === 1) expect(money.slice(0, 7)).toEqual([10000, 15000, 22500, 33800, 50600, 75900, 113900]);
    expect(pc.slice(0, 3)).toEqual([20, 30, 45]);
    // A cap small enough that the eighth price (20 × 1.5⁷ ≈ 342) is over half of it holds the price there.
    const cfg = BALANCE.politicalCapital as { max: number; capPerResident: number };
    const small = { max: cfg.max, capPerResident: cfg.capPerResident };
    try {
      cfg.max = 100; cfg.capPerResident = 0;
      expect(plotPrice(w, dry.id, info).pc).toBe(50);
      cfg.max = 10000;
      expect(plotPrice(w, dry.id, info).pc).toBe(Math.round(c.pc * Math.pow(1.5, 7)));
    } finally { Object.assign(cfg, small); }
  });

  it('a plot that is mostly water is cheaper, but never free', () => {
    on();
    const w = new World(256, 256, 5, { mapType: 'coastal' });
    startAnnex(w);
    const info = plots(w);
    const byLand = [...info].sort((x, y) => x.land / x.tiles - y.land / y.tiles);
    const wet = byLand[0], dry = byLand[byLand.length - 1];
    expect(wet.land / wet.tiles).toBeLessThan(dry.land / dry.tiles);
    expect(plotPrice(w, wet.id).money).toBeLessThan(plotPrice(w, dry.id).money);
    expect(plotPrice(w, wet.id).money).toBeGreaterThan(0);
    expect(plotPrice(w, wet.id).pc).toBe(plotPrice(w, dry.id).pc);
  });
});
