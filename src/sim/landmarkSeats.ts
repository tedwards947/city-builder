// A residential landmark's seats at schools, hospitals, police and fire stations (the kinds with a capacity,
// BALANCE.service.capacity). A landmark is thousands of residents on one site, so it does not take one seat
// as a home does: it is one GROUP that takes seats where a home would, in the seating's own order (each
// building's road walk, nearest first), and at each building that reaches its footprint it takes whatever room
// is left, up to the residents still unseated. So it is split over the buildings around it, and competes with
// the homes nearby for the same seats (sim/serviceCapacity.ts seatHomes).
//
// ServiceSystem seats every kind with the groups and publishes the result here, once the whole seating is done;
// sim/landmarkCapacity.ts reads it (a need is met when every resident has a place, as a home's is when it is
// seated) and so does the per-resident running cost. Derived, never saved: until the first seating (a city
// just loaded, a test that runs no ServiceSystem) there is nothing here, and reach alone decides.

import type { World } from './World';

/** One landmark as a seating group: its anchor tile, its footprint tiles, and the residents who want a place. */
export interface SeatGroup { anchor: number; tiles: readonly number[]; residents: number }

/** The last seating: residents per landmark anchor, and per kind the residents seated per anchor. */
export interface LandmarkSeating { residents: Map<number, number>; seated: Map<number, Map<number, number>> }

const last = new WeakMap<World, LandmarkSeating>();

/** A seating to fill: the groups' residents, no seats yet. */
export function newLandmarkSeating(groups: readonly SeatGroup[]): LandmarkSeating {
  return { residents: new Map(groups.map((g) => [g.anchor, g.residents])), seated: new Map() };
}

/** Record one kind's result in `s`: `groupSeated[g]` residents of `groups[g]` have a place. */
export function recordLandmarkSeats(s: LandmarkSeating, kind: number, groups: readonly SeatGroup[], groupSeated: Float64Array): void {
  const byAnchor = new Map<number, number>();
  for (let g = 0; g < groups.length; g++) byAnchor.set(groups[g].anchor, groupSeated[g]);
  s.seated.set(kind, byAnchor);
}

/** Make `s` the city's seating (ServiceSystem, when its seating is done). */
export function publishLandmarkSeats(world: World, s: LandmarkSeating): void { last.set(world, s); }

/**
 * Residents of the landmark anchored at `anchor` with a place at a `kind` building, and its residents, from the
 * last seating. Null when there is no seating yet, the kind was not seated (it has no capacity: reach decides),
 * or the landmark had no residents in it.
 */
export function landmarkSeats(world: World, anchor: number, kind: number): { seated: number; residents: number } | null {
  const s = last.get(world);
  const byAnchor = s?.seated.get(kind);
  const residents = s?.residents.get(anchor) ?? 0;
  if (!s || !byAnchor || residents <= 0) return null;
  return { seated: Math.min(residents, byAnchor.get(anchor) ?? 0), residents };
}
