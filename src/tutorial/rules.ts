// The rules that apply only to the tutorial city (TUTORIAL_DESIGN.md,
// principle 3: the city can't fail). They switch on `world.tutorial` being
// set, and end the moment it is cleared (the tutorial finished, or the player
// left it):
//   - money never falls below a generous floor, political capital is held
//     full and no debt builds up (tutorial/TutorialSystem.ts, every tick);
//   - no fire starts (FireSystem) and residents make no requests
//     (RequestSystem);
//   - no building gathers distress toward abandonment and nobody gets sicker (holdTutorial): the steps lead
//     to factories with no fire station and homes with no hospital.
// When the tutorial is finished and the player keeps the city, the rules carry on for `graceDays`, so nothing
// the tutorial had them build goes wrong in the first moments. Leaving early ends them at once.
// A city that is not a tutorial city is not touched and draws no random number
// here, so the simulation is otherwise unchanged.

import { BALANCE } from '../data/balance';
import type { World } from '../sim/World';
import { keepSolvent } from '../title/showcaseKeeper';

/** Where the tutorial city's save file lives, under the site's base address (a file from the Save panel's "save to file"). */
export const TUTORIAL_PATH = 'tutorial/tutorial.citysave.json';

export const TUTORIAL = {
  /** The tutorial starts with at least this much money, whatever the map was saved with. */
  startMoney: 100_000,
  /** Money is topped up to this whenever it falls below. */
  minMoney: 50_000,
  /** How long the rules outlast a finished tutorial, in game days (a day is 4 s at 1×). */
  graceDays: 30,
};

/** Whether the page asks for the practice town of the 2026-12-24 design (`?tutorial=new`), while it is being built. */
export function newTutorialAsked(): boolean {
  try { return typeof location !== 'undefined' && new URLSearchParams(location.search).get('tutorial') === 'new'; } catch { return false; }
}

/** A step number past the end of any step list: the practice town once its tutorial is finished or left. */
export const PRACTICE_OVER = 999;

/** Make `world` the tutorial city, at the first step. `v` 2 = the practice town (by default, only when the page asks for it). */
export function beginTutorial(world: World, v: number = newTutorialAsked() ? 2 : 1): void {
  world.tutorial = v === 2 ? { step: 0, v: 2 } : { step: 0 };
  if (world.budget.money < TUTORIAL.startMoney) world.budget.money = TUTORIAL.startMoney;
  holdTutorial(world);
}

/** The tutorial is finished and the player keeps the city: the rules hold a little longer, with no card. */
export function finishTutorial(world: World): void {
  if (world.tutorial?.v === 2) { endTutorial(world); return; }   // the practice town: its rules never end
  if (world.tutorial) world.tutorial.graceUntil = world.tick + TUTORIAL.graceDays * BALANCE.ticksPerDay;
}

/**
 * The tutorial is over (finished or left): the city carries on as a normal game. Except the practice town (v 2,
 * TUTORIAL_DESIGN.md), which never becomes a real city: it stays a tutorial city with no step left, so no card
 * shows and the safe rules stay on for good. Any fire drill is over.
 */
export function endTutorial(world: World): void {
  if (world.tutorial?.v === 2) { world.tutorial.step = PRACTICE_OVER; delete world.tutorial.fire; return; }
  delete world.tutorial;
}

/** The money floor, the full political capital, and no distress or sickness. Does nothing outside the tutorial. */
export function holdTutorial(world: World): void {
  const state = world.tutorial;
  if (!state) return;
  if (state.graceUntil !== undefined && world.tick >= state.graceUntil) { endTutorial(world); return; }
  world.layers.distress.fill(0);
  world.layers.sickness.fill(0);
  if (world.budget.money < TUTORIAL.minMoney) world.budget.money = TUTORIAL.minMoney;
  keepSolvent(world);
}
