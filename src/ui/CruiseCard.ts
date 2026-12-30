// The classic car cruise's card in the quest log (sim/cruise.ts), in a city with a drive-in theater. Not a big event:
// no bid, no medal, no result card.
//
//   No loop    the simplest fix: build streets all the way round the drive-in.
//   Ready      the loop on offer (last year's first, then the suggested ones): its length, the shops it passes, whether
//              it closes a busy road; Show (the map), Try another loop (when there is more than one), Start the cruise.
//   Waiting    a big event is running, or the days until next year's.
//   On         the days left; the loop is closed.
//   After      the shops' bonus days left, with the wait.

import type { World } from '../sim/World';
import { BALANCE } from '../data/balance';
import { cruiseBlocker, cruiseBonusDays, cruiseOffered, cruiseOffers, cruiseOn, cruisePick, cruiseWaitDays, driveIn, loopBusy, loopRefusal, loopShops } from '../sim/cruise';
import { t, tPlural } from '../i18n';

export interface CruiseActions {
  start(tiles: readonly number[]): void;
  another(): void;
  /** Show these tiles on the map. */
  show(tiles: readonly number[]): void;
}

const C = BALANCE.cruise;
const minutes = (days: number) => Math.max(1, Math.round(days * BALANCE.ticksPerDay / 120));

function el<K extends keyof HTMLElementTagNameMap>(tag: K, cls: string, text = ''): HTMLElementTagNameMap[K] {
  const e = document.createElement(tag);
  e.className = cls;
  if (text) e.textContent = text;
  return e;
}

/** Whether the cruise has a card: the city has a drive-in (never the practice town). */
export function cruiseCardShown(world: World): boolean {
  return !world.tutorial && driveIn(world) !== null;
}

/** A string that changes whenever the card would draw differently. */
export function cruiseCardSig(world: World): string {
  if (!cruiseCardShown(world)) return '';
  const loop = cruiseOffered(world);
  return `cruise|${cruiseBlocker(world, loop ?? undefined)}|${cruiseOn(world) ? C.ticks / BALANCE.ticksPerDay - Math.floor((world.tick - world.cruise!.start) / BALANCE.ticksPerDay) : ''}|${cruiseWaitDays(world)}|${cruiseBonusDays(world)}|${cruisePick(world)}/${cruiseOffers(world).length}|${loop ? `${loop.length},${loopShops(world, loop).length},${loopBusy(world, loop)}` : ''}|${world.roadNetVersion}|${world.layoutKey}|${world.cruise?.start ?? ''}`;   // the last three: all that the loops on offer are found from (sim/cruise.ts caches them by these), so a different loop of the same length redraws too
}

export interface CruiseView { lines: string[]; buttons: ('show' | 'another' | 'start')[]; loop: readonly number[] | null }

/** What the card says and offers (no DOM), or null with no card. */
export function cruiseView(world: World): CruiseView | null {
  if (!cruiseCardShown(world)) return null;
  const pct = Math.round(100 * C.shopBonus);
  if (cruiseOn(world)) {
    const left = Math.max(1, Math.ceil((world.cruise!.start + C.ticks - world.tick) / BALANCE.ticksPerDay));
    return { lines: [tPlural('ui.cruise.onOne', 'ui.cruise.on', left, { days: left })], buttons: ['show'], loop: world.cruise!.tiles };
  }
  const lines: string[] = [];
  const bonus = cruiseBonusDays(world);
  if (bonus > 0 && loopShops(world, world.cruise!.tiles).length > 0) lines.push(tPlural('ui.cruise.bonusOne', 'ui.cruise.bonus', bonus, { pct, days: bonus }));   // nothing to say with no shop by the loop
  const wait = cruiseWaitDays(world);
  if (wait > 0) { lines.push(tPlural('ui.cruise.waitOne', 'ui.cruise.wait', wait, { days: wait, min: minutes(wait) })); return { lines, buttons: [], loop: null }; }
  if (bonus === 0) lines.push(t('ui.cruise.about', { pct, days: C.bonusDays }));
  const offers = cruiseOffers(world), loop = cruiseOffered(world);
  // A loop found before the map's last change (the roads are worked out again on the next tick): offer nothing that the sim would refuse.
  if (!loop || loopRefusal(world, loop) !== null) { lines.push(t('ui.cruise.noLoop')); return { lines, buttons: [], loop: null }; }
  const what = t('ui.cruise.loop', { tiles: loop.length, shops: loopShops(world, loop).length });
  lines.push(offers.length > 1 ? t('ui.cruise.loopOf', { k: cruisePick(world) + 1, n: offers.length }) + ' ' + what : what);
  if (loopBusy(world, loop)) lines.push(t('ui.cruise.busy'));
  if (world.bigEvent?.phase === 'running') { lines.push(t('ui.cruise.eventOn')); return { lines, buttons: ['show'], loop }; }
  return { lines, buttons: offers.length > 1 ? ['show', 'another', 'start'] : ['show', 'start'], loop };
}

export function cruiseCard(world: World, act: CruiseActions): HTMLElement | null {
  const v = cruiseView(world);
  if (!v) return null;
  const row = el('div', 'rq-row fair-card cruise-card');
  const text = el('div', 'rq-text'), right = el('div', 'rq-right');
  text.append(el('b', '', t('ui.cruise.title')));
  for (const l of v.lines) text.append(el('small', '', l));
  const loop = v.loop;
  for (const b of v.buttons) {
    const e = el('button', 'rq-show', t('ui.cruise.' + b));
    e.type = 'button';
    e.addEventListener('click', b === 'another' ? act.another : b === 'show' ? () => act.show(loop!) : () => act.start(loop!));
    right.append(e);
  }
  row.append(el('div', 'rq-icon fair-icon'), text, right);
  return row;
}
