// The marathon's drawing bar (sim/marathonDraw.ts). While the player draws a route
// on the map, it says how (tap roads; drag, tap or add on the line), what the loop is now (its length and the range
// allowed, its scenery, the prize and its parts), why it isn't allowed when it isn't, and has Undo, Clear, Suggest a
// route, Bid and Done. The map shows the points and the loop (graphics, marathonView().draw).

import type { World } from '../sim/World';
import { bidBlocker } from '../sim/bigEvents';
import { drawnPrize } from '../sim/marathon';
import { canUndoDraft, draftPoints, drawnRoute, MARATHON_DRAW, type DrawRefusal } from '../sim/marathonDraw';
import { t } from '../i18n';

export interface MarathonDrawActions {
  /** Show or hide the details (a phone's slim bar). */
  details?(): void;
  undo(): void;
  clear(): void;
  suggest(): void;
  bid(): void;
  done(): void;
}

const pct = (x: number) => (x < 0.01 && x > 0 ? '<1' : Math.round(x * 100)) + '%';
const mult = (x: number) => x.toFixed(2);

/** Said to a finger ("Tap") or to a mouse ("Click"). */
const mouse = (): boolean => typeof document !== 'undefined' && !document.body.classList.contains('hud-touch');
export const drawWords = (key: 'intro' | 'help' | 'noLoop'): string => t(mouse() ? `ui.marathon.draw.${key}Click` : `ui.marathon.draw.${key}`);

/** The words for a refusal. */
export function drawWhy(r: DrawRefusal | 'full'): string {
  const key = mouse() && (r === 'deadEnd' || r === 'fewPoints') ? r + 'Click' : r;
  return t('ui.marathon.draw.why.' + key, { min: MARATHON_DRAW.lengthMin, max: MARATHON_DRAW.lengthMax });
}

/** A string that changes whenever the bar would draw differently. */
export function drawBarSig(world: World, look: DrawBarLook = {}): string {
  const r = drawnRoute(world);
  return `${look.slim}|${look.details}|${draftPoints(world).join(',')}|${canUndoDraft(world)}|${r?.ok}|${r?.refusal}|${r?.length}|${r ? Math.round(1000 * r.scenery) : ''}|${r ? Math.round(10000 * r.load) : ''}|${bidBlocker(world, 'marathon')}`;
}

function el<K extends keyof HTMLElementTagNameMap>(tag: K, cls: string, text = ''): HTMLElementTagNameMap[K] {
  const e = document.createElement(tag);
  e.className = cls;
  if (text) e.textContent = text;
  return e;
}

/**
 * How the bar looks: `slim` on a phone (about 130 px: the length and prize on one line, the reason or "ready" on the
 * next, then the buttons; how to draw, the scenery and the prize's parts behind "?"), `details` with those shown.
 */
export interface DrawBarLook { slim?: boolean; details?: boolean }

/** The bar's contents. */
export function drawBar(world: World, act: MarathonDrawActions, look: DrawBarLook = {}): HTMLElement {
  if (look.slim) return slimBar(world, act, look.details === true);
  const box = el('div', 'mara-draw-body');
  const line = (s: string, cls = '') => box.appendChild(el('div', 'mara-draw-line' + (cls ? ' ' + cls : ''), s));
  const r = drawnRoute(world), pts = draftPoints(world);
  // How to draw: in full before the first point, then the one line on moving and removing (less to read on a phone).
  if (pts.length === 0) line(drawWords('intro'));
  else line(drawWords('help'), 'mara-draw-help');
  if (!r || r.tiles.length < 2 || r.refusal === 'fewPoints') line(drawWords('noLoop'));
  else {
    line(t('ui.marathon.draw.length', { n: r.length, size: t('ui.marathon.size.' + (r.size ?? 'short')), min: MARATHON_DRAW.lengthMin, max: MARATHON_DRAW.lengthMax }));
    line(t('ui.marathon.draw.scenery', { nice: pct(r.scenic.length / Math.max(1, r.length)), works: pct(r.industrial.length / Math.max(1, r.length)) }));
    const p = drawnPrize(r);
    if (p) { line(t('ui.marathon.draw.prize', { x: mult(p.total), load: mult(p.load), sc: mult(p.scenery) })); line(t('ui.marathon.draw.prizeWhy'), 'mara-draw-help'); }
  }
  if (r && !r.ok && r.refusal && r.refusal !== 'fewPoints') line('⚠ ' + drawWhy(r.refusal), 'mara-draw-why');
  const why = bidBlocker(world, 'marathon');
  if (r?.ok) line(why === null ? t('ui.marathon.draw.ready') : t('ui.fair.blocked.' + why));
  const buttons = el('div', 'mara-draw-buttons');
  const button = (label: string, on: () => void, enabled = true, main = false) => {
    const b = el('button', 'rq-show' + (main ? ' mara-draw-bid' : ''), label);
    b.type = 'button';
    b.disabled = !enabled;
    b.addEventListener('click', on);
    buttons.append(b);
  };
  button(t('ui.marathon.draw.undo'), act.undo, canUndoDraft(world));
  button(t('ui.marathon.draw.clear'), act.clear, pts.length > 0);
  button(t('ui.marathon.draw.suggest'), act.suggest);
  button(t('ui.marathon.draw.bid'), act.bid, !!r?.ok && why === null, true);
  button(t('ui.marathon.draw.done'), act.done);
  box.append(buttons);
  return box;
}

/** A phone's bar: two lines and one row of buttons, the rest behind "?". */
function slimBar(world: World, act: MarathonDrawActions, details: boolean): HTMLElement {
  const box = el('div', 'mara-draw-body mara-draw-slim');
  const line = (s: string, cls = '') => box.appendChild(el('div', 'mara-draw-line' + (cls ? ' ' + cls : ''), s));
  const r = drawnRoute(world), pts = draftPoints(world), p = drawnPrize(r);
  const loop = r && r.tiles.length > 1 && r.refusal !== 'fewPoints';
  // Line 1: what the loop is (before the first point, how to start).
  if (pts.length === 0) line(drawWords('intro'));
  else if (!loop) line(drawWords('noLoop'));
  else line(t('ui.marathon.draw.slim', { n: r!.length, size: t('ui.marathon.size.' + (r!.size ?? 'short')), x: p ? mult(p.total) : '–' }));
  // Line 2: why not, or ready.
  const why = bidBlocker(world, 'marathon');
  if (r && !r.ok && r.refusal && r.refusal !== 'fewPoints') line('⚠ ' + drawWhy(r.refusal), 'mara-draw-why');
  else if (r?.ok) line(why === null ? t('ui.marathon.draw.ready') : t('ui.fair.blocked.' + why));
  if (details) {
    if (pts.length > 0) line(drawWords('help'), 'mara-draw-help');
    if (loop) {
      line(t('ui.marathon.draw.length', { n: r!.length, size: t('ui.marathon.size.' + (r!.size ?? 'short')), min: MARATHON_DRAW.lengthMin, max: MARATHON_DRAW.lengthMax }), 'mara-draw-help');
      line(t('ui.marathon.draw.scenery', { nice: pct(r!.scenic.length / Math.max(1, r!.length)), works: pct(r!.industrial.length / Math.max(1, r!.length)) }), 'mara-draw-help');
      if (p) line(t('ui.marathon.draw.prize', { x: mult(p.total), load: mult(p.load), sc: mult(p.scenery) }), 'mara-draw-help');
      line(t('ui.marathon.draw.prizeWhy'), 'mara-draw-help');
    }
  }
  const buttons = el('div', 'mara-draw-buttons');
  const button = (label: string, on: () => void, enabled = true, cls = '') => {
    const b = el('button', 'rq-show' + (cls ? ' ' + cls : ''), label);
    b.type = 'button';
    b.disabled = !enabled;
    b.addEventListener('click', on);
    buttons.append(b);
    return b;
  };
  button(t('ui.marathon.draw.undo'), act.undo, canUndoDraft(world));
  button(t('ui.marathon.draw.clear'), act.clear, pts.length > 0);
  button(t('ui.marathon.draw.suggestShort'), act.suggest);
  button(t('ui.marathon.draw.bidShort'), act.bid, !!r?.ok && why === null, 'mara-draw-bid');
  button(t('ui.marathon.draw.done'), act.done);
  const more = button('?', () => act.details?.(), true, 'mara-draw-more' + (details ? ' on' : ''));
  more.setAttribute('aria-label', t('ui.marathon.draw.details'));
  more.setAttribute('aria-pressed', String(details));
  box.append(buttons);
  return box;
}
