// The county fair (EVENTS_DESIGN.md §1; built on sim/bigEvents.ts, design note docs/EVENT_SYSTEM.md). Live for
// everyone since 2026-12-25: the offer and the bid are on its card in the Requests panel (ui/FairCard.ts).
//
//   Small and friendly: it teaches bidding, targets and crowds. At `minPopulation` residents the city may bid
//   (money: `bidMoneyMin`, or `bidMoneyPerResident` a resident if that is more; and `bidPcShare` of the PC cap),
//   then build a fairground (6×6, BUILDING_FAIRGROUND, a park between fairs) with a street or avenue beside it,
//   and open the fair when ready, within `prepDays`. A station within leisure.event.walk.tiles lets visitors walk
//   in, as at the stadium. Three busy days of `dayTicks` (100 s at 1×) with `breakTicks` between them.
//   Visitors: day 1's places are the smaller of a gentle curve and `seatsShare` × the population (at least
//   `seatsMin`), × `daySizes`; homes send `fanScale` × the stadium's
//   fans a level. The medal pays PC, more visitor spending and a land value lift for `boostDays`; a repeat pays
//   half the PC, and the fairground can host again `repeatDays` after a fair ends.
//
// Numbers: first tuning on 19k–56k cities (Balance Lab, 2026-12-25; docs/EVENT_SYSTEM.md "County fair: first tuning").

import { registerBigEvent, bigEventVenue, bigEventDef, type BigEventDef } from './bigEvents';
import { BUILDING_FAIRGROUND, ZONE_R, TERRAIN_WATER } from './constants';
import { ownedMask } from './annex';
import { DAYS_PER_YEAR } from './established';
import { BALANCE } from '../data/balance';
import type { World } from './World';

export const COUNTY_FAIR = {
  minPopulation: 20_000,
  bidMoneyMin: 25_000,
  bidMoneyPerResident: 1.5,
  bidPcShare: 0.1,
  prepDays: 30,   // the owner, 2026-12-25 ("it should be 30 days"): 2 real minutes at 1×
  repeatDays: DAYS_PER_YEAR,
  repeatPcMult: 0.5,
  days: 3,
  dayTicks: 200,
  ramp: 40,
  drain: 40,
  breakTicks: 100,
  /**
   * Day 1's places: the smaller of seatsScale × population^seatsPower (engine on the owner's 235k city: gold holds at
   * about 1,200, silver from about 2,400; so day 1 ≈ 1,200 and day 3 ≈ 2,400 there) and `seatsShare` × the
   * population, at least `seatsMin`. Each day is `daySizes` × that: comfortable, then a visible jam, then the day
   * that costs the medal unless the breaks were used to fix it.
   *
   * The share (the owner, 2026-12-26: "make the crowd commensurate with the size of city") is the curve's places a
   * resident at 235k, so cities from there up are unchanged; below, the crowd is in proportion to the city: about
   * 110 at 21k, 250 at 50k, 640 at 126k (the curve alone gave 300, 480 and 830). On rail-free 21k–32k cities the
   * curve's crowd was bronze at every site, widened or not (Balance Lab, 2026-12-26); this one gives silver at a site
   * with roads on two sides or with the streets round it widened, and still bronze at a careless one.
   */
  seatsMin: 50,
  seatsScale: 0.81,
  seatsPower: 0.59,
  seatsShare: 0.81 * Math.pow(235_000, 0.59 - 1),
  /** Day 1's places by the curve alone (the rule before 2026-12-26), for a fair bid before then (BigEventState.crowdRule). */
  seatsMinBefore: 300,
  /**
   * Rule 2 (DRAFT for the owner, 2026-12-29: "its way too intense lol... it's a county fair"): past `crowdKnee`
   * residents the places grow as (population / crowdKnee)^crowdPower, not in proportion. About 430 on day 1 at 184k
   * (the rule before: 964), 368 at 126k (643); unchanged up to 50k. On the owner's 184k, the rail city and a 126k city
   * (Balance Lab): gold at a decent site; bronze or silver at a careless one, where one new street in lifts it a medal.
   */
  crowdKnee: 50_000,
  crowdPower: 0.4,
  /** Each day's size × day 1: a gentle rise (rule 2); a fair bid before it keeps `daySizesBefore`. */
  daySizes: [1, 1.25, 1.5],
  daySizesBefore: [1, 1.5, 2],
  /** About this many set out for each place (the rest stay home instead of filling the streets). */
  wantShare: 1.1,
  /** The most a home sends, × the stadium's fans a level (a small city's fair may come in under its places). */
  fanScale: 3,
  touristFans: 60,
  boostDays: 120,
  liftRadius: 12,
};

const F = COUNTY_FAIR;

/** The crowd rule a fair is bid under now (BigEventState.crowdRule): 2, the knee. */
export const FAIR_CROWD_RULE = 2;

/**
 * Day 1's places for a city of `pop` under crowd `rule` (BigEventState.crowdRule; a fair keeps the rule it was bid
 * with): 2, in proportion to the city up to the curve and crowdKnee residents, then growing as (pop / crowdKnee)^
 * crowdPower; 1, in proportion up to the curve (2026-12-26); 0, the curve alone (a fair bid before that, which has
 * no crowdRule).
 */
export function fairSeats(pop: number, rule: number = FAIR_CROWD_RULE): number {
  const p = Math.max(0, pop), curve = (q: number) => F.seatsScale * Math.pow(q, F.seatsPower);
  if (rule < 1) return Math.max(F.seatsMinBefore, Math.round(curve(p)));
  const share = (q: number) => Math.min(curve(q), F.seatsShare * q);
  if (rule < 2 || p <= F.crowdKnee) return Math.max(F.seatsMin, Math.round(share(p)));
  return Math.max(F.seatsMin, Math.round(share(F.crowdKnee) * Math.pow(p / F.crowdKnee, F.crowdPower)));
}

/** The crowd rule the fair under way or being prepared was bid with (0: one bid before any rule); the rule now when none is. */
function ruleOf(world: World): number {
  const e = world.bigEvent;
  return e?.kind === 'fair' && e.phase !== 'done' ? e.crowdRule ?? 0 : FAIR_CROWD_RULE;
}

export const FAIR_DEF: BigEventDef = {
  kind: 'fair',
  minPopulation: F.minPopulation,
  bidMoney: (world) => Math.round(Math.max(F.bidMoneyMin, F.bidMoneyPerResident * world.stats.population)),
  bidPcShare: F.bidPcShare,
  prepDays: F.prepDays,
  repeatDays: F.repeatDays,
  repeatPcMult: F.repeatPcMult,
  sessions: Array.from({ length: F.days }, (_, k) => ({ ticks: F.dayTicks, ramp: F.ramp, drain: F.drain, size: F.daySizes[k] ?? 1 })),
  sessionSize: (world, k) => (ruleOf(world) >= 2 ? F.daySizes : F.daySizesBefore)[k] ?? 1,
  breakTicks: F.breakTicks,
  venueKinds: [BUILDING_FAIRGROUND],
  seats: (world) => fairSeats(world.stats.population, ruleOf(world)),
  onBid: (_world, state) => { state.crowdRule = FAIR_CROWD_RULE; return true; },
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
  medals: { gold: { fill: 0.75, stuck: 0.005, jam: 0.2 }, silver: { fill: 0.5, stuck: 0.02, jam: 0.4 } },
  jamRing: 8,
  rewards: {
    // `lasting`: for good, from the best medal (owner 2026-12-26): political capital earned a day (the passive gain)
    // × pc, and a small land value lift within `radius` tiles of the fairground while it stands. ENG3's runs: a land
    // lift alone changed no growth and almost no income, so the PC is the prize and the lift a visible extra.
    gold: { pcShare: 0.3, spending: 1.5, lift: 20, lasting: { spending: 1, pc: 1.06, lift: 15, radius: 16 } },
    silver: { pcShare: 0.2, spending: 1.25, lift: 12, lasting: { spending: 1, pc: 1.04, lift: 10, radius: 16 } },
    bronze: { pcShare: 0.1, spending: 1.1, lift: 0, lasting: { spending: 1, pc: 1.02, lift: 5, radius: 16 } },
  },
  boostDays: F.boostDays,
  liftRadius: F.liftRadius,
};

// Kept per road network (World.roadNetVersion: exact, a tick after a road edit) and per World.growthKey (which
// network has the most homes changes as homes grow: looked at again within GROWTH_REFRESH_TICKS).
const joinCache = new WeakMap<World, { net: number; growth: number; roads: readonly number[]; joined: boolean }>();

/**
 * Whether the fairground's roads join the city: one of them is on the road network that serves the most homes (the
 * network's pieces are NetworkSystem's roadNet). A fairground on a road of its own, or on a far hamlet's, does not.
 */
export function joinsTheCity(world: World, roads: readonly number[]): boolean {
  const c = joinCache.get(world);
  if (c && c.net === world.roadNetVersion && c.growth === world.growthKey() && c.roads === roads) return c.joined;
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
  joinCache.set(world, { net: world.roadNetVersion, growth: world.growthKey(), roads, joined });
  return joined;
}

if (!bigEventDef('fair')) registerBigEvent(FAIR_DEF);

// A scan of the whole map. Kept per World.growthKey (roads, buildings, track, freeways and water at once; a lot
// growing on the last open spot, or emptying, within GROWTH_REFRESH_TICKS) and per plot bought (the annex's version).
const siteCache = new WeakMap<World, { growth: number; annex: number; free: boolean }>();

/**
 * Whether the city has an open spot for a fairground: a 6×6 of owned land with no road, building, rail, freeway or
 * water on it, beside a road. (Zoned lots count as open only while empty.) The card says so before a bid when there
 * is none, so nobody pays for a fair they can't place (engine: the owner's 235k city had just one).
 */
export function fairSiteOpen(world: World): boolean {
  const c = siteCache.get(world);
  const annex = world.annex?.version ?? -1;
  if (c && c.growth === world.growthKey() && c.annex === annex) return c.free;
  const { width: W, height: H } = world.grid, L = world.layers, owned = ownedMask(world);
  // Open tiles, then a summed-area table: a 6×6 is open when its sum is 36.
  const S = new Int32Array((W + 1) * (H + 1));
  for (let y = 0; y < H; y++) {
    let row = 0;
    for (let x = 0; x < W; x++) {
      const i = y * W + x;
      const open = L.roadClass[i] === 0 && L.building[i] === 0 && L.rail[i] === 0 && L.freeway[i] === 0 && L.terrain[i] !== TERRAIN_WATER
        && L.devLevel[i] === 0 && L.lot[i] === 0 && (owned === null || owned[i] === 1);
      row += open ? 1 : 0;
      S[(y + 1) * (W + 1) + x + 1] = S[y * (W + 1) + x + 1] + row;
    }
  }
  const sum = (x0: number, y0: number, x1: number, y1: number) => S[y1 * (W + 1) + x1] - S[y0 * (W + 1) + x1] - S[y1 * (W + 1) + x0] + S[y0 * (W + 1) + x0];
  let free = false;
  for (let y = 0; y + 6 <= H && !free; y++) for (let x = 0; x + 6 <= W && !free; x++) {
    if (sum(x, y, x + 6, y + 6) !== 36) continue;
    for (let k = 0; k < 6 && !free; k++) {
      for (const [xx, yy] of [[x + k, y - 1], [x + k, y + 6], [x - 1, y + k], [x + 6, y + k]]) {
        if (xx >= 0 && yy >= 0 && xx < W && yy < H && L.roadClass[yy * W + xx] !== 0) { free = true; break; }
      }
    }
  }
  siteCache.set(world, { growth: world.growthKey(), annex, free });
  return free;
}

// Kept per World.growthKey: the fairground at once, the homes round it within GROWTH_REFRESH_TICKS.
const reachCache = new WeakMap<World, { growth: number; share: number }>();

/**
 * The share of residents who live within the crowd's reach of the fairground, roughly: by road distance (from their
 * home to its nearest tile, in tiles) no more than the event market's reach at avenue speed. Visitors further than
 * that set out but never arrive in time (the 250k lab city: 625 of 1,979 in). 1 with no fairground or no homes.
 */
export function fairReachShare(world: World): number {
  const c = reachCache.get(world);
  if (c && c.growth === world.growthKey()) return c.share;
  const venue = world.buildings.find((b) => b.kind === BUILDING_FAIRGROUND);
  let share = 1;
  if (venue) {
    const { width: W } = world.grid, L = world.layers, pop = BALANCE.growth.popPerLevel;
    const tiles = world.buildingTilesAt(venue.tx, venue.ty);
    let x0 = Infinity, y0 = Infinity, x1 = -1, y1 = -1;
    for (const i of tiles) { const x = i % W, y = (i - x) / W; x0 = Math.min(x0, x); x1 = Math.max(x1, x); y0 = Math.min(y0, y); y1 = Math.max(y1, y); }
    const reach = BALANCE.leisure.event.reach * (BALANCE.roadClasses[2]?.speedMult ?? 1);
    let all = 0, near = 0;
    const { zoned, zonedCount } = world.index;
    for (let q = 0; q < zonedCount; q++) {
      const i = zoned[q];
      if (L.zone[i] !== ZONE_R || L.devLevel[i] === 0) continue;
      const x = i % W, y = (i - x) / W, p = pop[L.devLevel[i]] ?? 0;
      all += p;
      if (Math.max(x0 - x, 0, x - x1) + Math.max(y0 - y, 0, y - y1) <= reach) near += p;
    }
    if (all > 0) share = near / all;
  }
  reachCache.set(world, { growth: world.growthKey(), share });
  return share;
}

/** Below this share of residents within reach, the card warns that the fairground is too far for most of the crowd. */
export const FAIR_REACH_WARN = 0.6;
