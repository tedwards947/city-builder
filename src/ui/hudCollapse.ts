// Phone play (owner, 2026-12-01: "they're taking up too much of the screen while I'm trying to play"):
// on a touch screen the toolbar can be put away behind one button, and the city pane folds down to the
// figures a player watches (political capital, money, population, date). Tap the pane to unfold it.
// The tiles keep their size; only what is on screen changes. A mouse and keyboard see no change.
// Both choices are remembered on the device. On a phone the toolbar also folds by itself once a tool is picked, so
// it does not cover the views' key and the price tag; that is not remembered.
// With the toolbar put away, a Move button sits beside its button (owner, 2026-12-25): it puts the tool down so a
// drag pans the map, and the toolbar stays away.

import { TOOLBAR, type ToolbarEntry, type ToolbarItem } from './Toolbar';
import { iconSvg, type IconName } from './toolbarIcons';
import type { Tool } from '../input/InputController';
import { t } from '../i18n';

const TOOLS_KEY = 'hud.toolsHidden';
const STATS_KEY = 'hud.statsCompact';

const CLOSE_SVG = '<svg viewBox="0 0 24 24"><path d="M6 6l12 12M18 6L6 18"/></svg>';

/** The icon the toolbar shows for `tool` (a family member's own icon), or null for no tool. */
export function toolIcon(tool: Tool, entries: readonly ToolbarEntry[] = TOOLBAR): IconName | null {
  if (tool === 'none') return null;
  for (const e of entries) {
    if (e === 'sep') continue;
    const items: readonly ToolbarItem[] = 'family' in e ? e.items : [e];
    const hit = items.find(i => i.tool === tool);
    if (hit) return hit.icon;
  }
  return null;
}

function load(key: string, dflt: boolean): boolean {
  try { const v = localStorage.getItem(key); return v === null ? dflt : v === '1'; } catch { return dflt; }
}
function save(key: string, on: boolean): void {
  try { localStorage.setItem(key, on ? '1' : '0'); } catch { /* private window: not remembered */ }
}

export class HudCollapse {
  private readonly touch: boolean;
  private readonly toggle: HTMLButtonElement;
  private readonly pan: HTMLButtonElement | null;
  /** The Move button is putting the tool down: the toolbar stays folded. */
  private panning = false;
  private toolsHidden: boolean;
  private statsCompact: boolean;
  private tool: Tool = 'none';
  /** A Budget, Ordinances or Requests pane is open: on a phone the toolbar folds away meanwhile (owner P0, 2026-12-09). */
  private paneOpen = false;
  /** The player brought the toolbar back while a pane is open (not remembered: it folds again with the next pane). */
  private toolsForced = false;
  /** A tool was picked for the map: on a phone the toolbar is out of the way until its button is tapped (not remembered). */
  private folded = false;
  /** The marathon's route is being drawn: on a phone the toolbar folds away (its button brings it back; a tool ends drawing). */
  private drawing = false;
  private drawForced = false;
  private phoneQuery: MediaQueryList | null | undefined;
  /** Called when the player brings the toolbar back over an open pane (the pane folds out of its way). */
  onToolsBack: (() => void) | null = null;
  /** Called by the Move button: main.ts puts the tool down (the View tool, which pans). */
  onPan: (() => void) | null = null;

  constructor(toggle: HTMLButtonElement, stats: HTMLElement, pan: HTMLButtonElement | null = null) {
    this.touch = typeof matchMedia === 'function' && matchMedia('(pointer: coarse)').matches;
    this.toggle = toggle;
    this.pan = pan;
    this.toolsHidden = this.touch && load(TOOLS_KEY, false);
    this.statsCompact = this.touch && load(STATS_KEY, true);
    document.body.classList.toggle('hud-touch', this.touch);
    toggle.addEventListener('click', () => {
      if (this.drawing && this.phone()) { this.drawForced = !this.drawForced; this.apply(); return; }
      if (this.paneFolds()) { this.folded = false; this.toolsForced = !this.toolsForced; if (this.toolsForced) this.onToolsBack?.(); this.apply(); return; }
      if (this.folded) { this.folded = false; if (this.toolsHidden) this.setToolsHidden(false); else this.apply(); return; }
      this.setToolsHidden(!this.toolsHidden);
    });
    if (pan) {
      pan.innerHTML = iconSvg('view');
      pan.addEventListener('click', () => { this.panning = true; try { this.onPan?.(); } finally { this.panning = false; } });
    }
    stats.addEventListener('click', () => { if (this.touch) this.setStatsCompact(!this.statsCompact); });
    this.apply();
  }

  /** Call each frame with whether a pane is open; on a phone the toolbar folds while one is. */
  setPaneOpen(open: boolean): void {
    if (open === this.paneOpen) return;
    this.paneOpen = open;
    this.toolsForced = false;
    this.apply();
  }

  /** Whether an open pane folds the toolbar now: a phone-sized touch screen, the toolbar otherwise out. */
  private paneFolds(): boolean {
    return this.paneOpen && !this.toolsHidden && this.phone();
  }

  /** While the marathon's route is drawn: on a phone the toolbar folds away, and comes back after. */
  setDrawing(on: boolean): void {
    if (on === this.drawing) return;
    this.drawing = on;
    this.drawForced = false;
    this.apply();
  }

  /** A phone-sized touch screen (the marathon's drawing bar is slimmer there). */
  phoneSized(): boolean { return this.phone(); }

  /** A phone-sized touch screen. */
  private phone(): boolean {
    if (!this.touch) return false;
    this.phoneQuery ??= typeof matchMedia === 'function' ? matchMedia('(max-width: 600px), (max-height: 500px)') : null;
    return this.phoneQuery?.matches === true;
  }

  /** Call when the armed tool changes: the folded toolbar's button shows it. */
  setTool(tool: Tool): void { this.tool = tool; if (tool === 'none' && !this.panning) this.folded = false; this.apply(); }

  /** Call when the player has chosen a tool to use on the map, or touches the map with one: on a phone the toolbar folds. */
  toolInUse(): void {
    if (this.folded || this.tool === 'none' || !this.phone()) return;
    this.folded = true;
    this.apply();
  }

  /** The tutorial points at a toolbar item or the demand chart: put it back on screen. */
  reveal(keys: readonly string[]): void {
    if (!this.touch) return;
    // The demand bars show inside the folded pane: unfolded it is tall, and pushes the toolbar down behind the card.
    document.body.classList.toggle('tut-demand', keys.includes('demand'));
    if (keys.length === 0 || keys.includes('demand')) return;
    if (keys.some(k => k !== 'speed') && (this.toolsHidden || this.folded)) { this.folded = false; this.setToolsHidden(false); }
  }

  private setToolsHidden(on: boolean): void { this.toolsHidden = on; save(TOOLS_KEY, on); this.apply(); }
  private setStatsCompact(on: boolean): void { this.statsCompact = on; save(STATS_KEY, on); this.apply(); }

  private apply(): void {
    const body = document.body.classList;
    const hidden = this.toolsHidden || this.folded || (this.paneFolds() && !this.toolsForced) || (this.drawing && this.phone() && !this.drawForced);
    body.toggle('tools-hidden', hidden);
    body.toggle('stats-compact', this.statsCompact);
    const icon = hidden ? (toolIcon(this.tool) ?? 'menu') : null;
    this.toggle.innerHTML = icon ? iconSvg(icon) : CLOSE_SVG;
    this.toggle.classList.toggle('on', hidden && this.tool !== 'none');
    this.toggle.classList.toggle('more', hidden);   // the corner mark: there is more behind it
    const label = t(hidden ? 'ui.hud.showTools' : 'ui.hud.hideTools');
    this.toggle.setAttribute('aria-label', label);
    this.toggle.title = label;
    if (this.pan) {
      this.pan.classList.toggle('on', this.tool === 'none');
      this.pan.setAttribute('aria-label', t('ui.hud.pan'));
      this.pan.title = t('ui.hud.pan');
    }
  }
}
