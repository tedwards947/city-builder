// Why a place has its feel, in words a player can act on: the one or two things really there that the rule
// (feelScores and lookSteps in sim/people.ts) counts. Read-only, for Inspect. It never says who lives there, and every
// reason is something a player can build or move. Where none clearly holds, the list is empty: the name stands alone.

import { PEOPLE } from '../data/people';
import type { Feel } from './people';
import { suburbAt } from './suburbs';
import type { World } from './World';
import {
  BUILDING_AQUATICS, BUILDING_ARENA, BUILDING_BEACH_PARK, BUILDING_BIG_PARK, BUILDING_DRIVE_IN, BUILDING_FAIRGROUND,
  BUILDING_GAMES_MONUMENT, BUILDING_LIDO, BUILDING_MID_PARK, BUILDING_MUSEUM, BUILDING_STADIUM, BUILDING_STADIUM_SMALL,
  BUILDING_STATION, BUILDING_STATION_ELEVATED, BUILDING_STATION_L, BUILDING_SUBWAY_CROSS, BUILDING_SUBWAY_STATION,
  BUILDING_UNIVERSITY, TERRAIN_WATER, ZONE_C, ZONE_I, ZONE_R,
} from './constants';

export type PlaceReason = 'shops' | 'towers' | 'downtown' | 'station' | 'university' | 'universityReach' | 'factories' | 'affordable' | 'pricey' | 'priciest'
  | 'water' | 'park' | 'landmark' | 'beach' | 'houses' | 'mostlyFactories';

const STATIONS = new Set([BUILDING_STATION, BUILDING_STATION_L, BUILDING_STATION_ELEVATED, BUILDING_SUBWAY_STATION, BUILDING_SUBWAY_CROSS]);
const BIG_PARKS = new Set([BUILDING_BIG_PARK, BUILDING_BEACH_PARK, BUILDING_MID_PARK, BUILDING_LIDO]);
const BEACHES = new Set([BUILDING_BEACH_PARK, BUILDING_LIDO]);
/** The same list as sim/people.ts SIGHTS: the landmarks (kinds 39–59) and the one-of-a-kind venues. */
const SIGHTS = new Set([...Array.from({ length: 21 }, (_, k) => 39 + k), BUILDING_MUSEUM, BUILDING_STADIUM, BUILDING_STADIUM_SMALL,
  BUILDING_FAIRGROUND, BUILDING_AQUATICS, BUILDING_ARENA, BUILDING_GAMES_MONUMENT, BUILDING_DRIVE_IN]);

/** "Near": within the distance at which the rule's pull has fallen to about a third (its `r`), in tiles. Students still
 *  live twice that far out and make it a college town, so there it is "within reach". */
export const NEAR = { station: 6, university: 22, universityReach: 44, factories: 7, water: 7, park: 5, sight: 11, beach: 8 } as const;

interface Land { rank: number }

export function placeReasons(world: World, tx: number, ty: number, feel: Feel): PlaceReason[] {
  const L = world.layers, W = world.grid.width, H = world.grid.height;
  const dev = (i: number, z: number): boolean => L.zone[i] === z && L.devLevel[i] > 0 && !L.abandoned[i];

  /** Is a tile that `is` one within `r` tiles, straight over anything? */
  const near = (r: number, is: (i: number) => boolean): boolean => {
    for (let y = Math.max(0, ty - r); y <= Math.min(H - 1, ty + r); y++) for (let x = Math.max(0, tx - r); x <= Math.min(W - 1, tx + r); x++) {
      if ((x - tx) ** 2 + (y - ty) ** 2 <= r * r && is(y * W + x)) return true;
    }
    return false;
  };
  const count = (r: number, is: (i: number) => boolean): number => {
    let n = 0;
    for (let y = Math.max(0, ty - r); y <= Math.min(H - 1, ty + r); y++) for (let x = Math.max(0, tx - r); x <= Math.min(W - 1, tx + r); x++) if (is(y * W + x)) n++;
    return n;
  };
  const building = (set: ReadonlySet<number>) => (i: number): boolean => set.has(L.building[i]);

  const shops = (): boolean => {
    const c = count(7, (i) => dev(i, ZONE_C));
    return c > 0 && c / (c + count(7, (i) => dev(i, ZONE_R))) >= 0.25;
  };
  // Eight tower tiles: two merged lots, so "towers" is never one block.
  const towers = (): boolean => count(6, (i) => L.devLevel[i] === 4 && L.zone[i] !== ZONE_I && !L.abandoned[i]) >= 8;
  const downtown = (): boolean => count(9, (i) => L.devLevel[i] === 4 && dev(i, ZONE_C)) >= 8;
  const station = (): boolean => near(NEAR.station, building(STATIONS));
  const university = (): boolean => near(NEAR.university, (i) => L.building[i] === BUILDING_UNIVERSITY);
  const factories = (): boolean => near(NEAR.factories, (i) => dev(i, ZONE_I));
  const water = (): boolean => near(NEAR.water, (i) => L.terrain[i] === TERRAIN_WATER);
  const park = (): boolean => near(NEAR.park, building(BIG_PARKS));
  const landmark = (): boolean => near(NEAR.sight, building(SIGHTS));
  const beach = (): boolean => near(NEAR.beach, building(BEACHES));

  // The patch the tile is in (4 × 4, as the feel is worked out), for what stands right there.
  const patch = (is: (i: number) => boolean): number => {
    let n = 0;
    for (let y = ty - ty % 4; y < Math.min(H, ty - ty % 4 + 4); y++) for (let x = tx - tx % 4; x < Math.min(W, tx - tx % 4 + 4); x++) if (is(y * W + x)) n++;
    return n;
  };
  const developed = (i: number): boolean => L.zone[i] !== 0 && L.devLevel[i] > 0 && !L.abandoned[i];

  let land: Land | null | undefined;
  /** Where the homes round here stand among the city's, cheapest 0 to priciest 1; null with no homes round here. */
  const rank = (): Land | null => {
    if (land !== undefined) return land;
    let sum = 0, n = 0;
    count(3, (i) => { if (dev(i, ZONE_R)) { sum += L.landValue[i]; n++; } return false; });
    if (n === 0) return (land = null);
    const here = sum / n, { zoned, zonedCount } = world.index, values: number[] = [];
    for (let k = 0; k < zonedCount; k++) if (dev(zoned[k], ZONE_R)) values.push(L.landValue[zoned[k]]);
    values.sort((a, b) => a - b);
    const at = (p: number): number => values[Math.floor(p * (values.length - 1))];
    const firm = Math.min(1, (at(0.95) - at(0.05)) / PEOPLE.spread.rent);   // where land hardly differs, a rank says little
    let below = 0, same = 0;
    for (const v of values) { if (v < here) below++; else if (v === here) same++; }
    return (land = { rank: 0.5 + ((below + same / 2) / values.length - 0.5) * firm });
  };
  const affordable = (): boolean => { const l = rank(); return l !== null && l.rank <= 0.4; };
  const pricey = (): boolean => { const l = rank(); return l !== null && l.rank >= 0.6; };
  const priciest = (): boolean => { const l = rank(); return l !== null && l.rank >= 0.85; };

  /** The first two that hold, in the order they are given. */
  const two = (...checks: [PlaceReason, () => boolean][]): PlaceReason[] => {
    const out: PlaceReason[] = [];
    for (const [reason, holds] of checks) {
      if (out.length === 2) break;
      if (holds()) out.push(reason);
    }
    return out;
  };

  switch (feel) {
    case 'nightlife': return two(['shops', shops], ['towers', towers], ['station', station], ['university', university]);
    case 'hipster': return two(['factories', factories], ['station', station], ['affordable', affordable]);
    case 'gentrified': return two(['station', station], ['downtown', downtown], ['factories', factories], ['pricey', pricey]);
    case 'bougie': return two(['water', water], ['park', park], ['priciest', priciest]);
    case 'college': return university() ? ['university'] : near(NEAR.universityReach, (i) => L.building[i] === BUILDING_UNIVERSITY) ? ['universityReach'] : [];
    case 'tourist': {
      // What people come to see; the water only counts with shops by it (sim/people.ts).
      const by = two(['landmark', landmark], ['beach', beach], ['water', () => water() && shops()]);
      return by.length === 1 && shops() ? ['shops', by[0]] : by;
    }
    case 'suburb': {
      const homes = patch((i) => dev(i, ZONE_R));
      const loose = patch((i) => dev(i, ZONE_R) && suburbAt(world, i % W, Math.floor(i / W)));
      return homes > 0 && loose * 2 >= homes ? ['houses'] : [];
    }
    case 'industrial': return patch((i) => dev(i, ZONE_I)) * 2 > patch(developed) ? ['mostlyFactories'] : [];
    default: return [];
  }
}
