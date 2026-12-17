// Graphics' scale pass (owner 2026-12-15): the nuclear plant grew to 6×6 and the seaport's yard to 6×4, the
// Police Headquarters shrank to 3×3. A building that GREW took a new kind, so one saved at the old size keeps its
// tiles (constants.ts currentKind); the one that SHRANK is cut down inside its old plot on load (mallResize.ts).

import { describe, it, expect } from 'vitest';
import type { World } from '../sim/World';
import { BALANCE } from '../data/balance';
import {
  BUILDING_NUCLEAR_PLANT, BUILDING_NUCLEAR_PLANT_SMALL, BUILDING_SEAPORT, BUILDING_SEAPORT_SMALL, BUILDING_POLICE_HQ, BUILDING_PARK,
  currentKind, oldSizeKind, isSeaportKind, isNuclearKind, TERRAIN_WATER, TERRAIN_GRASS, ROAD_STREET,
} from '../sim/constants';
import { buildingShape, shapeRoles, footprintTiles, placementRules, alreadyHasOne } from '../sim/buildingShapes';
import { capstoneKinds, capstoneFor, capstoneRow, capstoneWorking, capstoneOutputs, isCapstone } from '../sim/capstones';
import { hasConnectedPort, seaports, portCutOff, portTradeAt } from '../sim/seaport';
import { NEEDS_ROAD } from '../sim/roadCutoff';
import { NetworkSystem } from '../sim/systems/NetworkSystem';
import { PowerSystem } from '../sim/systems/PowerSystem';
import { serialize, deserialize } from '../persistence/Serializer';
import { SAVE_VERSION, migrate, type SaveRecord, type WorldSnapshot } from '../persistence/SaveFormat';
import { shrinkBuildings } from '../persistence/mallResize';
import { builtOnce } from '../ui/Toolbar';
import { landWorld, homes } from './pcTestWorld';

const SIZE = 48;
const box = (kind: number, rot = 0) => {
  const s = buildingShape(kind, rot);
  return { w: Math.max(...s.map(([x]) => x)) - Math.min(...s.map(([x]) => x)) + 1, h: Math.max(...s.map(([, y]) => y)) - Math.min(...s.map(([, y]) => y)) + 1, n: s.length };
};

describe('kinds for the sizes', () => {
  it('an old size maps to today\'s kind and back; anything else to itself', () => {
    expect(currentKind(BUILDING_NUCLEAR_PLANT_SMALL)).toBe(BUILDING_NUCLEAR_PLANT);
    expect(currentKind(BUILDING_SEAPORT_SMALL)).toBe(BUILDING_SEAPORT);
    expect(oldSizeKind(BUILDING_NUCLEAR_PLANT)).toBe(BUILDING_NUCLEAR_PLANT_SMALL);
    expect(oldSizeKind(BUILDING_SEAPORT)).toBe(BUILDING_SEAPORT_SMALL);
    expect(currentKind(BUILDING_PARK)).toBe(BUILDING_PARK);
    expect(oldSizeKind(BUILDING_PARK)).toBe(-1);
    for (const k of [BUILDING_NUCLEAR_PLANT, BUILDING_NUCLEAR_PLANT_SMALL]) { expect(isNuclearKind(k)).toBe(true); expect(NEEDS_ROAD.has(k)).toBe(true); }
    for (const k of [BUILDING_SEAPORT, BUILDING_SEAPORT_SMALL]) { expect(isSeaportKind(k)).toBe(true); expect(NEEDS_ROAD.has(k)).toBe(true); }
  });

  it('the numbers are the old size\'s: only the footprint differs', () => {
    expect(BALANCE.buildings[BUILDING_NUCLEAR_PLANT]).toEqual(BALANCE.buildings[BUILDING_NUCLEAR_PLANT_SMALL]);
    expect(BALANCE.buildings[BUILDING_SEAPORT]).toEqual(BALANCE.buildings[BUILDING_SEAPORT_SMALL]);
    const { size: _a, retired: _r, ...big } = capstoneRow(BUILDING_NUCLEAR_PLANT)!;
    const { size: _b, retired, ...small } = capstoneRow(BUILDING_NUCLEAR_PLANT_SMALL)!;
    expect(big).toEqual(small);
    expect(retired).toBe(true);
    expect(capstoneRow(BUILDING_POLICE_HQ)).toMatchObject({ size: [3, 3], perResident: 0.11, unlockPopulation: 20000 });
  });
});

describe('the nuclear plant, 6×6', () => {
  /** A street along y = 20 with homes above it. */
  function town(): World {
    const w = landWorld(SIZE);
    w.budget.money = 100_000_000;
    for (let x = 2; x <= 44; x++) w.setRoad(x, 20, ROAD_STREET);
    homes(w, 30, 19, 40, 19, 3);
    return w;
  }
  const run = (w: World) => { new NetworkSystem().update(w); new PowerSystem().update(w); };

  it('is a 6×6 block; the old one stays 4×4, and only the new one is offered', () => {
    expect(box(BUILDING_NUCLEAR_PLANT)).toEqual({ w: 6, h: 6, n: 36 });
    expect(box(BUILDING_NUCLEAR_PLANT_SMALL)).toEqual({ w: 4, h: 4, n: 16 });
    expect(capstoneKinds()).toContain(BUILDING_NUCLEAR_PLANT);
    expect(capstoneKinds()).not.toContain(BUILDING_NUCLEAR_PLANT_SMALL);
    expect(capstoneFor('power')).toBe(BUILDING_NUCLEAR_PLANT);
    expect(isCapstone(BUILDING_NUCLEAR_PLANT_SMALL)).toBe(true);
    expect(capstoneOutputs('power')).toEqual({ [BUILDING_NUCLEAR_PLANT]: 1_000_000, [BUILDING_NUCLEAR_PLANT_SMALL]: 1_000_000 });
    for (const k of [BUILDING_NUCLEAR_PLANT, BUILDING_NUCLEAR_PLANT_SMALL]) expect(placementRules(k)).toMatchObject({ onePerCity: true, noRotation: true });
  });

  it('needs all 36 tiles, powers the city from the street beside it, and is the city\'s one plant', () => {
    const w = town();
    expect(w.placeBuilding(40, 21, BUILDING_PARK)).toBe(true);
    expect(w.canPlaceBuilding(35, 21, BUILDING_NUCLEAR_PLANT)).toBe(false);   // would cover the park
    expect(w.placeBuilding(4, 21, BUILDING_NUCLEAR_PLANT)).toBe(true);
    expect(w.buildingTilesAt(9, 26).length).toBe(36);
    expect(w.buildingAt(10, 21)).toBeNull();
    run(w);
    expect(capstoneWorking(w, w.buildings.find((b) => b.kind === BUILDING_NUCLEAR_PLANT)!)).toBe(true);
    expect(w.stats.powerSupply).toBe(1_000_000);
    expect(w.layers.power[w.grid.idx(35, 19)]).toBe(1);
    expect(builtOnce(w, 'nuclearPlant')).toBe(true);
    expect(w.checkPlacement(20, 30, BUILDING_NUCLEAR_PLANT, 0)).toMatchObject({ ok: false, alreadyBuilt: true });
  });

  it('a city saved with the 4×4 plant loads as it stood, still powered, its neighbour untouched', () => {
    const w = town();
    expect(w.placeBuilding(4, 21, BUILDING_NUCLEAR_PLANT_SMALL)).toBe(true);   // 4–7, 21–24
    expect(w.placeBuilding(8, 21, BUILDING_PARK)).toBe(true);                   // where a 6×6 would reach
    const back = deserialize(serialize(w));
    expect(back.buildings).toEqual(w.buildings);
    expect(Array.from(back.layers.building)).toEqual(Array.from(w.layers.building));
    expect(back.buildingTilesAt(4, 21).length).toBe(16);
    expect(back.buildingAt(8, 21)?.kind).toBe(BUILDING_PARK);
    run(back);
    expect(back.stats.powerSupply).toBe(1_000_000);
    expect(back.layers.power[back.grid.idx(35, 19)]).toBe(1);
    expect(alreadyHasOne(back.buildings, BUILDING_NUCLEAR_PLANT)).toBe(true);
    expect(builtOnce(back, 'nuclearPlant')).toBe(true);
    expect(back.checkPlacement(20, 30, BUILDING_NUCLEAR_PLANT, 0)).toMatchObject({ ok: false, alreadyBuilt: true });
  });
});

describe('the seaport, a 6×4 yard', () => {
  /** Sea along the north (y 0–9); land below. */
  function coast(): World {
    const w = landWorld(SIZE);
    for (let y = 0; y <= 9; y++) for (let x = 0; x < SIZE; x++) w.layers.terrain[w.grid.idx(x, y)] = TERRAIN_WATER;
    w.budget.money = 10_000_000;
    return w;
  }

  it('is a 6×4 yard with a row of six docks on its seaward side; it turns as the small one does', () => {
    const shape = buildingShape(BUILDING_SEAPORT), roles = shapeRoles(BUILDING_SEAPORT);
    expect(shape.length).toBe(30);
    expect(shape[0]).toEqual([0, 0]);
    expect(roles[0]).toBe('body');
    const docks = shape.filter((_, k) => roles[k] === 'dock').map(([x, y]) => `${x},${y}`);
    expect(docks).toEqual(['0,-1', '1,-1', '2,-1', '3,-1', '4,-1', '5,-1']);
    expect(shape.filter((_, k) => roles[k] === 'body').length).toBe(24);
    expect(box(BUILDING_SEAPORT)).toEqual({ w: 6, h: 5, n: 30 });
    expect(box(BUILDING_SEAPORT, 1)).toEqual({ w: 5, h: 6, n: 30 });
    expect(box(BUILDING_SEAPORT_SMALL)).toEqual({ w: 4, h: 4, n: 16 });
    expect(shapeRoles(BUILDING_SEAPORT_SMALL).filter((r) => r === 'dock').length).toBe(4);
  });

  it('needs its whole yard on free land and all six docks on open water', () => {
    const w = coast();
    expect(w.canPlaceBuilding(10, 10, BUILDING_SEAPORT)).toBe(true);    // yard y 10–13, docks y 9
    expect(w.canPlaceBuilding(10, 11, BUILDING_SEAPORT)).toBe(false);   // docks on land
    expect(w.canPlaceBuilding(10, 9, BUILDING_SEAPORT)).toBe(false);    // yard in the sea
    const filled = coast();
    filled.layers.terrain[filled.grid.idx(15, 9)] = TERRAIN_GRASS;      // the sixth dock's tile is land
    expect(filled.canPlaceBuilding(10, 10, BUILDING_SEAPORT)).toBe(false);
    expect(filled.canPlaceBuilding(9, 10, BUILDING_SEAPORT)).toBe(true);
    expect(w.placeBuilding(20, 13, BUILDING_PARK)).toBe(true);
    expect(w.canPlaceBuilding(16, 10, BUILDING_SEAPORT)).toBe(false);   // the yard's far corner would cover the park
  });

  it('trades through the streets along its yard, never its docks; both sizes can stand in one city', () => {
    const w = coast();
    expect(w.placeBuilding(10, 10, BUILDING_SEAPORT)).toBe(true);
    const tiles = footprintTiles(SIZE, SIZE, 10, 10, BUILDING_SEAPORT)!;
    expect(tiles.length).toBe(30);
    for (const i of tiles) expect(w.buildingAt(i % SIZE, Math.floor(i / SIZE))?.kind).toBe(BUILDING_SEAPORT);
    for (let x = 10; x <= 15; x++) expect(w.layers.terrain[w.grid.idx(x, 9)]).toBe(TERRAIN_WATER);
    expect(hasConnectedPort(w)).toBe(false);
    for (let x = 8; x <= 17; x++) w.setRoad(x, 14, ROAD_STREET);      // along the yard's landward side
    expect(w.buildingAccessRoads(10, 10).length).toBe(6);
    expect(hasConnectedPort(w)).toBe(true);
    const port = w.buildings.find((b) => b.kind === BUILDING_SEAPORT)!;
    expect(portCutOff(w, port)).toBe(false);
    expect(portTradeAt(w, 12, 12)).toMatchObject({ connected: true, cutOff: false, exportCapacity: BALANCE.port.exportCapacity, importCapacity: BALANCE.port.importCapacity });

    expect(w.placeBuilding(30, 10, BUILDING_SEAPORT_SMALL)).toBe(true);
    expect(seaports(w).map((b) => b.kind).sort((a, b) => a - b)).toEqual([BUILDING_SEAPORT_SMALL, BUILDING_SEAPORT]);
    expect(builtOnce(w, 'seaport')).toBe(false);
  });

  it('a city saved with the 4×3 port loads as it stood and still trades', () => {
    const w = coast();
    expect(w.placeBuilding(10, 10, BUILDING_SEAPORT_SMALL)).toBe(true);   // yard 10–13, 10–12; docks y 9
    expect(w.placeBuilding(14, 10, BUILDING_PARK)).toBe(true);            // where a 6×4 yard would reach
    for (let x = 8; x <= 15; x++) w.setRoad(x, 13, ROAD_STREET);
    const back = deserialize(serialize(w));
    expect(back.buildings).toEqual(w.buildings);
    expect(Array.from(back.layers.building)).toEqual(Array.from(w.layers.building));
    expect(back.buildingTilesAt(10, 10).length).toBe(16);
    expect(back.buildingAt(14, 10)?.kind).toBe(BUILDING_PARK);
    expect(hasConnectedPort(back)).toBe(true);
    expect(portTradeAt(back, 11, 11)).toMatchObject({ connected: true, cutOff: false });
  });
});

describe('the Police Headquarters, 3×3', () => {
  const HQ = BUILDING_POLICE_HQ, AX = 10, AY = 10;
  const at = (x: number, y: number) => y * SIZE + x;
  /** A saved city with a 4×4 Police HQ at (10, 10)–(13, 13), written in by hand, and `roads`. */
  function oldSave(roads: [number, number][] = []): WorldSnapshot {
    const w = landWorld(SIZE);
    expect(w.placeBuilding(14, 14, BUILDING_PARK)).toBe(true);
    for (const [x, y] of roads) expect(w.setRoad(x, y, ROAD_STREET)).toBe(true);
    const snap = serialize(w);
    for (let dy = 0; dy < 4; dy++) for (let dx = 0; dx < 4; dx++) snap.layers.building[at(AX + dx, AY + dy)] = HQ;
    snap.buildings.push({ tx: AX, ty: AY, kind: HQ });
    return snap;
  }
  const hqTiles = (s: WorldSnapshot) => { const out: string[] = []; for (let i = 0; i < s.layers.building.length; i++) if (s.layers.building[i] === HQ) out.push(`${i % SIZE - AX},${Math.floor(i / SIZE) - AY}`); return out.sort(); };
  const block = (ox: number, oy: number) => { const out: string[] = []; for (let dy = 0; dy < 3; dy++) for (let dx = 0; dx < 3; dx++) out.push(`${ox + dx},${oy + dy}`); return out.sort(); };

  it('is a 3×3 block', () => {
    expect(box(HQ)).toEqual({ w: 3, h: 3, n: 9 });
  });

  it('one saved at 4×4 is cut down inside its plot, keeping the side its street is on', () => {
    const cases: { name: string; roads: [number, number][]; ox: number; oy: number }[] = [
      { name: 'no road', roads: [], ox: 0, oy: 0 },
      { name: 'east', roads: [10, 11, 12, 13].map((y) => [14, y]), ox: 1, oy: 0 },
      { name: 'south', roads: [10, 11, 12, 13].map((x) => [x, 14]), ox: 0, oy: 1 },
      { name: 'north', roads: [10, 11, 12, 13].map((x) => [x, 9]), ox: 0, oy: 0 },
    ];
    for (const c of cases) {
      const after = migrate({ version: SAVE_VERSION, snapshot: oldSave(c.roads) } as unknown as SaveRecord).snapshot;
      expect(hqTiles(after), c.name).toEqual(block(c.ox, c.oy));
      expect(shrinkBuildings(after), c.name).toBe(after);
      const w = deserialize(after);
      expect(w.buildingTilesAt(AX + c.ox, AY + c.oy).length, c.name).toBe(9);
      expect(w.buildingAt(14, 14)?.kind, c.name).toBe(BUILDING_PARK);
      if (c.roads.length) expect(w.buildingAccessRoads(AX + c.ox, AY + c.oy).length, c.name).toBeGreaterThan(0);
      // The tiles it gave up are empty land again.
      const freed = [...Array(16).keys()].map((k) => [AX + k % 4, AY + Math.floor(k / 4)]).filter(([x, y]) => !w.buildingAt(x, y));
      expect(freed.length, c.name).toBe(7);
      for (const [x, y] of freed) expect(w.canPlaceBuilding(x, y, BUILDING_PARK), c.name).toBe(true);
    }
  });
});
