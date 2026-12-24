// Annexing, part 1 (sim/annex.ts; EXPANSION_DESIGN.md): the map's plots, which the city owns, and the save field.

import { pcCap } from '../sim/politics';
import { describe, it, expect, afterEach } from 'vitest';
import { World } from '../sim/World';
import { BALANCE } from '../data/balance';
import { TERRAIN_WATER, VEG_TREE_1, ROAD_HIGHWAY } from '../sim/constants';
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

  it('the political capital compounds ×1.5 for every plot bought, and stops at half the cap', () => {
    on();
    const w = new World(256, 256, 3);
    startAnnex(w);
    const a = w.annex!, c = BALANCE.annex.price;
    expect(c.factor).toBe(1.5);
    expect(c.pcCapShare).toBe(0.5);
    const start = ownedPlotCount(w);
    const info = plots(w), target = info.find((p) => !p.owned)!;
    const cfg = BALANCE.politicalCapital as { max: number; capPerResident: number };
    const was = { max: cfg.max, capPerResident: cfg.capPerResident };
    try {
      cfg.max = 10000; cfg.capPerResident = 0;
      const pc: number[] = [];
      for (let bought = 0; bought < 8; bought++) {
        own(a, target.id, start + bought);
        pc.push(plotPrice(w, target.id, info).pc);
        expect(pc[bought]).toBe(Math.round(c.pc * Math.pow(1.5, bought)));
      }
      expect(pc.slice(0, 3)).toEqual([20, 30, 45]);
      // A cap small enough that the eighth price (20 × 1.5⁷ ≈ 342) is over half of it holds the price there.
      cfg.max = 100;
      expect(plotPrice(w, target.id, info).pc).toBe(50);
      expect(pcCap(w)).toBe(100);
    } finally { Object.assign(cfg, was); }
  });
});

/** Own exactly `n` plots, never `keep` (the price reads which are owned, not how they were bought). */
function own(a: { owned: Uint8Array; count: number; version: number }, keep: number, n: number): void {
  a.owned.fill(0);
  let have = 0;
  for (let k = 0; k < a.count && have < n; k++) if (k !== keep) { a.owned[k] = 1; have++; }
  a.version++;
}

/** The price rule written out again, unrounded: base × size × climb × ease (BALANCE.annex.price). */
/** The mean plot's dry land: of the plots at least landPlotShare dry (all of them if none is). */
function meanLand(dryOf: number[], tilesOf: number[]): number {
  const land = dryOf.filter((d, k) => tilesOf[k] > 0 && d >= BALANCE.annex.price.landPlotShare * tilesOf[k]);
  return land.length ? land.reduce((x, y) => x + y, 0) / land.length : dryOf.reduce((x, y) => x + y, 0) / dryOf.length;
}
function expected(dryOf: number[], tilesOf: number[], owned: boolean[], id: number, s0: number): number {
  const c = BALANCE.annex.price;
  const dry = dryOf.reduce((x, y) => x + y, 0), mean = meanLand(dryOf, tilesOf) / dry, share = dryOf[id] / dry;
  const have = dryOf.reduce((x, y, k) => x + (owned[k] ? y : 0), 0) / dry;
  const s = have + share / 2 - mean / 2;
  return c.money * Math.max(c.minSize, share / mean) * Math.max(1, Math.exp(12 * (Math.min(s, 0.3) - s0))) * (1 + 3 * Math.max(0, s - 0.3));
}
const sig3 = (n: number): number => { const step = Math.max(n >= 999_500 ? 100_000 : 100, Math.pow(10, Math.floor(Math.log10(n)) - 2)); return Math.round(n / step) * step; };
/** The HUD's money text (main.ts formatMoney), read back as a number: what the player is shown. */
function shown(n: number): number {
  if (n >= 1_000_000) return Math.round(Number((n / 1_000_000).toFixed(1)) * 1_000_000);
  if (n >= 10_000) return Math.round(Number((n / 1_000).toFixed(1)) * 1_000);
  return n;
}

describe('the money price of a plot: by the share of the map\'s dry land owned', () => {
  it('ships with a $200k base, a climb of 12 up to 30% owned, and an ease of 3 after it', () => {
    expect(BALANCE.annex.price).toMatchObject({ money: 200000, climbRate: 12, climbUntil: 0.3, easeRate: 3, minSize: 0.25 });
  });

  for (const [name, size] of [['Small', 128], ['Medium', 256], ['Large', 512]] as const) {
    it(`${name}: follows the curve as the city buys outwards; every plot has a finite price; a dry tile costs more each time`, () => {
      on();
      const w = new World(size, size, 3);
      startAnnex(w);
      const a = w.annex!, s0 = a.startShare!;
      expect(s0).toBeGreaterThan(0);
      let lastPerTile = 0;
      for (let step = 0; step < 14; step++) {
        const info = plots(w), dryOf = info.map((p) => p.land), tilesOf = info.map((p) => p.tiles), owned = info.map((p) => p.owned);
        for (const p of info) {
          const price = plotPrice(w, p.id, info).money;
          expect(Number.isFinite(price) && price > 0, `${name} plot ${p.id}`).toBe(true);
          expect(price, `${name} plot ${p.id} at step ${step}`).toBe(sig3(expected(dryOf, tilesOf, owned, p.id, s0)));
          expect(price % 100).toBe(0);
          expect(shown(price), `${name} plot ${p.id}: shown is charged`).toBe(price);
          if (price >= 1_000_000) expect(price % 100_000).toBe(0);
        }
        // Buy the plot on the edge that is cheapest for its dry land: what a dry tile costs only goes up.
        const edge = info.filter((p) => !p.owned && p.land > 0 && p.neighbors.some((k) => a.owned[k]));
        if (edge.length === 0) break;
        const perTile = (p: typeof edge[number]) => expected(dryOf, tilesOf, owned, p.id, s0) / Math.max(p.land, BALANCE.annex.price.minSize * meanLand(dryOf, tilesOf));
        const pick = edge.sort((x, y) => perTile(x) - perTile(y))[0];
        expect(perTile(pick), `${name} step ${step}`).toBeGreaterThanOrEqual(lastPerTile);
        lastPerTile = perTile(pick);
        w.budget.money = 1e12; w.budget.politicalCapital = 1e6;
        expect(buyPlot(w, pick.id)).toBeNull();
      }
    });
  }

  it('nineteen equal plots (a Medium map): $200k first, then $376k, $707k, $1.3M and $2.5M', () => {
    on();
    const w = new World(256, 256, 3);
    startAnnex(w);
    // Nineteen equal plots, one owned at the start: the model's Medium. The price reads only `info` and what is owned.
    const n = 19, a = w.annex!;
    const info = Array.from({ length: n }, (_, id) => ({ ...plots(w)[0], id, land: 1000, tiles: 1000, owned: false }));
    a.owned = new Uint8Array(n); a.count = n; a.startShare = 1 / n;
    const money: number[] = [];
    for (let have = 1; have <= 5; have++) {
      a.owned.fill(0); a.owned.fill(1, 0, have);
      money.push(plotPrice(w, n - 1, info).money);
    }
    expect(money[0]).toBe(200000);
    expect(money).toEqual([200000, 376000, 707000, 1300000, 2500000]);
    // From 30% owned the climb stops and the price rises in a straight line.
    a.owned.fill(0); a.owned.fill(1, 0, 6);                       // 31.6% owned
    const at6 = plotPrice(w, n - 1, info).money;
    a.owned.fill(1, 0, 7);
    const at7 = plotPrice(w, n - 1, info).money;
    a.owned.fill(1, 0, 8);
    const at8 = plotPrice(w, n - 1, info).money;
    expect(Math.abs((at8 - at7) - (at7 - at6))).toBeLessThanOrEqual(200_000);   // each is rounded to the $100k
    expect(at7).toBeGreaterThan(at6);
  });

  it('a map that starts above 30% owned: no climb at all, only the ease', () => {
    on();
    const w = new World(128, 128, 3);
    startAnnex(w);
    const a = w.annex!, n = 4;
    const info = Array.from({ length: n }, (_, id) => ({ ...plots(w)[0], id, land: 1000, tiles: 1000, owned: false }));
    a.owned = new Uint8Array(n); a.count = n; a.owned[0] = 1; a.owned[1] = 1; a.startShare = 0.5;
    // s = 0.5 (a mean plot): climb would be e^(12 × (0.3 − 0.5)) < 1, so it is 1; ease = 1 + 3 × 0.2.
    expect(plotPrice(w, 3, info).money).toBe(sig3(200000 * 1.6));
    a.owned[2] = 1;
    expect(plotPrice(w, 3, info).money).toBe(sig3(200000 * (1 + 3 * 0.45)));
  });

  it('a plot that is mostly water is cheaper, never free, and never under a quarter of a mean plot\'s price', () => {
    on();
    const w = new World(256, 256, 5, { mapType: 'coastal' });
    startAnnex(w);
    const real = plots(w);
    const byLand = [...real].filter((p) => !p.owned).sort((x, y) => x.land - y.land);
    const wet = byLand[0], dry = byLand[byLand.length - 1];
    expect(wet.land).toBeLessThan(dry.land);
    expect(plotPrice(w, wet.id).money).toBeLessThan(plotPrice(w, dry.id).money);
    expect(plotPrice(w, wet.id).money).toBeGreaterThan(0);
    expect(plotPrice(w, wet.id).pc).toBe(plotPrice(w, dry.id).pc);
    // Open sea (no dry land at all) among equal plots: a quarter of the base, on the first purchase.
    const a = w.annex!, n = 10;
    const info = Array.from({ length: n }, (_, id) => ({ ...real[0], id, land: id === n - 1 ? 0 : 1000, tiles: 1000, owned: false }));
    a.owned = new Uint8Array(n); a.count = n; a.owned[0] = 1; a.startShare = 1000 / 9000;
    expect(plotPrice(w, n - 1, info).money).toBe(50000);
  });

  it('plots that are mostly sea are left out of the mean plot: a dry first plot off a coast costs the base', () => {
    on();
    const w = new World(256, 256, 3);
    startAnnex(w);
    const real = plots(w), a = w.annex!, n = 10;
    // Six dry plots of 1,000 tiles and four of open sea with a few dry tiles (under landPlotShare of 1,000).
    const few = Math.floor(BALANCE.annex.price.landPlotShare * 1000) - 1;
    const info = Array.from({ length: n }, (_, id) => ({ ...real[0], id, land: id < 6 ? 1000 : few, tiles: 1000, owned: false }));
    const dry = 6000 + 4 * few;
    a.owned = new Uint8Array(n); a.count = n; a.owned[0] = 1; a.startShare = 1000 / dry;
    // The mean is a dry plot: one costs the base, as on a map with no sea (counting the sea plots it was over twice that).
    expect(plotPrice(w, 1, info).money).toBe(200000);
    // A sea plot is priced by its own land against that mean, never under minSize.
    expect(plotPrice(w, n - 1, info).money).toBe(sig3(200000 * BALANCE.annex.price.minSize));
    // With every plot over the line the mean is every plot's, as before.
    const allDry = info.map((p) => ({ ...p, land: 1000 }));
    a.startShare = 0.1;
    expect(plotPrice(w, 1, allDry).money).toBe(200000);
  });

  it('buying the big plots first gains little or nothing over buying the small ones first', () => {
    on();
    for (const seed of [3, 7, 11]) {
      const w = new World(256, 256, seed);
      startAnnex(w);
      const a = w.annex!, info = plots(w), start = Uint8Array.from(a.owned);
      const want = info.filter((p) => !p.owned && p.land > 0).sort((x, y) => y.land - x.land).filter((_, k, all) => k < 3 || k >= all.length - 3);
      const total = (order: typeof want): number => {
        a.owned.set(start);
        let sum = 0;
        for (const p of order) { sum += plotPrice(w, p.id, info).money; a.owned[p.id] = 1; }
        return sum;
      };
      const bigFirst = total(want), smallFirst = total([...want].reverse());
      expect(bigFirst / smallFirst, `seed ${seed}`).toBeGreaterThan(0.97);
      expect(bigFirst / smallFirst, `seed ${seed}`).toBeLessThan(1.1);
    }
  });

  it('the starting share is saved; a save without it still prices every plot', () => {
    on();
    const w = new World(256, 256, 3);
    startAnnex(w);
    const back = deserialize(serialize(w));
    expect(back.annex!.startShare).toBe(w.annex!.startShare);
    const next = plots(w).find((p) => !p.owned)!;
    expect(plotPrice(back, next.id).money).toBe(plotPrice(w, next.id).money);
    const snap = JSON.parse(JSON.stringify(serialize(w)));
    delete snap.annex.startShare;
    const old = deserialize(snap);
    expect(old.annex!.startShare).toBeUndefined();
    for (const p of plots(old)) expect(Number.isFinite(plotPrice(old, p.id).money) && plotPrice(old, p.id).money > 0).toBe(true);
  });
});

describe('a start a first town fits on (the sweep before annexing went on for everyone, 2026-12-24)', () => {
  /** The size of each piece of owned dry land, per tile (0 elsewhere). */
  function pieces(w: World): Int32Array {
    const mask = ownedMask(w)!, W = w.grid.width, n = W * w.grid.height, T = w.layers.terrain, size = new Int32Array(n), seen = new Uint8Array(n);
    for (let s = 0; s < n; s++) {
      if (seen[s] || mask[s] !== 1 || T[s] === TERRAIN_WATER) continue;
      const all = [s];
      seen[s] = 1;
      for (let h = 0; h < all.length; h++) {
        const i = all[h], x = i % W;
        for (const j of [x > 0 ? i - 1 : -1, x < W - 1 ? i + 1 : -1, i - W, i + W]) if (j >= 0 && j < n && !seen[j] && mask[j] === 1 && T[j] !== TERRAIN_WATER) { seen[j] = 1; all.push(j); }
      }
      for (const i of all) size[i] = all.length;
    }
    return size;
  }

  it('the highway from the edge ends on the biggest piece of the start, not on a sliver across the river', () => {
    on();
    // This map's highway used to stop on about 100 owned tiles cut off from the other 2,488.
    const w = new World(128, 128, 39723, { mapType: 'river', waterAmount: 'high', countryside: 'farmland', vegAmount: 'high' });
    startAnnex(w);
    const size = pieces(w), biggest = Math.max(...size), mask = ownedMask(w)!;
    let onBiggest = false;
    for (let i = 0; i < size.length; i++) if (w.layers.roadClass[i] === ROAD_HIGHWAY && mask[i] === 1 && size[i] === biggest) onBiggest = true;
    expect(biggest).toBeGreaterThan(2000);
    expect(onBiggest).toBe(true);
  });

  it('an island start that is mostly sea takes a second plot, up to minStartLand of dry land', () => {
    on();
    const make = () => new World(128, 128, 15966, { mapType: 'island', waterAmount: 'low', countryside: 'verydry', vegAmount: 'high' });
    const w = make();
    startAnnex(w);
    const dry = (x: World) => plots(x).reduce((sum, p) => sum + (p.owned ? p.land : 0), 0);
    expect(dry(w)).toBeGreaterThanOrEqual(BALANCE.annex.minStartLand);
    expect(w.annex!.startShare).toBeCloseTo(dry(w) / plots(w).reduce((sum, p) => sum + p.land, 0), 6);
    // The first plot offered costs what a first plot costs: the climb starts from the land the game began with.
    const offers = plots(w).filter((p) => !p.owned && p.neighbors.some((k) => plots(w)[k].owned)).map((p) => plotPrice(w, p.id).money);
    expect(Math.min(...offers)).toBeLessThan(300_000);
    Object.assign(BALANCE.annex, { minStartLand: 0 });
    const bare = make();
    startAnnex(bare);
    expect(dry(bare)).toBeLessThan(600);   // what it was
  });

  it('an ordinary map still starts on one plot', () => {
    on();
    for (const [size, seed, mapType] of [[128, 11, 'river'], [256, 5, 'coastal'], [256, 9, 'lakes'], [256, 4, 'bay']] as const) {
      const w = new World(size, size, seed, { mapType });
      startAnnex(w);
      expect(ownedPlotCount(w)).toBe(1);
    }
  });
});
