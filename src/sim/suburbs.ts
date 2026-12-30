// Suburbs (NEIGHBORHOODS_DESIGN.md "Suburbs", owner 2026-12-30). A place is a suburb while it has ROOM and nothing
// PUSHES IT UPWARD:
//
//   ROOM      at least `room` (a third) of the land within `reach` tiles is open or green: neither zoned, nor a
//             building other than a park, nor a freeway. Roads and water are not land here, so a grid's own
//             streets and a shore don't count either way.
//   PRESSURE  a station within `stationReach` tiles, or at least `shops` shop-zoned tiles within `reach`, or at
//             least `towers` tiles of merged home or shop lots (sim/lots.ts) within `reach`.
//
// Everything is counted over a square round the tile (so `reach` 5 is 11 × 11), from what the PLAYER has laid out:
// zoned land counts as used whether or not anything has grown on it, and shops count from the day they are zoned.
// So a lot growing, declining or emptying never changes the answer; the edge of a suburb moves only when the
// player zones, builds or bulldozes, or when a lot merges (rare, and it does not come undone by itself). Nothing
// is remembered and nothing is saved: the same city always gives the same answer.
//
// Read-only. Worked out for the whole map at once and kept until the layout changes (World.growthKey: a merge
// shows within 80 ticks).

import type { World } from './World';
import { BALANCE } from '../data/balance';
import {
  ZONE_NONE, ZONE_C, ZONE_I, TERRAIN_WATER,
  BUILDING_NONE, BUILDING_PARK, BUILDING_BIG_PARK, BUILDING_MID_PARK, BUILDING_BEACH_PARK, BUILDING_LIDO, BUILDING_FARMSTEAD,
  BUILDING_STATION, BUILDING_STATION_L, BUILDING_STATION_ELEVATED, BUILDING_SUBWAY_STATION, BUILDING_SUBWAY_CROSS,
} from './constants';
import { LOT_LEVEL } from './lots';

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
  /** Room and no pressure. */
  suburb: boolean;
}

interface Sums { key: string; w: number; h: number; land: Int32Array; open: Int32Array; station: Int32Array; shops: Int32Array; towers: Int32Array; mask: Uint8Array | null }
const cache = new WeakMap<World, Sums>();

/** A summed-area table of `v` over the map: (w + 1) × (h + 1). */
function table(w: number, h: number, v: (i: number) => number): Int32Array {
  const s = new Int32Array((w + 1) * (h + 1));
  for (let y = 0; y < h; y++) {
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

function sums(world: World): Sums {
  const { width: w, height: h } = world.grid;
  const key = `${world.growthKey()}:${w}:${h}`;
  const hit = cache.get(world);
  if (hit && hit.key === key) return hit;
  const L = world.layers;
  const land = (i: number) => L.terrain[i] !== TERRAIN_WATER && L.roadClass[i] === 0;
  const made: Sums = {
    key, w, h, mask: null,
    land: table(w, h, (i) => land(i) ? 1 : 0),
    open: table(w, h, (i) => land(i) && L.zone[i] === ZONE_NONE && L.freeway[i] === 0 && (L.building[i] === BUILDING_NONE || GREEN.has(L.building[i])) ? 1 : 0),
    station: table(w, h, (i) => STATION.has(L.building[i]) ? 1 : 0),
    shops: table(w, h, (i) => L.zone[i] === ZONE_C ? 1 : 0),
    towers: table(w, h, (i) => L.devLevel[i] === LOT_LEVEL && L.zone[i] !== ZONE_I && L.zone[i] !== ZONE_NONE ? 1 : 0),
  };
  cache.set(world, made);
  return made;
}

/** What decides whether (tx, ty) is in a suburb, with the answer. Off the map: no room, not a suburb. */
export function suburbRead(world: World, tx: number, ty: number): SuburbRead {
  const t = sums(world), c = S();
  if (tx < 0 || ty < 0 || tx >= t.w || ty >= t.h) return { room: 0, station: false, shops: 0, towers: 0, pressure: false, suburb: false };
  const land = around(t.land, t.w, t.h, tx, ty, c.reach);
  const room = land > 0 ? around(t.open, t.w, t.h, tx, ty, c.reach) / land : 0;
  const station = around(t.station, t.w, t.h, tx, ty, c.stationReach) > 0;
  const shops = around(t.shops, t.w, t.h, tx, ty, c.reach);
  const towers = around(t.towers, t.w, t.h, tx, ty, c.reach);
  const pressure = station || shops >= c.shops || towers >= c.towers;
  return { room, station, shops, towers, pressure, suburb: room >= c.room && !pressure };
}

/** Whether the tile (tx, ty) is in a suburb: room nearby, and no station, many shops or towers pushing it upward. */
export function suburbAt(world: World, tx: number, ty: number): boolean {
  const { width: w, height: h } = world.grid;
  if (tx < 0 || ty < 0 || tx >= w || ty >= h) return false;
  return suburbMask(world)[ty * w + tx] === 1;
}

/** suburbAt for every tile, 1 or 0. The array is kept and reused: read it, don't write to it. */
export function suburbMask(world: World): Uint8Array {
  const t = sums(world);
  if (t.mask) return t.mask;
  const c = S(), { w, h } = t;
  const mask = new Uint8Array(w * h);
  for (let y = 0; y < h; y++) {
    for (let x = 0; x < w; x++) {
      const land = around(t.land, w, h, x, y, c.reach);
      if (land === 0 || around(t.open, w, h, x, y, c.reach) < c.room * land) continue;
      if (around(t.station, w, h, x, y, c.stationReach) > 0) continue;
      if (around(t.shops, w, h, x, y, c.reach) >= c.shops || around(t.towers, w, h, x, y, c.reach) >= c.towers) continue;
      mask[y * w + x] = 1;
    }
  }
  t.mask = mask;
  return mask;
}
