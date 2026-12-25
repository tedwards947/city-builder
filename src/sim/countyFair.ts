// The county fair (EVENTS_DESIGN.md §1; built on sim/bigEvents.ts, design note docs/EVENT_SYSTEM.md). DEBUG ONLY
// until the owner approves it: the offer and the bid are on the ?debug=true card.
//
//   Small and friendly: it teaches bidding, targets and crowds. At `minPopulation` residents the city may bid
//   (money: `bidMoneyMin`, or `bidMoneyPerResident` a resident if that is more; and `bidPcShare` of the PC cap),
//   then build a fairground (6×6, BUILDING_FAIRGROUND, a park between fairs) with a street or avenue beside it,
//   and open the fair when ready, within `prepDays`. A station within leisure.event.walk.tiles lets visitors walk
//   in, as at the stadium. Three busy days of `dayTicks` (100 s at 1×) with `breakTicks` between them.
//   Visitors: `seatsPerResident` of the population (at least `seatsMin`); homes send `fanScale` × the stadium's
//   fans a level. The medal pays PC, more visitor spending and a land value lift for `boostDays`; a repeat pays
//   half the PC, and the fairground can host again `repeatDays` after a fair ends.
//
// Numbers: first tuning on 19k–56k cities (Balance Lab, 2026-12-25; docs/EVENT_SYSTEM.md "County fair: first tuning").

import { registerBigEvent, bigEventVenue, bigEventDef, type BigEventDef } from './bigEvents';
import { BUILDING_FAIRGROUND, ZONE_R } from './constants';
import { DAYS_PER_YEAR } from './established';
import type { World } from './World';

export const COUNTY_FAIR = {
  minPopulation: 20_000,
  bidMoneyMin: 25_000,
  bidMoneyPerResident: 1.5,
  bidPcShare: 0.1,
  prepDays: DAYS_PER_YEAR,
  repeatDays: DAYS_PER_YEAR,
  repeatPcMult: 0.5,
  days: 3,
  dayTicks: 200,
  ramp: 40,
  drain: 40,
  breakTicks: 100,
  seatsMin: 400,
  /** At most this many places, whatever the city's size: what the streets round a 6×6 can take with good planning. */
  seatsMax: 600,
  /** About this many set out for each place (the rest stay home instead of filling the streets). */
  wantShare: 1.1,
  seatsPerResident: 0.02,   // Balance Lab 2026-12-25: at 3% a 55k city's fair stuck 8–9% of its residents; at 2% gold is reachable at 19k–49k with a good site
  fanScale: 1.5,
  touristFans: 60,
  boostDays: 120,
  liftRadius: 12,
};

const F = COUNTY_FAIR;

export const FAIR_DEF: BigEventDef = {
  kind: 'fair',
  minPopulation: F.minPopulation,
  bidMoney: (world) => Math.round(Math.max(F.bidMoneyMin, F.bidMoneyPerResident * world.stats.population)),
  bidPcShare: F.bidPcShare,
  prepDays: F.prepDays,
  repeatDays: F.repeatDays,
  repeatPcMult: F.repeatPcMult,
  sessions: Array.from({ length: F.days }, () => ({ ticks: F.dayTicks, ramp: F.ramp, drain: F.drain })),
  breakTicks: F.breakTicks,
  venueKinds: [BUILDING_FAIRGROUND],
  seats: (world) => Math.min(F.seatsMax, Math.max(F.seatsMin, Math.round(F.seatsPerResident * world.stats.population))),
  wantShare: F.wantShare,
  fanScale: F.fanScale,
  touristFans: F.touristFans,
  targets: (world: World) => {
    const { venue, roads } = bigEventVenue(world, FAIR_DEF);
    return [
      { key: 'fairground', done: venue !== null },
      { key: roads.length > 0 && !joinsTheCity(world, roads) ? 'roadJoin' : 'road', done: roads.length > 0 && joinsTheCity(world, roads) },
    ];
  },
  medals: { gold: { fill: 0.75, stuck: 0.005, jam: 0.15 }, silver: { fill: 0.5, stuck: 0.02, jam: 0.4 } },
  jamRing: 8,
  rewards: {
    gold: { pcShare: 0.3, spending: 1.5, lift: 20 },
    silver: { pcShare: 0.2, spending: 1.25, lift: 12 },
    bronze: { pcShare: 0.1, spending: 1.1, lift: 0 },
  },
  boostDays: F.boostDays,
  liftRadius: F.liftRadius,
};

const joinCache = new WeakMap<World, { edits: number; roads: readonly number[]; joined: boolean }>();

/**
 * Whether the fairground's roads join the city: one of them is on the road network that serves the most homes (the
 * network's pieces are NetworkSystem's roadNet). A fairground on a road of its own, or on a far hamlet's, does not.
 */
export function joinsTheCity(world: World, roads: readonly number[]): boolean {
  const c = joinCache.get(world);
  if (c && c.edits === world.grid.edits && c.roads === roads) return c.joined;
  const L = world.layers, net = L.roadNet, { width, height } = world.grid;
  const homes = new Map<number, number>();
  const { zoned, zonedCount } = world.index;
  for (let q = 0; q < zonedCount; q++) {
    const i = zoned[q];
    if (L.zone[i] !== ZONE_R || L.devLevel[i] === 0) continue;
    const x = i % width;
    for (const n of [x > 0 ? i - 1 : -1, x < width - 1 ? i + 1 : -1, i >= width ? i - width : -1, i < width * (height - 1) ? i + width : -1]) {
      if (n >= 0 && L.roadClass[n] !== 0 && net[n] !== 0) { homes.set(net[n], (homes.get(net[n]) ?? 0) + 1); break; }
    }
  }
  let best = 0, most = 0;
  for (const [id, n] of homes) if (n > most) { most = n; best = id; }
  const joined = most > 0 && roads.some((r) => net[r] === best);
  joinCache.set(world, { edits: world.grid.edits, roads, joined });
  return joined;
}

if (!bigEventDef('fair')) registerBigEvent(FAIR_DEF);
