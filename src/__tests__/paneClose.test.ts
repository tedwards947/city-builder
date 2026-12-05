// Touch panes (mobile audit A2): the × buttons follow their panes and hide with them (and on a mouse screen),
// and Inspect's × keeps the pane shut for that tile until another tile, or a new touch, shows it again.
// There is no DOM in the test run, so the few parts of it these use are faked.

import { describe, it, expect, beforeEach } from 'vitest';
import { landWorld } from './pcTestWorld';

class FakeEl {
  hiddenClass = false;
  style: Record<string, string> = {};
  listeners: Record<string, ((e: unknown) => void)[]> = {};
  children: FakeEl[] = [];
  rect = { left: 100, top: 50, right: 300, bottom: 200, width: 200, height: 150 };
  className = ''; textContent = ''; type = ''; innerHTML = '';
  classList = { contains: (c: string) => c === 'hidden' && this.hiddenClass, add: (c: string) => { if (c === 'hidden') this.hiddenClass = true; }, remove: (c: string) => { if (c === 'hidden') this.hiddenClass = false; } };
  setAttribute(): void { /* none */ }
  addEventListener(t: string, f: (e: unknown) => void): void { (this.listeners[t] ??= []).push(f); }
  append(...c: FakeEl[]): void { this.children.push(...c); }
  getBoundingClientRect() { return this.rect; }
}

let tileEl: FakeEl;
beforeEach(() => {
  tileEl = new FakeEl(); tileEl.hiddenClass = true;
  const g = globalThis as Record<string, unknown>;
  g.document = { getElementById: () => tileEl, createElement: () => new FakeEl(), body: { classList: { contains: () => false } } };
  g.window = { addEventListener: () => { /* none */ } };
});

describe('PaneClose', () => {
  it('puts a 44 px button over each open pane\'s top-right corner, and hides it with the pane or without touch', async () => {
    const { PaneClose, PANE_CLOSE_SIZE } = await import('../ui/PaneClose');
    const pane = new FakeEl(), parent = new FakeEl();
    let closed = 0, touch = true;
    const pc = new PaneClose(parent as unknown as HTMLElement, [{ el: () => pane as unknown as HTMLElement, close: () => { closed++; pane.hiddenClass = true; } }], () => touch);
    const b = parent.children[0];
    expect(PANE_CLOSE_SIZE).toBeGreaterThanOrEqual(44);
    pc.update();
    expect(b.style.display).toBe('grid');
    expect(b.style.left).toBe(String(300 - PANE_CLOSE_SIZE) + 'px');
    expect(b.style.top).toBe('50px');
    b.listeners.click[0]({ stopPropagation() { /* none */ } });
    expect(closed).toBe(1);
    expect(b.style.display).toBe('none');          // closed: the button goes with it
    pane.hiddenClass = false; touch = false;
    pc.update();
    expect(b.style.display).toBe('none');          // a mouse screen never shows it
  });
});

describe('Inspect pane ×', () => {
  it('stays shut for the tile it was closed on, shows for another tile, and again after a new touch', async () => {
    const { TileInfoPanel } = await import('../ui/TileInfoPanel');
    const w = landWorld(32);
    const panel = new TileInfoPanel();
    panel.setVisible(true);
    panel.update(w, { tx: 5, ty: 5 });
    expect(tileEl.hiddenClass).toBe(false);
    panel.dismiss();
    expect(tileEl.hiddenClass).toBe(true);
    panel.update(w, { tx: 5, ty: 5 });             // every frame, the same tile
    expect(tileEl.hiddenClass).toBe(true);
    panel.update(w, { tx: 6, ty: 5 });             // another tile
    expect(tileEl.hiddenClass).toBe(false);
    panel.dismiss();
    panel.reopen();                                // a new touch on the map
    panel.update(w, { tx: 6, ty: 5 });
    expect(tileEl.hiddenClass).toBe(false);
  });

  it('on touch, a tap on the pane opens and closes Details, and the pane can be placed away from the tapped tile', async () => {
    const { TileInfoPanel } = await import('../ui/TileInfoPanel');
    const { ROAD_STREET } = await import('../sim/constants');
    const { home } = await import('./pcTestWorld');
    (globalThis as Record<string, unknown>).document = {
      getElementById: () => tileEl, createElement: () => new FakeEl(),
      body: { classList: { contains: (c: string) => c === 'hud-touch' } },
    };
    (tileEl as unknown as { dataset: Record<string, string> }).dataset = {};
    (tileEl.style as unknown as Record<string, unknown>).setProperty = (k: string, v: string) => { tileEl.style[k] = v; };
    (tileEl.style as unknown as Record<string, unknown>).removeProperty = (k: string) => { delete tileEl.style[k]; };
    const w = landWorld(32);
    for (let x = 2; x < 20; x++) w.setRoad(x, 10, ROAD_STREET);
    home(w, 8, 9, 2);
    const panel = new TileInfoPanel();
    panel.setVisible(true);
    panel.update(w, { tx: 8, ty: 9 });
    expect(tileEl.innerHTML).toContain('Tap for details');
    expect(tileEl.innerHTML).not.toContain('<details class="ti-details" open');
    const click = tileEl.listeners.click[0];
    click({ preventDefault() { /* none */ } });
    expect(tileEl.innerHTML).toContain('<details class="ti-details" open');
    expect(tileEl.innerHTML).toContain('Tap to hide details');
    click({ preventDefault() { /* none */ } });
    expect(tileEl.innerHTML).toContain('Tap for details');
    panel.setAnchor('bottom', 200);
    expect(tileEl.style['--ti-room-h']).toBe('200px');
    expect((tileEl as unknown as { dataset: Record<string, string> }).dataset.anchor).toBe('bottom');
    panel.setAnchor(null);
    expect((tileEl as unknown as { dataset: Record<string, string> }).dataset.anchor).toBeUndefined();
  });
});
