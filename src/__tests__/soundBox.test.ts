// The music box's × and Menu › Music and sound: open the first time on a computer and closed on a phone, then as the player left it.
import { describe, it, expect, beforeEach, vi } from 'vitest';

let classes: Set<string>, store: Map<string, string>, touch = false;
beforeEach(() => {
  classes = new Set(); store = new Map(); touch = false;
  vi.stubGlobal('matchMedia', (q: string) => ({ matches: touch && q.includes('coarse') }));
  vi.stubGlobal('document', { body: { classList: { toggle: (c: string, on: boolean) => { if (on) classes.add(c); else classes.delete(c); } } } });
  vi.stubGlobal('localStorage', { getItem: (k: string) => store.get(k) ?? null, setItem: (k: string, v: string) => { store.set(k, v); }, removeItem: (k: string) => { store.delete(k); } });
});
/** The module as a page load finds it. */
const load = async () => { vi.resetModules(); return import('../ui/soundBox'); };

describe('the music box', () => {
  it('is closed the first time on a phone or tablet, and stays open there once brought back', async () => {
    touch = true;
    store.set('hud.toolsHidden', '1');   // played here before the box could be closed
    let box = await load();
    box.applySoundBox();
    expect(box.soundBoxOpen()).toBe(false);
    expect(classes.has('music-closed')).toBe(true);
    box.setSoundBoxOpen(true);
    box = await load();
    expect(box.soundBoxOpen()).toBe(true);
  });

  it('is open the first time on a computer, and stays put away over a reload until it is brought back', async () => {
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
