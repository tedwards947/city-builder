// The festival (LATE_GAME_DESIGN.md §2): the first big event with a deadline. A PROTOTYPE, reachable only
// from the ?debug=true panel: nothing here runs unless a bid was made, so a city that never bids plays
// exactly as before (world.festival stays null, and the two hooks below give ×1 and +0).
//
//   THE BID    A city of `minPopulation` residents or more (the debug panel may lower it) bids: it pays
//              `bidMoney` and `bidPcShare` of its PC cap. The festival is awarded at once.
//   THE YEAR   It has `days` game days (a game year) to meet three targets, shown on a quest-log card:
//                - a stadium;
//                - `parkTiles` tiles of park within `parkRadius` tiles of it (any park: 1×1, mid, big, beach);
//                - `smoothEvents` smooth event days at the stadium while the bid runs (sim/eventDays.ts:
//                  most seatable fans in, few residents stuck), so the crowd's traffic is the real test.
//                  Event days are 180–450 days apart, so a bid brings the next one to within
//                  `eventWithinDays` (a stadium built after the bid holds its first 75 days after it opens).
//   SUCCESS    The moment all three are met, the festival is held: visitor spending × `success.spending`
//              for `success.boostDays`, `success.pcShare` of the PC cap, and land value + `success.lift`
//              within `liftRadius` of the stadium for the same days (fading to nothing at the edge).
//   SHORTFALL  If the year runs out first, it is held anyway and goes badly: the smaller `shortfall`
//              payoff, and the press toast. Never game over.
//
// The state is world.festival. A prototype: it is not saved (a reload drops a bid in progress).

import type { World } from './World';
import { BALANCE } from '../data/balance';
import { BUILDING_PARK, BUILDING_MID_PARK, BUILDING_BIG_PARK, BUILDING_BEACH_PARK } from './constants';
import { footprintTiles } from './buildingShapes';
import { eventVenue } from './eventDays';
import { changePc, pcCap } from './politics';
import { DAYS_PER_YEAR } from './established';

export const FESTIVAL = {
  minPopulation: 100_000,
  bidMoney: 250_000,
  bidPcShare: 0.25,
  days: DAYS_PER_YEAR,
  parkTiles: 12,
  parkRadius: 10,
  smoothEvents: 1,
  /** A bid brings the stadium's next event day to no later than this many days away (events are 180–450 days apart). */
  eventWithinDays: 120,
  liftRadius: 14,
  success: { spending: 1.5, boostDays: 180, pcShare: 0.5, lift: 30 },
  shortfall: { spending: 1.15, boostDays: 60, pcShare: 0.1, lift: 0 },
};

const PARKS: readonly number[] = [BUILDING_PARK, BUILDING_MID_PARK, BUILDING_BIG_PARK, BUILDING_BEACH_PARK];

export interface FestivalState {
  /** 'bid': the year is running; 'held': it ended, well or badly, and its payoff may still run. */
  phase: 'bid' | 'held';
  bidTick: number;
  deadlineTick: number;
  /** Smooth event days counted so far, and the tick of the last event result seen. */
  smooth: number;
  lastEventTick: number;
  /** Once held: whether all targets were met, and until when the payoff runs (tick). */
  success: boolean;
  payoffUntil: number;
  /** The stadium's middle when the festival was held, for the land value lift. */
  liftX: number;
  liftY: number;
}

export interface FestivalTargets {
  stadium: boolean;
  parks: number; parksNeeded: number;
  smooth: number; smoothNeeded: number;
  daysLeft: number;
}

const ticksPerDay = () => BALANCE.ticksPerDay;

/** Why the city cannot bid now, or null if it can. `minPopulation` may be lowered by the debug panel. */
export function bidBlocker(world: World, minPopulation = FESTIVAL.minPopulation): 'running' | 'population' | 'money' | 'pc' | null {
  if (world.festival?.phase === 'bid') return 'running';
  if (world.stats.population < minPopulation) return 'population';
  if (world.budget.money < FESTIVAL.bidMoney) return 'money';
  if (world.budget.politicalCapital < bidPcCost(world)) return 'pc';
  return null;
}

export function bidPcCost(world: World): number {
  return Math.round(FESTIVAL.bidPcShare * pcCap(world));
}

/** Bid for the festival (debug panel). Returns false, changing nothing, if bidBlocker says no. */
export function bidFestival(world: World, minPopulation = FESTIVAL.minPopulation): boolean {
  if (bidBlocker(world, minPopulation) !== null) return false;
  world.budget.money -= FESTIVAL.bidMoney;
  changePc(world, -bidPcCost(world), 'festival');
  world.festival = {
    phase: 'bid', bidTick: world.tick, deadlineTick: world.tick + FESTIVAL.days * ticksPerDay(),
    smooth: 0, lastEventTick: world.lastEvent?.tick ?? -1, success: false, payoffUntil: -1, liftX: 0, liftY: 0,
  };
  // One event day falls inside the year: the next one is brought forward if it is further off (not one under way).
  const clock = world.eventClock, latest = world.tick + FESTIVAL.eventWithinDays * ticksPerDay();
  if (clock && clock.start > latest) clock.start = latest;
  world.events.emit('festivalBid', { deadlineTick: world.festival.deadlineTick });
  return true;
}

/** Park tiles within parkRadius of the stadium (Chebyshev distance from any of its tiles). */
function parkTilesNear(world: World, venue: { tx: number; ty: number; kind: number; rot?: number }): number {
  const { width, height } = world.grid;
  const own = footprintTiles(width, height, venue.tx, venue.ty, venue.kind, venue.rot ?? 0) ?? [venue.ty * width + venue.tx];
  let x0 = width, y0 = height, x1 = -1, y1 = -1;
  for (const i of own) { const x = i % width, y = (i - x) / width; x0 = Math.min(x0, x); x1 = Math.max(x1, x); y0 = Math.min(y0, y); y1 = Math.max(y1, y); }
  const R = FESTIVAL.parkRadius;
  let n = 0;
  for (const b of world.buildings) {
    if (!PARKS.includes(b.kind)) continue;
    for (const i of footprintTiles(width, height, b.tx, b.ty, b.kind, b.rot ?? 0) ?? [b.ty * width + b.tx]) {
      const x = i % width, y = (i - x) / width;
      const dx = x < x0 ? x0 - x : x > x1 ? x - x1 : 0, dy = y < y0 ? y0 - y : y > y1 ? y - y1 : 0;
      if (Math.max(dx, dy) <= R) n++;
    }
  }
  return n;
}

/** Progress on the three targets (for the quest-log card), or null with no bid running. */
export function festivalTargets(world: World): FestivalTargets | null {
  const f = world.festival;
  if (!f || f.phase !== 'bid') return null;
  const { venue } = eventVenue(world);
  return {
    stadium: venue !== null,
    parks: venue ? parkTilesNear(world, venue) : 0, parksNeeded: FESTIVAL.parkTiles,
    smooth: f.smooth, smoothNeeded: FESTIVAL.smoothEvents,
    daysLeft: Math.max(0, Math.ceil((f.deadlineTick - world.tick) / ticksPerDay())),
  };
}

function hold(world: World, success: boolean): void {
  const f = world.festival!;
  const pay = success ? FESTIVAL.success : FESTIVAL.shortfall;
  const { venue } = eventVenue(world);
  f.phase = 'held';
  f.success = success;
  f.payoffUntil = world.tick + pay.boostDays * ticksPerDay();
  if (venue) {
    const { width, height } = world.grid;
    const own = footprintTiles(width, height, venue.tx, venue.ty, venue.kind, venue.rot ?? 0) ?? [venue.ty * width + venue.tx];
    let sx = 0, sy = 0; for (const i of own) { sx += i % width; sy += Math.floor(i / width); }
    f.liftX = sx / own.length; f.liftY = sy / own.length;
  }
  const reward = pay.pcShare > 0 ? changePc(world, pay.pcShare * pcCap(world), 'festival', venue ? { tx: venue.tx, ty: venue.ty } : {}) : 0;
  world.events.emit('festivalHeld', { success, pc: reward, boostDays: pay.boostDays, spending: pay.spending, tx: venue?.tx ?? -1, ty: venue?.ty ?? -1 });
}

/** One tick (EventDaySystem, after the events clock): count smooth events, hold the festival when due. */
export function tickFestival(world: World): void {
  const f = world.festival;
  if (!f || f.phase !== 'bid') return;
  const ev = world.lastEvent;
  if (ev && ev.tick > f.lastEventTick) { f.lastEventTick = ev.tick; if (ev.smooth) f.smooth++; }
  const t = festivalTargets(world)!;
  if (t.stadium && t.parks >= t.parksNeeded && t.smooth >= t.smoothNeeded) hold(world, true);
  else if (world.tick >= f.deadlineTick) hold(world, false);
}

/** The festival's boost to what visitors spend: exactly 1 with no festival payoff running. */
export function festivalSpendingMult(world: World): number {
  const f = world.festival;
  if (!f || f.phase !== 'held' || world.tick >= f.payoffUntil) return 1;
  return f.success ? FESTIVAL.success.spending : FESTIVAL.shortfall.spending;
}

/** The land value lift around the stadium while the payoff runs, or null (no lift at all). */
export function festivalLift(world: World): { x: number; y: number; amount: number; radius: number } | null {
  const f = world.festival;
  if (!f || f.phase !== 'held' || world.tick >= f.payoffUntil) return null;
  const amount = f.success ? FESTIVAL.success.lift : FESTIVAL.shortfall.lift;
  return amount > 0 ? { x: f.liftX, y: f.liftY, amount, radius: FESTIVAL.liftRadius } : null;
}

/** The lift at tile (x, y): `amount` at the stadium, fading to 0 at `radius`. */
export function liftAt(lift: { x: number; y: number; amount: number; radius: number }, x: number, y: number): number {
  const d = Math.hypot(x - lift.x, y - lift.y);
  return d >= lift.radius ? 0 : lift.amount * (1 - d / lift.radius);
}
