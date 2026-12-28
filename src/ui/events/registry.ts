// The big events' UI, by kind (sim/bigEvents.ts holds their rules). Each event registers ONE EventUi (ui/events/<kind>.ts,
// listed in ui/events/index.ts); the quest log, the toasts, the result card, the Inspect pane, the tips and main.ts go
// through what is registered and never ask which event it is. sim/ does not import this.

import type { World } from '../../sim/World';
import type { CityEvents } from '../../sim/EventBus';
import type { BigEventKind, Medal } from '../../sim/bigEvents';
import type { FairStats } from '../fairStats';
import type { ResultCardSpec } from '../ResultCard';
import type { TranslationSchema } from '../../i18n/types';
import type { Tool } from '../../input/InputController';

/** What a card's buttons may do to the game (main.ts). */
export interface EventHost {
  bid(kind: BigEventKind, choice?: unknown): void;
  /** Start an event that is ready. */
  start(): void;
  /** Close the quest log and pick up the tool that places a venue. */
  place(tool: Tool): void;
  /** Draw a route on the map. */
  draw(): void;
  /** Change the city from a card: `apply` runs between ticks. */
  change(apply: () => void): void;
  /** Look at tile (x, y). */
  show(x: number, y: number): void;
}

export interface EventToast {
  title: string;
  message: string;
  type: 'info' | 'warning';
  /** Medals named in the words, to colour them. */
  medals?: Medal[];
}

export interface EventUi {
  kind: BigEventKind;

  // The quest log.
  cardShown(world: World): boolean;
  /** Changes whenever the card would draw differently; '' with no card. */
  cardSig(world: World): string;
  card(world: World, host: EventHost): HTMLElement | null;
  /** What another event's one line says while this one is under way: "Waiting for the fair to end." */
  holdsOthers(): string;

  /** The result card, or null for none (called off: the `off` toast says why). */
  result(world: World, ended: CityEvents['bigEventEnded']): ResultCardSpec | null;

  toasts: {
    /** `days`: until the deadline. */
    bid(days: number): EventToast;
    start(): EventToast;
    /** Started while a stadium game is on: the start waits for it. */
    waiting(): EventToast;
    /** A day or wave began or was judged; null to say nothing. */
    session(world: World | null, p: CityEvents['bigEventSession']): EventToast | null;
    /** Called off. */
    off(): EventToast;
  };
  /** Something about to go wrong that a player with the card closed should hear of: said once per `key`. */
  warning?(world: World): { key: string; toast: EventToast } | null;
  /** The i18n key that says why a tile cannot be changed while this event holds it. */
  heldKey: `ui.toast.${keyof TranslationSchema['ui']['toast'] & string}`;

  /** The live numbers (the pin on the map and the Inspect pane), or null with none being prepared or run. */
  stats(world: World): FairStats | null;
  /** The pin's place: over the venue, or at the start/finish arch. */
  pin: 'venue' | 'arch';
  /** For the Inspect pane on tile i: whether the live numbers belong there, and any line of the event's own. */
  inspect?(world: World, i: number, building: number): { live: boolean; note?: string };
  /** A line under a tile's land value. */
  landValueLine?(world: World, tx: number, ty: number): string | null;
  /** A line in the political capital tooltip. */
  pcLine?(world: World): string | null;

  /** The tip that says the city can hold one (ui/Tips.ts), said once. */
  tip: {
    title(): string;
    text(): string;
    /** The city is big enough to hear of it. */
    due(world: World): boolean;
    /** It has found the event already: nothing to say, ever. */
    known(world: World): boolean;
    /** Nothing under way blocks the offer now. */
    free(world: World): boolean;
  };
}

const registered = new Map<string, EventUi>();

export function registerEventUi(ui: EventUi): void {
  if (registered.has(ui.kind)) throw new Error(`Event UI registered twice: ${ui.kind}`);
  registered.set(ui.kind, ui);
}
export function eventUi(kind: string | undefined): EventUi | undefined { return kind === undefined ? undefined : registered.get(kind); }
/** In the order registered, which is the order the quest log shows their cards. */
export function eventUis(): EventUi[] { return [...registered.values()]; }
/** Why a tile cannot be changed: the event under way's own words, else the stadium game's. */
export function heldKeyFor(kind: string | undefined): EventUi['heldKey'] { return eventUi(kind)?.heldKey ?? 'ui.toast.eventOn'; }
