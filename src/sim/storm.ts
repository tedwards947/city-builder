// The storm (DISASTERS_DESIGN.md "The four", 3): rain and wind. A kind of happening (sim/happenings.ts), with
// its numbers in BALANCE.disasters.storm.
//
//   forecast   a warning of 6–14 game days.
//   active     for 6–12 days:
//              - RAIN slows every road: travel times are multiplied (stormRoadSlow, read by TransitSystem), so
//                far trips fall outside what people will travel and are not made. A compact city with short
//                trips, and transit, lose fewest.
//              - WIND knocks out one power plant when the storm arrives, for some of its days: picked at
//                random, a bigger plant more likely. Its output is taken off the city's supply
//                (stormPowerLoss, read by PowerSystem on the total, so no coverage is worked out again). Spare
//                capacity, and several plants rather than one, ride it out. Bulldoze it and build another and
//                the loss is gone.
//              - on Harsh, some buildings are damaged: they drop a level, and grow back.
//   the score  days short of power, and the share of shopping and work trips that could not be made
//              (averaged over its days): both within their marks is "went well".
//
// The running counts and the knocked-out plant are in the happening's `data`, saved with it.

import type { World } from './World';
import { BALANCE } from '../data/balance';
import { BUILDING_POWER_PLANT, BUILDING_LARGE_POWER_PLANT } from './constants';
import { capstoneOutputs } from './capstones';
import { registerHappening, activeHappening, type DisasterLevel, type Happening } from './happenings';

export const STORM = 'storm';
type Hit = Exclude<DisasterLevel, 'off'>;
const S = () => BALANCE.disasters.storm;
const hit = (h: Happening): Hit => (h.level === 'off' ? 'mild' : h.level);
const DAY = (): number => BALANCE.ticksPerDay;

/** What every road's travel time is multiplied by: above 1 in a storm's rain, exactly 1 otherwise. */
export function stormRoadSlow(world: World): number {
  const h = activeHappening(world, STORM);
  return h ? Math.max(1, S().roadSlow[hit(h)]) : 1;
}

/** Each kind of power plant and what it supplies. */
function plantOutputs(): Record<number, number> {
  return { [BUILDING_POWER_PLANT]: BALANCE.power.plantOutput, [BUILDING_LARGE_POWER_PLANT]: BALANCE.power.largePlantOutput, ...capstoneOutputs('power') };
}

/** The power plant the storm has knocked out, while it is out: its anchor tile, or -1. */
export function stormPlantDown(world: World): number {
  const h = activeHappening(world, STORM);
  if (!h || !(h.data.plant >= 0) || world.tick >= (h.data.outageEnd ?? 0)) return -1;
  return h.data.plant;
}

/** Power supply the city has lost to the storm: the output of the plant it knocked out, while that plant stands and is out. 0 otherwise. */
export function stormPowerLoss(world: World): number {
  const at = stormPlantDown(world);
  if (at < 0) return 0;
  const width = world.grid.width, outputs = plantOutputs();
  for (const b of world.buildings) {
    if (b.ty * width + b.tx !== at) continue;
    const out = outputs[b.kind];
    return out !== undefined && world.buildingAccessRoads(b.tx, b.ty).length > 0 ? out : 0;
  }
  return 0;
}

/** The share of shopping and work trips that cannot be made (no way there within what people will travel), 0–1, from the last traffic pass. */
export function lostTripShare(world: World): number {
  const t = world.traffic;
  if (!t) return 0;
  let wanted = 0, lost = 0;
  for (const key of ['shopping', 'jobs'] as const) { wanted += t[key].field.demand; lost += t[key].field.stranded; }
  return wanted > 0 ? Math.min(1, Math.max(0, lost / wanted)) : 0;
}

const between = (range: readonly [number, number], rng: () => number): number => {
  const lo = Math.min(range[0], range[1]), hi = Math.max(range[0], range[1]);
  return lo + Math.min(hi - lo, Math.floor(rng() * (hi - lo + 1)));
};

/** The wind: one working power plant, a bigger one more likely. Its anchor tile, or -1 with none. */
function pickPlant(world: World, rng: () => number): number {
  const outputs = plantOutputs(), width = world.grid.width;
  const plants: { at: number; out: number }[] = [];
  let total = 0;
  for (const b of world.buildings) {
    const out = outputs[b.kind];
    if (!(out > 0) || world.buildingAccessRoads(b.tx, b.ty).length === 0) continue;
    plants.push({ at: b.ty * width + b.tx, out });
    total += out;
  }
  if (plants.length === 0) return -1;
  let roll = rng() * total;
  for (const p of plants) { roll -= p.out; if (roll < 0) return p.at; }
  return plants[plants.length - 1].at;
}

/** Harsh: `count` plain lots of level 2 or more drop a level. Returns how many did. */
function damageLots(world: World, count: number, rng: () => number): number {
  if (!(count > 0)) return 0;
  const { devLevel, lot, abandoned } = world.layers;
  const { zoned, zonedCount } = world.index;
  const able: number[] = [];
  for (let k = 0; k < zonedCount; k++) { const i = zoned[k]; if (lot[i] === 0 && abandoned[i] === 0 && (devLevel[i] === 2 || devLevel[i] === 3)) able.push(i); }
  const width = world.grid.width;
  let done = 0;
  while (done < count && able.length > 0) {
    const k = Math.min(able.length - 1, Math.floor(rng() * able.length));
    const i = able[k];
    able[k] = able[able.length - 1];
    able.pop();
    devLevel[i]--;
    world.grid.markDirty(i % width, (i - (i % width)) / width);
    done++;
  }
  return done;
}

registerHappening({
  kind: STORM,
  disaster: true,
  begin(_world, level, rng) {
    const at: Hit = level === 'off' ? 'mild' : level;
    return { forecastDays: between(S().warningDays[at], rng), activeDays: between(S().days[at], rng), data: { days: 0, shortageDays: 0, lostSum: 0, plant: -1, outageEnd: 0, damaged: 0 } };
  },
  start(world, h) {
    const at = hit(h), rng = world.rng;
    const plant = pickPlant(world, rng);
    if (plant >= 0) {
      const days = Math.min(Math.round(h.activeTicks / DAY()), between(S().outageDays[at], rng));
      h.data.plant = plant;
      h.data.outageEnd = world.tick + days * DAY();
      const width = world.grid.width;
      world.events.emit('stormPlantDown', { tx: plant % width, ty: (plant - (plant % width)) / width, days });
    }
    const damaged = damageLots(world, S().damageLots[at], rng);
    h.data.damaged = damaged;
    if (damaged > 0) world.events.emit('stormDamage', { n: damaged });
  },
  day(world, h) {
    const d = h.data;
    d.days = (d.days ?? 0) + 1;
    if (world.stats.powerDemand > world.stats.powerSupply) d.shortageDays = (d.shortageDays ?? 0) + 1;
    d.lostSum = (d.lostSum ?? 0) + lostTripShare(world);
  },
  targets(world, h) {
    const short = h.data.shortageDays ?? 0, lost = Math.round(lostTripShare(world) * 100), ok = Math.round(S().okLostTrips * 100);
    return [
      { key: 'shortage', value: short, goal: S().okShortageDays, met: short <= S().okShortageDays },
      { key: 'trips', value: lost, goal: ok, met: lost <= ok },
    ];
  },
  score(world, h) {
    const days = h.data.days ?? 0, short = h.data.shortageDays ?? 0;
    const lost = Math.round((days > 0 ? (h.data.lostSum ?? 0) / days : lostTripShare(world)) * 100);
    const okShort = short <= S().okShortageDays, okLost = lost <= Math.round(S().okLostTrips * 100);
    const success = okShort && okLost;
    return { success, lines: [{ key: 'shortage', value: short, good: okShort }, { key: 'trips', value: lost, good: okLost }], pc: success ? S().pc.good : S().pc.bad };
  },
});
