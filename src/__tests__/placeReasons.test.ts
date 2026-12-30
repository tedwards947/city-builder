// Why a place has its name (sim/placeReasons.ts): one test a reason, each with only that thing standing.
import { describe, it, expect } from 'vitest';
import { World } from '../sim/World';
import { NEAR, placeReasons, type PlaceReason } from '../sim/placeReasons';
import type { Feel } from '../sim/people';
import { BALANCE } from '../data/balance';
import { tileInfoHtml } from '../ui/TileInfoPanel';
import {
  BUILDING_BEACH_PARK, BUILDING_BIG_PARK, BUILDING_MUSEUM, BUILDING_STATION, BUILDING_UNIVERSITY, TERRAIN_GRASS, TERRAIN_WATER,
  ZONE_C, ZONE_I, ZONE_R,
} from '../sim/constants';

const AT = 40;
function grass(): World {
  const w = new World(96, 96, 3);
  w.layers.terrain.fill(TERRAIN_GRASS); w.layers.vegetation.fill(0); w.layers.building.fill(0);
  return w;
}
/** A block of developed lots with its top left corner at (x0, y0). */
function lots(w: World, x0: number, y0: number, wide: number, high: number, zone: number, level = 2, value = 80): void {
  for (let y = y0; y < y0 + high; y++) for (let x = x0; x < x0 + wide; x++) {
    w.setZone(x, y, zone);
    const i = w.grid.idx(x, y);
    w.layers.devLevel[i] = level; w.layers.landValue[i] = value;
  }
  w.invalidateIndex();
}
const why = (w: World, feel: Feel): PlaceReason[] => placeReasons(w, AT, AT, feel);
/** A home at the spot among others, with the rest of the city's homes dearer or cheaper than it. */
function ranked(here: number, rest: number, other = rest): World {
  const w = grass();
  lots(w, AT - 1, AT - 1, 3, 3, ZONE_R, 2, here);
  lots(w, 4, 4, 20, 5, ZONE_R, 2, rest);
  lots(w, 4, 10, 20, 5, ZONE_R, 2, other);
  return w;
}

describe('why a place has its name', () => {
  it('names nothing where nothing is there', () => {
    const w = grass();
    for (const f of ['nightlife', 'hipster', 'gentrified', 'bougie', 'college', 'tourist', 'suburb', 'industrial', 'everyday'] as const) expect(why(w, f), f).toEqual([]);
  });

  it('lots of shops', () => {
    const w = grass();
    lots(w, AT - 2, AT - 2, 5, 5, ZONE_C);
    expect(why(w, 'nightlife')).toEqual(['shops']);
    lots(w, AT - 7, AT + 3, 15, 5, ZONE_R);
    lots(w, AT - 7, AT - 7, 15, 5, ZONE_R);                       // six homes to each shop: not lots of shops
    expect(why(w, 'nightlife')).toEqual([]);
  });

  it('towers, and only the first two reasons', () => {
    const w = grass();
    lots(w, AT - 2, AT - 2, 4, 4, ZONE_R, 4);
    expect(why(w, 'nightlife')).toEqual(['towers']);
    lots(w, AT - 2, AT + 3, 5, 3, ZONE_C);
    w.placeBuilding(AT + 3, AT, BUILDING_STATION);
    expect(why(w, 'nightlife')).toEqual(['shops', 'towers']);     // the station makes three: left out
  });

  it('downtown towers', () => {
    const w = grass();
    lots(w, AT + 4, AT - 2, 4, 4, ZONE_C, 4);
    expect(why(w, 'gentrified')).toEqual(['downtown']);
  });

  it('a station, as far as its pull reaches', () => {
    const w = grass();
    w.placeBuilding(AT + NEAR.station, AT, BUILDING_STATION);
    expect(why(w, 'hipster')).toEqual(['station']);
    const far = grass();
    far.placeBuilding(AT + NEAR.station + 1, AT, BUILDING_STATION);
    expect(why(far, 'hipster')).toEqual([]);
  });

  it('a university', () => {
    const w = grass();
    w.placeBuilding(AT + 12, AT, BUILDING_UNIVERSITY);
    expect(why(w, 'college')).toEqual(['university']);
    expect(why(w, 'nightlife')).toEqual(['university']);
  });

  it('a university within reach, for a college town that is not next door', () => {
    const w = grass();
    w.placeBuilding(AT + NEAR.university + 8, AT, BUILDING_UNIVERSITY);
    expect(why(w, 'college')).toEqual(['universityReach']);
    expect(why(w, 'nightlife')).toEqual([]);
    const far = grass();
    far.placeBuilding(AT + NEAR.universityReach + 1, AT, BUILDING_UNIVERSITY);
    expect(why(far, 'college')).toEqual([]);
  });

  it('the suburb numbers in Details are for ?debug=true alone', () => {
    const w = grass();
    lots(w, AT - 1, AT - 1, 3, 3, ZONE_R);
    const was = BALANCE.suburbs.enabled;
    Object.assign(BALANCE.suburbs, { enabled: true });
    try {
      expect(tileInfoHtml(w, AT, AT, false, true)).toContain('of the land nearby open');
      expect(tileInfoHtml(w, AT, AT, false, false)).not.toMatch(/suburb|of the land nearby/i);
    } finally { Object.assign(BALANCE.suburbs, { enabled: was }); }
  });

  it('factories nearby, and mostly factories', () => {
    const w = grass();
    lots(w, AT + 5, AT, 2, 2, ZONE_I);
    expect(why(w, 'hipster')).toEqual(['factories']);
    expect(why(w, 'industrial')).toEqual([]);                    // none on this spot
    lots(w, AT, AT, 4, 3, ZONE_I);
    expect(why(w, 'industrial')).toEqual(['mostlyFactories']);
  });

  it('affordable, pricey and the priciest land, against the rest of the city', () => {
    expect(why(ranked(30, 150, 190), 'hipster')).toEqual(['affordable']);
    expect(why(ranked(200, 60, 20), 'gentrified')).toEqual(['pricey']);
    expect(why(ranked(200, 60, 20), 'bougie')).toEqual(['priciest']);
    expect(why(ranked(80, 82), 'hipster')).toEqual([]);          // land that hardly differs says nothing
    expect(why(ranked(80, 82), 'bougie')).toEqual([]);
  });

  it('the water, and a big park', () => {
    const w = grass();
    w.layers.terrain[w.grid.idx(AT + 6, AT)] = TERRAIN_WATER;
    expect(why(w, 'bougie')).toEqual(['water']);
    w.placeBuilding(AT - 4, AT, BUILDING_BIG_PARK);
    expect(why(w, 'bougie')).toEqual(['water', 'park']);
  });

  it('a landmark or venue, and a beach', () => {
    const w = grass();
    w.placeBuilding(AT + 5, AT, BUILDING_MUSEUM);
    expect(why(w, 'tourist')).toEqual(['landmark']);
    lots(w, AT - 1, AT - 1, 3, 3, ZONE_C);
    expect(why(w, 'tourist')).toEqual(['shops', 'landmark']);
    const b = grass();
    b.layers.building[b.grid.idx(AT, AT + 5)] = BUILDING_BEACH_PARK;
    expect(why(b, 'tourist')).toEqual(['beach']);
  });

  it('the water draws visitors only with shops by it', () => {
    const w = grass();
    w.layers.terrain[w.grid.idx(AT + 5, AT)] = TERRAIN_WATER;
    expect(why(w, 'tourist')).toEqual([]);
    lots(w, AT - 1, AT - 1, 3, 3, ZONE_C);
    expect(why(w, 'tourist')).toEqual(['shops', 'water']);
  });

  it('houses with room around them', () => {
    const w = grass();
    lots(w, AT - 6, AT - 6, 14, 3, ZONE_R);
    lots(w, AT - 4, AT, 10, 2, ZONE_R);
    expect(why(w, 'suburb')).toEqual(['houses']);
    w.placeBuilding(AT + 2, AT + 3, BUILDING_STATION);            // a station pushes it upward
    expect(why(w, 'suburb')).toEqual([]);
  });
});
