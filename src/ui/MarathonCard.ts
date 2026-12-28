// The marathon's card in the quest log (sim/marathon.ts on sim/bigEvents.ts), from `minPopulation`, as the fair's.
//
//   Offered    what it is, the price, and Draw a route (the drawing bar, ui/MarathonDrawBar.ts, takes over: the player
//              draws the route on the map and bids from there), with the drawn route's length and prize if there is one.
//   Preparing  the days left (and real minutes), the course's target, how to move the finish, what is near the
//              finish (stations in walking distance, a warning when few could reach it), and Start the race.
//   Running    the wave under way (the course closed) or the break (open: the finish may move), the seconds left, the
//              scoreboard's lines, and held up and crossing as information.
//   Done       the result line and, short of gold, what cost the medal.

import type { World } from '../sim/World';
import { bidBlocker, bidPcCost, bigEventDebug, bigEventDef, bigEventTargets, readyToStart, repeatWaitDays, bigSessionOn, lastingBonus, type Medal } from '../sim/bigEvents';
import { MARATHON, drawnPrize, canMoveFinish, cityHasStations, finishIndex, finishPreview, finishTile, finishDragAt, type FinishPreview } from '../sim/marathon';
import { marathonStats, realMinutes } from './marathonStats';
import { draftPoints, drawnRoute } from '../sim/marathonDraw';
import { drawWhy } from './MarathonDrawBar';
import { t } from '../i18n';
import { colorMedals } from './medalText';
import { pcAmount } from './pcFormat';
import { BALANCE } from '../data/balance';
import { finishDoors } from '../sim/marathon';

export interface MarathonActions {
  /** Draw a route on the map (the drawing bar takes over from the card). */
  draw(): void;
  start(): void;
  /** Look at tile (x, y) on the map: the finish. */
  show(x: number, y: number): void;
}

function el<K extends keyof HTMLElementTagNameMap>(tag: K, cls: string, text = ''): HTMLElementTagNameMap[K] {
  const e = document.createElement(tag);
  e.className = cls;
  if (text) e.textContent = text;
  return e;
}

const money = (n: number) => '$' + Math.round(n).toLocaleString('en-US');

/**
 * Whether the marathon has anything to show: the city is big enough (never the practice town), or a marathon is under
 * way. Nothing while its rules are debug-only (BigEventDef.debugOnly) and this is no debug session.
 */
export function marathonCardShown(world: World): boolean {
  const def = bigEventDef('marathon');
  if (!def || (def.debugOnly && !bigEventDebug())) return false;
  return world.bigEvent?.kind === 'marathon' || (!world.tutorial && world.stats.population >= MARATHON.minPopulation);
}

/** A string that changes whenever the card would draw differently. Cheap: it never searches for routes (a draft is joined once per change). */
export function marathonCardSig(world: World): string {
  if (!marathonCardShown(world)) return '';
  const def = bigEventDef('marathon')!;
  const e = world.bigEvent;
  // No marathon yet (or another event under way, when the offer shows blocked): the price, the lasting medal and the
  // drafted route's summary, which a bulldozed road changes with the clock stopped.
  if (!e || e.kind !== 'marathon') {
    const r = drawnRoute(world);
    const route = r ? `${r.length},${r.size},${r.ok},${r.refusal},${drawnPrize(r)?.total.toFixed(2)}` : '';
    return `o:${lastingBonus(world, 'marathon')?.medal}:${bidBlocker(world, 'marathon')}:${def.bidMoney(world)}:${bidPcCost(world, def)}:${repeatWaitDays(world, def)}:${draftPoints(world).join(',')}:${route}`;
  }
  const day = Math.ceil((e.deadlineTick - world.tick) / BALANCE.ticksPerDay);
  const near = canMoveFinish(world) ? finishLines(finishPreview(world, shownSpot(world)), cityHasStations(world)).join('|') : '';
  return `${e.phase}:${day}:${cityHasStations(world)}:${finishTile(world)}:${JSON.stringify(bigEventTargets(world))}:${e.session}:${bigSessionOn(world)}:${e.medal}:${Math.floor(world.tick / 2)}:${near}`;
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

/**
 * The lasting bonus in words: what the city has for good from its best marathon and what the next medal would give,
 * or, with no medal yet, what each medal gives. Null if marathons give nothing lasting.
 */
export function lastingLines(world: World): string[] {
  const def = bigEventDef('marathon');
  if (!def) return [];
  const pct = (m: Medal) => '+' + Math.round(((def.rewards[m].lasting?.shops ?? 1) - 1) * 100) + '%';
  if (!def.rewards.gold.lasting) return [];
  const now = lastingBonus(world, 'marathon');
  if (!now) return [t('ui.marathon.lasting.none', { gold: pct('gold'), silver: pct('silver'), bronze: pct('bronze') })];
  const out = [t('ui.marathon.lasting.now', { medal: t('ui.fair.medal.' + now.medal), pct: pct(now.medal).slice(1) })];   // "25%" in this line, "+25%" in the others
  const next: Medal | null = now.medal === 'bronze' ? 'silver' : now.medal === 'silver' ? 'gold' : null;
  if (next) out.push(t('ui.marathon.lasting.next', { medal: t('ui.fair.medal.' + next), pct: pct(next) }));
  return out;
}

/** The card, or null with nothing to show. */
export function marathonCard(world: World, act: MarathonActions): HTMLElement | null {
  if (!marathonCardShown(world)) return null;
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
    else line('⚠ ' + t('ui.marathon.finish.none'));
  };

  if (!e || e.kind !== 'marathon') {
    line(t('ui.marathon.offer', { days: def.prepDays }));
    for (const s of lastingLines(world)) line(s);
    line(t('ui.fair.price', { money: money(def.bidMoney(world)), pc: pcAmount(bidPcCost(world, def)) }));
    const why = bidBlocker(world, 'marathon');
    if (why !== null && why !== 'money' && why !== 'pc') {
      right.append(el('small', '', why === 'wait' ? t('ui.fair.wait', { n: repeatWaitDays(world, def) }) : why === 'running' ? (world.bigEvent?.kind === 'games' ? t('ui.games.afterGames') : t('ui.marathon.afterFair')) : t('ui.fair.blocked.' + why)));
    } else {
      // The route is drawn on the map; a draft already begun is summed up here.
      line(t('ui.marathon.draw.intro'));
      const r = drawnRoute(world), p = drawnPrize(r);
      if (r && p && r.tiles.length > 1) line(t('ui.marathon.draw.summary', { n: r.length, size: t('ui.marathon.size.' + (r.size ?? 'short')), x: p.total.toFixed(2) }) + (r.ok ? '' : ' ⚠ ' + drawWhy(r.refusal ?? 'noWay')));
      button(right, t(draftPoints(world).length > 0 ? 'ui.marathon.draw.resume' : 'ui.marathon.draw.start'), act.draw);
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
    else if (finishDoors(world).length === 0) line('⚠ ' + t('ui.marathon.finish.none'));   // a wave with no finish door: judged as jammed
  } else {
    if (e.medal === null) line(t('ui.marathon.calledOff'));
    else {
      colorMedals(line(t('ui.marathon.result', { medal: t('ui.fair.medal.' + e.medal) })), [e.medal]);
      line(t('ui.eventResult.pc', { pc: pcAmount(e.pcReward) }));
      for (const s of lastingLines(world)) line(s);
      if (e.cause) line(t('ui.marathon.cause.' + (e.cause === 'reach' || e.cause === 'way' ? e.cause : 'coped')) + (rail && (e.cause === 'reach' || e.cause === 'way') ? ' ' + t('ui.marathon.rail') : ''));
    }
  }
  row.append(icon, text, right);
  return row;
}
