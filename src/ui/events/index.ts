// The big events' UI: import this, not registry.ts, so that every event is registered. A new event is a file beside
// fair.ts and one import line here.

import './fair';
import './marathon';
import './games';
import type { World } from '../../sim/World';
import type { CityEvents } from '../../sim/EventBus';
import type { FairStats } from '../fairStats';
import type { ResultCardSpec } from '../ResultCard';
import { eventUi, eventUis, type EventHost, type EventUi } from './registry';
import type { EventToast } from './registry';

export * from './registry';

export function eventResult(world: World, p: CityEvents['bigEventEnded']): ResultCardSpec | null {
  return eventUi(p.kind)?.result(world, p) ?? null;
}

/** The live numbers of the event being prepared or run, or null. */
export function eventStats(world: World): FairStats | null {
  return eventUi(world.bigEvent?.kind)?.stats(world) ?? null;
}

export const anyEventCardShown = (world: World): boolean => eventUis().some((u) => u.cardShown(world));

/** The event being prepared or run, whose card goes first; undefined with none (a finished one holds nothing). */
const underWay = (world: World): EventUi | undefined => (world.bigEvent && world.bigEvent.phase !== 'done' ? eventUi(world.bigEvent.kind) : undefined);

export function eventCardsSig(world: World): string {
  const on = underWay(world);
  if (!on) return eventUis().map((u) => u.cardSig(world)).join('#');
  // The others say one fixed line each: only which of them show can change.
  return `${on.kind}:${on.cardSig(world)}#${eventUis().filter((u) => u !== on && u.cardShown(world)).map((u) => u.kind).join(',')}`;
}

/** The event under way's warning, the first time it is due; null otherwise. What was said is saved with the event, so a load doesn't say it again. */
export function eventWarning(world: World): EventToast | null {
  const due = underWay(world)?.warning?.(world);
  const e = world.bigEvent;
  if (!due || !e || e.warned === due.key) return null;
  e.warned = due.key;
  return due.toast;
}

/** Another event's offer while `on` is under way: its name and why it waits. */
function waitingLine(ui: EventUi, on: EventUi): HTMLElement {
  const row = document.createElement('div'), text = document.createElement('small'), name = document.createElement('b');
  row.className = 'rq-row fair-card event-waiting';
  name.textContent = ui.tip.title() + ': ';
  text.append(name, on.holdsOthers());
  row.append(text);
  return row;
}

/** The quest log's event cards, or null with none to show: the one under way first, the rest a line each. */
export function eventCards(world: World, host: EventHost): HTMLElement | null {
  const on = underWay(world);
  const cards = on
    ? [on.card(world, host), ...eventUis().filter((u) => u !== on && u.cardShown(world)).map((u) => waitingLine(u, on))].filter((c) => c !== null)
    : eventUis().map((u) => u.card(world, host)).filter((c) => c !== null);
  if (cards.length < 2) return cards[0] ?? null;
  const all = document.createElement('div');
  all.append(...cards);
  return all;
}
