// Suburbs (NEIGHBORHOODS_DESIGN.md "Suburbs", owner 2026-12-30). A place is a suburb while it has ROOM and nothing
// PUSHES IT UPWARD:
//
//   ROOM      at least `room` (a third) of the land within `reach` tiles is open or green: neither zoned, nor a
//             building other than a park, nor a freeway. Roads and water are not land here, so a grid's own
//             streets and a shore don't count either way.
//   PRESSURE  a station within `stationReach` tiles, or at least `shops` shop-zoned tiles within `reach`, or at
//             least `towers` tiles of merged home or shop lots (sim/lots.ts) within `reach`.
//
//   A PLACE  and it is a place, not an edge: of the home-zoned tiles within `reach`, at least `together` (half) pass
//             the two tests above themselves. The outer row or two of a dense grid that faces open country has
//             room, but most homes round it do not, so it is not a suburb.
//
// Everything is counted over a square round the tile (so `reach` 5 is 11 × 11), from what the PLAYER has laid out:
// zoned land counts as used whether or not anything has grown on it, and shops count from the day they are zoned.
// So a lot growing, declining or emptying never changes the answer; the edge of a suburb moves only when the
// player zones, builds or bulldozes, or when a lot merges (rare, and it does not come undone by itself). Nothing
// is remembered and nothing is saved: the same city always gives the same answer.
//
// THE GROWTH RULE (PROTOTYPE: BALANCE.suburbs.enabled, on with ?debug=true; ZoneGrowthSystem, LotMergeSystem):
//   - in a suburb a level-2 home that wins the usual roll for level 3 (same needs, same chance) stays level 2 and
//     becomes a NICER HOUSE (World.house). So it counts everywhere as a level-2 home: half a level-3 block's
//     residents, two thirds of its tax weight, trips and service load. It adds `niceLandValue` to its own tile.
//   - shops in a suburb build to level 1 and stop; nothing merges there.
//   - `stepDown`: a level-3 home standing in a suburb comes down to a nicer house, at the chance it grew by.
//   - when the place stops being a suburb, level-2 homes roll for level 3 as ever, and lose the mark as they grow.
// Off: none of this, no extra random rolls, and nothing is ever marked.
//
// suburbAt is read-only. Worked out for the whole map at once and kept until the layout changes (World.layoutKey) or the number
// of merged-lot tiles does (looked at every 80 ticks: World.growthKey).

import type { World } from './World';
import { BALANCE } from '../data/balance';
import {
  ZONE_NONE, ZONE_R, ZONE_C, ZONE_I, TERRAIN_WATER,
  BUILDING_NONE, BUILDING_PARK, BUILDING_BIG_PARK, BUILDING_MID_PARK, BUILDING_BEACH_PARK, BUILDING_LIDO, BUILDING_FARMSTEAD,
  BUILDING_STATION, BUILDING_STATION_L, BUILDING_STATION_ELEVATED, BUILDING_SUBWAY_STATION, BUILDING_SUBWAY_CROSS,
} from './constants';
import { LOT_LEVEL } from './lots';
import { runSteps, type Steps } from './Scheduler';

const S = () => BALANCE.suburbs;

/** Buildings that leave their land open or green. */
const GREEN = new Set<number>([BUILDING_PARK, BUILDING_BIG_PARK, BUILDING_MID_PARK, BUILDING_BEACH_PARK, BUILDING_LIDO, BUILDING_FARMSTEAD]);
const STATION = new Set<number>([BUILDING_STATION, BUILDING_STATION_L, BUILDING_STATION_ELEVATED, BUILDING_SUBWAY_STATION, BUILDING_SUBWAY_CROSS]);

/** What suburbAt weighed at a tile. */
export interface SuburbRead {
  /** Share of the land nearby that is open or green, 0–1 (0 where there is no land). */
  room: number;
  /** A station is close by. */
  station: boolean;
  /** Shop-zoned tiles nearby. */
  shops: number;
  /** Tiles of merged home or shop lots nearby. */
  towers: number;
  /** Something pushes this place upward: a station, many shops or towers. */
  pressure: boolean;
  /** Share of the home-zoned tiles nearby that have room and no pressure themselves, 0–1 (1 with no homes nearby). */
  together: number;
  /** Room, no pressure, and most homes nearby the same. */
  suburb: boolean;
}

interface Sums { layout: string; age: number; towerTiles: number; w: number; h: number; land: Int32Array; open: Int32Array; station: Int32Array; shops: Int32Array; towers: Int32Array; homes: Int32Array; mask: Uint8Array | null; loose: Int32Array | null }
const cache = new WeakMap<World, Sums>();

/** A summed-area table of `v` over the map: (w + 1) × (h + 1). Pauses every ROWS rows. */
function* table(w: number, h: number, v: (i: number) => number): Steps<Int32Array> {
  const s = new Int32Array((w + 1) * (h + 1));
  for (let y = 0; y < h; y++) {
    if (y > 0 && y % ROWS === 0) yield;
    let row = 0;
    for (let x = 0; x < w; x++) {
      row += v(y * w + x);
      s[(y + 1) * (w + 1) + x + 1] = s[y * (w + 1) + x + 1] + row;
    }
  }
  return s;
}

/** The sum of a table over the square of `r` tiles round (x, y), cut at the map's edge. */
function around(s: Int32Array, w: number, h: number, x: number, y: number, r: number): number {
  const a = Math.max(0, x - r), b = Math.max(0, y - r), e = Math.min(w, x + r + 1), g = Math.min(h, y + r + 1), W = w + 1;
  return s[g * W + e] - s[b * W + e] - s[g * W + a] + s[b * W + a];
}

/** How many tiles of merged home or shop lots the map has: all that growth by itself can change here. */
function towerTiles(world: World): number {
  const { devLevel, zone } = world.layers;
  let n = 0;
  for (let i = 0; i < devLevel.length; i++) if (devLevel[i] === LOT_LEVEL && zone[i] !== ZONE_I && zone[i] !== ZONE_NONE) n++;
  return n;
}

/** What is kept for `world` if it is still good, else null. */
function kept(world: World): Sums | null {
  const { width: w, height: h } = world.grid;
  const hit = cache.get(world);
  if (!hit || hit.layout !== `${world.layoutKey}:${w}:${h}`) return null;
  const age = world.growthKey();
  if (hit.age === age) return hit;
  // Only a merge can have changed the answer since: count the towers, and keep everything if there are as many.
  hit.age = age;
  return towerTiles(world) === hit.towerTiles ? hit : null;
}

/** Count the map again, pausing after each table and every ROWS rows of one. Kept only when finished, and only if the layout did not change meanwhile. */
function* count(world: World): Steps<Sums> {
  for (;;) {
    const { width: w, height: h } = world.grid;
    const layout = `${world.layoutKey}:${w}:${h}`;
    const L = world.layers;
    const land = (i: number) => L.terrain[i] !== TERRAIN_WATER && L.roadClass[i] === 0;
    const made: Sums = { layout, age: world.growthKey(), towerTiles: towerTiles(world), w, h, mask: null, loose: null,
      homes: EMPTY, land: EMPTY, open: EMPTY, station: EMPTY, shops: EMPTY, towers: EMPTY };
    yield;
    made.homes = yield* table(w, h, (i) => L.zone[i] === ZONE_R ? 1 : 0);
    yield;
    made.land = yield* table(w, h, (i) => land(i) ? 1 : 0);
    yield;
    made.open = yield* table(w, h, (i) => land(i) && L.zone[i] === ZONE_NONE && L.freeway[i] === 0 && (L.building[i] === BUILDING_NONE || GREEN.has(L.building[i])) ? 1 : 0);
    yield;
    made.station = yield* table(w, h, (i) => STATION.has(L.building[i]) ? 1 : 0);
    yield;
    made.shops = yield* table(w, h, (i) => L.zone[i] === ZONE_C ? 1 : 0);
    yield;
    made.towers = yield* table(w, h, (i) => L.devLevel[i] === LOT_LEVEL && L.zone[i] !== ZONE_I && L.zone[i] !== ZONE_NONE ? 1 : 0);
    yield;
    made.loose = yield* looseTable(world, made);
    yield;
    const c = S(), mask = new Uint8Array(w * h);
    for (let y = 0; y < h; y++) {
      if (y > 0 && y % ROWS === 0) yield;
      for (let x = 0; x < w; x++) {
        if (!raw(made, x, y)) continue;
        const homes = around(made.homes, w, h, x, y, c.reach);
        if (homes > 0 && around(made.loose, w, h, x, y, c.reach) < c.together * homes) continue;
        mask[y * w + x] = 1;
      }
    }
    made.mask = mask;
    yield;
    // A command between two pauses changed the map: what was counted is part old, part new. Count again.
    if (`${world.layoutKey}:${world.grid.width}:${world.grid.height}` !== layout || towerTiles(world) !== made.towerTiles) { yield; continue; }
    cache.set(world, made);
    return made;
  }
}
const EMPTY = new Int32Array(0);
/** Rows of a table or of the mask between two pauses of suburbSteps. */
const ROWS = 128;

function sums(world: World): Sums { return kept(world) ?? runSteps(count(world)); }

/**
 * suburbMask in steps (System.steps), for a caller that spreads its work over frames: pauses after each table
 * and every ROWS rows of a table or of the mask, and returns the mask. Nothing to do, and no pause, while what is kept is good.
 */
export function* suburbSteps(world: World): Steps<Uint8Array> {
  const hit = kept(world);
  return (hit ?? (yield* count(world))).mask!;
}

/** Room and no pressure at (x, y), before asking whether it is a place. */
function raw(t: Sums, x: number, y: number): boolean {
  const c = S(), { w, h } = t;
  const land = around(t.land, w, h, x, y, c.reach);
  if (land === 0 || around(t.open, w, h, x, y, c.reach) < c.room * land) return false;
  if (around(t.station, w, h, x, y, c.stationReach) > 0) return false;
  return around(t.shops, w, h, x, y, c.reach) < c.shops && around(t.towers, w, h, x, y, c.reach) < c.towers;
}

/** A table of the home-zoned tiles that have room and no pressure themselves. */
function looseTable(world: World, t: Sums): Steps<Int32Array> {
  const zone = world.layers.zone;
  return table(t.w, t.h, (i) => zone[i] === ZONE_R && raw(t, i % t.w, (i - (i % t.w)) / t.w) ? 1 : 0);
}

/** What decides whether (tx, ty) is in a suburb, with the answer. Off the map: no room, not a suburb. */
export function suburbRead(world: World, tx: number, ty: number): SuburbRead {
  const t = sums(world), c = S();
  if (tx < 0 || ty < 0 || tx >= t.w || ty >= t.h) return { room: 0, station: false, shops: 0, towers: 0, pressure: false, together: 0, suburb: false };
  const land = around(t.land, t.w, t.h, tx, ty, c.reach);
  const room = land > 0 ? around(t.open, t.w, t.h, tx, ty, c.reach) / land : 0;
  const station = around(t.station, t.w, t.h, tx, ty, c.stationReach) > 0;
  const shops = around(t.shops, t.w, t.h, tx, ty, c.reach);
  const towers = around(t.towers, t.w, t.h, tx, ty, c.reach);
  const pressure = station || shops >= c.shops || towers >= c.towers;
  const homes = around(t.homes, t.w, t.h, tx, ty, c.reach);
  const together = homes > 0 ? around(t.loose!, t.w, t.h, tx, ty, c.reach) / homes : 1;
  return { room, station, shops, towers, pressure, together, suburb: suburbAt(world, tx, ty) };
}

/** Whether the tile (tx, ty) is in a suburb: room nearby, nothing pushing it upward, and most homes nearby the same. */
export function suburbAt(world: World, tx: number, ty: number): boolean {
  const { width: w, height: h } = world.grid;
  if (tx < 0 || ty < 0 || tx >= w || ty >= h) return false;
  return suburbMask(world)[ty * w + tx] === 1;
}

/** suburbAt for every tile, 1 or 0. The array is kept and reused: read it, don't write to it. */
export function suburbMask(world: World): Uint8Array { return sums(world).mask!; }

/** Whether the suburb growth rule is on (BALANCE.suburbs.enabled: ?debug=true). */
export function suburbsOn(): boolean { return S().enabled === true; }

/** The level at which a home in a suburb is a house and stays one (levels 1 and 2 are houses; 3 is an apartment block). */
export const HOUSE_LEVEL = 2;

/** Whether tile `i` is a nicer house: a level-2 home with the mark (World.house), and not abandoned. */
export function isNicerHouse(world: World, i: number): boolean {
  return world.house[i] !== 0 && world.layers.zone[i] === ZONE_R && world.layers.devLevel[i] === HOUSE_LEVEL && world.layers.abandoned[i] === 0;
}

/** The land value a nicer house adds to its own tile while the rule is on (LandValueSystem). */
export function nicerHouseLandValue(world: World, i: number): number {
  return isNicerHouse(world, i) ? S().niceLandValue : 0;
}
