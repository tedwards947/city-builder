// The save made as the page is left (a refresh, a closed tab, a phone app switch).
//
// The autosave written then reads the slot before it writes (another tab may have saved it since), and a page being
// torn down often loses that write (QA #921, when it was a plain write). So the city is ALSO kept twice, each with a
// write that reads nothing first, apart from the slots: in localStorage (synchronous, but a big city is over its
// quota) and in IndexedDB. Each tab has its own, so no tab wipes out another's. Each names the writes of the slot it
// was built on; at startup, before the autosave is read, `adoptLeaveSave` puts one into its slot only if the slot
// still holds one of those, and forgets them all.

import { SAVE_VERSION, migrate, saveIdentity, type SaveMeta, type SaveRecord, type WorldSnapshot } from './SaveFormat';
import { decodeSaveFile, encodeSaveFile } from './SaveFile';
import { isPractice, slotFor } from './practice';
import type { SaveManager } from './SaveManager';
import { PLAYER_SLOTS } from './slots';
import type { World } from '../sim/World';

/** The one key older builds used (their copy names no write it was built on). Each tab's own is this and `:` its key. */
export const LEAVE_SAVE_KEY = 'city-builder:leaveSave';

/** Keep `text` (a save file's text) under `key`. Never throws; false if there was no room. */
export function writeLeaveText(storage: Storage | null, key: string, text: string): boolean {
  if (!storage) return false;
  try { storage.setItem(key, text); return true; } catch {
    // Quota: this tab's older one may be what fills it, and it is worth less than this.
    try { storage.removeItem(key); } catch { /* nothing to be done */ }
    return false;
  }
}

/**
 * Keep `world` as this tab's save made on leaving. `tab`: a number of its own for this page. Both writes are begun
 * before this returns. Never throws.
 */
export function keepLeaveSave(storage: Storage | null, target: SaveManager, world: World, tab: number, name: string): void {
  try {
    const { meta, snapshot } = target.leaveRecord(world, slotFor(world), name);
    writeLeaveText(storage, `${LEAVE_SAVE_KEY}:${tab}`, encodeSaveFile(meta, snapshot));
    target.putLeaveRecord(tab, meta, snapshot).catch((err) => console.warn('Could not keep the city on leaving:', err));
  } catch (err) {
    console.warn('Could not keep the city on leaving:', err);
  }
}

function leaveKeys(storage: Storage): string[] {
  const keys: string[] = [];
  for (let i = 0; i < storage.length; i++) {
    const key = storage.key(i);
    if (key === LEAVE_SAVE_KEY || key?.startsWith(`${LEAVE_SAVE_KEY}:`)) keys.push(key);
  }
  return keys;
}

interface Copy { meta: SaveMeta; snapshot: WorldSnapshot; local: boolean; forget: () => void | Promise<void>; rewrite: () => void | Promise<void> }

/** Copies of each kind left in each place when they cannot be adopted, so that they do not pile up load after load. */
const KEPT = 2;

/** Add to `copies` every save made on leaving that can be read (one that cannot is removed; an older version is brought up to date). */
async function readCopies(storage: Storage | null, target: SaveManager, copies: Copy[]): Promise<void> {
  let keys: string[] = [];
  try { keys = storage ? leaveKeys(storage) : []; } catch { /* storage unavailable */ }
  for (const key of keys) {
    const forget = () => { try { storage!.removeItem(key); } catch { /* nothing to be done */ } };
    try {
      const { meta, snapshot } = decodeSaveFile(storage!.getItem(key)!);
      if (typeof meta?.savedAt !== 'number') throw new Error('No time of saving.');
      copies.push({ meta, snapshot, local: true, forget, rewrite: () => {
        // A plain write: if there is no room for it, the copy as it was stays.
        try { storage!.setItem(key, encodeSaveFile(meta, snapshot)); } catch { /* judged again next start */ }
      } });
    } catch { forget(); }
  }
  for (const r of await target.leaveRecords()) {
    const forget = () => target.deleteLeaveRecord(r.slot);
    try {
      const { meta, snapshot } = migrate(r);   // kept by the build before an update
      copies.push({ meta, snapshot, local: false, forget, rewrite: () => target.putLeaveRecord(r.slot, meta, snapshot) });
    } catch { await forget(); }
  }
}

/** Forget all but the newest few of `copies`, in localStorage and in IndexedDB each. Never rejects. */
async function thin(copies: readonly Copy[]): Promise<void> {
  for (const local of [true, false]) {
    const old = copies.filter((c) => c.local === local).sort((a, b) => b.meta.savedAt - a.meta.savedAt).slice(KEPT);
    for (const c of old) { try { await c.forget(); } catch { /* tried again at the next start */ } }
  }
}

/** Whether `copy` may replace `held`, what its slot holds. */
function follows(copy: Copy, held: SaveRecord | null): boolean {
  if (!held) return true;
  if (copy.meta.base) return copy.meta.base.includes(saveIdentity(held.meta));
  // An older build's copy names nothing. It goes over an older build's save if it is the newer of the two (as that
  // build did it), and never over a save with an id: that build's tab never saw it.
  return !held.meta.writeId && copy.meta.savedAt > held.meta.savedAt;
}

/**
 * Whether `copy` holds play that `held` does not and will never be adopted: a tab closed without saving, and another
 * tab (or a New city) has written the slot since. Judged by the city's own clock, so that a tab's older copy of what
 * it saved later says nothing. Judged once: the saved city plays on and would pass it (`SaveMeta.waiting`).
 */
function lost(copy: Copy, held: SaveRecord | null): boolean {
  return !!held && !!copy.meta.base && !isPractice(copy.snapshot) && !follows(copy, held) && copy.snapshot.tick > held.snapshot.tick;
}

/** What became of a copy that could not go back: the player's slot it is in now, or null with no slot free. */
export type Rescued = (slot: number | null) => void;

async function rescue(target: SaveManager, copy: Copy, name: string, told: Rescued): Promise<boolean> {
  let free: number | undefined;
  for (const slot of PLAYER_SLOTS) if (!(await target.record(slot))) { free = slot; break; }
  if (free === undefined) { told(null); return false; }
  const { base: _base, waiting: _waiting, ...meta } = copy.meta;
  await target.putRecord(free, { version: SAVE_VERSION, userId: '', slot: free, meta: { ...meta, name }, snapshot: copy.snapshot }, (now) => !now);
  told(free);
  return true;
}

/**
 * At startup, before the autosave is loaded: put the save made on leaving into its slot (`slot`, or the practice
 * town's) if the slot still holds what it was built on, and forget them all. Resolves true if one was put there.
 * Never rejects.
 */
export async function adoptLeaveSave(storage: Storage | null, target: SaveManager, slot: number,
  spare?: { name: string; told: Rescued }): Promise<boolean> {
  let adopted = false;
  const copies: Copy[] = [];
  try {
    await readCopies(storage, target, copies);
    const bySlot = new Map<number, Copy[]>();
    for (const copy of copies) {
      // A practice town left this way goes back to its own slot, never the player's.
      const to = isPractice(copy.snapshot) ? slotFor(copy.snapshot) : slot;
      bySlot.set(to, [...(bySlot.get(to) ?? []), copy]);
    }
    for (const [to, group] of bySlot) {
      const held = await target.record(to);
      // Among copies that may, one that names what it was built on before an old build's; then the last made.
      const best = group.filter((c) => !c.meta.waiting && follows(c, held))
        .sort((a, b) => (b.meta.base ? 1 : 0) - (a.meta.base ? 1 : 0) || b.meta.savedAt - a.meta.savedAt)[0];
      if (best) {
        const { base: _base, ...meta } = best.meta;
        const was = held ? saveIdentity(held.meta) : null;
        await target.putRecord(to, { version: SAVE_VERSION, userId: '', slot: to, meta, snapshot: best.snapshot },
          (now) => (now ? saveIdentity(now.meta) : null) === was);
        adopted = true;
      }
      // Those that cannot go back but hold play the slot does not. Each is marked as waiting before anything else is
      // tried, and stays until it is in a slot of the player's: the newest goes in now if one is free.
      const stranded = group.filter((c) => c !== best && (c.meta.waiting || (spare && lost(c, held)))).sort((a, b) => b.meta.savedAt - a.meta.savedAt);
      for (const copy of stranded) if (!copy.meta.waiting) { copy.meta.waiting = true; await copy.rewrite(); }
      const rescued = !!spare && stranded.length > 0 && await rescue(target, stranded[0], spare.name, spare.told);
      for (const copy of group) {
        // One leaving is kept in two places: both go when its city is rescued.
        const waits = stranded.includes(copy) && !(rescued && copy.meta.writeId === stranded[0].meta.writeId);
        if (!waits) await copy.forget();
      }
    }
  } catch (err) {
    // Kept for the next start: IndexedDB may only be busy, or another tab got there first.
    console.warn('Could not keep the save made on leaving:', err);
    await thin(copies.filter((c) => !c.meta.waiting));
  }
  return adopted;
}
