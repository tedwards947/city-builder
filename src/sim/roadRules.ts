// What a road class MEANS, by intent, so a new class (a freeway, FREEWAY_DESIGN.md) is decided in one place
// instead of at every `=== ROAD_HIGHWAY` in the code. Today the highway is the only limited-access class.
// Code that truly means "a highway, specifically" (outside connections, its art, what the build tool lays)
// keeps comparing to ROAD_HIGHWAY.

import { ROAD_HIGHWAY, ROAD_NONE } from './constants';

/**
 * A limited-access road: zones get no frontage from it, homes it passes by it can be cut off, and trips
 * start or end on it only at an outside connection.
 */
export function isLimitedAccess(rc: number): boolean {
  return rc === ROAD_HIGHWAY;
}

/**
 * A road a building can be entered from, one with frontage: a street or avenue. (Nothing at all, or a
 * limited-access road, is not.)
 */
export function isAccessRoad(rc: number): boolean {
  return rc !== ROAD_NONE && !isLimitedAccess(rc);
}
