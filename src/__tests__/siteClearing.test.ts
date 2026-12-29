// The clearing a large building's site needs (sim/siteClearing.ts), against real bulldozing: on the repo's
// cities, each site is cleared for real in the order the quote assumes and the money and PC are compared.
import { describe, it, expect } from 'vitest';
import { deserialize } from '../persistence/Serializer';
import { decodeSaveFile } from '../persistence/SaveFile';
import { startSim } from '../balance/world';
import type { World } from '../sim/World';
import { BUILDING_ARENA, BUILDING_NONE, BUILDING_VILLAGE, RAIL_SURFACE, ROAD_NONE, TERRAIN_WATER, ZONE_R } from '../sim/constants';
import { footprintTiles } from '../sim/buildingShapes';
import { siteClearing, type SiteClearing } from '../sim/siteClearing';
import { pcQuote } from '../sim/politics';
import { siteClearingPreview, siteBlockedText } from '../ui/pcPreview';
import { PlaceBuildingCommand } from '../commands/PlaceBuildingCommand';
import { landWorld, home, residents, displacementCost } from './pcTestWorld';
import { BUILDING_PARK, BUILDING_MID_PARK, ROAD_STREET } from '../sim/constants';
import { BulldozeCommand } from '../commands/BulldozeCommand';
import { EditWaterCommand } from '../commands/EditWaterCommand';

const CITIES = import.meta.glob('../../cities/{golden-1,smallercity}.citysave.json', { query: '?raw', import: 'default', eager: true }) as Record<string, string>;
const load = (text: string) => { const world = deserialize(decodeSaveFile(text).snapshot); world.budget.politicalCapital = 1e7; world.budget.money = 1e9; return { world, sim: startSim(world) }; };

/** Clear the site for real: buildings, then roads and track, then the water; then what placing the building would charge for the homes left. */
export function clearForReal(world: World, run: (c: BulldozeCommand | EditWaterCommand) => boolean, kind: number, tx: number, ty: number): { money: number; pc: number; fits: boolean; refused: number } {
  const { width: W, height: H } = world.grid, L = world.layers;
  const tiles = footprintTiles(W, H, tx, ty, kind, 0)!;
  const m0 = world.budget.money, p0 = world.budget.politicalCapital;
  let refused = 0;
  const doze = (i: number) => { if (!run(new BulldozeCommand(i % W, (i - (i % W)) / W))) refused++; };
  for (const i of tiles) if (L.building[i] !== BUILDING_NONE) doze(i);
  for (const i of tiles) for (let k = 0; k < 4 && (L.roadClass[i] !== ROAD_NONE || (L.rail[i] & RAIL_SURFACE) !== 0 || L.freeway[i] !== 0 || world.overheadStationAt(i)); k++) doze(i);
  const water = tiles.filter((i) => L.terrain[i] === TERRAIN_WATER);
  if (water.length > 0 && !run(new EditWaterCommand(water, false))) refused++;
  const fits = world.canPlaceBuilding(tx, ty, kind, 0);
  let pc = p0 - world.budget.politicalCapital;
  for (const p of pcQuote(world, { type: 'building', tx, ty, kind }).parts) if (p.reason === 'displacement') pc -= p.amount;
  return { money: m0 - world.budget.money, pc, fits, refused };
}

/** Sites for `kind` that need clearing, a few of each sort (with a building, a road, homes, water on them). */
export function sitesToTry(world: World, kind: number, each = 2): { tx: number; ty: number; sort: string; q: SiteClearing }[] {
  const { width: W, height: H } = world.grid, L = world.layers;
  const seen = new Map<string, number>(), out: { tx: number; ty: number; sort: string; q: SiteClearing }[] = [];
  for (let ty = 1; ty < H - 1; ty += 3) for (let tx = 1; tx < W - 1; tx += 3) {
    const tiles = footprintTiles(W, H, tx, ty, kind, 0);
    if (!tiles) continue;
    const sort = [tiles.some((i) => L.building[i] !== BUILDING_NONE) ? 'building' : '', tiles.some((i) => L.roadClass[i] !== ROAD_NONE) ? 'road' : '',
      tiles.some((i) => L.zone[i] === ZONE_R && L.devLevel[i] > 0) ? 'homes' : '', tiles.some((i) => L.terrain[i] === TERRAIN_WATER) ? 'water' : ''].filter(Boolean).join('+');
    if (!sort || sort === 'homes' || (seen.get(sort) ?? 0) >= each) continue;
    const q = siteClearing(world, kind, tx, ty);
    if (!q || q.cannot) continue;
    seen.set(sort, (seen.get(sort) ?? 0) + 1);
    out.push({ tx, ty, sort, q });
  }
  return out;
}

describe('the clearing a large building needs', () => {
  for (const [path, text] of Object.entries(CITIES)) for (const kind of [BUILDING_VILLAGE, BUILDING_ARENA]) {
    it(`matches real bulldozing: ${path.split('/').pop()}, building ${kind}`, () => {
      const sites = sitesToTry(load(text).world, kind);
      expect(sites.length).toBeGreaterThan(3);
      for (const s of sites) {
        const { world, sim } = load(text);
        const real = clearForReal(world, (c) => sim.history.run(c), kind, s.tx, s.ty);
        const where = `${s.sort} at ${s.tx},${s.ty}`;
        expect(real.refused, where).toBe(0);
        expect(real.fits, where).toBe(true);
        expect(s.q.money, where).toBe(real.money);
        expect(s.q.pc, where).toBeCloseTo(real.pc, 6);
      }
    }, 120000);
  }

  it('is nothing for a free site, and for one the building already fits on over homes', () => {
    const { world } = load(Object.values(CITIES)[0]);
    const { width: W, height: H } = world.grid;
    let free = 0;
    for (let ty = 1; ty < H - 1 && free < 5; ty += 2) for (let tx = 1; tx < W - 1 && free < 5; tx += 2) {
      if (!world.canPlaceBuilding(tx, ty, BUILDING_ARENA)) continue;
      free++;
      expect(siteClearing(world, BUILDING_ARENA, tx, ty)).toBeNull();
    }
    expect(free).toBe(5);
    expect(siteClearing(world, BUILDING_ARENA, -3, 2)).toBeNull();
  });

  it('reads as a tag: the cost, the homes marked, the road-lost line, red without the political capital', () => {
    // A street tile on the arena's site, with a home on the site beside it and a home outside it: both lose their last road.
    const w = landWorld(40);
    w.budget.politicalCapital = 1e6;
    w.setRoad(10, 10, ROAD_STREET);
    home(w, 10, 11); home(w, 10, 9);
    expect(w.placeBlocker(10, 10, BUILDING_ARENA)).toBe('blocked');
    const p = siteClearingPreview(w, BUILDING_ARENA, { tx: 10, ty: 10 }, { tx: 11, ty: 11 }, '$1')!;
    // The home on the site is charged with its road and again under the building, as the game does while it stands.
    const q = siteClearing(w, BUILDING_ARENA, 10, 10)!;
    expect(q.pc).toBeCloseTo(3 * displacementCost(), 6);
    expect([q.money, q.residents, q.roadLost, q.removals]).toEqual([5, 2 * residents(), residents(), 1]);
    expect(p.note).toMatch(new RegExp(`^Clear this site first: about \\$5, ◆ [\\d,.]+, ${2 * residents()} residents moved$`));
    expect(p.note2).toBe(`${residents()} residents would lose their last road`);
    expect([p.ok, p.warning, p.money]).toEqual([true, true, '$1']);
    expect(p.tints).toEqual([{ tx: 10, ty: 9, strength: 1 }, { tx: 10, ty: 11, strength: 1 }]);
    w.budget.politicalCapital = 0;
    const poor = siteClearingPreview(w, BUILDING_ARENA, { tx: 10, ty: 10 }, { tx: 11, ty: 11 })!;
    expect([poor.ok, poor.warning, poor.note]).toEqual([false, false, p.note]);
  });

  it('prices water alone as filling it in, and says nothing for a small building or a free site', () => {
    const w = landWorld(40);
    for (let y = 20; y < 24; y++) for (let x = 20; x < 24; x++) w.layers.terrain[w.grid.idx(x, y)] = TERRAIN_WATER;
    const p = siteClearingPreview(w, BUILDING_ARENA, { tx: 20, ty: 20 }, { tx: 21, ty: 21 })!;
    expect(p.note).toBe('Fill in the water first: $12,000');
    expect([p.ok, p.note2, p.tints]).toEqual([true, undefined, []]);
    w.setRoad(5, 5, ROAD_STREET);
    expect(siteClearingPreview(w, BUILDING_PARK, { tx: 5, ty: 5 }, { tx: 5, ty: 5 })).toBeNull();
    expect(siteClearingPreview(w, BUILDING_ARENA, { tx: 30, ty: 30 }, { tx: 30, ty: 30 })).toBeNull();
    // Homes alone do not block a building (it goes straight over them, at its own quoted price): no word about clearing.
    for (let y = 30; y < 34; y++) for (let x = 30; x < 34; x++) home(w, x, y);
    expect(w.placeBlocker(30, 30, BUILDING_ARENA)).toBeNull();
    expect(siteClearing(w, BUILDING_ARENA, 30, 30)).toBeNull();
    expect(siteClearingPreview(w, BUILDING_ARENA, { tx: 30, ty: 30 }, { tx: 30, ty: 30 })).toBeNull();
  });

  it('refuses a large building on a blocked site with a reason: clear it first, or fill in the water', () => {
    const w = landWorld(40);
    w.budget.money = 1e9; w.budget.politicalCapital = 1e6; w.politics.peakPopulation = 5e6;
    w.bigEventLog.games = { tick: 0, medal: 'bronze', held: 1, best: 'bronze' };   // a city that has held the Games: the arena may be placed
    w.setRoad(10, 10, ROAD_STREET);
    for (let y = 20; y < 24; y++) for (let x = 20; x < 24; x++) w.layers.terrain[w.grid.idx(x, y)] = TERRAIN_WATER;
    const onRoad = new PlaceBuildingCommand(10, 10, BUILDING_ARENA), small = new PlaceBuildingCommand(10, 10, BUILDING_MID_PARK);
    expect([onRoad.execute(w), onRoad.failReason]).toEqual([false, 'siteBlocked']);
    expect([small.execute(w), small.failReason ?? null]).toEqual([false, null]);
    expect(siteBlockedText(w, BUILDING_ARENA, 10, 10)).toBe('Clear this site first.');
    expect(siteBlockedText(w, BUILDING_ARENA, 20, 20)).toBe('Fill in the water first.');
  });
});
