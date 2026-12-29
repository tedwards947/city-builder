// What the big events' sounds (marathonSounds.ts, gamesSounds.ts) need from SoundEffects, and what they share.
//
// Both only read the world and the drawing, four times a second and only while the effects can be heard, and return at
// once with no such event on. Their one-off sounds play only with the place on screen and drawn close enough to see what
// makes them, softer from further out. Their loops fade with zoom and with distance from the middle of the screen, and
// stop while the game is paused or the tab is hidden.

import type { World } from '../sim/World';
import type { LoopName, SfxName } from './sfx/sounds';

export interface Place { tx: number; ty: number }
export interface EventEar {
  /** Real time, ms. */
  now: number;
  /** 0 paused, else 1 to 3. */
  speed: number;
  /** Drawn tile size, px. */
  tile: number;
  onScreen(at: Place): boolean;
  /** 1 in the middle of the screen, falling to 0 past its edge. */
  nearness(at: Place): number;
  play(name: SfxName, opts: { at?: Place; gain?: number; arg?: number; delay?: number }): boolean;
}
/** How loud each loop should be now, 0–1; one left out is silent. */
export type EventLoops = Partial<Record<LoopName, number>>;
export const QUIET: EventLoops = {};
/** One big event's sounds. */
export interface BigEventSounds {
  /** Another city: forget what was played. */
  reset(): void;
  /** Session `k` begins (`bigEventSession`). */
  sessionStarts(world: World, k: number, ear: EventEar): void;
  /** Four times a second while this event is the city's. `sec`: the clock its people are drawn by. */
  listen(world: World, ear: EventEar, sec: number): EventLoops;
}

/** How close the view is, 0 (people too small to draw) to 1. */
export const closeness = (tile: number): number => { const k = Math.max(0, Math.min(1, (tile - 12) / 24)); return k * k * (3 - 2 * k); };
/** A one-off's level at this tile size: never less than about half, so what is seen is heard. */
export const oneOffGain = (tile: number): number => 0.45 + 0.55 * closeness(tile);
/** The middle of some map tiles. */
export function middle(world: World, tiles: readonly number[]): Place {
  const W = world.grid.width;
  let x = 0, y = 0;
  for (const i of tiles) { x += i % W; y += Math.floor(i / W); }
  return { tx: x / tiles.length, ty: y / tiles.length };
}
/** The result tune's argument: 0 called off, 1 bronze, 2 silver, 3 gold. */
export const medalRank = (medal: string | null): number => (medal === 'gold' ? 3 : medal === 'silver' ? 2 : medal === 'bronze' ? 1 : 0);
/** Seconds the music ducks under the result tune, by its argument. */
export const MEDAL_DUCK = [2.1, 1.3, 1.8, 3.7] as const;
