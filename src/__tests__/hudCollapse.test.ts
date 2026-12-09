// The folded toolbar's button shows the armed tool's own icon (ui/hudCollapse.ts).
import { describe, it, expect } from 'vitest';
import { toolIcon } from '../ui/hudCollapse';
import { TOOLBAR } from '../ui/Toolbar';

describe('folded toolbar button', () => {
  it('shows the icon the toolbar gives the armed tool, family members included', () => {
    expect(toolIcon('bulldoze')).toBe('bulldoze');
    expect(toolIcon('zoneR')).toBe('res');
    expect(toolIcon('avenue')).toBe('avenue');   // a road family member, not the family's face
  });

  it('shows nothing for no tool, so the button falls back to the menu icon', () => {
    expect(toolIcon('none')).toBeNull();
  });

  it('every tool on the toolbar has an icon', () => {
    for (const e of TOOLBAR) {
      if (e === 'sep') continue;
      for (const i of 'family' in e ? e.items : [e]) if (i.tool && i.tool !== 'none') expect(toolIcon(i.tool)).toBe(i.icon);
    }
  });
});

// Phone play (owner P0, 2026-12-09): while a Budget, Ordinances or Requests pane is open on a phone-sized touch
// screen the toolbar folds away; its button brings it back (and folds the pane's sheet out of the way) without
// changing the remembered choice. No DOM in the test run: the few parts used are faked.
describe('toolbar folds while a pane is open on a phone', () => {
  it('folds, comes back on the button, and folds again with the next pane', async () => {
    const classes = new Set<string>();
    const listeners: (() => void)[] = [];
    const btn = { innerHTML: '', title: '', classList: { toggle: () => {} }, setAttribute: () => {}, addEventListener: (_t: string, f: () => void) => listeners.push(f) };
    const g = globalThis as Record<string, unknown>;
    const saved = { document: g.document, matchMedia: g.matchMedia, localStorage: g.localStorage };
    g.document = { body: { classList: { toggle: (c: string, on: boolean) => { if (on) classes.add(c); else classes.delete(c); }, contains: (c: string) => classes.has(c) } } };
    g.matchMedia = () => ({ matches: true });   // a coarse pointer, phone-sized
    g.localStorage = { getItem: () => null, setItem: () => {} };
    try {
      const { HudCollapse } = await import('../ui/hudCollapse');
      const h = new HudCollapse(btn as unknown as HTMLButtonElement, { addEventListener: () => {} } as unknown as HTMLElement);
      let back = 0;
      h.onToolsBack = () => { back++; };
      expect(classes.has('tools-hidden')).toBe(false);
      h.setPaneOpen(true);
      expect(classes.has('tools-hidden')).toBe(true);
      listeners[0]();                                   // the button: tools back, the pane folds
      expect(classes.has('tools-hidden')).toBe(false);
      expect(back).toBe(1);
      h.setPaneOpen(false);
      expect(classes.has('tools-hidden')).toBe(false);
      h.setPaneOpen(true);                              // the next pane folds them again
      expect(classes.has('tools-hidden')).toBe(true);
    } finally {
      Object.assign(g, saved);
    }
  });
});
