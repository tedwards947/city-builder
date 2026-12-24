// The first real city's checklist (TUTORIAL_DESIGN.md): which lines are ticked. The lines themselves are
// FIRST_CITY_STEPS (steps.ts); the card is ui/ChecklistCard.ts.

import type { World } from '../sim/World';
import { FIRST_CITY_STEPS, PRACTICE, newTutorialUi, roadTilesOffHighway } from './steps';

/** Set once a player has finished or closed the checklist: no city made after that gets one. */
export const CHECKLIST_DONE_KEY = 'concretta.checklistDone';

export function checklistOver(storage: Storage | null): boolean {
  try { return storage?.getItem(CHECKLIST_DONE_KEY) === '1'; } catch { return false; }
}
export function markChecklistOver(storage: Storage | null): void {
  try { storage?.setItem(CHECKLIST_DONE_KEY, '1'); } catch { /* private window: a later city shows it again */ }
}

/** Give a newly made city (its countryside and highway already laid) the checklist, unless this player is through with it. */
export function giveChecklist(world: World, storage: Storage | null): void {
  if (!checklistOver(storage)) world.checklist = { done: [], streets0: roadTilesOffHighway(world) };
}

/** Tick what the city now meets, in any order. A tick stays. Returns whether anything changed. */
export function tickChecklist(world: World): boolean {
  const list = world.checklist;
  if (!list) return false;
  const ui = newTutorialUi();
  // A new city's country roads already join the highway: the street line counts what has been added to them.
  const is = (s: (typeof FIRST_CITY_STEPS)[number]): boolean => (s.id === 'street' ? roadTilesOffHighway(world) - (list.streets0 ?? 0) >= PRACTICE.streetTiles : s.done(world, ui));
  const met = FIRST_CITY_STEPS.filter((s) => !list.done.includes(s.id) && is(s)).map((s) => s.id);
  list.done.push(...met);
  return met.length > 0;
}

export function checklistComplete(world: World): boolean {
  return !!world.checklist && FIRST_CITY_STEPS.every((s) => world.checklist!.done.includes(s.id));
}
