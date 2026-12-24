// The practice town has its own save slot: the player's autosave is never written over (TUTORIAL_DESIGN.md §4).

import { describe, it, expect } from 'vitest';
import { World } from '../sim/World';
import { serialize } from '../persistence/Serializer';
import { SaveManager } from '../persistence/SaveManager';
import { Autosave, AUTOSAVE_SLOT, AUTOSAVE_NAME } from '../persistence/Autosave';
import { PRACTICE_SLOT } from '../persistence/slots';
import { adoptLeaveSave, writeLeaveSave } from '../persistence/leaveSave';
import { beginTutorial, finishTutorial } from '../tutorial/rules';
import type { IStore, SaveMeta, SaveRecord, SlotInfo, WorldSnapshot } from '../persistence/SaveFormat';
import { SAVE_VERSION } from '../persistence/SaveFormat';

class MemoryStore implements IStore {
  readonly records = new Map<number, SaveRecord>();
  async save(userId: string, slot: number, meta: SaveMeta, snapshot: WorldSnapshot): Promise<void> {
    this.records.set(slot, { version: SAVE_VERSION, userId, slot, meta, snapshot });
  }
  async load(_u: string, slot: number): Promise<SaveRecord | null> { return this.records.get(slot) ?? null; }
  async copy(): Promise<void> {}
  async list(): Promise<SlotInfo[]> { return []; }
  async delete(_u: string, slot: number): Promise<void> { this.records.delete(slot); }
}
const storage = (): Storage => {
  const items = new Map<string, string>();
  return { getItem: (k: string) => items.get(k) ?? null, setItem: (k: string, v: string) => { items.set(k, v); }, removeItem: (k: string) => { items.delete(k); } } as unknown as Storage;
};

describe('the practice town', () => {
  it('leaves the real autosave alone while it is started, played, left and finished', async () => {
    const store = new MemoryStore(), manager = new SaveManager(store), disk = storage();
    const real = new World(48, 48, 1);
    let current = real;
    const autosave = new Autosave(manager, () => current);
    await autosave.saveNow();
    const kept = JSON.stringify(store.records.get(AUTOSAVE_SLOT));

    const practice = new World(48, 48, 2);
    beginTutorial(practice);
    practice.tutorial!.v = 2;
    current = practice;
    await autosave.saveNow();                                                    // started
    expect(store.records.get(PRACTICE_SLOT)?.snapshot.tutorial?.v).toBe(2);      // and a reload keeps the flag
    finishTutorial(practice);
    await autosave.saveNow();                                                    // finished
    writeLeaveSave(disk, manager.exportGame(practice, AUTOSAVE_NAME));           // the page is left in it
    store.records.delete(PRACTICE_SLOT);
    await adoptLeaveSave(disk, manager, AUTOSAVE_SLOT);
    expect(store.records.has(PRACTICE_SLOT)).toBe(true);
    expect(JSON.stringify(store.records.get(AUTOSAVE_SLOT))).toBe(kept);
  });

  it('real city, practice town, back: the city comes back with nothing lost', async () => {
    const manager = new SaveManager(new MemoryStore());
    const real = new World(48, 48, 3);
    for (let x = 10; x < 20; x++) { real.setRoad(x, 20, 1); real.setZone(x, 19, 1); }
    let current = real;
    const autosave = new Autosave(manager, () => current);
    await autosave.saveNow();
    const left = serialize(real);

    const practice = new World(48, 48, 2);
    beginTutorial(practice);
    practice.tutorial!.v = 2;
    current = practice;
    practice.setRoad(5, 5, 1);
    await autosave.saveNow();

    expect(serialize((await manager.loadGame(AUTOSAVE_SLOT))!)).toEqual(left);
  });
});
