// The music box's × and Menu › Music and sound: shown the first time, put away and brought back, remembered on the device.
import { describe, it, expect, beforeEach, vi } from 'vitest';

let classes: Set<string>, store: Map<string, string>;
beforeEach(() => {
  classes = new Set(); store = new Map();
  vi.stubGlobal('document', { body: { classList: { toggle: (c: string, on: boolean) => { if (on) classes.add(c); else classes.delete(c); } } } });
  vi.stubGlobal('localStorage', { getItem: (k: string) => store.get(k) ?? null, setItem: (k: string, v: string) => { store.set(k, v); }, removeItem: (k: string) => { store.delete(k); } });
});
/** The module as a page load finds it. */
const load = async () => { vi.resetModules(); return import('../ui/soundBox'); };

describe('the music box', () => {
  it('is open the first time, and stays put away over a reload until it is brought back', async () => {
    let box = await load();
    box.applySoundBox();
    expect(box.soundBoxOpen()).toBe(true);
    expect(classes.has('music-closed')).toBe(false);
    box.setSoundBoxOpen(false);
    expect(classes.has('music-closed')).toBe(true);
    box = await load();
    expect(box.soundBoxOpen()).toBe(false);
    box.setSoundBoxOpen(true);
    expect(classes.has('music-closed')).toBe(false);
    expect((await load()).soundBoxOpen()).toBe(true);
  });

  it('has a row in the menu that says whether it is open', async () => {
    const box = await load();
    const { TOOLBAR } = await import('../ui/Toolbar');
    const menu = TOOLBAR.find((e) => e !== 'sep' && 'family' in e && e.family === 'menu');
    const row = menu && menu !== 'sep' && 'items' in menu ? menu.items.find((i) => i.action === 'sound') : undefined;
    expect(row?.on?.()).toBe(true);
    box.setSoundBoxOpen(false);
    expect(row?.on?.()).toBe(false);
  });
});
