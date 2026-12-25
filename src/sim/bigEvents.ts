// Big events (EVENTS_DESIGN.md "Rules every event shares"; design note docs/EVENT_SYSTEM.md): the county fair
// first, the marathon and the Herculean Games later. DEBUG ONLY until the owner approves each one: only the
// ?debug=true card can bid, so for a normal player world.bigEvent stays null and every hook below is a no-op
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
import { isAccessRoad } from './roadRules';
import { addDoorProvider, addTripProvider, setMarketScale, servedAtDoors, roadCapacity, trafficVolume } from './TrafficData';
import { gatewayRoads } from './leisureTraffic';
import { eventOn, eventIntensity, stuckInEventJam, setExtraCrowd } from './eventDays';
import { changePc, pcCap } from './politics';
import { DAYS_PER_YEAR } from './established';

export type BigEventKind = 'fair';
export type Medal = 'gold' | 'silver' | 'bronze';
export const MEDAL_POINTS: Record<Medal, number> = { gold: 3, silver: 2, bronze: 1 };

export interface BigEventReward {
  /** Share of the PC cap paid (may take PC over the cap, where it fades as other rewards do). */
  pcShare: number;
  /** Visitor spending × this for `boostDays`. */
  spending: number;
  /** Land value + this at the venue, fading to 0 at `liftRadius` tiles, for `boostDays`. */
  lift: number;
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
  repeatPcMult: number;
  /** Busy sessions in order (ticks, ramp, drain), and the ticks between them. */
  sessions: readonly { ticks: number; ramp: number; drain: number }[];
  breakTicks: number;
  /** Building kinds that host it. */
  venueKinds: readonly number[];
  /** Seats over all venues, homes' visitors × fansPerLevel, tourists at the gateways (at full intensity). */
  seats: (world: World) => number;
  fanScale: number;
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
  /** The share of the venue's streets the crowd jammed, summed over the passes (÷ judged = the mean). */
  jamSum: number;
  medal: Medal | null;
}

export interface BigEventState {
  kind: BigEventKind;
  phase: 'preparing' | 'running' | 'done';
  bidTick: number;
  deadlineTick: number;
  moneyPaid: number;
  pcPaid: number;
  /** A repeat of a kind the city has held before (its PC reward is × repeatPcMult). */
  repeat: boolean;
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
}

/** The last event of a kind the city held: when it ended and how it went. */
export interface BigEventRecord { tick: number; medal: Medal | null; held: number }

const ticksPerDay = () => BALANCE.ticksPerDay;
const defs = new Map<BigEventKind, BigEventDef>();

/** Add (or replace) a kind's rules. The fair registers itself in sim/countyFair.ts; tests may register their own. */
export function registerBigEvent(def: BigEventDef): void { defs.set(def.kind, def); }
export function bigEventDef(kind: BigEventKind): BigEventDef | undefined { return defs.get(kind); }

// ── Offer and bid ────────────────────────────────────────────────────────────

export type BidBlocker = 'unknown' | 'tutorial' | 'running' | 'population' | 'wait' | 'money' | 'pc';

export function bidPcCost(world: World, def: BigEventDef): number {
  return Math.round(def.bidPcShare * pcCap(world));
}

/** Days until the kind can be bid for again (0: it can). */
export function repeatWaitDays(world: World, def: BigEventDef): number {
  const rec = world.bigEventLog[def.kind];
  if (!rec) return 0;
  return Math.max(0, Math.ceil((rec.tick + def.repeatDays * ticksPerDay() - world.tick) / ticksPerDay()));
}

/** Why the city cannot bid for `kind` now, or null if it can. */
export function bidBlocker(world: World, kind: BigEventKind): BidBlocker | null {
  const def = defs.get(kind);
  if (!def) return 'unknown';
  if (world.tutorial) return 'tutorial';
  if (world.bigEvent) return 'running';
  if (world.stats.population < def.minPopulation) return 'population';
  if (repeatWaitDays(world, def) > 0) return 'wait';
  if (world.budget.money < def.bidMoney(world)) return 'money';
  if (world.budget.politicalCapital < bidPcCost(world, def)) return 'pc';
  return null;
}

/** Bid: pay, and start preparing. False, changing nothing, if bidBlocker says no. */
export function bidBigEvent(world: World, kind: BigEventKind): boolean {
  if (bidBlocker(world, kind) !== null) return false;
  const def = defs.get(kind)!;
  const money = def.bidMoney(world), pc = bidPcCost(world, def);
  world.budget.money -= money;
  changePc(world, -pc, 'bigEvent');
  world.bigEvent = {
    kind, phase: 'preparing', bidTick: world.tick, deadlineTick: world.tick + def.prepDays * ticksPerDay(),
    moneyPaid: money, pcPaid: pc, repeat: (world.bigEventLog[kind]?.held ?? 0) > 0,
    session: 0, nextStart: -1, tallies: [], tx: -1, ty: -1,
    medal: null, calledOff: false, pcReward: 0, payoffUntil: -1, liftX: 0, liftY: 0,
  };
  world.events.emit('bigEventBid', { kind, deadlineTick: world.bigEvent.deadlineTick, money, pc });
  return true;
}

// ── Venues ───────────────────────────────────────────────────────────────────

const venueCache = new WeakMap<World, { edits: number; kind: BigEventKind; venue: BuildingEntity | null; roads: number[] }>();

/** The event's venue (the first building of its venue kinds) and the streets and avenues that reach it. */
export function bigEventVenue(world: World, def: BigEventDef): { venue: BuildingEntity | null; roads: number[] } {
  let c = venueCache.get(world);
  if (!c || c.edits !== world.grid.edits || c.kind !== def.kind) {
    const venue = world.buildings.find((b) => def.venueKinds.includes(b.kind)) ?? null;
    c = { edits: world.grid.edits, kind: def.kind, venue, roads: venue ? world.buildingAccessRoads(venue.tx, venue.ty) : [] };
    venueCache.set(world, c);
  }
  return c;
}

const ringCache = new WeakMap<World, { edits: number; kind: BigEventKind; ring: number[] }>();

/** Road tiles within def.jamRing tiles of the venue (its streets, for jam time), leaving out its gates: a crowd at the door is expected. */
export function venueRing(world: World, def: BigEventDef): number[] {
  let c = ringCache.get(world);
  if (!c || c.edits !== world.grid.edits || c.kind !== def.kind) {
    const { venue, roads: gates } = bigEventVenue(world, def);
    const ring: number[] = [];
    const gate = new Set(gates);
    if (venue) {
      const { width, height } = world.grid;
      let x0 = width, y0 = height, x1 = -1, y1 = -1;
      for (const i of world.buildingTilesAt(venue.tx, venue.ty)) {
        const x = i % width, y = (i - x) / width;
        x0 = Math.min(x0, x); x1 = Math.max(x1, x); y0 = Math.min(y0, y); y1 = Math.max(y1, y);
      }
      const R = def.jamRing, rc = world.layers.roadClass;
      for (let y = Math.max(0, y0 - R); y <= Math.min(height - 1, y1 + R); y++) {
        for (let x = Math.max(0, x0 - R); x <= Math.min(width - 1, x1 + R); x++) if (isAccessRoad(rc[y * width + x]) && !gate.has(y * width + x)) ring.push(y * width + x);
      }
    }
    c = { edits: world.grid.edits, kind: def.kind, ring };
    ringCache.set(world, c);
  }
  return c.ring;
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
  return { start: -1, judged: 0, wanted: 0, arrived: 0, seats: 0, stuckNow: 0, stuckSum: 0, pop: 0, jamSum: 0, medal: null };
}

/** Start the sessions now (the player, once ready; or the deadline). With no venue it is called off. */
export function startBigEvent(world: World): boolean {
  const e = world.bigEvent;
  if (!e || e.phase !== 'preparing') return false;
  const def = defs.get(e.kind)!;
  const { venue, roads } = bigEventVenue(world, def);
  if (!venue || roads.length === 0) { finish(world, def, null); return true; }
  e.phase = 'running';
  e.tx = venue.tx; e.ty = venue.ty;
  e.session = 0;
  e.nextStart = world.tick;
  e.tallies = def.sessions.map(newTally);
  world.events.emit('bigEventStarted', { kind: e.kind, sessions: def.sessions.length, tx: venue.tx, ty: venue.ty });
  return true;
}

/** Ticks into the session under way, or −1 (between sessions, or not running). */
function sessionElapsed(world: World): number {
  const e = world.bigEvent;
  if (!e || e.phase !== 'running') return -1;
  const tally = e.tallies[e.session];
  if (!tally || tally.start < 0) return -1;
  const def = defs.get(e.kind)!;
  const t = world.tick - tally.start;
  return t >= 0 && t < def.sessions[e.session].ticks ? t : -1;
}

/** Whether a session's crowd is out now: one under way and a road reaching the venue. */
export function bigSessionOn(world: World): boolean {
  const e = world.bigEvent;
  if (!e || world.tutorial || sessionElapsed(world) < 0) return false;
  return bigEventVenue(world, defs.get(e.kind)!).roads.length > 0;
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

/** Visitors in the seats on the last traffic pass of a session (0 otherwise). */
export function visitorsIn(world: World): number {
  const e = world.bigEvent;
  if (!e || !world.traffic || !bigSessionOn(world)) return 0;
  const def = defs.get(e.kind)!;
  return servedAtDoors(bigEventVenue(world, def).roads, world.traffic.event.field, def.seats(world));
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
  // Jam time: the crowd's own jam on the venue's streets (the stadium's rule: at capacity, and the crowd alone
  // fills it), not the city's everyday congestion.
  const ring = venueRing(world, def);
  if (ring.length > 0) {
    const t = world.traffic, rc = world.layers.roadClass, jam = BALANCE.leisure.event.jam;
    let jammed = 0;
    for (const i of ring) {
      const cap = roadCapacity(rc[i]);
      if (trafficVolume(t, i) >= jam.load * cap && t.event.volume[i] >= jam.eventShare * cap) jammed++;
    }
    tally.jamSum += jammed / ring.length;
  }
  tally.judged++;
  tally.stuckNow = stuck;
  tally.stuckSum += stuck;
  tally.seats = def.seats(world);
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

/** The mean share of the venue's streets the crowd jammed, over the passes judged so far. */
export function tallyJam(t: SessionTally): number {
  return t.judged > 0 ? t.jamSum / t.judged : 0;
}

export function sessionMedal(def: BigEventDef, t: SessionTally): Medal {
  const fill = tallyShare(t), stuck = tallyStuck(t), jam = tallyJam(t), m = def.medals;
  const meets = (g: { fill: number; stuck: number; jam: number }) => fill >= g.fill && stuck <= g.stuck && jam <= g.jam;
  return meets(m.gold) ? 'gold' : meets(m.silver) ? 'silver' : 'bronze';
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
    if (venue) {
      const tiles = world.buildingTilesAt(venue.tx, venue.ty);
      const width = world.grid.width;
      let sx = 0, sy = 0;
      for (const i of tiles) { sx += i % width; sy += Math.floor(i / width); }
      e.liftX = sx / Math.max(1, tiles.length); e.liftY = sy / Math.max(1, tiles.length);
    }
    const share = pay.pcShare * (e.repeat ? def.repeatPcMult : 1);
    e.pcReward = share > 0 ? changePc(world, share * pcCap(world), 'bigEvent', venue ? { tx: venue.tx, ty: venue.ty } : {}) : 0;
    e.payoffUntil = world.tick + def.boostDays * ticksPerDay();
  } else {
    e.payoffUntil = world.tick;
  }
  const rec = world.bigEventLog[e.kind];
  world.bigEventLog[e.kind] = { tick: world.tick, medal, held: (rec?.held ?? 0) + (medal !== null ? 1 : 0) };
  world.events.emit('bigEventEnded', { kind: e.kind, medal, pc: e.pcReward, boostDays: medal !== null ? def.boostDays : 0, tx: e.tx, ty: e.ty });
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
    if (world.tick >= e.deadlineTick) startBigEvent(world);
    return;
  }
  if (e.phase === 'done') {
    if (world.tick >= e.payoffUntil) world.bigEvent = null;
    return;
  }
  // Running.
  const tally = e.tallies[e.session];
  if (tally.start < 0) {
    if (world.tick < e.nextStart) { holdStadium(world, def); return; }
    if (eventOn(world)) return;   // a stadium game is on: the session waits for it to end
    tally.start = world.tick;
    tally.pop = Math.max(1, world.stats.population);
    world.events.emit('bigEventSession', { kind: e.kind, session: e.session, of: def.sessions.length, start: true, medal: null, tx: e.tx, ty: e.ty });
  }
  holdStadium(world, def);
  const t = world.tick - tally.start;
  if (t < def.sessions[e.session].ticks) {
    if (world.tick % BALANCE.transit.flowInterval === 0 && bigSessionOn(world)) judgePass(world, def, tally);
    return;
  }
  // The session is over.
  tally.medal = sessionMedal(def, tally);
  world.events.emit('bigEventSession', { kind: e.kind, session: e.session, of: def.sessions.length, start: false, medal: tally.medal, tx: e.tx, ty: e.ty });
  if (e.session + 1 < def.sessions.length) {
    e.session++;
    e.nextStart = world.tick + def.breakTicks;
  } else {
    finish(world, def, overallMedal(e.tallies.map((x) => x.medal ?? 'bronze')));
  }
}

/** While running, no stadium game starts: one due before the end waits until a quarter of a gap after it. */
function holdStadium(world: World, def: BigEventDef): void {
  const clock = world.eventClock;
  if (!clock || eventOn(world)) return;
  const end = runEndTick(world, def);
  if (clock.start < end) clock.start = end + Math.round(BALANCE.leisure.event.gapMin / 4);
}

// ── Rewards ──────────────────────────────────────────────────────────────────

/** Visitor spending × this: exactly 1 with no event payoff running. */
export function bigEventSpendingMult(world: World): number {
  const e = world.bigEvent;
  if (!e || e.phase !== 'done' || e.medal === null || world.tick >= e.payoffUntil) return 1;
  return defs.get(e.kind)?.rewards[e.medal].spending ?? 1;
}

/** The land value lift round the venue while the payoff runs, or null. */
export function bigEventLift(world: World): { x: number; y: number; amount: number; radius: number } | null {
  const e = world.bigEvent;
  if (!e || e.phase !== 'done' || e.medal === null || world.tick >= e.payoffUntil) return null;
  const def = defs.get(e.kind);
  const amount = def?.rewards[e.medal].lift ?? 0;
  return def && amount > 0 ? { x: e.liftX, y: e.liftY, amount, radius: def.liftRadius } : null;
}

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
  const seats = def.seats(world);
  for (const ri of roads) add(ri, seats / roads.length);
});

// The market's scale: a session's (× its fanScale) while one is on, else the stadium's (sim/eventDays.ts).
// Registered after eventDays' own (this module imports it), so this one stands.
setMarketScale('event', (world) => {
  if (bigSessionOn(world)) return sessionIntensity(world) * defs.get(world.bigEvent!.kind)!.fanScale;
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
