// Rates and countdowns in player copy are in game days (BALANCE.ticksPerDay ticks each), not ticks.

import { BALANCE } from '../data/balance';
import { tPlural } from '../i18n';

/** A per-tick rate as a per-day one. */
export const perDay = (perTick: number): number => perTick * BALANCE.ticksPerDay;

/** `ticks` ticks as whole game days, at least 1, for a countdown ("2 days left"). */
export function daysOf(ticks: number): number {
  return Math.max(1, Math.ceil(ticks / BALANCE.ticksPerDay));
}

/** A countdown line: "(3 days left)" / "Recent death (1 day ago)", by the one/many keys. */
export function daysText(oneKey: string, manyKey: string, ticks: number): string {
  return tPlural(oneKey, manyKey, daysOf(ticks), {});
}
