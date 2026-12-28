// The big events' UI: import this, not registry.ts, so that every event is registered. A new event is a file beside
// fair.ts and one import line here.

import './fair';
import './marathon';
import './games';
import type { World } from '../../sim/World';
import type { CityEvents } from '../../sim/EventBus';
import type { FairStats } from '../fairStats';
import type { ResultCardSpec } from '../ResultCard';
import { eventUi, eventUis, type EventHost } from './registry';

export * from './registry';

export function eventResult(world: World, p: CityEvents['bigEventEnded']): ResultCardSpec | null {
  return eventUi(p.kind)?.result(world, p) ?? null;
}

/** The live numbers of the event being prepared or run, or null. */
export function eventStats(world: World): FairStats | null {
  return eventUi(world.bigEvent?.kind)?.stats(world) ?? null;
}

export const anyEventCardShown = (world: World): boolean => eventUis().some((u) => u.cardShown(world));

export const eventCardsSig = (world: World): string => eventUis().map((u) => u.cardSig(world)).join('#');

/** The quest log's event cards, or null with none to show. */
export function eventCards(world: World, host: EventHost): HTMLElement | null {
  const cards = eventUis().map((u) => u.card(world, host)).filter((c) => c !== null);
  if (cards.length < 2) return cards[0] ?? null;
  const all = document.createElement('div');
  all.append(...cards);
  return all;
}
