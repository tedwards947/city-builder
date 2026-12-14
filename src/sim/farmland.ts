// Farmsteads and their fields (EXPANSION_DESIGN.md; owner 2026-12-13: farm option C, "farmsteads"). Numbers in
// BALANCE.farm. Nothing here is saved: fields follow from where the farmsteads stand and what the land is.
//
//   Field grid   One grid over the whole map, cells of FIELD_CELL (16) tiles. A cell is a field 16 × 16 at most:
//                there are no track lanes between the fields any more (owner, 2026-12-15: they looked like
//                roads and joined nothing). The renderer draws a hedgerow along the cells' edges.
//   Farmstead    A 2×2 building (BUILDING_FARMSTEAD), placed like any other. It WORKS the four cells that meet
//                at one corner of the grid (cornerCells; fewer at the map's edge). Which corner: of the four
//                round it, the one that gives it the most new field tiles when it is placed, the nearest on a
//                tie (planFarmstead; kept in world.farmPlans and saved). A farmstead with nothing kept (one
//                from the countryside, or from a save before this) has the corner nearest its middle.
//   Whole cells  A farmstead works a cell only when ALL of the cell is the city's land (owner, 2026-12-14: no
//                field is cut off at a plot's border). A cell that crosses the border lies idle until the rest
//                is bought; Inspect says how many do (FarmsteadInfo.outside).
//   Driveway     Placed away from a road, a farmstead lays a dirt driveway to the nearest street or avenue
//                within BALANCE.farm.drivewayReach tiles, over clear land the city owns (planFarmstead; kept
//                in world.farmPlans). It is the farmstead's road: no traffic uses it, nothing grows along it,
//                it costs nothing. It is not a tile of anything: it holds while every tile of it up to the
//                road is still clear. Build over one and it is cut (the farmstead is then cut off, unless a
//                street was what was built: then it ends there); the bulldozer takes it away.
//   Fields       A tile is a FIELD when it is in a cell a farmstead works, is dry, clear and empty (farmable),
//                no driveway, and has at least two field tiles beside it (no crumbs: a lone tile
//                among trees is no field; worked out until none is left). No list of them is kept: build on one and it is
//                a field no more; clear the land again and it is one again; bulldoze the farmstead and its
//                fields go (a cell another farmstead also works keeps them).
//   Alive        A farmstead with a street or an avenue beside it, or at the end of its driveway, is ALIVE, and so are its fields. A field tile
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
import { shapeTouchesAccessRoad, touchesAccessRoad } from './serviceValue';

/** Side of a field-grid cell, in tiles. */
export const FIELD_CELL = 16;

/**
 * Always false: there are no farm tracks now (fields fill their cells; hedgerows are drawn on the cells' edges).
 * Kept so the renderer builds until it stops asking.
 */
export function isFarmTrack(_x: number, _y: number): boolean {
  return false;
}

/** Whether a field can be on tile `i` as the map stands: dry, clear and empty. */
export function farmable(world: World, i: number): boolean {
  const l = world.layers;
  return l.terrain[i] !== TERRAIN_WATER && l.zone[i] === ZONE_NONE && l.roadClass[i] === ROAD_NONE && l.building[i] === 0
    && l.vegetation[i] === VEG_NONE && (l.rail[i] & RAIL_GROUND) === 0;
}

/** The field cells (cy × cols + cx, with cols = ceil(width / FIELD_CELL)) that meet at grid corner `corner` (gy × (cols + 1) + gx): four, or fewer at the map's edge. */
export function cornerCells(world: World, corner: number): number[] {
  const cols = Math.ceil(world.grid.width / FIELD_CELL), rows = Math.ceil(world.grid.height / FIELD_CELL);
  const cx = corner % (cols + 1), cy = (corner - cx) / (cols + 1), out: number[] = [];
  for (let y = cy - 1; y <= cy; y++) for (let x = cx - 1; x <= cx; x++) {
    if (x >= 0 && y >= 0 && x < cols && y < rows) out.push(y * cols + x);
  }
  return out;
}

/** The grid corner nearest the middle of a farmstead whose anchor (north-west) tile is (tx, ty). */
export function nearestCorner(world: World, tx: number, ty: number): number {
  const cols = Math.ceil(world.grid.width / FIELD_CELL);
  return Math.round((ty + 1) / FIELD_CELL) * (cols + 1) + Math.round((tx + 1) / FIELD_CELL);
}

/**
 * The field cells worked by a farmstead whose anchor tile is (tx, ty): those round the corner kept for it
 * (world.farmPlans), else round the corner nearest its middle.
 */
export function farmsteadCells(world: World, tx: number, ty: number): number[] {
  const plan = world.farmPlans.get(ty * world.grid.width + tx);
  return cornerCells(world, plan ? plan.corner : nearestCorner(world, tx, ty));
}

export interface FarmsteadInfo {
  /** Its field tiles (a tile two farmsteads work counts for the one that is alive, else the first). */
  fields: number;
  /** Whether a street or an avenue is beside it, or at the end of its driveway. */
  alive: boolean;
  /** Whether its road is at the end of a driveway (not beside it). */
  driveway: boolean;
  /** Whether another farmstead works one of its cells too. */
  shares: boolean;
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
  /** Per tile: 1 where a driveway runs (one that reaches a road). */
  drive: Uint8Array;
  /** City farmstead (anchor tile + 1) → what it has. */
  byFarm: Map<number, FarmsteadInfo>;
}

const NONE: FarmStatus = { any: false, version: 0, tiles: 0, alive: 0, farms: 0, aliveFarms: 0, state: new Uint8Array(0), owner: new Int32Array(0), country: new Uint8Array(0), drive: new Uint8Array(0), byFarm: new Map() };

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
 * Works out the field tiles of `cell` into `inCell` and returns how many: every tile that is dry, clear and
 * empty, no country road and not one `skip` picks, less the CRUMBS: a tile with fewer than two field tiles beside
 * it is no field, and so on until none is left (a farm among trees is solid blocks of crop, not speckle: owner,
 * 2026-12-14).
 */
function cellFields(world: World, cell: number, skip: ((i: number) => boolean) | null = null): number {
  const { width, height } = world.grid, cols = Math.ceil(width / FIELD_CELL), lanes = world.annex?.roads;
  const x0 = (cell % cols) * FIELD_CELL, y0 = Math.floor(cell / cols) * FIELD_CELL, N = FIELD_CELL;
  inCell.fill(0);
  let left = 0;
  for (let ly = 0; ly < N && y0 + ly < height; ly++) for (let lx = 0; lx < N && x0 + lx < width; lx++) {
    const i = (y0 + ly) * width + x0 + lx;
    if (farmable(world, i) && !(lanes && lanes[i] === 1) && !(skip && skip(i))) { inCell[ly * N + lx] = 1; left++; }
  }
  for (let again = left > 0; again;) {
    again = false;
    for (let k = 0; k < N * N; k++) {
      if (inCell[k] === 0) continue;
      const beside = (k >= N ? inCell[k - N] : 0) + (k + N < N * N ? inCell[k + N] : 0) + (k % N > 0 ? inCell[k - 1] : 0) + (k % N < N - 1 ? inCell[k + 1] : 0);
      if (beside < 2) { inCell[k] = 0; left--; again = true; }
    }
  }
  return left;
}

/** Whether the city owns tile `i` (always, with no land to buy). */
function owned(world: World, i: number): boolean {
  const a = world.annex;
  if (!a) return true;
  const x = i % world.grid.width, y = (i - x) / world.grid.width;
  return a.owned[a.plotOf[Math.floor(y / a.size) * a.cols + Math.floor(x / a.size)]] === 1;
}

/** Whether a driveway can run over tile `i`: the city's land, dry, with nothing on it (a tree stops a new one, not one already laid). */
function driveable(world: World, i: number, trees: boolean): boolean {
  const l = world.layers;
  return l.terrain[i] !== TERRAIN_WATER && l.zone[i] === ZONE_NONE && l.roadClass[i] === ROAD_NONE && l.building[i] === 0
    && (l.rail[i] & RAIL_GROUND) === 0 && (trees || l.vegetation[i] === VEG_NONE) && owned(world, i);
}

/**
 * The driveway a farmstead anchored at (tx, ty) would lay: the shortest way from beside its yard to a tile beside
 * a street or an avenue, over clear land the city owns, at most BALANCE.farm.drivewayReach tiles. Yard end first.
 * Empty if a road is beside the yard already (no driveway needed); null if none can be laid.
 */
export function drivewayFor(world: World, tx: number, ty: number): number[] | null {
  const { width, height } = world.grid, y4 = yard(world, tx, ty);
  if (shapeTouchesAccessRoad(world, y4)) return [];
  const reach = Math.max(0, Math.round(BALANCE.farm.drivewayReach));
  const from = new Map<number, number>(), queue: number[] = [], depth = new Map<number, number>();
  const visit = (i: number, back: number, d: number): void => {
    if (from.has(i) || y4.includes(i) || !driveable(world, i, false)) return;
    from.set(i, back); depth.set(i, d); queue.push(i);
  };
  const around = (i: number, each: (j: number) => void): void => {
    const x = i % width, y = (i - x) / width;
    if (y > 0) each(i - width);
    if (x < width - 1) each(i + 1);
    if (y < height - 1) each(i + width);
    if (x > 0) each(i - 1);
  };
  for (const i of y4) around(i, (j) => visit(j, -1, 1));
  for (let h = 0; h < queue.length; h++) {
    const i = queue[h], d = depth.get(i)!;
    if (touchesAccessRoad(world, i % width, (i - (i % width)) / width)) {
      const path: number[] = [];
      for (let j = i; j >= 0; j = from.get(j)!) path.push(j);
      return path.reverse();
    }
    if (d < reach) around(i, (j) => visit(j, i, d + 1));
  }
  return null;
}

/** How much of the driveway kept for a farmstead holds: its tiles up to the first beside a road, or none if it is cut before one. */
function liveDriveway(world: World, drive: readonly number[]): number[] {
  const { width } = world.grid;
  for (let k = 0; k < drive.length; k++) {
    const i = drive[k];
    if (!driveable(world, i, true)) return [];
    if (touchesAccessRoad(world, i % width, (i - (i % width)) / width)) return drive.slice(0, k + 1);
  }
  return [];
}

/** The cells the city's farmsteads work now (whole cells of the city's land), but for the one anchored at tile `but`. */
function workedCells(world: World, but: number): Set<number> {
  const out = new Set<number>(), { width } = world.grid;
  for (const b of world.buildings) {
    if (b.kind !== BUILDING_FARMSTEAD || b.ty * width + b.tx === but) continue;
    for (const cell of farmsteadCells(world, b.tx, b.ty)) if (cellWithin(world, cell, -1)) out.add(cell);
  }
  return out;
}

export interface FarmsteadPlan {
  /** The grid corner it would work round (see cornerCells). */
  corner: number;
  /** The field tiles it would add: in whole cells of the city's land no farmstead works now, less its yard and driveway. */
  newFields: number;
  /** Whether a street or an avenue is beside its yard. */
  beside: boolean;
  /** The tiles its driveway would take, yard end first (empty when `beside`, or when none can be laid). */
  driveway: number[];
  /** Whether it would have a road: beside it, or by the driveway. */
  connected: boolean;
}

/**
 * What a farmstead placed with its anchor at (tx, ty) would get, as the map stands (the placement itself is not
 * checked: World.checkPlacement does that). Pure: for the preview, and what PlaceBuildingCommand keeps.
 * The corner: of the four grid corners round the cell its middle is in, the one whose cells give the most new
 * field tiles; on a tie the nearest to its middle. So a farmstead rarely ends with no field (owner, 2026-12-15:
 * one on clear owned grass had none, because every cell at its nearest corner crossed the plot's border).
 */
export function planFarmstead(world: World, tx: number, ty: number): FarmsteadPlan {
  const { width, height } = world.grid, cols = Math.ceil(width / FIELD_CELL), rows = Math.ceil(height / FIELD_CELL);
  const path = drivewayFor(world, tx, ty), driveway = path ?? [];
  const skip = new Set<number>([...yard(world, tx, ty), ...driveway]);
  const taken = workedCells(world, ty * width + tx);
  const fields = new Map<number, number>();
  // A corner is judged on the land as it lies, its own yard and driveway not taken off: a tile or two of yard is
  // no reason to work a corner farther away.
  const free = (cell: number): boolean => !taken.has(cell) && cellWithin(world, cell, -1);
  const cellNew = (cell: number): number => {
    let v = fields.get(cell);
    if (v === undefined) { v = free(cell) ? cellFields(world, cell) : 0; fields.set(cell, v); }
    return v;
  };
  const mx = tx + 1, my = ty + 1, gx0 = Math.min(cols - 1, Math.floor(mx / FIELD_CELL)), gy0 = Math.min(rows - 1, Math.floor(my / FIELD_CELL));
  let corner = nearestCorner(world, tx, ty), best = -1, bestFar = Infinity;
  for (let gy = gy0; gy <= gy0 + 1; gy++) for (let gx = gx0; gx <= gx0 + 1; gx++) {
    const c = gy * (cols + 1) + gx, far = (gx * FIELD_CELL - mx) ** 2 + (gy * FIELD_CELL - my) ** 2;
    let n = 0;
    for (const cell of cornerCells(world, c)) n += cellNew(cell);
    if (n > best || (n === best && far < bestFar)) { best = n; bestFar = far; corner = c; }
  }
  let newFields = 0;
  for (const cell of cornerCells(world, corner)) if (free(cell)) newFields += cellFields(world, cell, (i) => skip.has(i));
  return { corner, newFields, beside: path !== null && path.length === 0, driveway, connected: path !== null };
}

/** The field tiles a farmstead placed with its anchor at (tx, ty) would add (planFarmstead's count). */
export function newFieldsIfPlaced(world: World, tx: number, ty: number): number {
  return planFarmstead(world, tx, ty).newFields;
}

/** The anchor tile of the farmstead whose driveway (one that reaches a road) runs over tile `i`, or -1. */
export function drivewayAt(world: World, i: number): number {
  if (world.farmPlans.size === 0) return -1;
  for (const [anchor, plan] of world.farmPlans) {
    if (!plan.drive.includes(i) || world.layers.building[anchor] !== BUILDING_FARMSTEAD || world.buildingAnchorAt(anchor) !== anchor) continue;
    if (liveDriveway(world, plan.drive).includes(i)) return anchor;
  }
  return -1;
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
  state: Uint8Array | null; owner: Int32Array | null; country: Uint8Array | null; drive: Uint8Array | null;
  /** The cells each part wrote on its last run, and the driveway tiles the city's part did. */
  cityCells: number[]; countryCells: number[]; driveTiles: number[];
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
    mem = { layout: -1, rails: -1, fields: -1, annex: -1, buildings: -1, cRails: -1, cFields: -1, cAnnex: -1, cFarms: -1, state: null, owner: null, country: null, drive: null,
      cityCells: [], countryCells: [], driveTiles: [], city: { tiles: 0, alive: 0, farms: 0, aliveFarms: 0, byFarm: new Map() }, runs: 0, status: NONE };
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
  const make = (): void => { mem.state ??= new Uint8Array(n); mem.owner ??= new Int32Array(n); mem.country ??= new Uint8Array(n); mem.drive ??= new Uint8Array(n); };

  if (cityOld) {
    mem.layout = world.layoutVersion; mem.rails = rails; mem.fields = world.fieldVersion; mem.annex = annex; mem.buildings = world.buildings.length;
    if (mem.state) wipe(mem.cityCells, mem.state, mem.owner!);
    if (mem.drive) { for (const i of mem.driveTiles) mem.drive[i] = 0; mem.driveTiles.length = 0; }
    const c: Remembered['city'] = mem.city = { tiles: 0, alive: 0, farms: 0, aliveFarms: 0, byFarm: new Map() };
    const mine = hasFarmstead(world) ? world.buildings.filter((b) => b.kind === BUILDING_FARMSTEAD) : [];
    c.farms = mine.length;
    if (mine.length > 0) {
      make();
      const state = mem.state!, owner = mem.owner!, drive = mem.drive!, cells = mem.cityCells, seen = new Map<number, FarmsteadInfo>();
      // The driveways first: no field is on one, whoever works the cell.
      const byDrive = new Set<number>();
      for (const b of mine) {
        const anchor = b.ty * width + b.tx, plan = world.farmPlans.get(anchor);
        if (!plan || plan.drive.length === 0 || shapeTouchesAccessRoad(world, yard(world, b.tx, b.ty))) continue;
        const live = liveDriveway(world, plan.drive);
        if (live.length === 0) continue;
        byDrive.add(anchor);
        for (const i of live) if (drive[i] === 0) { drive[i] = 1; mem.driveTiles.push(i); }
      }
      const onDrive = mem.driveTiles.length > 0 ? (i: number): boolean => drive[i] === 1 : null;
      for (const b of mine) {
        const id = b.ty * width + b.tx + 1, driveway = byDrive.has(id - 1), alive = driveway || shapeTouchesAccessRoad(world, yard(world, b.tx, b.ty));
        const info: FarmsteadInfo = { fields: 0, alive, driveway, shares: false, incomePerDay: 0, outside: 0 };
        c.byFarm.set(id, info);
        if (alive) c.aliveFarms++;
        for (const cell of farmsteadCells(world, b.tx, b.ty)) {
          if (!cellWithin(world, cell, -1)) { info.outside++; continue; }
          const other = seen.get(cell);
          if (other) { other.shares = true; info.shares = true; } else { seen.set(cell, info); cells.push(cell); }
          if (cellFields(world, cell, onDrive) === 0) continue;
          const x0 = (cell % cols) * N, y0 = Math.floor(cell / cols) * N;
          for (let k = 0; k < N * N; k++) {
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
        for (let y = y0; y < Math.min(height, y0 + N); y++) for (let x = x0; x < Math.min(width, x0 + N); x++) {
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
          for (let k = 0; k < N * N; k++) if (inCell[k] === 1) far[(y0 + Math.floor(k / N)) * width + x0 + (k % N)] = 1;
        }
      }
    }
  }

  mem.runs++;
  const c = mem.city;
  mem.status = c.farms + outside.length === 0 ? NONE
    : { any: true, version: mem.runs, tiles: c.tiles, alive: c.alive, farms: c.farms, aliveFarms: c.aliveFarms, state: mem.state!, owner: mem.owner!, country: mem.country!, drive: mem.drive!, byFarm: c.byFarm };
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

/** world.farmPlans for a save: [anchor, corner, ...driveway tiles] for each farmstead standing (entries left by bulldozed ones are dropped). */
export function packFarmPlans(world: World): number[][] {
  const out: number[][] = [];
  for (const [anchor, plan] of world.farmPlans) {
    if (world.layers.building[anchor] === BUILDING_FARMSTEAD && world.buildingAnchorAt(anchor) === anchor) out.push([anchor, plan.corner, ...plan.drive]);
  }
  return out.sort((p, q) => p[0] - q[0]);
}

/** Saved farm plans read back. Anything damaged is left out (that farmstead then works round its nearest corner, with no driveway). */
export function unpackFarmPlans(world: World, raw: unknown): Map<number, { corner: number; drive: number[] }> {
  const out = new Map<number, { corner: number; drive: number[] }>();
  if (!Array.isArray(raw)) return out;
  const { width, height } = world.grid, n = width * height;
  const corners = (Math.ceil(width / FIELD_CELL) + 1) * (Math.ceil(height / FIELD_CELL) + 1);
  for (const row of raw) {
    if (!Array.isArray(row) || row.length < 2 || row.length > 2 + 64) continue;
    const [anchor, corner, ...drive] = row.map(Number);
    if (!Number.isInteger(anchor) || anchor < 0 || anchor >= n || !Number.isInteger(corner) || corner < 0 || corner >= corners) continue;
    if (drive.some((i) => !Number.isInteger(i) || i < 0 || i >= n)) continue;
    out.set(anchor, { corner, drive });
  }
  return out;
}
