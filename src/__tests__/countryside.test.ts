// Countryside, phase 1 (sim/countryside.ts; EXPANSION_DESIGN.md §2): the ground type of land not yet owned.

import { describe, it, expect, afterEach } from 'vitest';
import { World } from '../sim/World';
import { BALANCE } from '../data/balance';
import { TERRAIN_WATER, VEG_TREE_1 } from '../sim/constants';
import { makePlots, startAnnex, plots, buyPlot, packAnnex, unpackAnnex } from '../sim/annex';
import { makeGround, groundAt, GROUND_NONE, GROUND_FARMLAND, GROUND_FOREST, GROUND_DESERT } from '../sim/countryside';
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

describe('the ground of a new map', () => {
  it('is farmland by the water, desert far from it, forest where the trees are, and nothing on water', () => {
    const w = riverMap();
    w.terrainOptions.countryside = 'mixed';
    const a = makePlots(w), g = makeGround(w, a);
    expect(g.length).toBe(a.cols * a.rows);
    const at = (px: number, py: number) => g[py * a.cols + px];
    let nearFarm = 0, near = 0, farFarm = 0, far = 0, desert = 0;
    for (let py = 0; py < a.rows; py++) for (let px = 0; px < a.cols; px++) {
      const d = px < 15 ? 15 - px : px > 16 ? px - 16 : 0;          // patches from the river (patches 15 and 16)
      if (d === 0) { expect(at(px, py)).toBe(GROUND_NONE); continue; }
      if (at(px, py) === GROUND_DESERT) desert++;
      if (d <= 3) { near++; if (at(px, py) === GROUND_FARMLAND) nearFarm++; }
      if (d >= 12 && at(px, py) !== GROUND_FOREST) { far++; if (at(px, py) === GROUND_FARMLAND) farFarm++; }
    }
    expect(nearFarm).toBe(near);                                   // every patch by the river
    expect(desert).toBeGreaterThan(0);
    expect(farFarm / far).toBeLessThan(0.6);                       // mostly desert far away, with pockets of farmland
    for (let py = 11; py < 19; py++) for (let px = 28; px < 30; px++) expect(at(px, py)).toBe(GROUND_FOREST);   // inside the wood
  });

  it('is mostly farmland unless the New City choice says otherwise: Farmland (the default) > Mixed > Dry', () => {
    const share = (kind?: 'farmland' | 'mixed' | 'dry'): number => {
      const w = riverMap();
      if (kind) w.terrainOptions.countryside = kind;
      const g = makeGround(w, makePlots(w));
      let farm = 0, open = 0;
      for (const v of g) { if (v === GROUND_FARMLAND) farm++; if (v === GROUND_FARMLAND || v === GROUND_DESERT) open++; }
      return farm / open;
    };
    expect(share()).toBe(share('farmland'));
    expect(share('farmland')).toBeGreaterThan(0.75);
    expect(share('farmland')).toBeLessThan(1);                       // a little desert
    expect(share('mixed')).toBeLessThan(share('farmland') - 0.1);
    expect(share('dry')).toBeLessThan(share('mixed') - 0.1);
  });

  it('is the same for the same map, differs with the seed, and leaves the world\'s random numbers alone', () => {
    const a = riverMap(), b = riverMap(), c = riverMap(78);
    const ga = makeGround(a, makePlots(a));
    expect([...makeGround(b, makePlots(b))]).toEqual([...ga]);
    expect([...makeGround(c, makePlots(c))]).not.toEqual([...ga]);
    const fresh = riverMap();
    expect(a.rng()).toBe(fresh.rng());
  });

  it('comes in blobs: few patches stand alone among another type', () => {
    for (const [seed, mapType] of [[3, 'classic'], [5, 'coastal'], [9, 'lakes']] as const) {
      const w = new World(256, 256, seed, { mapType }), a = makePlots(w), g = makeGround(w, a);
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
