// The save made as the page is left (a refresh, a closed tab, a phone app switch).
//
// An IndexedDB write begun in pagehide / visibilitychange is often dropped when the page is torn down (QA #921: a
// refresh 0.4 s after an edit wrote nothing, 5 times in 8). localStorage's setItem is synchronous, so the city is
// ALSO written there, as the text of a save file, tagged by its own savedAt. At startup, before the autosave is
// read, `adoptLeaveSave` moves it into the autosave slot if it is NEWER than what that slot holds, then forgets it.
// An older one (the autosave landed after all) is ignored and removed. Size permitting: a city too big for
// localStorage's quota keeps only what the IndexedDB write manages, as before.

import type { SaveRecord } from './SaveFormat';
import { decodeSaveFile } from './SaveFile';
import { isPractice, slotFor } from './practice';

export const LEAVE_SAVE_KEY = 'city-builder:leaveSave';

/** Keep `text` (a save file's text) as the save made on leaving. Never throws; false if there was no room. */
export function writeLeaveSave(storage: Storage | null, text: string): boolean {
  if (!storage) return false;
  try { storage.setItem(LEAVE_SAVE_KEY, text); return true; } catch {
    // Quota: an older one may be what fills it, and it is worth less than this.
    try { storage.removeItem(LEAVE_SAVE_KEY); } catch { /* nothing to be done */ }
    return false;
  }
}

/** Forget the save made on leaving. */
export function clearLeaveSave(storage: Storage | null): void {
  try { storage?.removeItem(LEAVE_SAVE_KEY); } catch { /* nothing to be done */ }
}

/** The save made on leaving (an older version is brought up to date by the decode, as for any save file); null if there is none or it cannot be read (then it is removed). */
export function readLeaveSave(storage: Storage | null): SaveRecord | null {
  let text: string | null = null;
  try { text = storage?.getItem(LEAVE_SAVE_KEY) ?? null; } catch { return null; }
  if (text === null) return null;
  try {
    const record = decodeSaveFile(text);
    if (typeof record.meta?.savedAt === 'number') return record;
  } catch { /* falls through */ }
  clearLeaveSave(storage);
  return null;
}

/** The slice of SaveManager this needs. */
export interface LeaveTarget {
  savedAtOfSlot(slot: number): Promise<number | null>;
  putRecord(slot: number, record: SaveRecord): Promise<void>;
}

/**
 * At startup, before the autosave is loaded: put the save made on leaving into `slot` if it is newer than the
 * slot's own, and forget it either way. Resolves true if it was put there. Never rejects.
 */
export async function adoptLeaveSave(storage: Storage | null, target: LeaveTarget, slot: number): Promise<boolean> {
  const record = readLeaveSave(storage);
  if (!record) return false;
  try {
    // A practice town left this way goes back to its own slot, never the player's.
    if (isPractice(record.snapshot)) slot = slotFor(record.snapshot);
    const have = await target.savedAtOfSlot(slot);
    if (have !== null && have >= record.meta.savedAt) { clearLeaveSave(storage); return false; }
    await target.putRecord(slot, record);
    clearLeaveSave(storage);
    return true;
  } catch (err) {
    // Kept for the next start: IndexedDB may only be busy. (A record that cannot be read at all was dropped above.)
    console.warn('Could not keep the save made on leaving:', err);
    return false;
  }
}
