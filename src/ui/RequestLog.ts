// The quest log: a panel listing the resident requests that are open, opened
// from its own toolbar tile (which carries a count). Each row says what is
// wanted, roughly where, how long is left, what it is worth, and how far
// along it is, and has a button that moves the camera there.

import type { World } from '../sim/World';
import type { OpenRequest } from '../sim/requests';
import { requestConfig } from '../sim/requests';
import { drawRequestBadge, timeLeft, REQUEST_BADGE_R } from '../render/clay/requestBadges';
import { t } from '../i18n';
import { pcDelta } from './pcFormat';
import { daysLeft } from './RequestFeedback';
import { progressView, areaName } from './requestInfo';
import type { ProgressView } from './requestInfo';
import { festivalTargets, type FestivalTargets } from '../sim/festival';
import { happeningCards, recentResults, happeningDef, type HappeningCard, type HappeningResult } from '../sim/happenings';

/** Line icons for the happenings' cards (24×24, stroked in the card's accent): the heatwave's sun; a disaster's warning; an event's star. */
const HAPPENING_ICONS: Record<string, string> = {
  heatwave: '<circle cx="12" cy="12" r="4.2"/><path d="M12 2.5v2.6M12 18.9v2.6M2.5 12h2.6M18.9 12h2.6M5.3 5.3l1.8 1.8M16.9 16.9l1.8 1.8M5.3 18.7l1.8-1.8M16.9 7.1l1.8-1.8"/>',
  disaster: '<path d="M12 3.5l9 16H3z"/><path d="M12 9.5v4.5M12 16.8v.2"/>',
  event: '<path d="M12 3l2.6 5.6 6.1.7-4.5 4.2 1.2 6L12 16.6 6.6 19.5l1.2-6-4.5-4.2 6.1-.7z"/>',
};
function happeningIcon(kind: string): HTMLElement {
  const box = el('div', 'hp-icon');
  box.innerHTML = `<svg viewBox="0 0 24 24" aria-hidden="true">${HAPPENING_ICONS[kind] ?? (happeningDef(kind)?.disaster ? HAPPENING_ICONS.disaster : HAPPENING_ICONS.event)}</svg>`;
  return box;
}

/** Kept up to date by main.ts each frame, so the toolbar can show the tile and its count. */
export const requestLogState = { open: 0, festival: false };

/** The tile shows once requests can happen, or while any are open (the debug panel can open one by hand). */
export function requestLogShown(): boolean {
  return requestConfig().spawnEveryDays > 0 || requestLogState.open > 0 || requestLogState.festival;
}

function el<K extends keyof HTMLElementTagNameMap>(tag: K, cls: string, text = ''): HTMLElementTagNameMap[K] {
  const e = document.createElement(tag);
  e.className = cls;
  if (text) e.textContent = text;
  return e;
}

/** What a kind is called at the start of a row: "A park". */
const kindName = (kind: string): string => t(`requests.${kind}.name`);

export class RequestLog {
  private readonly root: HTMLElement;
  private readonly getWorld: () => World;
  private readonly onShow: (req: OpenRequest) => void;
  private visible = false;
  private drawn = '';

  /** `onShow` is called when the player asks to see a request on the map. */
  constructor(parent: HTMLElement, getWorld: () => World, onShow: (req: OpenRequest) => void) {
    this.getWorld = getWorld;
    this.onShow = onShow;
    this.root = el('div', 'hidden');
    this.root.id = 'request-log';
    parent.append(this.root);
  }

  get isOpen(): boolean { return this.visible; }

  /** Show or hide the panel, `right` px in from the window's right edge. */
  toggle(right: number): void {
    this.visible = !this.visible;
    this.root.style.right = right + 'px';
    this.root.classList.toggle('hidden', !this.visible);
    this.drawn = '';
    this.update();
  }

  close(): boolean {
    if (!this.visible) return false;
    this.visible = false;
    this.root.classList.add('hidden');
    return true;
  }

  /** Call every frame: redraws when a request opens or closes, a day passes or progress moves. */
  update(): void {
    if (!this.visible) return;
    const world = this.getWorld();
    const rows = world.politics.requests.map(req => {
      return { req, days: daysLeft(req.deadlineTick, world.tick), view: progressView(world, req) };
    });
    const fest = festivalTargets(world);
    // Big events and disasters (sim/happenings.ts): one card each in progress, and the scorecards of those just ended.
    const cards = happeningCards(world), results = recentResults(world);
    const sig = rows.map(r => `${r.req.id}:${r.days}:${r.view.text}`).join('|') + (fest ? `|f:${JSON.stringify(fest)}` : '')
      + (cards.length || results.length ? `|h:${JSON.stringify([cards.map((c) => [c.happening.id, c.happening.phase, c.daysLeft, c.targets]), results])}` : '');
    if (sig === this.drawn) return;
    this.drawn = sig;

    this.root.textContent = '';
    const head = el('div', 'ord-head', t('ui.requests.title'));
    head.append(el('span', 'ord-upkeep', rows.length ? t('ui.requests.open', { n: rows.length }) : ''));
    this.root.append(head);
    if (fest) this.root.append(this.festivalCard(fest));
    for (const c of cards) this.root.append(this.happeningCard(c));
    for (const r of results) this.root.append(this.resultCard(r));
    if (rows.length === 0 && (cards.length > 0 || results.length > 0)) return;
    if (rows.length === 0) {
      const empty = el('div', 'rq-empty', t('ui.requests.none'));
      empty.append(el('small', '', t('ui.requests.noneNote')));
      this.root.append(empty);
      return;
    }
    const list = el('div', 'ord-list');
    for (const { req, days, view } of rows) list.append(this.row(world, req, days, view));
    this.root.append(list);
  }

  /** A happening in progress: its icon and name, each target with where it stands, and the days until it starts or ends. */
  private happeningCard(c: HappeningCard): HTMLElement {
    const h = c.happening, base = `ui.happenings.${h.kind}`;
    const row = el('div', 'rq-row hp-card' + (happeningDef(h.kind)?.disaster ? ' disaster' : ''));
    const text = el('div', 'rq-text');
    text.append(el('b', '', t(`${base}.name`)));
    for (const g of c.targets) text.append(el('small', g.met ? 'met' : '', (g.met ? '✓ ' : '○ ') + t(`${base}.targets.${g.key}`, { value: g.value, goal: g.goal })));
    const right = el('div', 'rq-right');
    right.append(el('span', 'rq-days' + (c.daysLeft <= 5 ? ' soon' : ''), t(h.phase === 'forecast' ? 'ui.happenings.arrivesIn' : 'ui.happenings.daysLeft', { n: c.daysLeft })));
    row.append(happeningIcon(h.kind), text, right);
    return row;
  }

  /** The scorecard of a happening that has just ended: how it went, a line for each thing counted, the political capital. */
  private resultCard(r: HappeningResult): HTMLElement {
    const base = `ui.happenings.${r.kind}`;
    const row = el('div', 'rq-row hp-card ' + (r.success ? 'went-well' : 'went-badly'));
    const text = el('div', 'rq-text');
    row.append(happeningIcon(r.kind));
    text.append(el('b', '', t(`${base}.name`) + ' · ' + t(r.success ? 'ui.happenings.wentWell' : 'ui.happenings.wentBadly')));
    for (const l of r.lines) text.append(el('small', '', (l.good ? '✓ ' : '✗ ') + t(`${base}.score.${l.key}`, { value: l.value })));
    const right = el('div', 'rq-right');
    if (r.pc !== 0) right.append(el('small', '', pcDelta(r.pc)));
    row.append(text, right);
    return row;
  }

  /** The festival's card (sim/festival.ts, debug prototype): the days left and each target, ticked when met. */
  private festivalCard(f: FestivalTargets): HTMLElement {
    const row = el('div', 'rq-row');
    const text = el('div', 'rq-text');
    text.append(el('b', '', t('ui.festival.title')));
    const line = (done: boolean, label: string) => el('small', '', (done ? '✓ ' : '○ ') + label);
    text.append(line(f.stadium, t('ui.festival.stadium')));
    text.append(line(f.parks >= f.parksNeeded, t('ui.festival.parks', { n: Math.min(f.parks, f.parksNeeded), need: f.parksNeeded })));
    text.append(line(f.smooth >= f.smoothNeeded, t('ui.festival.smooth', { n: Math.min(f.smooth, f.smoothNeeded), need: f.smoothNeeded })));
    text.append(el('small', '', t('ui.festival.note')));
    const right = el('div', 'rq-right');
    right.append(el('span', 'rq-days' + (f.daysLeft < 30 ? ' soon' : ''), t('ui.festival.daysLeft', { n: f.daysLeft })));
    row.append(text, right);
    return row;
  }

  private row(world: World, req: OpenRequest, days: number, view: ProgressView): HTMLElement {
    const row = el('div', 'rq-row');

    // The same badge as on the map, countdown ring included.
    const size = (REQUEST_BADGE_R + 6) * 2, dpr = window.devicePixelRatio || 1;
    const icon = el('canvas', 'rq-icon');
    icon.width = size * dpr; icon.height = size * dpr;
    icon.style.width = icon.style.height = size + 'px';
    const ctx = icon.getContext('2d');
    if (ctx) {
      ctx.scale(dpr, dpr);
      drawRequestBadge(ctx, { x: size / 2, y: size / 2, r: REQUEST_BADGE_R, request: req, left: timeLeft(req, world.tick), count: 1 });
    }

    const text = el('div', 'rq-text');
    text.append(el('b', '', kindName(req.kind)));
    const where = t('ui.requests.where.' + areaName(world, req));
    text.append(el('small', '', where + ' · ' + view.text));
    const pct = view.bar;
    if (pct) {
      const bar = el('div', 'rq-bar');
      const fill = el('i', '');
      fill.style.width = Math.min(100, pct.covered) + '%';
      const mark = el('u', '');
      mark.style.left = Math.min(100, pct.needed) + '%';
      bar.append(fill, mark);
      text.append(bar);
    }

    const right = el('div', 'rq-right');
    right.append(el('span', 'rq-days' + (timeLeft(req, world.tick) < 0.25 ? ' soon' : ''), t('ui.requests.daysLeft', { n: days })));
    const numbers = requestConfig().kinds[req.kind];
    const stakes: string[] = [];
    if (numbers?.reward > 0) stakes.push(pcDelta(numbers.reward));
    if (numbers?.penalty > 0) stakes.push(pcDelta(-numbers.penalty));
    if (stakes.length) right.append(el('small', '', stakes.join(' / ')));
    const show = el('button', 'rq-show', t('ui.requests.show'));
    show.type = 'button';
    show.addEventListener('click', () => this.onShow(req));
    right.append(show);

    row.append(icon, text, right);
    return row;
  }
}
