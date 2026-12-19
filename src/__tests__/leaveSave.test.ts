// The save made on leaving the page (persistence/leaveSave.ts, QA #921): written synchronously to localStorage, and put in
// the autosave slot at the next start if it is newer than what the slot holds.
import { describe, it, expect, vi } from 'vitest';
import { World } from '../sim/World';
import { ROAD_STREET } from '../sim/constants';
import { SaveManager } from '../persistence/SaveManager';
import { AUTOSAVE_SLOT, AUTOSAVE_NAME } from '../persistence/Autosave';
import type { IStore, SaveMeta, SaveRecord, SlotInfo, WorldSnapshot } from '../persistence/SaveFormat';
import { SAVE_VERSION } from '../persistence/SaveFormat';
import { writeLeaveSave, readLeaveSave, adoptLeaveSave, LEAVE_SAVE_KEY } from '../persistence/leaveSave';

class MemoryStore implements IStore {
  readonly records = new Map<number, SaveRecord>();
  async save(userId: string, slot: number, meta: SaveMeta, snapshot: WorldSnapshot): Promise<void> {
    this.records.set(slot, { version: SAVE_VERSION, userId, slot, meta, snapshot });
  }
  async load(_u: string, slot: number): Promise<SaveRecord | null> { return this.records.get(slot) ?? null; }
  async copy(_u: string, from: number, to: number): Promise<void> { const r = this.records.get(from); if (r) this.records.set(to, { ...r, slot: to }); }
  async list(): Promise<SlotInfo[]> { return [...this.records.values()].map(r => ({ slot: r.slot, meta: r.meta })); }
  async delete(_u: string, slot: number): Promise<void> { this.records.delete(slot); }
}
class MemoryStorage {
  readonly items = new Map<string, string>();
  quota = Infinity;
  getItem(k: string): string | null { return this.items.get(k) ?? null; }
  setItem(k: string, v: string): void { if (v.length > this.quota) throw new Error('QuotaExceededError'); this.items.set(k, v); }
  removeItem(k: string): void { this.items.delete(k); }
}
const asStorage = (s: MemoryStorage): Storage => s as unknown as Storage;

function city(): World { const w = new World(32, 32, 3); return w; }

describe('the save made on leaving', () => {
  it('a refresh keeps an edit the IndexedDB write never got to', async () => {
    const store = new MemoryStore(), manager = new SaveManager(store), ls = new MemoryStorage();
    const w = city();
    await manager.saveGame(w, AUTOSAVE_SLOT, AUTOSAVE_NAME);              // the periodic autosave
    const before = (await store.load('', AUTOSAVE_SLOT))!.meta.savedAt;
    await new Promise((r) => setTimeout(r, 5));
    for (let x = 4; x < 12; x++) expect(w.setRoad(x, 10, ROAD_STREET)).toBe(true);   // the edit
    // The page is left: only the synchronous copy lands.
    expect(writeLeaveSave(asStorage(ls), manager.exportGame(w, AUTOSAVE_NAME))).toBe(true);
    // Next start.
    expect(await adoptLeaveSave(asStorage(ls), manager, AUTOSAVE_SLOT)).toBe(true);
    expect(ls.items.has(LEAVE_SAVE_KEY)).toBe(false);
    expect((await store.load('', AUTOSAVE_SLOT))!.meta.savedAt).toBeGreaterThan(before);
    const back = (await manager.loadGame(AUTOSAVE_SLOT))!;
    expect(back.layers.roadClass[10 * 32 + 6]).toBe(ROAD_STREET);
  });

  it('is ignored, and removed, when the autosave landed after all', async () => {
    const store = new MemoryStore(), manager = new SaveManager(store), ls = new MemoryStorage();
    const w = city();
    writeLeaveSave(asStorage(ls), manager.exportGame(w, AUTOSAVE_NAME));
    await new Promise((r) => setTimeout(r, 5));
    await manager.saveGame(w, AUTOSAVE_SLOT, AUTOSAVE_NAME);              // newer
    const held = store.records.get(AUTOSAVE_SLOT);
    expect(await adoptLeaveSave(asStorage(ls), manager, AUTOSAVE_SLOT)).toBe(false);
    expect(store.records.get(AUTOSAVE_SLOT)).toBe(held);
    expect(ls.items.has(LEAVE_SAVE_KEY)).toBe(false);
  });

  it('fills an empty autosave slot (a refresh before the first autosave)', async () => {
    const store = new MemoryStore(), manager = new SaveManager(store), ls = new MemoryStorage();
    writeLeaveSave(asStorage(ls), manager.exportGame(city(), AUTOSAVE_NAME));
    expect(await adoptLeaveSave(asStorage(ls), manager, AUTOSAVE_SLOT)).toBe(true);
    expect(store.records.get(AUTOSAVE_SLOT)?.meta.name).toBe(AUTOSAVE_NAME);
  });

  it('never throws: no storage, a full one, a damaged copy', async () => {
    const manager = new SaveManager(new MemoryStore());
    expect(writeLeaveSave(null, 'x')).toBe(false);
    const full = new MemoryStorage(); full.quota = 10;
    full.items.set(LEAVE_SAVE_KEY, 'older copy');
    expect(writeLeaveSave(asStorage(full), manager.exportGame(city(), AUTOSAVE_NAME))).toBe(false);
    expect(full.items.has(LEAVE_SAVE_KEY)).toBe(false);                   // the stale one does not stay to be mistaken for this
    const bad = new MemoryStorage(); bad.items.set(LEAVE_SAVE_KEY, '{not json');
    expect(readLeaveSave(asStorage(bad))).toBeNull();
    expect(bad.items.has(LEAVE_SAVE_KEY)).toBe(false);
    expect(await adoptLeaveSave(null, manager, AUTOSAVE_SLOT)).toBe(false);
  });

  it('keeps the copy for the next start when the slot cannot be written', async () => {
    const store = new MemoryStore(), manager = new SaveManager(store), ls = new MemoryStorage();
    writeLeaveSave(asStorage(ls), manager.exportGame(city(), AUTOSAVE_NAME));
    const warn = vi.spyOn(console, 'warn').mockImplementation(() => {});
    store.save = async () => { throw new Error('busy'); };
    expect(await adoptLeaveSave(asStorage(ls), manager, AUTOSAVE_SLOT)).toBe(false);
    expect(ls.items.has(LEAVE_SAVE_KEY)).toBe(true);
    warn.mockRestore();
  });
});
