// Periodic autosave to a dedicated slot.
// Driven from the frame loop via tick(now); never throws into the caller.

import type { World } from '../sim/World';
import { SaveConflictError } from './SaveFormat';
import { slotFor } from './practice';

export { AUTOSAVE_SLOT, AUTOSAVE_BACKUP_SLOT } from './slots';
export const AUTOSAVE_NAME = 'Autosave';
export const AUTOSAVE_INTERVAL_MS = 60_000;
// Longest gap between frames that counts as play time. Frames stop while the
// tab is hidden (and the game is saved as it hides), so without this the
// first frame back would count the whole absence and save again at once.
export const AUTOSAVE_MAX_FRAME_GAP_MS = 2_000;
/**
 * Also saved this long after the player's last edit (owner via PM, 2026-12-07), paused or not. The save
 * when the page is left does not land before a refresh (IndexedDB is asynchronous and the browser drops
 * it), so without this a refresh lost up to a minute of building. Debounced: a run of edits saves once,
 * when it stops. One save is ~10 ms on the main thread on the biggest test city (golden-1).
 */
export const AUTOSAVE_EDIT_DELAY_MS = 3_000;

/** The slice of SaveManager that Autosave needs. */
export interface AutosaveTarget {
  saveGame(world: World, slot: number, name?: string, expect?: string | null): Promise<void>;
}

/**
 * A manual Save to `slot`, then the autosave too (owner, 2026-12-07), so that the autosave, which
 * a refresh opens, is never older than the player's last Save. `autosave` null: the slot only
 * (the autosave is held for a newer build's city, or the city saved is not the one in play).
 */
export async function saveToSlot(target: AutosaveTarget, autosave: Autosave | null, world: World, slot: number, name: string, expect?: string | null): Promise<void> {
  await target.saveGame(world, slot, name, expect);
  if (autosave) await autosave.saveNow();
}

export class Autosave {
  private readonly target: AutosaveTarget;
  private readonly getWorld: () => World | null;
  private readonly intervalMs: number;
  // Unpaused real time accumulated since the last save.
  private elapsedMs = 0;
  private lastTickAt: number | null = null;
  private inFlight = false;
  /** The edit count last seen (null: take the next one as it is, after a reset). */
  private lastChanges: number | null = null;
  /** When the edits seen are due to be saved (null: none waiting). */
  private editDueAt: number | null = null;
  private readonly onFailure?: (err: unknown) => void;
  private failing = false;
  /** Called when another tab has saved the slot since (nothing was written). */
  onOtherTab: ((conflict: SaveConflictError) => void) | null = null;

  /**
   * `onFailure` is called when a save fails, once per run of failures (not on
   * every retry), so the player can be told instead of losing the city silently.
   */
  constructor(target: AutosaveTarget, getWorld: () => World | null, intervalMs = AUTOSAVE_INTERVAL_MS, onFailure?: (err: unknown) => void) {
    this.target = target;
    this.getWorld = getWorld;
    this.intervalMs = intervalMs;
    this.onFailure = onFailure;
  }

  get isSaving(): boolean { return this.inFlight; }

  /** An edit is waiting for its save (due AUTOSAVE_EDIT_DELAY_MS after it): `tick` must keep being called, paused or not. */
  get editPending(): boolean { return this.editDueAt !== null; }

  /** Restart the interval (call when a game starts or is loaded). */
  reset(): void {
    this.elapsedMs = 0;
    this.lastChanges = null;
    this.editDueAt = null;
  }

  /**
   * Call every frame. Saves once `intervalMs` of unpaused real time has
   * accumulated since the last save. Time spent paused does not count.
   */
  tick(now: number, paused: boolean, changes?: number): void {
    const dt = this.lastTickAt === null ? 0 : Math.min(AUTOSAVE_MAX_FRAME_GAP_MS, Math.max(0, now - this.lastTickAt));
    this.lastTickAt = now;
    // `changes`: the player's edit count (CommandHistory.changes). A new edit (re)starts the edit delay.
    if (changes !== undefined) {
      if (this.lastChanges === null) this.lastChanges = changes;
      else if (changes !== this.lastChanges) { this.lastChanges = changes; this.editDueAt = now + AUTOSAVE_EDIT_DELAY_MS; }
    }
    if (this.editDueAt !== null && now >= this.editDueAt && !this.inFlight) { void this.saveNow(); return; }
    if (paused) return;
    this.elapsedMs += dt;
    if (this.elapsedMs < this.intervalMs) return;
    void this.saveNow();
  }

  /**
   * Save immediately. Resolves true if a save was written, false if it was
   * skipped (one already in flight, no world) or failed. Never rejects.
   */
  async saveNow(): Promise<boolean> {
    if (this.inFlight) return false;
    let world: World | null;
    try {
      world = this.getWorld();
    } catch {
      return false;
    }
    if (!world) return false;
    this.inFlight = true;
    this.elapsedMs = 0;
    this.editDueAt = null;           // this save has every edit made so far (the city is copied at once, below)
    try {
      await this.target.saveGame(world, slotFor(world), AUTOSAVE_NAME);
      this.failing = false;
      return true;
    } catch (err) {
      if (err instanceof SaveConflictError) { this.onOtherTab?.(err); return false; }
      console.warn('Autosave failed:', err);
      if (!this.failing) {
        this.failing = true;
        try { this.onFailure?.(err); } catch { /* the notice must not break saving */ }
      }
      return false;
    } finally {
      this.inFlight = false;
    }
  }
}
