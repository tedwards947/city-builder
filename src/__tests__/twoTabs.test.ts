// Two tabs on one city (persistence/SaveManager.ts): neither writes over what the other has saved since it looked.
import { describe, it, expect, vi, afterEach } from 'vitest';
import { World } from '../sim/World';
import { SaveManager } from '../persistence/SaveManager';
import { Autosave, AUTOSAVE_SLOT, AUTOSAVE_NAME, saveToSlot } from '../persistence/Autosave';
import { keepLeaveSave, adoptLeaveSave } from '../persistence/leaveSave';
import { SaveConflictError, SAVE_VERSION, saveIdentity } from '../persistence/SaveFormat';
import { asStorage, MemoryStorage, MemoryStore } from './memoryStore';

const city = (): World => new World(32, 32, 3);
afterEach(() => { vi.restoreAllMocks(); });

async function twoTabs() {
  const store = new MemoryStore();
  await new SaveManager(store).saveGame(city(), AUTOSAVE_SLOT, AUTOSAVE_NAME);
  const open = async () => {
    const manager = new SaveManager(store);
    const world = (await manager.loadGame(AUTOSAVE_SLOT))!;
    return { manager, world, save: () => manager.saveGame(world, AUTOSAVE_SLOT, AUTOSAVE_NAME) };
  };
  return { store, a: await open(), b: await open() };
}
const held = (store: MemoryStore) => saveIdentity(store.records.get(AUTOSAVE_SLOT)!.meta);

describe('two tabs on one city', () => {
  it('the tab left behind writes nothing, and says what it found', async () => {
    const { store, a, b } = await twoTabs();
    await a.save();
    const kept = held(store);
    await expect(b.save()).rejects.toBeInstanceOf(SaveConflictError);
    expect(held(store)).toBe(kept);
    expect((await b.manager.otherTabsSave(AUTOSAVE_SLOT))?.meta.writeId).toBe(kept);
    expect(await a.manager.otherTabsSave(AUTOSAVE_SLOT)).toBeNull();
    await a.save();   // the other goes on as before
  });

  it('one tab saving again and again, or loading and starting other cities, is never refused', async () => {
    const { store, a } = await twoTabs();
    await a.save(); await a.save();
    await a.manager.saveGame(city(), AUTOSAVE_SLOT, AUTOSAVE_NAME);   // New city or Import
    await a.manager.saveGame(city(), 2, 'Two');
    await a.manager.saveGame((await a.manager.loadGame(2))!, AUTOSAVE_SLOT, AUTOSAVE_NAME);   // a slot loaded
    await a.save();
    await store.delete('local', AUTOSAVE_SLOT);                       // emptied: nothing to lose
    await a.save();
  });

  it('two saves begun together: one lands', async () => {
    const { a, b } = await twoTabs();
    const done = await Promise.allSettled([a.save(), b.save()]);
    expect(done.map((d) => d.status)).toEqual(['fulfilled', 'rejected']);
  });

  it('clocks do not matter: an id decides, whatever the time of saving', async () => {
    const { a, b } = await twoTabs();
    vi.spyOn(Date, 'now').mockReturnValue(1000);   // both in one millisecond, and in the past
    await a.save();
    await expect(b.save()).rejects.toBeInstanceOf(SaveConflictError);
  });

  it('notices a save by an older build, which has no id', async () => {
    const { store, a } = await twoTabs();
    const r = store.records.get(AUTOSAVE_SLOT)!;
    const { writeId: _id, ...meta } = r.meta;
    store.records.set(AUTOSAVE_SLOT, { ...r, meta: { ...meta, savedAt: meta.savedAt - 5 } });
    await expect(a.save()).rejects.toBeInstanceOf(SaveConflictError);
  });

  it('carries the version of a save from a newer build', async () => {
    const { store, a } = await twoTabs();
    const r = store.records.get(AUTOSAVE_SLOT)!;
    store.records.set(AUTOSAVE_SLOT, { ...r, version: (SAVE_VERSION + 1) as typeof r.version, meta: { ...r.meta, writeId: 'newer' } });
    expect((await a.manager.otherTabsSave(AUTOSAVE_SLOT))?.version).toBe(SAVE_VERSION + 1);
    await expect(a.save()).rejects.toMatchObject({ version: SAVE_VERSION + 1 });
  });

  it('a tab never takes its own save for another\'s: a leave copy another page put in the slot', async () => {
    const { store, a } = await twoTabs();
    const ls = new MemoryStorage();
    keepLeaveSave(asStorage(ls), a.manager, a.world, 1, AUTOSAVE_NAME);   // it goes to the background
    await new Promise((r) => setTimeout(r, 5));
    expect(await adoptLeaveSave(asStorage(ls), new SaveManager(store), AUTOSAVE_SLOT)).toBe(true);
    expect(await a.manager.otherTabsSave(AUTOSAVE_SLOT)).toBeNull();      // and comes back
    await a.save();
  });

  it('a Save to a slot is checked against what the panel showed, and the autosave after it like any other', async () => {
    const { store, a, b } = await twoTabs();
    await a.manager.saveGame(a.world, 1, 'One', null);
    await expect(b.manager.saveGame(b.world, 1, 'Mine', null)).rejects.toBeInstanceOf(SaveConflictError);
    expect(store.records.get(1)?.meta.name).toBe('One');
    await b.manager.saveGame(b.world, 1, 'Mine', saveIdentity(store.records.get(1)!.meta));
    await a.save();
    const onOtherTab = vi.fn();
    const autosave = new Autosave(b.manager, () => b.world);
    autosave.onOtherTab = onOtherTab;
    await saveToSlot(b.manager, autosave, b.world, 3, 'Copy', null);
    expect(store.records.get(3)?.meta.name).toBe('Copy');
    expect(onOtherTab).toHaveBeenCalledOnce();
  });
});
