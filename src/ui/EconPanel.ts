// Economics panel — tax rate controls and demand indicators.
// Toggleable via the "Econ" toolbar button.

import type { World } from '../sim/World';
import { t } from '../i18n';
import { BALANCE } from '../data/balance';
import { ordinanceMoneyPerTick } from '../sim/ordinances';
import { lostFareIncome } from '../sim/rail';
import { visitorSpendingIncome } from '../sim/connectionTraffic';
import { bigEventSpendingMult, eventShopTax } from '../sim/bigEvents';
import { farmIncome } from '../sim/farmland';
import { taxLevelRange, setTaxLevel, taxEffect } from '../sim/tax';
import { headcountCost } from '../sim/runningCost';
import { pcCap } from '../sim/politics';
import { roadUpkeep } from '../sim/sprawl';

const STEP = 0.1;
const MIN_RATE = 0.1;
const MAX_RATE = 3.0;

function fmt(n: number): string { return n.toFixed(1); }
function demandLabel(d: number): string {
  if (d >= 1.8) return t('ui.econ.veryHigh');
  if (d >= 1.2) return t('ui.econ.high');
  if (d >= 0.8) return t('ui.econ.normal');
  if (d >= 0.4) return t('ui.econ.low');
  return t('ui.econ.veryLow');
}
/** "+$1,240/day"; the sign is always shown. */
function perDay(perTick: number): string {
  const n = Math.round(perTick * BALANCE.ticksPerDay);
  return t('ui.econ.perDay', { amount: (n < 0 ? '−$' : '+$') + Math.abs(n).toLocaleString('en-US') });
}
function demandColor(d: number): string {
  if (d >= 1.2) return '#5c5';
  if (d >= 0.7) return '#cc5';
  return '#e55';
}

/**
 * The budget lines per tick, which add up: tax + visitors + farms + other − upkeep − sprawl − running = net, and net is what the
 * money does (budget.income − budget.expenses once the tax level is the one last collected at). `tax`
 * and `net` follow the tax `level` (default: the current one), so the slider previews the whole sum.
 */
export function budgetLines(world: World, level: number = world.budget.taxLevel): { tax: number; visitors: number; events: number; farms: number; other: number; upkeep: number; sprawl: number; running: number; ordinances: number; net: number } {
  const e = taxEffect(world, level);
  const ordinances = Math.min(ordinanceMoneyPerTick(world), world.budget.expenses);
  const running = Math.min(headcountCost(world).total, world.budget.expenses - ordinances);
  // What spread-out streets add to road upkeep (sim/sprawl.ts), shown on its own line: 0 unless the multiplier is over 1.
  const sprawl = Math.max(0, Math.min(roadUpkeep(world).extra, world.budget.expenses - ordinances - running));
  const upkeep = world.budget.expenses - ordinances - running - sprawl;
  // Visitor spending is part of the income that is not tax, shown on its own line.
  const visitors = Math.min(visitorSpendingIncome(world), e.otherIncome);
  // What event bonuses add (sim/bigEvents.ts), on a line of their own: the lasting part of shop tax (at this tax
  // level) and the extra visitor spending, a fair's short boom included (so the line isn't called "for good"). Taken
  // off the tax and other lines, so the sum still holds.
  const eventTax = Math.min(eventShopTax(world) * e.incomeMult, e.income);
  const eventVisitors = Math.min(visitorSpendingIncome(world) * (bigEventSpendingMult(world) - 1), e.otherIncome - visitors);
  const events = eventTax + Math.max(0, eventVisitors);
  // Farm income too (fields of farmsteads with a road, sim/farmland.ts).
  const farms = Math.min(farmIncome(world), e.otherIncome - visitors - Math.max(0, eventVisitors));
  return { tax: e.income - eventTax, visitors, events, farms, other: e.otherIncome - visitors - Math.max(0, eventVisitors) - farms, upkeep, sprawl, running, ordinances, net: e.net };
}

export class EconPanel {
  private readonly el: HTMLElement;
  private visible = false;
  private readonly getWorld: () => World;

  constructor(getWorld: () => World) {
    this.getWorld = getWorld;
    this.el = document.getElementById('econ-panel')!;
    this._wire();
  }

  get isOpen(): boolean { return this.visible; }

  toggle(): void {
    this.visible = !this.visible;
    this.el.classList.toggle('hidden', !this.visible);
  }

  private _updateTax(world: World): void {
    const range = taxLevelRange(), slider = document.getElementById('econ-tax-slider') as HTMLInputElement;
    // Every write below is made only when the value differs: the pane is refreshed each frame, and an unchanged write is still a DOM change.
    if (slider.min !== String(range.min)) slider.min = String(range.min);
    if (slider.max !== String(range.max)) slider.max = String(range.max);
    if (slider.step !== String(range.step)) slider.step = String(range.step);
    if (document.activeElement !== slider || Number(slider.value) !== world.budget.taxLevel) slider.value = String(world.budget.taxLevel);
    const e = taxEffect(world);
    const set = (id: string, text: string, sign = 0) => {
      const el = document.getElementById(id)!, cls = sign > 0 ? 'pos' : sign < 0 ? 'neg' : '';
      if (el.textContent !== text) el.textContent = text;
      if (el.className !== cls) el.className = cls;
    };
    const show = (id: string, on: boolean) => { const el = document.getElementById(id) as HTMLElement; if (el.hidden === on) el.hidden = !on; };
    set('econ-tax-pct', String(world.budget.taxLevel));
    set('econ-tax-min', range.min + '%'); set('econ-tax-max', range.max + '%');
    const lines = budgetLines(world);
    set('econ-tax-income', perDay(lines.tax));
    show('econ-visitors-line', lines.visitors > 0);
    set('econ-visitors', perDay(lines.visitors));
    show('econ-events-line', lines.events > 0);
    set('econ-events', perDay(lines.events));
    show('econ-farms-line', lines.farms > 0);
    set('econ-farms', perDay(lines.farms));
    set('econ-other-income', perDay(lines.other));
    set('econ-upkeep', perDay(-lines.upkeep));
    show('econ-sprawl-line', lines.sprawl > 0);
    if (lines.sprawl > 0) {
      set('econ-sprawl-label', t('ui.econ.sprawl', { mult: roadUpkeep(world).mult.toFixed(1) }));
      const line = document.getElementById('econ-sprawl-line')!, tip = t('ui.econ.sprawlTip');
      if (line.title !== tip) line.title = tip;
    }
    set('econ-sprawl', perDay(-lines.sprawl));
    set('econ-running', perDay(-lines.running));
    set('econ-ordinances', perDay(-lines.ordinances));
    // Display only: not part of the sum above, since the money was never collected.
    const lost = lostFareIncome(world);
    show('econ-lost-fares-line', lost > 0);
    set('econ-lost-fares', perDay(lost));
    set('econ-tax-net', perDay(lines.net), lines.net);
    // Satisfaction is 0–1; shown as percentage points gained or lost to the tax level.
    const sat = Math.round(e.satisfactionDelta * 100);
    set('econ-tax-sat', sat === 0 ? t('ui.econ.noChange') : (sat > 0 ? '+' : '−') + Math.abs(sat) + '%', sat);
    const g = e.demandMult;
    set('econ-tax-growth', g === 1 ? t('ui.econ.noChange') : Number.isFinite(g) ? '×' + g.toFixed(2) : t('ui.econ.growthMax'), g > 1 ? 1 : g < 1 ? -1 : 0);
    // Political capital stops regenerating at its cap, so the figure would mislead there: it reads "full". The line
    // always shows (hiding it at the cap made the pane jump each time a spend dipped PC below it).
    const atCap = Math.floor(world.budget.politicalCapital) >= pcCap(world) && e.pcRegenPerDay > 0;
    if (atCap) set('econ-tax-pc', t('ui.hud.pcFull'));
    else set('econ-tax-pc', t('ui.econ.perDay', { amount: (e.pcRegenPerDay < 0 ? '−' : '+') + Math.abs(e.pcRegenPerDay).toFixed(1) }), e.pcRegenPerDay);
  }

  /** Call each frame to refresh demand + land value display. */
  update(): void {
    if (!this.visible) return;
    const world = this.getWorld();
    this._updateTax(world);

    this._text('econ-rate-r', fmt(world.budget.taxRates.R));
    this._text('econ-rate-c', fmt(world.budget.taxRates.C));
    this._text('econ-rate-i', fmt(world.budget.taxRates.I));

    this._setDemand('econ-dem-r', world.stats.rDemand);
    this._setDemand('econ-dem-c', world.stats.cDemand);
    this._setDemand('econ-dem-i', world.stats.iDemand);

    this._text('econ-lv', String(world.stats.avgLandValue));
  }

  private _setDemand(id: string, d: number): void {
    const el = document.getElementById(id)!, text = `${d.toFixed(2)}× (${demandLabel(d)})`, color = demandColor(d);
    if (el.textContent !== text) el.textContent = text;
    if (el.style.color !== color && el.dataset.color !== color) { el.style.color = color; el.dataset.color = color; }
  }

  private _text(id: string, text: string): void {
    const el = document.getElementById(id)!;
    if (el.textContent !== text) el.textContent = text;
  }

  private _wire(): void {
    const slider = document.getElementById('econ-tax-slider') as HTMLInputElement;
    slider.addEventListener('input', () => { setTaxLevel(this.getWorld(), Number(slider.value)); });
    const adj = (zone: 'R' | 'C' | 'I', dir: 1 | -1) => () => {
      const rates = this.getWorld().budget.taxRates;
      rates[zone] = Math.max(MIN_RATE, Math.min(MAX_RATE,
        Math.round((rates[zone] + dir * STEP) * 10) / 10));
    };

    document.getElementById('econ-r-down')!.addEventListener('click', adj('R', -1));
    document.getElementById('econ-r-up')!.addEventListener('click',   adj('R',  1));
    document.getElementById('econ-c-down')!.addEventListener('click', adj('C', -1));
    document.getElementById('econ-c-up')!.addEventListener('click',   adj('C',  1));
    document.getElementById('econ-i-down')!.addEventListener('click', adj('I', -1));
    document.getElementById('econ-i-up')!.addEventListener('click',   adj('I',  1));
  }
}
