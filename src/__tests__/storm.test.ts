// The storm (sim/storm.ts): rain slows the roads, wind knocks out a power plant, Harsh damages buildings.

import './pcOffBaseline';
import { describe, it, expect } from 'vitest';
import type { World } from '../sim/World';
import { BALANCE } from '../data/balance';
import { BUILDING_POWER_PLANT, BUILDING_LARGE_POWER_PLANT } from '../sim/constants';
import { startHappening, stepHappenings, happeningCards, happeningFlair, disasterKinds, type Happening, type DisasterLevel } from '../sim/happenings';
import { STORM, stormRoadSlow, stormPowerLoss, stormPlantDown, lostTripShare } from '../sim/storm';
import { NetworkSystem } from '../sim/systems/NetworkSystem';
import { PowerSystem } from '../sim/systems/PowerSystem';
import { TransitSystem } from '../sim/systems/TransitSystem';
import { PlaceBuildingCommand } from '../commands/PlaceBuildingCommand';
import { BulldozeCommand } from '../commands/BulldozeCommand';
import { serialize, deserialize } from '../persistence/Serializer';
import { en } from '../i18n/locales/en';
import { buildLivingCity } from './fixtures/testCity';
import { landWorld, homes } from './pcTestWorld';

const DAY = BALANCE.ticksPerDay;
const S = BALANCE.disasters.storm;

/** A storm under way at `level`, its forecast skipped; the wind's rolls come from `rolls` (then 0.5). */
function storm(w: World, level: Exclude<DisasterLevel, 'off'> = 'normal', rolls: number[] = []): Happening {
  const h = startHappening(w, STORM, level)!;
  const rng = w.rng;
  w.rng = () => (rolls.length ? rolls.shift()! : 0.5);
  h.phaseEnd = w.tick;
  w.tick++;
  stepHappenings(w);
  w.rng = rng;
  expect(h.phase).toBe('active');
  return h;
}

/** A street with a small plant at (5, 9) and a large one (3×3) at (11, 7), and some homes. */
function grid(): World {
  const w = landWorld(48);
  w.budget.money = 1e9;
  for (let x = 2; x <= 30; x++) w.setRoad(x, 10, 1);
  if (!new PlaceBuildingCommand(5, 9, BUILDING_POWER_PLANT).execute(w)) throw new Error('small plant');
  if (!new PlaceBuildingCommand(11, 7, BUILDING_LARGE_POWER_PLANT).execute(w)) throw new Error('large plant: ' + w.placeBlocker(11, 7, BUILDING_LARGE_POWER_PLANT));
  homes(w, 16, 11, 28, 11, 2);
  return w;
}
const power = (w: World): number => { w.tick++; new NetworkSystem().update(w); new PowerSystem().update(w); return w.stats.powerSupply; };

describe('the storm', () => {
  it('is a disaster with a warning and a length in its ranges', () => {
    expect(disasterKinds()).toContain(STORM);
    for (const level of ['mild', 'normal', 'harsh'] as const) {
      for (let seed = 1; seed < 15; seed++) {
        const w = landWorld(16);
        let s = seed * 104729;
        const h = startHappening(w, STORM, level, () => ((s = (s * 16807) % 2147483647) / 2147483647))!;
        const warning = (h.phaseEnd - h.phaseStart) / DAY, days = h.activeTicks / DAY;
        expect(warning).toBeGreaterThanOrEqual(S.warningDays[level][0]);
        expect(warning).toBeLessThanOrEqual(S.warningDays[level][1]);
        expect(days).toBeGreaterThanOrEqual(S.days[level][0]);
        expect(days).toBeLessThanOrEqual(S.days[level][1]);
      }
    }
  });

  it('the wind knocks out one plant, a bigger one more likely, and its output is off the supply while it is out', () => {
    const both = BALANCE.power.plantOutput + BALANCE.power.largePlantOutput;
    const w = grid();
    expect(power(w)).toBe(both);
    startHappening(w, STORM, 'normal');
    expect(power(w)).toBe(both);                         // only forecast
    w.happenings.length = 0;

    // A roll just under the small plant's share of the output picks it; anything above picks the large one.
    const share = BALANCE.power.plantOutput / both;
    const small = grid(), large = grid();
    const news: number[] = [];
    small.events.on('stormPlantDown', (p) => news.push((p as { tx: number }).tx));
    storm(small, 'normal', [share * 0.99]);
    storm(large, 'normal', [share * 1.01]);
    expect(stormPlantDown(small)).toBe(small.grid.idx(5, 9));
    expect(news).toEqual([5]);
    expect(stormPowerLoss(small)).toBe(BALANCE.power.plantOutput);
    expect(stormPowerLoss(large)).toBe(BALANCE.power.largePlantOutput);
    expect(power(small)).toBe(BALANCE.power.largePlantOutput);
    expect(power(large)).toBe(BALANCE.power.plantOutput);
    expect(happeningFlair(small)[0].data.plant).toBe(small.grid.idx(5, 9));   // for graphics: where it is

    // It comes back before the storm ends, or when the outage is over.
    const h = small.happenings[0];
    expect(h.data.outageEnd).toBeLessThanOrEqual(h.phaseEnd);
    expect((h.data.outageEnd - h.phaseStart) / DAY).toBeGreaterThanOrEqual(S.outageDays.normal[0]);
    small.tick = h.data.outageEnd;
    expect(stormPlantDown(small)).toBe(-1);
    expect(power(small)).toBe(both);

    // Bulldoze the plant that is out and the loss goes with it (build another: it works).
    expect(new BulldozeCommand(11, 8).execute(large)).toBe(true);
    expect(stormPowerLoss(large)).toBe(0);
    expect(power(large)).toBe(BALANCE.power.plantOutput);
  });

  it('a city with no plant loses none, and a saved storm keeps its plant out after a load', () => {
    const none = landWorld(32);
    storm(none);
    expect(stormPlantDown(none)).toBe(-1);
    expect(stormPowerLoss(none)).toBe(0);
    const w = grid();
    storm(w, 'normal', [0]);
    const loaded = deserialize(serialize(w));
    expect(stormPlantDown(loaded)).toBe(stormPlantDown(w));
    expect(stormPowerLoss(loaded)).toBe(BALANCE.power.plantOutput);
  });

  it('on Harsh damages some buildings: they drop a level', () => {
    const w = landWorld(48);
    homes(w, 4, 4, 20, 12, 3);
    const levels = () => w.layers.devLevel.reduce((sum, v) => sum + v, 0);
    const before = levels();
    let said = 0;
    w.events.on('stormDamage', (p) => { said = (p as { n: number }).n; });
    const h = storm(w, 'harsh');
    expect(before - levels()).toBe(S.damageLots.harsh);
    expect(said).toBe(S.damageLots.harsh);
    expect(h.data.damaged).toBe(S.damageLots.harsh);
    const mild = landWorld(48);
    homes(mild, 4, 4, 20, 12, 3);
    const was = mild.layers.devLevel.reduce((sum, v) => sum + v, 0);
    storm(mild, 'normal');
    expect(mild.layers.devLevel.reduce((sum, v) => sum + v, 0)).toBe(was);
  });

  it('rain slows every road: travel times are longer while it is on, and back after', { timeout: 60_000 }, () => {
    const { world } = buildLivingCity();
    const transit = new TransitSystem();
    const far = () => { transit.recompute(world); const d = world.traffic!.shopping.field.dist; let most = 0; for (let i = 0; i < world.layers.roadClass.length; i++) if (world.layers.roadClass[i] && d[i] < Infinity && d[i] > most) most = d[i]; return most; };
    expect(stormRoadSlow(world)).toBe(1);
    const dry = far();
    expect(dry).toBeGreaterThan(0);
    storm(world, 'harsh');
    expect(stormRoadSlow(world)).toBe(S.roadSlow.harsh);
    const wet = far();
    expect(wet).toBeGreaterThan(dry * 1.2);
    world.happenings.length = 0;
    expect(Math.abs(far() - dry)).toBeLessThan(dry * 0.01);   // dry again (to within what the rounds settle to)
  });

  it('is scored on days short of power and on trips that could not be made', () => {
    const play = (short: boolean, lost: number) => {
      const w = landWorld(32);
      w.budget.politicalCapital = 100;
      w.traffic = { shopping: { field: { demand: 100, stranded: lost } }, jobs: { field: { demand: 100, stranded: lost } } } as unknown as World['traffic'];
      expect(lostTripShare(w)).toBeCloseTo(lost / 100, 9);
      const h = storm(w, 'mild');
      if (short) { w.stats.powerDemand = 10; w.stats.powerSupply = 5; }
      expect(happeningCards(w)[0].targets.map((g) => [g.key, g.met])).toEqual([['shortage', true], ['trips', lost <= S.okLostTrips * 100]]);
      for (let k = 0; k < h.activeTicks; k++) { w.tick++; stepHappenings(w); }
      return { result: w.happeningResults[0], pc: w.budget.politicalCapital - 100 };
    };
    const good = play(false, 5);
    expect(good.result.success).toBe(true);
    expect(good.result.lines).toEqual([{ key: 'shortage', value: 0, good: true }, { key: 'trips', value: 5, good: true }]);
    expect(good.pc).toBe(S.pc.good);
    expect(play(true, 5).result.success).toBe(false);
    const jammed = play(false, 40);
    expect(jammed.result.lines[1]).toEqual({ key: 'trips', value: 40, good: false });
    expect(jammed.pc).toBe(S.pc.bad);
    expect(lostTripShare(landWorld(16))).toBe(0);        // no traffic pass yet
  });

  it('has its words', () => {
    const words = en.ui.happenings.storm;
    for (const k of ['name', 'forecastTitle', 'forecastMsg', 'startedTitle', 'startedMsg', 'wellTitle', 'wellMsg', 'badlyTitle', 'badlyMsg', 'plantDownTitle', 'plantDownMsg', 'damageMsg'] as const) expect(words[k]).toBeTruthy();
    expect(words.targets.shortage && words.targets.trips && words.score.shortage && words.score.trips).toBeTruthy();
  });
});
