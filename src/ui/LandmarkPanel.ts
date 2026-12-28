// The Landmarks picker (LATE_GAME_DESIGN.md §1): the one home of the landmark buildings (sim/landmarks.ts), so
// the toolbar stays uncrowded. A plain list by rung: each landmark with what it is, what it holds, what it needs
// and its price; one the city may build is picked with a click, which selects its tool (`landmark<kind>`).
//
// ENTRY POINT: `openLandmarks()` (below). The toolbar's Landmarks button (graphics', ui/Toolbar.ts) calls it;
// main.ts sets what it does.

import { landmarkLevels } from '../sim/landmarkCapacity';
import { levelWeight } from '../sim/lots';
import type { World } from '../sim/World';
import type { Tool } from '../input/InputController';
import { BALANCE } from '../data/balance';
import { landmarkKinds, landmarkRow, landmarkUnlocked, landmarkCount, landmarkTool, landmarkNeedParams, landmarkPcCost, landmarkReleased, landmarkGiven, type LandmarkNeed } from '../sim/landmarks';
import { hasReachedRung, mostResidents, nextRung, cityRung, type Rung } from '../sim/growthLadder';
import { landmarkArtUrl } from '../render/clay/landmarkArt';
import { pcAmount } from './pcFormat';
import { pcCap } from '../sim/politics';
import { paneSheets } from './paneSheet';
import { t } from '../i18n';

/** What `openLandmarks` does: set by main.ts to open (or close) the panel. */
export const landmarkPicker = { open: (): void => {} };

/** Open the Landmarks picker, or close it if it is open. For the toolbar's Landmarks button. */
export function openLandmarks(): void { landmarkPicker.open(); }

/** The landmarks the picker lists: the released ones (BALANCE.landmarks.kinds `released`), or with `all` (?debug=true) every one. */
function pickerKinds(all: boolean): number[] {
  const placed = landmarkKinds().filter((k) => !landmarkGiven(k));   // never one the player can't place (a village's homes)
  return all ? placed : placed.filter(landmarkReleased);
}

/** Whether the picker has anything to show yet: the city has reached the first rung that unlocks a landmark it lists. For hiding or greying the button. */
export function landmarksShown(world: World, all: boolean): boolean {
  return pickerKinds(all).some((k) => hasReachedRung(world, landmarkRow(k)!.rung));
}

export type LandmarkState = 'available' | 'built' | 'locked' | 'soon';

export interface LandmarkEntry {
  kind: number;
  id: string;
  tool: Tool;
  zone: 'R' | 'C' | 'I';
  rung: string;
  /** available: may be picked. built: the city has as many as it may. locked: its rung is not reached. soon: a stub, not in the game yet. */
  state: LandmarkState;
  cost: number;
  capacity: { residents?: number; jobs?: number; shoppers?: number; visitors?: number };
  /** What it needs of the site or the city, as the pointer's notes (ui.hud.<key>). */
  needs: ('needsWater' | LandmarkNeed)[];
}

/** Every landmark the picker lists (the released ones, or with `all` every one), in rung order then by kind, with its state in this city. */
export function landmarkEntries(world: World, all: boolean): LandmarkEntry[] {
  const rungAt = (id: string): number => BALANCE.growthLadder.rungs.find((r) => r.id === id)?.population ?? 0;
  return pickerKinds(all).map((kind): LandmarkEntry => {
    const row = landmarkRow(kind)!;
    const n = row.needs ?? {};
    const needs: LandmarkEntry['needs'] = [];
    if (n.water) needs.push('needsWater');
    if (n.freewayAccessWithin !== undefined) needs.push('needsFreewayAccess');
    if (n.harbor) needs.push('needsHarbor');
    if (n.sparePower !== undefined) needs.push('needsPower');
    if (n.landValue !== undefined) needs.push('needsPrimeLand');
    if (n.services) needs.push('needsServices');
    const state: LandmarkState = !hasReachedRung(world, row.rung) ? 'locked'
      : !row.ready ? 'soon'
      : landmarkCount(world, kind) >= Math.max(1, row.max) ? 'built'
      : landmarkUnlocked(world, kind) ? 'available' : 'locked';
    return { kind, id: row.id, tool: landmarkTool(kind), zone: row.zone, rung: row.rung, state, cost: BALANCE.buildings[kind]?.cost ?? 0, capacity: row.capacity, needs };
  }).sort((a, b) => rungAt(a.rung) - rungAt(b.rung) || a.kind - b.kind);
}

const ZONE_WORD = { R: 'ui.landmarks.homes', C: 'ui.landmarks.shops', I: 'ui.landmarks.industry' } as const;

/** A round figure for a card: two significant digits ("~150", "~12,000"). */
function about(v: number): string {
  if (!(v > 0)) return '0';
  const k = Math.pow(10, Math.max(0, Math.floor(Math.log10(v)) - 1));
  return (Math.round(v / k) * k).toLocaleString('en-US');
}

/**
 * What a job or shop landmark stands for in play (ENG3's tuning, owner OK'd): the level-3 lots of its zone it counts
 * as (its capacity in levels, sim/landmarkCapacity.ts, ÷ a level-3 tile's), and how many residents its jobs employ.
 * Null for homes.
 */
export function landmarkWorth(e: Pick<LandmarkEntry, 'kind' | 'zone' | 'capacity'>): string | null {
  if (e.zone === 'R') return null;
  const row = landmarkRow(e.kind);
  if (!row) return null;
  const lv = landmarkLevels(row), lot = levelWeight(3);
  const lots = (lv.jobs + (e.zone === 'C' ? lv.shops : 0)) / Math.max(1e-9, lot);
  const parts: string[] = [];
  if (lots >= 1) parts.push(t(e.zone === 'C' ? 'ui.landmarks.countsAsShopLots' : 'ui.landmarks.countsAsIndustryLots', { n: about(lots) }));
  const jobs = e.capacity.jobs ?? 0;
  if (jobs > 0) parts.push(t('ui.landmarks.jobsFor', { n: about(jobs / Math.max(1e-9, BALANCE.demand.jobsPerResident)) }));
  return parts.length ? parts.join(' · ') : null;
}

/** What it holds, in a line: "5,000 shoppers · 1,500 visitors". */
export function landmarkHolds(e: Pick<LandmarkEntry, 'capacity'>): string {
  const n = (v: number) => v.toLocaleString('en-US');
  const holds: string[] = [];
  if (e.capacity.residents) holds.push(t('ui.landmarks.residents', { n: n(e.capacity.residents) }));
  if (e.capacity.jobs) holds.push(t('ui.landmarks.jobs', { n: n(e.capacity.jobs) }));
  if (e.capacity.shoppers) holds.push(t('ui.landmarks.shoppers', { n: n(e.capacity.shoppers) }));
  if (e.capacity.visitors) holds.push(t('ui.landmarks.visitors', { n: n(e.capacity.visitors) }));
  return holds.join(' · ');
}

/** What it needs of the site or the city, in a line, or null. */
export function landmarkNeedsLine(e: Pick<LandmarkEntry, 'kind' | 'needs'>): string | null {
  // (Freeway access has its own short line here: at the pointer it says which of three things is missing.)
  if (!e.needs.length) return null;
  return e.needs.map((k) => (k === 'needsFreewayAccess' ? t('ui.landmarks.freewayAccess') : t(`ui.hud.${k}`, landmarkNeedParams(e.kind)))).join(' · ');
}

/** The lines under a landmark's name: what it holds, what it stands for in play, then what it needs. */
export function landmarkLines(e: LandmarkEntry): string[] {
  const holds = landmarkHolds(e);
  const lines = [t(ZONE_WORD[e.zone]) + (holds ? ' · ' + holds : '')];
  const worth = landmarkWorth(e);
  if (worth) lines.push(worth);
  const needs = landmarkNeedsLine(e);
  if (needs) lines.push(needs);
  return lines;
}

/**
 * A landmark's political-capital price in words ("100 political capital"): the ◆ is explained nowhere (TODO copy 15).
 * With a world, capped as the engine caps any one action's cost (sim/politics.ts capActionCost), so it matches the
 * price at the pointer.
 */
export function landmarkPcText(kind: number, world?: World): string {
  const share = BALANCE.politicalCapital.maxActionShare;
  const pc = world && share > 0 ? Math.min(landmarkPcCost(kind), share * pcCap(world)) : landmarkPcCost(kind);
  return pc > 0 ? t('ui.landmarks.pcCost', { n: pcAmount(pc) }) : '';
}

/** Which rung's tab opens first: the highest reached rung with one to build, else the highest reached, else the first. */
export function landmarkStartRung(entries: readonly LandmarkEntry[], reached: (rung: string) => boolean): string {
  const rungs = [...new Set(entries.map((e) => e.rung))];
  const open = rungs.filter(reached);
  return [...open].reverse().find((r) => entries.some((e) => e.rung === r && e.state === 'available')) ?? open.at(-1) ?? rungs[0] ?? '';
}

function el<K extends keyof HTMLElementTagNameMap>(tag: K, cls: string, text = ''): HTMLElementTagNameMap[K] {
  const e = document.createElement(tag);
  if (cls) e.className = cls;
  if (text) e.textContent = text;
  return e;
}

/**
 * The rung the picker's bar counts towards, or null for no bar: the next one, while any listed landmark is still locked.
 * With every one unlocked the bar would promise a landmark that is not there (Megacity and World City have none released).
 */
export function landmarkNextRung(entries: readonly LandmarkEntry[], next: Rung | null): Rung | null {
  return entries.some((e) => e.state === 'locked') ? next : null;
}

const rungRow = (id: string) => BALANCE.growthLadder.rungs.find((x) => x.id === id);
const fmt = (v: number) => Math.round(v).toLocaleString('en-US');

/**
 * The picker (owner's pick, review/landmarks.html, 2026-12-09): the city's title and the bar to the next rung, a tab
 * per rung, and the chosen rung's landmarks as cards (picture, name, R/C/I, what it holds, price). Opens beside the
 * HUD like the Budget pane; on a phone it is a bottom sheet that folds to its title (ui/paneSheet.ts, index.html).
 * Styles: index.html `#landmark-panel`.
 */
export class LandmarkPanel {
  private readonly root: HTMLElement;
  private readonly rungLine: HTMLElement;
  private readonly tabs: HTMLElement;
  private readonly body: HTMLElement;
  private readonly getWorld: () => World;
  private readonly pick: (tool: Tool) => void;
  private readonly all: boolean;
  private shown = '';      // what the cards were last built from
  private rung = '';       // the open tab ('' until first shown)

  /** `all`: list every landmark, not only the released ones (?debug=true). */
  constructor(parent: HTMLElement, getWorld: () => World, pick: (tool: Tool) => void, all: boolean) {
    this.getWorld = getWorld;
    this.pick = pick;
    this.all = all;
    this.root = el('div', 'hidden');
    this.root.id = 'landmark-panel';
    const head = el('div', 'ep-title lp-head');
    const title = el('span', '', t('ui.landmarks.title'));
    title.dataset.i18n = 'ui.landmarks.title';
    const close = el('button', 'lp-x', '×');
    close.type = 'button';
    close.setAttribute('aria-label', t('ui.pane.close'));
    close.addEventListener('click', (e) => { e.stopPropagation(); this.close(); });
    head.append(title, close);
    this.rungLine = el('div', 'lp-rung');
    this.tabs = el('div', 'lp-tabs');
    this.body = el('div', 'lp-body');
    this.root.append(head, this.rungLine, this.tabs, this.body);
    parent.append(this.root);
  }

  get isOpen(): boolean { return !this.root.classList.contains('hidden'); }

  /** Open it `right` px from the window's right edge (beside the HUD column). */
  open(right?: number): void {
    if (right !== undefined) this.root.style.right = right + 'px';
    this.root.classList.remove('hidden', 'sheet-collapsed');
    this.rung = '';
    this.shown = '';
    this.update();
  }

  /** Close it; whether it was open. */
  close(): boolean {
    if (!this.isOpen) return false;
    this.root.classList.add('hidden');
    return true;
  }

  toggle(right?: number): void { if (this.isOpen) this.close(); else this.open(right); }

  /** Bring it up to date (cheap when nothing it shows has changed). */
  update(): void {
    if (!this.isOpen) return;
    const world = this.getWorld();
    const entries = landmarkEntries(world, this.all);
    if (!this.rung) this.rung = landmarkStartRung(entries, (r) => hasReachedRung(world, r));
    const most = mostResidents(world), next = landmarkNextRung(entries, nextRung(world));
    const sig = entries.map((e) => e.kind + e.state).join(',') + '|' + this.rung + '|' + t('ui.landmarks.title') + '|' + (next ? Math.floor(most / Math.max(1, next.population / 200)) : '');
    if (sig === this.shown) return;
    this.shown = sig;
    this.drawRung(world, most, next);
    this.drawTabs(entries, world);
    this.drawCards(entries.filter((e) => e.rung === this.rung), world);
  }

  private drawRung(world: World, most: number, next: Rung | null): void {
    this.rungLine.textContent = '';
    const now = cityRung(world);
    this.rungLine.append(el('b', '', '★ ' + (now ? t(`ui.ladder.titles.${now.id}`) : t('ui.landmarks.noRung'))));
    if (next) {
      const from = now?.population ?? 0;
      const bar = el('div', 'lp-bar'), fill = el('i', '');
      fill.style.width = Math.max(0, Math.min(100, (100 * (most - from)) / Math.max(1, next.population - from))).toFixed(1) + '%';
      bar.append(fill);
      this.rungLine.append(bar, el('span', 'lp-next', t('ui.landmarks.nextRung', { title: t(`ui.ladder.titles.${next.id}`), n: fmt(next.population), now: fmt(most) })));
    }
  }

  private drawTabs(entries: readonly LandmarkEntry[], world: World): void {
    this.tabs.textContent = '';
    for (const rung of new Set(entries.map((e) => e.rung))) {
      const reached = hasReachedRung(world, rung);
      const tab = el('button', 'lp-tab' + (rung === this.rung ? ' on' : '') + (reached ? '' : ' locked'), (reached ? '' : '🔒 ') + t(`ui.ladder.titles.${rung}`));
      tab.type = 'button';
      tab.dataset.rung = rung;
      tab.addEventListener('click', () => { this.rung = rung; this.shown = ''; this.update(); });
      this.tabs.append(tab);
    }
  }

  private drawCards(list: readonly LandmarkEntry[], world: World): void {
    this.body.textContent = '';
    const rung = list[0]?.rung;
    if (rung && !hasReachedRung(world, rung)) {
      // A locked rung: what unlocks it and the names to aim for, no cards (owner's pick: they take no room).
      const r = rungRow(rung);
      const lock = el('div', 'lp-lock');
      lock.append(el('b', '', t('ui.landmarks.unlocksAt', { title: t(`ui.ladder.titles.${rung}`), n: fmt(r?.population ?? 0) })));
      lock.append(el('div', '', list.map((e) => t('buildings.' + e.id)).join(' · ')));
      this.body.append(lock);
      return;
    }
    const grid = el('div', 'lp-grid');
    for (const e of list) grid.append(this.card(e));
    this.body.append(grid);
  }

  private card(e: LandmarkEntry): HTMLElement {
    const can = e.state === 'available';
    const card = el('button', 'lp-card' + (e.state === 'built' ? ' built' : '') + (can ? '' : ' off'));
    card.type = 'button';
    card.disabled = !can;
    card.dataset.landmark = e.id;
    card.dataset.state = e.state;
    const url = landmarkArtUrl(e.kind);
    if (url) {
      const img = el('img', 'lp-thumb');
      img.src = url;
      img.alt = '';
      img.draggable = false;
      card.append(img);
    } else card.append(el('span', 'lp-thumb lp-thumb-none z-' + e.zone.toLowerCase()));
    card.append(el('span', 'lp-name', t('buildings.' + e.id)));
    const meta = el('span', 'lp-meta');
    const zone = el('span', 'lp-zone z-' + e.zone.toLowerCase(), e.zone);
    zone.title = t(ZONE_WORD[e.zone]);
    meta.append(zone, el('span', '', landmarkHolds(e)));
    card.append(meta);
    const worth = landmarkWorth(e);
    if (worth) card.append(el('span', 'lp-worth', worth));
    const needs = landmarkNeedsLine(e);
    if (needs && e.state !== 'built') card.append(el('span', 'lp-need', needs));
    if (e.state === 'built') card.append(el('span', 'lp-state', '✓ ' + t('ui.landmarks.built')));
    else if (e.state === 'soon') card.append(el('span', 'lp-state', t('ui.landmarks.soon')));
    else {
      const price = el('span', 'lp-price');
      price.append(el('b', '', '$' + e.cost.toLocaleString('en-US')));
      const pc = landmarkPcText(e.kind, this.getWorld());
      if (pc) price.append(el('span', '', t('ui.landmarks.andPc', { pc })));
      card.append(price);
    }
    if (can) card.addEventListener('click', () => {
      // On a phone the sheet folds out of the way (tap its title to come back); elsewhere it closes.
      if (paneSheets()) this.root.classList.add('sheet-collapsed'); else this.close();
      this.pick(e.tool);
    });
    return card;
  }
}
