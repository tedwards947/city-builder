// The practice town's own save slot (TUTORIAL_DESIGN.md §4): it never writes over the player's city.

import type { World } from '../sim/World';
import { AUTOSAVE_SLOT, PRACTICE_SLOT } from './slots';

/** Set while the city in play is the practice town, so a reload resumes it. */
export const IN_PRACTICE_KEY = 'concretta.inPractice';

export function isPractice(world: { tutorial?: { v?: number } } | null | undefined): boolean {
  return world?.tutorial?.v === 2;
}

/** Where the city in play is kept. */
export function slotFor(world: World | { tutorial?: { v?: number } }): number {
  return isPractice(world) ? PRACTICE_SLOT : AUTOSAVE_SLOT;
}

export function inPractice(storage: Storage | null): boolean {
  try { return storage?.getItem(IN_PRACTICE_KEY) === '1'; } catch { return false; }
}

export function setInPractice(storage: Storage | null, on: boolean): void {
  try {
    if (on) storage?.setItem(IN_PRACTICE_KEY, '1');
    else storage?.removeItem(IN_PRACTICE_KEY);
  } catch { /* a reload then opens the player's city */ }
}
