// The Landmarks picker (LATE_GAME_DESIGN.md §1): the one home of the landmark buildings (sim/landmarks.ts), so
// the toolbar stays uncrowded. A plain list by rung: each landmark with what it is, what it holds, what it needs
// and its price; one the city may build is picked with a click, which selects its tool (`landmark<kind>`).
//
// ENTRY POINT: `openLandmarks()` (below). The toolbar's Landmarks button (graphics', ui/Toolbar.ts) calls it;
// main.ts sets what it does. The look here is a placeholder for graphics to design.

import { landmarkLevels } from '../sim/landmarkCapacity';
import { levelWeight } from '../sim/lots';
import type { World } from '../sim/World';
import type { Tool } from '../input/InputController';
import { BALANCE } from '../data/balance';
import { landmarkKinds, landmarkRow, landmarkUnlocked, landmarkCount, landmarkTool, landmarkNeedParams, type LandmarkNeed } from '../sim/landmarks';
import { hasReachedRung } from '../sim/growthLadder';
import { t } from '../i18n';

/** What `openLandmarks` does: set by main.ts to open (or close) the panel. */
export const landmarkPicker = { open: (): void => {} };

/** Open the Landmarks picker, or close it if it is open. For the toolbar's Landmarks button. */
export function openLandmarks(): void { landmarkPicker.open(); }

/** Whether the picker has anything to show yet: the city has reached the first rung that unlocks a landmark. For hiding or greying the button. */
export function landmarksShown(world: World): boolean {
  return landmarkKinds().some((k) => hasReachedRung(world, landmarkRow(k)!.rung));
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

/** Every landmark, in rung order then by kind, with its state in this city. */
export function landmarkEntries(world: World): LandmarkEntry[] {
  const rungAt = (id: string): number => BALANCE.growthLadder.rungs.find((r) => r.id === id)?.population ?? 0;
  return landmarkKinds().map((kind): LandmarkEntry => {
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
const ZONE_COLOR = { R: '#9fd39a', C: '#9db9e6', I: '#e3c27c' } as const;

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

/** The lines under a landmark's name: what it holds, what it stands for in play, then what it needs. */
export function landmarkLines(e: LandmarkEntry): string[] {
  const n = (v: number) => v.toLocaleString('en-US');
  const holds: string[] = [];
  if (e.capacity.residents) holds.push(t('ui.landmarks.residents', { n: n(e.capacity.residents) }));
  if (e.capacity.jobs) holds.push(t('ui.landmarks.jobs', { n: n(e.capacity.jobs) }));
  if (e.capacity.shoppers) holds.push(t('ui.landmarks.shoppers', { n: n(e.capacity.shoppers) }));
  if (e.capacity.visitors) holds.push(t('ui.landmarks.visitors', { n: n(e.capacity.visitors) }));
  const lines = [t(ZONE_WORD[e.zone]) + (holds.length ? ' · ' + holds.join(' · ') : '')];
  const worth = landmarkWorth(e);
  if (worth) lines.push(worth);
  // (Freeway access has its own short line here: at the pointer it says which of three things is missing.)
  if (e.needs.length) lines.push(e.needs.map((k) => (k === 'needsFreewayAccess' ? t('ui.landmarks.freewayAccess') : t(`ui.hud.${k}`, landmarkNeedParams(e.kind)))).join(' · '));
  return lines;
}

function el<K extends keyof HTMLElementTagNameMap>(tag: K, style: string, text = ''): HTMLElementTagNameMap[K] {
  const e = document.createElement(tag);
  e.style.cssText = style;
  if (text) e.textContent = text;
  return e;
}

export class LandmarkPanel {
  private readonly root: HTMLElement;
  private readonly list: HTMLElement;
  private readonly getWorld: () => World;
  private readonly pick: (tool: Tool) => void;
  private shown = '';   // what the list was last built from

  constructor(parent: HTMLElement, getWorld: () => World, pick: (tool: Tool) => void) {
    this.getWorld = getWorld;
    this.pick = pick;
    this.root = el('div', 'position:absolute;top:64px;left:50%;transform:translateX(-50%);z-index:60;width:min(440px,92vw);max-height:min(70vh,560px);overflow-y:auto;'
      + 'background:#14202e;border:1px solid rgba(255,255,255,0.15);border-radius:10px;padding:14px 16px;color:#cde;font-size:13px;pointer-events:auto;box-shadow:0 8px 30px rgba(0,0,0,0.45);');
    this.root.id = 'landmark-panel';
    this.root.hidden = true;
    const head = el('div', 'display:flex;align-items:baseline;gap:10px;margin-bottom:8px;');
    const title = el('strong', 'font-size:15px;');
    title.dataset.i18n = 'ui.landmarks.title';
    title.textContent = t('ui.landmarks.title');
    const hint = el('span', 'opacity:0.7;flex:1;');
    hint.dataset.i18n = 'ui.landmarks.hint';
    hint.textContent = t('ui.landmarks.hint');
    const close = el('button', 'background:none;border:none;color:#cde;font-size:18px;cursor:pointer;padding:0 4px;', '×');
    close.type = 'button';
    close.addEventListener('click', () => { this.close(); });
    head.append(title, hint, close);
    this.list = el('div', '');
    this.root.append(head, this.list);
    parent.append(this.root);
  }

  get isOpen(): boolean { return !this.root.hidden; }

  open(): void { this.root.hidden = false; this.shown = ''; this.update(); }

  /** Close it; whether it was open. */
  close(): boolean {
    if (this.root.hidden) return false;
    this.root.hidden = true;
    return true;
  }

  toggle(): void { if (this.isOpen) this.close(); else this.open(); }

  /** Bring the list up to date (cheap when nothing it shows has changed). */
  update(): void {
    if (this.root.hidden) return;
    const world = this.getWorld();
    const entries = landmarkEntries(world);
    const sig = entries.map((e) => e.kind + e.state).join(',') + '|' + t('ui.landmarks.title');
    if (sig === this.shown) return;
    this.shown = sig;
    this.list.textContent = '';
    let rung = '';
    for (const e of entries) {
      if (e.rung !== rung) {
        rung = e.rung;
        const r = BALANCE.growthLadder.rungs.find((x) => x.id === rung);
        this.list.append(el('div', 'margin:10px 0 4px;font-weight:600;opacity:0.85;', t(`ui.ladder.titles.${rung}`) + (r ? ' · ' + r.population.toLocaleString('en-US') : '')));
      }
      const can = e.state === 'available';
      const row = el('button', 'display:flex;gap:10px;align-items:flex-start;width:100%;text-align:left;margin:3px 0;padding:7px 9px;border-radius:7px;color:inherit;font:inherit;'
        + `border:1px solid rgba(255,255,255,${can ? '0.22' : '0.08'});background:${can ? 'rgba(255,255,255,0.06)' : 'transparent'};cursor:${can ? 'pointer' : 'default'};opacity:${can ? '1' : '0.55'};`);
      row.type = 'button';
      row.disabled = !can;
      row.dataset.landmark = e.id;
      row.dataset.state = e.state;
      row.append(el('span', `flex:none;width:10px;height:10px;border-radius:2px;margin-top:4px;background:${ZONE_COLOR[e.zone]};`));
      const text = el('span', 'flex:1;min-width:0;');
      text.append(el('div', 'font-weight:600;', t('buildings.' + e.id)));
      for (const line of landmarkLines(e)) text.append(el('div', 'opacity:0.8;font-size:12px;', line));
      row.append(text);
      const r = BALANCE.growthLadder.rungs.find((x) => x.id === e.rung);
      const right = e.state === 'available' ? '$' + e.cost.toLocaleString('en-US')
        : e.state === 'built' ? t('ui.landmarks.built')
        : e.state === 'soon' ? t('ui.landmarks.soon')
        : t('ui.landmarks.unlocksAt', { title: t(`ui.ladder.titles.${e.rung}`), n: (r?.population ?? 0).toLocaleString('en-US') });
      row.append(el('span', 'flex:none;max-width:42%;text-align:right;font-size:12px;', right));
      if (can) row.addEventListener('click', () => { this.close(); this.pick(e.tool); });
      this.list.append(row);
    }
  }
}
