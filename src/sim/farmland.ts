// Farmsteads and their fields (EXPANSION_DESIGN.md; owner 2026-12-13: farm option C, "farmsteads"). Numbers in
// BALANCE.farm. Nothing here is saved: fields follow from where the farmsteads stand and what the land is.
//
//   Field grid   One grid over the whole map, cells of FIELD_CELL (16) tiles. The west column and the north row
//                of every cell are FARM TRACKS (isFarmTrack): dirt lanes between the fields, never field, drawn
//                by the renderer only. So a cell holds at most 15×15 field tiles.
//   Farmstead    A 2×2 building (BUILDING_FARMSTEAD), placed like any other. It WORKS the four cells that meet
//                at the grid corner nearest its middle (farmsteadCells; fewer at the map's edge).
//   Fields       A tile is a FIELD when it is in a cell a farmstead works, is not a farm track, is the city's
//                land, and is dry, clear and empty (farmable). No list of them is kept: build on one and it is
//                a field no more; clear the land again and it is one again; bulldoze the farmstead and its
//                fields go (a cell another farmstead also works keeps them).
//   Alive        A farmstead with a street or an avenue beside it is ALIVE, and so are its fields. A field tile
//                in a cell two farmsteads work is alive if either is. Farms need no power, water or workers.
//   Income       Each alive field tile pays BALANCE.farm.incomePerTileDay a game day (EconomySystem adds
//                farmIncome each tick: nothing, and no change to the sums, in a city with no farmstead).
//   Paving       Building over a field tile costs BALANCE.farm.pavePc of political capital (sim/politics.ts
//                pcQuote, reason 'farmland': zones, roads, buildings, ground track). Undo refunds it, and the
//                tile is a field again because the land is clear again.
//   Countryside  world.annex.farmsteads are farmsteads on land not yet bought (scenery, saved with the annex
//                data). `country` marks their would-be field tiles, by the same rule on land not owned (and
//                the not-owned part of a city farmstead's cells). buyPlot makes a plot's farmsteads real.
//
// Nothing else reads fields: not land value, vibe, pollution or demand.

import type { World } from './World';
import { BALANCE } from '../data/balance';
import { TERRAIN_WATER, ZONE_NONE, ROAD_NONE, VEG_NONE, RAIL_GROUND, BUILDING_FARMSTEAD } from './constants';
import { ownedMask } from './annex';
import { shapeTouchesAccessRoad } from './serviceValue';

/** Side of a field-grid cell, in tiles. */
export const FIELD_CELL = 16;

/** Whether tile (x, y) is a farm track: the west column or the north row of its field cell. Never a field. */
export function isFarmTrack(x: number, y: number): boolean {
  return x % FIELD_CELL === 0 || y % FIELD_CELL === 0;
}

/** Whether a field can be on tile `i` as the map stands: dry, clear and empty. */
export function farmable(world: World, i: number): boolean {
  const l = world.layers;
  return l.terrain[i] !== TERRAIN_WATER && l.zone[i] === ZONE_NONE && l.roadClass[i] === ROAD_NONE && l.building[i] === 0
    && l.vegetation[i] === VEG_NONE && (l.rail[i] & RAIL_GROUND) === 0;
}

/**
 * The field cells (cy × cols + cx, with cols = ceil(width / FIELD_CELL)) worked by a farmstead whose anchor
 * (north-west) tile is (tx, ty): the cells meeting at the grid corner nearest the middle of its 2×2. Four, or
 * fewer at the map's edge.
 */
export function farmsteadCells(world: World, tx: number, ty: number): number[] {
  const cols = Math.ceil(world.grid.width / FIELD_CELL), rows = Math.ceil(world.grid.height / FIELD_CELL);
  const cx = Math.round((tx + 1) / FIELD_CELL), cy = Math.round((ty + 1) / FIELD_CELL), out: number[] = [];
  for (let y = cy - 1; y <= cy; y++) for (let x = cx - 1; x <= cx; x++) {
    if (x >= 0 && y >= 0 && x < cols && y < rows) out.push(y * cols + x);
  }
  return out;
}

export interface FarmsteadInfo {
  /** Its field tiles (a tile two farmsteads work counts for the one that is alive, else the first). */
  fields: number;
  /** Whether a street or an avenue is beside it. */
  alive: boolean;
  /** What its fields earn a game day (0 when not alive). */
  incomePerDay: number;
}

export interface FarmStatus {
  /** False in a city with no farmstead, in it or round it: then the arrays below are EMPTY (length 0). */
  any: boolean;
  /** Goes up each time the status is worked out afresh (0 with no farms): what a drawing made from the arrays below is keyed on. */
  version: number;
  /** Field tiles in all, and those that are alive; farmsteads in the city, and those with a road. */
  tiles: number; alive: number; farms: number; aliveFarms: number;
  /** Per tile: 0 not a field, 1 a field whose farmstead has no road, 2 alive. */
  state: Uint8Array;
  /** Per tile: the farmstead that works it (its anchor tile + 1; World.buildingId), 0 for none. */
  owner: Int32Array;
  /** Per tile: 1 where a countryside field shows, on land the city does not own. */
  country: Uint8Array;
  /** City farmstead (anchor tile + 1) → what it has. */
  byFarm: Map<number, FarmsteadInfo>;
}

const NONE: FarmStatus = { any: false, version: 0, tiles: 0, alive: 0, farms: 0, aliveFarms: 0, state: new Uint8Array(0), owner: new Int32Array(0), country: new Uint8Array(0), byFarm: new Map() };
// What is remembered for a world. The three map-sized arrays are made once and used again on every run: a run
// wipes only the cells the last one wrote (`touched`) and walks only the cells the farmsteads work, never the
// whole map.
// The key is everything that can change the answer and nothing that cannot: NOT grid.edits, which moves whenever a
// lot grows (a run cost a grown 512 city with 9 farmsteads about 7 ms a tick that way; ENGINEER 3, 2026-12-13).
//   layout   world.layoutVersion: a road, zone or building added or removed (and every undo: restoreTile)
//   rails    world.railVersion + world.freewayVersion: ground track, and a freeway clearing trees
//   fields   world.fieldVersion: trees and water changed by their own tools
//   annex    world.annex.version: land bought, countryside farmsteads and roads
//   farms    how many buildings and countryside farmsteads there are
interface Remembered {
  layout: number; rails: number; fields: number; annex: number; farms: number; status: FarmStatus;
  state: Uint8Array | null; owner: Int32Array | null; country: Uint8Array | null; touched: number[];
  /** How many times the status has been worked out for this world. */
  runs: number;
}
const cache = new WeakMap<World, Remembered>();

/** The 2×2 of a farmstead anchored at (tx, ty), as tile indexes on the map. */
function yard(world: World, tx: number, ty: number): number[] {
  const { width, height } = world.grid, out: number[] = [];
  for (let dy = 0; dy < 2; dy++) for (let dx = 0; dx < 2; dx++) if (tx + dx < width && ty + dy < height) out.push((ty + dy) * width + tx + dx);
  return out;
}

/** Whether the city has a farmstead (a walk over its buildings: no arrays, no map). */
function hasFarmstead(world: World): boolean {
  const b = world.buildings;
  for (let k = 0; k < b.length; k++) if (b[k].kind === BUILDING_FARMSTEAD) return true;
  return false;
}

/**
 * The farms as the map stands (cached until a road, zone, building, track, tree, water, the owned land or the
 * farmsteads change: see Remembered). `state`, `owner` and `country` are the SAME arrays from one run to the next,
 * rewritten in place: do not keep a reference to tell whether something changed (compare `version`, which goes
 * up on every run).
 */
export function farmStatus(world: World): FarmStatus {
  const a = world.annex, country = a?.farmsteads ?? [];
  let mem = cache.get(world);
  const farms = world.buildings.length + country.length;
  const rails = world.railVersion + world.freewayVersion;
  if (mem && mem.layout === world.layoutVersion && mem.rails === rails && mem.fields === world.fieldVersion && mem.annex === (a?.version ?? 0) && mem.farms === farms) return mem.status;
  if (!mem) { mem = { layout: 0, rails: 0, fields: 0, annex: 0, farms: 0, status: NONE, state: null, owner: null, country: null, touched: [], runs: 0 }; cache.set(world, mem); }
  mem.layout = world.layoutVersion; mem.rails = rails; mem.fields = world.fieldVersion; mem.annex = a?.version ?? 0; mem.farms = farms;
  mem.runs++;
  const { width, height } = world.grid, n = width * height, cols = Math.ceil(width / FIELD_CELL);
  // Wipe what the last run wrote: its cells, a row at a time.
  if (mem.state && mem.state.length === n) {
    for (const cell of mem.touched) {
      const x0 = (cell % cols) * FIELD_CELL, y0 = Math.floor(cell / cols) * FIELD_CELL, x1 = Math.min(width, x0 + FIELD_CELL);
      for (let y = y0; y < Math.min(height, y0 + FIELD_CELL); y++) {
        mem.state.fill(0, y * width + x0, y * width + x1); mem.owner!.fill(0, y * width + x0, y * width + x1); mem.country!.fill(0, y * width + x0, y * width + x1);
      }
    }
  } else { mem.state = null; mem.owner = null; mem.country = null; }
  mem.touched.length = 0;
  const mine = hasFarmstead(world) ? world.buildings.filter((b) => b.kind === BUILDING_FARMSTEAD) : [];
  if (mine.length + country.length === 0) { mem.status = NONE; return NONE; }
  const state = mem.state ??= new Uint8Array(n), owner = mem.owner ??= new Int32Array(n), far = mem.country ??= new Uint8Array(n);
  const mask = ownedMask(world), lanes = a?.roads, touched = mem.touched, seen = new Set<number>();
  const status: FarmStatus = { any: true, version: mem.runs, tiles: 0, alive: 0, farms: mine.length, aliveFarms: 0, state, owner, country: far, byFarm: new Map() };
  /** Each tile of `cell` a field could be on: off the lanes, dry, clear, empty, and no country road. */
  const cellTiles = (cell: number, each: (i: number) => void) => {
    if (!seen.has(cell)) { seen.add(cell); touched.push(cell); }
    const x0 = (cell % cols) * FIELD_CELL, y0 = Math.floor(cell / cols) * FIELD_CELL;
    for (let y = y0 + 1; y < Math.min(height, y0 + FIELD_CELL); y++) for (let x = x0 + 1; x < Math.min(width, x0 + FIELD_CELL); x++) {
      const i = y * width + x;
      if (farmable(world, i) && !(lanes && lanes[i] === 1)) each(i);
    }
  };
  for (const b of mine) {
    const id = b.ty * width + b.tx + 1, alive = shapeTouchesAccessRoad(world, yard(world, b.tx, b.ty));
    status.byFarm.set(id, { fields: 0, alive, incomePerDay: 0 });
    if (alive) status.aliveFarms++;
    for (const cell of farmsteadCells(world, b.tx, b.ty)) cellTiles(cell, (i) => {
      if (mask && mask[i] === 0) { far[i] = 1; return; }
      // The first farmstead to reach a tile has it, unless a later one is alive and it is not.
      if (state[i] === 0 || (alive && state[i] === 1)) { state[i] = alive ? 2 : 1; owner[i] = id; }
    });
  }
  for (const f of country) {
    for (const cell of farmsteadCells(world, f.x, f.y)) cellTiles(cell, (i) => { if (mask && mask[i] === 0) far[i] = 1; });
  }
  // Count the fields: only the cells written above can hold one.
  if (mine.length > 0) for (const cell of touched) {
    const x0 = (cell % cols) * FIELD_CELL, y0 = Math.floor(cell / cols) * FIELD_CELL;
    for (let y = y0 + 1; y < Math.min(height, y0 + FIELD_CELL); y++) for (let x = x0 + 1; x < Math.min(width, x0 + FIELD_CELL); x++) {
      const i = y * width + x;
      if (state[i] === 0) continue;
      status.tiles++;
      if (state[i] === 2) status.alive++;
      status.byFarm.get(owner[i])!.fields++;
    }
  }
  for (const f of status.byFarm.values()) f.incomePerDay = f.alive ? f.fields * BALANCE.farm.incomePerTileDay : 0;
  mem.status = status;
  return status;
}

/** The farmstead standing on tile (tx, ty) (any of its four): its fields, whether it is alive, what it earns. Null if none is there. */
export function farmsteadAt(world: World, tx: number, ty: number): FarmsteadInfo | null {
  if (!world.grid.inBounds(tx, ty)) return null;
  const i = world.grid.idx(tx, ty);
  if (world.layers.building[i] !== BUILDING_FARMSTEAD) return null;
  return farmStatus(world).byFarm.get(world.buildingId[i]) ?? null;
}

/** Per tile, 1 where a countryside field shows on land the city does not own (empty array when there are no farms at all). */
export function countryFields(world: World): Uint8Array {
  return farmStatus(world).country;
}

/** What the farms earn per economy tick: each alive field tile's daily income over the ticks in a day. 0 with no farms. */
export function farmIncome(world: World): number {
  if (!hasFarmstead(world)) return 0;   // every tick of every city: nothing more than this walk when it has none
  const alive = farmStatus(world).alive;
  return alive > 0 ? alive * BALANCE.farm.incomePerTileDay / BALANCE.ticksPerDay : 0;
}
