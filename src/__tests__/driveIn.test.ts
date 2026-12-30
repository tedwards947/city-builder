// The drive-in theater (owner, 2026-12-29): a 3×3 unique park, one per city, from 5,000 residents, paid in money.
// It takes a few everyday visitors like the other leisure buildings. Its yearly car cruise is sim/cruise.ts (later).

import { describe, it, expect } from 'vitest';
import type { World } from '../sim/World';
import { BALANCE } from '../data/balance';
import { BUILDING_BIG_PARK, BUILDING_DRIVE_IN, BUILDING_MUSEUM, BUILDING_PARK, ROAD_STREET } from '../sim/constants';
import { coverageGroup, isServiceKind } from '../sim/serviceValue';
import { serviceRange } from '../sim/capstones';
import { footprintTiles, placementRules } from '../sim/buildingShapes';
import { bigProjectPc, buildingUnlocked, countsAsPark, unlockPopulation } from '../sim/leisure';
import { CommandHistory } from '../commands/CommandHistory';
import { PlaceBuildingCommand } from '../commands/PlaceBuildingCommand';
import { BulldozeCommand } from '../commands/BulldozeCommand';
import { serialize, deserialize } from '../persistence/Serializer';
import { landWorld } from './pcTestWorld';

const row = BALANCE.leisure.kinds[BUILDING_DRIVE_IN], price = BALANCE.buildings[BUILDING_DRIVE_IN];
function town(pop: number): { w: World; h: CommandHistory } {
  const w = landWorld(48);
  w.budget.money = 1_000_000; w.budget.politicalCapital = 100;
  w.stats.population = pop; w.politics.peakPopulation = pop;
  for (let x = 2; x <= 40; x++) w.setRoad(x, 20, ROAD_STREET);
  return { w, h: new CommandHistory(w) };
}
const has = (w: World) => w.buildings.filter((b) => b.kind === BUILDING_DRIVE_IN).length;

describe('the drive-in theater', () => {
  it('is 3×3, one per city, not turned, a park, and opens at 5,000 residents for money alone', () => {
    expect(footprintTiles(48, 48, 10, 21, BUILDING_DRIVE_IN, 0)!.length).toBe(9);
    expect(placementRules(BUILDING_DRIVE_IN)).toMatchObject({ onePerCity: true, noRotation: true });
    expect(countsAsPark(BUILDING_DRIVE_IN)).toBe(true);
    // A real park to the homes round it: park coverage (growth, park requests) with the big park's reach.
    expect(coverageGroup(BUILDING_DRIVE_IN)).toBe(BUILDING_PARK);
    expect(serviceRange(BUILDING_DRIVE_IN)).toBe(serviceRange(BUILDING_BIG_PARK));
    expect(isServiceKind(BUILDING_DRIVE_IN)).toBe(true);
    expect(unlockPopulation(BUILDING_DRIVE_IN)).toBe(5000);
    expect(bigProjectPc(BUILDING_DRIVE_IN)).toBe(0);
    expect(price.cost).toBeGreaterThan(BALANCE.buildings[19].cost);
    expect(price.cost).toBeLessThan(BALANCE.buildings[BUILDING_MUSEUM].cost);
    // A few everyday visitors: a destination, smaller than the museum.
    expect(row.capacity).toBeGreaterThan(0);
    expect(row.pull).toBeGreaterThan(0);
    expect(row.pull!).toBeLessThan(BALANCE.leisure.kinds[BUILDING_MUSEUM].pull!);
  });

  it('is refused below 5,000 residents and placed from then on, and stays unlocked if the city shrinks', () => {
    const { w, h } = town(4999);
    const early = new PlaceBuildingCommand(10, 21, BUILDING_DRIVE_IN);
    expect([h.run(early), early.failReason]).toEqual([false, 'locked']);
    expect(has(w)).toBe(0);
    w.stats.population = 5000; w.politics.peakPopulation = 5000;
    expect(buildingUnlocked(w, BUILDING_DRIVE_IN)).toBe(true);
    w.stats.population = 3000;
    const money = w.budget.money, pc = w.budget.politicalCapital;
    expect(h.run(new PlaceBuildingCommand(10, 21, BUILDING_DRIVE_IN))).toBe(true);
    expect(has(w)).toBe(1);
    expect(w.budget.money).toBe(money - price.cost);
    expect(w.budget.politicalCapital).toBe(pc);
  });

  it('a second is refused; bulldozed, it can be placed again; undo and redo carry it as one building', () => {
    const { w, h } = town(6000);
    expect(h.run(new PlaceBuildingCommand(10, 21, BUILDING_DRIVE_IN))).toBe(true);
    const again = new PlaceBuildingCommand(20, 21, BUILDING_DRIVE_IN);
    expect([h.run(again), again.failReason]).toEqual([false, 'alreadyBuilt']);
    h.undo();
    expect(has(w)).toBe(0);
    for (const i of footprintTiles(48, 48, 10, 21, BUILDING_DRIVE_IN, 0)!) expect(w.layers.building[i]).toBe(0);
    h.redo();
    expect(has(w)).toBe(1);
    expect(h.run(new BulldozeCommand(11, 22))).toBe(true);
    expect(has(w)).toBe(0);
    expect(h.run(new PlaceBuildingCommand(20, 21, BUILDING_DRIVE_IN))).toBe(true);
    expect(has(w)).toBe(1);
  });

  it('a city with one saves and loads as it was', () => {
    const { w, h } = town(6000);
    expect(h.run(new PlaceBuildingCommand(10, 21, BUILDING_DRIVE_IN))).toBe(true);
    const back = deserialize(JSON.parse(JSON.stringify(serialize(w))));
    expect(back.buildings).toEqual(w.buildings);
    expect(Array.from(back.layers.building)).toEqual(Array.from(w.layers.building));
  });
});
