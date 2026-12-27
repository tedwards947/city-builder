// What must not outlive the city on screen. startGame calls cityChanged() once, before it swaps the city, so a new or
// loaded city starts with nothing left over and startGame need not know what there is to stop.
//
//   A mode the player is in (drawing a route, a preview): defineMode(). Its on/off flag lives in here, so a mode
//   cannot be written without saying how it stops.
//   Anything else remembered about the city in play: onCityChange().
//
// State that stores its own world and checks it (InputController's aim and Auto road start) needs neither.

export interface Mode {
  readonly on: boolean;
  start(): void;
  /** Leave the mode; nothing happens if it is not on. */
  stop(): void;
}

const forgets: (() => void)[] = [];

export function onCityChange(forget: () => void): void { forgets.push(forget); }

export function defineMode({ stop }: { stop: () => void }): Mode {
  let on = false;
  const mode: Mode = {
    get on() { return on; },
    start: () => { on = true; },
    stop: () => {
      if (!on) return;
      on = false;
      stop();
    },
  };
  onCityChange(mode.stop);
  return mode;
}

/** The city on screen is about to be replaced (or the first one set up). */
export function cityChanged(): void {
  for (const forget of forgets) forget();
}
