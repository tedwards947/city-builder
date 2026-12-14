// Farmsteads and their fields (EXPANSION_DESIGN.md; owner 2026-12-13: farm option C, "farmsteads"). Numbers in
// BALANCE.farm. Nothing here is saved: fields follow from where the farmsteads stand and what the land is.
//
//   Field grid   One grid over the whole map, cells of FIELD_CELL (16) tiles. The west column and the north row
//                of every cell are FARM TRACKS (isFarmTrack): dirt lanes between the fields, never field, drawn
//                by the renderer only. So a cell holds at most 15×15 field tiles.
//   Farmstead    A 2×2 building (BUILDING_FARMSTEAD), placed like any other. It WORKS the four cells that meet
//                at the grid corner nearest its middle (farmsteadCells; fewer at the map's edge).
//   Whole cells  A farmstead works a cell only when ALL of the cell is the city's land (owner, 2026-12-14: no
//                field is cut off at a plot's border). A cell that crosses the border lies idle until the rest
//                is bought; Inspect says how many do (FarmsteadInfo.outside).
//   Fields       A tile is a FIELD when it is in a cell a farmstead works, is not a farm track, is dry, clear
//                and empty (farmable), and has at least two field tiles beside it (no crumbs: a lone tile
//                among trees is no field; worked out until none is left). No list of them is kept: build on one and it is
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
//                data). `country` marks their would-be field tiles by the same rule, in each of their cells
//                that lies wholly inside the farmstead's own plot (so it is the same field the day the plot
//                is bought). buyPlot makes a plot's farmsteads real.
//
// Nothing else reads fields: not land value, vibe, pollution or demand.

import type { World } from './World';
import { BALANCE } from '../data/balance';
import { TERRAIN_WATER, ZONE_NONE, ROAD_NONE, VEG_NONE, RAIL_GROUND, BUILDING_FARMSTEAD } from './constants';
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
  /** How many of its cells it does not work because part of the cell is not the city's land. */
  outside: number;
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
  /** Per tile: 1 where a countryside field shows, on land the city does not own (whole cells of one plot). */
  country: Uint8Array;
  /** City farmstead (anchor tile + 1) → what it has. */
  byFarm: Map<number, FarmsteadInfo>;
}

const NONE: FarmStatus = { any: false, version: 0, tiles: 0, alive: 0, farms: 0, aliveFarms: 0, state: new Uint8Array(0), owner: new Int32Array(0), country: new Uint8Array(0), byFarm: new Map() };

/**
 * Whether every tile of field cell `cell` (lanes too) is the city's land (`plot` < 0), or lies in plot `plot`.
 * A cell is worked whole or not at all: no field is cut by a border (owner, 2026-12-14).
 */
export function cellWithin(world: World, cell: number, plot: number): boolean {
  const a = world.annex;
  if (!a) return plot < 0;
  const { width, height } = world.grid, cols = Math.ceil(width / FIELD_CELL), S = a.size;
  const x0 = (cell % cols) * FIELD_CELL, y0 = Math.floor(cell / cols) * FIELD_CELL;
  for (let y = y0; y < Math.min(height, y0 + FIELD_CELL); y++) for (let x = x0; x < Math.min(width, x0 + FIELD_CELL); x++) {
    const p = a.plotOf[Math.floor(y / S) * a.cols + Math.floor(x / S)];
    if (plot < 0 ? a.owned[p] !== 1 : p !== plot) return false;
  }
  return true;
}

// One cell's field tiles, by place in the cell (row × FIELD_CELL + column): written by cellFields, read at once.
const inCell = new Uint8Array(FIELD_CELL * FIELD_CELL);

/**
 * Works out the field tiles of `cell` into `inCell` and returns how many: every tile off the lanes that is dry,
 * clear and empty and no country road, less the CRUMBS: a tile with fewer than two field tiles beside it is no
 * field, and so on until none is left (a farm among trees is solid blocks of crop, not speckle: owner, 2026-12-14).
 */
function cellFields(world: World, cell: number): number {
  const { width, height } = world.grid, cols = Math.ceil(width / FIELD_CELL), lanes = world.annex?.roads;
  const x0 = (cell % cols) * FIELD_CELL, y0 = Math.floor(cell / cols) * FIELD_CELL, N = FIELD_CELL;
  inCell.fill(0);
  let left = 0;
  for (let ly = 1; ly < N && y0 + ly < height; ly++) for (let lx = 1; lx < N && x0 + lx < width; lx++) {
    const i = (y0 + ly) * width + x0 + lx;
    if (farmable(world, i) && !(lanes && lanes[i] === 1)) { inCell[ly * N + lx] = 1; left++; }
  }
  for (let again = left > 0; again;) {
    again = false;
    for (let k = N + 1; k < N * N; k++) {
      if (inCell[k] === 0) continue;     // (column 0 and row 0 are lanes: never set, so k − 1 and k − N are safe)
      const beside = inCell[k - N] + (k + N < N * N ? inCell[k + N] : 0) + inCell[k - 1] + (k % N < N - 1 ? inCell[k + 1] : 0);
      if (beside < 2) { inCell[k] = 0; left--; again = true; }
    }
  }
  return left;
}

// What is remembered for a world. The three map-sized arrays are made once and used again on every run: a run
// wipes only the cells the last one wrote and walks only the cells the farmsteads work, never the whole map.
// It is kept in TWO PARTS, each with its own key, because a cell is the city's (wholly owned) or the
// countryside's (wholly in a plot not owned) and never both:
//   The city's farmsteads: `state`, `owner` and the counts. Redone when anything that can change them does, and
//   NOT on grid.edits, which moves whenever a lot grows (a run cost a grown 512 city with 9 farmsteads about
//   7 ms a tick that way; ENGINEER 3, 2026-12-13):
//     layout     world.layoutVersion: a road, zone or building added or removed (and every undo: restoreTile)
//     rails      world.railVersion + world.freewayVersion: ground track, and a freeway clearing trees
//     fields     world.fieldVersion: trees and water changed by their own tools
//     annex      world.annex.version: land bought
//     buildings  how many buildings there are
//   The countryside's farmsteads: `country`. Nothing is built on land not owned, so it is redone only on `rails`,
//   `fields`, `annex` and how many countryside farmsteads there are: a change in the city leaves it alone.
interface Remembered {
  layout: number; rails: number; fields: number; annex: number; buildings: number;
  cRails: number; cFields: number; cAnnex: number; cFarms: number;
  state: Uint8Array | null; owner: Int32Array | null; country: Uint8Array | null;
  /** The cells each part wrote on its last run. */
  cityCells: number[]; countryCells: number[];
  city: Pick<FarmStatus, 'tiles' | 'alive' | 'farms' | 'aliveFarms' | 'byFarm'>;
  /** How many times either part has been worked out for this world. */
  runs: number;
  status: FarmStatus;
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
 * The farms as the map stands (cached: see Remembered). `state`, `owner` and `country` are the SAME arrays from one
 * run to the next, rewritten in place: do not keep a reference to tell whether something changed (compare
 * `version`, which goes up on every run).
 */
export function farmStatus(world: World): FarmStatus {
  const a = world.annex, outside = a?.farmsteads ?? [];
  let mem = cache.get(world);
  if (!mem) {
    mem = { layout: -1, rails: -1, fields: -1, annex: -1, buildings: -1, cRails: -1, cFields: -1, cAnnex: -1, cFarms: -1, state: null, owner: null, country: null,
      cityCells: [], countryCells: [], city: { tiles: 0, alive: 0, farms: 0, aliveFarms: 0, byFarm: new Map() }, runs: 0, status: NONE };
    cache.set(world, mem);
  }
  const rails = world.railVersion + world.freewayVersion, annex = a?.version ?? 0;
  const cityOld = mem.layout !== world.layoutVersion || mem.rails !== rails || mem.fields !== world.fieldVersion || mem.annex !== annex || mem.buildings !== world.buildings.length;
  const countryOld = mem.cRails !== rails || mem.cFields !== world.fieldVersion || mem.cAnnex !== annex || mem.cFarms !== outside.length;
  if (!cityOld && !countryOld) return mem.status;
  const { width, height } = world.grid, n = width * height, cols = Math.ceil(width / FIELD_CELL), N = FIELD_CELL;
  /** Zero `cells` in each of `arrays`, a row at a time. */
  const wipe = (cells: number[], ...arrays: (Uint8Array | Int32Array)[]): void => {
    for (const cell of cells) {
      const x0 = (cell % cols) * N, y0 = Math.floor(cell / cols) * N, x1 = Math.min(width, x0 + N);
      for (let y = y0; y < Math.min(height, y0 + N); y++) for (const arr of arrays) arr.fill(0, y * width + x0, y * width + x1);
    }
    cells.length = 0;
  };
  const make = (): void => { mem.state ??= new Uint8Array(n); mem.owner ??= new Int32Array(n); mem.country ??= new Uint8Array(n); };

  if (cityOld) {
    mem.layout = world.layoutVersion; mem.rails = rails; mem.fields = world.fieldVersion; mem.annex = annex; mem.buildings = world.buildings.length;
    if (mem.state) wipe(mem.cityCells, mem.state, mem.owner!);
    const c: Remembered['city'] = mem.city = { tiles: 0, alive: 0, farms: 0, aliveFarms: 0, byFarm: new Map() };
    const mine = hasFarmstead(world) ? world.buildings.filter((b) => b.kind === BUILDING_FARMSTEAD) : [];
    c.farms = mine.length;
    if (mine.length > 0) {
      make();
      const state = mem.state!, owner = mem.owner!, cells = mem.cityCells, seen = new Set<number>();
      for (const b of mine) {
        const id = b.ty * width + b.tx + 1, alive = shapeTouchesAccessRoad(world, yard(world, b.tx, b.ty));
        const info: FarmsteadInfo = { fields: 0, alive, incomePerDay: 0, outside: 0 };
        c.byFarm.set(id, info);
        if (alive) c.aliveFarms++;
        for (const cell of farmsteadCells(world, b.tx, b.ty)) {
          if (!cellWithin(world, cell, -1)) { info.outside++; continue; }
          if (!seen.has(cell)) { seen.add(cell); cells.push(cell); }
          if (cellFields(world, cell) === 0) continue;
          const x0 = (cell % cols) * N, y0 = Math.floor(cell / cols) * N;
          for (let k = N + 1; k < N * N; k++) {
            if (inCell[k] === 0) continue;
            const i = (y0 + Math.floor(k / N)) * width + x0 + (k % N);
            // The first farmstead to reach a tile has it, unless a later one is alive and it is not.
            if (state[i] === 0 || (alive && state[i] === 1)) { state[i] = alive ? 2 : 1; owner[i] = id; }
          }
        }
      }
      // Count the fields: only the cells written above can hold one.
      for (const cell of cells) {
        const x0 = (cell % cols) * N, y0 = Math.floor(cell / cols) * N;
        for (let y = y0 + 1; y < Math.min(height, y0 + N); y++) for (let x = x0 + 1; x < Math.min(width, x0 + N); x++) {
          const i = y * width + x;
          if (state[i] === 0) continue;
          c.tiles++;
          if (state[i] === 2) c.alive++;
          c.byFarm.get(owner[i])!.fields++;
        }
      }
      for (const f of c.byFarm.values()) f.incomePerDay = f.alive ? f.fields * BALANCE.farm.incomePerTileDay : 0;
    }
  }

  if (countryOld) {
    mem.cRails = rails; mem.cFields = world.fieldVersion; mem.cAnnex = annex; mem.cFarms = outside.length;
    if (mem.country) wipe(mem.countryCells, mem.country);
    if (a && outside.length > 0) {
      make();
      const far = mem.country!, cells = mem.countryCells, seen = new Set<number>();
      for (const f of outside) {
        const plot = a.plotOf[Math.floor(f.y / a.size) * a.cols + Math.floor(f.x / a.size)];
        if (a.owned[plot] === 1) continue;
        for (const cell of farmsteadCells(world, f.x, f.y)) {
          if (seen.has(cell) || !cellWithin(world, cell, plot)) continue;
          seen.add(cell); cells.push(cell);
          if (cellFields(world, cell) === 0) continue;
          const x0 = (cell % cols) * N, y0 = Math.floor(cell / cols) * N;
          for (let k = N + 1; k < N * N; k++) if (inCell[k] === 1) far[(y0 + Math.floor(k / N)) * width + x0 + (k % N)] = 1;
        }
      }
    }
  }

  mem.runs++;
  const c = mem.city;
  mem.status = c.farms + outside.length === 0 ? NONE
    : { any: true, version: mem.runs, tiles: c.tiles, alive: c.alive, farms: c.farms, aliveFarms: c.aliveFarms, state: mem.state!, owner: mem.owner!, country: mem.country!, byFarm: c.byFarm };
  return mem.status;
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
