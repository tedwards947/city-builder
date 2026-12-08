import { describe, it, expect, vi } from 'vitest';
import { Autosave, AUTOSAVE_SLOT, AUTOSAVE_NAME, AUTOSAVE_EDIT_DELAY_MS } from '../persistence/Autosave';
import { World } from '../sim/World';

function setup(intervalMs = 1000) {
  const world = new World(16, 16, 1);
  const saves: Array<{ slot: number; name?: string }> = [];
  let release: (() => void) | null = null;
  const target = {
    hold: false,
    fail: false,
    saveGame(_w: World, slot: number, name?: string): Promise<void> {
      if (this.fail) return Promise.reject(new Error('disk full'));
      saves.push({ slot, name });
      if (!this.hold) return Promise.resolve();
      return new Promise<void>(res => { release = res; });
    },
  };
  const auto = new Autosave(target, () => world, intervalMs);
  return { auto, target, saves, releaseSave: () => release?.() };
}

const flush = () => new Promise<void>(res => setTimeout(res, 0));

describe('Autosave', () => {
  it('saves to the autosave slot once the interval has elapsed', async () => {
    const { auto, saves } = setup(1000);
    auto.tick(0, false);
    auto.tick(999, false);
    expect(saves.length).toBe(0);
    auto.tick(1000, false);
    await flush();
    expect(saves).toEqual([{ slot: AUTOSAVE_SLOT, name: AUTOSAVE_NAME }]);
    // Interval restarts after a save.
    auto.tick(1500, false);
    await flush();
    expect(saves.length).toBe(1);
    auto.tick(2000, false);
    await flush();
    expect(saves.length).toBe(2);
  });

  it('does not count paused time', async () => {
    const { auto, saves } = setup(1000);
    auto.tick(0, false);
    auto.tick(600, false);
    auto.tick(5000, true);   // paused for a long while
    auto.tick(5300, false);  // 600 + 300 unpaused
    await flush();
    expect(saves.length).toBe(0);
    auto.tick(5400, false);
    await flush();
    expect(saves.length).toBe(1);
  });

it('does not count time away in a hidden tab (no second save on coming back)', async () => {
    // The game saves as the tab hides; frames then stop until it is shown again.
    const { auto, saves } = setup(60_000);
    auto.tick(0, false);
    auto.tick(16, false);
    await auto.saveNow();                     // tab hidden
    expect(saves.length).toBe(1);
    auto.tick(10 * 60_000, false);            // first frame back, ten minutes later
    await flush();
    expect(saves.length).toBe(1);
    // Ordinary play still reaches the interval.
    for (let t = 10 * 60_000 + 1000; t <= 11 * 60_000 + 1000; t += 1000) auto.tick(t, false);
    await flush();
    expect(saves.length).toBe(2);
  });

  it('skips while a save is already in flight', async () => {
    const { auto, target, saves, releaseSave } = setup(1000);
    target.hold = true;
    const first = auto.saveNow();
    expect(auto.isSaving).toBe(true);
    expect(await auto.saveNow()).toBe(false);
    expect(saves.length).toBe(1);
    releaseSave();
    expect(await first).toBe(true);
    expect(auto.isSaving).toBe(false);
  });

  it('never throws or rejects when the save fails', async () => {
    const { auto, target } = setup(1000);
    target.fail = true;
    const warn = vi.spyOn(console, 'warn').mockImplementation(() => {});
    await expect(auto.saveNow()).resolves.toBe(false);
    auto.tick(0, false);
    expect(() => auto.tick(5000, false)).not.toThrow();
    await flush();
    expect(auto.isSaving).toBe(false);
    warn.mockRestore();
  });

  it('reset restarts the interval', async () => {
    const { auto, saves } = setup(1000);
    auto.tick(0, false);
    auto.tick(900, false);
    auto.reset();
    auto.tick(1100, false);
    await flush();
    expect(saves.length).toBe(0);
  });

  it('reports a failed save once per run of failures, and again after a success', async () => {
    const world = new World(16, 16, 1);
    let fail = true;
    const target = { saveGame: () => (fail ? Promise.reject(new Error('quota')) : Promise.resolve()) };
    const onFailure = vi.fn();
    const auto = new Autosave(target, () => world, 1000, onFailure);
    vi.spyOn(console, 'warn').mockImplementation(() => {});
    expect(await auto.saveNow()).toBe(false);
    expect(await auto.saveNow()).toBe(false);
    expect(onFailure).toHaveBeenCalledTimes(1);
    fail = false;
    expect(await auto.saveNow()).toBe(true);
    fail = true;
    await auto.saveNow();
    expect(onFailure).toHaveBeenCalledTimes(2);
  });

  // Owner via PM, 2026-12-07: a refresh without Save lost up to a minute of building, because the save
  // when the page is left never lands. Now the city is also saved a few seconds after the last edit.
  describe('after an edit', () => {
    const D = AUTOSAVE_EDIT_DELAY_MS;

    it('saves once the edits have stopped for the delay, paused or not', async () => {
      const { auto, saves } = setup(60_000);
      auto.tick(0, true, 0);                     // the edit count as the game starts: no save for it
      auto.tick(100, true, 1);                   // an edit, while paused
      auto.tick(100 + D - 1, true, 1);
      await flush();
      expect(saves.length).toBe(0);
      auto.tick(100 + D, true, 1);
      await flush();
      expect(saves).toEqual([{ slot: AUTOSAVE_SLOT, name: AUTOSAVE_NAME }]);
      auto.tick(100 + 3 * D, true, 1);           // nothing new: no further save
      await flush();
      expect(saves.length).toBe(1);
    });

    it('a run of edits saves once, when it stops', async () => {
      const { auto, saves } = setup(60_000);
      auto.tick(0, false, 0);
      for (let k = 1; k <= 10; k++) auto.tick(k * 1000, false, k);   // an edit every second for ten seconds
      await flush();
      expect(saves.length).toBe(0);
      auto.tick(10_000 + D, false, 10);
      await flush();
      expect(saves.length).toBe(1);
    });

    it('an edit during a save is saved again afterwards; the first count after a reset is not an edit', async () => {
      const { auto, target, saves, releaseSave } = setup(60_000);
      target.hold = true;
      auto.tick(0, false, 0);
      auto.tick(10, false, 1);
      auto.tick(10 + D, false, 1);               // the save starts and is held
      auto.tick(20 + D, false, 2);               // edited while it is in flight
      releaseSave();
      await flush();
      target.hold = false;
      auto.tick(20 + 2 * D, false, 2);
      await flush();
      expect(saves.length).toBe(2);
      auto.reset();                               // a new city: its history counts from 0 again
      auto.tick(30_000, false, 0);
      auto.tick(30_000 + 2 * D, false, 0);
      await flush();
      expect(saves.length).toBe(2);
    });

    it('the minute timer is unchanged, and restarts after an edit save', async () => {
      const { auto, saves } = setup(10_000);
      auto.tick(0, false, 0);
      auto.tick(1000, false, 1);
      auto.tick(1000 + D, false, 1);             // edit save at 4 s: the interval starts again from here
      await flush();
      expect(saves.length).toBe(1);
      for (let t = 1000 + D; t < 1000 + D + 10_000; t += 1000) auto.tick(t, false, 1);
      await flush();
      expect(saves.length).toBe(1);
      auto.tick(1000 + D + 10_000, false, 1);
      await flush();
      expect(saves.length).toBe(2);
    });
  });
});
