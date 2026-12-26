// The marathon as the renderer sees it: what the sim says (sim/marathon.ts), or a hand-made one while the art is being
// looked at. Nothing sets a hand-made one in the game itself.

import type { World } from '../sim/World';
import { marathonView as simView } from '../sim/marathon';
import { t } from '../i18n';
import { drawnRoadAt } from './drawnRoads';
import { layCourse, type Course, type Finish, type MarathonView } from './clay/marathonCourse';

let handMade: MarathonView | null = null;
/** For looking at the art (dev scripts): shows this marathon on any city; null: none. */
export function showMarathon(view: MarathonView | null): void { handMade = view; }

/** The marathon to draw on this city, or null: the sim's view (sim/marathon.ts gives this shape), its route names worded. */
export function marathonView(world: World): MarathonView | null {
  if (handMade) return handMade;
  const v = simView(world);
  return v && { ...v, routes: v.routes.map((r) => ({ ...r, name: r.name && t('ui.marathon.size.' + r.name) })) };
}

let laid: { route: readonly number[]; edits: number; finish: Finish | undefined; course: Course } | null = null;
/**
 * The course of the marathon's one route, laid again only when the route, the finish or the roads change. While the
 * finish is being dragged the course stays as it was, with the arch and its crowd where they were.
 */
export function marathonCourse(world: World, view: MarathonView): Course | null {
  const route = view.routes[0]?.tiles;
  if (!route || route.length < 4) return null;
  const same = laid?.route === route, finish = same && view.finish?.moving ? laid!.finish : view.finish;
  if (!laid || !same || laid.edits !== world.grid.edits || laid.finish !== finish) {
    const g = world.grid;
    laid = { route, edits: g.edits, finish, course: layCourse(route, g.width, (x, y) => (x < 0 || y < 0 || x >= g.width || y >= g.height ? 0 : drawnRoadAt(world, x, y)), finish) };
  }
  return laid.course;
}
