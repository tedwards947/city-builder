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

/**
 * Each tab's copy is kept under this and `:` its key. The number is the save version the name began with: a build up
 * to 1.2 (save version 15) removes any copy it finds and cannot read, so a cached older page would delete a newer
 * one's. It looks only under its own names, so copies it cannot read are kept under others, here and in IndexedDB
 * (SaveManager LEAVE_USERS). Both places are read, so a copy an older page left is still put back.
 */
export const LEAVE_SAVE_KEY = 'city-builder:leaveSave16';
/** The name up to 1.2, only read now. The bare key is from the oldest builds (their copy names no write it was built on). */
export const OLD_LEAVE_SAVE_KEY = 'city-builder:leaveSave';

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
    if (key && [LEAVE_SAVE_KEY, OLD_LEAVE_SAVE_KEY].some((name) => key === name || key.startsWith(`${name}:`))) keys.push(key);
  }
  return keys;
}

interface Copy { meta: SaveMeta; snapshot: WorldSnapshot; local: boolean; forget: () => void | Promise<void> }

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
      copies.push({ meta, snapshot, local: true, forget });
    } catch { forget(); }
  }
  for (const r of await target.leaveRecords()) {
    const forget = () => target.deleteLeaveRecord(r);
    try {
      const { meta, snapshot } = migrate(r);   // kept by the build before an update
      copies.push({ meta, snapshot, local: false, forget });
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
 * Whether `copy` holds building that `held`, the save its slot ends up with, does not: a tab closed without saving,
 * and another tab (or a New city) has written the slot since. Only where the player built or changed something that
 * page never wrote (`unsaved`); a tab that merely ran along raises nothing, whatever its clock says. Such a copy is
 * moved apart (`putWaiting`).
 */
function lost(copy: Copy, held: SaveMeta | undefined): boolean {
  const { play, edits = 0, unsaved } = copy.meta;
  if (!unsaved || !play || isPractice(copy.snapshot)) return false;
  // Covered: the same page's run wrote these edits after all, or a city loaded from such a write is what is saved.
  return !(held && [...(held.had ?? []), [held.play, held.edits ?? 0] as const].some(([p, e]) => p === play && e >= edits));
}

/** Closed tabs' cities kept while every slot is full: each is a whole city. */
export const WAITING = 2;

/**
 * What became of a copy that could not go back: the player's slot it is in now, or null with no slot free, when the
 * player may `discard` it instead.
 */
export type Rescued = (slot: number | null, waiting?: { population: number; discard: () => Promise<void> }) => void;

/** Keep the newest `WAITING`, one a tab (it may leave more than once before the page is gone), and put the newest of them in a slot of the player's if one is free. */
async function rescue(target: SaveManager, name: string, told: Rescued): Promise<void> {
  const waiting: SaveRecord[] = [], plays = new Set<string>();
  for (const r of (await target.waitingRecords()).sort((a, b) => b.meta.savedAt - a.meta.savedAt)) {
    const { play } = r.meta;
    if (waiting.length === WAITING || (play && plays.has(play))) { await target.deleteWaiting(r.slot); continue; }
    if (play) plays.add(play);
    waiting.push(r);
  }
  const newest = waiting[0];
  if (!newest) return;
  let free: number | undefined;
  for (const slot of PLAYER_SLOTS) if (!(await target.record(slot))) { free = slot; break; }
  if (free === undefined) {
    told(null, { population: newest.meta.population, discard: () => target.deleteWaiting(newest.slot) });
    return;
  }
  const { meta: { base: _base, unsaved: _unsaved, ...meta }, snapshot } = migrate(newest);
  await target.putRecord(free, { version: SAVE_VERSION, userId: '', slot: free, meta: { ...meta, name }, snapshot }, (now) => !now);
  await target.deleteWaiting(newest.slot);
  told(free);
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
      const best = group.filter((c) => follows(c, held))
        .sort((a, b) => (b.meta.base ? 1 : 0) - (a.meta.base ? 1 : 0) || b.meta.savedAt - a.meta.savedAt)[0];
      if (best) {
        const { base: _base, unsaved: _unsaved, ...meta } = best.meta;
        const was = held ? saveIdentity(held.meta) : null;
        await target.putRecord(to, { version: SAVE_VERSION, userId: '', slot: to, meta, snapshot: best.snapshot },
          (now) => (now ? saveIdentity(now.meta) : null) === was);
        adopted = true;
      }
      // Those that cannot go back but hold building the slot does not are moved apart before they are forgotten. Both
      // copies of one leaving have its time, so they go to one place.
      const now = (best ?? { meta: held?.meta }).meta;
      for (const copy of group) if (copy !== best && lost(copy, now)) await target.putWaiting(copy.meta.savedAt, copy.meta, copy.snapshot);
      for (const copy of group) await copy.forget();
    }
  } catch (err) {
    // Kept for the next start: IndexedDB may only be busy, or another tab got there first.
    console.warn('Could not keep the save made on leaving:', err);
    await thin(copies);
  }
  try {
    if (spare) await rescue(target, spare.name, spare.told);
  } catch (err) {
    console.warn('Could not bring back a closed tab\'s city:', err);
  }
  return adopted;
}
