// After a crash: keep the city without making anything worse.

/** How long a city must have run before its crash may replace an older backup (a crash on loading must not). */
export const HEALTHY_MS = 120_000;

export interface KeepDeps {
  /** The city on screen is the player's to save (not the title's, not one held for a newer build). */
  canSave: boolean;
  /** How long it ran before the crash. */
  ranMs: number;
  /** Which saves exist. */
  held: () => Promise<{ autosave: boolean; backup: boolean }>;
  /** Copy the autosave as it is to the backup slot. */
  backUp: () => Promise<void>;
  /** Throws if the city as it is now could not be read back. */
  check: () => void;
  /** Write the city to the autosave. */
  save: () => Promise<void>;
}

/** 'saved'; 'kept': the autosave was left as it was; 'failed': storage refused; 'none': nothing of the player's here. */
export type Kept = 'saved' | 'kept' | 'failed' | 'none';

export async function keepCity(d: KeepDeps): Promise<Kept> {
  if (!d.canSave) return 'none';
  try { d.check(); } catch { return 'kept'; }
  try {
    const held = await d.held();
    if (held.autosave) {
      // The autosave is only written over once it has been copied, and an older backup only gives way to a
      // city that ran a while: otherwise a city that crashes on loading would replace the good copy.
      if (held.backup && d.ranMs < HEALTHY_MS) return 'kept';
      await d.backUp();
    }
    await d.save();
    return 'saved';
  } catch {
    return 'failed';
  }
}
