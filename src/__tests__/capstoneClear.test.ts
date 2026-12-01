// Offer to bulldoze what a capstone replaces: which buildings, the upkeep saved, the undo round trip,
// and the political-capital limit (TODO.md cc).

import { describe, it, expect } from 'vitest';
import { BALANCE } from '../data/balance';
import { CommandHistory } from '../commands/CommandHistory';
import { PlaceBuildingCommand } from '../commands/PlaceBuildingCommand';
import { bulldozeReplaced, canTakeOver, replacedBuildings, upkeepPerDay, REPLACED_KINDS } from '../commands/capstoneClear';
import { capstoneKinds, capstoneRow } from '../sim/capstones';
import { buildingUpkeep } from '../sim/serviceValue';
import { BUILDING_NUCLEAR_PLANT, ROAD_STREET, BUILDING_POLICE, BUILDING_POLICE_HQ, BUILDING_PARK, BUILDING_WATERWORKS, BUILDING_LARGE_WATER_PLANT, TERRAIN_WATER } from '../sim/constants';
import { landWorld, homes } from './pcTestWorld';

/** A city with a road, homes, and `n` of each small kind a capstone replaces, along the road. */
function city(n: number) {
  const w = landWorld(128);
  for (let x = 2; x <= 120; x++) w.setRoad(x, 10, ROAD_STREET);
  homes(w, 4, 9, 100, 9, 3);
  const history = new CommandHistory(w);
  w.budget.money = 1e9;
  w.budget.politicalCapital = 1000;
  w.politics.peakPopulation = 50000;   // every capstone unlocked
  let x = 3, y = 11;
  for (const need of Object.keys(REPLACED_KINDS) as (keyof typeof REPLACED_KINDS)[]) {
    for (const kind of REPLACED_KINDS[need]) {
      for (let k = 0; k < n; k++) {
        if (kind === BUILDING_LARGE_WATER_PLANT) w.layers.terrain[w.grid.idx(x - 1, y)] = TERRAIN_WATER;   // a big pump stands beside water
        expect(w.placeBuilding(x, y, kind), `small ${kind}`).toBe(true); x += 5; if (x > 110) { x = 3; y += 5; } }
    }
  }
  return { w, history };
}

function capstonePlace(w: ReturnType<typeof city>['w'], history: CommandHistory, kind: number) {
  const [sw] = BALANCE.capstones.kinds[kind].size;
  const ax = 60 - sw, ay = 100;
  if (kind === BUILDING_WATERWORKS) for (let k = 0; k < sw; k++) w.layers.terrain[w.grid.idx(ax + k, ay + 4)] = TERRAIN_WATER;
  for (let x = ax - 1; x <= ax + sw; x++) w.setRoad(x, ay - 1, ROAD_STREET);   // a street beside it: it is at work
  return history.run(new PlaceBuildingCommand(ax, ay, kind));
}

describe('bulldozing what a capstone replaces', () => {
  it('finds the small buildings of the kinds each capstone stands in for', () => {
    const { w } = city(2);
    for (const kind of capstoneKinds()) {
      const list = replacedBuildings(w, kind);
      const kinds = REPLACED_KINDS[capstoneRow(kind)!.need];
      expect(list.length, 'capstone ' + kind).toBe(kinds.length * 2);
      for (const b of list) expect(kinds).toContain(b.kind);
    }
    expect(replacedBuildings(w, BUILDING_PARK)).toEqual([]);
  });

  it('adds up their upkeep a day, and nothing else', () => {
    const { w } = city(3);
    const list = replacedBuildings(w, BUILDING_POLICE_HQ);
    expect(list.length).toBe(3);
    expect(upkeepPerDay(list)).toBe(Math.round(3 * buildingUpkeep(BUILDING_POLICE) * BALANCE.ticksPerDay));
    expect(upkeepPerDay([])).toBe(0);
  });

  it('no small buildings of that kind: nothing to offer, nothing happens', () => {
    const w = landWorld(64);
    const history = new CommandHistory(w);
    expect(replacedBuildings(w, BUILDING_POLICE_HQ)).toEqual([]);
    const r = bulldozeReplaced(w, history, BUILDING_POLICE_HQ);
    expect(r).toEqual({ removed: 0, total: 0, left: null });
    expect(history.canUndo).toBe(false);
  });

  for (const kind of capstoneKinds()) {
    it(`capstone ${kind}: yes removes them all as one step; undo brings them back, then removes the capstone`, () => {
      const { w, history } = city(2);
      const small = replacedBuildings(w, kind).length;
      expect(capstonePlace(w, history, kind), 'place capstone').toBe(true);
      const before = w.buildings.length;
      const r = bulldozeReplaced(w, history, kind);
      expect(r).toEqual({ removed: small, total: small, left: null });
      expect(replacedBuildings(w, kind)).toEqual([]);
      expect(w.buildings.length).toBe(before - small);
      expect(w.budget.politicalCapital).toBeGreaterThanOrEqual(0);

      history.undo();   // the first Ctrl+Z: the small buildings are back
      expect(replacedBuildings(w, kind).length).toBe(small);
      expect(w.buildings.length).toBe(before);
      expect(w.buildings.some((b) => b.kind === kind)).toBe(true);

      history.undo();   // the second: the capstone goes
      expect(w.buildings.some((b) => b.kind === kind)).toBe(false);
      expect(w.buildings.length).toBe(before - 1);
    });
  }

  it('political capital: what the city cannot pay for stays, and PC never goes below 0', () => {
    const { w, history } = city(4);
    expect(capstonePlace(w, history, BUILDING_POLICE_HQ)).toBe(true);
    // Closing a police station costs PC (its residents' coverage is judged by the closing rule).
    w.budget.politicalCapital = 0;
    const r = bulldozeReplaced(w, history, BUILDING_POLICE_HQ);
    expect(w.budget.politicalCapital).toBeGreaterThanOrEqual(0);
    expect(r.removed + replacedBuildings(w, BUILDING_POLICE_HQ).length).toBe(r.total);
    // With no PC in hand, the closures that cost any stay standing.
    expect(r.removed).toBeLessThan(r.total);
    expect(r.left).toBe('politicalCapital');
  });

  it('no offer when the capstone has no road (it is not at work)', () => {
    const { w, history } = city(2);
    const ay = 100, ax = 40;
    expect(history.run(new PlaceBuildingCommand(ax, ay, BUILDING_POLICE_HQ))).toBe(true);   // far from the road at y=10
    expect(canTakeOver(w, BUILDING_POLICE_HQ)).toBe(false);
    expect(bulldozeReplaced(w, history, BUILDING_POLICE_HQ)).toEqual({ removed: 0, total: 0, left: null });
    // With a street beside it, it can.
    for (let x = ax - 1; x < ax + 6; x++) w.setRoad(x, ay - 1, ROAD_STREET);
    w.setRoad(ax - 1, ay, ROAD_STREET);
    expect(canTakeOver(w, BUILDING_POLICE_HQ)).toBe(true);
  });

  it('no offer when a utility capstone is too small for what the city uses', () => {
    const { w, history } = city(2);
    expect(capstonePlace(w, history, BUILDING_NUCLEAR_PLANT)).toBe(true);
    for (let x = 55; x < 62; x++) w.setRoad(x, 99, ROAD_STREET);
    w.stats.powerDemand = 10;
    expect(canTakeOver(w, BUILDING_NUCLEAR_PLANT)).toBe(true);
    w.stats.powerDemand = BALANCE.capstones.kinds[BUILDING_NUCLEAR_PLANT].output! + 1;
    expect(canTakeOver(w, BUILDING_NUCLEAR_PLANT)).toBe(false);
  });

  it('redo: undo twice, redo twice brings the capstone back and bulldozes them again', () => {
    const { w, history } = city(2);
    const small = replacedBuildings(w, BUILDING_POLICE_HQ).length;
    expect(capstonePlace(w, history, BUILDING_POLICE_HQ)).toBe(true);
    for (let x = 50; x < 62; x++) w.setRoad(x, 99, ROAD_STREET);
    expect(bulldozeReplaced(w, history, BUILDING_POLICE_HQ).removed).toBe(small);
    history.undo(); history.undo();
    expect(w.buildings.some((b) => b.kind === BUILDING_POLICE_HQ)).toBe(false);
    expect(replacedBuildings(w, BUILDING_POLICE_HQ).length).toBe(small);
    history.redo();   // the capstone, no prompt: the dialog is only shown from a fresh placement
    expect(w.buildings.some((b) => b.kind === BUILDING_POLICE_HQ)).toBe(true);
    expect(replacedBuildings(w, BUILDING_POLICE_HQ).length).toBe(small);
    history.redo();   // the batch
    expect(replacedBuildings(w, BUILDING_POLICE_HQ)).toEqual([]);
    expect(w.budget.politicalCapital).toBeGreaterThanOrEqual(0);
  });
});
