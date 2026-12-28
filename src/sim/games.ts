// The Herculean Games (EVENTS_DESIGN.md §3; rules docs/GAMES_DESIGN.md, 1–8 approved by the owner 2026-12-28).
// Debug only (BigEventDef.debugOnly) until the owner has played it. Built on sim/bigEvents.ts; numbers BALANCE.games.
//
//   Four sessions: the opening at the city's football stadium, swimming and gymnastics at the pool and the arena at
//   once, the same two bigger, the closing at the stadium. One `event` traffic market: the session's venues are its
//   doors (bigEvents' `doors`), each venue's gates its share of the places (`doorShares`).
//   Judged per venue (rule 4): its own streets' jam (jamRing tiles, gates as one tile), walkers lifting at most
//   walkLiftMax of it (rule 2), and its fill; residents stuck counted once, city-wide (the shared pass). A session's
//   jam is its venues' weighted by crowd, and every venue must reach the fill.
//   The result (rule 3): points over the sessions, gold at goldPoints, silver at silverPoints; one medal less per
//   venue missing at the start (rule 6), the village counting as one when it isn't ready. No stadium: called off.
//
// The building kinds are the engine's (constants.ts, gamesVenues.ts), through `GamesSites` so the balance runs can
// stand other buildings in for them.

import type { World } from './World';
import { BALANCE } from '../data/balance';
import { BUILDING_STADIUM, BUILDING_STADIUM_SMALL, BUILDING_AQUATICS, BUILDING_ARENA, BUILDING_VILLAGE, BUILDING_GAMES_MONUMENT } from './constants';
import { villageLacks, monumentMedal } from './gamesVenues';
import { joinsTheCity } from './countyFair';
import { trafficVolume, roadCapacity, setWalkVenues, setRetryReachUncongested, type WalkVenue } from './TrafficData';
import { eventSeats } from './eventDays';
import {
  registerBigEvent, bigEventDebug, bigSessionOn, venueOfKinds, ringOfKinds, tallyStuck, tallyWalk, tallyTrainsFull, MEDAL_POINTS,
  type BigEventDef, type BigEventState, type BigEventTarget, type SessionTally, type VenueTally, type Medal, type BigEventCause,
} from './bigEvents';

const G = BALANCE.games;
export type GamesVenue = 'stadium' | 'aquatics' | 'arena';
export const GAMES_VENUES: readonly GamesVenue[] = ['stadium', 'aquatics', 'arena'];

/** Where the Games' buildings are: each venue's building kinds, and the athletes' village. */
export interface GamesSites {
  kinds: Record<GamesVenue, readonly number[]>;
  /** What the village still needs (empty: ready), or null with no village built. */
  villageLacks: (world: World) => readonly string[] | null;
}

const REAL_SITES: GamesSites = {
  kinds: { stadium: [BUILDING_STADIUM, BUILDING_STADIUM_SMALL], aquatics: [BUILDING_AQUATICS], arena: [BUILDING_ARENA] },
  villageLacks,
};
let sites: GamesSites = REAL_SITES;
/** Stand other buildings in for the Games' (tests, balance runs). */
export function setGamesSites(s: GamesSites): void { sites = s; }
export function gamesSites(): GamesSites { return sites; }
export function resetGamesSites(): void { sites = REAL_SITES; }

/**
 * Whether the toolbar offers a Games building (debug only until the Games ship). The pool and the arena: from the
 * first bid on, and for good after (they stay public buildings). The village: while a Games is being prepared (each
 * Games needs a new one). The monument: once the city has a Games medal. Any of them that stands is listed too.
 */
export function gamesToolShown(world: World, kind: number): boolean {
  if (!bigEventDebug()) return false;
  if (world.buildings.some((b) => b.kind === kind)) return true;
  const e = world.bigEvent?.kind === 'games' ? world.bigEvent : null;
  if (kind === BUILDING_AQUATICS || kind === BUILDING_ARENA) return e !== null || world.bigEventLog.games !== undefined;
  if (kind === BUILDING_VILLAGE) return e?.phase === 'preparing';
  if (kind === BUILDING_GAMES_MONUMENT) return monumentMedal(world) !== null;
  return false;
}

/** A venue and its gates (null: not built, or no road reaches it). */
export function gamesVenue(world: World, v: GamesVenue): { tiles: number[]; gates: number[] } | null {
  const kinds = sites.kinds[v];
  if (kinds.length === 0) return null;
  const { venue, roads } = venueOfKinds(world, kinds);
  if (!venue || roads.length === 0) return null;
  return { tiles: world.buildingTilesAt(venue.tx, venue.ty), gates: roads };
}

const joinCache = new WeakMap<World, { key: string; by: Map<GamesVenue, boolean> }>();
/**
 * Whether a venue's roads join the city's main road network (the fair's rule, countyFair joinsTheCity). Not a target:
 * a venue on a road island can still fill by train (the rail city's stadium did, all walking in from its station), so
 * the card warns instead ("No road from the city reaches the arena"). True for a venue not built.
 */
export function venueJoinsCity(world: World, v: GamesVenue): boolean {
  const site = gamesVenue(world, v);
  if (!site) return true;
  const key = `${world.roadNetVersion}|${world.growthKey()}`;
  let c = joinCache.get(world);
  if (!c || c.key !== key) { c = { key, by: new Map() }; joinCache.set(world, c); }
  let j = c.by.get(v);
  if (j === undefined) { j = joinsTheCity(world, site.gates); c.by.set(v, j); }
  return j;
}

/** What the village still needs (road, power, water, sewage, police, fire, school, hospital), or null with none built. */
export function gamesVillageLacks(world: World): readonly string[] | null { return sites.villageLacks(world); }

/** Whether the village is ready (built, nothing lacking). */
export function villageReady(world: World): boolean {
  const lacks = sites.villageLacks(world);
  return lacks !== null && lacks.length === 0;
}

/** The places for the opening: `crowd` × the stadium's own seats for the city. */
export function gamesSeats(world: World): number {
  return Math.round(G.crowd * eventSeats(world));
}

/** Session k's venues that are standing and weren't missing at the start, with each one's share of the places. */
export function sessionVenues(world: World, k: number): { v: GamesVenue; share: number }[] {
  const s = G.sessions[k];
  if (!s) return [];
  const missing = world.bigEvent?.kind === 'games' ? world.bigEvent.missing ?? [] : [];
  const out: { v: GamesVenue; share: number }[] = [];
  s.venues.forEach((v, i) => { if (!missing.includes(v)) out.push({ v: v as GamesVenue, share: s.shares[i] }); });
  return out;
}

function currentSession(world: World): number { return world.bigEvent?.session ?? 0; }

function doors(world: World): number[] {
  const out: number[] = [];
  for (const { v } of sessionVenues(world, currentSession(world))) out.push(...(gamesVenue(world, v)?.gates ?? []));
  return out;
}

function doorShares(world: World, list: readonly number[]): number[] {
  const out: number[] = [];
  for (const { v, share } of sessionVenues(world, currentSession(world))) {
    const gates = gamesVenue(world, v)?.gates ?? [];
    for (let k = 0; k < gates.length; k++) out.push(share / gates.length);
  }
  return out.length === list.length ? out : list.map(() => 1 / Math.max(1, list.length));
}

/** A venue's gate may carry this many times its capacity before the crowd at the door counts (as bigEvents' GATE_SLACK). */
const GATE_SLACK = 2;

/** Each pass: every venue of the session's jam and fill. A venue that was there at the start and went: the session is bronze. */
function judgeVenues(world: World, tally: SessionTally): void {
  const t = world.traffic;
  if (!t) return;
  const k = currentSession(world), rc = world.layers.roadClass, vol = t.event.volume, field = t.event.field;
  const load = BALANCE.leisure.event.jam.load;
  const seats = Math.round(gamesSeats(world) * (G.sessions[k]?.size ?? 1));
  tally.venues ??= {};
  for (const { v, share } of sessionVenues(world, k)) {
    const site = gamesVenue(world, v);
    if (!site) { tally.lost = true; continue; }
    const ring = ringOfKinds(world, sites.kinds[v], G.jamRing);
    let crowd = 0, over = 0, gCrowd = 0, gOver = 0;
    for (const i of ring) {
      const c = vol[i];
      if (!(c > 0)) continue;
      const cap = roadCapacity(rc[i]);
      if (!(cap > 0)) continue;
      crowd += c; over += Math.min(c, Math.max(0, trafficVolume(t, i) - load * cap));
    }
    for (const i of site.gates) {
      const c = vol[i];
      if (!(c > 0)) continue;
      gCrowd += c; gOver += Math.min(c, Math.max(0, trafficVolume(t, i) - load * GATE_SLACK * roadCapacity(rc[i])));
    }
    const n = Math.max(1, site.gates.length);
    crowd += gCrowd / n; over += gOver / n;
    // Rule 2, per venue: the share of THIS venue's visitors who walked in from a station lifts at most walkLiftMax of
    // its jam (a station by the pool does nothing for the arena's streets).
    const walkAt = t.rail.eventWalkAt;
    let walked = 0, arrived = 0;
    for (const g of site.gates) { arrived += field.doorLoad[g]; if (walkAt) walked += walkAt[g]; }
    const walkLift = Math.min(G.walkLiftMax, arrived > 0 ? Math.min(1, walked / arrived) : 0);
    // Everyone at any of its gates, up to its places: train riders walking in arrive at the gate nearest the station,
    // over that gate's share, while its other gates have room (ENG3's runs: a pool with a new station read 74% full
    // gate by gate, 100% as a whole).
    const cap = seats * share;
    let came = 0;
    for (const g of site.gates) came += field.doorLoad[g];
    const served = Math.min(came, cap);
    const vt: VenueTally = (tally.venues[v] ??= { crowd: 0, jammed: 0, passes: 0, seats: cap, fillMax: 0 });
    vt.crowd += crowd;
    vt.jammed += over * (1 - walkLift);
    vt.rawJammed = (vt.rawJammed ?? 0) + over;
    vt.passes++;
    vt.walkSum = (vt.walkSum ?? 0) + (arrived > 0 ? Math.min(1, walked / arrived) : 0);
    vt.seats = cap;
    vt.fillMax = Math.max(vt.fillMax, cap > 0 ? served / cap : 1);
  }
}

/** A venue's jam (the share of its crowd's travel jammed, over the session) and fill (against those who wanted to come). */
export function venueStats(t: SessionTally): Partial<Record<GamesVenue, { jam: number; fill: number; walk: number; rawJam: number }>> {
  const out: Partial<Record<GamesVenue, { jam: number; fill: number; walk: number; rawJam: number }>> = {};
  const want = t.wanted > 0 && t.seats > 0 ? Math.min(1, t.wanted / t.seats) : 1;
  for (const [k, v] of Object.entries(t.venues ?? {})) {
    out[k as GamesVenue] = { jam: v.crowd > 0 ? v.jammed / v.crowd : 0, fill: Math.min(1, v.fillMax / Math.max(1e-9, want)), walk: v.passes > 0 ? (v.walkSum ?? 0) / v.passes : 0, rawJam: v.crowd > 0 ? (v.rawJammed ?? v.jammed) / v.crowd : 0 };
  }
  return out;
}

/** A session's jam: its venues' weighted by crowd. */
export function sessionJam(t: SessionTally): number {
  const vs = Object.values(t.venues ?? {});
  const crowd = vs.reduce((a, v) => a + v.crowd, 0);
  return crowd > 0 ? vs.reduce((a, v) => a + v.jammed, 0) / crowd : 0;
}

/** A session's fill: the worst venue's. */
export function sessionFill(t: SessionTally): number {
  const fills = Object.values(venueStats(t)).map((s) => s!.fill);
  return fills.length ? Math.min(...fills) : 1;
}

export function gamesSessionMedal(t: SessionTally): Medal {
  if (t.judged === 0 || t.lost || !t.venues || Object.keys(t.venues).length === 0) return 'bronze';
  const fill = sessionFill(t), stuck = tallyStuck(t), jam = sessionJam(t), m = G.medals;
  const meets = (g: { fill: number; stuck: number; jam: number }) => fill >= g.fill && stuck <= g.stuck && jam <= g.jam;
  return meets(m.gold) ? 'gold' : meets(m.silver) ? 'silver' : 'bronze';
}

/** The result: points over the sessions, then the best a city with `missing` venues can have (a medal less each). */
export function gamesResult(medals: readonly Medal[], missing: number): Medal {
  const pts = medals.reduce((s, m) => s + MEDAL_POINTS[m], 0);
  const earned = pts >= G.goldPoints ? 3 : pts >= G.silverPoints ? 2 : 1;
  const best = Math.max(1, 3 - missing);
  const p = Math.min(earned, best);
  return p >= 3 ? 'gold' : p >= 2 ? 'silver' : 'bronze';
}

/** What cost the most: residents stuck, full trains, or the streets by a venue. */
function causeOf(tallies: readonly SessionTally[]): BigEventCause {
  const mean = (f: (t: SessionTally) => number) => tallies.reduce((s, t) => s + f(t), 0) / Math.max(1, tallies.length);
  const stuck = mean(tallyStuck) / G.medals.silver.stuck, jam = mean(sessionJam) / G.medals.silver.jam;
  if (stuck > jam) return 'stuck';
  if (mean(tallyWalk) >= 0.25 && mean(tallyTrainsFull) >= 0.2) return 'trains';
  return 'gate';
}

/** The venue in the most trouble in a session (highest jam, or the lowest fill under the silver line), for the card. */
export function worstVenue(t: SessionTally): GamesVenue | null {
  let worst: GamesVenue | null = null, score = -1;
  for (const [v, s] of Object.entries(venueStats(t))) {
    const sc = Math.max(s!.jam / G.medals.silver.jam, s!.fill < G.medals.silver.fill ? 1 + (G.medals.silver.fill - s!.fill) : 0);
    if (sc > score) { score = sc; worst = v as GamesVenue; }
  }
  return worst;
}

/** The targets while preparing, in card order: each venue built with a road, and the village ready. */
function targets(world: World): BigEventTarget[] {
  const out: BigEventTarget[] = GAMES_VENUES.map((v) => ({ key: v, done: gamesVenue(world, v) !== null }));
  out.push({ key: 'village', done: villageReady(world) });   // what it lacks: gamesVillageLacks
  return out;
}

/** At the start: the pool, the arena and the village not ready are missing (the stadium's absence calls it off before this). */
function onStart(world: World, state: BigEventState): void {
  const missing: string[] = [];
  for (const v of GAMES_VENUES) if (v !== 'stadium' && gamesVenue(world, v) === null) missing.push(v);
  if (!villageReady(world)) missing.push('village');
  state.missing = missing;
}

export const GAMES_DEF: BigEventDef = {
  kind: 'games',
  debugOnly: true,
  minPopulation: G.minPopulation,
  bidMoney: (w) => Math.round(G.bidMoneyPerResident * w.stats.population),
  bidPcShare: G.bidPcShare,
  prepDays: G.prepDays,
  repeatDays: G.repeatDays,
  repeatPcMult: G.repeatPcMult,
  sessions: G.sessions.map((s) => ({ ticks: G.sessionTicks, ramp: G.ramp, drain: G.drain, size: s.size })),
  breakTicks: G.breakTicks,
  venueKinds: [],
  seats: gamesSeats,
  fanScale: G.fanScale,
  wantShare: G.wantShare,
  touristFans: G.touristFans,
  targets,
  medals: G.medals,
  jamRing: G.jamRing,
  rewards: G.rewards,
  boostDays: G.boostDays,
  liftRadius: G.liftRadius,
  doors,
  doorShares,
  onStart,
  judge: judgeVenues,
  medalOf: gamesSessionMedal,
  causeOf: (tallies) => causeOf(tallies),
  resultOf: (_w, e) => gamesResult(e.tallies.map((t) => t.medal ?? 'bronze'), e.missing?.length ?? 0),
};

registerBigEvent(GAMES_DEF);

// Visitors who come by train walk in from a station within leisure.event.walk.tiles, as at the stadium (which has it
// already). ONLY while a Games session uses the pool or the arena: a walk-in station can't be left by road by any of
// the event market's fans, so a pool standing near a station at any other time would turn away the fans of a stadium
// game, the fair or the marathon there (CITY-ONCALL's review of #1127). With both venues on, each station keeps its
// way out to the road (openExit): a station by the arena still lets off fans going on to the pool.
const NO_WALK: readonly WalkVenue[] = [];
setWalkVenues((world) => {
  const e = world.bigEvent;
  if (!e || e.kind !== 'games' || !bigSessionOn(world)) return NO_WALK;
  const on = sessionVenues(world, e.session).filter(({ v }) => v !== 'stadium');
  let out: WalkVenue[] | null = null;
  for (const { v } of on) {
    const site = gamesVenue(world, v);
    if (site) (out ??= []).push({ tiles: site.tiles, gates: site.gates, openExit: on.length > 1 });
  }
  return out ?? NO_WALK;
});

// Fans turned away at a full venue try the other on its uncongested time, as on their first try (finding 2 of the
// review: judged on jammed times against the reach, they were stranded and the farther venue stayed empty).
setRetryReachUncongested((world, market) => {
  const e = world.bigEvent;
  return market === 'event' && e?.kind === 'games' && bigSessionOn(world) && sessionVenues(world, e.session).length > 1;
});
