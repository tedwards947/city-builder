// The big events' venue caches (sim/bigEvents.ts) keep one entry per venue: two events, or one event with several
// venues, asked about in turn each keep their answer until the layout changes.

import { describe, it, expect } from 'vitest';
import { ROAD_AVENUE, BUILDING_FAIRGROUND, BUILDING_PARK } from '../sim/constants';
import { bigEventVenue, venueRing, venueOfKinds, ringOfKinds, type BigEventDef } from '../sim/bigEvents';
import { FAIR_DEF } from '../sim/countyFair';
import { landWorld } from './pcTestWorld';

describe('venue caches, one entry per venue', () => {
  const OTHER: BigEventDef = { ...FAIR_DEF, venueKinds: [BUILDING_PARK], jamRing: 3 };

  function town() {
    const w = landWorld(64);
    for (let x = 4; x <= 60; x++) w.setRoad(x, 30, ROAD_AVENUE);
    expect(w.placeBuilding(10, 24, BUILDING_FAIRGROUND)).toBe(true);
    expect(w.placeBuilding(40, 29, BUILDING_PARK)).toBe(true);
    return w;
  }

  it('two venues asked about in turn are each worked out once', () => {
    const w = town();
    const seen = w.buildingAccessRoads.bind(w);
    let calls = 0;
    w.buildingAccessRoads = (x: number, y: number) => { calls++; return seen(x, y); };
    const a = bigEventVenue(w, FAIR_DEF), b = bigEventVenue(w, OTHER);
    const ra = venueRing(w, FAIR_DEF), rb = venueRing(w, OTHER);
    expect(a.venue!.kind).toBe(BUILDING_FAIRGROUND);
    expect(b.venue!.kind).toBe(BUILDING_PARK);
    expect(a.roads.length).toBeGreaterThan(0);
    expect(rb.length).toBeGreaterThan(0);
    expect(ra).not.toEqual(rb);
    const after = calls;
    for (let k = 0; k < 20; k++) {
      expect(bigEventVenue(w, FAIR_DEF)).toBe(a);
      expect(bigEventVenue(w, OTHER)).toBe(b);
      expect(venueRing(w, FAIR_DEF)).toBe(ra);
      expect(venueRing(w, OTHER)).toBe(rb);
    }
    expect(calls).toBe(after);
    expect(after).toBe(2);
  });

  it('a layout change renews every venue, and by kinds is the same answer as by event', () => {
    const w = town();
    const a = bigEventVenue(w, FAIR_DEF), rb = venueRing(w, OTHER);
    expect(venueOfKinds(w, [BUILDING_FAIRGROUND])).toBe(a);
    expect(ringOfKinds(w, [BUILDING_PARK], 3)).toBe(rb);
    expect(ringOfKinds(w, [BUILDING_PARK], 5).length).toBeGreaterThan(rb.length);   // another reach is another entry
    expect(ringOfKinds(w, [BUILDING_PARK], 3)).toBe(rb);
    w.setRoad(38, 28, ROAD_AVENUE);   // not at the park's side: a road there would be a gate, left out of the ring
    expect(bigEventVenue(w, FAIR_DEF)).not.toBe(a);
    expect(venueRing(w, OTHER)).not.toBe(rb);
    expect(venueRing(w, OTHER).length).toBe(rb.length + 1);
  });
});
