// Power, water and sewage coverage is worked out again only when the roads or
// the supplying buildings change (utilityCoverage.ts). These tests hold the
// kept answer to the one worked out from scratch, through a running city with
// roads cut and mended, plants bulldozed and built, and a pump's water filled in.

import { describe, it, expect } from 'vitest';
import type { World } from '../sim/World';
import { Scheduler } from '../sim/Scheduler';
import { createSystems } from '../sim/createSystems';
import {
  ROAD_NONE, ROAD_STREET, ROAD_HIGHWAY, TERRAIN_WATER, TERRAIN_GRASS,
  BUILDING_POWER_PLANT, BUILDING_LARGE_POWER_PLANT, BUILDING_WATER_TOWER, BUILDING_LARGE_WATER_PLANT,
  BUILDING_SEWAGE_PLANT, BUILDING_LARGE_SEWAGE_PLANT,
} from '../sim/constants';
import { BALANCE } from '../data/balance';
import { capstoneOutputs } from '../sim/capstones';
import { spreadUtility, spreadUncached } from '../sim/systems/utilityCoverage';
import { NetworkSystem } from '../sim/systems/NetworkSystem';
import { WaterSystem } from '../sim/systems/WaterSystem';
import { BulldozeCommand } from '../commands/BulldozeCommand';
import { buildLivingCity } from './fixtures/testCity';
import { landWorld } from './pcTestWorld';
import { serialize, deserialize } from '../persistence/Serializer';

// The same arguments the three systems pass.
const UTILITIES = [
  { name: 'power', layer: (w: World) => w.layers.power, supply: (w: World) => w.stats.powerSupply,
    outputs: () => ({ [BUILDING_POWER_PLANT]: BALANCE.power.plantOutput, [BUILDING_LARGE_POWER_PLANT]: BALANCE.power.largePlantOutput, ...capstoneOutputs('power') }),
    range: () => BALANCE.power.propagationRange },
  { name: 'water', layer: (w: World) => w.layers.water, supply: (w: World) => w.stats.waterSupply,
    outputs: () => ({ [BUILDING_WATER_TOWER]: BALANCE.water.towerOutput, [BUILDING_LARGE_WATER_PLANT]: BALANCE.water.largePlantOutput, ...capstoneOutputs('water') }),
    range: () => BALANCE.water.propagationRange },
  { name: 'sewage', layer: (w: World) => w.layers.sewage, supply: (w: World) => w.stats.sewageSupply,
    outputs: () => ({ [BUILDING_SEWAGE_PLANT]: BALANCE.sewage.plantOutput, [BUILDING_LARGE_SEWAGE_PLANT]: BALANCE.sewage.largePlantOutput, ...capstoneOutputs('sewage') }),
    range: () => BALANCE.sewage.propagationRange },
];

/** Each utility's layer and supply, worked out from scratch, must equal what the systems left. */
function expectFresh(w: World, when: string): void {
  for (const u of UTILITIES) {
    const fresh = new Uint8Array(u.layer(w).length);
    const supply = spreadUncached(w, fresh, u.outputs(), 0, u.range());
    expect(u.supply(w), `${u.name} supply ${when}`).toBe(supply);
    let diff = 0;
    for (let i = 0; i < fresh.length; i++) if (fresh[i] !== u.layer(w)[i]) diff++;
    expect(diff, `${u.name} tiles that differ ${when}`).toBe(0);
  }
}

function utilityAt(w: World, kind: number) {
  return w.buildings.find((b) => b.kind === kind)!;
}

describe('utility coverage kept between ticks', { timeout: 120_000 }, () => {
  it('equals coverage worked out from scratch, tick for tick, through road and building changes', () => {
    const { world: w } = buildLivingCity();
    const scheduler = new Scheduler(w, createSystems().systems);
    const g = w.grid;
    let checked = 0;
    const supplies = new Set<number>();
    for (let t = 0; t < 160; t++) {
      if (t === 20) w.setRoad(88, 52, ROAD_NONE);                       // cut the utility yard's street
      if (t === 40) w.setRoad(88, 52, ROAD_STREET);                     // and mend it
      if (t === 50) {
        // The yard's north end becomes a highway: the same road tiles, but plants on a highway are not connected.
        for (let y = 40; y <= 46; y++) w.layers.roadClass[g.idx(88, y)] = ROAD_HIGHWAY;
        w.roadNetDirty = true;
      }
      if (t === 60) { const b = utilityAt(w, BUILDING_POWER_PLANT); new BulldozeCommand(b.tx, b.ty).execute(w); }
      if (t === 80) { const b = utilityAt(w, BUILDING_WATER_TOWER); new BulldozeCommand(b.tx, b.ty).execute(w); }
      if (t === 100) { const b = utilityAt(w, BUILDING_SEWAGE_PLANT); new BulldozeCommand(b.tx, b.ty).execute(w); }
      if (t === 120) {
        // A new plant on a free lot beside the yard's street.
        for (let y = 40; y <= 62 && !w.placeBuilding(87, y, BUILDING_POWER_PLANT); y++) { /* next lot */ }
      }
      if (t === 140) g.markAllDirty();
      scheduler.tick();
      expectFresh(w, `after tick ${w.tick}`);
      supplies.add(w.stats.powerSupply);
      checked++;
    }
    expect(checked).toBe(160);
    expect(supplies.size, 'the edits changed what is supplied').toBeGreaterThanOrEqual(2);
  });

  it('a pump that loses its water stops supplying on the next update', () => {
    const w = landWorld(24);
    w.budget.money = 1e6;
    for (let x = 2; x <= 20; x++) w.setRoad(x, 10, ROAD_STREET);
    for (let y = 11; y <= 14; y++) w.layers.terrain[w.grid.idx(3, y)] = TERRAIN_WATER;
    w.layers.terrain[w.grid.idx(3, 9)] = TERRAIN_WATER;
    expect(w.placeBuilding(4, 11, BUILDING_LARGE_WATER_PLANT)).toBe(true);
    new NetworkSystem().update(w);
    const water = new WaterSystem();
    water.update(w);
    expect(w.stats.waterSupply).toBe(BALANCE.water.largePlantOutput);
    water.update(w);                                                   // kept
    expect(w.stats.waterSupply).toBe(BALANCE.water.largePlantOutput);
    for (let y = 9; y <= 14; y++) w.layers.terrain[w.grid.idx(3, y)] = TERRAIN_GRASS;
    water.update(w);
    expect(w.stats.waterSupply).toBe(0);
    expectFresh(w, 'once the pond is filled');
  });

  it('a loaded save is a new world: its coverage is worked out, not taken from the one it was saved from', () => {
    const w = landWorld(24);
    for (let x = 2; x <= 20; x++) w.setRoad(x, 10, ROAD_STREET);
    expect(w.placeBuilding(5, 11, BUILDING_POWER_PLANT)).toBe(true);
    new NetworkSystem().update(w);
    const u = UTILITIES[0];
    const first = spreadUtility(w, w.layers.power, u.outputs(), 0, u.range());
    expect(first).toBeGreaterThan(0);
    const snap = serialize(w);
    snap.layers.power = new Uint8Array(w.layers.power.length) as never;   // a save with no coverage in it
    const loaded = deserialize(snap);
    new NetworkSystem().update(loaded);
    expect(spreadUtility(loaded, loaded.layers.power, u.outputs(), 0, u.range())).toBe(first);
    expect(loaded.layers.power).toEqual(w.layers.power);
  });
});
