// The growth ladder (LATE_GAME_DESIGN.md §1, owner 2026-12-09): population rungs, each a title for the city
// (Town, City, … World City), and between them the real cities it has grown past ("Bigger than Reykjavík").
//
// A rung counts the largest population the city has HAD (world.politics.peakPopulation, saved), as the unlocks
// do: a city that shrinks keeps its title, and nothing new is saved for it. The numbers are in
// BALANCE.growthLadder. PoliticsSystem announces a rung or a passed city once, as the peak moves past it
// (payMilestones → announceLadder); a save made before the ladder existed announces nothing for what it
// had already passed.

import type { World } from './World';
import { BALANCE } from '../data/balance';

export interface Rung { id: string; population: number }
export interface PassedCity { id: string; population: number }

const byPopulation = <T extends { population: number }>(list: readonly T[]): T[] => [...list].sort((a, b) => a.population - b.population);

/** The rungs, smallest first. */
export function rungs(): Rung[] { return byPopulation(BALANCE.growthLadder.rungs); }

/** The highest rung a city of `population` has reached, or null below the first. */
export function rungAt(population: number): Rung | null {
  let best: Rung | null = null;
  for (const r of rungs()) if (r.population <= population) best = r;
  return best;
}

/** The largest population the city has had (its peak, or today's if that is higher). */
export function mostResidents(world: World): number {
  return Math.max(world.stats.population, world.politics.peakPopulation);
}

/** The city's rung: its title. Null for a village below the first rung. */
export function cityRung(world: World): Rung | null { return rungAt(mostResidents(world)); }

/** The next rung up, or null at the top. */
export function nextRung(world: World): Rung | null {
  const most = mostResidents(world);
  return rungs().find((r) => r.population > most) ?? null;
}

/** Whether the city has reached the rung `id` (for unlocks). An unknown id is never reached. */
export function hasReachedRung(world: World, id: string): boolean {
  const r = BALANCE.growthLadder.rungs.find((x) => x.id === id);
  return r !== undefined && mostResidents(world) >= r.population;
}

/**
 * Announce what the city passed as its peak went from `peak` to `population`: `cityRung` for the highest new
 * rung, or else `biggerThan` for the largest real city passed. One event at most, so the news stays light.
 * `rewardAt(population)` is the political capital paid at that same population, to show with a rung.
 */
export function announceLadder(world: World, peak: number, population: number, rewardAt: (population: number) => number = () => 0): void {
  if (population <= peak) return;
  const passed = <T extends { population: number }>(list: readonly T[]): T | undefined =>
    byPopulation(list).filter((x) => x.population > peak && x.population <= population).pop();
  const rung = passed(BALANCE.growthLadder.rungs);
  if (rung) { world.events.emit('cityRung', { id: rung.id, population: rung.population, reward: rewardAt(rung.population) }); return; }
  const city = passed(BALANCE.growthLadder.biggerThan);
  if (city) world.events.emit('biggerThan', { id: city.id, population: city.population });
}
