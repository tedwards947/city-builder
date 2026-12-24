// The tutorial's shape (TUTORIAL_DESIGN.md), shared by the step list
// (steps.ts, ENGINE) and the card, pulse and map ghost (ui/TutorialCard.ts,
// GRAPHICS). A step is met by the state of the city, never by one exact click.

import type { World } from '../sim/World';

/** What the UI has seen the player do, for steps the city's state cannot show. Flags only ever turn on. */
export interface TutorialUi {
  panned: boolean;
  zoomed: boolean;
  /** Clicked with Inspect on a home tile (zone R, developed or not). */
  inspectedHome: boolean;
  /** The home tile last clicked with Inspect (a tile index), or -1. */
  inspectedTile: number;
  /** The budget panel has been looked at: opened and then closed, or left open for a few seconds. */
  budgetOpened: boolean;
  overlayOn: boolean;
  /** The last card's button was pressed. */
  cardClosed: boolean;
  /** The ids of the `next` steps whose Next button has been pressed. */
  acked: Set<string>;
  /** Any tool has been picked. */
  toolPicked: boolean;
  /** The game is paused right now. The one flag that follows the game instead of only turning on. */
  paused: boolean;
}

export interface TutorialTarget {
  /** Tiles to ghost, e.g. the street to draw. */
  path?: [number, number][];
  /** A spot to outline, e.g. where the power plant could go. */
  area?: { x: number; y: number; w: number; h: number };
}

/** One counted goal of a step, for the card: "Shops 3 / 8". `key` names its label, ui.tutorial.progress.<key>. */
export interface TutorialProgress { key: string; n: number; of: number }

export interface TutorialStep {
  /** The card's copy is ui.tutorial.step.<id>, unless `copy` names another. */
  id: string;
  /** For a step whose wording depends on the city: the copy to show, ui.tutorial.step.<copy(world)>. */
  copy?(world: World): string;
  /** Toolbar item keys to pulse (ui/Toolbar.ts), plus 'speed' and 'demand'. A function if they depend on the city. */
  point?: string[] | ((world: World) => string[]);
  /** Where on the map to point, if anywhere (from Focus markers on the tutorial map). */
  target?(world: World): TutorialTarget | null;
  /** Called each time the step becomes current, and once after a load. Idempotent. */
  enter?(world: World, ui: TutorialUi): void;
  /** Values for the copy's {placeholders}. */
  vars?(world: World): Record<string, string | number>;
  /** Extra lines under the copy that depend on the city (ui.tutorial.note.<key> each), kept up to date. */
  notes?(world: World, ui?: TutorialUi): string[];
  /** How far along the step's counted goals are, if it has any. The card shows them and keeps them up to date. */
  progress?(world: World): TutorialProgress[];
  done(world: World, ui: TutorialUi): boolean;
  /** The card shows a Next button, which adds the step's id to `ui.acked`: the step waits on that, not on the city. */
  next?: boolean;
  /** The last card: "Start my city" and "Keep practising". */
  end?: boolean;
  /** Toolbar item keys this step introduces: bright from this step on (steps.ts brightKeys). */
  bright?: string[];
}

/** `world.tutorial` while a tutorial is running (absent otherwise). */
export interface TutorialState {
  step: number;
  /** Which step list (steps.ts stepsOf): 2 = the practice town of the 2026-12-24 design. Missing = the first tutorial. The practice town has its own save slot (persistence/practice.ts). */
  v?: number;
  /** The practice town's fire drill: the tile set alight, while the drill is on. A burning tile is held alight until a station covers it. */
  fire?: number;
  /** The drill lit a fire in this town (it may be out by now): the next card says "The fire is out" only then. */
  drilled?: boolean;
  /** Set when the tutorial is finished and the city kept: the tick its rules end at (tutorial/rules.ts). No card then. */
  graceUntil?: number;
  /** The service the services step asks for (tutorial/steps.ts SERVICES id), fixed when the step is first reached. */
  service?: string;
  /** That service was chosen for the home the player had just inspected (the card then says "This home…"). */
  forHome?: boolean;
}
