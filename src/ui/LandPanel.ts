// The Land view's button and card (annexing: sim/annex.ts). A PLACEHOLDER for graphics to replace: plain boxes,
// no art. Shown only in a city that has land still to buy (world.annex set).
//
// The button turns the Land view on and off. In the view, a click on the map chooses a plot (main.ts tells us):
// the card says what it holds and what it costs, with a Buy button when it can be bought now.

import type { World } from '../sim/World';
import { plots, plotPrice, plotBlocker, type PlotInfo, type PlotBlocker } from '../sim/annex';
import type { LandLabel } from '../render/landOverlay';
import { t } from '../i18n';

export interface LandHooks {
  getWorld: () => World;
  formatMoney: (n: number) => string;
  /** The view was turned on or off. */
  onView: (on: boolean) => void;
  /** Buy was pressed for this plot. */
  onBuy: (plot: number) => void;
  /** Whether the Farmland tool is the one in hand, and its button was pressed. */
  farmTool: () => boolean;
  onFarmTool: () => void;
}

export class LandPanel {
  private readonly root: HTMLDivElement;
  private readonly button: HTMLButtonElement;
  private readonly farmButton: HTMLButtonElement;
  private readonly card: HTMLDivElement;
  private on = false;
  private plot = -1;
  private shown = '';
  private info: { world: World; version: number; edits: number; list: PlotInfo[] } | null = null;

  private readonly hooks: LandHooks;

  constructor(hooks: LandHooks) {
    this.hooks = hooks;
    this.root = document.createElement('div');
    this.root.style.cssText = 'position:fixed;left:50%;bottom:104px;transform:translateX(-50%);z-index:40;display:none;flex-direction:column;align-items:center;gap:6px;pointer-events:none;font:13px system-ui,sans-serif';
    this.card = document.createElement('div');
    this.card.style.cssText = 'display:none;pointer-events:auto;background:rgba(16,22,30,0.94);color:#e8e6df;border:1px solid rgba(255,255,255,0.18);border-radius:8px;padding:10px 12px;max-width:300px;line-height:1.45';
    this.button = document.createElement('button');
    this.button.type = 'button';
    this.button.style.cssText = 'pointer-events:auto;background:rgba(16,22,30,0.94);color:#e8e6df;border:1px solid rgba(255,255,255,0.25);border-radius:16px;padding:6px 14px;font:inherit;cursor:pointer';
    this.button.addEventListener('click', () => this.setView(!this.on));
    this.farmButton = document.createElement('button');
    this.farmButton.type = 'button';
    this.farmButton.style.cssText = this.button.style.cssText;
    this.farmButton.addEventListener('click', () => { this.hooks.onFarmTool(); this.update(); });
    const row = document.createElement('div');
    row.style.cssText = 'display:flex;gap:8px';
    row.append(this.button, this.farmButton);
    this.root.append(this.card, row);
    document.body.appendChild(this.root);
  }

  get view(): boolean { return this.on; }
  get chosen(): number { return this.on ? this.plot : -1; }

  setView(on: boolean): void {
    if (on && !this.hooks.getWorld().annex) on = false;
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
      out.push({ tx: p.tile % width, ty: (p.tile - (p.tile % width)) / width, text: this.hooks.formatMoney(plotPrice(w, p.id, list).money), can: why === null });
    }
    return out;
  }

  /** Bring the button and the card up to date (cheap when nothing changed). */
  update(): void {
    const w = this.hooks.getWorld(), a = w.annex;
    if (!a) {
      if (this.on) { this.on = false; this.plot = -1; this.hooks.onView(false); }
      if (this.shown !== 'hidden') { this.root.style.display = 'none'; this.shown = 'hidden'; }
      return;
    }
    const list = this.on ? this.list() : [];
    const p = this.on && this.plot >= 0 ? list[this.plot] : undefined;
    const why: PlotBlocker | null = p ? plotBlocker(w, p.id, list) : 'none';
    const price = p ? plotPrice(w, p.id, list) : null;
    const farming = this.hooks.farmTool();
    const key = [this.on, this.plot, a.version, why, price?.money, price?.pc, p?.land, p?.forest, p?.water, farming].join('|');
    if (key === this.shown) return;
    this.shown = key;
    this.root.style.display = 'flex';
    this.button.textContent = t('ui.land.view');
    this.button.style.borderColor = this.on ? 'rgb(255,205,90)' : 'rgba(255,255,255,0.25)';
    this.farmButton.textContent = t('ui.land.farmTool');
    this.farmButton.title = t('ui.land.farmToolHint');
    this.farmButton.style.borderColor = farming ? 'rgb(255,205,90)' : 'rgba(255,255,255,0.25)';
    this.card.replaceChildren();
    this.card.style.display = this.on ? 'block' : 'none';
    if (!this.on) return;
    const line = (text: string, style = ''): void => { const d = document.createElement('div'); d.textContent = text; if (style) d.style.cssText = style; this.card.appendChild(d); };
    if (!p || !price) { line(t('ui.land.hint')); return; }
    line(t(why === 'owned' ? 'ui.land.owned' : 'ui.land.forSale'), 'font-weight:700;margin-bottom:2px');
    line(t('ui.land.contents', { land: p.land.toLocaleString('en-US'), forest: p.forest.toLocaleString('en-US'), water: p.water.toLocaleString('en-US') }));
    if (!p.owned && p.farmland + p.desert > 0) line(t('ui.land.ground', { farmland: p.farmland.toLocaleString('en-US'), desert: p.desert.toLocaleString('en-US') }));
    if (why === 'owned') return;
    line(t('ui.land.price', { money: this.hooks.formatMoney(price.money), pc: price.pc }), 'color:#ffe196');
    if (why === 'notAdjacent') { line(t('ui.land.notYet'), 'color:#c8cdd2'); return; }
    if (why === 'funds') line(t('ui.toast.noFunds'), 'color:#ff9d8a');
    if (why === 'politicalCapital') line(t('ui.toast.noPoliticalCapital'), 'color:#ff9d8a');
    const buy = document.createElement('button');
    buy.type = 'button';
    buy.textContent = t('ui.land.buy');
    buy.disabled = why !== null;
    buy.style.cssText = `margin-top:8px;pointer-events:auto;background:${why === null ? '#c98a1e' : '#444b55'};color:#fff;border:0;border-radius:6px;padding:7px 14px;font:inherit;font-weight:600;cursor:${why === null ? 'pointer' : 'default'}`;
    const id = p.id;
    buy.addEventListener('click', () => this.hooks.onBuy(id));
    this.card.appendChild(buy);
    line(t('ui.land.noUndo'), 'margin-top:6px;font-size:11px;color:#a9afb6');
  }
}
