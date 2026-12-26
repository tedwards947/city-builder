// The marathon as the renderer sees it: what the sim says (ENGINE 3's marathon, when it is in), or a hand-made one while
// the art is being looked at. Nothing sets a hand-made one in the game itself.

import type { World } from '../sim/World';
import { drawnRoadAt } from './drawnRoads';
import { layCourse, type Course, type MarathonView } from './clay/marathonCourse';

let handMade: MarathonView | null = null;
/** For looking at the art (dev scripts): shows this marathon on any city; null: none. */
export function showMarathon(view: MarathonView | null): void { handMade = view; }

/** The marathon to draw on this city, or null. */
export function marathonView(_world: World): MarathonView | null { return handMade; }

let laid: { route: readonly number[]; edits: number; course: Course } | null = null;
/** The course of the marathon's one route, laid again only when the route or the roads change. */
export function marathonCourse(world: World, view: MarathonView): Course | null {
  const route = view.routes[0]?.tiles;
  if (!route || route.length < 4) return null;
  if (laid?.route !== route || laid.edits !== world.grid.edits) {
    const g = world.grid;
    laid = { route, edits: g.edits, course: layCourse(route, g.width, (x, y) => (x < 0 || y < 0 || x >= g.width || y >= g.height ? 0 : drawnRoadAt(world, x, y))) };
  }
  return laid.course;
}
