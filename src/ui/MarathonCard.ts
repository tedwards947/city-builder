// The marathon's card in the quest log (sim/marathon.ts on sim/bigEvents.ts). DEBUG ONLY, as the marathon is.
//
//   Offered    what it is, the price, and the three routes, each a small map with its length and the traffic it
//              carries (its difficulty), and a Bid button. The routes are worked out when the card is drawn.
//   Preparing  the days left (and real minutes), the course's target, how to move the finish, what is near the
//              finish (stations in walking distance, a warning when few could reach it), and Start the race.
//   Running    the wave under way (the course closed) or the break (open: the finish may move), the seconds left, the
//              scoreboard's lines, and held up and crossing as information.
//   Done       the result line and, short of gold, what cost the medal.
//
// The small maps are placeholders until graphics draws the course on the map itself (marathonView).

import type { World } from '../sim/World';
import { bidBlocker, bidPcCost, bigEventDef, bigEventTargets, readyToStart, repeatWaitDays, bigSessionOn } from '../sim/bigEvents';
import { MARATHON, marathonOffers, loadMult, canMoveFinish, cityHasStations, finishIndex, finishPreview, finishTile, finishDragAt, type FinishPreview } from '../sim/marathon';
import { marathonStats, realMinutes } from './marathonStats';
import { courseLoad, type MarathonRoute } from '../sim/marathonRoutes';
import { t } from '../i18n';
import { colorMedals } from './medalText';
import { pcAmount } from './pcFormat';
import { BALANCE } from '../data/balance';
import { ROUTE_COLOURS } from '../render/marathonRoute';

export interface MarathonActions {
  bid(size: MarathonRoute['size']): void;
  start(): void;
  /** Look at tile (x, y) on the map: the finish. */
  show(x: number, y: number): void;
  /** The pointer is on route `k` of the offers (−1: on none), for the art to pick it out; `tapped`: tapped or clicked (show it on the map). */
  pick?(k: number, tapped?: boolean): void;
}

function el<K extends keyof HTMLElementTagNameMap>(tag: K, cls: string, text = ''): HTMLElementTagNameMap[K] {
  const e = document.createElement(tag);
  e.className = cls;
  if (text) e.textContent = text;
  return e;
}

const money = (n: number) => '$' + Math.round(n).toLocaleString('en-US');
const pct = (x: number) => (x < 0.01 && x > 0 ? '<1' : Math.round(x * 100)) + '%';

/** The same colours as the routes' lines on the map (render/marathonRoute.ts). */
const COLOUR: Record<MarathonRoute['size'], string> = { short: ROUTE_COLOURS[0], medium: ROUTE_COLOURS[1], long: ROUTE_COLOURS[2] };

/** Whether the marathon has anything to show: debug only, the city is big enough, or a marathon is under way. */
export function marathonCardShown(world: World, debug: boolean): boolean {
  if (!debug || !bigEventDef('marathon')) return false;
  return world.bigEvent?.kind === 'marathon' || (!world.tutorial && world.stats.population >= MARATHON.minPopulation);
}

/** A string that changes whenever the card would draw differently. Cheap: it never works out the routes. */
export function marathonCardSig(world: World, debug: boolean): string {
  if (!marathonCardShown(world, debug)) return '';
  const def = bigEventDef('marathon')!;
  const e = world.bigEvent;
  if (!e || (e.kind !== 'marathon' && e.phase === 'done')) return `o:${bidBlocker(world, 'marathon')}:${def.bidMoney(world)}:${bidPcCost(world, def)}:${repeatWaitDays(world, def)}:${Math.floor(world.grid.edits / 1)}`;
  if (e.kind !== 'marathon') return `busy:${bidBlocker(world, 'marathon')}`;
  const day = Math.ceil((e.deadlineTick - world.tick) / BALANCE.ticksPerDay);
  const near = canMoveFinish(world) ? finishLines(finishPreview(world, shownSpot(world)), cityHasStations(world)).join('|') : '';
  return `${e.phase}:${day}:${JSON.stringify(bigEventTargets(world))}:${e.session}:${bigSessionOn(world)}:${e.medal}:${Math.floor(world.tick / 2)}:${near}`;
}

/** The spot the card speaks of: where a drag would put the arch, else where it stands. */
function shownSpot(world: World): number {
  const d = finishDragAt(world);
  return d !== null && d >= 0 ? d : finishIndex(world);
}

/**
 * What is near an arch, in words: the stations in walking distance (and how many of them nobody boards at now), and a
 * warning when few could reach it. For the card and the label that follows the arch while it is dragged.
 */
export function finishLines(p: FinishPreview | null, rail = true): string[] {
  if (!p) return [];
  const out: string[] = [];
  const n = p.stations.length, idle = p.stations.filter((s) => !s.carries).length;
  // A city with no station hears nothing about stations (it is won by road).
  if (n > 0) out.push(idle > 0 ? t('ui.marathon.finish.stationsIdle', { n, idle }) : t('ui.marathon.finish.stations', { n }));
  else if (rail) out.push(t('ui.marathon.finish.noStation'));
  if (p.few) out.push('⚠ ' + t('ui.marathon.finish.few'));
  return out;
}

/** A small map of the route: the roads round it, the course in its colour, the start/finish as a dot. */
function thumbnail(world: World, r: MarathonRoute): HTMLCanvasElement {
  const W = world.grid.width, rc = world.layers.roadClass;
  let x0 = W, y0 = world.grid.height, x1 = 0, y1 = 0;
  for (const i of r.tiles) { const x = i % W, y = Math.floor(i / W); x0 = Math.min(x0, x); x1 = Math.max(x1, x); y0 = Math.min(y0, y); y1 = Math.max(y1, y); }
  const pad = 4, side = Math.max(x1 - x0, y1 - y0) + 1 + 2 * pad;
  const cx = (x0 + x1) / 2, cy = (y0 + y1) / 2;
  const bx = Math.round(cx - side / 2), by = Math.round(cy - side / 2);
  const px = 72, s = px / side;
  const c = el('canvas', 'mara-map');
  const dpr = typeof window !== 'undefined' ? Math.min(2, window.devicePixelRatio || 1) : 1;
  c.width = px * dpr; c.height = px * dpr;
  c.style.width = c.style.height = px + 'px';
  const g = c.getContext('2d');
  if (!g) return c;
  g.scale(dpr, dpr);
  g.fillStyle = '#efeae0'; g.fillRect(0, 0, px, px);
  g.fillStyle = '#b5b0a6';
  for (let y = Math.max(0, by); y < Math.min(world.grid.height, by + side); y++) {
    for (let x = Math.max(0, bx); x < Math.min(W, bx + side); x++) if (rc[y * W + x] !== 0) g.fillRect((x - bx) * s, (y - by) * s, Math.max(1, s), Math.max(1, s));
  }
  g.fillStyle = COLOUR[r.size];
  for (const i of r.tiles) g.fillRect((i % W - bx) * s - 0.5, (Math.floor(i / W) - by) * s - 0.5, s + 1, s + 1);
  g.fillStyle = '#111';
  g.beginPath(); g.arc((r.start % W - bx + 0.5) * s, (Math.floor(r.start / W) - by + 0.5) * s, Math.max(2.5, s), 0, Math.PI * 2); g.fill();
  return c;
}

/** The card, or null with nothing to show. */
export function marathonCard(world: World, act: MarathonActions, debug: boolean): HTMLElement | null {
  if (!marathonCardShown(world, debug)) return null;
  const def = bigEventDef('marathon')!;
  const e = world.bigEvent;
  const row = el('div', 'rq-row fair-card mara-card');
  const icon = el('div', 'rq-icon fair-icon');
  const text = el('div', 'rq-text');
  const right = el('div', 'rq-right');
  text.append(el('b', '', t('ui.marathon.title')));
  const line = (s: string) => text.appendChild(el('small', '', s));
  const button = (where: HTMLElement, label: string, on: () => void, enabled = true) => {
    const b = el('button', 'rq-show', label);
    b.type = 'button';
    b.disabled = !enabled;
    b.addEventListener('click', on);
    where.append(b);
  };

  const rail = cityHasStations(world);
  // What is near the finish (or where a drag would put it), and Show the finish.
  const finishPart = (): void => {
    for (const s of finishLines(finishPreview(world, shownSpot(world)), rail)) line(s);
    const at = finishTile(world), W = world.grid.width;
    if (at >= 0) button(right, t('ui.marathon.finish.show'), () => act.show(at % W, Math.floor(at / W)));
  };

  if (!e || e.kind !== 'marathon') {
    line(t('ui.marathon.offer', { days: def.prepDays }));
    line(t('ui.fair.price', { money: money(def.bidMoney(world)), pc: pcAmount(bidPcCost(world, def)) }));
    const why = bidBlocker(world, 'marathon');
    if (why !== null && why !== 'money' && why !== 'pc') {
      right.append(el('small', '', why === 'wait' ? t('ui.fair.wait', { n: repeatWaitDays(world, def) }) : why === 'running' ? t('ui.marathon.afterFair') : t('ui.fair.blocked.' + why)));
    } else {
      const routes = marathonOffers(world);
      if (routes.length === 0) line('⚠ ' + t('ui.marathon.noRoute'));
      const list = el('div', 'mara-routes');
      routes.forEach((r, k) => {
        const item = el('div', 'mara-route');
        item.addEventListener('pointerenter', (ev) => { if (ev.pointerType === 'mouse') act.pick?.(k); });
        item.addEventListener('pointerleave', (ev) => { if (ev.pointerType === 'mouse') act.pick?.(-1); });
        item.addEventListener('click', (ev) => { if (!(ev.target instanceof HTMLButtonElement)) act.pick?.(k, true); });   // a tap on its map: pick it out and show it
        item.append(thumbnail(world, r));
        const load = courseLoad(world, r.tiles);
        const words = el('small', '', t('ui.marathon.route', { size: t('ui.marathon.size.' + r.size), n: r.tiles.length, pct: pct(load) })
          + ', ' + t('ui.marathon.pays', { x: loadMult(load).toFixed(1) }));
        words.style.color = COLOUR[r.size];
        item.append(words);
        button(item, t('ui.fair.bid'), () => act.bid(r.size), why === null);
        list.append(item);
      });
      text.append(list);
      if (why !== null) right.append(el('small', '', t('ui.fair.blocked.' + why)));
    }
  } else if (e.phase === 'preparing') {
    for (const target of bigEventTargets(world) ?? []) line((target.done ? '✓ ' : '○ ') + t('ui.marathon.target.' + target.key));
    line(t('ui.marathon.hint') + (rail ? ' ' + t('ui.marathon.rail') : ''));
    finishPart();
    const days = Math.max(0, Math.ceil((e.deadlineTick - world.tick) / BALANCE.ticksPerDay));
    right.append(el('span', 'rq-days' + (days < 7 ? ' soon' : ''), t('ui.marathon.daysLeft', { n: days, min: realMinutes(days) })));
    button(right, t('ui.marathon.start'), act.start, readyToStart(world));
  } else if (e.phase === 'running') {
    // The scoreboard's lines (ui/marathonStats.ts): the wave or the break, the crowd, who is held up, the score so far.
    const st = marathonStats(world);
    if (st) {
      line(st.head);
      if (st.visitors) line(st.visitors);
      if (st.stuck) line(st.stuck);
      if (st.track) colorMedals(line(st.track.text), [st.track.medal]);
      if (st.score) line(st.score);
      if (st.medals && st.medals.text !== st.track?.text) colorMedals(line(st.medals.text), st.medals.won);   // not twice in the break
      if (st.info) line(st.info);
    }
    // The break (or before the first wave): the finish may move for the next wave.
    if (canMoveFinish(world)) { line(t('ui.marathon.finish.breakMove')); finishPart(); }
  } else {
    if (e.medal === null) line(t('ui.marathon.calledOff'));
    else {
      colorMedals(line(t('ui.marathon.result', { medal: t('ui.fair.medal.' + e.medal) })), [e.medal]);
      line(t('ui.eventResult.pc', { pc: pcAmount(e.pcReward) }));
      if (e.cause) line(t('ui.marathon.cause.' + (e.cause === 'reach' || e.cause === 'way' ? e.cause : 'coped')) + (rail && (e.cause === 'reach' || e.cause === 'way') ? ' ' + t('ui.marathon.rail') : ''));
    }
  }
  row.append(icon, text, right);
  return row;
}
