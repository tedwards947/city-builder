// The save slots the game writes by itself. The player's own slots are 1 and up.

export const AUTOSAVE_SLOT = 0;
/**
 * Where the autosave is copied, as it was, when it is loaded from an older
 * save version (or cannot be read), before the next autosave overwrites it.
 * Shown in the Load panel.
 */
export const AUTOSAVE_BACKUP_SLOT = -1;
/** The practice town (persistence/practice.ts). Not shown in the Load panel. */
export const PRACTICE_SLOT = -2;
/** The player's own slots. */
export const PLAYER_SLOTS = [1, 2, 3, 4, 5] as const;
