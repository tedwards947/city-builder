// Big events (EVENTS_DESIGN.md "Rules every event shares"; design note docs/EVENT_SYSTEM.md): the county fair
// first, the marathon and the Herculean Games later. The fair is live (2026-12-25), the marathon (2026-12-27) and the
// Games (2026-12-29, 1.1) too; a later kind stays debug-only (BigEventDef.debugOnly) until the owner approves it. In a city that has not bid, world.bigEvent is null and every hook below is a no-op
// (×1 spending, no lift, no doors, the stadium's own crowd scale).
//
//   OFFERED    Nothing stored: the city is big enough, no event is under way and the kind's repeat wait is
//              over (offerBlocker). Ignoring it costs nothing.
//   PREPARING  bidBigEvent pays `bidMoney` and `bidPcShare` of the PC cap: a bid always wins. The player has
//              `prepDays` to meet the targets; startBigEvent starts it early once they are met, the deadline
//              starts it anyway.
//   RUNNING    `sessions` busy sessions with `breakTicks` between them. During a session the stadium's `event`
//              traffic market carries the visitors (one market, whatever the venues): the session's venues are
//              its doors, `seats` between them, and homes send `fanScale` × fansPerLevel × the session's
//              intensity. Ordinary stadium games do not start meanwhile, and a session waits for a game that
//              is on to end. Each traffic pass is judged: visitors in against those who could be seated, and
//              residents stuck in the crowd's jam (eventDays stuckInEventJam). Each session earns a medal.
//   DONE       The medal of the sessions' average: PC (`pcShare` of the cap, × `repeatPcMult` for a repeat),
//              visitor spending × `spending` and land value + `lift` round the venue for `boostDays`. Then
//              the event is cleared and its record kept in world.bigEventLog.
//
// With no venue at the start it is called off: no reward and no refund. Never game over, never damage.
// world.bigEvent and world.bigEventLog are saved (optional fields: older saves have neither).
// world.rng is not drawn from.

import type { World, BuildingEntity } from './World';
import { BALANCE } from '../data/balance';
import { ZONE_R } from './constants';
import { addDoorProvider, addTripProvider, setMarketScale, servedAtDoors, roadCapacity, trafficVolume, onTrafficRound } from './TrafficData';
import { gatewayRoads } from './leisureTraffic';
import { eventOn, eventIntensity, stuckInEventJam, setExtraCrowd } from './eventDays';
import { setRegenBonus, changePc, pcCap } from './politics';
import { DAYS_PER_YEAR } from './established';

export type BigEventKind = 'fair' | 'marathon' | 'games';
export type Medal = 'gold' | 'silver' | 'bronze';
export const MEDAL_POINTS: Record<Medal, number> = { gold: 3, silver: 2, bronze: 1 };

export interface BigEventReward {
  /** Share of the PC cap paid (may take PC over the cap, where it fades as other rewards do). */
  pcShare: number;
  /** Visitor spending × this for `boostDays`. */
  spending: number;
  /** Land value + this at the venue, fading to 0 at `liftRadius` tiles, for `boostDays`. */
  lift: number;
  /**
   * For good, from the city's BEST medal in this kind (owner 2026-12-26: "permanent" event prizes): visitor spending
   * × `spending`, tax from shops × `shops`, the passive political capital gain × `pc`, and land value + `lift` round
   * the venue (while it stands), fading to 0 at `radius` tiles (the kind's liftRadius if left out). The short boom
   * above runs first; the bigger of the two counts while it does. Repeats never stack; different kinds add up. Left
   * out: nothing lasting.
   */
  lasting?: { spending: number; lift: number; shops?: number; pc?: number; radius?: number };
}

export interface BigEventTarget { key: string; done: boolean; n?: number; need?: number }

export interface BigEventDef {
  kind: BigEventKind;
  minPopulation: number;
  bidMoney: (world: World) => number;
  bidPcShare: number;
  /** Days to get ready (the deadline after the bid). */
  prepDays: number;
  /** Days after an event of this kind ends before the next can be bid for, and the PC reward × for a repeat. */
  repeatDays: number;
  /** Days before the next bid after one was called off, in place of repeatDays (the Games: their own number). */
  calledOffDays?: number;
  repeatPcMult: number;
  /** Busy sessions in order (ticks, ramp, drain), and the ticks between them. */
  /** Each session's size: its places are `seats` × `size` (default 1), and homes send that many times the visitors. */
  sessions: readonly { ticks: number; ramp: number; drain: number; size?: number }[];
  /** A session's size where it depends on the event (the fair: its crowd rule); `sessions[k].size` when left out. */
  sessionSize?: (world: World, k: number) => number;
  breakTicks: number;
  /** Building kinds that host it. */
  venueKinds: readonly number[];
  /** Seats over all venues, homes' visitors × fansPerLevel, tourists at the gateways (at full intensity). */
  seats: (world: World) => number;
  fanScale: number;
  /** Visitors who set out, as a share of the places: homes' visitors are scaled down to this (never up past fanScale), so people turned away don't fill the streets. */
  wantShare: number;
  touristFans: number;
  /** Targets while preparing, in card order. */
  targets: (world: World) => BigEventTarget[];
  /**
   * A session's medal (owner's plan, 2026-12-25: scored on residents stuck and jam time near the venue; the fill
   * is only a minimum). Gold or silver need at least `fill` of the seatable in, at most `stuck` of the population
   * stuck and at most `jam` of the venue's streets jammed by the crowd (both means over the passes). Bronze is
   * anything else.
   */
  medals: { gold: { fill: number; stuck: number; jam: number }; silver: { fill: number; stuck: number; jam: number } };
  /** The venue's streets: road tiles within `jamRing` tiles of it, its gates left out. Jam time is the mean share of them the crowd jams (at capacity, the crowd alone filling it). */
  jamRing: number;
  rewards: Record<Medal, BigEventReward>;
  boostDays: number;
  liftRadius: number;
  /** Offered and biddable only with ?debug=true (setBigEventDebug), until the owner approves it; one saved in debug is dropped on a load without. */
  debugOnly?: boolean;
  /**
   * An event with no venue building (the marathon): the road tiles that are its doors, in place of a venue's roads.
   * Its venueKinds are empty; it starts when there are doors, and has no lift.
   */
  doors?: (world: World) => number[];
  /** Each door's share of the places (same order as `doors`, summing to 1); equal shares when left out. */
  doorShares?: (world: World, doors: readonly number[]) => number[];
  /** Each door's handicap in road tiles (same order as `doors`; DoorProvider): the Games steer the crowd so each venue draws its share. */
  doorHandicaps?: (world: World, doors: readonly number[]) => number[];
  /** Tiles the bulldozer must leave while the event is running, besides a venue's (the marathon's course). */
  held?: (world: World, i: number) => boolean;
  /** The same tiles as a list (heldTiles: what every command, undo and redo is checked against). */
  heldTiles?: (world: World) => readonly number[];
  /** Each tick while preparing (the marathon mends a course the player broke). */
  preparing?: (world: World) => void;
  /** At the bid, with what the player chose (the marathon's route): false refuses the bid, changing nothing. */
  onBid?: (world: World, state: BigEventState, choice: unknown) => boolean;
  /** When a session starts (the marathon keeps each home's trip time from before the race). */
  onSessionStart?: (world: World, session: number) => void;
  /** Each traffic pass of a session, after the shared judging (the marathon's own measures). */
  judge?: (world: World, tally: SessionTally) => void;
  /** A session's medal in place of the shared rule (fill, stuck, jam). */
  medalOf?: (tally: SessionTally) => Medal;
  /** What cost the most, in place of the shared rule. */
  causeOf?: (tallies: readonly SessionTally[], medal: Medal) => BigEventCause;
  /**
   * At the start, before it runs: what isn't ready (the Games: all or nothing, every venue and the village). Anything
   * listed calls it off (no sessions, no medal, the bid kept), the list kept in the state's `missing` for the card.
   */
  notReady?: (world: World) => readonly string[];
  /**
   * On load, for an event saved running: false drops it as if it had never been bid for, its money and PC refunded,
   * nothing logged (the Games: a save from an older programme of sessions).
   */
  keepLoaded?: (world: World, state: BigEventState) => boolean;
  /** At the start, once it is running. */
  onStart?: (world: World, state: BigEventState) => void;
  /** The result from the sessions, in place of their average (the Games: points, and a medal less per missing venue). */
  resultOf?: (world: World, state: BigEventState) => Medal;
  /** Where the short boom's land value lift goes, in place of the venue's middle (the Games: each venue's). */
  liftPoints?: (world: World) => { x: number; y: number }[];
  /** When it has finished, its medal recorded (the Games: the village becomes homes). */
  onFinish?: (world: World, state: BigEventState) => void;
  /** The PC reward × this (the marathon: a course that carried more traffic pays more). */
  pcMult?: (world: World, state: BigEventState) => number;
}

/** One busy session as it is judged. */
export interface SessionTally {
  /** The tick it started, or −1 before it has. */
  start: number;
  judged: number;
  /** The most visitors who wanted to come, and who were in the seats, on any pass; the seats. */
  wanted: number;
  arrived: number;
  seats: number;
  /** Residents stuck on the last pass, and summed over the passes (÷ judged = the mean). */
  stuckNow: number;
  stuckSum: number;
  /** The population when the session started (the stuck share's base). */
  pop: number;
  /** The share of the crowd's road travel spent in a jam (a road at capacity), summed over the passes (÷ judged = the mean). */
  jamSum: number;
  /** Of that jammed travel, the share within jamRing tiles of the venue (the streets by the gate), summed likewise. */
  nearSum?: number;
  /** The share of the visitors setting out who walked in from a station, summed over the passes (÷ judged = the mean). */
  walkSum?: number;
  /** The share of the crowd's rail travel on track over its capacity (trains full), summed likewise. */
  trainFullSum?: number;
  /** The venue or its last road went while the session was on: the session is bronze (a missing fair can't do well). */
  lost?: boolean;
  /** The marathon: passes seen (the first are traffic settling, not judged), residents held up (last pass, and summed), and the share of the course's traffic from before the race still crossing it (summed). */
  seen?: number;
  heldNow?: number;
  heldSum?: number;
  crossSum?: number;
  crossNow?: number;
  /** The marathon: the share of the traffic on the streets round the course over capacity, summed over the judged passes. */
  streetJamSum?: number;
  /** The marathon: spectators in as a share of those who could have a place, summed over the judged passes. */
  fillSum?: number;
  /** The marathon: the pass on which the crowd was sized (fanK set), and the passes not judged as settling. */
  sizedAt?: number;
  skipped?: number;
  /** The marathon's finish crowd (a trial): its own jam round the finish, summed over the judged passes. */
  crowdJamSum?: number;
  /** The Games: each venue's part of the session, by its name. */
  venues?: Record<string, VenueTally>;
  /** The Games: residents cut off from the main road network since the bid (a share), summed over the passes. */
  cutSum?: number;
  /**
   * The Games: the share of the crowd with no way to a venue within reach (field.unreached, not those a full venue
   * turned away), summed over the passes, and that share when these venues were last used (−1: their first session).
   * More than then (a road cut that sends homes the long way round) costs the fill.
   */
  unreachSum?: number;
  unreachBase?: number;
  /** The Games: which session of the programme this is (set when it starts), for its own medal lines. */
  gamesK?: number;
  /** The Games: the traffic rounds finished when the session started (it is judged from its second own round on), and the passes it judged. */
  roundsAt?: number;
  gamesPasses?: number;
  medal: Medal | null;
}

export interface BigEventState {
  kind: BigEventKind;
  phase: 'preparing' | 'running' | 'done';
  bidTick: number;
  deadlineTick: number;
  moneyPaid: number;
  pcPaid: number;
  /** The Games: the programme of sessions it runs (BALANCE.games.programme); a save from another is dropped on load. */
  programme?: number;
  /** A repeat of a kind the city has held before (its PC reward is × repeatPcMult). */
  repeat: boolean;
  /** The Games, done: who moves into the athletes' village (and its full number), read just before it opens. */
  village?: { residents: number; upTo: number };
  /** The Games: the broadcast rights paid at the end (rewards' `broadcast` × the bid's cash), once; 0 at bronze. */
  broadcast?: number;
  /** The key of the event's warning already shown as a toast (ui/events/index.ts eventWarning). */
  warned?: string;
  /** Running: the session under way or next, and the tick it starts (it may wait for a stadium game to end). */
  session: number;
  nextStart: number;
  tallies: SessionTally[];
  /** The venue's anchor tile when it started; −1 with none. */
  tx: number;
  ty: number;
  /** Done: the result (null if called off), its PC, and until when its spending and lift run. */
  medal: Medal | null;
  calledOff: boolean;
  pcReward: number;
  payoffUntil: number;
  liftX: number;
  liftY: number;
  /** Whether the lift has a venue to stand on (false: no lift at all, never the map's corner). */
  lift?: boolean;
  /** More lift points than one (BigEventDef.liftPoints): the lift goes round each. */
  lifts?: { x: number; y: number }[];
  /** The crowd's scale, set from the first judged pass so that about `wantShare` × the places set out (undefined until then). */
  fanK?: number;
  /** Done: what cost the most, for the result's line. */
  cause?: BigEventCause;
  /** The marathon: the chosen route (sim/marathon.ts), and its share of the city's road travel at the bid (its difficulty). */
  /**
   * The marathon's course: its length's name, its tiles, the share of the city's road travel it carried at the bid.
   * Drawn routes (2026-12-26) also keep the player's points and the course's scenery at the bid (−1 to 1); a course
   * without `scenery` was bid before them and keeps the prize it was bid for. `busy` (from 2026-12-26 later): how busy
   * its roads were per tile against the city's average main road; the prize's busy-roads part reads it (a course
   * without it keeps the share of all traffic, `load`).
   */
  course?: { size: 'short' | 'medium' | 'long'; tiles: number[]; load?: number; points?: number[]; scenery?: number; busy?: number };
  /**
   * The crowd rule the event was bid under (the fair: 1 = in proportion to the city, from 2026-12-26). Left out for one
   * bid before that, which keeps the crowd it was bid with, so a fair in a save never changes halfway.
   */
  crowdRule?: number;
  /** The marathon, from the first wave: each home's quickest trip before the race (packed bytes, base64) and the course's traffic then. */
  before?: string;
  courseBefore?: number;
  /** The marathon, a tuning trial (the runner only, no tool yet): course tiles with a marshal, crossed at MARATHON.marshalCost. */
  marshals?: number[];
  /**
   * The marathon: the map tile the finish arch stands on, one of the course's finish spots (marathon.ts finishSpots).
   * Left out, or no longer a spot (the course was mended under it), the nearest spot is used (finishIndex).
   */
  finish?: number;
  /**
   * The Games: what wasn't ready at the deadline, when that called them off (all or nothing); once running, the
   * village if it stops being ready (a medal less).
   */
  missing?: string[];
  /**
   * The Games: the homes on the city's main road network at the bid (one byte a tile, 1 = such a home; packed as the
   * marathon's `before`). Those cut off from the rest of them later count as residents stuck.
   */
  bidHomes?: string;
  /** The Games: the pool's share of a pool-and-arena session's tickets, by session, as the player moved it in a break (the arena has the rest). */
  split?: Record<number, number>;
}

/** One venue's part of a session (the Games): the crowd on its streets, the jammed part of it, and the best fill. */
export interface VenueTally {
  /** Crowd summed over the passes, and the jammed crowd (after the walkers' lift). */
  crowd: number;
  jammed: number;
  passes: number;
  /** Its places, and the most of them filled on any pass (a share). */
  seats: number;
  fillMax: number;
  /** The share of its visitors who walked in from a station, summed over the passes (÷ passes = the mean; rule 2 is per venue). */
  walkSum?: number;
  /** The jammed crowd before the walkers' lift (what the jam would be with nobody coming by train). */
  rawJammed?: number;
  /** The Games: of rawJammed, what the city's everyday traffic alone would have jammed (its streets over capacity with no crowd on them). */
  cityJammed?: number;
  /** The Games: `jammed` is rawJammed less the lift of the session's mean walk share (set from a session's first pass; without it, pass by pass, as before). */
  walkMean?: boolean;
  /** The Games: passes with a station within walking distance, and of them those whose busiest line there was full (load 1 or more). */
  linePasses?: number;
  lineFull?: number;
  /** The share of its places filled, summed over the passes at the session's full crowd, and those passes (the fill is their mean: one high pass, after a reload, decides nothing). */
  fillSum?: number;
  fillPasses?: number;
  /** The Games: this venue's handicap for the crowd in road tiles (doorHandicaps), moved each pass so each venue draws its share. */
  head?: number;
}

/** What cost a big event the most: nothing, visitors held up by the gate, held up on the way, or residents stuck. */
export type BigEventCause = 'coped' | 'gate' | 'way' | 'stuck' | 'trains' | 'held' | 'crossed' | 'reach' | 'cutOff';

/** The last event of a kind the city held: when it ended and how it went. */
export interface BigEventRecord {
  tick: number; medal: Medal | null; held: number;
  /**
   * The best medal the city ever won in this kind (it sets the lasting bonus; a called-off event never lowers it).
   * Left out in a save from before lasting bonuses: the last medal (`medal`) stands for it.
   */
  best?: Medal;
  /** Called off for not being ready (BigEventDef.notReady): what wasn't, for the card after the event has gone. */
  lacked?: string[];
  /** What was left of its payoff (BigEventState.payoffUntil and its lift) when the city bid for another kind: it runs on. */
  payoff?: { until: number; liftX: number; liftY: number; lift: boolean; lifts?: { x: number; y: number }[] };
}

const ticksPerDay = () => BALANCE.ticksPerDay;
const defs = new Map<BigEventKind, BigEventDef>();

/** Add (or replace) a kind's rules. The fair registers itself in sim/countyFair.ts; tests may register their own. */
export function registerBigEvent(def: BigEventDef): void { defs.set(def.kind, def); }
export function bigEventDef(kind: BigEventKind): BigEventDef | undefined { return defs.get(kind); }

// ── Offer and bid ────────────────────────────────────────────────────────────

export type BidBlocker = 'unknown' | 'tutorial' | 'running' | 'population' | 'wait' | 'money' | 'pc';

let debugOn = false;
/** Whether debug-only kinds (BigEventDef.debugOnly) are offered: main.ts sets it from ?debug=true. Off by default. */
export function setBigEventDebug(on: boolean): void { debugOn = on; }
export function bigEventDebug(): boolean { return debugOn; }

export function bidPcCost(world: World, def: BigEventDef): number {
  return Math.round(def.bidPcShare * pcCap(world));
}

/** Days until the kind can be bid for again (0: it can). */
export function repeatWaitDays(world: World, def: BigEventDef): number {
  const rec = world.bigEventLog[def.kind];
  if (!rec) return 0;
  const days = rec.medal === null ? def.calledOffDays ?? def.repeatDays : def.repeatDays;
  return Math.max(0, Math.ceil((rec.tick + days * ticksPerDay() - world.tick) / ticksPerDay()));
}

/** Why the city cannot bid for `kind` now, or null if it can. */
export function bidBlocker(world: World, kind: BigEventKind): BidBlocker | null {
  const def = defs.get(kind);
  if (!def || (def.debugOnly && !debugOn)) return 'unknown';
  if (world.tutorial) return 'tutorial';
  if (world.bigEvent && world.bigEvent.phase !== 'done') return 'running';   // one that is over only has its payoff left: it runs on (keepPayoff)
  if (world.stats.population < def.minPopulation) return 'population';
  if (repeatWaitDays(world, def) > 0) return 'wait';
  if (world.budget.money < def.bidMoney(world)) return 'money';
  if (world.budget.politicalCapital < bidPcCost(world, def)) return 'pc';
  return null;
}

/** Bid: pay, and start preparing. False, changing nothing, if bidBlocker says no. */
export function bidBigEvent(world: World, kind: BigEventKind, choice?: unknown): boolean {
  if (bidBlocker(world, kind) !== null) return false;
  const def = defs.get(kind)!;
  const money = def.bidMoney(world), pc = bidPcCost(world, def);
  const state: BigEventState = {
    kind, phase: 'preparing', bidTick: world.tick, deadlineTick: world.tick + def.prepDays * ticksPerDay(),
    moneyPaid: money, pcPaid: pc, repeat: (world.bigEventLog[kind]?.held ?? 0) > 0,
    session: 0, nextStart: -1, tallies: [], tx: -1, ty: -1,
    medal: null, calledOff: false, pcReward: 0, payoffUntil: -1, liftX: 0, liftY: 0, lift: false,
  };
  if (def.onBid && !def.onBid(world, state, choice)) return false;
  world.budget.money -= money;
  changePc(world, -pc, 'bigEvent');
  keepPayoff(world);
  world.bigEvent = state;
  world.events.emit('bigEventBid', { kind, deadlineTick: world.bigEvent.deadlineTick, money, pc });
  return true;
}

/** The event that is over makes room for the next: the rest of its payoff moves to its record, so nothing won is lost. */
function keepPayoff(world: World): void {
  const e = world.bigEvent, rec = e && world.bigEventLog[e.kind];
  if (!e || !rec || e.phase !== 'done' || e.medal === null || world.tick >= e.payoffUntil) return;
  rec.payoff = { until: e.payoffUntil, liftX: e.liftX, liftY: e.liftY, lift: e.lift !== false, ...(e.lifts ? { lifts: e.lifts.map((p) => ({ ...p })) } : {}) };
}

// ── Venues ───────────────────────────────────────────────────────────────────

// Kept per World.layoutKey: each reads only where buildings and roads are. ONE ENTRY PER VENUE, not one per World:
// a venue is named by its building kinds (and the ring by its reach too), so two events, or one event with several
// venues, asked about in turn each keep their own answer (with one entry they each worked it out again every call).
type PerVenue<T> = { layout: number; by: Map<string, T> };
function perVenue<T>(cache: WeakMap<World, PerVenue<T>>, world: World, key: string, make: () => T): T {
  let c = cache.get(world);
  if (!c || c.layout !== world.layoutKey) { c = { layout: world.layoutKey, by: new Map() }; cache.set(world, c); }
  let v = c.by.get(key);
  if (v === undefined) { v = make(); c.by.set(key, v); }
  return v;
}
const venueKey = (kinds: readonly number[]): string => kinds.join(',');

const venueCache = new WeakMap<World, PerVenue<{ venue: BuildingEntity | null; roads: number[] }>>();

/** The first building of these kinds and the streets and avenues that reach it (none: no venue, no roads). For an event with several venues, ask for each by its kinds. */
export function venueOfKinds(world: World, kinds: readonly number[]): { venue: BuildingEntity | null; roads: number[] } {
  return perVenue(venueCache, world, venueKey(kinds), () => {
    const venue = world.buildings.find((b) => kinds.includes(b.kind)) ?? null;
    return { venue, roads: venue ? world.buildingAccessRoads(venue.tx, venue.ty) : [] };
  });
}

/** The event's venue (the first building of its venue kinds) and the streets and avenues that reach it; for an event with no venue building, its doors (BigEventDef.doors). */
export function bigEventVenue(world: World, def: BigEventDef): { venue: BuildingEntity | null; roads: number[] } {
  if (def.doors) return { venue: null, roads: def.doors(world) };
  return venueOfKinds(world, def.venueKinds);
}

const ringCache = new WeakMap<World, PerVenue<number[]>>();

/** Road tiles at grade within def.jamRing tiles of the venue (streets, avenues and highways, for the jam), its gates apart: they are judged with some slack. */
export function venueRing(world: World, def: BigEventDef): number[] {
  // An event with doors and no venue building has no ring; its doors may change by the tick, so nothing is kept.
  if (def.doors) return NO_RING;
  return ringOfKinds(world, def.venueKinds, def.jamRing);
}
const NO_RING: number[] = [];

/** The same for any venue by its kinds, `reach` tiles round it. */
export function ringOfKinds(world: World, kinds: readonly number[], reach: number): number[] {
  return perVenue(ringCache, world, venueKey(kinds) + '|' + reach, () => {
    const { venue, roads: gates } = venueOfKinds(world, kinds);
    const ring: number[] = [];
    const gate = new Set(gates);
    if (venue) {
      const { width, height } = world.grid;
      let x0 = width, y0 = height, x1 = -1, y1 = -1;
      for (const i of world.buildingTilesAt(venue.tx, venue.ty)) {
        const x = i % width, y = (i - x) / width;
        x0 = Math.min(x0, x); x1 = Math.max(x1, x); y0 = Math.min(y0, y); y1 = Math.max(y1, y);
      }
      const R = reach, rc = world.layers.roadClass;
      for (let y = Math.max(0, y0 - R); y <= Math.min(height - 1, y1 + R); y++) {
        for (let x = Math.max(0, x0 - R); x <= Math.min(width - 1, x1 + R); x++) if (rc[y * width + x] !== 0 && !gate.has(y * width + x)) ring.push(y * width + x);
      }
    }
    return ring;
  });
}

/** A venue's gate may carry this many times its capacity before the crowd at the door counts as a jam. */
const GATE_SLACK = 2;

// Kept per list (the lists above are themselves kept), so each venue's has its own.
const asSet = new WeakMap<number[], Set<number>>();
function setOf(list: number[]): Set<number> {
  let s = asSet.get(list);
  if (!s) { s = new Set(list); asSet.set(list, s); }
  return s;
}
function ringSet(world: World, def: BigEventDef): Set<number> {
  return setOf(venueRing(world, def));
}

function gateSet(world: World, def: BigEventDef): Set<number> {
  return setOf(bigEventVenue(world, def).roads);
}

// Held tiles and waits from outside the big events (the drive-in's car cruise, sim/cruise.ts): it is no BigEventDef,
// but while its cars are out its loop is held as a marathon's course is, and a big event's session waits for it.
const holders: ((world: World) => readonly number[])[] = [];
const waits: ((world: World) => boolean)[] = [];
/** Register tiles held whatever big event is or isn't on (empty list: none now). */
export function setHeldTiles(f: (world: World) => readonly number[]): void { holders.push(f); }
/** Register something a big event's session waits for, as it waits for a stadium game. */
export function setEventWait(f: (world: World) => boolean): void { waits.push(f); }

/**
 * Whether tile `i` is held for the event under way: while it runs, its venue and the roads at its gates can't be
 * bulldozed (BulldozeCommand refuses with 'eventOn'). Nothing is held with no event running.
 */
export function heldForEvent(world: World, i: number): boolean {
  for (const f of holders) if (f(world).includes(i)) return true;
  const e = world.bigEvent;
  if (!e || e.phase !== 'running') return false;
  const def = defs.get(e.kind);
  if (!def) return false;
  if (def.held?.(world, i) || def.heldTiles?.(world).includes(i)) return true;
  const { venue } = bigEventVenue(world, def);
  if (!venue) return false;
  return gateSet(world, def).has(i) || world.buildingTilesAt(venue.tx, venue.ty).includes(i);
}

/**
 * Every tile held for the event under way (heldForEvent's, as a list); empty with none running. CommandHistory
 * checks each action against it: a held road must still be a road afterwards, a held building the same building.
 */
export function heldTiles(world: World): number[] {
  const others: number[] = [];
  for (const f of holders) others.push(...f(world));
  const e = world.bigEvent;
  if (!e || e.phase !== 'running') return others;
  const def = defs.get(e.kind);
  if (!def) return others;
  const out = [...others, ...(def.heldTiles?.(world) ?? [])];
  const { venue, roads } = bigEventVenue(world, def);
  if (venue) out.push(...roads, ...world.buildingTilesAt(venue.tx, venue.ty));
  return out;
}

/** Make a loaded event safe for this build: an unknown kind is dropped; the session index is clamped to the sessions there are. */
export function cleanLoadedBigEvent(world: World): void {
  const e = world.bigEvent;
  if (!e) return;
  const def = defs.get(e.kind);
  if (!def || (def.debugOnly && !debugOn)) { world.bigEvent = null; return; }   // a debug-only kind saved in debug: dropped for a normal player
  if (e.phase === 'running' && def.keepLoaded && !def.keepLoaded(world, e)) {
    world.budget.money += e.moneyPaid;
    // Back up to the cap, never below what the city holds (a save may be over the cap).
    const pc = world.budget.politicalCapital;
    world.budget.politicalCapital = Math.max(pc, Math.min(pcCap(world), pc + e.pcPaid));
    world.bigEvent = null;
    return;
  }
  if (e.phase === 'running') {
    const n = def.sessions.length;
    while (e.tallies.length < n) e.tallies.push(newTally());
    if (e.tallies.length > n) e.tallies.length = n;
    if (e.session >= n) e.session = n - 1;
  }
}

/** The targets while preparing (for the card), or null with no event preparing. */
export function bigEventTargets(world: World): BigEventTarget[] | null {
  const e = world.bigEvent;
  if (!e || e.phase !== 'preparing') return null;
  return defs.get(e.kind)?.targets(world) ?? null;
}

/** Whether every target is met, so the player may start now. */
export function readyToStart(world: World): boolean {
  const t = bigEventTargets(world);
  return t !== null && t.every((x) => x.done);
}

// ── Running ──────────────────────────────────────────────────────────────────

function newTally(): SessionTally {
  return { start: -1, judged: 0, wanted: 0, arrived: 0, seats: 0, stuckNow: 0, stuckSum: 0, pop: 0, jamSum: 0, nearSum: 0, medal: null };
}

/** Start the sessions now (the player, once ready; or the deadline). With no venue it is called off. */
export function startBigEvent(world: World): boolean {
  const e = world.bigEvent;
  if (!e || e.phase !== 'preparing') return false;
  const def = defs.get(e.kind)!;
  const { venue, roads } = bigEventVenue(world, def);
  // What isn't ready (BigEventDef.notReady) first, so a call-off for a missing venue says which (the Games: the stadium too).
  const lacking = def.notReady?.(world) ?? [];
  if (lacking.length > 0) e.missing = [...lacking];
  if ((!venue && !def.doors) || roads.length === 0 || lacking.length > 0) { finish(world, def, null); return true; }
  e.phase = 'running';
  if (venue) { e.tx = venue.tx; e.ty = venue.ty; }
  else { const at = e.course?.tiles[0] ?? roads[0]; e.tx = at % world.grid.width; e.ty = Math.floor(at / world.grid.width); }   // a course: its start/finish
  const tx = e.tx, ty = e.ty;
  e.session = 0;
  e.nextStart = world.tick;
  e.tallies = def.sessions.map(newTally);
  def.onStart?.(world, e);
  world.events.emit('bigEventStarted', { kind: e.kind, sessions: def.sessions.length, tx, ty });
  return true;
}

/** Ticks into the session under way, or −1 (between sessions, or not running). */
function sessionElapsed(world: World): number {
  const e = world.bigEvent;
  if (!e || e.phase !== 'running') return -1;
  const tally = e.tallies[e.session];
  if (!tally || tally.start < 0) return -1;
  const def = defs.get(e.kind);
  if (!def || !def.sessions[e.session]) return -1;
  const t = world.tick - tally.start;
  return t >= 0 && t < def.sessions[e.session].ticks ? t : -1;
}

/** Whether a session's crowd is out now: one under way and a road reaching the venue. */
export function bigSessionOn(world: World): boolean {
  const e = world.bigEvent;
  if (!e || world.tutorial || sessionElapsed(world) < 0) return false;
  const def = defs.get(e.kind);
  return def !== undefined && bigEventVenue(world, def).roads.length > 0;
}

/** The session's crowd now, 0–1: up over its ramp, level, down over its drain. */
export function sessionIntensity(world: World): number {
  const t = sessionElapsed(world);
  if (t < 0 || !bigSessionOn(world)) return 0;
  const s = defs.get(world.bigEvent!.kind)!.sessions[world.bigEvent!.session];
  const up = s.ramp > 0 ? (t + 1) / s.ramp : 1;
  const down = s.drain > 0 ? (s.ticks - t) / s.drain : 1;
  return Math.min(1, up, down);
}

/** The tick the whole event will end by (the sessions and breaks left), for holding stadium games back. */
function runEndTick(world: World, def: BigEventDef): number {
  const e = world.bigEvent!;
  let t = Math.max(world.tick, e.nextStart);
  for (let k = e.session; k < def.sessions.length; k++) {
    const tally = e.tallies[k];
    const start = tally.start >= 0 ? tally.start : t;
    t = start + def.sessions[k].ticks + (k < def.sessions.length - 1 ? def.breakTicks : 0);
  }
  return t;
}

/** Session `k`'s size (def.sessionSize, else its `size`, else 1). */
export function sessionSize(world: World, def: BigEventDef, k: number): number {
  const j = Math.max(0, Math.min(def.sessions.length - 1, k));
  return def.sessionSize ? def.sessionSize(world, j) : def.sessions[j]?.size ?? 1;
}

/** The places at session `k` (its size × the event's seats); the session under way when `k` is left out. */
export function sessionSeats(world: World, def: BigEventDef, k = world.bigEvent?.session ?? 0): number {
  return Math.round(def.seats(world) * sessionSize(world, def, k));
}

/** The places on the event's last and biggest session (for the card before a bid, and while preparing). */
export function biggestSessionSeats(world: World, def: BigEventDef): number {
  let n = 0;
  for (let k = 0; k < def.sessions.length; k++) n = Math.max(n, sessionSeats(world, def, k));
  return n;
}

/** Visitors in the seats on the last traffic pass of a session (0 otherwise). */
export function visitorsIn(world: World): number {
  const e = world.bigEvent;
  if (!e || !world.traffic || !bigSessionOn(world)) return 0;
  const def = defs.get(e.kind)!;
  return served(world, def, world.traffic.event.field);
}

// Visitors for the screen (the card, the pin, Inspect): taken after each whole traffic round, so a read while a round
// is spread over frames never sees the gates half filled. judgePass runs after the round in the tick and reads
// visitorsIn itself.
const shownVisitors = new WeakMap<World, number>();
onTrafficRound((world, data) => {
  const e = world.bigEvent;
  if (!e || !bigSessionOn(world)) { shownVisitors.set(world, 0); return; }
  const def = defs.get(e.kind)!;
  shownVisitors.set(world, served(world, def, data.event.field));
});

/**
 * Visitors in the places: at a venue, its share of its gates (servedAtDoors); at an event's own doors (the marathon's,
 * which no building shares, and may have unequal shares) each door's arrivals up to its places.
 */
function served(world: World, def: BigEventDef, field: { doorLoad: Float32Array; doorCap: Float32Array }): number {
  const { roads } = bigEventVenue(world, def);
  if (!def.doors) return servedAtDoors(roads, field, sessionSeats(world, def));
  let n = 0;
  for (const ri of roads) n += Math.min(field.doorLoad[ri], field.doorCap[ri]);
  return n;
}

/** Visitors in the seats after the last whole traffic round, for the screen (0 between sessions). */
export function visitorsShown(world: World): number {
  if (!bigSessionOn(world)) return 0;
  return shownVisitors.get(world) ?? visitorsIn(world);
}

function judgePass(world: World, def: BigEventDef, tally: SessionTally): void {
  if (!world.traffic) return;
  const field = world.traffic.event.field;
  const zone = world.layers.zone, dev = world.layers.devLevel, abandoned = world.layers.abandoned;
  const pop = BALANCE.growth.popPerLevel;
  let stuck = 0;
  const { zoned, zonedCount } = world.index;
  for (let q = 0; q < zonedCount; q++) {
    const i = zoned[q];
    if (zone[i] !== ZONE_R || dev[i] === 0 || abandoned[i] !== 0) continue;
    if (stuckInEventJam(world, i)) stuck += pop[dev[i]] ?? 0;
  }
  // Jam: how much of the crowd's road travel round the venue (within jamRing tiles, its gates left out: a crowd at
  // the door is expected) is on a road at capacity. A share of the crowd, so it is the same for a site with 4 roads
  // near it or 34, and what the player builds there counts: wider streets, more ways in, a station (walkers load no
  // road). For the result's line, the jammed travel by the venue against the city-wide jammed travel is kept too.
  const t = world.traffic, rc = world.layers.roadClass, load = BALANCE.leisure.event.jam.load, vol = t.event.volume;
  const ring = ringSet(world, def), gates = gateSet(world, def);
  let crowdNear = 0, jammedNear = 0, jammedAll = 0, gateCrowd = 0, gateOver = 0;
  const tiles = t.tiles;
  let crowdRail = 0, railOver = 0;
  for (let i = 0; i < vol.length; i++) {
    const v = vol[i];
    if (!(v > 0)) continue;
    // Track nodes (after the tiles): the crowd's riders over the track's capacity (engine: 250 a tile; the trains fill up).
    if (i >= tiles) {
      const railCap = t.rail.capacity[i - tiles];
      if (railCap > 0) { crowdRail += v; railOver += Math.min(v, Math.max(0, trafficVolume(t, i) - railCap)); }
      continue;
    }
    const cap = roadCapacity(rc[i]);
    if (!(cap > 0)) continue;
    // The crowd's cars over the road's capacity: all of the overflow if the crowd alone is more than that, else the
    // crowd's part of it. A road a little over capacity counts a little; widening it brings it down. Every road at
    // grade counts, highways too (engine on the owner's 235k city: its visitors came by highway, at 13× capacity).
    // A gate may take a crowd at the door up to GATE_SLACK × its capacity; only what is over that counts.
    const gate = gates.has(i);
    const over = Math.min(v, Math.max(0, trafficVolume(t, i) - load * cap * (gate ? GATE_SLACK : 1)));
    jammedAll += over;
    if (gate) { gateCrowd += v; gateOver += over; }
    else if (ring.has(i)) { crowdNear += v; jammedNear += over; }
  }
  // The gates weigh as one road tile between them (engine on the owner's 235k city: a car passing three gate tiles
  // was counted three times, and the gates were half the jam whatever the player built). Still counted, so a venue
  // reached only through its gates can't read 0%; more road sides (more gates) share the crowd and lower it.
  const nGates = Math.max(1, gates.size);
  crowdNear += gateCrowd / nGates;
  jammedNear += gateOver / nGates;
  // Visitors who walked in from a station were held up by no road: the jam is the drivers' (engine, #1051: at a site
  // where 86% walked in, the 14% still driving decided the medal on their own).
  const walked = Math.max(0, t.rail.eventWalkIn ?? 0), setOut = Math.max(walked, field.demand);
  const walkShare = setOut > 0 ? walked / setOut : 0;
  tally.walkSum = (tally.walkSum ?? 0) + walkShare;
  tally.trainFullSum = (tally.trainFullSum ?? 0) + (crowdRail > 0 ? railOver / crowdRail : 0);
  if (crowdNear > 0) tally.jamSum += (jammedNear / crowdNear) * (1 - walkShare);
  tally.nearSum = (tally.nearSum ?? 0) + (jammedAll > 0 ? jammedNear / jammedAll : 0);
  // The crowd's scale, once per event: about wantShare × the places set out (fewer in a small city), so the people a
  // full fairground would turn away aren't on its streets.
  const e = world.bigEvent!;
  const now = sessionIntensity(world);
  if (e.fanK === undefined && now > 0.05) {
    const size = sessionSize(world, def, e.session), wanted = field.demand + field.stranded, perScale = wanted / (now * def.fanScale * size);
    // Measured on whatever session this is, against its places; the later, bigger sessions scale up from it (× size).
    if (perScale > 0) e.fanK = Math.min(def.fanScale, def.wantShare * sessionSeats(world, def) / size / perScale);
  }
  tally.judged++;
  tally.stuckNow = stuck;
  tally.stuckSum += stuck;
  tally.seats = sessionSeats(world, def);
  tally.wanted = Math.max(tally.wanted, field.demand + field.stranded);
  tally.arrived = Math.max(tally.arrived, visitorsIn(world));
}

/** The share of those who could be seated who got in (1 if nobody wanted to come). */
export function tallyShare(t: SessionTally): number {
  const seatable = Math.min(t.wanted, t.seats);
  return seatable > 0 ? Math.min(1, t.arrived / seatable) : 1;
}

/** The mean share of the population stuck over the passes judged so far. */
export function tallyStuck(t: SessionTally): number {
  return t.judged > 0 && t.pop > 0 ? t.stuckSum / t.judged / t.pop : 0;
}

/** The mean share of the crowd's road travel spent in a jam, over the passes judged so far. */
export function tallyJam(t: SessionTally): number {
  return t.judged > 0 ? t.jamSum / t.judged : 0;
}

/** The mean share of the visitors setting out who came by train and walked in from a station. */
export function tallyWalk(t: SessionTally): number {
  return t.judged > 0 ? (t.walkSum ?? 0) / t.judged : 0;
}

/** The mean share of the crowd's rail travel on track over capacity: the trains to the venue were full. */
export function tallyTrainsFull(t: SessionTally): number {
  return t.judged > 0 ? (t.trainFullSum ?? 0) / t.judged : 0;
}

/** Of the jammed travel, the mean share by the gate (within jamRing tiles of the venue). */
export function tallyNear(t: SessionTally): number {
  return t.judged > 0 ? (t.nearSum ?? 0) / t.judged : 0;
}

export function sessionMedal(def: BigEventDef, t: SessionTally): Medal {
  // A day nobody could judge (the venue or its road gone) is never better than bronze: no free gold for bulldozing it.
  if (t.judged === 0 || t.lost) return 'bronze';
  if (def.medalOf) return def.medalOf(t);
  const fill = tallyShare(t), stuck = tallyStuck(t), jam = tallyJam(t), m = def.medals;
  const meets = (g: { fill: number; stuck: number; jam: number }) => fill >= g.fill && stuck <= g.stuck && jam <= g.jam;
  return meets(m.gold) ? 'gold' : meets(m.silver) ? 'silver' : 'bronze';
}

/** What cost the most over the sessions: residents stuck, visitors held up by the gate, or on the way; or nothing. */
export function mainCause(def: BigEventDef, tallies: readonly SessionTally[], medal: Medal): BigEventCause {
  if (medal === 'gold' || tallies.length === 0) return 'coped';
  if (def.causeOf) return def.causeOf(tallies, medal);
  const mean = (f: (t: SessionTally) => number) => tallies.reduce((sum, t) => sum + f(t), 0) / tallies.length;
  const stuck = mean(tallyStuck) / Math.max(1e-9, def.medals.silver.stuck);
  const jam = mean(tallyJam) / Math.max(1e-9, def.medals.silver.jam);
  if (stuck > jam) return 'stuck';
  // Many came by train and the trains were full: a second line, not another station (engine, #1056).
  if (mean(tallyWalk) >= 0.25 && mean(tallyTrainsFull) >= 0.2) return 'trains';
  return mean(tallyNear) >= 0.5 ? 'gate' : 'way';
}

/** The medal of the sessions' average (gold 3, silver 2, bronze 1; half rounds up). */
export function overallMedal(medals: readonly Medal[]): Medal {
  if (medals.length === 0) return 'bronze';
  const mean = medals.reduce((s, m) => s + MEDAL_POINTS[m], 0) / medals.length;
  return mean >= 2.5 ? 'gold' : mean >= 1.5 ? 'silver' : 'bronze';
}

function finish(world: World, def: BigEventDef, medal: Medal | null): void {
  const e = world.bigEvent!;
  e.phase = 'done';
  e.medal = medal;
  e.calledOff = medal === null;
  if (medal !== null) {
    const pay = def.rewards[medal];
    const { venue } = bigEventVenue(world, def);
    e.lift = false;
    if (venue) {
      const tiles = world.buildingTilesAt(venue.tx, venue.ty);
      const width = world.grid.width;
      let sx = 0, sy = 0;
      for (const i of tiles) { sx += i % width; sy += Math.floor(i / width); }
      if (tiles.length > 0) { e.liftX = sx / tiles.length; e.liftY = sy / tiles.length; e.lift = true; }
    }
    const points = def.liftPoints?.(world);
    if (points && points.length > 0) { e.lifts = points; e.liftX = points[0].x; e.liftY = points[0].y; e.lift = true; }
    e.cause = mainCause(def, e.tallies, medal);
    const share = pay.pcShare * (e.repeat ? def.repeatPcMult : 1) * (def.pcMult?.(world, e) ?? 1);
    e.pcReward = share > 0 ? changePc(world, share * pcCap(world), 'bigEvent', venue ? { tx: venue.tx, ty: venue.ty } : {}) : 0;
    e.payoffUntil = world.tick + def.boostDays * ticksPerDay();
  } else {
    e.payoffUntil = world.tick;
  }
  const wasBest = bestMedal(world.bigEventLog[e.kind]);   // before this medal is recorded
  recordMedal(world, e.kind, medal);
  if (medal === null && e.missing && e.missing.length > 0) world.bigEventLog[e.kind]!.lacked = [...e.missing];
  def.onFinish?.(world, e);
  world.events.emit('bigEventEnded', { kind: e.kind, medal, wasBest, pc: e.pcReward, boostDays: medal !== null ? def.boostDays : 0, tx: e.tx, ty: e.ty });
}

/**
 * One tick (EventDaySystem, before the stadium's clock): the deadline, the sessions and their judging, holding
 * stadium games back, and clearing a finished event once its payoff has run. Nothing at all with no event.
 */
export function tickBigEvents(world: World): void {
  const e = world.bigEvent;
  if (!e || world.tutorial) return;
  const def = defs.get(e.kind);
  if (!def) return;
  if (e.phase === 'preparing') {
    def.preparing?.(world);
    if (world.bigEvent === e && world.tick >= e.deadlineTick) startBigEvent(world);
    return;
  }
  if (e.phase === 'done') {
    if (world.tick >= e.payoffUntil) world.bigEvent = null;
    return;
  }
  // Running.
  const tally = e.tallies[e.session];
  if (!tally || !def.sessions[e.session]) { cleanLoadedBigEvent(world); return; }
  if (tally.start < 0) {
    if (world.tick < e.nextStart) { holdStadium(world, def); return; }
    if (eventOn(world) || waits.some((f) => f(world))) return;   // a stadium game is on (or a car cruise, sim/cruise.ts): the session waits for it to end
    tally.start = world.tick;
    tally.pop = Math.max(1, world.stats.population);
    def.onSessionStart?.(world, e.session);
    world.events.emit('bigEventSession', { kind: e.kind, session: e.session, of: def.sessions.length, start: true, medal: null, tx: e.tx, ty: e.ty });
  }
  holdStadium(world, def);
  const t = world.tick - tally.start;
  if (t < def.sessions[e.session].ticks) {
    if (!bigSessionOn(world)) { tally.lost = true; return; }   // the venue or its road went: this day is bronze
    if (world.tick % BALANCE.transit.flowInterval === 0) { judgePass(world, def, tally); def.judge?.(world, tally); }
    return;
  }
  // The session is over.
  tally.medal = sessionMedal(def, tally);
  world.events.emit('bigEventSession', { kind: e.kind, session: e.session, of: def.sessions.length, start: false, medal: tally.medal, tx: e.tx, ty: e.ty });
  if (e.session + 1 < def.sessions.length) {
    e.session++;
    e.nextStart = world.tick + def.breakTicks;
  } else {
    finish(world, def, def.resultOf ? def.resultOf(world, e) : overallMedal(e.tallies.map((x) => x.medal ?? 'bronze')));
  }
}

/**
 * While running, no stadium game starts: one due before the end waits until a quarter of a gap after it. After the
 * Games, one due within that quarter gap waits too, so the closing is not followed by a kick-off at once.
 */
function holdStadium(world: World, def: BigEventDef): void {
  const clock = world.eventClock;
  if (!clock || eventOn(world)) return;
  const end = runEndTick(world, def);
  const back = end + Math.round(BALANCE.leisure.event.gapMin / 4);
  if (clock.start < (def.kind === 'games' ? back : end)) clock.start = back;
}

// ── Rewards ──────────────────────────────────────────────────────────────────

interface Payoff { def: BigEventDef; medal: Medal; x: number; y: number; lift: boolean; lifts?: { x: number; y: number }[] }

/** The payoffs running now: the event that just ended, and any before it that still had time left at the next bid. */
function payoffs(world: World): Payoff[] {
  const out: Payoff[] = [];
  const e = world.bigEvent;
  if (e && e.phase === 'done' && e.medal !== null && world.tick < e.payoffUntil) {
    const def = defs.get(e.kind);
    if (def) out.push({ def, medal: e.medal, x: e.liftX, y: e.liftY, lift: e.lift !== false, lifts: e.lifts });   // false: no venue when it ended, so no lift (never on the map's corner)
  }
  for (const kind in world.bigEventLog) {
    const rec = world.bigEventLog[kind as BigEventKind]!, def = defs.get(kind as BigEventKind), p = rec.payoff;
    if (def && p && rec.medal !== null && world.tick < p.until) out.push({ def, medal: rec.medal, x: p.liftX, y: p.liftY, lift: p.lift, lifts: p.lifts });
  }
  return out;
}

/**
 * Log a finished event of `kind`: its medal (null: called off), one more held if it won one, and the best medal so
 * far, which a worse medal or a call-off never lowers (it sets the lasting bonus).
 */
export function recordMedal(world: World, kind: BigEventKind, medal: Medal | null): void {
  const rec = world.bigEventLog[kind];
  const was = bestMedal(rec);
  const best = medal !== null && (was === null || MEDAL_POINTS[medal] >= MEDAL_POINTS[was]) ? medal : was;
  world.bigEventLog[kind] = { tick: world.tick, medal, held: (rec?.held ?? 0) + (medal !== null ? 1 : 0), ...(best ? { best } : {}) };
}

/** The city's best medal in a kind: the record's `best`, or for a save from before it, its last medal. */
export function bestMedal(rec: BigEventRecord | undefined): Medal | null {
  return rec ? rec.best ?? rec.medal : null;
}

/** A kind's lasting bonus now: from its best medal (nothing for a kind with no medal or no lasting prize). */
export function lastingBonus(world: World, kind: BigEventKind): { medal: Medal; spending: number; lift: number; shops: number; pc: number } | null {
  const def = defs.get(kind), medal = bestMedal(world.bigEventLog[kind]);
  const l = medal && def?.rewards[medal].lasting;
  return medal && l ? { medal, spending: l.spending, lift: l.lift, shops: l.shops ?? 1, pc: l.pc ?? 1 } : null;
}

/**
 * The passive political capital gain × this (politics.ts regenPerTick, gains only): 1 + each kind's lasting `pc` − 1.
 * Exactly 1 with no lasting PC bonus. It belongs to the medal: no venue needed.
 */
export function bigEventPcMult(world: World): number {
  let m = 1;
  for (const kind in world.bigEventLog) { const l = lastingBonus(world, kind as BigEventKind); if (l) m += l.pc - 1; }
  return m;
}
setRegenBonus(bigEventPcMult);

/** The lasting land value lift at tile (x, y) and the kind it comes from (Inspect's reason), or null with none there. */
export function lastingLiftAt(world: World, x: number, y: number): { kind: BigEventKind; medal: Medal; points: number } | null {
  let best: { kind: BigEventKind; medal: Medal; points: number } | null = null;
  for (const kind in world.bigEventLog) {
    const k = kind as BigEventKind, l = lastingBonus(world, k), def = defs.get(k);
    if (!l || !def || !(l.lift > 0)) continue;
    const at = standingVenue(world, def);
    if (!at) continue;
    const points = liftAt({ x: at.x, y: at.y, amount: l.lift, radius: def.rewards[l.medal].lasting?.radius ?? def.liftRadius }, x, y);
    if (points > (best?.points ?? 0)) best = { kind: k, medal: l.medal, points };
  }
  return best;
}

/** Whether a kind's lasting lift would go with its venue (it has one now, and the venue stands): for a warning before a demolition. */
export function lastingLiftOnVenue(world: World, kind: BigEventKind): number {
  const l = lastingBonus(world, kind);
  return l && l.lift > 0 ? l.lift : 0;
}

/** The middle of a kind's venue standing now (its lasting lift is there), or null with none built. Kept per World.layoutKey (it reads the buildings only). */
const venueAt = new WeakMap<World, PerVenue<{ at: { x: number; y: number } | null }>>();
function standingVenue(world: World, def: BigEventDef): { x: number; y: number } | null {
  return perVenue(venueAt, world, venueKey(def.venueKinds), () => {
    let at: { x: number; y: number } | null = null;
    const b = venueOfKinds(world, def.venueKinds).venue;
    if (b) {
      const tiles = world.buildingTilesAt(b.tx, b.ty), W = world.grid.width;
      let sx = 0, sy = 0;
      for (const i of tiles) { sx += i % W; sy += Math.floor(i / W); }
      if (tiles.length > 0) at = { x: sx / tiles.length, y: sy / tiles.length };
    }
    return { at };
  }).at;
}

/**
 * Each kind's bonus now: the bigger of its short boom (if running) and its lasting level, for spending and for the
 * lift (the boom's lift at the venue as it was; the lasting one at the venue standing now, none if it was demolished).
 */
type Lift = { x: number; y: number; amount: number; radius: number };
/**
 * Each kind's bonus. Spending and shops: the bigger of its boom and its lasting level. Lifts: the boom's round each of
 * its points, and the lasting one round the building it stands on; where these overlap a tile takes the biggest
 * (bigEventLifts), so they never add up on a tile. A lift that is not an event's own does add to them: the Games'
 * monument lifts as a leisure building (sim/gamesVenues.ts, leisure.setLeisureLandValue), so in the boom's year a tile
 * by a venue can take both (CITY-ONCALL, by the pool: 97 with neither, 111 with the boom, 167 with a gold monument too).
 */
function bonuses(world: World): { spending: number; shops: number; lift: Lift | null; lifts: Lift[] }[] {
  const per = new Map<BigEventKind, { spending: number; shops: number; lift: Lift | null; lifts: Lift[] }>();
  const best = (a: Lift | null, b: Lift | null) => ((b?.amount ?? 0) > (a?.amount ?? 0) ? b : a);
  for (const p of payoffs(world)) {
    const r = p.def.rewards[p.medal], had = per.get(p.def.kind);
    const pts = p.lift && r.lift > 0 ? (p.lifts && p.lifts.length > 0 ? p.lifts : [{ x: p.x, y: p.y }]) : [];
    const lifts = pts.map((q) => ({ x: q.x, y: q.y, amount: r.lift, radius: p.def.liftRadius }));
    per.set(p.def.kind, { spending: Math.max(had?.spending ?? 1, r.spending), shops: had?.shops ?? 1, lift: best(had?.lift ?? null, lifts[0] ?? null), lifts: [...(had?.lifts ?? []), ...lifts] });
  }
  for (const kind in world.bigEventLog) {
    const k = kind as BigEventKind, l = lastingBonus(world, k), def = defs.get(k);
    if (!l || !def) continue;
    const had = per.get(k), at = l.lift > 0 ? standingVenue(world, def) : null;
    const lift = at ? { x: at.x, y: at.y, amount: l.lift, radius: def.rewards[l.medal].lasting?.radius ?? def.liftRadius } : null;
    per.set(k, { spending: Math.max(had?.spending ?? 1, l.spending), shops: Math.max(had?.shops ?? 1, l.shops), lift: best(had?.lift ?? null, lift), lifts: [...(had?.lifts ?? []), ...(lift ? [lift] : [])] });
  }
  // A kind with one lift point (the fair, the marathon) keeps one lift, the bigger of its boom and its lasting one, as
  // always. Only a kind with several points (BigEventDef.liftPoints: the Games) keeps them all.
  for (const [k, b] of per) if (!defs.get(k)?.liftPoints) b.lifts = b.lift ? [b.lift] : [];
  return [...per.values()];
}

/**
 * Tax from shops × this (EconomySystem, on top of the shop ordinances): exactly 1 with no lasting shop bonus; kinds
 * add up as for spending.
 */
export function bigEventShopMult(world: World): number {
  if (Object.keys(world.bigEventLog).length === 0) return 1;
  return bonuses(world).reduce((sum, b) => sum + (b.shops - 1), 1);
}

/** What the events' shop bonus added to tax this tick, before the tax level (EconomySystem notes it; the money breakdown shows it). */
const shopExtra = new WeakMap<World, number>();
export function noteEventShopTax(world: World, extra: number): void { shopExtra.set(world, extra); }
export function eventShopTax(world: World): number { return shopExtra.get(world) ?? 0; }

/**
 * Visitor spending × this: exactly 1 with no event ever won. Each kind gives the bigger of its boom and its lasting
 * level; different kinds add up (a fair's and a marathon's +10% are +20%), repeats of one kind never do.
 */
export function bigEventSpendingMult(world: World): number {
  if (!world.bigEvent && Object.keys(world.bigEventLog).length === 0) return 1;
  return bonuses(world).reduce((sum, b) => sum + (b.spending - 1), 1);
}

/** The land value lift round a venue (the biggest of the kinds'), or null. */
export function bigEventLift(world: World): { x: number; y: number; amount: number; radius: number } | null {
  let best: { x: number; y: number; amount: number; radius: number } | null = null;
  for (const b of bonuses(world)) if (b.lift && b.lift.amount > (best?.amount ?? 0)) best = b.lift;
  return best;
}

/** Every lift running now, of every kind (LandValueSystem takes the biggest at each tile). Empty with none. */
export function bigEventLifts(world: World): Lift[] {
  if (!world.bigEvent && Object.keys(world.bigEventLog).length === 0) return NO_LIFTS;
  const out: Lift[] = [];
  for (const b of bonuses(world)) out.push(...b.lifts);
  return out;
}
const NO_LIFTS: Lift[] = [];

/** The lift at tile (x, y): `amount` at the venue's middle, fading to 0 at `radius`. */
export function liftAt(lift: { x: number; y: number; amount: number; radius: number }, x: number, y: number): number {
  const d = Math.hypot(x - lift.x, y - lift.y);
  return d >= lift.radius ? 0 : lift.amount * (1 - d / lift.radius);
}

// ── The crowd: the stadium's `event` market, with the session's venue as its doors ──

addDoorProvider((world, market, add) => {
  if (market !== 'event' || !bigSessionOn(world)) return;
  const def = defs.get(world.bigEvent!.kind)!;
  const { roads } = bigEventVenue(world, def);
  const seats = sessionSeats(world, def);
  const shares = def.doorShares?.(world, roads), heads = def.doorHandicaps?.(world, roads);
  // The Games' heads steer the crowd between venues; they are not travel, so they leave the reach alone (DoorProvider `steer`).
  roads.forEach((ri, k) => add(ri, seats * (shares ? shares[k] : 1 / roads.length), heads?.[k] ?? 0, heads !== undefined));
});

// The market's scale: a session's (× its fanScale) while one is on, else the stadium's (sim/eventDays.ts).
// Registered after eventDays' own (this module imports it), so this one stands.
setMarketScale('event', (world) => {
  if (bigSessionOn(world)) {
    const e = world.bigEvent!, def = defs.get(e.kind)!;
    return sessionIntensity(world) * (e.fanK ?? def.fanScale) * sessionSize(world, def, e.session);
  }
  return eventIntensity(world);
});

addTripProvider((world, market, add) => {
  if (market !== 'event' || !bigSessionOn(world)) return;
  const def = defs.get(world.bigEvent!.kind)!;
  const scale = sessionIntensity(world);
  if (!(def.touristFans > 0) || !(scale > 0)) return;
  const gates = gatewayRoads(world);
  let total = 0;
  for (const g of gates) total += g.capacity;
  if (!(total > 0)) return;
  const fans = Math.min(total, def.touristFans) * scale;
  for (const g of gates) for (const ri of g.roads) add(ri, fans * g.capacity / total / g.roads.length, g.level);
});

// The crowd passes in an afternoon: land value and the road hierarchy see only its overflow, as at the stadium.
setExtraCrowd(bigSessionOn);

/** A game year in days, for kinds that use it. */
export const YEAR_DAYS = DAYS_PER_YEAR;
