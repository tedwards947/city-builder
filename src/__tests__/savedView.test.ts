import { describe, it, expect } from 'vitest';
import { World } from '../sim/World';
import { SaveManager } from '../persistence/SaveManager';
import { Autosave, AUTOSAVE_SLOT, AUTOSAVE_BACKUP_SLOT, saveToSlot } from '../persistence/Autosave';
import type { IStore, SaveMeta, SaveRecord, SlotInfo, WorldSnapshot } from '../persistence/SaveFormat';
import { SAVE_VERSION } from '../persistence/SaveFormat';
import { applyView, leaveViewFor, readView, rememberView, savedViewOf, viewOfCamera, writeLeaveView, LEAVE_VIEW_KEY, type ViewCamera } from '../persistence/savedView';
import { TILE_SIZE } from '../render/Projection';

class MemoryStore implements IStore {
  readonly records = new Map<number, SaveRecord>();
  async save(userId: string, slot: number, meta: SaveMeta, snapshot: WorldSnapshot): Promise<void> {
    this.records.set(slot, { version: SAVE_VERSION, userId, slot, meta, snapshot });
  }
  async load(_u: string, slot: number): Promise<SaveRecord | null> { return this.records.get(slot) ?? null; }
  async copy(_u: string, from: number, to: number): Promise<void> {
    const r = this.records.get(from);
    if (r) this.records.set(to, { ...r, slot: to });
  }
  async list(): Promise<SlotInfo[]> { return [...this.records.values()].map(r => ({ slot: r.slot, meta: r.meta })); }
  async delete(_u: string, slot: number): Promise<void> { this.records.delete(slot); }
}

/** localStorage, in memory. */
class MemoryStorage {
  readonly items = new Map<string, string>();
  getItem(k: string): string | null { return this.items.get(k) ?? null; }
  setItem(k: string, v: string): void { this.items.set(k, v); }
}
const asStorage = (s: MemoryStorage): Storage => s as unknown as Storage;

function camera(): ViewCamera {
  return { x: 0, y: 0, zoom: 1.5, viewportW: 800, viewportH: 600, minZoom: 0.25, maxZoom: 5 };
}

/** A manager whose saves store `cam`'s view while `world` is the city on screen. */
function setup(cam: ViewCamera, onScreen: () => World) {
  const store = new MemoryStore();
  const manager = new SaveManager(store);
  manager.viewSource = (w) => (w === onScreen() ? viewOfCamera(cam) : null);
  return { store, manager };
}

describe('saved camera view', () => {
  it('a slot save and load keeps the view, and putting it back shows the same place', async () => {
    const world = new World(64, 48, 1);
    const cam = camera();
    applyView(cam, { x: 20.5, y: 11.25, zoom: 2.5 }, 64, 48);
    const { manager } = setup(cam, () => world);
    await manager.saveGame(world, 3, 'Mine');
    const loaded = (await manager.loadGame(3))!;
    expect(savedViewOf(loaded)).toEqual({ x: 20.5, y: 11.25, zoom: 2.5 });
    const fresh = camera();
    applyView(fresh, savedViewOf(loaded)!, 64, 48);
    expect(fresh.zoom).toBe(2.5);
    expect(fresh.x).toBeCloseTo(cam.x, 6);
    expect(fresh.y).toBeCloseTo(cam.y, 6);
  });

  it('the autosave keeps the view, through the startup restore with its backup slot', async () => {
    const world = new World(64, 64, 2);
    const cam = camera();
    applyView(cam, { x: 40, y: 9, zoom: 0.75 }, 64, 64);
    const { store, manager } = setup(cam, () => world);
    const auto = new Autosave(manager, () => world, 1000);
    expect(await auto.saveNow()).toBe(true);
    expect(store.records.get(AUTOSAVE_SLOT)!.meta.view).toEqual({ x: 40, y: 9, zoom: 0.75 });
    const restored = (await manager.loadGame(AUTOSAVE_SLOT, AUTOSAVE_BACKUP_SLOT))!;
    expect(savedViewOf(restored)).toEqual({ x: 40, y: 9, zoom: 0.75 });
  });

  it('an exported file keeps the view on import', () => {
    const world = new World(32, 32, 3);
    const cam = camera();
    applyView(cam, { x: 5, y: 27, zoom: 4 }, 32, 32);
    const { manager } = setup(cam, () => world);
    const imported = manager.importGame(manager.exportGame(world, 'Exported'));
    expect(savedViewOf(imported)).toEqual({ x: 5, y: 27, zoom: 4 });
  });

  it('an old save without a view has none (the game centres the map, as before)', async () => {
    const world = new World(32, 32, 4);
    const store = new MemoryStore();
    const manager = new SaveManager(store);              // no view source: saves as an older build did
    await manager.saveGame(world, 1);
    expect(store.records.get(1)!.meta.view).toBeUndefined();
    expect(savedViewOf((await manager.loadGame(1))!)).toBeNull();
    expect(savedViewOf(manager.importGame(manager.exportGame(world, 'Old')))).toBeNull();
  });

  it('a city that is not on screen is saved without a view', async () => {
    const shown = new World(16, 16, 5), other = new World(16, 16, 6);
    const { store, manager } = setup(camera(), () => shown);
    await manager.saveGame(other, 2);
    expect(store.records.get(2)!.meta.view).toBeUndefined();
  });

  it('putting a view back clamps the centre to the map and the zoom to the camera limits', () => {
    const cam = camera();
    applyView(cam, { x: -50, y: 900, zoom: 99 }, 64, 48);
    expect(cam.zoom).toBe(5);
    expect(viewOfCamera(cam)).toEqual({ x: 0, y: 48, zoom: 5 });
    applyView(cam, { x: 10, y: 10, zoom: 0.01 }, 64, 48);
    expect(cam.zoom).toBe(0.25);
    expect(cam.x).toBeCloseTo(10 * TILE_SIZE - 800 / (2 * 0.25), 6);
  });

  it('a damaged view field is ignored', () => {
    expect(readView(undefined)).toBeNull();
    expect(readView({ x: 1, y: 2 })).toBeNull();
    expect(readView({ x: 'a', y: 2, zoom: 1 })).toBeNull();
    expect(readView({ x: 1, y: NaN, zoom: 1 })).toBeNull();
    expect(readView({ x: 1, y: 2, zoom: 0 })).toBeNull();
    expect(readView({ x: 1, y: 2, zoom: 1 })).toEqual({ x: 1, y: 2, zoom: 1 });
  });

  // Owner, 2026-12-07, in production: Save, then refresh, opened at the centre. A refresh opens the
  // AUTOSAVE, and the save on leaving never lands before the page is gone (IndexedDB is async).
  it('a Save to a slot also writes the autosave, so a refresh reopens it where it was', async () => {
    const world = new World(64, 64, 7);
    const cam = camera();
    const { store, manager } = setup(cam, () => world);
    const auto = new Autosave(manager, () => world, 60_000);
    applyView(cam, { x: 12, y: 50, zoom: 2 }, 64, 64);
    await saveToSlot(manager, auto, world, 4, 'Harbour');
    expect(store.records.get(4)!.meta).toMatchObject({ name: 'Harbour', view: { x: 12, y: 50, zoom: 2 } });
    expect(store.records.get(AUTOSAVE_SLOT)!.meta).toMatchObject({ name: 'Autosave', view: { x: 12, y: 50, zoom: 2 } });
    const restored = (await manager.loadGame(AUTOSAVE_SLOT, AUTOSAVE_BACKUP_SLOT))!;
    expect(savedViewOf(restored)).toEqual({ x: 12, y: 50, zoom: 2 });
    // The Load panel still lists the slot under its own name, and no backup is made of a current-version autosave.
    const slots = await manager.listSlots();
    expect(slots.find(s => s.slot === 4)!.meta.name).toBe('Harbour');
    expect(store.records.has(AUTOSAVE_BACKUP_SLOT)).toBe(false);
  });

  it('a Save with the autosave held (a newer build\'s city) writes only the slot', async () => {
    const world = new World(32, 32, 8);
    const { store, manager } = setup(camera(), () => world);
    await saveToSlot(manager, null, world, 2, 'Only');
    expect(store.records.has(2)).toBe(true);
    expect(store.records.has(AUTOSAVE_SLOT)).toBe(false);
  });

  it('a refresh without a Save: the view kept on leaving wins, only for the autosave it was kept for', async () => {
    const world = new World(64, 64, 9);
    const cam = camera();
    const { manager } = setup(cam, () => world);
    const auto = new Autosave(manager, () => world, 60_000);
    const storage = new MemoryStorage();
    applyView(cam, { x: 10, y: 10, zoom: 1 }, 64, 64);
    await auto.saveNow();                                 // the last periodic autosave
    const savedAt = manager.savedAtOf(world, AUTOSAVE_SLOT)!;
    expect(savedAt).toBeTypeOf('number');
    applyView(cam, { x: 44, y: 21, zoom: 3 }, 64, 64);    // panned since, then the page is left
    writeLeaveView(asStorage(storage), viewOfCamera(cam), savedAt);
    // Next launch: the autosave loaded matches, so the view on leaving is used.
    const restored = (await manager.loadGame(AUTOSAVE_SLOT, AUTOSAVE_BACKUP_SLOT))!;
    const at = manager.savedAtOf(restored, AUTOSAVE_SLOT)!;
    expect(at).toBe(savedAt);
    const left = leaveViewFor(asStorage(storage), at);
    expect(left).toEqual({ x: 44, y: 21, zoom: 3 });
    rememberView(restored, left);
    expect(savedViewOf(restored)).toEqual({ x: 44, y: 21, zoom: 3 });
    // Any other autosave (a newer one that did land, or another city's) ignores it.
    expect(leaveViewFor(asStorage(storage), savedAt + 1)).toBeNull();
  });

  it('the view kept on leaving survives no storage and damaged text', () => {
    writeLeaveView(null, { x: 1, y: 1, zoom: 1 }, 5);
    expect(leaveViewFor(null, 5)).toBeNull();
    const storage = new MemoryStorage();
    storage.setItem(LEAVE_VIEW_KEY, '{not json');
    expect(leaveViewFor(asStorage(storage), 5)).toBeNull();
    storage.setItem(LEAVE_VIEW_KEY, JSON.stringify({ view: { x: 1 }, savedAt: 5 }));
    expect(leaveViewFor(asStorage(storage), 5)).toBeNull();
    const full = { getItem: () => null, setItem: () => { throw new Error('QuotaExceededError'); } } as unknown as Storage;
    expect(() => writeLeaveView(full, { x: 1, y: 1, zoom: 1 }, 5)).not.toThrow();
  });
});
