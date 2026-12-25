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
describe('toolbar folds on a phone', () => {
  type Hud = import('../ui/hudCollapse').HudCollapse;
  /** Runs `body` with a faked touch screen: phone-sized, or a tablet. */
  const onTouch = async (phone: boolean, body: (h: Hud, tap: () => void, classes: Set<string>, stored: Map<string, string>, tapPan: () => void) => void): Promise<void> => {
    const classes = new Set<string>();
    const listeners: (() => void)[] = [];
    const btn = { innerHTML: '', title: '', classList: { toggle: () => {} }, setAttribute: () => {}, addEventListener: (_t: string, f: () => void) => listeners.push(f) };
    const g = globalThis as Record<string, unknown>;
    const saved = { document: g.document, matchMedia: g.matchMedia, localStorage: g.localStorage };
    g.document = { body: { classList: { toggle: (c: string, on: boolean) => { if (on) classes.add(c); else classes.delete(c); }, contains: (c: string) => classes.has(c) } } };
    g.matchMedia = (q: string) => ({ matches: q.includes('coarse') || phone });
    const stored = new Map<string, string>();
    g.localStorage = { getItem: () => null, setItem: (k: string, v: string) => { stored.set(k, v); } };
    try {
      const { HudCollapse } = await import('../ui/hudCollapse');
      const h = new HudCollapse(btn as unknown as HTMLButtonElement, { addEventListener: () => {} } as unknown as HTMLElement, btn as unknown as HTMLButtonElement);
      body(h, () => listeners[0](), classes, stored, () => listeners[1]());   // listeners: the toolbar button, then Move
    } finally {
      Object.assign(g, saved);
    }
  };

  it('while a pane is open; comes back on the button, and folds again with the next pane', async () => {
    await onTouch(true, (h, tap, classes) => {
      let back = 0;
      h.onToolsBack = () => { back++; };
      expect(classes.has('tools-hidden')).toBe(false);
      h.setPaneOpen(true);
      expect(classes.has('tools-hidden')).toBe(true);
      tap();                                            // the button: tools back, the pane folds
      expect(classes.has('tools-hidden')).toBe(false);
      expect(back).toBe(1);
      h.setPaneOpen(false);
      expect(classes.has('tools-hidden')).toBe(false);
      h.setPaneOpen(true);                              // the next pane folds them again
      expect(classes.has('tools-hidden')).toBe(true);
    });
  });

  it('once a tool is in use, until the button is tapped, without changing the remembered choice', async () => {
    await onTouch(true, (h, tap, classes, stored) => {
      h.toolInUse();                                    // View: nothing armed
      expect(classes.has('tools-hidden')).toBe(false);
      h.setTool('police');                              // armed by opening its family: still choosing
      expect(classes.has('tools-hidden')).toBe(false);
      h.toolInUse();
      expect(classes.has('tools-hidden')).toBe(true);
      tap();
      expect(classes.has('tools-hidden')).toBe(false);
      h.toolInUse();
      h.reveal(['speed']);
      expect(classes.has('tools-hidden')).toBe(true);
      expect(stored.has('hud.toolsHidden')).toBe(false);
      h.reveal(['street']);                             // the tutorial points at a tile
      expect(classes.has('tools-hidden')).toBe(false);
      h.toolInUse();
      h.setTool('none');                                // the tool is put down
      expect(classes.has('tools-hidden')).toBe(false);
    });
  });

  // Owner, 2026-12-25: with the toolbar away, the Move button beside its button puts the tool down and the toolbar stays away.
  it('the Move button puts the tool down without bringing the toolbar back', async () => {
    await onTouch(true, (h, tap, classes, _stored, tapPan) => {
      h.onPan = () => h.setTool('none');               // main.ts: setTool('none') reaches the HUD the same way
      h.setTool('road'); h.toolInUse();
      expect(classes.has('tools-hidden')).toBe(true);
      tapPan();
      expect(classes.has('tools-hidden')).toBe(true);
      h.toolInUse();                                    // dragging the map with nothing armed: still away
      expect(classes.has('tools-hidden')).toBe(true);
      tap();                                            // the toolbar button still brings it back
      expect(classes.has('tools-hidden')).toBe(false);
    });
  });

  it('not on a tablet', async () => {
    await onTouch(false, (h, _tap, classes) => {
      h.setTool('road'); h.toolInUse();
      expect(classes.has('tools-hidden')).toBe(false);
    });
  });
});
