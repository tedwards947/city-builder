// The tutorial (TUTORIAL_DESIGN.md): the tutorial-only rules, the save field,
// the shipped map, and old saves of the first tutorial. The steps themselves are
// in practiceTown.test.ts.

import { describe, it, expect } from 'vitest';
import text from '../../public/tutorial/tutorial.citysave.json?raw';
import { decodeSaveFile } from '../persistence/SaveFile';
import { SAVE_VERSION } from '../persistence/SaveFormat';
import { deserialize, serialize } from '../persistence/Serializer';
import { World } from '../sim/World';
import { VibeSystem } from '../sim/systems/VibeSystem';
import { ROAD_HIGHWAY, ROAD_STREET, TERRAIN_WATER, ZONE_R } from '../sim/constants';
import { BALANCE } from '../data/balance';
import { pcCap } from '../sim/politics';
import { startSim } from '../balance/world';
import { CLEAR, blankWorld, buildTutorialMap } from '../gen/tutorialMap';
import { PRACTICE, roadTilesOffHighway, streetPath } from '../tutorial/steps';
import { PRACTICE_OVER, TUTORIAL, beginTutorial } from '../tutorial/rules';

const loadMap = (): World => deserialize(decodeSaveFile(text).snapshot, { bootstrapVibes: (x) => new VibeSystem().bootstrapVibes(x) });

/** Bare land with a highway stub along row 10, x 0..4. */
function stubWorld(): World {
  const w = blankWorld(32, 32);
  for (let x = 0; x <= 4; x++) w.setRoad(x, 10, ROAD_HIGHWAY);
  return w;
}
function street(w: World, x0: number, x1: number, y: number): void {
  for (let x = x0; x <= x1; x++) w.setRoad(x, y, ROAD_STREET);
}
function zone(w: World, z: number, x0: number, x1: number, y: number): void {
  for (let x = x0; x <= x1; x++) w.setZone(x, y, z);
}

describe('the street from the highway', () => {
  it('counts street tiles joined to the highway, or any on a map with no highway', () => {
    const w = stubWorld();
    street(w, 5, 14, 10);
    street(w, 20, 24, 20);   // joined to nothing
    expect(roadTilesOffHighway(w)).toBe(10);
    const bare = blankWorld(32, 32);
    street(bare, 3, 9, 4);
    expect(roadTilesOffHighway(bare)).toBe(7);
  });

  it('points straight on from the end of the highway stub', () => {
    const path = streetPath(stubWorld())!.path!;
    expect(path).toHaveLength(PRACTICE.streetTiles);
    expect(path[0]).toEqual([5, 10]);
    expect(path.at(-1)).toEqual([4 + PRACTICE.streetTiles, 10]);
  });
});

describe('the tutorial-only rules', () => {
  it('a city is not a tutorial city unless told so', () => {
    expect(new World(16, 16, 1).tutorial).toBeUndefined();
    expect(serialize(new World(16, 16, 1))).not.toHaveProperty('tutorial');
  });

  it('beginTutorial starts at the first step with generous money', () => {
    const w = stubWorld();
    w.budget.money = 300;
    beginTutorial(w);
    expect(w.tutorial).toEqual({ step: 0, v: 2 });
    expect(w.budget.money).toBe(TUTORIAL.startMoney);
  });

  it('money has a floor, political capital stays full and no debt builds up', () => {
    const w = stubWorld();
    beginTutorial(w);
    const sim = startSim(w);
    w.budget.money = -90_000;
    w.budget.politicalCapital = -20;
    w.budget.debtOverTicks = 500;
    sim.tick();
    expect(w.budget.money).toBe(TUTORIAL.minMoney);
    expect(w.budget.politicalCapital).toBeGreaterThanOrEqual(pcCap(w));
    expect(w.budget.debtOverTicks).toBe(0);
    expect(w.budget.gameOver).toBe(false);
  });

  /** A town of lived-in homes with no services at all: residents would ask for plenty, and fires would start. */
  function needyTown(): World {
    const w = stubWorld();
    for (const y of [10, 14, 18]) {
      street(w, 5, 28, y);
      zone(w, ZONE_R, 5, 28, y - 1);
      for (let x = 5; x <= 28; x++) { w.layers.devLevel[w.grid.idx(x, y - 1)] = 3; w.layers.fireRisk[w.grid.idx(x, y - 1)] = 255; }
    }
    return w;
  }
  const DAYS = 40;

  it('no request opens by itself and no fire starts, however long the tutorial takes', () => {
    const w = needyTown();
    beginTutorial(w);
    let fires = 0;
    w.events.on('fireIgnition', () => { fires++; });
    const sim = startSim(w);
    sim.tick(DAYS * BALANCE.ticksPerDay);
    expect(w.politics.requests).toHaveLength(0);
    expect(fires).toBe(0);
  });

  it('the same town outside the tutorial does get requests and fires (the rules are what stop them)', () => {
    const w = needyTown();
    let fires = 0, opened = 0;
    w.events.on('fireIgnition', () => { fires++; });
    w.events.on('requestOpened', () => { opened++; });
    // This stub town is needy only for its first days (its fire risk settles), so a request is asked for on day 6
    // here whatever spawnEveryDays ships with: the test is about the tutorial's rule, not the pacing.
    const R = BALANCE.politicalCapital.requests as { spawnEveryDays: number }, every = R.spawnEveryDays;
    R.spawnEveryDays = 6;
    try {
      const sim = startSim(w);
      sim.tick(DAYS * BALANCE.ticksPerDay);
    } finally { R.spawnEveryDays = every; }
    expect(opened).toBeGreaterThan(0);
    expect(fires).toBeGreaterThan(0);
  });

  it('an old save of the first tutorial loads as an ordinary city, safe for a while longer', () => {
    const snap = serialize(needyTown());
    (snap as unknown as { tutorial: unknown }).tutorial = { step: 4, service: 'police', request: 7 };
    const w = deserialize(snap);
    const until = w.tick + TUTORIAL.graceDays * BALANCE.ticksPerDay;
    expect(w.tutorial).toEqual({ step: PRACTICE_OVER, graceUntil: until });
    expect(w.buildings).toEqual(snap.buildings);
    expect(deserialize(serialize(w)).tutorial).toEqual(w.tutorial);
    let fires = 0, gone = 0;
    w.events.on('fireIgnition', () => { fires++; });
    w.events.on('tileAbandoned', () => { gone++; });
    const sim = startSim(w);
    sim.tick(until - w.tick - 1);
    expect([fires, gone]).toEqual([0, 0]);
    sim.tick(2);
    expect(w.tutorial).toBeUndefined();
    w.budget.money = 10;
    sim.tick();
    expect(w.budget.money).toBeLessThan(TUTORIAL.minMoney);  // no floor any more
  });
});

describe('the tutorial map', () => {
  it('loads at the current save version, empty, and is not yet marked as a tutorial city', () => {
    const file = decodeSaveFile(text);
    expect(file.version).toBe(SAVE_VERSION);
    const w = loadMap();
    expect(w.stats.population).toBe(0);
    expect(w.tutorial).toBeUndefined();
    expect(w.grid.width).toBeLessThanOrEqual(64);
    expect(text.length).toBeLessThan(400_000);
  });

  it('has a highway stub with room for the first street', () => {
    const w = loadMap();
    expect(streetPath(w)?.path).toHaveLength(PRACTICE.streetTiles);
  });

  it('is wooded, with the land for the first steps left open', () => {
    const w = loadMap();
    const N = w.grid.width, row = N / 2;
    let trees = 0, inClear = 0;
    for (let y = 0; y < N; y++) for (let x = 0; x < N; x++) {
      if (w.layers.vegetation[y * N + x] === 0) continue;
      trees++;
      if (x >= CLEAR.x0 && x <= CLEAR.x1 && Math.abs(y - row) <= CLEAR.half) inClear++;
    }
    expect(trees).toBeGreaterThan(400);
    expect(inClear).toBe(0);
    // No tree stands in water, and the stream reaches the south edge.
    for (let i = 0; i < N * N; i++) if (w.layers.terrain[i] === TERRAIN_WATER) expect(w.layers.vegetation[i]).toBe(0);
    expect(Array.from(w.layers.terrain.subarray((N - 1) * N)).includes(TERRAIN_WATER)).toBe(true);
  });

  it('the placeholder file is what the generator builds', () => {
    const made = buildTutorialMap(), w = loadMap();
    expect(Array.from(w.layers.terrain)).toEqual(Array.from(made.layers.terrain));
    expect(Array.from(w.layers.roadClass)).toEqual(Array.from(made.layers.roadClass));
    expect(Array.from(w.layers.vegetation)).toEqual(Array.from(made.layers.vegetation));
    expect(w.markers).toEqual(made.markers);
  });
});
