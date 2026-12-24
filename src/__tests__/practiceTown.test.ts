// The practice town (TUTORIAL_DESIGN.md, 2026-12-24): its step list, the fire
// drill and its no-damage rule, the rules that outlast the last card, the
// first city's checklist, and one scripted run from the first card to the
// last with the ordinary commands.

import { describe, it, expect } from 'vitest';
import { BALANCE } from '../data/balance';
import { startSim } from '../balance/world';
import { BuildRoadCommand } from '../commands/BuildRoadCommand';
import { PaintZoneCommand } from '../commands/PaintZoneCommand';
import { PlaceBuildingCommand } from '../commands/PlaceBuildingCommand';
import { buildTutorialMap } from '../gen/tutorialMap';
import { deserialize, serialize } from '../persistence/Serializer';
import {
  BUILDING_FIRE, BUILDING_POWER_PLANT, BUILDING_SEWAGE_PLANT, BUILDING_WATER_TOWER, ROAD_STREET, ZONE_C, ZONE_I, ZONE_R,
} from '../sim/constants';
import type { World } from '../sim/World';
import { FIRST_CITY_STEPS, PRACTICE, PRACTICE_STEPS, brightKeys, endIndex, newTutorialUi, nextStep, stepsOf, streetGrid, streetPath } from '../tutorial/steps';
import { PRACTICE_OVER, TUTORIAL, beginTutorial, endTutorial } from '../tutorial/rules';
import { toolbarItems } from '../ui/Toolbar';
import { t } from '../i18n';

const D = BALANCE.ticksPerDay;
const step = (id: string) => PRACTICE_STEPS.find((k) => k.id === id)!;
const burning = (w: World): number => w.layers.fire.reduce((n, f) => n + (f > 0 ? 1 : 0), 0);

/** The practice town with a street, lots, a side street, and (if asked) plants, shops and industry. */
function town(opts: { plants?: boolean; jobs?: boolean } = {}) {
  const w = buildTutorialMap();
  beginTutorial(w);
  const sim = startSim(w);
  const run = (cmd: BuildRoadCommand | PaintZoneCommand | PlaceBuildingCommand): boolean => sim.history.run(cmd);
  const path = streetPath(w)!.path!;
  const [x0, y] = path[0];
  for (const [x, py] of path) run(new BuildRoadCommand(x, py, ROAD_STREET));
  for (let x = x0; x < x0 + 6; x++) { run(new PaintZoneCommand(x, y - 1, ZONE_R)); run(new PaintZoneCommand(x, y + 1, ZONE_R)); }
  for (let s = 1; s <= 12; s++) run(new BuildRoadCommand(x0 + 7, y + s, ROAD_STREET));
  const plants = (): void => {
    const spot = step('utilities').target!(w)!.area!;
    expect(run(new PlaceBuildingCommand(spot.x, spot.y, BUILDING_POWER_PLANT))).toBe(true);
    expect(run(new PlaceBuildingCommand(x0 + 9, y - 1, BUILDING_WATER_TOWER))).toBe(true);
    expect(run(new PlaceBuildingCommand(x0 + 9, y + 1, BUILDING_SEWAGE_PLANT))).toBe(true);
  };
  const jobs = (): void => {
    for (let s = 2; s <= 9; s++) run(new PaintZoneCommand(x0 + 6, y + s, ZONE_C));
    for (let s = 5; s <= 12; s++) run(new PaintZoneCommand(x0 + 8, y + s, ZONE_I));
  };
  if (opts.plants) plants();
  if (opts.jobs) jobs();
  const station = (): boolean => run(new PlaceBuildingCommand(x0 + 8, y + 2, BUILDING_FIRE));
  return { w, sim, run, x0, y, plants, jobs, station };
}

describe('the practice town\'s step list', () => {
  it('has the ten cards and the ending of the design, in order, each with its English copy', () => {
    expect(PRACTICE_STEPS.map((s) => s.id)).toEqual(['look', 'start', 'zone', 'why', 'utilities', 'move', 'work', 'fire', 'cover', 'money', 'budget', 'end']);
    for (const s of PRACTICE_STEPS) {
      expect(t('ui.tutorial.step.' + s.id)).not.toContain('ui.tutorial');
      expect(t('ui.tutorial.stepTouch.' + s.id)).not.toContain('ui.tutorial');
    }
    expect(t('ui.tutorial.step.fireNone')).not.toContain('ui.tutorial');
    for (const s of FIRST_CITY_STEPS) expect(t('ui.tutorial.check.' + s.id)).not.toContain('ui.tutorial');
  });

  it('a new tutorial is version 2, and the last card ends the list', () => {
    const b = buildTutorialMap(); beginTutorial(b);
    expect(b.tutorial).toEqual({ step: 0, v: 2 });
    expect(stepsOf(b)).toBe(PRACTICE_STEPS);
    expect(endIndex(b)).toBe(PRACTICE_STEPS.length - 1);
    expect(PRACTICE_STEPS[endIndex(b)].end).toBe(true);
  });

  it('look: a pan, a zoom or picking a tool passes it', () => {
    const w = buildTutorialMap(); beginTutorial(w);
    expect(step('look').done(w, newTutorialUi())).toBe(false);
    expect(step('look').done(w, { ...newTutorialUi(), panned: true })).toBe(true);
    expect(step('look').done(w, { ...newTutorialUi(), zoomed: true })).toBe(true);
    expect(step('look').done(w, { ...newTutorialUi(), toolPicked: true })).toBe(true);
  });

  it('start: a street joined to nothing gets a line, and Undo is pointed at once something is built', () => {
    const w = buildTutorialMap(); beginTutorial(w);
    const sim = startSim(w);
    const s = step('start');
    const point = (): string[] => (typeof s.point === 'function' ? s.point(w) : s.point ?? []);
    expect(point()).toEqual(['street']);
    expect(s.notes!(w)).toEqual(['undo']);
    for (let x = 20; x < 32; x++) sim.history.run(new BuildRoadCommand(x, 6, ROAD_STREET));
    expect(s.done(w, newTutorialUi())).toBe(false);
    expect(s.notes!(w)).toEqual(['joinHighway', 'undo']);
    expect(point()).toEqual(['street', 'undo']);
  });

  it('zone: lots away from a road do not count and bring a line', () => {
    const { w, run, x0, y } = town();
    expect(step('zone').done(w, newTutorialUi())).toBe(true);
    expect(step('zone').notes!(w)).toEqual([]);
    run(new PaintZoneCommand(x0, y - 5, ZONE_R));
    expect(step('zone').notes!(w)).toEqual(['besideRoad']);
  });

  it('why: nothing is built without power and water, however long; inspecting a lot passes it', () => {
    const { w, sim } = town();
    for (let k = 0; k < 40 * D; k++) sim.tick();
    expect(w.stats.population).toBe(0);
    expect(w.layers.devLevel.some((d) => d > 0)).toBe(false);
    expect(step('why').done(w, newTutorialUi())).toBe(false);
    expect(step('why').done(w, { ...newTutorialUi(), inspectedHome: true })).toBe(true);
  });

  it('why: a player who built the plants first is passed straight on', () => {
    const { w, sim } = town({ plants: true });
    for (let k = 0; k < 4; k++) sim.tick();
    expect(step('why').done(w, newTutorialUi())).toBe(true);
  });

  it('utilities: lots along the whole street leave no room for a plant, and the card says to draw more street', () => {
    const w = buildTutorialMap();
    beginTutorial(w);
    const sim = startSim(w);
    const path = streetPath(w)!.path!;
    for (const [x, y] of path) sim.history.run(new BuildRoadCommand(x, y, ROAD_STREET));
    expect(step('utilities').notes!(w)).toEqual([]);
    // Zone every free tile that touches the street.
    for (const [x, y] of path) for (const [dx, dy] of [[-1, 0], [1, 0], [0, -1], [0, 1]]) sim.history.run(new PaintZoneCommand(x + dx, y + dy, ZONE_R));
    expect(step('utilities').notes!(w)).toEqual(['roomForPlants']);
    expect((step('utilities').point as (w: World) => string[])(w)).toContain('street');
    expect(t('ui.tutorial.note.roomForPlants')).toContain('Draw more street');
    // More street past the lots makes room again.
    const [lx, ly] = path[path.length - 1], [px, py] = path[path.length - 2];
    for (let s = 2; s <= 5; s++) sim.history.run(new BuildRoadCommand(lx + (lx - px) * s, ly + (ly - py) * s, ROAD_STREET));
    expect(step('utilities').notes!(w)).toEqual([]);
    expect((step('utilities').point as (w: World) => string[])(w)).not.toContain('street');
  });

  it('utilities: a plant that touches no road supplies nothing, and the card says which', () => {
    const { w, sim, run, x0, y } = town();
    expect(run(new PlaceBuildingCommand(x0 + 2, y - 6, BUILDING_POWER_PLANT))).toBe(true);
    for (let k = 0; k < 8; k++) sim.tick();
    expect(step('utilities').notes!(w)).toEqual(['offRoadPower']);
    expect(step('utilities').progress!(w).map((g) => g.n)).toEqual([0, 0, 0]);
    expect(step('utilities').done(w, newTutorialUi())).toBe(false);
  });

  it('move: says to press play only while the game is paused', () => {
    const { w } = town();
    expect(step('move').notes!(w, { ...newTutorialUi(), paused: true })).toEqual(['pressPlay']);
    expect(step('move').notes!(w, newTutorialUi())).toEqual([]);
  });

  it('work: industry within four tiles of a home brings the pollution line and still counts', () => {
    const { w, run, x0, y, jobs } = town();
    jobs();
    expect(step('work').done(w, newTutorialUi())).toBe(true);
    expect(step('work').notes!(w)).toEqual([]);
    run(new PaintZoneCommand(x0 + 8, y + 1, ZONE_I));
    expect(step('work').notes!(w)).toEqual(['tooClose']);
  });

  it('the pointed and bright keys are real toolbar items, or one of the HUD\'s own', () => {
    const { w } = town();
    const keys = new Set(toolbarItems().map((k) => k.key));
    const hud = new Set(['undo', 'speed', 'demand', 'money']);
    for (const s of PRACTICE_STEPS) {
      for (const k of typeof s.point === 'function' ? s.point(w) : s.point ?? []) expect(keys.has(k) || hud.has(k), k).toBe(true);
      for (const k of s.bright ?? []) expect(keys.has(k), k).toBe(true);
    }
    for (const s of FIRST_CITY_STEPS) for (const k of s.point as string[]) expect(keys.has(k), k).toBe(true);
  });

  it('bright keys: what the cards so far have introduced; none outside the practice town or after its end', () => {
    const w = buildTutorialMap();
    expect(brightKeys(w)).toBeNull();
    beginTutorial(w);
    expect([...brightKeys(w)!]).toEqual(['view']);
    w.tutorial!.step = PRACTICE_STEPS.findIndex((s) => s.id === 'utilities');
    expect([...brightKeys(w)!].sort()).toEqual(['inspect', 'plant', 'res', 'sewage', 'street', 'view', 'water']);
    endTutorial(w);
    expect(brightKeys(w)).toBeNull();
  });
});

describe('the fire drill', () => {
  /** A grown town at the fire step, the drill started. */
  function drill() {
    const k = town({ plants: true, jobs: true });
    for (let n = 0; n < 30 * D; n++) k.sim.tick();
    expect(k.w.stats.population).toBeGreaterThanOrEqual(PRACTICE.population);
    k.w.tutorial!.step = PRACTICE_STEPS.findIndex((s) => s.id === 'fire');
    step('fire').enter!(k.w, newTutorialUi());
    return k;
  }

  it('sets one grown lot alight, industry first, and the card points at it', () => {
    const { w } = drill();
    const at = w.tutorial!.fire!;
    expect(at).toBeGreaterThanOrEqual(0);
    expect(w.layers.fire[at]).toBeGreaterThan(0);
    expect(w.layers.devLevel[at]).toBeGreaterThan(0);
    const grownIndustry = w.layers.zone.some((z, i) => z === ZONE_I && w.layers.devLevel[i] > 0);
    if (grownIndustry) expect(w.layers.zone[at]).toBe(ZONE_I);
    expect(step('fire').copy!(w)).toBe('fire');
    expect(step('fire').target!(w)).toEqual({ area: { x: at % w.grid.width, y: Math.floor(at / w.grid.width), w: 1, h: 1 } });
  });

  it('burns as long as it takes: no damage, no spread, no fire of its own making', () => {
    const { w, sim } = drill();
    const at = w.tutorial!.fire!;
    const level = w.layers.devLevel[at];
    const lit = burning(w);
    let damaged = 0;
    w.events.on('fireDamage', () => { damaged++; });
    for (let n = 0; n < 60 * D; n++) sim.tick();
    expect(w.layers.fire[at]).toBeGreaterThan(0);
    expect(w.layers.devLevel[at]).toBe(level);
    expect(burning(w)).toBe(lit);
    expect(damaged).toBe(0);
    expect(step('fire').done(w, newTutorialUi())).toBe(false);
  });

  it('a station that covers it passes the step at once, paused or not, and puts it out with no damage', () => {
    const { w, sim, station } = drill();
    const at = w.tutorial!.fire!;
    const level = w.layers.devLevel[at];
    expect(station()).toBe(true);
    expect(step('fire').done(w, newTutorialUi())).toBe(true);   // before any tick
    for (let n = 0; n < 5 * D; n++) sim.tick();
    expect(burning(w)).toBe(0);
    expect(w.layers.devLevel[at]).toBe(level);
  });

  it('the next card puts the fire out there and then (the step was skipped, or the game is paused)', () => {
    const { w, sim } = drill();
    step('cover').enter!(w, newTutorialUi());
    expect(burning(w)).toBe(0);
    expect(w.tutorial!.fire).toBeUndefined();
    for (let n = 0; n < 30 * D; n++) sim.tick();
    expect(burning(w)).toBe(0);   // and the tutorial city still starts no fire of its own
  });

  it('a station built earlier passes the step and no fire is started', () => {
    const k = town({ plants: true, jobs: true });
    for (let n = 0; n < 30 * D; n++) k.sim.tick();
    expect(k.station()).toBe(true);
    expect(step('fire').done(k.w, newTutorialUi())).toBe(true);
    step('fire').enter!(k.w, newTutorialUi());
    expect(k.w.tutorial!.fire).toBeUndefined();
    expect(burning(k.w)).toBe(0);
  });

  it('with nothing grown there is no fire, and the card asks for a station anyway', () => {
    const { w } = town();
    step('fire').enter!(w, newTutorialUi());
    expect(w.tutorial!.fire).toBeUndefined();
    expect(burning(w)).toBe(0);
    expect(step('fire').copy!(w)).toBe('fireNone');
    expect(step('fire').target!(w)).toBeNull();
  });

  it('the next card says the fire is out only if one was lit', () => {
    const quiet = town().w;
    step('fire').enter!(quiet, newTutorialUi());
    step('cover').enter!(quiet, newTutorialUi());
    expect(step('cover').copy!(quiet)).toBe('coverNone');
    const { w } = drill();
    step('cover').enter!(w, newTutorialUi());
    expect(step('cover').copy!(w)).toBe('cover');
    expect(step('cover').copy!(deserialize(serialize(w)))).toBe('cover');
    for (const k of ['step', 'stepTouch']) expect(t(`ui.tutorial.${k}.coverNone`)).not.toContain('ui.tutorial');
  });

  it('survives a save and a load: the same lot burns, and entering the step again changes nothing', () => {
    const { w } = drill();
    const at = w.tutorial!.fire!;
    const back = deserialize(serialize(w));
    expect(back.tutorial).toEqual({ step: w.tutorial!.step, v: 2, fire: at, drilled: true });
    back.setFire(at % back.grid.width, Math.floor(at / back.grid.width), 0);   // as if the fire had not been saved
    step('fire').enter!(back, newTutorialUi());
    expect(back.tutorial!.fire).toBe(at);
    expect(back.layers.fire[at]).toBeGreaterThan(0);
  });

  it('a fire left burning when the drill is over goes out by itself, with no damage', () => {
    const { w, sim } = drill();
    const at = w.tutorial!.fire!;
    const level = w.layers.devLevel[at];
    endTutorial(w);   // the player left mid-drill
    expect(w.tutorial!.fire).toBeUndefined();
    for (let n = 0; n < 30 * D; n++) sim.tick();
    expect(burning(w)).toBe(0);
    expect(w.layers.devLevel[at]).toBe(level);
  });
});

describe('the fire card with no fire lit', () => {
  it('is passed by any station touching a road, even one that reaches nothing grown', () => {
    const w = buildTutorialMap(); beginTutorial(w);
    const fire = PRACTICE_STEPS.find((s) => s.id === 'fire')!;
    fire.enter!(w, newTutorialUi());
    expect(w.tutorial!.fire).toBeUndefined();   // nothing has grown
    expect(fire.done(w, newTutorialUi())).toBe(false);
    w.setRoad(20, 20, ROAD_STREET);
    w.buildings.push({ kind: BUILDING_FIRE, tx: 21, ty: 20 } as (typeof w.buildings)[number]);
    expect(fire.done(w, newTutorialUi())).toBe(true);
  });
});

describe('the practice town never becomes a real city', () => {
  it('finishing or leaving keeps it a tutorial city with no step left, and its rules stay on', () => {
    for (const over of [endTutorial]) {
      const { w, sim } = town({ plants: true, jobs: true });
      over(w);
      expect(w.tutorial).toEqual({ step: PRACTICE_OVER, v: 2 });
      expect(nextStep(w, newTutorialUi(), w.tutorial!.step)).toBe(PRACTICE_OVER);
      w.budget.money = -5000;
      for (let n = 0; n < 60 * D; n++) sim.tick();
      expect(w.tutorial).toEqual({ step: PRACTICE_OVER, v: 2 });   // no grace period: never ends
      expect(w.budget.money).toBeGreaterThanOrEqual(TUTORIAL.minMoney);
      expect(w.politics.requests).toHaveLength(0);
      expect(burning(w)).toBe(0);
      expect(deserialize(serialize(w)).tutorial).toEqual({ step: PRACTICE_OVER, v: 2 });
    }
  });
});

describe('the first city\'s checklist', () => {
  it('each line is ticked by the state of the city, in any order', () => {
    const { w, sim, plants, jobs, station } = town();
    const ticked = (): string[] => FIRST_CITY_STEPS.filter((s) => s.done(w, newTutorialUi())).map((s) => s.id);
    expect(ticked()).toEqual(['street', 'homes']);
    jobs();
    expect(ticked()).toEqual(['street', 'homes', 'jobs']);
    plants();
    for (let n = 0; n < 30 * D; n++) sim.tick();
    expect(ticked()).toEqual(['street', 'homes', 'utilities', 'jobs']);
    station();
    expect(ticked()).toEqual(['street', 'homes', 'utilities', 'jobs', 'fire']);
  });
});

describe('the practice town, played', () => {
  it('from the first card to the last with the ordinary commands', () => {
    const t0 = performance.now();
    const w = buildTutorialMap();
    beginTutorial(w);
    const sim = startSim(w);
    const seen = newTutorialUi();
    const run = (cmd: BuildRoadCommand | PaintZoneCommand | PlaceBuildingCommand): void => { expect(sim.history.run(cmd)).toBe(true); };
    /** What the card does a few times a second: move to the first step not yet met, entering it. */
    const advance = (): string | undefined => {
      const k = nextStep(w, seen, w.tutorial!.step);
      if (k !== w.tutorial!.step && k < PRACTICE_STEPS.length) { w.tutorial!.step = k; PRACTICE_STEPS[k].enter?.(w, seen); }
      else w.tutorial!.step = k;
      return PRACTICE_STEPS[k]?.id;
    };
    const tickUntil = (id: string, maxTicks: number): void => { for (let k = 0; k < maxTicks && advance() === id; k++) sim.tick(); };

    expect(advance()).toBe('look');
    seen.panned = true;
    expect(advance()).toBe('start');
    const [x0, y] = streetPath(w)!.path![0];
    // The whole marked grid: two blocks off the highway's end.
    const grid = streetGrid(w)!.path!;
    expect(grid.length).toBeGreaterThanOrEqual(PRACTICE.gridTiles);
    for (const [x, py] of grid.slice(0, PRACTICE.gridTiles - 1)) run(new BuildRoadCommand(x, py, ROAD_STREET));
    expect(advance()).toBe('start');
    expect(streetGrid(w)!.path).toHaveLength(grid.length - PRACTICE.gridTiles + 1);
    for (const [x, py] of grid.slice(PRACTICE.gridTiles - 1)) run(new BuildRoadCommand(x, py, ROAD_STREET));
    expect(streetGrid(w)).toBeNull();
    expect(advance()).toBe('zone');
    for (let x = x0; x < x0 + 7; x++) { sim.history.run(new PaintZoneCommand(x, y - 1, ZONE_R)); sim.history.run(new PaintZoneCommand(x, y + 1, ZONE_R)); }
    expect(advance()).toBe('why');

    // The first failure: time runs and nothing is built.
    for (let k = 0; k < 5 * D; k++) sim.tick();
    expect(advance()).toBe('why');
    expect(w.stats.population).toBe(0);
    seen.inspectedHome = true;
    expect(advance()).toBe('utilities');

    const spot = step('utilities').target!(w)!.area!;
    run(new PlaceBuildingCommand(spot.x, spot.y, BUILDING_POWER_PLANT));
    run(new PlaceBuildingCommand(x0 + 9, y - 1, BUILDING_WATER_TOWER));
    run(new PlaceBuildingCommand(x0 + 9, y + 1, BUILDING_SEWAGE_PLANT));
    tickUntil('utilities', 4);
    expect(advance()).toBe('move');

    const tick0 = w.tick;
    tickUntil('move', 2000);
    expect(advance()).toBe('work');
    // Twelve lots alone reach the goal within 45 s at 1× (a day is 4 s).
    expect((w.tick - tick0) / D * 4).toBeLessThan(45);

    for (let s = 1; s <= 12; s++) sim.history.run(new BuildRoadCommand(x0 + 7, y + s, ROAD_STREET));   // some of it may be grid already
    for (let s = 2; s <= 10; s++) sim.history.run(new PaintZoneCommand(x0 + 6, y + s, ZONE_C));
    for (let s = 5; s <= 13; s++) sim.history.run(new PaintZoneCommand(x0 + 8, y + s, ZONE_I));

    // The second failure: a building burns until a station covers it.
    expect(advance()).toBe('fire');
    const at = w.tutorial!.fire!;
    expect(w.layers.fire[at]).toBeGreaterThan(0);
    for (let k = 0; k < 10 * D; k++) sim.tick();
    expect(advance()).toBe('fire');
    run(new PlaceBuildingCommand(x0 + 8, y + 2, BUILDING_FIRE));
    expect(advance()).toBe('cover');
    expect(w.layers.fire[at]).toBe(0);
    expect(w.tutorial!.fire).toBeUndefined();

    seen.acked.add('cover');
    expect(advance()).toBe('money');
    seen.acked.add('money');
    expect(advance()).toBe('budget');
    seen.budgetOpened = true;
    expect(advance()).toBe('end');
    seen.cardClosed = true;
    expect(advance()).toBeUndefined();
    endTutorial(w);
    expect(w.tutorial).toEqual({ step: PRACTICE_OVER, v: 2, drilled: true });
    sim.tick(BALANCE.ticksPerDay);
    expect(w.politics.requests).toHaveLength(0);
    expect(performance.now() - t0).toBeLessThan(10_000);
  }, 30_000);
});
