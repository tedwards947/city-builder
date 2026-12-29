// The Land view's card (annexing: sim/annex.ts; the map side is render/landOverlay.ts). The view is turned on and
// off from the toolbar (the Land button, hotkey S, shown only in a city with land still to buy: landViewShown);
// main.ts tells this panel. In the view a click on the map chooses a plot: the card says what it holds and what it
// costs, with a Buy button when it can be bought now. Styled like the game's other panes (index.html #land-card):
// bottom left on a desktop, a sheet along the bottom on a touch screen.

import type { World } from '../sim/World';
import { plots, plotPrice, plotBlocker, type PlotInfo, type PlotBlocker } from '../sim/annex';
import type { LandLabel } from '../render/landOverlay';
import { t } from '../i18n';

export interface LandHooks {
  getWorld: () => World;
  formatMoney: (n: number) => string;
  /** The view was turned on or off (here: off when the city's last plot is bought, or the world changes). */
  onView: (on: boolean) => void;
  /** Buy was pressed for this plot. */
  onBuy: (plot: number) => void;
}

/** Touch: how long after Buy arms before a second tap counts. */
const CONFIRM_AFTER_MS = 600;

let annexLive = false, landLive = false;
/** Whether the toolbar shows the Land button: the city has land still to buy. */
export function landViewShown(): boolean { return annexLive; }
/** Whether the toolbar shows the Farmstead and the ground brushes: every city but the practice town (sim/annex.ts ownWholeMap). */
export function landToolsShown(): boolean { return landLive; }

/** The city has land still to buy. */
export function landToBuy(world: World): boolean { return !!world.annex && world.annex.owned.includes(0); }

export class LandPanel {
  private readonly card: HTMLDivElement;
  private on = false;
  private plot = -1;
  /** Touch: Buy was tapped once for this plot; a second tap buys (the buy cannot be undone, and the button sits where a thumb rests). */
  private armed = -1;
  private armedAt = 0;
  private shown = '';
  private info: { world: World; version: number; edits: number; list: PlotInfo[] } | null = null;

  private readonly hooks: LandHooks;

  constructor(hooks: LandHooks) {
    this.hooks = hooks;
    this.card = document.createElement('div');
    this.card.id = 'land-card';
    this.card.className = 'hidden';
    document.body.appendChild(this.card);
  }

  get view(): boolean { return this.on; }
  get chosen(): number { return this.on ? this.plot : -1; }

  setView(on: boolean): void {
    if (on && !landToBuy(this.hooks.getWorld())) on = false;
    if (on === this.on) return;
    this.on = on;
    this.plot = -1;
    this.shown = '';
    this.hooks.onView(on);
    this.update();
  }

  /** A click on the map in the Land view: choose the plot (-1 for none). */
  choose(plot: number): void {
    if (!this.on) return;
    this.plot = plot;
    this.armed = -1;
    this.update();
  }

  private list(): PlotInfo[] {
    const w = this.hooks.getWorld(), a = w.annex!;
    if (!this.info || this.info.world !== w || this.info.version !== a.version || this.info.edits !== w.grid.edits) {
      this.info = { world: w, version: a.version, edits: w.grid.edits, list: plots(w) };
    }
    return this.info.list;
  }

  /** The prices to write on the map: every plot that touches owned land. */
  labels(): LandLabel[] {
    const w = this.hooks.getWorld();
    if (!this.on || !w.annex) return [];
    const list = this.list(), width = w.grid.width, out: LandLabel[] = [];
    for (const p of list) {
      const why = plotBlocker(w, p.id, list);
      if (why === 'owned' || why === 'notAdjacent' || why === 'none') continue;
      out.push({ plot: p.id, tx: p.tile % width, ty: (p.tile - (p.tile % width)) / width, text: this.hooks.formatMoney(plotPrice(w, p.id, list).money), can: why === null });
    }
    return out;
  }

  /** Bring the card up to date (cheap when nothing changed). */
  update(): void {
    const w = this.hooks.getWorld(), a = w.annex;
    annexLive = landToBuy(w); landLive = a !== null;
    if (!a || !annexLive) {   // nothing to buy (any more): no button, no view
      if (this.on) { this.on = false; this.plot = -1; this.hooks.onView(false); }
      if (this.shown !== 'hidden') { this.card.className = 'hidden'; this.shown = 'hidden'; }
      return;
    }
    const list = this.on ? this.list() : [];
    const p = this.on && this.plot >= 0 ? list[this.plot] : undefined;
    const why: PlotBlocker | null = p ? plotBlocker(w, p.id, list) : 'none';
    const price = p ? plotPrice(w, p.id, list) : null;
    const key = [this.on, this.plot, a.version, why, price?.money, price?.pc, p?.land, p?.forest, p?.water, this.armed].join('|');
    if (key === this.shown) return;
    this.shown = key;
    this.card.className = this.on ? '' : 'hidden';
    this.card.replaceChildren();
    if (!this.on) return;
    const el = (tag: string, cls: string, text = ''): HTMLElement => { const d = document.createElement(tag); d.className = cls; d.textContent = text; this.card.appendChild(d); return d; };
    // The title, with a × to leave the view: on a phone the toolbar (and its Land button) folds away meanwhile.
    const head = el('div', 'lc-head', t('ui.toolbar.landView'));   // not .ep-title: on touch that gets a pane sheet's fold chevron
    const x = document.createElement('button');
    x.type = 'button'; x.className = 'lc-x'; x.textContent = '×'; x.setAttribute('aria-label', t('ui.pane.close'));
    x.addEventListener('click', () => this.setView(false));
    head.appendChild(x);
    if (!p || !price) { el('div', 'lc-hint', t('ui.land.hint')); return; }
    const mine = why === 'owned';
    el('div', mine ? 'lc-name lc-mine' : 'lc-name', t(mine ? 'ui.land.owned' : 'ui.land.forSale'));
    el('div', 'lc-holds', t('ui.land.contents', { land: p.land.toLocaleString('en-US'), forest: p.forest.toLocaleString('en-US'), water: p.water.toLocaleString('en-US') }));
    if (!p.owned && p.farmland + p.desert > 0) el('div', 'lc-holds', t('ui.land.ground', { farmland: p.farmland.toLocaleString('en-US'), desert: p.desert.toLocaleString('en-US') }));
    if (mine) return;
    if (p.land === 0) el('div', 'lc-short', t('ui.land.allWater'));
    el('div', 'lc-price', t('ui.land.price', { money: this.hooks.formatMoney(price.money), pc: price.pc }));
    if (why === 'notAdjacent') { el('div', 'lc-note', t('ui.land.notYet')); return; }
    if (why === 'funds') el('div', 'lc-short', t('ui.toast.noFunds'));
    if (why === 'politicalCapital') el('div', 'lc-short', t('ui.toast.noPoliticalCapital'));
    const touch = typeof matchMedia === 'function' && matchMedia('(pointer: coarse)').matches;
    const confirming = touch && this.armed === p.id;
    const buy = el('button', 'btn primary lc-buy', t(confirming ? 'ui.land.buyConfirm' : 'ui.land.buy')) as HTMLButtonElement;
    buy.type = 'button';
    buy.disabled = why !== null;
    const id = p.id;
    buy.addEventListener('click', () => {
      if (touch && this.armed !== id) { this.armed = id; this.armedAt = performance.now(); this.update(); return; }
      if (touch && performance.now() - this.armedAt < CONFIRM_AFTER_MS) return;   // a double tap is one gesture, not two answers
      this.armed = -1;
      this.hooks.onBuy(id);
    });
    el('div', 'lc-note', t('ui.land.raises'));
    el('div', 'lc-note', t('ui.land.noUndo'));
  }
}
