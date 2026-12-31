// The suburb growth rule (sim/suburbs.ts; live since 1.3; BALANCE.suburbs.enabled): homes stay houses and get nicer, not taller.
import { describe, it, expect, beforeEach, afterEach } from 'vitest';
import { World } from '../sim/World';
import { BALANCE } from '../data/balance';
import { suburbAt, isNicerHouse, suburbsOn, nicerHouseLandValue } from '../sim/suburbs';
import { lotIsHappy, updateLotStreaks } from '../sim/lots';
import { ZoneGrowthSystem } from '../sim/systems/ZoneGrowthSystem';
import { CommandHistory } from '../commands/CommandHistory';
import { BulldozeCommand } from '../commands/BulldozeCommand';
import { PaintZoneCommand } from '../commands/PaintZoneCommand';
import { loadCityText, saveCityText } from '../bench/harness';
import { ZONE_R, ZONE_C, ROAD_STREET, TERRAIN_GRASS, BUILDING_SUBWAY_STATION } from '../sim/constants';

const S = BALANCE.suburbs as { enabled: boolean; stepDown: boolean };

describe('suburb growth rule', () => {
  let w: World, growth: ZoneGrowthSystem;
  const homes: number[] = [], shops: number[] = [];
  /** Everything a lot needs to grow to the top, everywhere. */
  const serve = () => {
    const L = w.layers;
    L.power.fill(1); L.water.fill(1); L.sewage.fill(1); L.services.fill(1); L.education.fill(255); L.accessibility.fill(255);
    w.stats.rDemand = 1; w.stats.cDemand = 1; w.stats.iDemand = 1;
  };
  const passes = (n: number) => { for (let k = 0; k < n; k++) { w.tick += BALANCE.growth.tickInterval; serve(); growth.update(w); } };
  const levels = (tiles: number[]) => tiles.map((i) => w.layers.devLevel[i]);
  beforeEach(() => {
    S.enabled = false;
    w = new World(64, 64, 3);
    w.layers.terrain.fill(TERRAIN_GRASS);
    growth = new ZoneGrowthSystem();
    homes.length = 0; shops.length = 0;
    // A street with eight homes on one side and four shops on the other, in open country.
    for (let x = 28; x <= 36; x++) w.setRoad(x, 30, ROAD_STREET);
    for (let x = 28; x <= 35; x++) { w.setZone(x, 29, ZONE_R); homes.push(w.grid.idx(x, 29)); }
    for (let x = 28; x <= 31; x++) { w.setZone(x, 31, ZONE_C); shops.push(w.grid.idx(x, 31)); }
    w.tick = 0;
  });
  afterEach(() => { S.enabled = true; S.stepDown = true; });

  it('switched off, the same homes grow to level 3 with no mark', () => {
    expect(suburbsOn()).toBe(false);
    expect(suburbAt(w, 30, 29)).toBe(true);
    passes(600);
    expect(levels(homes)).toEqual(homes.map(() => 3));
    expect(levels(shops)).toEqual(shops.map(() => 3));
    expect(w.house.some((v) => v !== 0)).toBe(false);
  });

  it('on: homes in a suburb stop at level 2 and become nicer houses; shops stop at level 1', () => {
    S.enabled = true;
    passes(600);
    expect(levels(homes)).toEqual(homes.map(() => 2));
    expect(homes.every((i) => isNicerHouse(w, i))).toBe(true);
    expect(levels(shops)).toEqual(shops.map(() => 1));
  });

  it('a house that only gets nicer makes no building sound: no tileDeveloped for it', () => {
    S.enabled = true;
    for (const i of homes) w.layers.devLevel[i] = 2;
    const heard: number[] = [];
    w.events.on('tileDeveloped', (p) => { if (p.zone === ZONE_R) heard.push(p.level); });
    passes(600);
    expect(homes.every((i) => isNicerHouse(w, i))).toBe(true);
    expect(heard).toEqual([]);
  });

  it('a nicer house needs what level 3 needs: none without sewage', () => {
    S.enabled = true;
    for (let k = 0; k < 600; k++) { w.tick += BALANCE.growth.tickInterval; serve(); w.layers.sewage.fill(0); growth.update(w); }
    expect(levels(homes)).toEqual(homes.map(() => 2));
    expect(w.house.some((v) => v !== 0)).toBe(false);
  });

  it('when a station arrives the houses grow upward from where they are, and lose the mark', () => {
    S.enabled = true;
    passes(600);
    w.layers.building[w.grid.idx(32, 33)] = BUILDING_SUBWAY_STATION; w.invalidateIndex();
    expect(suburbAt(w, 30, 29)).toBe(false);
    expect(levels(homes)).toEqual(homes.map(() => 2));   // nothing jumps
    passes(600);
    expect(levels(homes)).toEqual(homes.map(() => 3));
    expect(w.house.some((v) => v !== 0)).toBe(false);
  });

  it('a block standing in a suburb comes down to a nicer house; with stepDown off it stands', () => {
    S.enabled = true;
    for (const i of homes) w.layers.devLevel[i] = 3;
    S.stepDown = false;
    passes(300);
    expect(levels(homes)).toEqual(homes.map(() => 3));
    S.stepDown = true;
    const seen: string[] = [];
    w.events.on('tileDeclined', (p) => { seen.push((p as { reason: string }).reason); });
    passes(600);
    expect(levels(homes)).toEqual(homes.map(() => 2));
    expect(homes.every((i) => isNicerHouse(w, i))).toBe(true);
    expect(seen).toEqual(homes.map(() => 'suburb'));
  });

  it('nothing in a suburb counts toward a merge while the rule is on', () => {
    for (const i of homes) w.layers.devLevel[i] = 3;
    S.enabled = true;
    expect(homes.map((i) => lotIsHappy(w, i))).toEqual(homes.map(() => false));
    for (const i of homes) w.lotStreak[i] = 200;
    updateLotStreaks(w);
    expect(homes.map((i) => w.lotStreak[i])).toEqual(homes.map(() => 0));
  });

  it('a bulldozed nicer house comes back nicer on undo; one rebuilt from empty starts plain', () => {
    S.enabled = true;
    passes(600);
    const i = homes[2], x = i % 64, y = (i - x) / 64;
    const history = new CommandHistory(w);
    history.run(new BulldozeCommand(x, y));
    expect(isNicerHouse(w, i)).toBe(false);
    history.undo();
    expect(w.layers.devLevel[i]).toBe(2);
    expect(isNicerHouse(w, i)).toBe(true);
    // Cleared and zoned again: it grows from empty, and the old mark is gone by the time it is a level-2 home.
    w.clearTile(x, y); w.setZone(x, y, ZONE_R);
    S.enabled = false;
    for (let k = 0; k < 400 && w.layers.devLevel[i] < 2; k++) passes(1);
    expect(w.layers.devLevel[i]).toBeGreaterThanOrEqual(2);
    expect(w.house[i]).toBe(0);
  });

  it('a home that an event or the tax pushes down a level is no longer a nicer house, and never a marked block', () => {
    S.enabled = true;
    passes(600);
    w.budget.taxLevel = BALANCE.tax.level.max;
    for (let k = 0; k < 200; k++) { passes(1); for (const i of homes) expect(w.layers.devLevel[i] === 3 && w.house[i] !== 0).toBe(false); }
    for (const i of homes) expect(isNicerHouse(w, i)).toBe(w.house[i] !== 0 && w.layers.devLevel[i] === 2);
  });

  it('the save holds the mark only when a city has one, and gives it back', () => {
    const plain = saveCityText(w, 't', 0);
    expect(plain.includes('"house"')).toBe(false);
    S.enabled = true;
    passes(600);
    const text = saveCityText(w, 't', 0);
    expect(text.includes('"house"')).toBe(true);
    const back = loadCityText(text);
    expect(Array.from(back.house)).toEqual(Array.from(w.house));
    expect(homes.every((i) => isNicerHouse(back, i))).toBe(true);
    // Opened with the rule off, the marks are kept and nothing reads them: the homes grow as on main.
    S.enabled = false;
    expect(Array.from(loadCityText(saveCityText(back, 't', 0)).house)).toEqual(Array.from(w.house));
  });
  it('a nicer house repainted as shops, grown, then undone comes back a nicer house', () => {
    S.enabled = true;
    passes(600);
    const i = homes[2], x = i % 64, y = (i - x) / 64;
    const history = new CommandHistory(w);
    history.run(new PaintZoneCommand(x, y, ZONE_C));
    expect(w.house[i]).toBe(0);
    S.enabled = false;
    for (let k = 0; k < 400 && w.layers.devLevel[i] < 2; k++) passes(1);
    expect(w.layers.zone[i]).toBe(ZONE_C);
    S.enabled = true;
    history.undo();
    expect(w.layers.zone[i]).toBe(ZONE_R);
    expect(w.layers.devLevel[i]).toBe(2);
    expect(isNicerHouse(w, i)).toBe(true);
    history.redo();
    expect(w.house[i]).toBe(0);
  });

  it('no mark is left behind: a bulldozer, a rezone, a road or a building over a nicer house clears it', () => {
    S.enabled = true;
    passes(600);
    const at = (k: number) => ({ i: homes[k], x: homes[k] % 64, y: (homes[k] - (homes[k] % 64)) / 64 });
    let t = at(0); w.clearTile(t.x, t.y); expect(w.house[t.i]).toBe(0);
    t = at(1); w.setZone(t.x, t.y, ZONE_C); expect(w.house[t.i]).toBe(0);
    t = at(2); w.setRoad(t.x, t.y, ROAD_STREET); expect(w.house[t.i]).toBe(0);
    t = at(3); w.layers.devLevel[t.i] = 3; w.house[t.i] = 0;
    expect(homes.filter((i) => w.house[i] !== 0).length).toBe(4);
  });

  it('an abandoned nicer house is not one, and adds no land value', () => {
    S.enabled = true;
    passes(600);
    const i = homes[2];
    expect(nicerHouseLandValue(w, i)).toBe(BALANCE.suburbs.niceLandValue);
    w.layers.abandoned[i] = 1;
    expect(isNicerHouse(w, i)).toBe(false);
    expect(nicerHouseLandValue(w, i)).toBe(0);
  });

  it('a block stepping down says it declined and never that it grew; a house becoming nicer says it grew', () => {
    S.enabled = true;
    const grew: number[] = [], fell: number[] = [];
    w.events.on('tileDeveloped', () => { grew.push(1); });
    w.events.on('tileDeclined', () => { fell.push(1); });
    for (const i of homes) w.layers.devLevel[i] = 3;
    for (const i of shops) w.layers.devLevel[i] = 1;
    passes(600);
    expect(homes.every((i) => isNicerHouse(w, i))).toBe(true);
    expect(fell.length).toBe(homes.length);
    expect(grew.length).toBe(0);
    for (const i of homes) w.house[i] = 0;
    passes(600);
    expect(grew.length).toBe(homes.length);
  });

  it('counting the suburbs in steps gives the growth pass the same city as counting at once', () => {
    S.enabled = true;
    const twin = new World(64, 64, 3), other = new ZoneGrowthSystem();
    twin.layers.terrain.fill(TERRAIN_GRASS);
    for (let x = 28; x <= 36; x++) twin.setRoad(x, 30, ROAD_STREET);
    for (let x = 28; x <= 35; x++) twin.setZone(x, 29, ZONE_R);
    for (let x = 28; x <= 31; x++) twin.setZone(x, 31, ZONE_C);
    twin.tick = 0;
    for (let k = 0; k < 300; k++) {
      // A layout edit on both every 20 passes, so each has suburbs to count again.
      if (k % 20 === 10) for (const c of [w, twin]) c.setZone(40, 29 + (k % 40 === 10 ? 0 : 1), ZONE_R);
      w.tick += BALANCE.growth.tickInterval; serve(); growth.update(w);
      twin.tick += BALANCE.growth.tickInterval;
      const L = twin.layers;
      L.power.fill(1); L.water.fill(1); L.sewage.fill(1); L.services.fill(1); L.education.fill(255); L.accessibility.fill(255);
      twin.stats.rDemand = 1; twin.stats.cDemand = 1; twin.stats.iDemand = 1;
      const steps = other.steps(twin);
      let pauses = 0;
      while (!steps.next().done) pauses++;
      expect(pauses).toBeGreaterThan(0);
    }
    expect(Array.from(twin.layers.devLevel)).toEqual(Array.from(w.layers.devLevel));
    expect(Array.from(twin.house)).toEqual(Array.from(w.house));
    expect(twin.rng()).toBe(w.rng());   // the same rolls were drawn
  });
});
