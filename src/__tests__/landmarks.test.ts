// Landmarks (sim/landmarks.ts): unique buildings unlocked by the growth ladder, as rows of data.

import './pcOffBaseline';
import { describe, it, expect, afterEach } from 'vitest';
import type { World } from '../sim/World';
import { BALANCE } from '../data/balance';
import { BUILDING_SEAPORT, TERRAIN_WATER } from '../sim/constants';
import { landmarkKinds, landmarkRow, isLandmarkKind, landmarkUnlocked, landmarkRefusal, landmarkCount, landmarkLandValueReach } from '../sim/landmarks';
import { buildingShape, placementRules, footprintTiles } from '../sim/buildingShapes';
import { buildingUnlocked, unlockPopulation, bigProjectPc, addLeisureLandValue } from '../sim/leisure';
import { PlaceBuildingCommand } from '../commands/PlaceBuildingCommand';
import { BulldozeCommand } from '../commands/BulldozeCommand';
import { CommandHistory } from '../commands/CommandHistory';
import { serialize, deserialize } from '../persistence/Serializer';
import { BUILDING_NAME } from '../ui/TileInfoPanel';
import { en } from '../i18n/locales/en';
import { landWorld } from './pcTestWorld';

const byId = (id: string): number => landmarkKinds().find((k) => landmarkRow(k)!.id === id)!;
const GARDEN = byId('gardenTower'), HUB = byId('logisticsHub'), LOFTS = byId('riversideLofts'), SHIPYARD = byId('shipyard'),
  DATA = byId('dataCenter'), ARCOLOGY = byId('arcology');

/** Rows changed by a test, put back after it. */
const saved = new Map<number, string>();
function change(kind: number, patch: Partial<NonNullable<ReturnType<typeof landmarkRow>>>): void {
  if (!saved.has(kind)) saved.set(kind, JSON.stringify(BALANCE.landmarks.kinds[kind]));
  Object.assign(BALANCE.landmarks.kinds[kind], patch);
}

/**
 * A 60k city with money and PC to spare. These tests use the garden tower as any landmark, so its own need
 * (full services at its site: tested on its own below) is set aside; `services` false keeps it.
 */
function bigCity(size = 64, services = false): World {
  const w = landWorld(size);
  w.politics.peakPopulation = 60_000;
  w.budget.money = 1e9;
  w.budget.politicalCapital = 1000;
  if (!services) change(GARDEN, { needs: undefined });
  return w;
}
afterEach(() => { for (const [k, json] of saved) BALANCE.landmarks.kinds[k] = JSON.parse(json); saved.clear(); });

describe('the landmark table', () => {
  it("lists the owner's 21, five of them ready at Big City, the rest stubs", () => {
    const rows = landmarkKinds().map((k) => landmarkRow(k)!);
    expect(rows.length).toBe(21);
    expect(Math.min(...landmarkKinds())).toBe(39);       // 36 is retired; 1–38 are in use
    expect(rows.filter((r) => r.ready).map((r) => r.id).sort()).toEqual(['brewery', 'gardenTower', 'logisticsHub', 'marketHall', 'officeTower']);
    expect(rows.filter((r) => r.ready).every((r) => r.rung === 'bigCity')).toBe(true);
    expect(new Set(rows.map((r) => r.id)).size).toBe(21);
    const zones = { R: 0, C: 0, I: 0 };
    for (const r of rows) zones[r.zone]++;
    expect(zones).toEqual({ R: 6, C: 8, I: 7 });
  });

  it('every row is whole: a rung that exists, a price, a shape, a name, a capacity', () => {
    for (const kind of landmarkKinds()) {
      const row = landmarkRow(kind)!;
      expect(BALANCE.growthLadder.rungs.some((r) => r.id === row.rung), row.id).toBe(true);
      expect(BALANCE.buildings[kind].cost, row.id).toBeGreaterThan(0);
      expect(BALANCE.buildings[kind].maintenance, row.id).toBeGreaterThan(0);
      expect(buildingShape(kind).length, row.id).toBe(row.size[0] * row.size[1]);
      expect(placementRules(kind).noRotation, row.id).toBe(true);
      expect(BUILDING_NAME[kind], row.id).toBe('buildings.' + row.id);
      expect((en.buildings as Record<string, string>)[row.id], row.id).toBeTruthy();
      expect(Object.values(row.capacity).some((n) => n! > 0), row.id).toBe(true);
      expect(row.max).toBeGreaterThanOrEqual(1);
      expect(unlockPopulation(kind)).toBe(BALANCE.growthLadder.rungs.find((r) => r.id === row.rung)!.population);
      expect(bigProjectPc(kind)).toBe(row.pcCost);
    }
    expect(isLandmarkKind(5)).toBe(false);
    expect(placementRules(LOFTS).needsWaterEdge).toBe(true);
    expect(placementRules(GARDEN).needsWaterEdge).toBeUndefined();
  });
});

describe('placing a landmark', () => {
  it('unlocks at its rung, by the largest population the city has had; a stub never does', () => {
    const w = landWorld(48);
    w.budget.money = 1e9;
    w.politics.peakPopulation = 49_000;
    expect(buildingUnlocked(w, GARDEN)).toBe(false);
    const early = new PlaceBuildingCommand(10, 10, GARDEN);
    expect(early.execute(w)).toBe(false);
    expect(early.failReason).toBe('locked');
    w.politics.peakPopulation = 50_000;
    w.stats.population = 100;                           // most have left: still unlocked
    expect(landmarkUnlocked(w, GARDEN)).toBe(true);
    w.politics.peakPopulation = 2_000_000;
    expect(buildingUnlocked(w, ARCOLOGY)).toBe(false);  // a stub
  });

  it('is placed and undone by the ordinary command, costs its price, and is one per city', () => {
    const w = bigCity();
    const history = new CommandHistory(w);
    const money = w.budget.money;
    expect(history.run(new PlaceBuildingCommand(10, 10, GARDEN))).toBe(true);
    expect(landmarkCount(w, GARDEN)).toBe(1);
    expect(money - w.budget.money).toBe(BALANCE.buildings[GARDEN].cost);
    expect(w.layers.building[w.grid.idx(12, 12)]).toBe(GARDEN);   // 3×3
    const again = new PlaceBuildingCommand(30, 30, GARDEN);
    expect(again.execute(w)).toBe(false);
    expect(again.failReason).toBe('alreadyBuilt');
    expect(w.placeBlocker(30, 30, GARDEN)).toBe('alreadyBuilt');
    // Saved and loaded like any building.
    const loaded = deserialize(JSON.parse(JSON.stringify(serialize(w))));
    expect(landmarkCount(loaded, GARDEN)).toBe(1);
    expect(loaded.layers.building[loaded.grid.idx(12, 12)]).toBe(GARDEN);
    // Bulldozed, the city may build it again.
    expect(history.run(new BulldozeCommand(11, 11))).toBe(true);
    expect(landmarkCount(w, GARDEN)).toBe(0);
    expect(w.placeBlocker(30, 30, GARDEN)).toBe(null);
    history.undo();
    expect(landmarkCount(w, GARDEN)).toBe(1);
    history.undo();
    expect(landmarkCount(w, GARDEN)).toBe(0);
    expect(w.budget.money).toBe(money);
  });

  it('a row with max 2 allows two', () => {
    const w = bigCity();
    change(GARDEN, { max: 2 });
    expect(new PlaceBuildingCommand(10, 10, GARDEN).execute(w)).toBe(true);
    expect(new PlaceBuildingCommand(20, 10, GARDEN).execute(w)).toBe(true);
    expect(w.placeBlocker(30, 10, GARDEN)).toBe('alreadyBuilt');
  });

  it('lifts the land value around it, fading with distance', () => {
    const w = bigCity();
    expect(new PlaceBuildingCommand(20, 20, GARDEN).execute(w)).toBe(true);
    const acc = new Float64Array(w.grid.width * w.grid.height);
    addLeisureLandValue(w, acc, 0, 0, w.grid.width - 1, w.grid.height - 1);
    const lv = landmarkRow(GARDEN)!.landValue;
    expect(acc[w.grid.idx(23, 21)]).toBe(lv.bonus);                 // touching it
    expect(acc[w.grid.idx(21, 21)]).toBe(0);                        // its own tiles
    expect(acc[w.grid.idx(26, 21)]).toBeLessThan(lv.bonus);
    expect(acc[w.grid.idx(26, 21)]).toBeGreaterThan(0);
    expect(acc[w.grid.idx(22 + lv.radius + 1, 21)]).toBe(0);
    expect(landmarkLandValueReach()).toBeGreaterThanOrEqual(lv.radius);
  });
});

describe('what a landmark needs', () => {
  const tiles = (w: World, kind: number, x: number, y: number) => footprintTiles(w.grid.width, w.grid.height, x, y, kind, 0)!;

  it('an open freeway point within reach (the logistics hub)', () => {
    const w = bigCity();
    expect(w.placeBlocker(20, 20, HUB)).toBe('needsFreewayPoint');
    const refused = new PlaceBuildingCommand(20, 20, HUB);
    expect(refused.execute(w)).toBe(false);
    expect(refused.failReason).toBe('needsFreewayPoint');
    expect(en.ui.toast.needsFreewayPoint && en.ui.hud.needsFreewayPoint).toBeTruthy();
    // Far more reach than the map is wide, and still no open point: refused all the same.
    change(HUB, { needs: { freewayPointWithin: 1000 } });
    expect(w.placeBlocker(20, 20, HUB)).toBe('needsFreewayPoint');
    change(HUB, { needs: {} });
    expect(w.placeBlocker(20, 20, HUB)).toBe(null);
  });

  it('water beside it (the ordinary rule), a seaport, spare power, prime land, full services', () => {
    const w = bigCity();
    for (const k of [LOFTS, SHIPYARD, DATA, ARCOLOGY]) change(k, { ready: true });
    w.politics.peakPopulation = 2_000_000;
    expect(w.placeBlocker(20, 20, LOFTS)).toBe('noWater');
    w.layers.terrain[w.grid.idx(19, 20)] = TERRAIN_WATER;
    expect(w.placeBlocker(20, 20, LOFTS)).toBe(null);

    w.layers.terrain[w.grid.idx(29, 30)] = TERRAIN_WATER;   // the shipyard stands beside water too
    expect(w.placeBlocker(30, 30, SHIPYARD)).toBe('needsHarbor');
    w.buildings.push({ kind: BUILDING_SEAPORT, tx: 2, ty: 2 } as World['buildings'][number]);
    expect(w.placeBlocker(30, 30, SHIPYARD)).toBe(null);

    expect(w.placeBlocker(30, 30, DATA)).toBe('needsPower');
    w.stats.powerSupply = 1000; w.stats.powerDemand = 1000 - landmarkRow(DATA)!.needs!.sparePower!;
    expect(w.placeBlocker(30, 30, DATA)).toBe(null);

    const site = tiles(w, ARCOLOGY, 40, 40);
    for (const i of site) w.layers.landValue[i] = 100;
    expect(landmarkRefusal(w, ARCOLOGY, site)).toBe('needsPrimeLand');
    for (const i of site) w.layers.landValue[i] = 200;
    expect(landmarkRefusal(w, ARCOLOGY, site)).toBe('needsServices');
    const L = w.layers;
    for (const layer of [L.power, L.water, L.sewage, L.police, L.fireStation, L.school]) layer[site[0]] = 1;
    expect(landmarkRefusal(w, ARCOLOGY, site)).toBe('needsServices');   // no hospital in reach
    L.hospital[site[site.length - 1]] = 1;
    expect(landmarkRefusal(w, ARCOLOGY, site)).toBe(null);
    expect(w.placeBlocker(40, 40, ARCOLOGY)).toBe(null);
  });

  it('the garden tower needs full services at its site (ENGINEER 3, 2026-12-09)', () => {
    const w = bigCity(64, true);
    expect(w.placeBlocker(20, 20, GARDEN)).toBe('needsServices');
    const L = w.layers, site = tiles(w, GARDEN, 20, 20);
    for (const layer of [L.power, L.water, L.sewage, L.police, L.fireStation, L.school, L.hospital]) layer[site[0]] = 1;
    expect(w.placeBlocker(20, 20, GARDEN)).toBe(null);
  });

  it('blocked land is said before a need', () => {
    const w = bigCity();
    w.setRoad(21, 21, 1);
    expect(w.placeBlocker(20, 20, HUB)).toBe('blocked');
  });
});
