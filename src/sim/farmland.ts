// Farmland (EXPANSION_DESIGN.md, owner 2026-12-12: "scenery that earns a modest income while left untouched";
// "if one tile of a connected farm blob touches a road, the whole blob is alive"). Numbers in BALANCE.farm.
//
//   Farm tiles   world.farm, one byte a tile (1 = farmland), null in a city with none: every older save, every
//                game without annexing, the golden city. Saved (`farmland`, runs; no version bump).
//   Where from   Buying a plot (sim/annex.ts buyPlot) turns its FARMLAND ground (sim/countryside.ts) into farm
//                tiles, where the land is dry, clear and empty. The plot a game starts on has none: it is the
//                land the city builds on first. Land not owned has no farm tiles: it is scenery.
//   Gone         A farm tile that something now stands on (a zone, a road, a building, ground track, a tree,
//                water) is farmland no more: farmStatus drops it. Building over one costs BALANCE.farm.pavePc
//                of political capital (sim/politics.ts pcQuote, reason 'farmland': zones, roads, buildings,
//                ground track), and undoing the build brings the farm back (a tile snapshot carries `farm`).
//   Zoning       ZoneFarmlandCommand makes a clear, empty tile of the city's land farmland, free.
//   Alive        Farm tiles joined edge to edge are a BLOB. A blob with at least one tile beside a road tile
//                (any class) is ALIVE, all of it. Farms need no power, water or workers.
//   Income       Each alive tile pays BALANCE.farm.incomePerTileDay a game day (EconomySystem adds
//                farmIncome each tick: nothing, and no change to the sums, in a city with no farm tiles).
//
// Nothing else reads farm tiles: not land value, vibe, pollution or demand.

import type { World } from './World';
import { BALANCE } from '../data/balance';
import { TERRAIN_WATER, ZONE_NONE, ROAD_NONE, VEG_NONE, RAIL_GROUND } from './constants';
import { GROUND_FARMLAND } from './countryside';

/** Whether farmland can be on tile `i` as the map stands: dry, clear and empty. */
export function farmable(world: World, i: number): boolean {
  const l = world.layers;
  return l.terrain[i] !== TERRAIN_WATER && l.zone[i] === ZONE_NONE && l.roadClass[i] === ROAD_NONE && l.building[i] === 0
    && l.vegetation[i] === VEG_NONE && (l.rail[i] & RAIL_GROUND) === 0;
}

/** Turn plot `id`'s farmland ground into farm tiles (it has just been bought). Returns how many. */
export function plantPlotFarms(world: World, id: number): number {
  const a = world.annex;
  if (!a) return 0;
  const { width, height } = world.grid;
  let n = 0;
  for (let y = 0; y < height; y++) for (let x = 0; x < width; x++) {
    const q = Math.floor(y / a.size) * a.cols + Math.floor(x / a.size), i = y * width + x;
    if (a.plotOf[q] !== id || a.ground[q] !== GROUND_FARMLAND || !farmable(world, i)) continue;
    (world.farm ??= new Uint8Array(width * height))[i] = 1;
    n++;
  }
  if (n > 0) world.farmVersion++;
  return n;
}

export interface FarmStatus {
  /** Farm tiles in all, and those in a blob beside a road. */
  tiles: number; alive: number; blobs: number; aliveBlobs: number;
  /** Per tile: 0 not farmland, 1 farmland with no road beside its blob, 2 alive. */
  state: Uint8Array;
}

const NONE: FarmStatus = { tiles: 0, alive: 0, blobs: 0, aliveBlobs: 0, state: new Uint8Array(0) };
const cache = new WeakMap<World, { farm: Uint8Array; version: number; edits: number; status: FarmStatus }>();

/** The city's farmland as the map stands (cached until the map or the farm tiles change). Drops tiles that have been built on. */
export function farmStatus(world: World): FarmStatus {
  const farm = world.farm;
  if (!farm) return NONE;
  const hit = cache.get(world);
  if (hit && hit.farm === farm && hit.version === world.farmVersion && hit.edits === world.grid.edits) return hit.status;
  const { width, height } = world.grid, n = width * height, roads = world.layers.roadClass;
  const state = new Uint8Array(n), stack: number[] = [], blob: number[] = [];
  const status: FarmStatus = { tiles: 0, alive: 0, blobs: 0, aliveBlobs: 0, state };
  for (let i = 0; i < n; i++) if (farm[i] && !farmable(world, i)) farm[i] = 0;
  for (let s = 0; s < n; s++) {
    if (!farm[s] || state[s]) continue;
    let road = false;
    blob.length = 0;
    stack.push(s); state[s] = 1;
    while (stack.length) {
      const i = stack.pop()!, x = i % width;
      blob.push(i);
      for (let d = 0; d < 4; d++) {
        const j = d === 0 ? (x > 0 ? i - 1 : -1) : d === 1 ? (x < width - 1 ? i + 1 : -1) : d === 2 ? i - width : i + width;
        if (j < 0 || j >= n) continue;
        if (roads[j] !== ROAD_NONE) road = true;
        else if (farm[j] && !state[j]) { state[j] = 1; stack.push(j); }
      }
    }
    status.blobs++; status.tiles += blob.length;
    if (road) { status.aliveBlobs++; status.alive += blob.length; for (const i of blob) state[i] = 2; }
  }
  cache.set(world, { farm, version: world.farmVersion, edits: world.grid.edits, status });
  return status;
}

/** What the farms earn per economy tick: each alive tile's daily income over the ticks in a day. 0 with no farmland. */
export function farmIncome(world: World): number {
  if (!world.farm) return 0;
  const alive = farmStatus(world).alive;
  return alive > 0 ? alive * BALANCE.farm.incomePerTileDay / BALANCE.ticksPerDay : 0;
}

/** `world.farm` for a save: run lengths, not-farmland first, alternating. Undefined with no farm tiles. */
export function packFarm(world: World): number[] | undefined {
  const farm = world.farm;
  if (!farm || !farm.some((v) => v === 1)) return undefined;
  const runs: number[] = [];
  let want = 0;
  for (let i = 0; i < farm.length;) {
    let e = i;
    while (e < farm.length && farm[e] === want) e++;
    runs.push(e - i);
    i = e; want = 1 - want;
  }
  return runs;
}

/** Saved farm tiles read back. Null (no farmland) if missing or damaged. */
export function unpackFarm(world: World, raw: unknown): Uint8Array | null {
  if (!Array.isArray(raw)) return null;
  const n = world.grid.width * world.grid.height, farm = new Uint8Array(n);
  let i = 0, want = 0;
  for (const r of raw) {
    const len = Number(r);
    if (!Number.isInteger(len) || len < 0 || i + len > n) return null;
    if (want) farm.fill(1, i, i + len);
    i += len; want = 1 - want;
  }
  return i === n ? farm : null;
}
