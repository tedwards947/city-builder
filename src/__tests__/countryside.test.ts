// Countryside, phase 1 (sim/countryside.ts; EXPANSION_DESIGN.md §2): the ground type of land not yet owned.

import { describe, it, expect, afterEach } from 'vitest';
import { World } from '../sim/World';
import { BALANCE } from '../data/balance';
import { TERRAIN_WATER, VEG_TREE_1 } from '../sim/constants';
import { makePlots, startAnnex, plots, buyPlot, packAnnex, unpackAnnex } from '../sim/annex';
import { makeGround, fitTrees, patchGrid, patchDistance, groundAt, GROUND_NONE, GROUND_FARMLAND, GROUND_FOREST, GROUND_DESERT, GROUND_SCRUB } from '../sim/countryside';
import { serialize, deserialize } from '../persistence/Serializer';
import { landWorld } from './pcTestWorld';

const shipped = { ...BALANCE.annex };
const on = () => Object.assign(BALANCE.annex, { enabled: true });
afterEach(() => { Object.assign(BALANCE.annex, shipped); });

/** A 128 map of open land with a river down the middle (x 62–65) and a wood in the far east (x 108–123, y 40–79). */
function riverMap(seed = 77): World {
  const w = landWorld(128);
  Object.defineProperty(w, 'seed', { value: seed });
  for (let y = 0; y < 128; y++) for (let x = 62; x <= 65; x++) w.layers.terrain[y * 128 + x] = TERRAIN_WATER;
  for (let y = 40; y < 80; y++) for (let x = 108; x < 124; x++) w.layers.vegetation[y * 128 + x] = VEG_TREE_1;
  return w;
}

/** Every map the rules are checked on: each kind, each Countryside choice, two sizes. */
const CHOICES = ['farmland', 'mixed', 'dry', 'verydry'] as const;
function eachMap(each: (w: World, a: ReturnType<typeof patchGrid>, g: Uint8Array, name: string) => void, kinds: readonly ('river' | 'lakes' | 'coastal' | 'bay' | 'island')[] = ['river', 'lakes', 'coastal', 'bay', 'island']): void {
  for (const countryside of CHOICES) for (const mapType of kinds) for (const [size, seed] of [[128, 3], [256, 8]] as const) {
    const w = new World(size, size, seed, { mapType, countryside, vegAmount: 'medium' }), a = patchGrid(w);
    each(w, a, makeGround(w, a), `${countryside} ${mapType} ${size}`);
  }
}
/** The sizes of the regions of type `t` (patches joined edge to edge). */
function regions(g: Uint8Array, cols: number, rows: number, t: number): number[] {
  const seen = new Uint8Array(g.length), out: number[] = [];
  for (let s = 0; s < g.length; s++) {
    if (g[s] !== t || seen[s]) continue;
    const q = [s];
    seen[s] = 1;
    for (let h = 0; h < q.length; h++) {
      const x = q[h] % cols, y = (q[h] - x) / cols;
      for (const [dx, dy] of [[1, 0], [-1, 0], [0, 1], [0, -1]]) {
        const nx = x + dx, ny = y + dy, r = ny * cols + nx;
        if (nx >= 0 && ny >= 0 && nx < cols && ny < rows && g[r] === t && !seen[r]) { seen[r] = 1; q.push(r); }
      }
    }
    out.push(q.length);
  }
  return out;
}
const desertShare = (g: Uint8Array): number => { let d = 0, land = 0; for (const v of g) { if (v !== GROUND_NONE) land++; if (v === GROUND_DESERT) d++; } return land ? d / land : 0; };

describe('the ground of a new map', () => {
  it('is nothing on a patch that is all water, forest in a wood where it is wet enough, and the same grid as the plots', () => {
    const w = riverMap();
    const a = makePlots(w), g = makeGround(w, a);
    expect(patchGrid(w)).toEqual({ size: a.size, cols: a.cols, rows: a.rows });
    expect(g.length).toBe(a.cols * a.rows);
    const at = (px: number, py: number) => g[py * a.cols + px];
    for (let py = 0; py < a.rows; py++) for (const px of [14, 15, 16, 17]) expect(at(px, py)).not.toBe(GROUND_NONE);   // the banks, and the two shore patches (half water each)
    const isle = new World(128, 128, 4, { mapType: 'island' }), sea = makeGround(isle, patchGrid(isle));
    expect(sea[0]).toBe(GROUND_NONE);                                // open sea
    for (let py = 11; py < 19; py++) for (let px = 28; px < 30; px++) expect(at(px, py)).toBe(GROUND_FOREST);   // inside the wood
    // Very dry: the same wood is no forest (too dry for one), and its trees will go.
    w.terrainOptions.countryside = 'verydry';
    const dry = makeGround(w, a);
    expect(dry.includes(GROUND_FOREST)).toBe(false);
  });

  it('RULE: desert touches only desert, scrub and water, and keeps its distance from forest', { timeout: 30000 }, () => {
    const G = BALANCE.annex.ground;
    eachMap((_w, a, g, name) => {
      const wood = patchDistance(a.cols, a.rows, (q) => g[q] === GROUND_FOREST);
      let touching = 0, nearWood = 0;
      for (let q = 0; q < g.length; q++) {
        if (g[q] !== GROUND_DESERT) continue;
        if (wood[q] <= G.buffer) nearWood++;
        const x = q % a.cols, y = (q - x) / a.cols;
        for (let dy = -1; dy <= 1; dy++) for (let dx = -1; dx <= 1; dx++) {
          const nx = x + dx, ny = y + dy;
          if (nx < 0 || ny < 0 || nx >= a.cols || ny >= a.rows) continue;
          const o = g[ny * a.cols + nx];
          if (o !== GROUND_DESERT && o !== GROUND_SCRUB && o !== GROUND_NONE) touching++;
        }
      }
      expect(touching, name).toBe(0);
      expect(nearWood, name).toBe(0);
    });
  });

  it('RULE: no small regions of desert, farmland or forest', { timeout: 30000 }, () => {
    const G = BALANCE.annex.ground;
    eachMap((_w, a, g, name) => {
      for (const n of regions(g, a.cols, a.rows, GROUND_DESERT)) expect(n, name + ' desert').toBeGreaterThanOrEqual(G.minDesert);
      // Farmland by the belt: its field cells joined side to side.
      const bc = a.cols / 4, belts = new Uint8Array(bc * (a.rows / 4)), farmIn = new Int32Array(belts.length);
      for (let q = 0; q < g.length; q++) if (g[q] === GROUND_FARMLAND) farmIn[Math.floor(Math.floor(q / a.cols) / 4) * bc + Math.floor((q % a.cols) / 4)]++;
      for (let c = 0; c < belts.length; c++) belts[c] = farmIn[c] > 0 ? 1 : 0;
      const cellsOf = new Uint8Array(belts.length);
      for (let s = 0; s < belts.length; s++) {
        if (!belts[s] || cellsOf[s]) continue;
        const q = [s];
        let size = 0;
        cellsOf[s] = 1;
        for (let h = 0; h < q.length; h++) {
          const x = q[h] % bc, y = (q[h] - x) / bc;
          size += farmIn[q[h]];
          for (const [dx, dy] of [[1, 0], [-1, 0], [0, 1], [0, -1]]) { const nx = x + dx, ny = y + dy, r = ny * bc + nx; if (nx >= 0 && ny >= 0 && nx < bc && ny < a.rows / 4 && belts[r] && !cellsOf[r]) { cellsOf[r] = 1; q.push(r); } }
        }
        expect(size, name + ' farm belt').toBeGreaterThanOrEqual(G.minFarm);
      }
      for (const n of regions(g, a.cols, a.rows, GROUND_FOREST)) expect(n, name + ' forest').toBeGreaterThanOrEqual(G.minForest);
    });
  });

  it('RULE: farmland keeps to the field grid: a 16 × 16 cell is farmland all over (woods and water apart) or not at all', { timeout: 30000 }, () => {
    eachMap((_w, a, g, name) => {
      let cut = 0;
      for (let by = 0; by < a.rows; by += 4) for (let bx = 0; bx < a.cols; bx += 4) {
        let farm = 0, open = 0;
        for (let y = by; y < Math.min(a.rows, by + 4); y++) for (let x = bx; x < Math.min(a.cols, bx + 4); x++) {
          const t = g[y * a.cols + x];
          if (t === GROUND_NONE || t === GROUND_FOREST) continue;
          open++;
          if (t === GROUND_FARMLAND) farm++;
        }
        if (farm !== 0 && farm !== open) cut++;
      }
      expect(cut, name).toBe(0);
    });
  });

  it('RULE: how much is desert follows the Countryside choice: none for Farmland, at most about 60% for Dry, about 85% for Very dry', { timeout: 30000 }, () => {
    const by: Record<string, number[]> = { farmland: [], mixed: [], dry: [], verydry: [] };
    eachMap((w, _a, g) => { by[w.terrainOptions.countryside!].push(desertShare(g)); });
    const mean = (v: number[]) => v.reduce((s, x) => s + x, 0) / v.length;
    for (const v of by.farmland) expect(v).toBe(0);
    for (const v of by.mixed) expect(v).toBeLessThanOrEqual(0.36);
    for (const v of by.dry) expect(v).toBeLessThanOrEqual(0.61);
    for (const v of by.verydry) { expect(v).toBeGreaterThanOrEqual(0.75); expect(v).toBeLessThanOrEqual(0.9); }
    expect(mean(by.mixed)).toBeLessThan(mean(by.dry));
    expect(mean(by.dry)).toBeLessThan(mean(by.verydry));
    // Farmland is the default.
    const w = new World(128, 128, 3, { mapType: 'river' }), d = new World(128, 128, 3, { mapType: 'river', countryside: 'farmland' });
    expect([...makeGround(w, patchGrid(w))]).toEqual([...makeGround(d, patchGrid(d))]);
  });

  it('is the same for the same map, differs with the seed, and leaves the map and the world\'s random numbers alone', () => {
    const make = (seed: number) => { const w = riverMap(seed); w.terrainOptions.countryside = 'mixed'; return w; };
    const a = make(77), b = make(77), c = make(78);
    const trees = [...a.layers.vegetation];
    const ga = makeGround(a, makePlots(a));
    expect([...makeGround(b, makePlots(b))]).toEqual([...ga]);
    expect([...makeGround(c, makePlots(c))]).not.toEqual([...ga]);
    expect([...a.layers.vegetation]).toEqual(trees);
    const fresh = make(77);
    expect(a.rng()).toBe(fresh.rng());
  });

  it('comes in blobs: few patches stand alone among another type', () => {
    for (const [seed, mapType] of [[3, 'classic'], [5, 'coastal'], [9, 'lakes']] as const) {
      const w = new World(256, 256, seed, { mapType, countryside: 'mixed' }), a = makePlots(w), g = makeGround(w, a);
      let dry = 0, alone = 0;
      const kinds = new Set<number>();
      for (let py = 1; py < a.rows - 1; py++) for (let px = 1; px < a.cols - 1; px++) {
        const t = g[py * a.cols + px];
        if (t === GROUND_NONE) continue;
        dry++; kinds.add(t);
        if ([[1, 0], [-1, 0], [0, 1], [0, -1]].every(([dx, dy]) => g[(py + dy) * a.cols + px + dx] !== t)) alone++;
      }
      expect(kinds.has(GROUND_FARMLAND), mapType).toBe(true);
      expect(alone / dry, mapType).toBeLessThan(0.02);
    }
  });
});

describe('the trees of a new map', () => {
  it('RULE: no tree on scrub or desert; the woods and the scatter on grass and farmland are left', () => {
    for (const countryside of ['mixed', 'dry', 'verydry'] as const) {
      const w = new World(256, 256, 8, { mapType: 'coastal', countryside, vegAmount: 'medium' }), a = patchGrid(w), ground = makeGround(w, a), W = 256;
      const before = [...w.layers.vegetation];
      const dryTile = (i: number) => { const t = ground[Math.floor(Math.floor(i / W) / a.size) * a.cols + Math.floor((i % W) / a.size)]; return t === GROUND_DESERT || t === GROUND_SCRUB; };
      expect(before.some((v, i) => v !== 0 && dryTile(i))).toBe(true);     // the map had trees there
      const { taken } = fitTrees(w, { ...a, ground });
      expect(taken).toBeGreaterThan(0);
      let kept = 0;
      for (let i = 0; i < W * W; i++) {
        if (dryTile(i)) expect(w.layers.vegetation[i]).toBe(0);
        else if (before[i] !== 0) { expect(w.layers.vegetation[i]).toBe(before[i]); kept++; }
      }
      if (countryside !== 'verydry') expect(kept).toBeGreaterThan(0);
    }
  });

  it('RULE: trees are planted along a river, not along a lake or the sea', () => {
    const river = riverMap();
    river.layers.vegetation.fill(0);
    const a = patchGrid(river), planted = fitTrees(river, { ...a, ground: makeGround(river, a) }).planted;
    expect(planted).toBeGreaterThan(50);
    for (let i = 0; i < 128 * 128; i++) if (river.layers.vegetation[i]) { const x = i % 128; expect(x >= 59 && x <= 68).toBe(true); expect(river.layers.terrain[i]).not.toBe(TERRAIN_WATER); }
    // A sea over the west half of the map: no narrow water, no trees.
    const sea = landWorld(128);
    for (let y = 0; y < 128; y++) for (let x = 0; x < 64; x++) sea.layers.terrain[y * 128 + x] = TERRAIN_WATER;
    const b = patchGrid(sea);
    expect(fitTrees(sea, { ...b, ground: makeGround(sea, b) }).planted).toBe(0);
    // A Lakes map has no river: none planted, small lakes or not.
    const lakes = new World(256, 256, 9, { mapType: 'lakes' }), c = patchGrid(lakes);
    expect(fitTrees(lakes, { ...c, ground: makeGround(lakes, c) }).planted).toBe(0);
    const real = new World(256, 256, 23, { mapType: 'river' }), d = patchGrid(real);
    expect(fitTrees(real, { ...d, ground: makeGround(real, d) }).planted).toBeGreaterThan(50);
    // Very dry: the river's banks are scrub or desert, so none there either.
    const dry = riverMap();
    dry.terrainOptions.countryside = 'verydry';
    dry.layers.vegetation.fill(0);
    const g = makeGround(dry, a);
    fitTrees(dry, { ...a, ground: g });
    for (let i = 0; i < 128 * 128; i++) if (dry.layers.vegetation[i]) { const t = g[Math.floor(Math.floor(i / 128) / 4) * a.cols + Math.floor((i % 128) / 4)]; expect(t === GROUND_DESERT || t === GROUND_SCRUB).toBe(false); }
  });
});

describe('the plots of a new map', () => {
  it('RULE: in farmland a plot\'s border follows the field grid: no mostly-farmland cell is in two plots', { timeout: 30000 }, () => {
    on();
    for (const [mapType, seed] of [['river', 5], ['lakes', 9], ['island', 4]] as const) {
      const w = new World(256, 256, seed, { mapType });
      startAnnex(w);
      const a = w.annex!;
      let cells = 0, cut = 0;
      for (let by = 0; by < a.rows; by += 4) for (let bx = 0; bx < a.cols; bx += 4) {
        let farm = 0, land = 0;
        const plotsIn = new Set<number>();
        for (let y = by; y < by + 4; y++) for (let x = bx; x < bx + 4; x++) {
          const q = y * a.cols + x;
          plotsIn.add(a.plotOf[q]);
          if (a.ground[q] !== GROUND_NONE) land++;
          if (a.ground[q] === GROUND_FARMLAND) farm++;
        }
        if (land === 0 || farm * 2 < land) continue;
        cells++;
        if (plotsIn.size > 1) cut++;
      }
      expect(cells, mapType).toBeGreaterThan(20);
      expect(cut, mapType).toBe(0);
    }
  });
});

describe('in a game', () => {
  it('shows only on land the city does not own, and a bought plot is plain land with its trees', () => {
    on();
    const w = new World(256, 256, 5, { mapType: 'coastal' });
    startAnnex(w);
    const a = w.annex!, W = 256;
    const info = plots(w);
    for (const p of info) {
      expect(p.farmland + p.desert).toBeLessThanOrEqual(p.land);
      expect(p.farmland + p.desert + p.forest).toBeGreaterThanOrEqual(0);
    }
    expect(info.reduce((s, p) => s + p.farmland, 0)).toBeGreaterThan(0);
    const tilesOf = (id: number) => { const out: number[] = []; for (let i = 0; i < W * W; i++) if (a.plotOf[((i / W | 0) >> 2) * a.cols + ((i % W) >> 2)] === id) out.push(i); return out; };
    const home = info.find((p) => p.owned)!;
    for (const i of tilesOf(home.id)) expect(groundAt(w, i)).toBe(GROUND_NONE);
    const next = info.find((p) => !p.owned && p.neighbors.includes(home.id) && p.farmland + p.desert > 0)!;
    const mine = tilesOf(next.id);
    expect(mine.some((i) => groundAt(w, i) !== GROUND_NONE)).toBe(true);
    const trees = [...w.layers.vegetation], ground = [...a.ground];
    w.budget.money = 1e9; w.budget.politicalCapital = 1e6;
    expect(buyPlot(w, next.id)).toBeNull();
    for (const i of mine) expect(groundAt(w, i)).toBe(GROUND_NONE);
    expect([...w.layers.vegetation]).toEqual(trees);               // the forest is the trees, and they stay
    expect([...a.ground]).toEqual(ground);                         // what the land was is kept, for farmland zoning later
  });

  it('RULE: desert and scrub keep their look on land the city annexes; farmland, grass and forest show nothing of their own', () => {
    on();
    const w = new World(256, 256, 8, { mapType: 'coastal', countryside: 'dry' });
    startAnnex(w);
    const a = w.annex!, W = 256;
    const typeOf = (i: number) => a.ground[Math.floor(Math.floor(i / W) / a.size) * a.cols + Math.floor((i % W) / a.size)];
    const ownedAt = (i: number) => a.owned[a.plotOf[Math.floor(Math.floor(i / W) / a.size) * a.cols + Math.floor((i % W) / a.size)]] === 1;
    a.owned.fill(1);                                                  // the whole map annexed
    let dry = 0, green = 0;
    for (let i = 0; i < W * W; i += 7) {
      const t = typeOf(i);
      expect(ownedAt(i)).toBe(true);
      if (t === GROUND_DESERT || t === GROUND_SCRUB) { expect(groundAt(w, i)).toBe(t); dry++; }
      else { expect(groundAt(w, i)).toBe(GROUND_NONE); if (t !== GROUND_NONE) green++; }
    }
    expect(dry).toBeGreaterThan(100);
    expect(green).toBeGreaterThan(100);
  });

  it('is saved with the plots; a save without it, or with it damaged, has plain land and keeps its plots', () => {
    on();
    const w = new World(128, 128, 7);
    startAnnex(w);
    const back = deserialize(serialize(w));
    expect([...back.annex!.ground]).toEqual([...w.annex!.ground]);
    back.layers.terrain.fill(TERRAIN_WATER);                        // saved, not worked out again from the land
    expect([...deserialize(serialize(back)).annex!.ground]).toEqual([...w.annex!.ground]);
    const good = packAnnex(w)!;
    expect(good.ground!.length).toBeLessThan(w.annex!.ground.length);   // runs
    for (const bad of [undefined, 'x', [1], [9, 4], [1, 0.5], good.ground!.slice(2), [...good.ground!, 1, 1]]) {
      const got = unpackAnnex(w, { ...good, ground: bad });
      expect(got).not.toBeNull();
      expect(got!.ground.every((g) => g === GROUND_NONE)).toBe(true);
      expect([...got!.owned]).toEqual([...w.annex!.owned]);
    }
  });

  it('is not there with annexing off', () => {
    const w = new World(128, 128, 7);
    startAnnex(w);
    expect(w.annex).toBeNull();
    expect(groundAt(w, 5000)).toBe(GROUND_NONE);
    expect(serialize(w).annex).toBeUndefined();
  });
});
