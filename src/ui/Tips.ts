// Three tips of the first real city (TUTORIAL_DESIGN.md), each said once, when the thing first happens: a
// resident's request, a charge of political capital, a jammed street. And two for later: the city can bid for the
// county fair, and later the marathon, which are otherwise only found in the Requests panel. Never in a tutorial city
// (the practice town is one).

import { ROAD_STREET } from '../sim/constants';
import type { BigEventKind } from '../sim/bigEvents';
import { eventUis } from './events';
import type { World } from '../sim/World';

export type TipId = 'request' | 'charge' | 'jam' | BigEventKind;
export const TIP_KEY = 'concretta.tip.';

/** Congestion (0–255) the inspect panel calls jammed. */
const JAMMED = 140;
const CHECK_MS = 2000;
/** An event's tip waits this long after another's, so two never show together. */
export const EVENT_TIPS_APART_MS = 60_000;

export class Tips {
  private world: World | null = null;
  private lastCheck = -Infinity;
  private eventTipAt = -Infinity;
  private readonly said = new Set<TipId>();
  private readonly storage: Storage | null;
  private readonly show: (id: TipId) => void;
  private readonly allowed: () => boolean;
  // The event bus hands listeners an untyped payload.
  private readonly onRequest = (): void => { this.tell('request'); };
  /* eslint-disable-next-line @typescript-eslint/no-explicit-any */
  private readonly onAction = (e: any): void => { if ((e as { delta: number; undo?: boolean }).delta < 0 && !(e as { undo?: boolean }).undo) this.tell('charge'); };

  /** `allowed`: whether the city on screen is one the player is playing (not behind the title). */
  constructor(storage: Storage | null, show: (id: TipId) => void, allowed: () => boolean) {
    this.storage = storage;
    this.show = show;
    this.allowed = allowed;
  }

  /** Listen to this world (call again after New city or Load). */
  setWorld(world: World): void {
    this.world?.events.off('requestOpened', this.onRequest);
    this.world?.events.off('pcAction', this.onAction);
    this.world = world;
    world.events.on('requestOpened', this.onRequest);
    world.events.on('pcAction', this.onAction);
    this.lastCheck = -Infinity;
  }

  /** Call every frame: a jam and a city big enough for the fair have no event of their own. */
  update(now: number): void {
    if (now - this.lastCheck < CHECK_MS || !this.world) return;
    this.lastCheck = now;
    // The big events' (ui/events), one at a time: a big city's first load hears of the fair, then a minute on of the marathon.
    for (const { kind, tip } of eventUis()) {
      if (!tip.due(this.world)) continue;
      if (tip.known(this.world)) this.note(kind);
      else if (tip.free(this.world) && now - this.eventTipAt >= EVENT_TIPS_APART_MS && this.tell(kind)) this.eventTipAt = now;
    }
    if (this.told('jam')) return;
    const { roads, roadCount } = this.world.index, { congestion, roadClass } = this.world.layers;
    for (let k = 0; k < roadCount; k++) // Streets only: "build an avenue" is no answer to a jammed highway.
      if (roadClass[roads[k]] === ROAD_STREET && congestion[roads[k]] >= JAMMED) { this.tell('jam'); return; }
  }

  private told(id: TipId): boolean {
    if (this.said.has(id)) return true;
    try { return this.storage?.getItem(TIP_KEY + id) === '1'; } catch { return false; }
  }

  /** Says it once; whether it was said now. */
  private tell(id: TipId): boolean {
    if (!this.world || this.world.tutorial || !this.allowed() || this.told(id)) return false;
    this.note(id);
    this.show(id);
    return true;
  }

  /** From now on it counts as said (here at least: a private window's storage may refuse). */
  private note(id: TipId): void {
    this.said.add(id);
    try { this.storage?.setItem(TIP_KEY + id, '1'); } catch { /* private window: it may be said again on the next visit */ }
  }
}
