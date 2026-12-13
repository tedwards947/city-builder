// A leafy suburb's land value (owner 2026-12-13): a home's green neighbours (park tiles, open land with trees)
// count half a developed neighbour (landValue.greenNeighborBonus), and the plain park lifts the land round it.

import { describe, it, expect, afterEach } from 'vitest';
import type { World } from '../sim/World';
import { BALANCE } from '../data/balance';
import { BUILDING_PARK, ROAD_STREET, ZONE_C } from '../sim/constants';
import { LandValueSystem } from '../sim/systems/LandValueSystem';
import { PlaceBuildingCommand } from '../commands/PlaceBuildingCommand';
import { landWorld, home } from './pcTestWorld';

const LV = BALANCE.landValue as Record<string, number>;
const PARK = BALANCE.leisure.kinds[BUILDING_PARK] as { landValue: { bonus: number; radius: number } };
const shipped = { lv: { ...LV }, park: { ...PARK.landValue } };
afterEach(() => { Object.assign(LV, shipped.lv); PARK.landValue = { ...shipped.park }; });

/** A home at (10, 10) on a street along y = 11; `setup` adds what is round it; land value run until it settles. */
function settled(setup: (w: World) => void = () => {}): World {
  const w = landWorld();
  w.budget.money = 1e6;
  for (let x = 4; x <= 16; x++) w.setRoad(x, 11, ROAD_STREET);
  home(w, 10, 10);
  setup(w);
  const sys = new LandValueSystem();
  for (let k = 1; k <= 60; k++) { w.tick = k * BALANCE.growth.tickInterval; sys.update(w); }
  return w;
}
const at = (w: World, x: number, y: number) => w.layers.landValue[w.grid.idx(x, y)];
const about = (got: number, want: number) => expect(Math.abs(got - want)).toBeLessThanOrEqual(2);
const trees = (w: World, tiles: [number, number][]) => { for (const [x, y] of tiles) w.layers.vegetation[w.grid.idx(x, y)] = 1; };

describe("a home's green neighbours", () => {
  it('ships at half a developed neighbour, and the park at a lift of 10 over 3 tiles', () => {
    expect(shipped.lv.greenNeighborBonus).toBe(shipped.lv.neighborBonus / 2);
    expect(shipped.park).toEqual({ bonus: 10, radius: 3 });
  });

  it('open land with trees touching a home adds the bonus for each tile, on top of the trees\' own', () => {
    LV.treeBonus = 0;                                                     // the trees' own bonus out of the way
    const wooded = (w: World) => trees(w, [[9, 9], [10, 9], [11, 9]]);
    LV.greenNeighborBonus = 0;
    const off = settled(wooded);
    LV.greenNeighborBonus = 6;
    const on = settled(wooded);
    about(at(on, 10, 10) - at(off, 10, 10), 18);                         // three green neighbours
    // Not a home: an empty tile beside the same trees gets nothing from it.
    expect(at(on, 12, 10)).toBe(at(off, 12, 10));
  });

  it('a tree on a road or a zoned lot is not open land; a developed lot counts as a neighbour already', () => {
    LV.treeBonus = 0; LV.greenNeighborBonus = 6;
    const bare = settled();
    const notGreen = settled((w) => {
      w.setZone(9, 10, ZONE_C); trees(w, [[9, 10]]);                       // zoned, not developed
      trees(w, [[10, 11]]);                                                // under the street
    });
    expect(at(notGreen, 10, 10)).toBe(at(bare, 10, 10));
  });

  it("a park's tile counts, and the park lifts the land round it", () => {
    LV.greenNeighborBonus = 0;
    PARK.landValue = { bonus: 0, radius: 0 };
    const place = (w: World) => { if (!new PlaceBuildingCommand(11, 10, BUILDING_PARK).execute(w)) throw new Error('park: ' + w.placeBlocker(11, 10, BUILDING_PARK)); };
    const before = settled(place);
    LV.greenNeighborBonus = 4;
    const green = settled(place);
    about(at(green, 10, 10) - at(before, 10, 10), 4);
    PARK.landValue = { bonus: 10, radius: 3 };
    const lifted = settled(place);
    about(at(lifted, 10, 10) - at(green, 10, 10), 10);                    // touching it: the whole lift
    expect(at(lifted, 6, 10)).toBe(at(green, 6, 10));                     // past its radius: none
  });
});
