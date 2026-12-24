// Regional cover (owner 2026-12-14: "we shouldn't penalize a small farming community"). A small town has no police
// station or hospital of its own: the region around it covers it. So while the town is small:
//
//   CRIME      builds up less: each lot's target is cut by cover × `crimeStrength` (CrimeSystem), about what a
//              police station in reach does.
//   SICKNESS   builds up more slowly in homes no hospital reaches, by (1 − cover), and at the same time eases at the
//              hospital's rate × cover (HealthcareSystem). So a fully covered town gets well, if slowly.
//   REQUESTS   residents ask for a police station or a hospital (1 − cover) as readily (sim/requests.ts).
//   POLITICS   a home no service covers counts as cover × `servicesShare` of a covered one in satisfaction
//              (PoliticsSystem), so a tiny town with no services does not bleed political capital.
//   ALERTS     below `alertsFrom` people there are no crime wave or healthcare crisis toasts and no crime or
//              sickness pins on the map (alertsQuiet).
//
// Cover is 1 up to `full` people and fades in a straight line to 0 at `none`. It is read from the city's last
// counted population (world.stats.population), and nothing is saved. Never in the tutorial city, which teaches
// the services, and not before the people have been counted. Numbers: BALANCE.regionalCover.

import type { World } from './World';
import { BALANCE } from '../data/balance';

/** The cover a town of `pop` people gets: 1 up to `full`, falling in a straight line to 0 at `none`. */
export function regionalCover(pop: number): number {
  const { full, none } = BALANCE.regionalCover;
  if (!(none > full)) return pop <= full ? 1 : 0;
  return Math.min(1, Math.max(0, (none - pop) / (none - full)));
}

/**
 * The cover this city gets now. 0 in the tutorial city, with the rule switched off, and while nobody has been
 * counted (an empty map, or a city just loaded whose people the economy has not counted yet: a big city must not
 * get a tick of cover on load).
 */
export function coverOf(world: World): number {
  const pop = world.stats.population;
  if (!BALANCE.regionalCover.enabled || (world.tutorial && world.tutorial.graceUntil === undefined) || !(pop > 0)) return 0;
  return regionalCover(pop);
}

/** True while the town is too small for crime and sickness alerts: no toasts, no pins. */
export function alertsQuiet(world: World): boolean {
  return coverOf(world) > 0 && world.stats.population < BALANCE.regionalCover.alertsFrom;
}
