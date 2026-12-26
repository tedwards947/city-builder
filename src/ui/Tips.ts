// Three tips of the first real city (TUTORIAL_DESIGN.md), each said once, when the thing first happens: a
// resident's request, a charge of political capital, a jammed street. And one for later: the city can bid for the
// county fair, which is otherwise only found in the Requests panel. Never in a tutorial city.

import { ROAD_STREET } from '../sim/constants';
import { COUNTY_FAIR } from '../sim/countyFair';
import type { World } from '../sim/World';

export type TipId = 'request' | 'charge' | 'jam' | 'fair';
export const TIP_KEY = 'concretta.tip.';

/** Congestion (0–255) the inspect panel calls jammed. */
const JAMMED = 140;
const CHECK_MS = 2000;

export class Tips {
  private world: World | null = null;
  private lastCheck = -Infinity;
  private readonly said = new Set<TipId>();
  private readonly storage: Storage | null;
  private readonly show: (id: TipId) => void;
  private readonly allowed: () => boolean;
  // The event bus hands listeners an untyped payload.
  private readonly onRequest = (): void => this.tell('request');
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
    // The city's size, not its peak: a big city saved before the fair came hears of it too.
    if (this.world.stats.population >= COUNTY_FAIR.minPopulation) { if (this.world.bigEvent || this.world.bigEventLog.fair) this.note('fair'); else this.tell('fair'); }
    if (this.told('jam')) return;
    const { roads, roadCount } = this.world.index, { congestion, roadClass } = this.world.layers;
    for (let k = 0; k < roadCount; k++) // Streets only: "build an avenue" is no answer to a jammed highway.
      if (roadClass[roads[k]] === ROAD_STREET && congestion[roads[k]] >= JAMMED) { this.tell('jam'); return; }
  }

  private told(id: TipId): boolean {
    if (this.said.has(id)) return true;
    try { return this.storage?.getItem(TIP_KEY + id) === '1'; } catch { return false; }
  }

  private tell(id: TipId): void {
    if (!this.world || this.world.tutorial || !this.allowed() || this.told(id)) return;
    this.note(id);
    this.show(id);
  }

  /** From now on it counts as said (here at least: a private window's storage may refuse). */
  private note(id: TipId): void {
    this.said.add(id);
    try { this.storage?.setItem(TIP_KEY + id, '1'); } catch { /* private window: it may be said again on the next visit */ }
  }
}
