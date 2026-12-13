// Happenings: the shared frame for the city's big events (LATE_GAME_DESIGN.md §2) and its disasters
// (DISASTERS_DESIGN.md). One happening is a KIND going through two phases:
//
//   forecast   it is announced, with a countdown (a disaster's warning, an event's run-up): time to prepare
//   active     it is under way: the kind does its work, and its targets show live progress
//
// and then it ends: the kind scores it (went well or badly, a line for each thing counted, political capital
// won or lost) and the result is kept for the quest log's scorecard. Never game over.
//
// A kind is a HappeningDef registered with registerHappening (the heatwave: sim/heatwave.ts). What it DOES to
// the city is its own business: other systems ask `activeHappening(world, 'heatwave')` and read its numbers.
// What is shared, here: the phases and their clock, the saved state (world.happenings: a happening in progress
// survives a reload), the targets and scorecard for the quest-log card (ui/RequestLog.ts), the news
// (EventBus: happeningForecast, happeningStarted, happeningEnded → toasts), and `happeningFlair(world)`, which
// tells graphics what is going on so the map can show it (heat haze, banners).
//
// Disasters come only when the city's setting says so (world.disasters: Off by default, chosen at New City,
// saved; DISASTERS_DESIGN.md "The slider"). HappeningSystem schedules them; while the setting is Off it draws
// nothing from the rng and does nothing, so the simulation is exactly as before.
//
// (The festival prototype, sim/festival.ts, is older than this and not on it yet.)

import type { World } from './World';
import { BALANCE } from '../data/balance';
import { changePc } from './politics';

export type DisasterLevel = 'off' | 'mild' | 'normal' | 'harsh';
export const DISASTER_LEVELS: readonly DisasterLevel[] = ['off', 'mild', 'normal', 'harsh'];

export type HappeningPhase = 'forecast' | 'active';

/** A happening in progress. Plain data: saved with the city. */
export interface Happening {
  id: number;
  kind: string;
  phase: HappeningPhase;
  /** The tick the phase began, and the tick it ends (the forecast ends when the happening starts). */
  phaseStart: number;
  phaseEnd: number;
  /** How long it will be under way once it starts, in ticks. */
  activeTicks: number;
  /** How hard it hits: the disasters setting when it was announced. */
  level: DisasterLevel;
  /** The kind's own numbers (strengths drawn at the start, running counts for the score). */
  data: Record<string, number>;
}

/** One thing the player is aiming at, with where it stands now. Strings: happenings.<kind>.targets.<key> with {value} and {goal}. */
export interface HappeningTarget { key: string; value: number; goal: number; met: boolean }

/** One line of a scorecard. Strings: happenings.<kind>.score.<key> with {value}. */
export interface ScoreLine { key: string; value: number; good: boolean }

/** How a happening ended. Plain data: the last few are saved for the quest log's scorecard. */
export interface HappeningResult {
  kind: string;
  endedTick: number;
  success: boolean;
  lines: ScoreLine[];
  /** Political capital won (or, negative, lost). */
  pc: number;
}

/** What is going on, for the map (graphics): the kind, its phase, and how far through the phase it is (0–1). */
export interface HappeningFlair { kind: string; phase: HappeningPhase; progress: number; level: DisasterLevel }

export interface HappeningDef {
  kind: string;
  /** A disaster: scheduled by the city's disasters setting. */
  disaster: boolean;
  /** How long its forecast and its active phase last, in game days, and its own numbers. Called once, as it is announced; may draw from `rng`. */
  begin(world: World, level: DisasterLevel, rng: () => number): { forecastDays: number; activeDays: number; data?: Record<string, number> };
  /** Once a game day while it is under way (after the systems of that tick): keep its counts. */
  day?(world: World, h: Happening): void;
  /** What the player is aiming at, live. Shown from the forecast on. */
  targets(world: World, h: Happening): HappeningTarget[];
  /** How it went, when it ends. */
  score(world: World, h: Happening): { success: boolean; lines: ScoreLine[]; pc: number };
}

const DEFS = new Map<string, HappeningDef>();

/** Add a kind of happening. Call when its module loads. */
export function registerHappening(def: HappeningDef): void { DEFS.set(def.kind, def); }
export function happeningDef(kind: string): HappeningDef | undefined { return DEFS.get(kind); }
/** The registered disaster kinds, in the order they were registered. */
export function disasterKinds(): string[] { return [...DEFS.values()].filter((d) => d.disaster).map((d) => d.kind); }

const DAY = (): number => BALANCE.ticksPerDay;

/** A disaster while disasters are turned off (BALANCE.disasters.enabled): it stands still and is not shown. */
const paused = (kind: string): boolean => !BALANCE.disasters.enabled && DEFS.get(kind)?.disaster === true;
/** The happenings that are running: all of them, but for disasters while disasters are turned off. */
export function liveHappenings(world: World): Happening[] {
  if (world.happenings.length === 0 || BALANCE.disasters.enabled) return world.happenings;
  return world.happenings.filter((h) => !paused(h.kind));
}

/** How many results the city keeps for the quest log. */
const RESULTS_KEPT = 3;

/**
 * Announce a happening of `kind` now: its forecast begins. Returns it, or null for an unknown kind or one that
 * is already in progress. `level` is how hard it hits ('mild' if the city's disasters are off: a debug trigger).
 */
export function startHappening(world: World, kind: string, level: DisasterLevel = world.disasters, rng: () => number = world.rng): Happening | null {
  const def = DEFS.get(kind);
  if (!def || paused(kind) || world.happenings.some((h) => h.kind === kind)) return null;
  const at = level === 'off' ? 'mild' : level;
  const plan = def.begin(world, at, rng);
  const forecast = Math.max(0, Math.round(plan.forecastDays)) * DAY(), active = Math.max(1, Math.round(plan.activeDays)) * DAY();
  const h: Happening = {
    id: world.nextHappeningId++, kind, phase: 'forecast', phaseStart: world.tick, phaseEnd: world.tick + forecast,
    activeTicks: active, level: at, data: { ...(plan.data ?? {}) },
  };
  world.happenings.push(h);
  world.events.emit('happeningForecast', { id: h.id, kind, days: Math.round(forecast / DAY()) });
  if (forecast === 0) begin(world, h);
  return h;
}

function begin(world: World, h: Happening): void {
  h.phase = 'active';
  h.phaseStart = world.tick;
  h.phaseEnd = world.tick + h.activeTicks;
  world.events.emit('happeningStarted', { id: h.id, kind: h.kind, days: Math.round(h.activeTicks / DAY()) });
}

/** End `h` now: score it, pay or charge its political capital, keep the result, tell the city. */
export function endHappening(world: World, h: Happening): HappeningResult | null {
  const k = world.happenings.indexOf(h);
  if (k < 0) return null;
  world.happenings.splice(k, 1);
  const def = DEFS.get(h.kind);
  const scored = def ? def.score(world, h) : { success: true, lines: [], pc: 0 };
  const before = world.budget.politicalCapital;
  if (scored.pc > 0) changePc(world, scored.pc, 'happening');
  else if (scored.pc < 0) changePc(world, -Math.min(-scored.pc, Math.max(0, before)), 'happening');   // never into debt
  const result: HappeningResult = { kind: h.kind, endedTick: world.tick, success: scored.success, lines: scored.lines, pc: Math.round((world.budget.politicalCapital - before) * 100) / 100 };
  world.happeningResults.push(result);
  if (world.happeningResults.length > RESULTS_KEPT) world.happeningResults.splice(0, world.happeningResults.length - RESULTS_KEPT);
  world.events.emit('happeningEnded', { id: h.id, kind: h.kind, success: result.success, pc: result.pc });
  return result;
}

/** Move every happening on by one tick: a forecast that has run out starts, one under way keeps its daily counts, one that has run out ends. */
export function stepHappenings(world: World): void {
  if (world.happenings.length === 0) return;
  for (const h of [...liveHappenings(world)]) {
    if (h.phase === 'forecast') {
      if (world.tick >= h.phaseEnd) begin(world, h);
      continue;
    }
    if (world.tick % DAY() === 0) DEFS.get(h.kind)?.day?.(world, h);
    if (world.tick >= h.phaseEnd) endHappening(world, h);
  }
}

/** The happening of `kind` that is under way (not just forecast), or null. What a system asks before it bends its numbers. */
export function activeHappening(world: World, kind: string): Happening | null {
  if (world.happenings.length === 0) return null;
  for (const h of liveHappenings(world)) if (h.kind === kind && h.phase === 'active') return h;
  return null;
}

/** Whole game days left in a happening's phase (at least 0). */
export function happeningDaysLeft(world: World, h: Happening): number {
  return Math.max(0, Math.ceil((h.phaseEnd - world.tick) / DAY()));
}

/** What the quest log shows for a happening in progress. */
export interface HappeningCard { happening: Happening; daysLeft: number; targets: HappeningTarget[] }
export function happeningCards(world: World): HappeningCard[] {
  return liveHappenings(world).map((h) => ({ happening: h, daysLeft: happeningDaysLeft(world, h), targets: DEFS.get(h.kind)?.targets(world, h) ?? [] }));
}

/** The results still worth showing: those that ended in the last `days` game days, newest first. */
export function recentResults(world: World, days = 30): HappeningResult[] {
  return world.happeningResults.filter((r) => !paused(r.kind) && world.tick - r.endedTick <= days * DAY()).reverse();
}

/** What is going on, for the map: one entry for each happening in progress. Empty for most cities, most of the time. */
export function happeningFlair(world: World): HappeningFlair[] {
  return liveHappenings(world).map((h) => ({
    kind: h.kind, phase: h.phase, level: h.level,
    progress: h.phaseEnd > h.phaseStart ? Math.min(1, Math.max(0, (world.tick - h.phaseStart) / (h.phaseEnd - h.phaseStart))) : 1,
  }));
}

/**
 * The disasters' scheduler, once a game day (HappeningSystem). With the setting Off, in the tutorial city, below
 * the population disasters start at, with one already in progress or with no disaster kind registered, it does
 * nothing and draws nothing from the rng. Otherwise each day has a 1-in-everyDays chance of a disaster, of a
 * kind picked at random, and after one the city is left alone for `restDays`.
 */
export function scheduleDisasters(world: World): void {
  const level = world.disasters;
  if (level === 'off' || world.tutorial || !BALANCE.disasters.enabled) return;
  const D = BALANCE.disasters;
  if (world.stats.population < D.minPopulation || world.tick < world.disasterNotBefore) return;
  const kinds = disasterKinds();
  if (kinds.length === 0 || world.happenings.some((h) => DEFS.get(h.kind)?.disaster)) return;
  const every = D.everyDays[level];
  if (!(every > 0) || world.rng() >= 1 / every) return;
  const kind = kinds[Math.min(kinds.length - 1, Math.floor(world.rng() * kinds.length))];
  if (startHappening(world, kind, level)) world.disasterNotBefore = world.tick + D.restDays[level] * DAY();
}

/** Clean what a save holds: only plain, whole happenings of known shape are kept. */
export function cleanHappenings(saved: unknown): Happening[] {
  if (!Array.isArray(saved)) return [];
  const out: Happening[] = [];
  for (const s of saved as Partial<Happening>[]) {
    if (!s || typeof s.kind !== 'string' || (s.phase !== 'forecast' && s.phase !== 'active')) continue;
    if (![s.id, s.phaseStart, s.phaseEnd, s.activeTicks].every((n) => typeof n === 'number' && Number.isFinite(n))) continue;
    const data: Record<string, number> = {};
    if (s.data && typeof s.data === 'object') for (const k in s.data) if (typeof s.data[k] === 'number' && Number.isFinite(s.data[k])) data[k] = s.data[k];
    out.push({ id: s.id!, kind: s.kind, phase: s.phase, phaseStart: s.phaseStart!, phaseEnd: s.phaseEnd!, activeTicks: s.activeTicks!, level: cleanLevel(s.level) === 'off' ? 'mild' : cleanLevel(s.level), data });
  }
  return out;
}

export function cleanResults(saved: unknown): HappeningResult[] {
  if (!Array.isArray(saved)) return [];
  const out: HappeningResult[] = [];
  for (const s of saved as Partial<HappeningResult>[]) {
    if (!s || typeof s.kind !== 'string' || typeof s.endedTick !== 'number' || !Array.isArray(s.lines)) continue;
    const lines = s.lines.filter((l) => l && typeof l.key === 'string' && typeof l.value === 'number').map((l) => ({ key: l.key, value: l.value, good: l.good === true }));
    out.push({ kind: s.kind, endedTick: s.endedTick, success: s.success === true, lines, pc: typeof s.pc === 'number' ? s.pc : 0 });
  }
  return out.slice(-RESULTS_KEPT);
}

export function cleanLevel(saved: unknown): DisasterLevel {
  return DISASTER_LEVELS.includes(saved as DisasterLevel) ? (saved as DisasterLevel) : 'off';
}
