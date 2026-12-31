// The save made on leaving the page (persistence/leaveSave.ts, QA #921): kept apart from the slots, and put in the
// autosave slot at the next start if the slot still holds what it was built on.
import { describe, it, expect, vi } from 'vitest';
import { World } from '../sim/World';
import { ROAD_STREET } from '../sim/constants';
import { SaveManager } from '../persistence/SaveManager';
import { AUTOSAVE_SLOT, AUTOSAVE_NAME } from '../persistence/Autosave';
import { keepLeaveSave, adoptLeaveSave, writeLeaveText, LEAVE_SAVE_KEY, OLD_LEAVE_SAVE_KEY } from '../persistence/leaveSave';
import { asStorage, MemoryStorage, MemoryStore } from './memoryStore';

const city = (): World => new World(32, 32, 3);
/** The player's edits to each city, as the game counts them. */
const edits = new WeakMap<World, number>();
const build = (w: World) => edits.set(w, (edits.get(w) ?? 0) + 1);
const road = (w: World, y: number) => { for (let x = 4; x < 12; x++) expect(w.setRoad(x, y, ROAD_STREET)).toBe(true); build(w); };
const has = (w: World, y: number) => w.layers.roadClass[y * 32 + 6] === ROAD_STREET;

/** One page: its own manager over the shared store and storage, the autosave read as at boot. */
async function tab(store: MemoryStore, ls: MemoryStorage, n: number) {
  const manager = new SaveManager(store);
  manager.editCount = (w) => edits.get(w) ?? 0;
  await adoptLeaveSave(asStorage(ls), manager, AUTOSAVE_SLOT);
  const world = (await manager.loadGame(AUTOSAVE_SLOT)) ?? city();
  return {
    manager, world,
    save: () => manager.saveGame(world, AUTOSAVE_SLOT, AUTOSAVE_NAME),
    leave: () => keepLeaveSave(asStorage(ls), manager, world, n, AUTOSAVE_NAME),
  };
}
const next = async (store: MemoryStore, ls: MemoryStorage) => (await tab(store, ls, 99)).world;
const settle = () => new Promise((r) => setTimeout(r, 5));

describe('the save made on leaving', () => {
  it('a refresh keeps an edit the autosave never got to, from either copy', async () => {
    for (const quota of [Infinity, 10]) {   // 10: a city over the localStorage quota, with the IndexedDB copy only
      const store = new MemoryStore(), ls = new MemoryStorage(); ls.quota = quota;
      const a = await tab(store, ls, 1);
      await a.save();
      road(a.world, 10);
      a.leave();
      await settle();
      expect(has(await next(store, ls), 10)).toBe(true);
      expect(ls.items.size).toBe(0);
      expect(await a.manager.leaveRecords()).toHaveLength(0);
    }
  });

  it('is ignored, and removed, when the autosave landed after all', async () => {
    const store = new MemoryStore(), ls = new MemoryStorage();
    const a = await tab(store, ls, 1);
    a.leave();
    await settle();
    road(a.world, 10);
    await a.save();
    expect(has(await next(store, ls), 10)).toBe(true);
    expect(ls.items.size).toBe(0);
  });

  it('fills an empty autosave slot (a refresh before the first autosave)', async () => {
    const store = new MemoryStore(), ls = new MemoryStorage();
    (await tab(store, ls, 1)).leave();
    await settle();
    expect(await adoptLeaveSave(asStorage(ls), new SaveManager(store), AUTOSAVE_SLOT)).toBe(true);
    expect(store.records.get(AUTOSAVE_SLOT)?.meta.name).toBe(AUTOSAVE_NAME);
    expect(store.records.get(AUTOSAVE_SLOT)?.meta.base).toBeUndefined();
  });

  it('a tab left behind closing last wipes out neither the save nor the other tab\'s copy', async () => {
    for (const quota of [Infinity, 10]) {
      const store = new MemoryStore(), ls = new MemoryStorage(); ls.quota = quota;
      const first = await tab(store, ls, 1); await first.save();
      const old = await tab(store, ls, 2), current = await tab(store, ls, 3);
      road(current.world, 10);
      await current.save();
      road(current.world, 14);
      current.leave();                       // its autosave did not land
      await settle();
      road(old.world, 20);
      old.leave();                           // closed last, with the newest time of saving
      await settle();
      const w = await next(store, ls);
      expect([has(w, 10), has(w, 14), has(w, 20)]).toEqual([true, true, false]);
    }
  });

  describe('a copy from an older build, which names nothing', () => {
    const oldCopy = async (ls: MemoryStorage) => {
      await settle();
      const w = city(); road(w, 20);
      writeLeaveText(asStorage(ls), OLD_LEAVE_SAVE_KEY, new SaveManager(new MemoryStore()).exportGame(w, AUTOSAVE_NAME));
    };

    it('goes over an older build\'s save that is older', async () => {
      const store = new MemoryStore(), ls = new MemoryStorage();
      const a = await tab(store, ls, 1); await a.save();
      delete store.records.get(AUTOSAVE_SLOT)!.meta.writeId;
      await oldCopy(ls);
      expect(has(await next(store, ls), 20)).toBe(true);
    });

    it('never goes over a save with an id: its tab never saw that save', async () => {
      const store = new MemoryStore(), ls = new MemoryStorage();
      const a = await tab(store, ls, 1); road(a.world, 10); await a.save();
      await oldCopy(ls);
      const w = await next(store, ls);
      expect([has(w, 10), has(w, 20)]).toEqual([true, false]);
      expect(ls.items.size).toBe(0);
    });
  });

  it('never throws: no storage, a full one, a damaged copy', async () => {
    const manager = new SaveManager(new MemoryStore());
    expect(writeLeaveText(null, LEAVE_SAVE_KEY, 'x')).toBe(false);
    const full = new MemoryStorage(); full.quota = 10;
    full.items.set(LEAVE_SAVE_KEY, 'older copy');
    expect(writeLeaveText(asStorage(full), LEAVE_SAVE_KEY, 'a longer text than that')).toBe(false);
    expect(full.items.has(LEAVE_SAVE_KEY)).toBe(false);                   // the stale one does not stay to be mistaken for this
    const bad = new MemoryStorage(); bad.items.set(`${LEAVE_SAVE_KEY}:7`, '{not json');
    expect(await adoptLeaveSave(asStorage(bad), manager, AUTOSAVE_SLOT)).toBe(false);
    expect(bad.items.size).toBe(0);
    expect(await adoptLeaveSave(null, manager, AUTOSAVE_SLOT)).toBe(false);
  });

  it('keeps the copy for the next start when the slot cannot be written', async () => {
    const store = new MemoryStore(), ls = new MemoryStorage();
    (await tab(store, ls, 1)).leave();
    await settle();
    const warn = vi.spyOn(console, 'warn').mockImplementation(() => {});
    store.save = async () => { throw new Error('busy'); };
    expect(await adoptLeaveSave(asStorage(ls), new SaveManager(store), AUTOSAVE_SLOT)).toBe(false);
    expect(ls.items.size).toBe(1);
    warn.mockRestore();
  });

  it('copies that cannot be adopted do not pile up: the newest two of each kind are kept', async () => {
    const store = new MemoryStore(), ls = new MemoryStorage();
    const manager = new SaveManager(store);
    for (let n = 1; n <= 5; n++) { keepLeaveSave(asStorage(ls), manager, city(), n, AUTOSAVE_NAME); await settle(); }
    const warn = vi.spyOn(console, 'warn').mockImplementation(() => {});
    store.save = async () => { throw new Error('full'); };
    await adoptLeaveSave(asStorage(ls), manager, AUTOSAVE_SLOT);
    expect([...ls.items.keys()]).toEqual([`${LEAVE_SAVE_KEY}:4`, `${LEAVE_SAVE_KEY}:5`]);
    expect(await manager.leaveRecords()).toHaveLength(2);
    // With IndexedDB gone altogether, the same for localStorage.
    for (let n = 6; n <= 9; n++) { keepLeaveSave(asStorage(ls), manager, city(), n, AUTOSAVE_NAME); await settle(); }
    store.list = async () => { throw new Error('no IndexedDB'); };
    await adoptLeaveSave(asStorage(ls), manager, AUTOSAVE_SLOT);
    expect([...ls.items.keys()]).toEqual([`${LEAVE_SAVE_KEY}:8`, `${LEAVE_SAVE_KEY}:9`]);
    warn.mockRestore();
  });

  it('keeps the copy when the slot is emptied while it is being adopted', async () => {
    const store = new MemoryStore(), ls = new MemoryStorage();
    const a = await tab(store, ls, 1); await a.save(); a.leave(); await settle();
    const manager = new SaveManager(store);
    const record = manager.record.bind(manager);
    manager.record = async (slot) => { const r = await record(slot); await store.delete('local', slot); return r; };
    const warn = vi.spyOn(console, 'warn').mockImplementation(() => {});
    expect(await adoptLeaveSave(asStorage(ls), manager, AUTOSAVE_SLOT)).toBe(false);
    expect(ls.items.size).toBe(1);
    expect(await manager.leaveRecords()).toHaveLength(1);
    warn.mockRestore();
  });

  describe('beside a page of 1.2 (save version 15) in the same browser', () => {
    /** What 1.2 does to copies as it starts, once the slot holds a newer save: it removes all it finds under its names. */
    const start12 = async (store: MemoryStore, ls: MemoryStorage) => {
      for (const key of [...ls.items.keys()]) if (key === 'city-builder:leaveSave' || key.startsWith('city-builder:leaveSave:')) ls.items.delete(key);
      for (const { slot } of await store.list('local:leave')) await store.delete('local:leave', slot);
    };
    /** Move the copies just made to where 1.2 keeps them. */
    const as12 = async (store: MemoryStore, ls: MemoryStorage) => {
      for (const [key, text] of [...ls.items]) { ls.items.delete(key); ls.items.set(key.replace(LEAVE_SAVE_KEY, OLD_LEAVE_SAVE_KEY), text); }
      for (const { slot } of await store.list('local:leave16')) {
        const r = (await store.load('local:leave16', slot))!;
        await store.save('local:leave', slot, r.meta, r.snapshot);
        await store.delete('local:leave16', slot);
      }
    };
    const left = async (store: MemoryStore, ls: MemoryStorage) =>
      ls.items.size + (await store.list('local:leave')).length + (await store.list('local:leave16')).length;

    it('an edit left by a closed tab outlives a start of 1.2, from either copy', async () => {
      for (const quota of [Infinity, 10]) {
        const store = new MemoryStore(), ls = new MemoryStorage(); ls.quota = quota;
        const a = await tab(store, ls, 1); await a.save();
        road(a.world, 10); a.leave(); await settle();
        await start12(store, ls);
        expect(await left(store, ls)).toBe(quota === 10 ? 1 : 2);
        expect(has(await next(store, ls), 10)).toBe(true);
        expect(await left(store, ls)).toBe(0);
      }
    });

    it('an edit left by a tab of 1.2 is put back, from either copy', async () => {
      for (const quota of [Infinity, 10]) {
        const store = new MemoryStore(), ls = new MemoryStorage(); ls.quota = quota;
        const a = await tab(store, ls, 1); await a.save();
        road(a.world, 10); a.leave(); await settle();
        await as12(store, ls);
        expect(await store.list('local:leave16')).toHaveLength(0);
        expect(has(await next(store, ls), 10)).toBe(true);
        expect(await left(store, ls)).toBe(0);
      }
    });

    it('with a copy in both places the newest goes back, the other is kept once, and both places are cleared', async () => {
      for (const newestIs12 of [false, true]) {
        const store = new MemoryStore(), ls = new MemoryStorage();
        const first = await tab(store, ls, 1); await first.save();
        // The same tab key in both places: each copy must be forgotten where it was found.
        const older = await tab(store, ls, 7), newer = await tab(store, ls, 7);
        const by12 = newestIs12 ? newer : older, by13 = newestIs12 ? older : newer;
        const leaveIn = async (t: typeof older, y: number) => {
          road(t.world, y);
          if (t === by13) { t.leave(); await settle(); return; }
          const aside = new MemoryStorage(), kept = await store.load('local:leave16', 7);
          keepLeaveSave(asStorage(aside), t.manager, t.world, 7, AUTOSAVE_NAME); await settle();
          await as12(store, aside);
          for (const [k, v] of aside.items) ls.items.set(k, v);
          if (kept) await store.save('local:leave16', 7, kept.meta, kept.snapshot);
        };
        await leaveIn(older, 10); await leaveIn(newer, 14);
        expect(by12.world).not.toBe(by13.world);
        expect(await left(store, ls)).toBe(4);
        const told = vi.fn(), manager = new SaveManager(store);
        const start = () => adoptLeaveSave(asStorage(ls), manager, AUTOSAVE_SLOT, { name: 'Closed', told });
        await start(); await start();
        const back = (await manager.loadGame(AUTOSAVE_SLOT))!, kept = (await manager.loadGame(1))!;
        expect([has(back, 10), has(back, 14)]).toEqual([false, true]);
        expect([has(kept, 10), has(kept, 14)]).toEqual([true, false]);
        expect(told).toHaveBeenCalledExactlyOnceWith(1);
        expect(store.records.has(2)).toBe(false);
        expect(await left(store, ls)).toBe(0);
        expect(await manager.waitingRecords()).toHaveLength(0);
      }
    });
  });

  describe('a closed tab\'s city that can no longer go back', () => {
    /** Tab 1 is left with play it never saved (up to tick 500); then tab 2 saves. */
    const stranded = async (laterTick: number) => {
      const store = new MemoryStore(), ls = new MemoryStorage();
      const a = await tab(store, ls, 1); await a.save();
      const b = await tab(store, ls, 2);
      road(a.world, 10); a.world.tick = 500;
      a.leave();
      await settle();
      b.world.tick = laterTick;
      await b.save();
      return { store, ls };
    };
    const boot = async (store: MemoryStore, ls: MemoryStorage) => {
      const told = vi.fn();
      await adoptLeaveSave(asStorage(ls), new SaveManager(store), AUTOSAVE_SLOT, { name: 'Closed', told });
      return told;
    };

    it('is kept in the first free slot, and said so', async () => {
      const { store, ls } = await stranded(100);
      const told = await boot(store, ls);
      expect(told).toHaveBeenCalledExactlyOnceWith(1);
      expect(store.records.get(1)?.meta.name).toBe('Closed');
      expect(store.records.get(1)?.snapshot.tick).toBe(500);
      expect(store.records.get(AUTOSAVE_SLOT)?.snapshot.tick).toBe(100);
      expect(ls.items.size).toBe(0);
    });

    it('waits, without overwriting anything, while every slot is full', async () => {
      const { store, ls } = await stranded(100);
      const manager = new SaveManager(store);
      for (let slot = 1; slot <= 5; slot++) await manager.saveGame(city(), slot, `Mine ${slot}`, null);
      expect(await boot(store, ls)).toHaveBeenCalledExactlyOnceWith(null, expect.anything());
      expect(store.records.get(1)?.meta.name).toBe('Mine 1');
      store.records.delete(3);
      expect(await boot(store, ls)).toHaveBeenCalledExactlyOnceWith(3);
      expect(store.records.get(3)?.snapshot.tick).toBe(500);
    });

    it('keeps waiting when the saved city has played past it before a slot is freed (CITY-ONCALL, #1194)', async () => {
      const { store, ls } = await stranded(100);
      const manager = new SaveManager(store);
      for (let slot = 1; slot <= 5; slot++) await manager.saveGame(city(), slot, `Mine ${slot}`, null);
      expect(await boot(store, ls)).toHaveBeenCalledExactlyOnceWith(null, expect.anything());
      const later = await tab(store, ls, 3);
      later.world.tick = 900;
      await later.save();
      expect(await boot(store, ls)).toHaveBeenCalledExactlyOnceWith(null, expect.anything());
      store.records.delete(3);
      expect(await boot(store, ls)).toHaveBeenCalledExactlyOnceWith(3);
      expect(store.records.get(3)?.snapshot.tick).toBe(500);
      expect(ls.items.size).toBe(0);
      expect(await manager.leaveRecords()).toHaveLength(0);
    });

    it('two closed tabs waiting: one slot at a time, neither forgotten', async () => {
      const store = new MemoryStore(), ls = new MemoryStorage();
      const a = await tab(store, ls, 1); await a.save();
      const b = await tab(store, ls, 2), c = await tab(store, ls, 3);
      build(a.world); build(b.world);
      a.world.tick = 500; a.leave();
      b.world.tick = 700; await new Promise((r) => setTimeout(r, 5)); b.leave();
      await settle();
      c.world.tick = 100; await c.save();
      for (const taken of [1, 2]) expect(await boot(store, ls)).toHaveBeenCalledExactlyOnceWith(taken);
      expect([1, 2].map((n) => store.records.get(n)?.snapshot.tick)).toEqual([700, 500]);
      expect(await boot(store, ls)).not.toHaveBeenCalled();
    });

    it('with every slot full keeps only the two newest, in one place each, and Discard stops the message', async () => {
      const store = new MemoryStore(), ls = new MemoryStorage(), manager = new SaveManager(store);
      for (let slot = 1; slot <= 5; slot++) await manager.saveGame(city(), slot, `Mine ${slot}`, null);
      for (let round = 1; round <= 4; round++) {
        const a = await tab(store, ls, round * 2), b = await tab(store, ls, round * 2 + 1);
        build(a.world); a.world.tick = round * 1000; a.leave();
        await settle();
        b.world.tick = round * 1000 - 500; await b.save();
        await boot(store, ls);
      }
      expect(ls.items.size).toBe(0);
      expect(await manager.leaveRecords()).toHaveLength(0);
      expect((await manager.waitingRecords()).map((r) => r.snapshot.tick).sort()).toEqual([3000, 4000]);
      for (let left = 1; left >= 0; left--) {
        const told = await boot(store, ls);
        await told.mock.calls[0][1].discard();
        expect(await manager.waitingRecords()).toHaveLength(left);
      }
      expect(await boot(store, ls)).not.toHaveBeenCalled();
    });

    it('is kept when the other tab has played on past it (CITY-ONCALL, #1199)', async () => {
      const { store, ls } = await stranded(900);
      expect(await boot(store, ls)).toHaveBeenCalledExactlyOnceWith(1);
      expect(store.records.get(1)?.snapshot.tick).toBe(500);
      expect(store.records.get(1)?.meta.unsaved).toBeUndefined();
    });

    it('is one city however often the closing tab left a copy', async () => {
      const store = new MemoryStore(), ls = new MemoryStorage();
      const a = await tab(store, ls, 1); await a.save();
      const b = await tab(store, ls, 2);
      road(a.world, 10); a.leave();
      await settle();
      const [older] = await a.manager.leaveRecords();
      road(a.world, 14); a.leave();
      await settle();
      await a.manager.putLeaveRecord(77, older.meta, older.snapshot);   // the earlier write outlived the later one
      await b.save();
      expect(await boot(store, ls)).toHaveBeenCalledExactlyOnceWith(1);
      expect(await boot(store, ls)).not.toHaveBeenCalled();
      const rescued = (await a.manager.loadGame(1))!;
      expect([has(rescued, 10), has(rescued, 14)]).toEqual([true, true]);
    });

    it('says nothing of a tab that only ran along, however far its clock got', async () => {
      const store = new MemoryStore(), ls = new MemoryStorage();
      const a = await tab(store, ls, 1); road(a.world, 10); await a.save();
      const b = await tab(store, ls, 2);
      a.world.tick = 500; a.leave();           // nothing built since it was saved
      await settle();
      b.world.tick = 100; await b.save();
      expect(await boot(store, ls)).not.toHaveBeenCalled();
      const c = await tab(store, ls, 3), d = await tab(store, ls, 4);
      c.world.tick = 800; c.leave();           // opened, watched, closed
      await settle();
      await d.save();
      expect(await boot(store, ls)).not.toHaveBeenCalled();
      expect(await a.manager.waitingRecords()).toHaveLength(0);
    });

    it('says nothing after a refresh whose autosave did land', async () => {
      const store = new MemoryStore(), ls = new MemoryStorage();
      const a = await tab(store, ls, 1); await a.save();
      road(a.world, 10);
      a.leave();
      await settle();
      await a.save();
      expect(await boot(store, ls)).not.toHaveBeenCalled();
    });

    it('says nothing when the city saved since was loaded from a write that had the edits', async () => {
      const store = new MemoryStore(), ls = new MemoryStorage();
      const a = await tab(store, ls, 1); await a.save();
      road(a.world, 10);
      a.leave();
      await settle();
      await a.save();
      const manager = new SaveManager(store);
      const loaded = (await manager.loadGame(AUTOSAVE_SLOT))!;
      await manager.saveGame(loaded, AUTOSAVE_SLOT, AUTOSAVE_NAME, store.records.get(AUTOSAVE_SLOT)!.meta.writeId);
      expect(await boot(store, ls)).not.toHaveBeenCalled();
    });

    it('is still kept at the next start when it could not be moved apart, whatever the clock then says', async () => {
      const { store, ls } = await stranded(100);
      const save = store.save.bind(store);
      store.save = async (user, ...rest) => { if (user.endsWith(':waiting')) throw new Error('full'); return save(user, ...rest); };
      const warn = vi.spyOn(console, 'warn').mockImplementation(() => {});
      expect(await boot(store, ls)).not.toHaveBeenCalled();
      store.save = save;
      store.records.set(AUTOSAVE_SLOT, { ...store.records.get(AUTOSAVE_SLOT)!, meta: { ...store.records.get(AUTOSAVE_SLOT)!.meta, tick: 900 }, snapshot: { ...store.records.get(AUTOSAVE_SLOT)!.snapshot, tick: 900 } });
      expect(await boot(store, ls)).toHaveBeenCalledExactlyOnceWith(1);
      warn.mockRestore();
    });
  });
});
