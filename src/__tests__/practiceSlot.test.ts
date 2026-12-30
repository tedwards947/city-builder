// The practice town has its own save slot: the player's autosave is never written over (TUTORIAL_DESIGN.md §4).

import { describe, it, expect } from 'vitest';
import { World } from '../sim/World';
import { serialize } from '../persistence/Serializer';
import { SaveManager } from '../persistence/SaveManager';
import { Autosave, AUTOSAVE_SLOT, AUTOSAVE_NAME } from '../persistence/Autosave';
import { PRACTICE_SLOT } from '../persistence/slots';
import { adoptLeaveSave, keepLeaveSave } from '../persistence/leaveSave';
import { beginTutorial, endTutorial } from '../tutorial/rules';
import { asStorage, MemoryStorage, MemoryStore } from './memoryStore';

const storage = (): Storage => asStorage(new MemoryStorage());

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
    endTutorial(practice);
    await autosave.saveNow();                                                    // finished
    keepLeaveSave(disk, manager, practice, 1, AUTOSAVE_NAME);           // the page is left in it
    await new Promise((r) => setTimeout(r, 0));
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

  it('a refresh before a new practice town\'s first save does not open the old one', async () => {
    const store = new MemoryStore(), disk = storage();
    const town = (tick: number) => { const w = new World(48, 48, 2); beginTutorial(w); w.tutorial!.v = 2; w.tick = tick; return w; };
    await new SaveManager(store).saveGame(town(700), PRACTICE_SLOT, AUTOSAVE_NAME);   // an earlier session's
    const manager = new SaveManager(store);
    await manager.see(PRACTICE_SLOT);
    keepLeaveSave(disk, manager, town(3), 1, AUTOSAVE_NAME);   // the new town's first save never landed
    await new Promise((r) => setTimeout(r, 0));
    await adoptLeaveSave(disk, new SaveManager(store), AUTOSAVE_SLOT);
    expect(store.records.get(PRACTICE_SLOT)?.snapshot.tick).toBe(3);
  });
});
