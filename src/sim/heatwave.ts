// The heatwave (DISASTERS_DESIGN.md "The four", 1): a pressure disaster, with nothing destroyed. A kind of
// happening (sim/happenings.ts), with its numbers in BALANCE.disasters.heatwave.
//
//   forecast   a warning of 10–20 game days: time to add power, water, parks.
//   active     for 15–30 days:
//              - the city wants more power and water (heatDemandMult, read by PowerSystem and WaterSystem on
//                their demand totals; exactly 1 otherwise);
//              - homes that are not COOL (within coolRadius tiles of water or a park) grow sicker each day;
//              - the beach park and the lido have more room and draw more people (heatCrowdMult, read by
//                sim/leisureTraffic.ts);
//              - on Harsh, fires start more easily (heatFireMult, read by FireSystem).
//   the score  days the city was short of power or water, and the share of homes that kept cool: both within
//              their marks is "went well" (political capital won), otherwise "went badly" (some lost).
//
// What the player can do about it is ordinary building: plants and pumps before it arrives, parks among the
// homes. Everything is derived from the city except the running counts in the happening's `data`, which are
// saved with it.

import type { World } from './World';
import { BALANCE } from '../data/balance';
import { ZONE_R, TERRAIN_WATER, BUILDING_PARK, BUILDING_BEACH_PARK, BUILDING_LIDO } from './constants';
import { levelWeight } from './lots';
import { footprintTiles } from './buildingShapes';
import { countsAsPark } from './leisure';
import { registerHappening, activeHappening, type DisasterLevel, type Happening } from './happenings';

export const HEATWAVE = 'heatwave';
type Hit = Exclude<DisasterLevel, 'off'>;
const H = () => BALANCE.disasters.heatwave;
const hit = (h: Happening): Hit => (h.level === 'off' ? 'mild' : h.level);

/** What the city's demand for power and for water is multiplied by: above 1 during a heatwave, exactly 1 otherwise. */
export function heatDemandMult(world: World): number {
  const h = activeHappening(world, HEATWAVE);
  return h ? Math.max(1, H().demandMult[hit(h)]) : 1;
}

/** What the chance of a fire starting is multiplied by (above 1 in a Harsh heatwave only). */
export function heatFireMult(world: World): number {
  const h = activeHappening(world, HEATWAVE);
  return h ? Math.max(0, H().fireMult[hit(h)]) : 1;
}

/** What a leisure building's room and trips are multiplied by: the beach park and the lido crowd in a heatwave. */
export function heatCrowdMult(world: World, kind: number): number {
  if (kind !== BUILDING_BEACH_PARK && kind !== BUILDING_LIDO) return 1;
  return activeHappening(world, HEATWAVE) ? Math.max(1, H().crowdMult) : 1;
}

const masks = new WeakMap<World, { edits: number; buildings: number; radius: number; mask: Uint8Array }>();

/**
 * Which tiles keep cool: 1 within coolRadius tiles (the larger of the two axis distances) of water or of a park
 * (the 1×1 park and every leisure kind that counts as one). Remembered until the map changes.
 */
export function coolTiles(world: World): Uint8Array {
  const radius = Math.max(0, Math.round(H().coolRadius));
  const c = masks.get(world);
  if (c && c.edits === world.grid.edits && c.buildings === world.buildings.length && c.radius === radius) return c.mask;
  const { width, height } = world.grid;
  const n = width * height;
  const src = new Uint8Array(n);
  const terrain = world.layers.terrain;
  for (let i = 0; i < n; i++) if (terrain[i] === TERRAIN_WATER) src[i] = 1;
  for (const b of world.buildings) {
    if (b.kind !== BUILDING_PARK && !countsAsPark(b.kind)) continue;
    for (const i of footprintTiles(width, height, b.tx, b.ty, b.kind, b.rot ?? 0) ?? []) src[i] = 1;
  }
  // Spread along rows, then along columns: a square of `radius` round every source.
  const rowwise = new Uint8Array(n), mask = new Uint8Array(n);
  for (let y = 0; y < height; y++) {
    let last = -Infinity;
    for (let x = 0; x < width; x++) { if (src[y * width + x]) last = x; if (x - last <= radius) rowwise[y * width + x] = 1; }
    last = Infinity;
    for (let x = width - 1; x >= 0; x--) { if (src[y * width + x]) last = x; if (last - x <= radius) rowwise[y * width + x] = 1; }
  }
  for (let x = 0; x < width; x++) {
    let last = -Infinity;
    for (let y = 0; y < height; y++) { if (rowwise[y * width + x]) last = y; if (y - last <= radius) mask[y * width + x] = 1; }
    last = Infinity;
    for (let y = height - 1; y >= 0; y--) { if (rowwise[y * width + x]) last = y; if (last - y <= radius) mask[y * width + x] = 1; }
  }
  masks.set(world, { edits: world.grid.edits, buildings: world.buildings.length, radius, mask });
  return mask;
}

/** Call `fn(i, levels)` for every home tile with people in it. */
function eachHome(world: World, fn: (i: number, levels: number) => void): void {
  const { zone, devLevel, abandoned } = world.layers;
  const { zoned, zonedCount } = world.index;
  for (let k = 0; k < zonedCount; k++) {
    const i = zoned[k];
    if (zone[i] === ZONE_R && devLevel[i] > 0 && abandoned[i] === 0) fn(i, levelWeight(devLevel[i]));
  }
}

/** The share of the city's homes (by their levels) that keep cool, 0–1. 1 for a city with no homes. */
export function coolShare(world: World): number {
  const cool = coolTiles(world);
  let all = 0, kept = 0;
  eachHome(world, (i, levels) => { all += levels; if (cool[i]) kept += levels; });
  return all > 0 ? kept / all : 1;
}

const between = (range: readonly [number, number], rng: () => number): number => {
  const lo = Math.min(range[0], range[1]), hi = Math.max(range[0], range[1]);
  return lo + Math.min(hi - lo, Math.floor(rng() * (hi - lo + 1)));
};

registerHappening({
  kind: HEATWAVE,
  disaster: true,
  begin(_world, level, rng) {
    const at: Hit = level === 'off' ? 'mild' : level;
    return { forecastDays: between(H().warningDays[at], rng), activeDays: between(H().days[at], rng), data: { days: 0, shortageDays: 0, coolSum: 0, extraSickness: 0 } };
  },
  day(world, h) {
    const d = h.data;
    d.days = (d.days ?? 0) + 1;
    const s = world.stats;
    if (s.powerDemand > s.powerSupply || s.waterDemand > s.waterSupply) d.shortageDays = (d.shortageDays ?? 0) + 1;
    d.coolSum = (d.coolSum ?? 0) + coolShare(world);
    // Homes that are not cool grow sicker.
    const add = Math.max(0, H().sicknessPerDay[hit(h)]);
    if (add > 0) {
      const cool = coolTiles(world), sickness = world.layers.sickness;
      let added = 0;
      eachHome(world, (i) => {
        if (cool[i]) return;
        const next = Math.min(255, sickness[i] + add);
        added += next - sickness[i];
        sickness[i] = next;
      });
      d.extraSickness = (d.extraSickness ?? 0) + added;
    }
  },
  targets(world, h) {
    const short = h.data.shortageDays ?? 0, cool = Math.round(coolShare(world) * 100);
    return [
      { key: 'shortage', value: short, goal: H().okShortageDays, met: short <= H().okShortageDays },
      { key: 'cool', value: cool, goal: Math.round(H().okCoolShare * 100), met: cool >= Math.round(H().okCoolShare * 100) },
    ];
  },
  score(world, h) {
    const days = h.data.days ?? 0, short = h.data.shortageDays ?? 0;
    const cool = Math.round((days > 0 ? (h.data.coolSum ?? 0) / days : coolShare(world)) * 100);
    const okShort = short <= H().okShortageDays, okCool = cool >= Math.round(H().okCoolShare * 100);
    const success = okShort && okCool;
    return { success, lines: [{ key: 'shortage', value: short, good: okShort }, { key: 'cool', value: cool, good: okCool }], pc: success ? H().pc.good : H().pc.bad };
  },
});
