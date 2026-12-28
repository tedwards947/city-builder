// The speed the player is running at, for words that give real time ("12 s left"). main.ts sets it; 1x until then.

const TICKS_PER_SECOND = 2;   // at 1×

let speed: () => number = () => 1;
export function setGameSpeed(f: () => number): void { speed = f; }

export const gamePaused = (): boolean => speed() === 0;

/** Real seconds `ticks` of game time take at the current speed, rounded up. Paused counts as 1x. */
export const realSeconds = (ticks: number): number => Math.max(0, Math.ceil(ticks / (TICKS_PER_SECOND * Math.max(1, speed()))));
