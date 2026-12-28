// The county fair's card in the quest log (sim/countyFair.ts on sim/bigEvents.ts; EVENTS_DESIGN.md rule 4).
//
//   Offered    what it is, the price, and Bid (or why not yet).
//   Preparing  the days left, each target ticked when met, Place the fairground, and Open the fair once ready.
//   Running    the day, visitors in against the places, residents stuck, and each day's medal so far.
//   Done       the medal and what it brought (or "called off"), until its payoff runs out.

import type { World } from '../sim/World';
import {
  bidBlocker, bidPcCost, bigEventDef, bigEventTargets, readyToStart, repeatWaitDays, visitorsShown, bigSessionOn,
  tallyShare, tallyStuck, tallyJam, tallyWalk, sessionSeats, biggestSessionSeats, lastingBonus, type Medal } from '../sim/bigEvents';
import { t } from '../i18n';
import { colorMedals } from './medalText';
import { eventOn } from '../sim/eventDays';
import { pcAmount } from './pcFormat';
import { BALANCE } from '../data/balance';
import { COUNTY_FAIR, fairSiteOpen, fairReachShare, FAIR_REACH_WARN } from '../sim/countyFair';

export interface FairActions {
  bid(): void;
  place(): void;
  start(): void;
}

function el<K extends keyof HTMLElementTagNameMap>(tag: K, cls: string, text = ''): HTMLElementTagNameMap[K] {
  const e = document.createElement(tag);
  e.className = cls;
  if (text) e.textContent = text;
  return e;
}

const money = (n: number) => '$' + Math.round(n).toLocaleString('en-US');
const pct = (x: number) => Math.round(x * 100) + '%';
/** A crowd's size as a player reads it: to the nearest 50 ("about 900"). */
const roundVisitors = (n: number) => (Math.max(50, Math.round(n / 50) * 50)).toLocaleString('en-US');

/** Whether the fair has anything to show: the city is big enough, or a fair is under way. */
export function fairCardShown(world: World): boolean {
  return world.bigEvent?.kind === 'fair' || (!world.tutorial && world.stats.population >= COUNTY_FAIR.minPopulation);
}

/** A string that changes whenever the card would draw differently (the quest log redraws on a change). */
export function fairCardSig(world: World): string {
  if (!fairCardShown(world)) return '';
  const e = world.bigEvent?.kind === 'fair' ? world.bigEvent : null;   // another kind under way: the offer, blocked
  const def = bigEventDef('fair');
  if (!def) return '';
  // The "no open site" warning changes with the map, not with the clock.
  const venue = world.buildings.some((b) => def.venueKinds.includes(b.kind)), site = venue || fairSiteOpen(world);
  if (!e) return `o:${lastingBonus(world, 'fair')?.medal}:${bidBlocker(world, 'fair')}:${def.bidMoney(world)}:${bidPcCost(world, def)}:${repeatWaitDays(world, def)}:${site}:${roundVisitors(biggestSessionSeats(world, def))}`;
  const day = Math.ceil((e.deadlineTick - world.tick) / BALANCE.ticksPerDay);
  const tal = e.tallies[e.session];
  return `${e.phase}:${day}:${venue}:${site}:${JSON.stringify(bigEventTargets(world))}:${e.session}:${tal ? `${tal.start}:${tal.judged}:${Math.round(visitorsShown(world))}:${tal.stuckNow}` : ''}:${e.medal}:${Math.floor(world.tick / 20)}`;
}

/** The card, or null with nothing to show. */
/**
 * The fair's lasting bonus in words: what the city has for good from its best fair and what the next medal would give,
 * or, before any medal, what each medal gives.
 */
export function fairLastingLines(world: World): string[] {
  const def = bigEventDef('fair');
  if (!def?.rewards.gold.lasting) return [];
  const pct = (m: Medal) => Math.round(((def.rewards[m].lasting?.pc ?? 1) - 1) * 100) + '%';
  const now = lastingBonus(world, 'fair');
  if (!now) return [t('ui.fair.lasting.none', { gold: '+' + pct('gold'), silver: '+' + pct('silver'), bronze: '+' + pct('bronze') })];
  const out = [t('ui.fair.lasting.now', { medal: t('ui.fair.medal.' + now.medal), pct: pct(now.medal) })];
  const next: Medal | null = now.medal === 'bronze' ? 'silver' : now.medal === 'silver' ? 'gold' : null;
  if (next) out.push(t('ui.fair.lasting.next', { medal: t('ui.fair.medal.' + next), pct: '+' + pct(next) }));
  return out;
}

export function fairCard(world: World, act: FairActions): HTMLElement | null {
  const def = bigEventDef('fair');
  if (!def || !fairCardShown(world)) return null;
  const e = world.bigEvent?.kind === 'fair' ? world.bigEvent : null;   // another kind under way (the marathon): the offer, blocked
  const row = el('div', 'rq-row fair-card');
  const icon = el('div', 'rq-icon fair-icon');
  const text = el('div', 'rq-text');
  const right = el('div', 'rq-right');
  text.append(el('b', '', t('ui.fair.title')));
  const line = (s: string) => text.appendChild(el('small', '', s));
  const button = (label: string, on: () => void, enabled = true) => {
    const b = el('button', 'rq-show', label);
    b.type = 'button';
    b.disabled = !enabled;
    b.addEventListener('click', on);
    right.append(b);
  };

  if (!e) {
    line(t('ui.fair.offer'));
    for (const s of fairLastingLines(world)) line(s);
    line(t('ui.fair.lastDay', { n: roundVisitors(biggestSessionSeats(world, def)) }));
    // Before the bid: nobody pays for a fair they can't place. A fairground from an earlier fair needs no new spot.
    if (!world.buildings.some((b) => def.venueKinds.includes(b.kind)) && !fairSiteOpen(world)) line('⚠ ' + t('ui.fair.noSite'));
    line(t('ui.fair.price', { money: money(def.bidMoney(world)), pc: pcAmount(bidPcCost(world, def)) }));
    const why = bidBlocker(world, 'fair');
    if (why === null) button(t('ui.fair.bid'), act.bid);
    else right.append(el('small', '', why === 'wait' ? t('ui.fair.wait', { n: repeatWaitDays(world, def) }) : why === 'running' ? (world.bigEvent?.kind === 'games' ? t('ui.games.afterGames') : t('ui.fair.afterMarathon')) : t('ui.fair.blocked.' + why)));
  } else if (e.phase === 'preparing') {
    for (const target of bigEventTargets(world) ?? []) line((target.done ? '✓ ' : '○ ') + t('ui.fair.target.' + target.key));
    line(t('ui.fair.walkHint', { n: BALANCE.leisure.event.walk.tiles }));
    line(t('ui.fair.lastDay', { n: roundVisitors(biggestSessionSeats(world, def)) }));
    const days = Math.max(0, Math.ceil((e.deadlineTick - world.tick) / BALANCE.ticksPerDay));
    right.append(el('span', 'rq-days' + (days < 7 ? ' soon' : ''), t('ui.fair.daysLeft', { n: days })));
    // A fairground too far for most of the crowd: they set out but don't arrive in time.
    if (world.buildings.some((b) => def.venueKinds.includes(b.kind)) && fairReachShare(world) < FAIR_REACH_WARN) {
      line('⚠ ' + t('ui.fair.tooFar', { pct: pct(fairReachShare(world)) }));
    }
    if (!world.buildings.some((b) => def.venueKinds.includes(b.kind))) {
      if (!fairSiteOpen(world)) line('⚠ ' + t('ui.fair.noSite'));
      button(t('ui.fair.place'), act.place);
    }
    button(t('ui.fair.open'), act.start, readyToStart(world));
  } else if (e.phase === 'running') {
    const tal = e.tallies[e.session];
    const on = bigSessionOn(world);
    if (tal && tal.start >= 0 && on) {
      line(t('ui.fair.day', { n: e.session + 1, of: def.sessions.length }));
      line(t('ui.fair.visitors', { n: Math.round(visitorsShown(world)), seats: sessionSeats(world, def) }));
      line(t('ui.fair.stuck', { n: Math.round(tal.stuckNow) }));
      const left = Math.max(0, Math.ceil((tal.start + def.sessions[e.session].ticks - world.tick) / 2));
      right.append(el('span', 'rq-days', t('ui.fair.secondsLeft', { n: left })));
    } else {
      const wait = Math.max(0, Math.ceil((e.nextStart - world.tick) / 2));
      line(wait === 0 && eventOn(world) ? t('ui.fair.waitingGame') : t('ui.fair.break', { n: e.session + 1, s: wait }));
      line(t('ui.fair.tomorrow', { n: roundVisitors(sessionSeats(world, def)) }));   // how many are coming next
    }
    const done = e.tallies.filter((x) => x.medal !== null);
    if (done.length) colorMedals(line(done.map((x, k) => t('ui.fair.dayMedal', { n: k + 1, medal: t('ui.fair.medal.' + x.medal) })).join(' · ')), done.map((x) => x.medal!));
    if (tal && tal.judged > 0) {
      line(t('ui.fair.score', { fill: pct(tallyShare(tal)), stuck: (tallyStuck(tal) * 100).toFixed(1) + '%', jam: pct(tallyJam(tal)) }));
      if (tallyWalk(tal) >= 0.005) line(t('ui.fair.byTrain', { pct: pct(tallyWalk(tal)) }));
    }
  } else {
    if (e.medal === null) line(t('ui.fair.calledOff'));
    else {
      colorMedals(line(t('ui.fair.result', { medal: t('ui.fair.medal.' + e.medal) })), [e.medal]);
      line(t('ui.eventResult.pc', { pc: pcAmount(e.pcReward) }));
      for (const s of fairLastingLines(world)) line(s);
      line(t(def.rewards[e.medal].lift > 0 ? 'ui.eventResult.spendingAndLand' : 'ui.eventResult.spending', { days: Math.max(0, Math.ceil((e.payoffUntil - world.tick) / BALANCE.ticksPerDay)) }));
      const walk = e.tallies.reduce((sum, x) => sum + tallyWalk(x), 0) / Math.max(1, e.tallies.length);
      if (walk >= 0.005) line(t('ui.fair.byTrain', { pct: pct(walk) }));   // the station paying off
      if (e.cause) line(t('ui.fair.cause.' + e.cause));   // what cost the most: what to fix next time
    }
  }
  row.append(icon, text, right);
  return row;
}
