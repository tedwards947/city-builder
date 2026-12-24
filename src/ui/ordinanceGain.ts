// What the city's ordinances do to its political capital, for the Ordinances panel (owner, 2026-12-24): PC gained a
// game day after their upkeep, now and with one more or one fewer. The stats box's arrow and tooltip (pcTrend.ts,
// pcTooltip.ts) read the same figure. Reads the world, changes nothing.

import type { World } from '../sim/World';
import { BALANCE } from '../data/balance';
import { capScale, pcCap, regenPerTick } from '../sim/politics';
import { ORDINANCES, dailyUpkeepOf, ordinanceModifier, type OrdinanceId } from '../sim/ordinances';
import { taxSatisfactionDelta } from '../sim/tax';

/** The gain counts as close to zero below this share of what the city would gain with no ordinances. */
export const LOW_GAIN_SHARE = 0.1;

const clamp01 = (v: number): number => Math.max(0, Math.min(1, v));

/**
 * PC per game day with exactly `ids` in force: what the city earns, less their upkeep, less what residents take while
 * the city's money is below zero (sim/debt.ts). Counts an ordinance's direct effect on satisfaction (Eminent Domain),
 * not slow ones such as crime easing. Ignores the cap and the floor at 0.
 */
export function pcGainWith(world: World, ids: readonly OrdinanceId[]): number {
  const on = ORDINANCES.filter((o) => ids.includes(o.id));
  const tax = taxSatisfactionDelta(world.budget.taxLevel);
  // Today's satisfaction with the tax level and the ordinances in force taken out, then `ids` put in.
  const mult = on.reduce((m, o) => m * (o.numbers.modifiers.satisfaction ?? 1), 1) / ordinanceModifier(world, 'satisfaction');
  const satisfaction = mult === 1 ? world.stats.satisfaction : clamp01(clamp01((world.stats.satisfaction - tax) * mult) + tax);
  const debt = world.budget.money < 0 ? BALANCE.budget.debtPcDrainPerDay * capScale(world) : 0;
  return regenPerTick(world, satisfaction) * BALANCE.ticksPerDay - debt - on.reduce((sum, o) => sum + dailyUpkeepOf(world, o.id), 0);
}

export type GainLevel = 'fine' | 'low' | 'falling';

/** Whether a gain is fine, close to zero (LOW_GAIN_SHARE), or no gain at all. */
export function gainLevel(world: World, gain: number): GainLevel {
  return gain <= 0 ? 'falling' : gain < pcGainWith(world, []) * LOW_GAIN_SHARE ? 'low' : 'fine';
}

export interface PcOutlook {
  /** PC a game day now: suspended ordinances cost nothing. */
  now: number;
  /** The ordinance upkeep already taken out of `now`. */
  upkeep: number;
  /** PC a game day once suspended ordinances are back; null when none is suspended. */
  resumed: number | null;
  /** At or over the cap with a gain that has nowhere to go. */
  full: boolean;
  level: GainLevel;
}

/** The panel's top line. */
export function pcOutlook(world: World): PcOutlook {
  const { active, suspended } = world.politics.ordinances;
  const ids = active as OrdinanceId[];
  const on = ids.filter((id) => !suspended.includes(id));
  const now = pcGainWith(world, on);
  const upkeep = on.reduce((sum, id) => sum + dailyUpkeepOf(world, id), 0);
  const resumed = suspended.length ? pcGainWith(world, ids) : null;
  const full = now >= 0 && world.budget.politicalCapital >= pcCap(world);
  return { now, upkeep, resumed, full, level: gainLevel(world, resumed ?? now) };
}

/** The gain before and after enacting `id`, or repealing it if it is active (suspended ordinances count as back on). */
export function pcGainChange(world: World, id: OrdinanceId): { from: number; to: number; level: GainLevel } {
  const ids = world.politics.ordinances.active as OrdinanceId[];
  const to = pcGainWith(world, ids.includes(id) ? ids.filter((x) => x !== id) : [...ids, id]);
  return { from: pcGainWith(world, ids), to, level: gainLevel(world, to) };
}
