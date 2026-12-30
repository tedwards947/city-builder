// The car cruise as the renderer sees it: what the sim says (sim/cruise.ts), or a hand-made one while the art is being looked at.
// Nothing sets a hand-made one in the game itself.

import { cruiseShow, type CruiseShow } from '../sim/cruise';
import type { World } from '../sim/World';
import { cruiseDay, type CruiseDay } from './clay/cruiseArt';
import { layCourse, type Course } from './clay/marathonCourse';
import { drawnRoadAt } from './drawnRoads';
import { noteSettling } from './frameReport';

let handMade: CruiseShow | null = null;
/** For looking at the art (dev scripts): shows this cruise on any city; null: none. */
export function showCruise(view: CruiseShow | null): void { handMade = view; }

/** Seconds it takes to come and to go. */
const FADE = 1.5;
const now = { view: null as CruiseShow | null, world: null as World | null, edits: -1, course: null as Course | null, shown: 0, at: -1 };

/** The cruise to draw this frame (`ms`: the frame's time, `sec`: the game clock; `dpr`: asked only when one shows), or null. It fades in and out. */
export function cruiseToDraw(world: World, ms: number, sec: number, moving: boolean, tile: number, dpr: () => number): CruiseDay | null {
  const view = handMade ?? cruiseShow(world), g = world.grid;
  if (now.world !== world) Object.assign(now, { view: null, world, course: null, shown: 0 });
  const dt = now.at < 0 ? 0 : Math.max(0, Math.min(250, ms - now.at)) / 1000;
  now.at = ms;
  if (view && (view !== now.view || now.edits !== g.edits)) {
    now.view = view; now.edits = g.edits;
    now.course = view.tiles.length < 4 ? null : layCourse(view.tiles, g.width, (x, y) => (x < 0 || y < 0 || x >= g.width || y >= g.height ? 0 : drawnRoadAt(world, x, y)));
  }
  now.shown = Math.max(0, Math.min(1, now.shown + (view ? dt : -dt) / FADE));
  if (!view && now.shown === 0) now.view = now.course = null;
  // Part faded: draw again even with the game paused and the loop off screen, or it would stay so.
  if (now.shown > 0 && now.shown < 1) noteSettling();
  return now.course && now.view && (now.shown > 0 || view) ? cruiseDay(now.course, now.view.crowd, now.shown, sec, moving, tile, dpr()) : null;
}
