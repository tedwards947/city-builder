// The Herculean Games' buildings (sim/gamesVenues.ts): each can be placed, saved, loaded, bulldozed and undone; the
// village becomes homes in place and undo can't take that back; the monument is a prize that shows the best medal.

import { describe, it, expect, beforeAll, onTestFinished } from 'vitest';
import type { World } from '../sim/World';
import { ROAD_AVENUE, BUILDING_NONE, BUILDING_AQUATICS, BUILDING_ARENA, BUILDING_VILLAGE, BUILDING_VILLAGE_HOMES, BUILDING_GAMES_MONUMENT } from '../sim/constants';
import { BALANCE } from '../data/balance';
import { CommandHistory } from '../commands/CommandHistory';
import { PlaceBuildingCommand } from '../commands/PlaceBuildingCommand';
import { BulldozeCommand } from '../commands/BulldozeCommand';
import { BuildRoadCommand } from '../commands/BuildRoadCommand';
import { serialize, deserialize } from '../persistence/Serializer';
import { footprintTiles } from '../sim/buildingShapes';
import { isLeisureKind, buildingUnlocked, addLeisureLandValue, leisureLandValueReach } from '../sim/leisure';
import { isLandmarkKind, landmarkUnlocked, landmarkKinds, landmarkReleased } from '../sim/landmarks';
import { landmarkResidents, landmarkOccupancy, landmarkNeeds } from '../sim/landmarkCapacity';
import { gamesVillage, villageLacks, openVillage, villageHomes, awardMonument, monumentMedal, gamesMonument, villageLook, isGamesKind, villageNeeds } from '../sim/gamesVenues';
import { decodeSaveFile } from '../persistence/SaveFile';
import { startSim } from '../balance/world';
import { lastingBonus, bigEventPcMult, bigEventShopMult, bigEventSpendingMult, bigEventLift, lastingLiftAt } from '../sim/bigEvents';
import { landWorld } from './pcTestWorld';

const SIZES: [number, number, number][] = [[BUILDING_AQUATICS, 5, 4], [BUILDING_ARENA, 4, 4], [BUILDING_VILLAGE, 8, 6], [BUILDING_GAMES_MONUMENT, 2, 2]];

function city(): { w: World; h: CommandHistory } {
  const w = landWorld(64);
  w.budget.money = 1e9; w.budget.politicalCapital = 1e6;
  for (let x = 2; x <= 60; x++) w.setRoad(x, 30, ROAD_AVENUE);
  w.bigEvent = { kind: 'games', phase: 'preparing' } as never;   // a Games being prepared: its buildings may be placed (gamesBuildingAllowed)
  return { w, h: new CommandHistory(w) };
}
const at = (w: World, x: number, y: number) => w.layers.building[w.grid.idx(x, y)];
function serve(w: World, b: { tx: number; ty: number }): void {
  const L = w.layers;
  for (const i of w.buildingTilesAt(b.tx, b.ty)) for (const layer of [L.power, L.water, L.sewage, L.police, L.fireStation, L.school, L.hospital]) layer[i] = 1;
}

describe('the four buildings', () => {
  it('each has its size, is one per city, and is placed, bulldozed and undone as one building', () => {
    const { w, h } = city();
    awardMonument(w, 'bronze');
    let x = 4;
    for (const [kind, bw, bh] of SIZES) {
      expect(footprintTiles(64, 64, x, 31, kind, 0)!.length, `size of ${kind}`).toBe(bw * bh);
      expect(isGamesKind(kind)).toBe(true);
      const money = w.budget.money;
      expect(h.run(new PlaceBuildingCommand(x, 31, kind)), `place ${kind}`).toBe(true);
      expect(w.budget.money).toBe(money - BALANCE.buildings[kind].cost);
      expect(at(w, x + bw - 1, 31 + bh - 1)).toBe(kind);
      expect(w.buildings.filter((b) => b.kind === kind).length).toBe(1);
      // A second one is refused.
      const again = new PlaceBuildingCommand(x, 40, kind);
      expect(h.run(again)).toBe(false);
      expect(again.failReason).toBe('alreadyBuilt');
      // Undo and redo the placement.
      h.undo();
      expect(at(w, x, 31)).toBe(BUILDING_NONE);
      expect(w.budget.money).toBe(money);
      expect(w.buildings.some((b) => b.kind === kind)).toBe(false);
      h.redo();
      expect(at(w, x + bw - 1, 31 + bh - 1)).toBe(kind);
      // Bulldoze from a far corner, then undo.
      expect(h.run(new BulldozeCommand(x + bw - 1, 31 + bh - 1))).toBe(true);
      expect(at(w, x, 31)).toBe(BUILDING_NONE);
      expect(w.buildings.some((b) => b.kind === kind)).toBe(false);
      h.undo();
      expect(at(w, x, 31)).toBe(kind);
      expect(w.buildings.filter((b) => b.kind === kind).length).toBe(1);
      x += bw + 2;
    }
  });

  it('a save holding all of them, a neighborhood and a medal loads as it was', () => {
    const { w, h } = city();
    awardMonument(w, 'silver');
    let x = 4;
    for (const [kind, bw] of SIZES) { expect(h.run(new PlaceBuildingCommand(x, 31, kind))).toBe(true); x += bw + 2; }
    expect(openVillage(w)).toBe(true);
    expect(h.run(new PlaceBuildingCommand(4, 40, BUILDING_VILLAGE))).toBe(true);   // the next Games' village beside the old one's homes
    w.bigEvent = null;   // the stand-in from city() is not a whole event to save
    const back = deserialize(JSON.parse(JSON.stringify(serialize(w))));
    const kinds = (v: World) => v.buildings.map((b) => `${b.kind}@${b.tx},${b.ty}`).sort();
    expect(kinds(back)).toEqual(kinds(w));
    expect(Array.from(back.layers.building)).toEqual(Array.from(w.layers.building));
    expect(monumentMedal(back)).toBe('silver');
    expect(villageHomes(back).length).toBe(1);
    expect(gamesVillage(back)).not.toBeNull();
    expect(back.buildingTilesAt(4, 40).length).toBe(48);
  });

  it('the pool and the arena are leisure from the start; nothing is locked by size of city', () => {
    const { w } = city();
    for (const kind of [BUILDING_AQUATICS, BUILDING_ARENA]) {
      expect(isLeisureKind(kind)).toBe(true);
      expect(BALANCE.leisure.kinds[kind].capacity).toBeGreaterThan(0);
      expect(buildingUnlocked(w, kind)).toBe(true);
    }
    expect(BALANCE.leisure.kinds[BUILDING_VILLAGE].capacity ?? 0).toBe(0);
  });
});

describe('the athletes\' village', () => {
  it('is empty, says what it lacks, and becomes 5,000 homes in place', () => {
    const { w, h } = city();
    expect(villageLacks(w)).toBeNull();
    expect(h.run(new PlaceBuildingCommand(10, 31, BUILDING_VILLAGE))).toBe(true);
    const v = gamesVillage(w)!;
    expect(villageLook(w, v)).toBe('empty');
    expect(landmarkResidents(w)).toBe(0);
    expect(villageLacks(w)).toEqual(['power', 'water', 'sewage', 'police', 'fire', 'school', 'hospital']);
    serve(w, v);
    expect(villageLacks(w)).toEqual([]);
    const tiles = w.buildingTilesAt(10, 31), key = w.layoutKey;
    expect(openVillage(w)).toBe(true);
    expect(w.layoutKey).toBeGreaterThan(key);
    expect(gamesVillage(w)).toBeNull();
    expect(villageHomes(w)).toEqual([v]);
    expect(villageLook(w, v)).toBe('homes');
    expect(w.buildingTilesAt(10, 31)).toEqual(tiles);
    for (const i of tiles) expect(w.layers.building[i]).toBe(BUILDING_VILLAGE_HOMES);
    expect(isLandmarkKind(BUILDING_VILLAGE_HOMES)).toBe(true);
    expect(landmarkOccupancy(w, v)).toBeGreaterThan(0);
    expect(landmarkResidents(w)).toBe(Math.round(5000 * landmarkOccupancy(w, v)));
    expect(openVillage(w)).toBe(false);   // no empty village left
  });

  it('without power and water the neighborhood stands empty, as a landmark does', () => {
    const { w, h } = city();
    expect(h.run(new PlaceBuildingCommand(10, 31, BUILDING_VILLAGE))).toBe(true);
    openVillage(w);
    expect(landmarkResidents(w)).toBe(0);
  });

  it('once it is homes, undo cannot take it away or bring the empty village back', () => {
    const { w, h } = city();
    expect(h.run(new BuildRoadCommand(12, 33, ROAD_AVENUE))).toBe(true);    // an older step under the village
    expect(h.run(new BulldozeCommand(12, 33))).toBe(true);
    expect(h.run(new PlaceBuildingCommand(10, 31, BUILDING_VILLAGE))).toBe(true);
    expect(h.run(new BuildRoadCommand(40, 40, ROAD_AVENUE))).toBe(true);    // a newer step elsewhere
    const money = w.budget.money;
    openVillage(w);
    expect(h.undo()).toBeNull();                                           // the newer step still undoes
    expect(w.layers.roadClass[w.grid.idx(40, 40)]).toBe(0);
    expect(h.canUndo).toBe(false);                                         // the placement and all before it are forgotten
    h.undo();
    expect(villageHomes(w).length).toBe(1);
    expect(at(w, 12, 33)).toBe(BUILDING_VILLAGE_HOMES);
    expect(w.layers.roadClass[w.grid.idx(12, 33)]).toBe(0);
    expect(w.budget.money).toBeGreaterThan(money - 1);                     // no refund of the village's price beyond the road's
    expect(w.budget.money - money).toBeLessThan(BALANCE.buildings[BUILDING_VILLAGE].cost / 10);
    // Bulldozing the homes and undoing that brings the HOMES back.
    expect(h.run(new BulldozeCommand(11, 32))).toBe(true);
    expect(villageHomes(w).length).toBe(0);
    h.undo();
    expect(villageHomes(w).length).toBe(1);
    expect(gamesVillage(w)).toBeNull();
    // The next Games' village can stand beside them.
    expect(h.run(new PlaceBuildingCommand(30, 31, BUILDING_VILLAGE))).toBe(true);
  });

  it('placed in a stroke still open when it becomes homes: neither ending nor cancelling the stroke, nor undo, takes the homes away', () => {
    for (const end of ['end', 'cancel'] as const) {
      const { w, h } = city();
      expect(h.run(new BuildRoadCommand(40, 40, ROAD_AVENUE))).toBe(true);
      h.beginBatch();
      expect(h.run(new PlaceBuildingCommand(10, 31, BUILDING_VILLAGE))).toBe(true);
      openVillage(w);
      expect(h.run(new BuildRoadCommand(41, 40, ROAD_AVENUE))).toBe(true);
      if (end === 'end') h.endBatch(); else h.cancelBatch();
      expect(villageHomes(w).length, end).toBe(1);
      for (let k = 0; k < 3; k++) h.undo();
      expect(villageHomes(w).length, end).toBe(1);
      expect(gamesVillage(w), end).toBeNull();
      expect(w.layers.roadClass[w.grid.idx(40, 40)], end).not.toBe(0);    // older steps are forgotten too
      expect(w.layers.roadClass[w.grid.idx(41, 40)], end).toBe(0);        // the rest of the stroke was undone or cancelled
    }
  });

  it('a village placed and undone before another became homes is not redone into an empty one there', () => {
    const { w, h } = city();
    expect(h.run(new PlaceBuildingCommand(10, 31, BUILDING_VILLAGE))).toBe(true);
    h.undo();
    w.placeBuilding(10, 31, BUILDING_VILLAGE);                              // stands again without a step (as after a load)
    openVillage(w);
    h.redo();
    expect(gamesVillage(w)).toBeNull();
    expect(villageHomes(w).length).toBe(1);
  });

  it('the neighborhood is never placed by the player and is in no picker', () => {
    const { w, h } = city();
    w.politics.peakPopulation = 1_000_000;
    expect(landmarkUnlocked(w, BUILDING_VILLAGE_HOMES)).toBe(false);
    const cmd = new PlaceBuildingCommand(10, 31, BUILDING_VILLAGE_HOMES);
    expect(h.run(cmd)).toBe(false);
    expect(cmd.failReason).toBe('locked');
    expect(w.canPlaceBuilding(10, 31, BUILDING_VILLAGE_HOMES)).toBe(false);
    expect(landmarkKinds().filter(landmarkReleased)).not.toContain(BUILDING_VILLAGE_HOMES);
  });
});

describe('the monument', () => {
  it('cannot be placed before a medal; then it is free, shows the best medal, and moves with it', () => {
    const { w, h } = city();
    const early = new PlaceBuildingCommand(10, 31, BUILDING_GAMES_MONUMENT);
    expect(h.run(early)).toBe(false);
    expect(early.failReason).toBe('needsGamesMedal');
    expect(monumentMedal(w)).toBeNull();
    expect(awardMonument(w, 'bronze')).toBe('bronze');
    const money = w.budget.money;
    expect(h.run(new PlaceBuildingCommand(10, 31, BUILDING_GAMES_MONUMENT))).toBe(true);
    expect(w.budget.money).toBe(money);
    expect(awardMonument(w, 'gold')).toBe('gold');      // a better medal later: the standing one is gold
    expect(awardMonument(w, 'silver')).toBe('gold');    // a worse one never lowers it
    expect(w.bigEventLog.games!.held).toBe(3);
    // Moved: bulldozed and placed elsewhere, still gold, still only one.
    expect(h.run(new BulldozeCommand(10, 31))).toBe(true);
    expect(gamesMonument(w)).toBeNull();
    expect(h.run(new PlaceBuildingCommand(20, 31, BUILDING_GAMES_MONUMENT))).toBe(true);
    expect(monumentMedal(w)).toBe('gold');
    const second = new PlaceBuildingCommand(30, 31, BUILDING_GAMES_MONUMENT);
    expect(h.run(second)).toBe(false);
    expect(second.failReason).toBe('alreadyBuilt');
  });
});

describe('what the village will bring (villageNeeds, for the card)', () => {
  it('the residents its site would fill, the extra power, water and sewage, and which the city cannot spare', () => {
    const { w, h } = city();
    expect(villageNeeds(w)).toBeNull();
    expect(h.run(new PlaceBuildingCommand(10, 31, BUILDING_VILLAGE))).toBe(true);
    // On the street, with nothing else: nobody would come.
    let n = villageNeeds(w)!;
    expect(n).toMatchObject({ residents: 0, upTo: 5000, occupancy: 0, power: 0, water: 0, sewage: 0, short: [] });
    expect(n.holdsBack).toEqual(expect.arrayContaining(['power', 'water']));
    // Power, water and sewage, and the services' reach painted on, but no school, hospital or police station to give
    // the 5,000 a seat: they would come at about two thirds, and the card says what holds them back.
    serve(w, gamesVillage(w)!);
    n = villageNeeds(w)!;
    expect(n.holdsBack).toEqual(['services', 'school', 'hospital', 'police']);
    expect(n.occupancy).toBeGreaterThan(0.5); expect(n.occupancy).toBeLessThan(1);
    expect(n.residents).toBe(Math.round(5000 * n.occupancy));
    expect(n.power).toBeGreaterThan(0); expect(n.water).toBeGreaterThan(0); expect(n.sewage).toBeGreaterThan(0);
    Object.assign(w.stats, { powerSupply: 1e6, powerDemand: 0, waterSupply: 1e6, waterDemand: 0, sewageSupply: n.sewage - 1, sewageDemand: 0 });
    expect(villageNeeds(w)!.short).toEqual(['sewage']);
    // Enough for who would settle, not for the full 5,000 charged in the first moment: still warned.
    w.stats.sewageSupply = n.sewage;
    expect(villageNeeds(w)!.short).toEqual(['sewage']);
    openVillage(w);
    expect(villageNeeds(w)).toBeNull();   // no empty village left
  });

  let text = '';
  beforeAll(async () => { const name = 'node:fs'; const fs = await import(/* @vite-ignore */ name) as { readFileSync(p: string, enc: string): string }; text = fs.readFileSync('cities/golden-1.citysave.json', 'utf8'); });

  it('on golden-1, what it predicts is what openVillage brings (CITY-ONCALL\'s two spots)', () => {
    // It compares the whole city's numbers over four days, so the rest must hold still: without the suburb rule, whose blocks step down in them.
    const suburbs = BALANCE.suburbs as { enabled: boolean };
    suburbs.enabled = false;
    onTestFinished(() => { suburbs.enabled = true; });
    for (const [x, y] of [[154, 124], [313, 157]]) {
      const world = deserialize(decodeSaveFile(text).snapshot), sim = startSim(world), D = BALANCE.ticksPerDay, W = world.grid.width;
      sim.tick(16);
      for (const i of footprintTiles(W, world.grid.height, x, y, BUILDING_VILLAGE, 0)!) new BulldozeCommand(i % W, Math.floor(i / W)).execute(world);
      expect(world.placeBuilding(x, y, BUILDING_VILLAGE, 0)).toBe(true);
      sim.tick(2 * D);
      const n = villageNeeds(world)!;
      const before = { power: world.stats.powerDemand, water: world.stats.waterDemand, sewage: world.stats.sewageDemand, pop: world.stats.population };
      expect(openVillage(world)).toBe(true);
      sim.tick(2 * D);
      const b = world.buildings.find((v) => v.kind === BUILDING_VILLAGE_HOMES)!, real = landmarkNeeds(world, b);
      expect(real.occupancy).toBeCloseTo(n.occupancy, 9);
      expect(real.needs.filter((q) => !q.met).map((q) => q.key)).toEqual(n.holdsBack);
      expect(Math.round(world.stats.population - before.pop)).toBe(n.residents);
      expect(Math.round(world.stats.powerDemand - before.power)).toBe(n.power);
      expect(Math.round(world.stats.waterDemand - before.water)).toBe(n.water);
      expect(Math.round(world.stats.sewageDemand - before.sewage)).toBe(n.sewage);
    }
  }, 120_000);
});

describe('the monument\'s lift (rule 9)', () => {
  it('lifts the land round it by the best medal: 30 over 6 tiles, 45 over 12, 60 over 16, and moves with it', () => {
    const { w, h } = city();
    const lift = (x: number, y: number) => {
      const acc = new Float64Array(w.grid.width * w.grid.height);
      addLeisureLandValue(w, acc, 0, 0, w.grid.width - 1, w.grid.height - 1);
      return acc[w.grid.idx(x, y)];
    };
    expect(leisureLandValueReach()).toBeGreaterThanOrEqual(16);
    awardMonument(w, 'bronze');
    expect(h.run(new PlaceBuildingCommand(10, 31, BUILDING_GAMES_MONUMENT))).toBe(true);   // x 10–11, y 31–32
    const L = BALANCE.games.monumentLift;
    expect(lift(12, 31)).toBeCloseTo(L.bronze.bonus, 6);   // beside it: the full bonus
    expect(lift(18, 31)).toBe(0);                          // 7 tiles off: past bronze's 6
    awardMonument(w, 'silver');
    expect(lift(12, 31)).toBeCloseTo(L.silver.bonus, 6);
    expect(lift(18, 31)).toBeGreaterThan(0);
    awardMonument(w, 'gold');
    expect(lift(12, 31)).toBeCloseTo(L.gold.bonus, 6);
    expect(lift(26, 31)).toBeGreaterThan(0);               // 15 off: inside gold's 16
    expect(lift(28, 31)).toBe(0);
    // Moved: the lift goes with it.
    expect(h.run(new BulldozeCommand(10, 31))).toBe(true);
    expect(lift(12, 31)).toBe(0);
    expect(h.run(new PlaceBuildingCommand(40, 31, BUILDING_GAMES_MONUMENT))).toBe(true);
    expect(lift(42, 31)).toBeCloseTo(L.gold.bonus, 6);
    expect(BALANCE.buildings[BUILDING_GAMES_MONUMENT].maintenance).toBe(0);
  });
});

describe('a Games medal in the log, with no Games event defined yet', () => {
  it('gives no bonus of any kind and the city runs exactly as without it', () => {
    const text = Object.values(import.meta.glob('../../cities/smallercity.citysave.json', { query: '?raw', import: 'default', eager: true }) as Record<string, string>)[0];
    const run = (medal: boolean) => {
      const world = deserialize(decodeSaveFile(text).snapshot), sim = startSim(world);
      if (medal) awardMonument(world, 'gold');
      for (let k = 0; k < 40; k++) sim.tick();
      return world;
    };
    const a = run(false), b = run(true);
    expect(lastingBonus(b, 'games')).toBeNull();
    expect(bigEventPcMult(b)).toBe(1);
    expect(bigEventShopMult(b)).toBe(1);
    expect(bigEventSpendingMult(b)).toBe(1);
    expect(bigEventLift(b)).toBeNull();
    expect(lastingLiftAt(b, 10, 10)).toBeNull();
    expect(b.budget.money).toBe(a.budget.money);
    expect(b.budget.politicalCapital).toBe(a.budget.politicalCapital);
    expect(b.stats.population).toBe(a.stats.population);
    expect(Array.from(b.layers.landValue)).toEqual(Array.from(a.layers.landValue));
  }, 60_000);   // two real cities: slow when the whole suite runs at once
});
