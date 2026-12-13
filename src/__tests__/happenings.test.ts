// Happenings (sim/happenings.ts): the shared frame for big events and disasters, and the first disaster, the
// heatwave (sim/heatwave.ts).

import './pcOffBaseline';
import { describe, it, expect, afterEach } from 'vitest';
import type { World } from '../sim/World';
import { BALANCE } from '../data/balance';
import { BUILDING_PARK, BUILDING_LIDO, BUILDING_BEACH_PARK, TERRAIN_WATER } from '../sim/constants';
import {
  registerHappening, startHappening, stepHappenings, activeHappening, happeningCards, recentResults, happeningFlair,
  scheduleDisasters, disasterKinds, cleanHappenings, cleanLevel, type Happening,
} from '../sim/happenings';
import { HEATWAVE, heatDemandMult, heatFireMult, heatCrowdMult, coolTiles, coolShare } from '../sim/heatwave';
import { HappeningSystem } from '../sim/systems/HappeningSystem';
import { PowerSystem } from '../sim/systems/PowerSystem';
import { WaterSystem } from '../sim/systems/WaterSystem';
import { NetworkSystem } from '../sim/systems/NetworkSystem';
import { serialize, deserialize } from '../persistence/Serializer';
import { en } from '../i18n/locales/en';
import { landWorld, homes } from './pcTestWorld';

const DAY = BALANCE.ticksPerDay;

// A kind for the tests: 2 days of forecast, 3 under way, scored on a count the test sets.
registerHappening({
  kind: 'drill', disaster: false,
  begin: () => ({ forecastDays: 2, activeDays: 3, data: { days: 0, good: 1 } }),
  day: (_w, h) => { h.data.days++; },
  targets: (_w, h) => [{ key: 'days', value: h.data.days, goal: 3, met: h.data.days >= 3 }],
  score: (_w, h) => ({ success: h.data.good === 1, lines: [{ key: 'days', value: h.data.days, good: true }], pc: h.data.good === 1 ? 10 : -10 }),
});

/** Run `days` game days of the happenings alone. */
function run(w: World, days: number, each?: () => void): void {
  for (let k = 0; k < days * DAY; k++) { w.tick++; each?.(); stepHappenings(w); }
}

function news(w: World): string[] {
  const out: string[] = [];
  for (const e of ['happeningForecast', 'happeningStarted', 'happeningEnded'] as const) w.events.on(e, (p) => out.push(e.replace('happening', '').toLowerCase() + ':' + (p as { kind: string }).kind));
  return out;
}

describe('the frame', () => {
  it('a happening is forecast, starts, keeps its daily counts, ends with a scorecard and political capital', () => {
    const w = landWorld(32);
    w.budget.politicalCapital = 50;
    const said = news(w);
    const h = startHappening(w, 'drill')!;
    expect(h.phase).toBe('forecast');
    expect(startHappening(w, 'drill')).toBe(null);       // one of a kind at a time
    expect(startHappening(w, 'nothing')).toBe(null);
    expect(happeningCards(w)[0]).toMatchObject({ daysLeft: 2, targets: [{ key: 'days', value: 0, goal: 3, met: false }] });
    expect(activeHappening(w, 'drill')).toBe(null);      // not under way yet
    expect(happeningFlair(w)).toEqual([{ kind: 'drill', phase: 'forecast', level: 'mild', progress: 0 }]);
    run(w, 2);
    expect(activeHappening(w, 'drill')).toBe(h);
    expect(happeningCards(w)[0].daysLeft).toBe(3);
    run(w, 2);
    expect(h.data.days).toBe(2);
    expect(happeningFlair(w)[0].progress).toBeCloseTo(2 / 3, 6);
    run(w, 1);
    expect(w.happenings).toEqual([]);
    expect(said).toEqual(['forecast:drill', 'started:drill', 'ended:drill']);
    expect(w.budget.politicalCapital).toBe(60);
    expect(recentResults(w)).toEqual([{ kind: 'drill', endedTick: w.tick, success: true, lines: [{ key: 'days', value: 3, good: true }], pc: 10 }]);
    run(w, 31);
    expect(recentResults(w)).toEqual([]);                // the scorecard is shown for a month
  });

  it('going badly costs political capital, never into debt', () => {
    const w = landWorld(32);
    w.budget.politicalCapital = 4;
    startHappening(w, 'drill')!.data.good = 0;
    run(w, 5);
    expect(w.budget.politicalCapital).toBe(0);
    expect(w.happeningResults[0]).toMatchObject({ success: false, pc: -4 });
  });

  it('a happening in progress, the results and the disasters setting are saved; an old save has none and is Off', () => {
    const w = landWorld(32);
    w.disasters = 'harsh';
    w.disasterNotBefore = 4321;
    startHappening(w, 'drill');
    run(w, 3);
    const loaded = deserialize(JSON.parse(JSON.stringify(serialize(w))));
    expect(loaded.happenings).toEqual(w.happenings);
    expect(loaded.disasters).toBe('harsh');
    expect(loaded.disasterNotBefore).toBe(4321);
    expect(loaded.nextHappeningId).toBe(w.nextHappeningId);
    run(loaded, 2);                                      // it goes on where it was, and ends
    expect(loaded.happenings).toEqual([]);
    expect(loaded.happeningResults.length).toBe(1);
    const again = deserialize(JSON.parse(JSON.stringify(serialize(loaded))));
    expect(again.happeningResults).toEqual(loaded.happeningResults);

    const plain = serialize(landWorld(32)) as unknown as Record<string, unknown>;
    for (const k of ['happenings', 'happeningResults', 'nextHappeningId', 'disasters', 'disasterNotBefore']) expect(k in plain, k).toBe(false);
    const old = deserialize(JSON.parse(JSON.stringify(plain)));
    expect([old.happenings, old.happeningResults, old.disasters, old.disasterNotBefore]).toEqual([[], [], 'off', 0]);
    expect(cleanLevel('apocalypse')).toBe('off');
    expect(cleanHappenings([{ kind: 'x' }, null, 7])).toEqual([]);
  });
});

describe('the disasters setting', () => {
  const D = BALANCE.disasters;
  const everyDays = D.everyDays as Record<string, number>;
  const every = { ...everyDays };
  afterEach(() => { Object.assign(everyDays, every); });

  it('Off (the default): nothing is scheduled and nothing is drawn from the rng', () => {
    const w = landWorld(32);
    expect(w.disasters).toBe('off');
    w.stats.population = 500_000;
    let draws = 0;
    const rng = w.rng;
    w.rng = () => { draws++; return rng(); };
    const sys = new HappeningSystem();
    for (let k = 0; k < 400 * DAY; k++) { w.tick++; sys.update(w); }
    expect(draws).toBe(0);
    expect(w.happenings).toEqual([]);
  });

  it('on: a heatwave comes to a city that is big enough, then the city is left alone for a while', () => {
    expect(disasterKinds()).toContain(HEATWAVE);
    const w = landWorld(32);
    w.disasters = 'normal';
    everyDays.normal = 1;                               // every day, for the test
    w.stats.population = D.minPopulation - 1;
    w.tick = DAY;
    scheduleDisasters(w);
    expect(w.happenings).toEqual([]);                    // too small
    w.stats.population = D.minPopulation;
    scheduleDisasters(w);
    expect(w.happenings.map((h) => [h.kind, h.phase, h.level])).toEqual([[HEATWAVE, 'forecast', 'normal']]);
    expect(w.disasterNotBefore).toBe(w.tick + D.restDays.normal * DAY);
    w.happenings.length = 0;
    scheduleDisasters(w);
    expect(w.happenings).toEqual([]);                    // resting
    w.tick = w.disasterNotBefore;
    scheduleDisasters(w);
    expect(w.happenings.length).toBe(1);
  });

  it('never in the tutorial city', () => {
    const w = landWorld(32);
    w.disasters = 'harsh';
    everyDays.harsh = 1;
    w.stats.population = 1e6;
    w.tutorial = { step: 0 };
    w.tick = DAY;
    scheduleDisasters(w);
    expect(w.happenings).toEqual([]);
  });
});

describe('the heatwave', () => {
  const H = BALANCE.disasters.heatwave;
  /** A heatwave under way at `level`, its forecast skipped. */
  function heat(w: World, level: 'mild' | 'normal' | 'harsh' = 'normal'): Happening {
    const h = startHappening(w, HEATWAVE, level)!;
    h.phaseEnd = w.tick;
    w.tick++;
    stepHappenings(w);
    expect(h.phase).toBe('active');
    return h;
  }

  it('has a warning and a length within its ranges, by setting', () => {
    for (const level of ['mild', 'normal', 'harsh'] as const) {
      for (let seed = 0; seed < 20; seed++) {
        const w = landWorld(16);
        let s = seed * 7919 + 1;
        const h = startHappening(w, HEATWAVE, level, () => ((s = (s * 16807) % 2147483647) / 2147483647))!;
        const warning = (h.phaseEnd - h.phaseStart) / DAY, days = h.activeTicks / DAY;
        expect(warning).toBeGreaterThanOrEqual(H.warningDays[level][0]);
        expect(warning).toBeLessThanOrEqual(H.warningDays[level][1]);
        expect(days).toBeGreaterThanOrEqual(H.days[level][0]);
        expect(days).toBeLessThanOrEqual(H.days[level][1]);
      }
    }
    expect(Math.min(...Object.values(H.warningDays).flat())).toBeGreaterThanOrEqual(10);
    expect(Math.max(...Object.values(H.days).flat())).toBeLessThanOrEqual(30);
  });

  it('bends nothing until it is under way, and nothing after', () => {
    const w = landWorld(32);
    expect([heatDemandMult(w), heatFireMult(w), heatCrowdMult(w, BUILDING_LIDO)]).toEqual([1, 1, 1]);
    const h = startHappening(w, HEATWAVE, 'harsh')!;
    expect([heatDemandMult(w), heatFireMult(w), heatCrowdMult(w, BUILDING_LIDO)]).toEqual([1, 1, 1]);   // only forecast
    h.phaseEnd = w.tick; w.tick++; stepHappenings(w);
    expect(heatDemandMult(w)).toBe(H.demandMult.harsh);
    expect(heatFireMult(w)).toBe(H.fireMult.harsh);
    expect(heatCrowdMult(w, BUILDING_LIDO)).toBe(H.crowdMult);
    expect(heatCrowdMult(w, BUILDING_BEACH_PARK)).toBe(H.crowdMult);
    expect(heatCrowdMult(w, BUILDING_PARK)).toBe(1);
    w.tick = h.phaseEnd; stepHappenings(w);
    expect([heatDemandMult(w), heatFireMult(w)]).toEqual([1, 1]);
    const mild = landWorld(16);
    heat(mild, 'mild');
    expect(heatFireMult(mild)).toBe(1);                  // easier fires on Harsh only
    expect(H.demandMult.mild).toBeGreaterThanOrEqual(1.3);
    expect(H.demandMult.harsh).toBeLessThanOrEqual(1.5);
  });

  it('raises power and water demand, and the cached and from-scratch totals agree', () => {
    const w = landWorld(48);
    homes(w, 10, 10, 30, 30, 3);
    const systems = [new NetworkSystem(), new PowerSystem(), new WaterSystem()];
    const tick = (world: World, sys = systems) => { world.tick++; for (const s of sys) s.update(world); };
    tick(w);
    const before = { power: w.stats.powerDemand, water: w.stats.waterDemand };
    expect(before.power).toBeGreaterThan(0);
    heat(w, 'normal');
    tick(w);                                             // the systems' second tick: whatever they remember, they remember
    expect(w.stats.powerDemand).toBe(Math.round(before.power * H.demandMult.normal));
    expect(w.stats.waterDemand).toBe(Math.round(before.water * H.demandMult.normal));
    // The same city loaded afresh, with new systems: the same totals.
    const loaded = deserialize(serialize(w));
    expect(heatDemandMult(loaded)).toBe(H.demandMult.normal);
    tick(loaded, [new NetworkSystem(), new PowerSystem(), new WaterSystem()]);
    expect([loaded.stats.powerDemand, loaded.stats.waterDemand]).toEqual([w.stats.powerDemand, w.stats.waterDemand]);
    // And when it ends, the demand is back with no rebuild asked for.
    w.happenings.length = 0;
    tick(w);
    expect([w.stats.powerDemand, w.stats.waterDemand]).toEqual([before.power, before.water]);
  });

  it('homes near water or a park keep cool; the rest grow sicker each day', () => {
    const w = landWorld(48);
    homes(w, 4, 4, 5, 5);                                // by the water
    homes(w, 30, 30, 31, 31);                            // far from anything
    w.layers.terrain[w.grid.idx(2, 4)] = TERRAIN_WATER;
    w.grid.markDirty(2, 4);
    const cool = coolTiles(w);
    expect(cool[w.grid.idx(4, 4)]).toBe(1);
    expect(cool[w.grid.idx(2 + H.coolRadius, 4 + H.coolRadius)]).toBe(1);
    expect(cool[w.grid.idx(2 + H.coolRadius + 1, 4)]).toBe(0);
    expect(cool[w.grid.idx(30, 30)]).toBe(0);
    expect(coolShare(w)).toBe(0.5);
    const h = heat(w, 'normal');
    run(w, 3);
    expect(w.layers.sickness[w.grid.idx(30, 30)]).toBe(3 * H.sicknessPerDay.normal);
    expect(w.layers.sickness[w.grid.idx(4, 4)]).toBe(0);
    expect(h.data.extraSickness).toBe(4 * 3 * H.sicknessPerDay.normal);
    // A park among the far homes cools them (the player's answer).
    w.buildings.push({ kind: BUILDING_PARK, tx: 32, ty: 30 } as World['buildings'][number]);
    expect(coolShare(w)).toBe(1);
    const sick = w.layers.sickness[w.grid.idx(30, 30)];
    run(w, 2);
    expect(w.layers.sickness[w.grid.idx(30, 30)]).toBe(sick);
  });

  it('is scored on days short of power or water and on homes kept cool', () => {
    const play = (short: boolean, cool: boolean) => {
      const w = landWorld(48);
      w.budget.politicalCapital = 100;
      homes(w, 30, 30, 31, 31);
      if (cool) w.buildings.push({ kind: BUILDING_PARK, tx: 32, ty: 30 } as World['buildings'][number]);
      const h = heat(w, 'mild');
      if (short) { w.stats.powerDemand = 10; w.stats.powerSupply = 5; }
      expect(happeningCards(w)[0].targets.map((g) => g.key)).toEqual(['shortage', 'cool']);
      run(w, h.activeTicks / DAY);
      return { result: w.happeningResults[0], pc: w.budget.politicalCapital - 100 };
    };
    const good = play(false, true);
    expect(good.result.success).toBe(true);
    expect(good.result.lines).toEqual([{ key: 'shortage', value: 0, good: true }, { key: 'cool', value: 100, good: true }]);
    expect(good.pc).toBe(H.pc.good);
    const dark = play(true, true);
    expect(dark.result.success).toBe(false);
    expect(dark.result.lines[0].good).toBe(false);
    expect(dark.pc).toBe(H.pc.bad);
    const hot = play(false, false);
    expect(hot.result.success).toBe(false);
    expect(hot.result.lines[1]).toEqual({ key: 'cool', value: 0, good: false });
  });

  it('has its words', () => {
    const words = en.ui.happenings.heatwave;
    for (const k of ['name', 'forecastTitle', 'forecastMsg', 'startedTitle', 'startedMsg', 'wellTitle', 'wellMsg', 'badlyTitle', 'badlyMsg'] as const) expect(words[k]).toBeTruthy();
    expect(words.targets.shortage && words.targets.cool && words.score.shortage && words.score.cool).toBeTruthy();
  });
});

describe('disasters turned off (paused: the game without ?debug=true)', () => {
  const D = BALANCE.disasters as { enabled: boolean };
  const everyDays = BALANCE.disasters.everyDays as Record<string, number>;
  const every = { ...everyDays };
  afterEach(() => { D.enabled = true; Object.assign(everyDays, every); });

  it('a city saved on Normal plays as Off, and keeps its setting', () => {
    const w = landWorld(32);
    w.disasters = 'normal';
    everyDays.normal = 1;
    w.stats.population = 500_000;
    D.enabled = false;
    let draws = 0;
    const rng = w.rng;
    w.rng = () => { draws++; return rng(); };
    const sys = new HappeningSystem();
    for (let k = 0; k < 30 * DAY; k++) { w.tick++; sys.update(w); }
    expect(draws).toBe(0);
    expect(w.happenings).toEqual([]);
    expect(startHappening(w, HEATWAVE, 'normal')).toBeNull();
    expect(w.disasters).toBe('normal');
    expect(deserialize(serialize(w)).disasters).toBe('normal');
  });

  it('a heatwave in progress in a save stands still and unseen, and comes back when disasters do', () => {
    const w = landWorld(32);
    const h = startHappening(w, HEATWAVE, 'harsh')!;
    while (h.phase !== 'active') run(w, 1);
    expect(activeHappening(w, HEATWAVE)).toBe(h);
    expect(heatDemandMult(w)).toBeGreaterThan(1);
    D.enabled = false;
    const end = h.phaseEnd;
    expect(activeHappening(w, HEATWAVE)).toBeNull();
    expect(heatDemandMult(w)).toBe(1);
    expect(happeningCards(w)).toEqual([]);
    expect(happeningFlair(w)).toEqual([]);
    run(w, 400);
    expect(w.happenings).toEqual([h]);
    expect(h.phaseEnd).toBe(end);
    expect(recentResults(w)).toEqual([]);
    // An event that is not a disaster still runs.
    expect(startHappening(w, 'drill')).not.toBeNull();
    expect(happeningCards(w).map((c) => c.happening.kind)).toEqual(['drill']);
    D.enabled = true;
    expect(happeningCards(w).map((c) => c.happening.kind).sort()).toEqual(['drill', HEATWAVE].sort());
  });
});
