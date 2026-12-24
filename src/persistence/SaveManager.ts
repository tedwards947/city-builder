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

import type { IStore, SlotInfo, SaveMeta, SaveRecord } from './SaveFormat';
import { SAVE_VERSION, migrate } from './SaveFormat';
import { serialize, deserialize, type VibeBootstrapper } from './Serializer';
import type { World, TerrainOptions } from '../sim/World';
import { encodeSaveFile, decodeSaveFile } from './SaveFile';
import { rememberView, type SavedView } from './savedView';
import { VERSION_LABEL } from '../version';

export const DEFAULT_USER_ID = 'local';

/** The map settings a save's meta kept (the terrain itself is saved as bytes), so saving the loaded city again keeps them. */
function terrainOptionsOf(meta: SaveMeta | undefined): TerrainOptions {
  const water = meta?.mapSettings?.waterAmount, country = meta?.mapSettings?.countryside;
  return { ...(water ? { waterAmount: water } : {}), ...(country === 'farmland' || country === 'mixed' || country === 'dry' || country === 'verydry' ? { countryside: country } : {}) };
}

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

  async saveGame(world: World, slot: number, name?: string): Promise<void> {
    this.beforeSave?.(world);
    const meta = this._meta(world, name ?? `City ${slot}`);
    await this.store.save(this.userId, slot, meta, serialize(world));
    this._stamp(world, slot, meta.savedAt);
  }

  /** The savedAt of what `slot` holds now (not of a world in play); null if empty. For the save made on leaving (leaveSave.ts). */
  async savedAtOfSlot(slot: number): Promise<number | null> {
    const held = (await this.store.list(this.userId)).find((s) => s.slot === slot);
    return held && typeof held.meta?.savedAt === 'number' ? held.meta.savedAt : null;
  }

  /** Copy what `from` holds, as it is, to `to`. */
  async copySlot(from: number, to: number): Promise<void> {
    await this.store.copy(this.userId, from, to);
  }

  /** Write a save record, as read from a save file, into `slot`. */
  async putRecord(slot: number, record: SaveRecord): Promise<void> {
    await this.store.save(this.userId, slot, record.meta, record.snapshot);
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
    return world;
  }

  private _meta(world: World, name: string): SaveMeta {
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
