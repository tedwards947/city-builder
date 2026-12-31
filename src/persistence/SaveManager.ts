// High-level save/load API. All operations are scoped to a userId.
//
// Default userId is 'local' — a stranger can play without signing in and
// their saves persist in IndexedDB under that key. When auth is added,
// construct SaveManager with the real user ID:
//
//   new SaveManager(store, currentUser.id)
//
// No other code changes needed. The store interface already carries userId
// on every call, so LocalStore and a future RemoteStore both work the same way.

import type { IStore, SlotInfo, SaveMeta, SaveRecord, SaveGuard, WorldSnapshot } from './SaveFormat';
import { beforePlaces } from './placesNotice';
import { SAVE_VERSION, migrate, saveIdentity, SaveConflictError } from './SaveFormat';
import { AUTOSAVE_SLOT, PRACTICE_SLOT } from './slots';
import { serialize, deserialize, type VibeBootstrapper } from './Serializer';
import type { World, TerrainOptions } from '../sim/World';
import { encodeSaveFile, decodeSaveFile } from './SaveFile';
import { rememberView, type SavedView } from './savedView';
import { VERSION_LABEL } from '../version';

export const DEFAULT_USER_ID = 'local';

/** A random id for one write, or for one tab. */
export function randomId(): string {
  return Math.random().toString(36).slice(2, 10) + Math.random().toString(36).slice(2, 6);
}

/** The slots the game writes by itself, and so must never write over another tab's save. */
const isAutomatic = (slot: number): boolean => slot === AUTOSAVE_SLOT || slot === PRACTICE_SLOT;

/** The map settings a save's meta kept (the terrain itself is saved as bytes), so saving the loaded city again keeps them. */
function terrainOptionsOf(meta: SaveMeta | undefined): TerrainOptions {
  const water = meta?.mapSettings?.waterAmount, country = meta?.mapSettings?.countryside;
  return { ...(water ? { waterAmount: water } : {}), ...(country === 'farmland' || country === 'mixed' || country === 'dry' || country === 'verydry' ? { countryside: country } : {}) };
}

/** How many earlier runs of a city a save remembers. */
const HAD = 8;

/** Where copies made on leaving are kept in IndexedDB, after the player's userId: this build's place, then the one up to 1.2 (only read now). */
const LEAVE_USERS = [':leave16', ':leave'] as const;

export class SaveManager {
  private readonly store: IStore;
  readonly userId: string;
  private readonly bootstrapper?: VibeBootstrapper;
  /**
   * The camera view to store with a save of `world` (persistence/savedView.ts), on every save path:
   * slot, autosave and file. Null (or none set): no view is stored.
   */
  viewSource: ((world: World) => SavedView | null) | null = null;

  constructor(store: IStore, userId: string = DEFAULT_USER_ID, bootstrapper?: VibeBootstrapper) {
    this.store = store;
    this.userId = userId;
    this.bootstrapper = bootstrapper;
  }

  /** For each city, per slot, the savedAt of the save it was last written to or loaded from. */
  private readonly stamps = new WeakMap<World, Map<number, number>>();

  /** Called before a city is written out (a slot or a file): the game finishes a sim tick spread over frames. */
  beforeSave: ((world: World) => void) | null = null;
  /** How many edits the player has made to `world` on this page (the game gives it); without it, none. */
  editCount: ((world: World) => number) | null = null;
  /** For each city: this page's run of it, and the runs it was loaded with. */
  private readonly plays = new WeakMap<World, { id: string; had: [string, number][] }>();
  /** For each city, the edit count of its last write to a slot. */
  private readonly written = new WeakMap<World, number>();

  // ── Which save each slot holds, as this tab knows it (two tabs on one city) ──
  // Kept in memory only, so a duplicated tab is a second tab. `seen`: what this tab last read or wrote in a slot
  // (null: it saw the slot empty; no entry: it has not looked). `own`: every write it has begun, landed or not, so
  // that a tab coming back from the background never takes its own save for another's.
  private readonly seen = new Map<number, string | null>();
  private readonly own = new Map<number, Set<string>>();
  private readonly pending = new Map<number, Set<string>>();

  private _set(map: Map<number, Set<string>>, slot: number): Set<string> {
    let set = map.get(slot);
    if (!set) map.set(slot, set = new Set());
    return set;
  }

  /** Whether `held`, what `slot` holds now, is nothing this tab would lose by writing over it. */
  private _ours(slot: number, held: SaveRecord | null): boolean {
    const seen = this.seen.get(slot);
    if (!held || seen === undefined) return true;
    const id = saveIdentity(held.meta);
    return id === seen || (this.own.get(slot)?.has(id) ?? false);
  }

  /**
   * Note what `slot` holds, for a slot this tab is about to write without having loaded it: a save made on leaving
   * then names it, and is adopted even if the first write never landed. No effect once the tab knows the slot.
   */
  async see(slot: number): Promise<void> {
    if (this.seen.has(slot)) return;
    const held = await this.store.load(this.userId, slot);
    if (!this.seen.has(slot)) this.seen.set(slot, held?.meta ? saveIdentity(held.meta) : null);
  }

  /** What another tab has saved in `slot` since this one last read or wrote it; null if nothing. */
  async otherTabsSave(slot: number): Promise<SaveConflictError | null> {
    const held = await this.store.load(this.userId, slot);
    return held && !this._ours(slot, held) ? new SaveConflictError(held) : null;
  }

  /**
   * Save `world` to `slot`. A slot the game writes by itself is left alone if another tab has written it since
   * (SaveConflictError). For the player's own slots, `expect` is what they were shown in it (saveIdentity, or null
   * for empty): refused the same way if it holds something else by now.
   */
  async saveGame(world: World, slot: number, name?: string, expect?: string | null): Promise<void> {
    this.beforeSave?.(world);
    const meta = { ...this._meta(world, name ?? `City ${slot}`), writeId: randomId() };
    const guard: SaveGuard | undefined =
      expect !== undefined ? (held) => !held || saveIdentity(held.meta) === expect
      : isAutomatic(slot) ? (held) => this._ours(slot, held)
      : undefined;
    this._set(this.own, slot).add(meta.writeId);
    this._set(this.pending, slot).add(meta.writeId);
    try {
      await this.store.save(this.userId, slot, meta, serialize(world), guard);
      this.seen.set(slot, meta.writeId);
      this.written.set(world, meta.edits);
    } finally {
      this._set(this.pending, slot).delete(meta.writeId);
    }
    this._stamp(world, slot, meta.savedAt);
  }

  /**
   * The city as a copy to keep as the page is left (persistence/leaveSave.ts): tagged with the writes of `slot` it
   * was built on, and counted as one of this tab's own, since another tab may put it in the slot.
   */
  leaveRecord(world: World, slot: number, name: string): { meta: SaveMeta; snapshot: WorldSnapshot } {
    this.beforeSave?.(world);
    const seen = this.seen.get(slot);
    const meta = { ...this._meta(world, name), writeId: randomId(), base: [...(seen ? [seen] : []), ...(this.pending.get(slot) ?? [])] };
    this._set(this.own, slot).add(meta.writeId);
    return { meta: { ...meta, unsaved: meta.edits !== (this.written.get(world) ?? 0) }, snapshot: serialize(world) };
  }

  /**
   * Keep a copy made on leaving, apart from the slots (under a userId of its own, so no slot list has it, nor a build
   * up to 1.2, which would delete it: leaveSave.ts LEAVE_SAVE_KEY).
   */
  async putLeaveRecord(key: number, meta: SaveMeta, snapshot: WorldSnapshot): Promise<void> {
    await this.store.save(`${this.userId}${LEAVE_USERS[0]}`, key, meta, snapshot);
  }

  /** The copies made on leaving, this build's and those an older one left. */
  async leaveRecords(): Promise<SaveRecord[]> {
    const out: SaveRecord[] = [];
    for (const suffix of LEAVE_USERS) {
      const user = `${this.userId}${suffix}`;
      for (const { slot } of await this.store.list(user)) {
        const record = await this.store.load(user, slot);
        if (record) out.push(record);
      }
    }
    return out;
  }

  /** Forget one of `leaveRecords`, from the place it was found in. */
  async deleteLeaveRecord({ userId, slot }: Pick<SaveRecord, 'userId' | 'slot'>): Promise<void> {
    await this.store.delete(userId, slot);
  }

  /** A closed tab's city waiting for a free slot (persistence/leaveSave.ts), apart from the slots and the leave copies. */
  async putWaiting(key: number, meta: SaveMeta, snapshot: WorldSnapshot): Promise<void> {
    await this.store.save(`${this.userId}:waiting`, key, meta, snapshot);
  }

  async waitingRecords(): Promise<SaveRecord[]> {
    const user = `${this.userId}:waiting`, out: SaveRecord[] = [];
    for (const { slot } of await this.store.list(user)) {
      const record = await this.store.load(user, slot);
      if (record) out.push(record);
    }
    return out;
  }

  async deleteWaiting(key: number): Promise<void> {
    await this.store.delete(`${this.userId}:waiting`, key);
  }

  /** What `slot` holds, as stored. */
  async record(slot: number): Promise<SaveRecord | null> {
    return this.store.load(this.userId, slot);
  }

  /** Copy what `from` holds, as it is, to `to`. */
  async copySlot(from: number, to: number): Promise<void> {
    await this.store.copy(this.userId, from, to);
  }

  /** Write a save record, as read from a save file, into `slot`. */
  async putRecord(slot: number, record: SaveRecord, guard?: SaveGuard): Promise<void> {
    await this.store.save(this.userId, slot, record.meta, record.snapshot, guard);
  }

  /** The savedAt of the save in `slot` that `world` was last written to or loaded from; null if none. */
  savedAtOf(world: World, slot: number): number | null {
    return this.stamps.get(world)?.get(slot) ?? null;
  }

  private _stamp(world: World, slot: number, savedAt: unknown): void {
    if (typeof savedAt !== 'number') return;
    let bySlot = this.stamps.get(world);
    if (!bySlot) this.stamps.set(world, bySlot = new Map());
    bySlot.set(slot, savedAt);
  }

  /** The city as the text of a save file (see SaveFile.ts). Touches no slot. */
  exportGame(world: World, name: string): string {
    this.beforeSave?.(world);
    return encodeSaveFile(this._meta(world, name), serialize(world));
  }

  /** A city from the text of a save file. Throws a readable Error if the file is no good. */
  importGame(text: string): World {
    const record = decodeSaveFile(text);
    const world = deserialize(record.snapshot, this.bootstrapper, terrainOptionsOf(record.meta));
    rememberView(world, record.meta?.view);
    this._loaded(world, record.meta);
    return world;
  }

  /** A city read from a save holds that save's play, so a later write of it covers it (persistence/leaveSave.ts). */
  private _loaded(world: World, meta: SaveMeta | undefined): void {
    const had: [string, number][] = [...(meta?.had ?? []), ...(meta?.play ? [[meta.play, meta.edits ?? 0] as [string, number]] : [])];
    this.plays.set(world, { id: randomId(), had: had.slice(-HAD) });
    if (beforePlaces(meta?.build)) world.loadNotes.beforePlaces = true;
  }

  private _meta(world: World, name: string): SaveMeta & { edits: number } {
    let play = this.plays.get(world);
    if (!play) this.plays.set(world, play = { id: randomId(), had: [] });
    const view = this.viewSource?.(world) ?? null;
    return {
      name,
      savedAt:    Date.now(),
      tick:       world.tick,
      population: world.stats.population,
      money:      world.budget.money,
      mapSettings: {
        width:       world.grid.width,
        height:      world.grid.height,
        waterAmount: world.terrainOptions.waterAmount ?? 'medium',
        ...(world.terrainOptions.countryside ? { countryside: world.terrainOptions.countryside } : {}),
      },
      ...(view ? { view } : {}),
      build: VERSION_LABEL,
      play: play.id,
      edits: this.editCount?.(world) ?? 0,
      ...(play.had.length ? { had: play.had } : {}),
    };
  }

  /**
   * The city in `slot`, upgraded to the current save version; null if the
   * slot is empty. Throws NewerSaveError for a save from a newer build, or
   * another Error if the save cannot be read.
   *
   * `backupSlot`: for a slot the game writes to by itself (the autosave).
   * When the stored save is NOT of the current version, or cannot be read,
   * it is first copied there as it is, so that the next autosave, which
   * overwrites `slot`, cannot lose it: a bad upgrade can be recovered.
   * (A backup already there from a newer build than this one is kept instead.)
   */
  async loadGame(slot: number, backupSlot?: number): Promise<World | null> {
    const raw = await this.store.load(this.userId, slot);
    // What this tab has now seen there, whether or not it can be read.
    this.seen.set(slot, raw?.meta ? saveIdentity(raw.meta) : null);
    if (!raw) return null;
    const keep = async (): Promise<void> => {
      if (backupSlot === undefined) return;
      try {
        // A backup from a NEWER build than this save is a city this build could not open: it is not replaced.
        const held = await this.store.load(this.userId, backupSlot) as { version?: number } | null;
        if (held && (held.version ?? 0) > SAVE_VERSION && (held.version ?? 0) > ((raw as { version?: number }).version ?? 0)) return;
        await this.store.copy(this.userId, slot, backupSlot);
      } catch (err) { console.warn('Could not keep a copy of the old save:', err); }
    };
    let world: World;
    try {
      const record = migrate(raw);
      world = deserialize(record.snapshot, this.bootstrapper, terrainOptionsOf(record.meta));
      rememberView(world, record.meta?.view);
      this._loaded(world, record.meta);
      this._stamp(world, slot, record.meta?.savedAt);
    } catch (err) {
      await keep();
      throw err;
    }
    if ((raw as { version?: number }).version !== SAVE_VERSION) await keep();
    return world;
  }

  async listSlots(): Promise<SlotInfo[]> {
    const slots = await this.store.list(this.userId);
    return slots.sort((a, b) => a.slot - b.slot);
  }

  async deleteSlot(slot: number): Promise<void> {
    await this.store.delete(this.userId, slot);
  }
}
