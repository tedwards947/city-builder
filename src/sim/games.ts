// The Herculean Games (EVENTS_DESIGN.md §3; rules docs/GAMES_DESIGN.md, 1–8 approved by the owner 2026-12-28).
// Debug only (BigEventDef.debugOnly) until the owner has played it. Built on sim/bigEvents.ts; numbers BALANCE.games.
//
//   Seven sessions (BALANCE.games.sessions, the owner 2026-12-28): the opening at the city's football stadium,
//   swimming at the pool, athletics at the stadium and gymnastics at the arena at once, diving, volleyball, finals
//   night at all three, the closing. The later session at a venue has the bigger crowd there, so a fix made in a break
//   is tested by the next use. One `event` traffic market: the session's venues are its doors (bigEvents' `doors`),
//   each venue's gates its share of the places (`doorShares`).
//   Judged per venue (rule 4): its own streets' jam (jamRing tiles, gates as one tile), walkers lifting at most
//   walkLiftMax of it (rule 2), and its fill; residents stuck counted once, city-wide (the shared pass). A session's
//   jam is its venues' weighted by crowd, and every venue must reach the fill.
//   All or nothing (rule 6, the owner 2026-12-28): the Games open only with the stadium, the pool, the arena and
//   the village all standing and ready; anything not ready at the deadline calls them off (no sessions, no medal,
//   the bid kept, `calledOffDays` before the next bid). gamesReadiness gives the card what each still lacks.
//   The result (rule 3): points over the sessions × each one's weight (finals night 2), gold at goldPoints, silver
//   at silverPoints; a medal less if the village stops being ready once they run (a venue lost then empties its part).
//   In a break (rule 5) the player may move the next two-venue session's tickets, up to splitMax to one venue, where it
//   can win something (splitBlocker). Not with three venues: finals night is won by building beforehand.
//   Held from the start to the end (rule 7): the three venues, their gates and the village. The pool and the arena
//   take no everyday visitors while they host a session. Stranding the crowd (cutting the roads it comes by) costs
//   the fill: more stranded than when the venues were last used counts as seats left empty.
//
// The building kinds are the engine's (constants.ts, gamesVenues.ts), through `GamesSites` so the balance runs can
// stand other buildings in for them.

import type { World } from './World';
import { BALANCE } from '../data/balance';
import { ZONE_R, BUILDING_STADIUM, BUILDING_STADIUM_SMALL, BUILDING_AQUATICS, BUILDING_ARENA, BUILDING_VILLAGE, BUILDING_GAMES_MONUMENT } from './constants';
import { villageLacks, monumentMedal } from './gamesVenues';
import { joinsTheCity } from './countyFair';
import { packTimes, unpackTimes } from './marathon';
import { trafficVolume, roadCapacity, railLoad, setWalkVenues, setRetryReachUncongested, onTrafficRound, type WalkVenue } from './TrafficData';
import { setAttractionClosed } from './leisureTraffic';
import { hasPlatforms, platformLevel, shapeRoles, stationPlatform } from './buildingShapes';
import { gamesVillage, openVillage, villageNeeds } from './gamesVenues';
import { fillRoadNetworks } from './roadNets';
import { eventSeats } from './eventDays';
import {
  registerBigEvent, bigEventDebug, bigSessionOn, sessionIntensity, venueOfKinds, ringOfKinds, tallyStuck, tallyWalk, tallyTrainsFull, MEDAL_POINTS,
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

/** Session k's key (BALANCE.games.sessions: 'opening', 'swimming', … 'closing'), for its name; '' past the end. */
export function sessionKey(k: number, e?: { programme?: number; tallies: readonly unknown[] } | null): string {
  if (e && e.programme !== G.programme && e.tallies.length === OLD_SESSIONS.length) return OLD_SESSIONS[k] ?? '';
  return G.sessions[k]?.key ?? '';
}
/** The four-session debug Games before programme 2: a save finished under it keeps its own session names. */
const OLD_SESSIONS = ['opening', 'swimming', 'finals', 'closing'] as const;

/** Session k's venues as the programme lists them (standing or not). */
export function programmeVenues(k: number): readonly GamesVenue[] { return (G.sessions[k]?.venues ?? []) as GamesVenue[]; }

/** The two venues of session k when it has exactly two (a split moves tickets between them), else null. */
export function splitPair(k: number): [GamesVenue, GamesVenue] | null {
  const v = programmeVenues(k);
  return v.length === 2 ? [v[0], v[1]] : null;
}

/** Session k's venues that are standing and weren't missing at the start, with each one's share of the places. */
export function sessionVenues(world: World, k: number): { v: GamesVenue; share: number }[] {
  const s = G.sessions[k];
  if (!s) return [];
  const e = world.bigEvent?.kind === 'games' ? world.bigEvent : null;
  const missing = e?.missing ?? [];
  const out: { v: GamesVenue; share: number }[] = [];
  s.venues.forEach((v, i) => { if (!missing.includes(v)) out.push({ v: v as GamesVenue, share: s.shares[i] }); });
  // The player's split (both venues there): the first venue's share, the second the rest. A venue alone keeps its own share.
  const split = e?.split?.[k], pair = splitPair(k);
  if (split !== undefined && pair && out.length === 2) for (const o of out) o.share = o.v === pair[0] ? split : 1 - split;
  return out;
}

/** The shares of session k's venues (the next session when left out): the player's split, or the programme's. */
export function gamesSplit(world: World, k = world.bigEvent?.session ?? 1): Partial<Record<GamesVenue, number>> {
  const e = world.bigEvent?.kind === 'games' ? world.bigEvent : null;
  const s = G.sessions[k], out: Partial<Record<GamesVenue, number>> = {};
  if (!s) return out;
  s.venues.forEach((v, i) => { out[v as GamesVenue] = s.shares[i]; });
  const pair = splitPair(k), split = e?.split?.[k];
  if (pair && split !== undefined) { out[pair[0]] = split; out[pair[1]] = 1 - split; }
  return out;
}

/** Why the player can't move tickets now (null: they can). */
export type SplitBlocker = 'notBreak' | 'venueGone' | 'shareStreets' | 'evenlyPlaced';

/**
 * The share of the smaller of two venues' street rings (jamRing) that is in both: 0 apart, 1 when one ring lies inside
 * the other. 0 with either not standing.
 */
export function venuesSharedStreets(world: World, p: GamesVenue = 'aquatics', q: GamesVenue = 'arena'): number {
  if (!gamesVenue(world, p) || !gamesVenue(world, q)) return 0;
  const a = ringOfKinds(world, sites.kinds[p], G.jamRing), b = ringOfKinds(world, sites.kinds[q], G.jamRing);
  if (a.length === 0 || b.length === 0) return 0;
  const inA = new Set(a);
  let both = 0;
  for (const i of b) if (inA.has(i)) both++;
  return both / Math.min(a.length, b.length);
}

/**
 * Whether where session k's two venues stand lets a split win anything, and if not why. Not when they share at least
 * splitShared of their streets: venues that close judge their jam on largely the same streets and cars, so moving
 * tickets between them can't lower either's (ENG3's runs: 8 tiles apart both read 61% at every split; 12 apart,
 * 80/20 away from the pool took its jam from 5% to 22%). And only when exactly one has a station within walking
 * distance (stationNear): equally placed venues won no medal in 12 runs, so there it could only make the jam worse;
 * with the pool by a station and the arena without, 65/35 or 80/20 to the pool turned silver into gold.
 */
function splitPlacement(world: World, k: number): Exclude<SplitBlocker, 'notBreak'> | null {
  const pair = splitPair(k);
  if (!pair) return 'venueGone';
  const [a, b] = pair;
  if (!gamesVenue(world, a) || !gamesVenue(world, b)) return 'venueGone';
  if (venuesSharedStreets(world, a, b) >= G.splitShared) return 'shareStreets';
  if (stationNear(world, a) === stationNear(world, b)) return 'evenlyPlaced';
  return null;
}

/** Whether the player may move tickets now, and if not why: only in the break before a two-venue session, and where it can win something (splitPlacement). */
export function splitBlocker(world: World): SplitBlocker | null {
  const e = world.bigEvent;
  if (!e || e.kind !== 'games' || e.phase !== 'running') return 'notBreak';
  const k = e.session, t = e.tallies[k];
  if (!t || t.start >= 0 || !splitPair(k)) return 'notBreak';
  return splitPlacement(world, k);
}

/** For the card: the venue to move tickets toward (the one with the station) while the split is offered; null otherwise. */
export function splitToward(world: World): GamesVenue | null {
  if (splitBlocker(world) !== null) return null;
  const [a, b] = splitPair(world.bigEvent!.session)!;
  return stationNear(world, a) ? a : b;
}

/** Whether the player may move tickets now (splitBlocker says why not). */
export function canSplit(world: World): boolean { return splitBlocker(world) === null; }

/**
 * Rule 5: in a break, send `share` of the next session's tickets to `to` (the other venue gets the rest), kept to
 * 1 − splitMax … splitMax. False (nothing changed) outside such a break.
 */
export function setGamesSplit(world: World, to: GamesVenue, share: number): boolean {
  if (!canSplit(world) || !Number.isFinite(share)) return false;
  const e = world.bigEvent!, pair = splitPair(e.session)!, lo = 1 - G.splitMax, hi = G.splitMax;
  if (!pair.includes(to)) return false;
  const s = Math.max(lo, Math.min(hi, share));
  (e.split ??= {})[e.session] = to === pair[0] ? s : 1 - s;
  return true;
}

function currentSession(world: World): number { return world.bigEvent?.session ?? 0; }

function doors(world: World): number[] {
  const out: number[] = [];
  for (const { v } of sessionVenues(world, currentSession(world))) out.push(...(gamesVenue(world, v)?.gates ?? []));
  return out;
}

function doorShares(world: World, list: readonly number[]): number[] {
  const out: number[] = [];
  const walkAt = world.traffic?.rail.eventWalkAt, seats = gamesSeats(world) * (G.sessions[currentSession(world)]?.size ?? 1);
  for (const { v, share } of sessionVenues(world, currentSession(world))) {
    const site = gamesVenue(world, v), gates = site?.gates ?? [];
    const open = site ? reachedGates(world, site) : new Set<number>(), drive = drivenGates(world, gates);
    // A gate only walkers reach holds what its walkers used last pass, with room to spare (WALK_ROOM, at least
    // WALK_FLOOR of an equal share); the rest go to the gates drivers reach. Before any traffic pass, or with no gate
    // driven to, equal shares.
    const even = share / Math.max(1, open.size), cap = new Map<number, number>();
    let walkOnly = 0;
    if (walkAt && seats > 0 && drive.size > 0) {
      for (const g of open) if (!drive.has(g)) { const c = Math.max(WALK_FLOOR * even, WALK_ROOM * walkAt[g] / seats); cap.set(g, c); walkOnly += c; }
      // Never more than the venue's share between them (the drivers keep at least a tenth).
      const most = 0.9 * share;
      if (walkOnly > most) { for (const [g, c] of cap) cap.set(g, c * most / walkOnly); walkOnly = most; }
    }
    const perDrive = cap.size > 0 ? (share - walkOnly) / drive.size : even;
    for (const g of gates) out.push(!open.has(g) ? 0 : cap.has(g) ? cap.get(g)! : perDrive);
  }
  return out.length === list.length ? out : list.map(() => 1 / Math.max(1, list.length));
}

/**
 * A gate only walkers reach holds this many times the walkers it had on the last pass (doorShares), and at least
 * WALK_FLOOR of an equal share, so walkers always find some room and it grows with them pass by pass.
 */
const WALK_ROOM = 1.1, WALK_FLOOR = 0.25;

/** The gates of `gates` on a piece of road some home drives from (reachedGates' drivers). */
function drivenGates(world: World, gates: readonly number[]): Set<number> {
  const { piece } = roadPieces(world), c = gateCache(world);
  return new Set(gates.filter((g) => c.pieces.has(piece[g])));
}

const homePieceCache = new WeakMap<World, { key: string; pieces: Set<number>; stations: number[] }>();
/**
 * The gates of `gates` that hold a venue's places: those people reach. By car, on a piece of road some home drives
 * from; on foot, within walking distance of a station (leisure.event.walk.tiles, as TransitSystem links the walk in). A
 * gate on a stub joined to nothing kept an equal share nobody could use (the owner's 235k: 13 avenue tiles round the
 * arena, four of them on a row that met the rest only corner to corner, took its fill from 87–100% to 71–74%); and a
 * station's walkers whose walk reaches only such a row must still find room there (leaving them out took a test town
 * from 39% walking in to none). All of them where none is reached (a venue on a road island, filled by train).
 */
export function reachedGates(world: World, site: { tiles: readonly number[]; gates: readonly number[] }): Set<number> {
  const { piece } = roadPieces(world), c = gateCache(world), { gates } = site;
  const onFoot = walkedGates(world, site, c.stations);
  const open = new Set(gates.filter((g) => c.pieces.has(piece[g]) || onFoot.has(g)));
  return open.size > 0 ? open : new Set(gates);
}

/** The road pieces some home drives from, and the stations' anchors; kept per layout, growth and rail. */
function gateCache(world: World): { pieces: Set<number>; stations: number[] } {
  const key = `${world.layoutKey}|${world.growthKey()}|${world.railVersion}`, W = world.grid.width;
  let c = homePieceCache.get(world);
  if (!c || c.key !== key) {
    const { piece } = roadPieces(world), pieces = new Set<number>();
    eachHome(world, (i) => { const p = homePiece(world, piece, i); if (p > 0) pieces.add(p); });
    const stations = world.buildings.filter((b) => hasPlatforms(b.kind) || stationPlatform(b.kind, 0).length > 0).map((b) => b.ty * W + b.tx);
    c = { key, pieces, stations };
    homePieceCache.set(world, c);
  }
  return c;
}

/**
 * The gates walkers from a station come in at: as TransitSystem links the walk in, a station within walk.tiles of the
 * venue's tiles walks to its walk.gates nearest gates (CITY-ONCALL's review of #1162: counting every gate within reach
 * of a station gave one that no walker reaches a share of the places).
 */
function walkedGates(world: World, site: { tiles: readonly number[]; gates: readonly number[] }, stations: readonly number[]): Set<number> {
  const W = world.grid.width, walk = BALANCE.leisure.event.walk, out = new Set<number>();
  for (const s of stations) {
    const sx = s % W, sy = (s - sx) / W;
    let d = Infinity;
    for (const t of site.tiles) { const tx = t % W, ty = (t - tx) / W; d = Math.min(d, Math.abs(tx - sx) + Math.abs(ty - sy)); }
    if (!(d <= walk.tiles)) continue;
    const away = (g: number): number => Math.abs(g % W - sx) + Math.abs(((g / W) | 0) - sy);
    for (const g of [...site.gates].sort((a, b) => away(a) - away(b) || a - b).slice(0, Math.max(1, walk.gates))) out.add(g);
  }
  return out;
}

/**
 * Each gate's handicap: its venue's `head` this session (0 for a session at one venue). With several venues the crowd
 * would all go to the nearest first, and a venue few homes have nearest stood short however well the player served it
 * (finals night: on golden-1 the pool filled 66%, an arena 19%). The heads move a little each pass (steerShares) so each
 * venue draws its own share of the crowd; an empty one is then the fault of roads or stations the player can change.
 */
function doorHandicaps(world: World, list: readonly number[]): number[] {
  const k = currentSession(world), venues = sessionVenues(world, k), tally = world.bigEvent?.tallies[k];
  if (venues.length < 2 || !tally?.venues) return list.map(() => 0);
  const out: number[] = [];
  for (const { v } of venues) {
    const gates = gamesVenue(world, v)?.gates ?? [], h = tally.venues[v]?.head ?? 0;
    for (let g = 0; g < gates.length; g++) out.push(h);
  }
  return out.length === list.length ? out : list.map(() => 0);
}

/**
 * After a judged pass of a session at several venues: each venue's share of the crowd against its share of the places.
 * One under steerFull of the session's own fill comes a step nearer for the crowd (its handicap down), one over it by as
 * much a step further (up, to steerMax). The least is kept at 0, so the way to the best-placed venue is as before.
 */
function steerShares(tally: SessionTally, fills: Partial<Record<GamesVenue, { came: number; cap: number }>>): void {
  const vs = Object.entries(fills) as [GamesVenue, { came: number; cap: number }][];
  if (vs.length < 2 || !tally.venues) return;
  const came = vs.reduce((a, [, x]) => a + Math.min(x.came, x.cap), 0), cap = vs.reduce((a, [, x]) => a + x.cap, 0);
  if (!(cap > 0) || !(came > 0)) return;
  const avg = came / cap;
  for (const [v, x] of vs) {
    const t = tally.venues[v], r = x.cap > 0 ? Math.min(x.came, x.cap) / x.cap / avg : 1;
    if (!t) continue;
    const step = r < G.steerFull ? -G.steerStep : r > 2 - G.steerFull || x.came > x.cap * 1.001 ? G.steerStep : 0;
    t.head = Math.max(0, Math.min(G.steerMax, (t.head ?? 0) + step));
  }
  const least = Math.min(...vs.map(([v]) => tally.venues![v]?.head ?? 0));
  if (least > 0) for (const [v] of vs) { const t = tally.venues[v]; if (t) t.head = (t.head ?? 0) - least; }
}

/** A venue's gate may carry this many times its capacity before the crowd at the door counts (as bigEvents' GATE_SLACK). */
const GATE_SLACK = 2;

/** Each pass: every venue of the session's jam and fill. A venue that was there at the start and went: the session is bronze. */
// Traffic rounds finished, per world: a session is judged only once a round has run wholly inside it (the first
// round after the start began in the break, with no crowd and the pool's and arena's stations not yet walk-in).
const rounds = new WeakMap<World, number>();
onTrafficRound((world) => { rounds.set(world, (rounds.get(world) ?? 0) + 1); });
/** Rounds since the session started (a load starts the count again: the first round after it is not judged either). */
function roundsInto(world: World, tally: SessionTally): number {
  const now = rounds.get(world) ?? 0;
  if (tally.roundsAt === undefined || tally.roundsAt > now) tally.roundsAt = now;
  return now - tally.roundsAt;
}

function judgeVenues(world: World, tally: SessionTally): void {
  const t = world.traffic;
  if (!t) return;
  if (roundsInto(world, tally) < 2) return;
  tally.gamesPasses = (tally.gamesPasses ?? 0) + 1;
  const k = currentSession(world), rc = world.layers.roadClass, vol = t.event.volume, field = t.event.field;
  const load = BALANCE.leisure.event.jam.load;
  const seats = Math.round(gamesSeats(world) * (G.sessions[k]?.size ?? 1));
  tally.venues ??= {};
  const wantNow = field.demand + field.stranded;
  tally.unreachSum = (tally.unreachSum ?? 0) + (wantNow > 0 ? (field.unreached ?? 0) / wantNow : 0);
  if (tally.unreachBase === undefined) {
    let j = k - 1;
    while (j >= 0 && G.sessions[j].venues.join() !== G.sessions[k].venues.join()) j--;
    const before = j >= 0 ? world.bigEvent!.tallies[j] : undefined, bn = before?.gamesPasses ?? 0;
    tally.unreachBase = before && bn > 0 ? (before.unreachSum ?? 0) / bn : -1;
  }
  const e = world.bigEvent!;
  if (e.bidHomes) {
    // Residents the player has cut off from the main road network since the bid are residents stuck (the medal's own
    // measure, far stricter than a fill): CITY-ONCALL's one cut tile, after the start, kept 40 homes from the
    // stadium's side and turned B B B B into B S S B by emptying the streets.
    const off = cutOffShare(world);
    tally.cutSum = (tally.cutSum ?? 0) + off;
    tally.stuckSum += off * tally.pop;   // the stuck share (stuckSum ÷ passes ÷ pop) goes up by the share cut off
  }
  const full = sessionIntensity(world) >= 0.999;
  const fills: Partial<Record<GamesVenue, { came: number; cap: number }>> = {};
  for (const { v, share } of sessionVenues(world, k)) {
    const site = gamesVenue(world, v);
    if (!site) { tally.lost = true; continue; }
    const ring = ringOfKinds(world, sites.kinds[v], G.jamRing);
    // `city`: the part of `over` the everyday traffic alone puts over capacity (for the result's words only).
    let crowd = 0, over = 0, city = 0, gCrowd = 0, gOver = 0, gCity = 0;
    for (const i of ring) {
      const c = vol[i];
      if (!(c > 0)) continue;
      const cap = roadCapacity(rc[i]);
      if (!(cap > 0)) continue;
      const all = trafficVolume(t, i);
      crowd += c; over += Math.min(c, Math.max(0, all - load * cap)); city += Math.min(c, Math.max(0, all - c - load * cap));
    }
    for (const i of site.gates) {
      const c = vol[i];
      if (!(c > 0)) continue;
      const all = trafficVolume(t, i), L = load * GATE_SLACK * roadCapacity(rc[i]);
      gCrowd += c; gOver += Math.min(c, Math.max(0, all - L)); gCity += Math.min(c, Math.max(0, all - c - L));
    }
    const n = Math.max(1, site.gates.length);
    crowd += gCrowd / n; over += gOver / n; city += gCity / n;
    // Rule 2, per venue: the share of THIS venue's visitors who walked in from a station lifts at most walkLiftMax of
    // its jam (a station by the pool does nothing for the arena's streets). The session's mean share, as the jam is
    // the session's (its car volumes are averaged over passes): the crowd swings between train and car from pass to
    // pass (the owner's 184k: 0, 320, 0, 330 walked in at the pool), and capping each pass cut the good ones while the
    // empty ones counted as 0.
    const walkAt = t.rail.eventWalkAt;
    let walked = 0, arrived = 0;
    for (const g of site.gates) { arrived += field.doorLoad[g]; if (walkAt) walked += walkAt[g]; }
    // Everyone at any of its gates, up to its places: train riders walking in arrive at the gate nearest the station,
    // over that gate's share, while its other gates have room (ENG3's runs: a pool with a new station read 74% full
    // gate by gate, 100% as a whole).
    const cap = seats * share;
    let came = 0;
    for (const g of site.gates) came += field.doorLoad[g];
    const served = Math.min(came, cap);
    const vt: VenueTally = (tally.venues[v] ??= { crowd: 0, jammed: 0, passes: 0, seats: cap, fillMax: 0 });
    // A session started before the mean was kept goes on pass by pass (its rawJammed may miss its first passes).
    if (vt.passes === 0) vt.walkMean = true;
    vt.crowd += crowd;
    vt.rawJammed = (vt.rawJammed ?? 0) + over;
    // Only from a session's first pass: a tally saved mid-session before this was kept stays without it (the plain jam line).
    if (vt.cityJammed !== undefined || vt.passes === 0) vt.cityJammed = (vt.cityJammed ?? 0) + city;
    const walkShare = arrived > 0 ? Math.min(1, walked / arrived) : 0;
    vt.passes++;
    vt.walkSum = (vt.walkSum ?? 0) + walkShare;
    vt.jammed = vt.walkMean ? liftedJam(vt.rawJammed, vt.walkSum, vt.passes) : vt.jammed + over * (1 - Math.min(G.walkLiftMax, walkShare));
    // The trains: the busiest line through a station the crowd walks in from (its platform's load against capacity).
    const lines = venueLineLoad(world, site.gates);
    if (lines !== null) { vt.linePasses = (vt.linePasses ?? 0) + 1; if (lines >= 1) vt.lineFull = (vt.lineFull ?? 0) + 1; }
    vt.seats = cap;
    vt.fillMax = Math.max(vt.fillMax, cap > 0 ? served / cap : 1);
    fills[v] = { came, cap };
    if (full) { vt.fillSum = (vt.fillSum ?? 0) + (cap > 0 ? served / cap : 1); vt.fillPasses = (vt.fillPasses ?? 0) + 1; }
  }
  steerShares(tally, fills);
}

/** A venue's jammed crowd after rule 2: `raw` (summed over the passes) less the lift of the mean walk share, at most walkLiftMax. */
export function liftedJam(raw: number, walkSum: number, passes: number): number {
  return passes > 0 ? raw * (1 - Math.min(G.walkLiftMax, walkSum / passes)) : raw;
}

/**
 * The load (riders against capacity) of the busiest line through a station within walking distance of `gates` (the
 * walk as TransitSystem links it), at its platform; null with no such station or no traffic yet. Over 1, the trains
 * to the venue are full, and the rest of its crowd drives.
 */
function venueLineLoad(world: World, gates: readonly number[]): number | null {
  const t = world.traffic;
  if (!t || gates.length === 0) return null;
  const W = world.grid.width, walk = BALANCE.leisure.event.walk.tiles, roles = new Map<number, readonly string[]>();
  let best: number | null = null;
  for (const b of world.buildings) {
    const off = stationPlatform(b.kind, b.rot ?? 0);
    if (!hasPlatforms(b.kind) && off.length === 0) continue;
    if (!gates.some((g) => Math.abs(g % W - b.tx) + Math.abs(Math.floor(g / W) - b.ty) <= walk)) continue;
    const level = platformLevel(b.kind);
    let tiles: number[];
    if (off.length > 0) tiles = off.map(([dx, dy]) => world.grid.idx(b.tx + dx, b.ty + dy));
    else {
      const r = roles.get(b.kind) ?? shapeRoles(b.kind);
      roles.set(b.kind, r);
      tiles = world.buildingTilesAt(b.tx, b.ty).filter((_, k) => r[k] === 'platform');
    }
    for (const i of tiles) if (world.layers.rail[i] & level) best = Math.max(best ?? 0, railLoad(t, i, level));
  }
  return best;
}

/**
 * How much of the crowd couldn't come for the player's own road cuts: more of it with no way within reach than the
 * last time these venues were used (a cut that sends homes the long way round). A district cut off altogether counts
 * as residents stuck instead (judgeVenues).
 * Never the fans a full venue turned away: a bigger session has more of those (ENG3, 2026-12-28: counting them, a
 * pool that had a station built by it read 72% for it, against 80% filled).
 */
export function extraStranded(t: SessionTally): number {
  const n = t.gamesPasses ?? t.judged;
  if (n === 0) return 0;
  return t.unreachBase === undefined || t.unreachBase < 0 ? 0 : Math.max(0, (t.unreachSum ?? 0) / n - t.unreachBase);
}

const pieceCache = new WeakMap<World, { key: number; piece: Int32Array; count: number }>();
/**
 * Each road tile's piece of road (0 off the roads): road tiles joined to each other, or by a freeway through its
 * interchange pieces (sim/roadNets.ts, as cars go: a road under or beside a deck is not joined to it). Worked out from
 * the roads themselves, not layers.roadNet (a tick behind an edit, and absent where only traffic runs), and kept per
 * World.layoutKey. Before freeways joined here, a venue or homes reached only by freeway (the owner's 184k: its
 * stadium's island, joined by one freeway ramp) read as cut off from the city.
 */
function roadPieces(world: World): { piece: Int32Array; count: number } {
  const key = world.layoutKey, c = pieceCache.get(world);
  if (c && c.key === key) return c;
  const piece = new Int32Array(world.grid.width * world.grid.height);
  const count = fillRoadNetworks(world, piece, false);
  const out = { key, piece, count };
  pieceCache.set(world, out);
  return out;
}

/** The piece of road a home tile is on (its first road neighbour's), 0 with none. */
function homePiece(world: World, piece: Int32Array, i: number): number {
  const { width, height } = world.grid, x = i % width;
  for (const n of [x > 0 ? i - 1 : -1, x < width - 1 ? i + 1 : -1, i >= width ? i - width : -1, i < width * (height - 1) ? i + width : -1]) {
    if (n >= 0 && piece[n] !== 0) return piece[n];
  }
  return 0;
}

function eachHome(world: World, fn: (i: number, residents: number) => void): void {
  const L = world.layers, pop = BALANCE.growth.popPerLevel, { zoned, zonedCount } = world.index;
  for (let q = 0; q < zonedCount; q++) {
    const i = zoned[q];
    if (L.zone[i] === ZONE_R && L.devLevel[i] !== 0 && L.abandoned[i] === 0) fn(i, pop[L.devLevel[i]] ?? 0);
  }
}

/** The homes on the main road network now (the piece with the most residents), one byte a tile (1, else 255), packed for the save. */
export function mainNetHomes(world: World): string {
  const { piece, count } = roadPieces(world), by = new Float64Array(count + 1);
  eachHome(world, (i, p) => { by[homePiece(world, piece, i)] += p; });
  let main = 0;
  for (let k = 1; k <= count; k++) if (by[k] > by[main]) main = k;
  const bytes = new Uint8Array(piece.length).fill(255);
  if (main > 0) eachHome(world, (i) => { if (homePiece(world, piece, i) === main) bytes[i] = 1; });
  return packTimes(bytes);
}

const bidCache = new WeakMap<World, { text: string; bytes: Uint8Array }>();
const offCache = new WeakMap<World, { key: number; text: string; share: number }>();
/**
 * The share of the city's residents in homes that were on the main road network at the bid and have since been cut
 * off from the rest of those homes (by the player bulldozing a road). Only those: homes built later, an island town
 * that was apart already, or two networks joined by a bridge never count, whichever piece is the biggest now. 0 with
 * no bid record. Kept per World.layoutKey.
 */
export function cutOffShare(world: World): number {
  const text = world.bigEvent?.kind === 'games' ? world.bigEvent.bidHomes : undefined;
  if (!text) return 0;
  const key = world.layoutKey, c = offCache.get(world);
  if (c && c.key === key && c.text === text) return c.share;
  let b = bidCache.get(world);
  if (!b || b.text !== text) { b = { text, bytes: unpackTimes(text, world.grid.width * world.grid.height) }; bidCache.set(world, b); }
  const { piece, count } = roadPieces(world), by = new Float64Array(count + 1);
  let bidRes = 0, all = 0;
  eachHome(world, (i, p) => {
    all += p;
    if (b!.bytes[i] !== 1) return;
    bidRes += p; by[homePiece(world, piece, i)] += p;   // piece 0: no road beside it any more
  });
  let kept = 0;
  for (let k = 1; k <= count; k++) if (by[k] > kept) kept = by[k];
  const share = all > 0 ? (bidRes - kept) / all : 0;
  offCache.set(world, { key, text, share });
  return share;
}

/** The share of the residents on the main road network now (the piece of road with the most of them). */
export function mainNetShare(world: World): number {
  const { piece, count } = roadPieces(world), by = new Float64Array(count + 1);
  let all = 0;
  eachHome(world, (i, p) => { all += p; by[homePiece(world, piece, i)] += p; });
  let most = 0;
  for (let k = 1; k <= count; k++) if (by[k] > most) most = by[k];
  return all > 0 ? most / all : 1;
}

/** A venue's session: jam (after the walkers' lift), fill, the share who walked in from a station, the jam before the lift, and of that the share the city's everyday traffic alone made (null in a save from before it was kept). */
export interface VenueStats { jam: number; fill: number; walk: number; rawJam: number; cityJam: number | null; linesFull: number | null }

/**
 * A venue's jam (the share of its crowd's travel jammed, over the session) and fill (against those who wanted to
 * come, less the crowd stranded beyond the last time: seats left empty by cutting the roads).
 */
export function venueStats(t: SessionTally): Partial<Record<GamesVenue, VenueStats>> {
  const out: Partial<Record<GamesVenue, VenueStats>> = {};
  const want = t.wanted > 0 && t.seats > 0 ? Math.min(1, t.wanted / t.seats) : 1;
  const lost = extraStranded(t);
  for (const [k, v] of Object.entries(t.venues ?? {})) {
    const filled = v.fillPasses ? (v.fillSum ?? 0) / v.fillPasses : v.fillMax;
    out[k as GamesVenue] = { jam: v.crowd > 0 ? v.jammed / v.crowd : 0, fill: Math.max(0, Math.min(1, filled / Math.max(1e-9, want)) - lost), walk: v.passes > 0 ? (v.walkSum ?? 0) / v.passes : 0, rawJam: v.crowd > 0 ? (v.rawJammed ?? v.jammed) / v.crowd : 0, cityJam: v.cityJammed !== undefined && (v.rawJammed ?? 0) > 0 ? v.cityJammed / v.rawJammed! : null, linesFull: v.linePasses ? (v.lineFull ?? 0) / v.linePasses : null };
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

/** A session's medal lines: the shared ones, with its own gold line for the jam where it has one (BALANCE.games.sessions goldJam). */
type MedalLines = { gold: { fill: number; stuck: number; jam: number }; silver: { fill: number; stuck: number; jam: number } };
export function sessionMedals(t: SessionTally | number): MedalLines {
  const k = typeof t === 'number' ? t : t.gamesK, own = k !== undefined ? G.sessions[k]?.goldJam : undefined;
  return own === undefined ? G.medals : { ...G.medals, gold: { ...G.medals.gold, jam: own } };
}

export function gamesSessionMedal(t: SessionTally): Medal {
  if (t.judged === 0 || t.lost || !t.venues || Object.keys(t.venues).length === 0) return 'bronze';
  const fill = sessionFill(t), stuck = tallyStuck(t), jam = sessionJam(t), m = sessionMedals(t);
  const meets = (g: { fill: number; stuck: number; jam: number }) => fill >= g.fill && stuck <= g.stuck && jam <= g.jam;
  return meets(m.gold) ? 'gold' : meets(m.silver) ? 'silver' : 'bronze';
}

/** The result: points over the sessions, then a medal less for each of `missing` (the village no longer ready once running). */
export function gamesResult(medals: readonly Medal[], missing: number): Medal {
  const pts = gamesPoints(medals);
  const earned = pts >= G.goldPoints ? 3 : pts >= G.silverPoints ? 2 : 1;
  const best = Math.max(1, 3 - missing);
  const p = Math.min(earned, best);
  return p >= 3 ? 'gold' : p >= 2 ? 'silver' : 'bronze';
}

/** Points over the sessions: each medal's (gold 3, silver 2, bronze 1) × its session's weight (finals night 2). */
export function gamesPoints(medals: readonly Medal[]): number {
  return medals.reduce((s, m, k) => s + MEDAL_POINTS[m] * (G.sessions[k]?.weight ?? 1), 0);
}

/** The most points the programme can give (all gold). */
export function gamesMaxPoints(): number { return G.sessions.reduce((s, x) => s + 3 * (x.weight ?? 1), 0); }

/** What cost the most: residents stuck, full trains, or the streets by a venue. */
function causeOf(tallies: readonly SessionTally[]): BigEventCause {
  const mean = (f: (t: SessionTally) => number) => tallies.reduce((s, t) => s + f(t), 0) / Math.max(1, tallies.length);
  const stuck = mean(tallyStuck) / G.medals.silver.stuck, jam = mean(sessionJam) / G.medals.silver.jam;
  // Residents stuck because the player cut their homes off the roads (cutOffShare), not by the crowd: the tip is to
  // join them up again, not to keep visitors off their streets.
  if (stuck > jam) return mean(cutOffMean) >= 0.5 * mean(tallyStuck) ? 'cutOff' : 'stuck';
  if (mean(tallyWalk) >= 0.25 && mean(tallyTrainsFull) >= 0.2) return 'trains';
  return 'gate';
}

/** A session's mean share of residents cut off from the main road network since the bid (they count as stuck). */
export function cutOffMean(t: SessionTally): number {
  const n = t.gamesPasses ?? 0;
  return n > 0 ? (t.cutSum ?? 0) / n : 0;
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

/** How a venue did the last time it hosted a session before session k (null: not used yet). */
function lastUse(world: World, v: GamesVenue, k: number): { jam: number; fill: number } | null {
  const e = world.bigEvent;
  if (!e) return null;
  for (let j = Math.min(k, e.tallies.length) - 1; j >= 0; j--) {
    const s = venueStats(e.tallies[j])[v];
    if (s && e.tallies[j].medal !== null) return s;
  }
  return null;
}

/** How far a venue is from gold on a session's numbers (over 1: short of gold). */
const troubleOf = (s: { jam: number; fill: number }) => Math.max(s.jam / G.medals.gold.jam, s.fill < G.medals.gold.fill ? 1 + (G.medals.gold.fill - s.fill) : 0);

/**
 * For the break card: among the NEXT session's venues, the one that did worst the last time it was used (the stadium
 * on the opening, for the closing), if it fell short of gold; null between sessions with nothing to advise or before
 * the pool and the arena have been used. Advice only on venues still to come (worstVenue says how the last went).
 */
export function adviseVenue(world: World): GamesVenue | null {
  const e = world.bigEvent;
  if (!e || e.kind !== 'games' || e.phase !== 'running' || e.tallies[e.session]?.start >= 0) return null;
  let best: GamesVenue | null = null, score = 1;
  for (const { v } of sessionVenues(world, e.session)) {
    const s = lastUse(world, v, e.session);
    if (s && troubleOf(s) > score) { score = troubleOf(s); best = v; }
  }
  return best;
}

function isStation(kind: number): boolean { return hasPlatforms(kind) || stationPlatform(kind, 0).length > 0; }

/** Whether a station stands within walking distance (leisure.event.walk.tiles) of a venue's gates. */
export function stationNear(world: World, v: GamesVenue): boolean {
  const site = gamesVenue(world, v);
  if (!site) return false;
  const W = world.grid.width, reach = BALANCE.leisure.event.walk.tiles;
  for (const b of world.buildings) {
    if (!isStation(b.kind)) continue;
    for (const i of world.buildingTilesAt(b.tx, b.ty)) {
      const x = i % W, y = (i - x) / W;
      for (const g of site.gates) if (Math.abs((g % W) - x) + Math.abs(Math.floor(g / W) - y) <= reach) return true;
    }
  }
  return false;
}

/**
 * For the break card: the venue adviseVenue names, when it has no station within walking distance and the city has
 * rail to put one on ("A station by the pool counts from the next session"). Null otherwise.
 */
export function stationHint(world: World): GamesVenue | null {
  const v = adviseVenue(world);
  if (!v || stationNear(world, v)) return null;
  return world.buildings.some((b) => isStation(b.kind)) ? v : null;
}

/**
 * For the offer and while preparing: the venues standing whose streets everyday traffic already jams (at least
 * alreadyJammed of the road tiles within jamRing at capacity, the event's own crowd left out). Bronze still comes;
 * the card says so before the player pays.
 */
export function streetsJammed(world: World): GamesVenue[] {
  const t = world.traffic;
  if (!t) return [];
  const rc = world.layers.roadClass, out: GamesVenue[] = [];
  for (const v of GAMES_VENUES) {
    if (!gamesVenue(world, v)) continue;
    const ring = ringOfKinds(world, sites.kinds[v], G.jamRing);
    if (ring.length === 0 && gamesVenue(world, v)!.gates.length === 0) continue;
    const jammed = (i: number) => trafficVolume(t, i) - (t.event.volume[i] ?? 0) >= roadCapacity(rc[i]);
    let full = 0;
    for (const i of ring) if (jammed(i)) full++;
    // Or its gates (the 235k city: 4 of the pool's 6 gates jammed before any crowd, 8% of the streets round it).
    const gates = gamesVenue(world, v)!.gates;
    let gatesFull = 0;
    for (const g of gates) if (jammed(g)) gatesFull++;
    if ((ring.length > 0 && full / ring.length >= G.alreadyJammed) || (gates.length > 0 && gatesFull / gates.length >= 0.5)) out.push(v);
  }
  return out;
}

/** The targets while preparing, in card order: each venue built with a road, and the village ready. */
function targets(world: World): BigEventTarget[] {
  const out: BigEventTarget[] = GAMES_VENUES.map((v) => ({ key: v, done: gamesVenue(world, v) !== null }));
  out.push({ key: 'village', done: villageReady(world) });   // what it lacks: gamesVillageLacks
  return out;
}

/** At the bid: the share of residents on the main road network (the baseline for cuts). */
function onBid(world: World, state: BigEventState): boolean {
  state.bidHomes = mainNetHomes(world);
  return true;
}

/** Each session's start: a village that is no longer ready (its power cut, its road gone) counts as missing from now. */
function onSessionStart(world: World, k: number): void {
  const e = world.bigEvent;
  if (!e) return;
  if (e.tallies[k]) e.tallies[k].gamesK = k;
  // A split the player chose no longer applies once the venues are evenly placed (the second station built in the
  // break): the session goes back to the shipped shares, which did as well or better in every such run.
  if (e.split?.[k] !== undefined && splitPlacement(world, k) !== null) delete e.split[k];
  if (villageReady(world)) return;
  e.missing ??= [];
  if (!e.missing.includes('village')) e.missing.push('village');
}

/** What a venue still lacks: 'build' (none), 'road' (none of its gates on a road), or nothing. */
function venueLacks(world: World, v: GamesVenue): readonly string[] {
  if (gamesVenue(world, v)) return [];
  return venueOfKinds(world, sites.kinds[v]).venue ? ['road'] : ['build'];
}

/**
 * For the card while preparing: the days left to the deadline, and what each venue and the village still lack
 * (empty: ready). Anything still lacking at the deadline calls the Games off (rule 6). Null outside preparing.
 */
export function gamesReadiness(world: World): { daysLeft: number; lacks: Record<GamesVenue | 'village', readonly string[]> } | null {
  const e = world.bigEvent;
  if (!e || e.kind !== 'games' || e.phase !== 'preparing') return null;
  const lacks = {} as Record<GamesVenue | 'village', readonly string[]>;
  for (const v of GAMES_VENUES) lacks[v] = venueLacks(world, v);
  lacks.village = sites.villageLacks(world) ?? ['build'];
  return { daysLeft: Math.max(0, Math.ceil((e.deadlineTick - world.tick) / BALANCE.ticksPerDay)), lacks };
}

/** Rule 6, all or nothing: what isn't ready at the start (any venue, the village); anything listed calls the Games off. */
function notReady(world: World): string[] {
  const out: string[] = [];
  for (const v of GAMES_VENUES) if (gamesVenue(world, v) === null) out.push(v);
  if (!villageReady(world)) out.push('village');
  return out;
}

function onStart(_world: World, state: BigEventState): void {
  state.missing = [];
  state.programme = G.programme;
}

/** A Games saved running under another programme of sessions (the four-session debug Games) is dropped on load, its bid refunded. */
function keepLoaded(_world: World, state: BigEventState): boolean {
  return state.programme === G.programme && state.tallies.length === G.sessions.length;
}

/** The boom's land value lift goes round each venue standing at the end: the middles of the stadium, the pool and the arena. */
function liftPoints(world: World): { x: number; y: number }[] {
  const out: { x: number; y: number }[] = [], W = world.grid.width;
  for (const v of GAMES_VENUES) {
    const site = gamesVenue(world, v);
    if (!site || site.tiles.length === 0) continue;
    let sx = 0, sy = 0;
    for (const i of site.tiles) { sx += i % W; sy += Math.floor(i / W); }
    out.push({ x: sx / site.tiles.length, y: sy / site.tiles.length });
  }
  return out;
}

/** At the end, with a medal: the athletes move out and the village becomes a neighborhood. Called off: it stays empty, for the next bid. */
function onFinish(world: World, state: BigEventState): void {
  if (state.medal === null) return;
  // The broadcast rights: paid here, once (finish runs once; a save after it keeps `broadcast` and pays nothing again).
  if (state.broadcast === undefined) {
    const sum = Math.round(G.broadcast[state.medal as Medal] * (state.moneyPaid ?? 0));
    state.broadcast = sum;
    if (sum > 0) world.budget.money += sum;
  }
  const n = villageNeeds(world);
  if (n) state.village = { residents: n.residents, upTo: n.upTo };
  openVillage(world);
}

/** Rule 7: from the start to the end, the three venues standing at the start, their gates, and the village. */
function heldTiles(world: World): number[] {
  const out: number[] = [];
  for (const v of GAMES_VENUES) { const site = gamesVenue(world, v); if (site) out.push(...site.tiles, ...site.gates); }
  const village = gamesVillage(world);
  if (village) out.push(...world.buildingTilesAt(village.tx, village.ty));
  return out;
}

export const GAMES_DEF: BigEventDef = {
  kind: 'games',
  debugOnly: true,
  minPopulation: G.minPopulation,
  bidMoney: (w) => Math.round(G.bidMoneyPerResident * w.stats.population),
  bidPcShare: G.bidPcShare,
  prepDays: G.prepDays,
  repeatDays: G.repeatDays,
  calledOffDays: G.calledOffDays,
  repeatPcMult: G.repeatPcMult,
  sessions: G.sessions.map((s) => ({ ticks: s.ticks ?? G.sessionTicks, ramp: G.ramp, drain: G.drain, size: s.size })),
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
  doorHandicaps,
  heldTiles,
  notReady,
  onStart,
  keepLoaded,
  liftPoints,
  onFinish,
  onBid,
  onSessionStart,
  judge: judgeVenues,
  medalOf: gamesSessionMedal,
  causeOf: (tallies) => causeOf(tallies),
  resultOf: (_w, e) => gamesResult(e.tallies.map((t) => t.medal ?? 'bronze'), e.missing?.length ?? 0),
};

registerBigEvent(GAMES_DEF);

// The pool and the arena take no everyday visitors while they host a session: the crowd uses the same gates.
setAttractionClosed((world, b) => {
  const e = world.bigEvent;
  if (!e || e.kind !== 'games' || !bigSessionOn(world)) return false;
  return sessionVenues(world, e.session).some(({ v }) => v !== 'stadium' && sites.kinds[v].includes(b.kind));
});

// Visitors who come by train walk in from a station within leisure.event.walk.tiles, as at the stadium (which has it
// already). ONLY while the Games run: outside them a pool by a station would change stadium games, the fair and the
// marathon there (CITY-ONCALL's review of #1127). For the whole run, not session by session: each change of the
// walk-in places relinks the rail, a tick spike in every break (ENG3: the worst break tick 341–369 ms against 171).
// Each station keeps its way out to the road (openExit): a station by the arena still lets off fans going on to the
// pool, or to the stadium; walkers take only the gates that are doors this session, so nobody walks to a pool that
// isn't on.
const NO_WALK: readonly WalkVenue[] = [];
setWalkVenues((world) => {
  const e = world.bigEvent;
  if (!e || e.kind !== 'games' || e.phase !== 'running') return NO_WALK;
  let out: WalkVenue[] | null = null;
  for (const v of ['aquatics', 'arena'] as const) {
    if ((e.missing ?? []).includes(v)) continue;
    const site = gamesVenue(world, v);
    if (site) (out ??= []).push({ tiles: site.tiles, gates: site.gates, openExit: true });
  }
  return out ?? NO_WALK;
});

// Fans turned away at a full venue try the other on its uncongested time, as on their first try (finding 2 of the
// review: judged on jammed times against the reach, they were stranded and the farther venue stayed empty).
setRetryReachUncongested((world, market) => {
  const e = world.bigEvent;
  return market === 'event' && e?.kind === 'games' && bigSessionOn(world) && sessionVenues(world, e.session).length > 1;
});
