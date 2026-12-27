// Freeways (FREEWAY_DESIGN.md). A freeway is raised: it has its own tile layer,
// `world.layers.freeway`, and the surface game (roads, zones, doors) does not
// see it. This file is the layer only: where a freeway may go, how its tiles
// are stored, laying, joining and removing. Nothing routes on it yet.
//
// A freeway is 2 tiles wide. One line of tiles is the LEAD (the router's line,
// later); the line beside it is the PARTNER (deck only). It is laid in UNITS,
// and a unit is always laid and removed whole:
//   - a PAIR: one lead tile and its partner on one side of it;
//   - a CORNER: a 2×2 block where the run turns a right angle. One tile of the
//     block is the INNER tile (the inside of the bend); the other three are the
//     outer line, joined to each other when the corner is laid.
//
// Each tile's word (16 bits) stores:
//   bits 0–3  the neighbours its own line continues to (LINK_ bits). These are
//             STORED, never worked out from what is next door, so two freeways
//             side by side do not join by accident;
//   bit 4     a freeway is here;
//   bit 5     this is a lead tile (else a partner);
//   bits 6–7  pair: the side its other tile is on (0 N, 1 E, 2 S, 3 W);
//             corner: which quarter of the block is the inner tile;
//   bit 8     this is a corner tile;
//   bits 9–10 corner: which quarter of the block this tile is (0 NW, 1 NE, 2 SW, 3 SE).
//
// Units join only through an OPEN FACE: a pair's two ends, and the two sides of
// a corner block that hold its inner tile. A join links both lines at once, and
// only lead to lead and partner to partner, so a run never branches.
//
// Which of a run's two lines is the lead cannot be seen, and it depends on how the run was drawn (a run that has
// turned a corner has its lead on the other side from a fresh run in the same columns). So two free ends that
// face each other in line may have their leads crossed. The freeway tool joins them all the same: it SWAPS lead
// and partner along the whole of one run first (linkFreeway's `swapped`). Everything that reads the lead (the
// router, pieces, the map's edge points, the art) works it out from the layer, so a swap changes nothing a
// player can see.

import type { World } from './World';
import {
  BUILDING_NONE, ZONE_NONE, RAIL_ELEVATED, RAIL_SURFACE, ROAD_HIGHWAY, TERRAIN_WATER, VEG_NONE,
  FREEWAY_LINKS, FREEWAY_PRESENT, FREEWAY_LEAD, FREEWAY_SIDE_SHIFT, FREEWAY_CORNER, FREEWAY_QUAD_SHIFT,
} from './constants';
import { BALANCE } from '../data/balance';
import { reservedAgainst, connectionTiles } from './connections';

// The same direction bits as sim/rail.ts (LINK_N …). Not imported from there: rail.ts reads the
// traffic data, which reads this file, and these are needed as soon as the file loads.
const LINK_N = 1, LINK_E = 2, LINK_S = 4, LINK_W = 8;

const DIRS = [LINK_N, LINK_E, LINK_S, LINK_W] as const;
const dirIndex = (d: number) => (d === LINK_N ? 0 : d === LINK_E ? 1 : d === LINK_S ? 2 : 3);
const opposite = (d: number) => (d === LINK_N ? LINK_S : d === LINK_S ? LINK_N : d === LINK_E ? LINK_W : LINK_E);
const horizontal = (d: number) => d === LINK_E || d === LINK_W;

/** Neighbour of tile `i` towards `dir` (one LINK_ bit), or -1 off the map. */
function towards(world: World, i: number, dir: number): number {
  const { width, height } = world.grid;
  if (i < 0) return -1;
  const x = i % width;
  if (dir === LINK_N) return i >= width ? i - width : -1;
  if (dir === LINK_S) return i < width * (height - 1) ? i + width : -1;
  if (dir === LINK_E) return x < width - 1 ? i + 1 : -1;
  return x > 0 ? i - 1 : -1;
}

/**
 * What to lay. A pair: the lead tile is at (tx, ty) and `side` (a LINK_ bit)
 * is where its partner goes. A corner: (tx, ty) is the block's north-west
 * tile, `inner` is the quarter on the inside of the bend (0 NW, 1 NE, 2 SW,
 * 3 SE), and `leadInner` says whether the lead line takes the inside.
 */
export type FreewayShape =
  | { kind: 'pair'; side: number }
  | { kind: 'corner'; inner: number; leadInner: boolean };

/** Whether a freeway stands over tile `i`. */
export function hasFreeway(world: World, i: number): boolean {
  return i >= 0 && (world.layers.freeway[i] & FREEWAY_PRESENT) !== 0;
}

/** Whether tile `i` is a lead tile of a freeway. */
export function isFreewayLead(world: World, i: number): boolean {
  return i >= 0 && (world.layers.freeway[i] & (FREEWAY_PRESENT | FREEWAY_LEAD)) === (FREEWAY_PRESENT | FREEWAY_LEAD);
}

/** Whether tile `i` is part of a freeway corner block. */
export function isFreewayCorner(world: World, i: number): boolean {
  return hasFreeway(world, i) && (world.layers.freeway[i] & FREEWAY_CORNER) !== 0;
}

/** The neighbours the line on tile `i` continues to, as LINK_ bits (0 with no freeway). */
export function freewayLinks(world: World, i: number): number {
  return hasFreeway(world, i) ? world.layers.freeway[i] & FREEWAY_LINKS : 0;
}

/** For a tile of a pair: the side (a LINK_ bit) its other tile is on. 0 for a corner tile or no freeway. */
export function freewaySide(world: World, i: number): number {
  if (!hasFreeway(world, i) || isFreewayCorner(world, i)) return 0;
  return DIRS[(world.layers.freeway[i] >> FREEWAY_SIDE_SHIFT) & 3];
}

/**
 * Every tile of the unit that tile `i` is part of (its pair, or its 2×2
 * corner block), lead tiles first. Empty with no freeway. These are laid and
 * removed together.
 */
export function freewayUnit(world: World, i: number): number[] {
  if (!hasFreeway(world, i)) return [];
  const f = world.layers.freeway[i];
  let tiles: number[];
  if (f & FREEWAY_CORNER) {
    const { width } = world.grid;
    const q = (f >> FREEWAY_QUAD_SHIFT) & 3;
    const nw = i - (q & 1) - (q >> 1) * width;
    tiles = [nw, nw + 1, nw + width, nw + width + 1];
  } else {
    tiles = [i, towards(world, i, freewaySide(world, i))];
  }
  tiles = tiles.filter((t) => hasFreeway(world, t));
  return [...tiles.filter((t) => isFreewayLead(world, t)), ...tiles.filter((t) => !isFreewayLead(world, t))];
}

/**
 * If the unit of tile `i` can be joined towards `dir` through tile `i`, the
 * other tile of that face (the one of the other line); else -1. A pair is
 * open at its two ends; a corner block on the two sides that hold its inner
 * tile.
 */
function openFace(world: World, i: number, dir: number): number {
  if (!hasFreeway(world, i)) return -1;
  const f = world.layers.freeway[i];
  if (!(f & FREEWAY_CORNER)) {
    const side = freewaySide(world, i);
    return dir === side || dir === opposite(side) ? -1 : towards(world, i, side);
  }
  const q = (f >> FREEWAY_QUAD_SHIFT) & 3, inner = (f >> FREEWAY_SIDE_SHIFT) & 3;
  const qx = q & 1, qy = q >> 1, nx = inner & 1, ny = inner >> 1;
  if (horizontal(dir)) {
    if (dir !== (nx === 0 ? LINK_W : LINK_E) || qx !== nx) return -1;
    return towards(world, i, qy === 0 ? LINK_S : LINK_N);
  }
  if (dir !== (ny === 0 ? LINK_N : LINK_S) || qy !== ny) return -1;
  return towards(world, i, qx === 0 ? LINK_E : LINK_W);
}

/**
 * A free end of a run: if the unit of tile `i` is open towards `dir` through
 * tile `i` and nothing is joined there yet, the other tile of that face;
 * else -1. Where a piece that ends a run (a freeway end) meets it.
 */
export function freewayOpenEnd(world: World, i: number, dir: number): number {
  const other = openFace(world, i, dir);
  return other >= 0 && (world.layers.freeway[i] & dir) === 0 ? other : -1;
}

/** The tile of the unit of `i` that is the same line as the neighbour towards `dir` would join, or -1 if the unit is closed that way. */
function faceTile(world: World, i: number, dir: number): number {
  for (const t of freewayUnit(world, i)) if (openFace(world, t, dir) >= 0) return t;
  return -1;
}

/**
 * Whether the unit of tile `i` can be joined to the unit next to it towards
 * `dir` (a LINK_ bit). Both must be open on that face, in line with each
 * other, lead facing lead and partner facing partner, and not yet joined.
 */
export function canLinkFreeway(world: World, i: number, dir: number, crossed = false): boolean {
  const a = faceTile(world, i, dir);
  if (a < 0) return false;
  const back = opposite(dir);
  const b = towards(world, a, dir);
  const a2 = openFace(world, a, dir), b2 = openFace(world, b, back);
  if (a2 < 0 || b2 < 0 || towards(world, a2, dir) !== b2) return false;
  if ((world.layers.freeway[a] & dir) !== 0) return false;
  if (isFreewayLead(world, a) === isFreewayLead(world, b)) return true;
  // `crossed`: lead facing partner will do, if the other unit's run can have its lines swapped (it is another run).
  return crossed && !freewayRunTiles(world, b).has(a);
}

/** Every tile, both lines, of the run the unit of tile `i` is part of: the units joined to it, end to end. */
export function freewayRunTiles(world: World, i: number): Set<number> {
  const out = new Set<number>(), todo = [i];
  while (todo.length > 0) {
    const t = todo.pop()!;
    if (t < 0 || out.has(t)) continue;
    for (const u of freewayUnit(world, t)) {
      if (out.has(u)) continue;
      out.add(u);
      const links = world.layers.freeway[u] & FREEWAY_LINKS;
      for (const d of DIRS) if (links & d) todo.push(towards(world, u, d));
    }
  }
  return out;
}

/**
 * Join the unit of tile `i` to the unit next to it towards `dir`: both lines
 * are linked. False (and nothing changes) if they cannot be joined
 * (canLinkFreeway). With `swapped` given, two ends whose leads are crossed are
 * joined too: lead and partner are first swapped along the whole run of the
 * other unit, and its tiles are added to `swapped` (swapFreewayLines puts them back).
 */
export function linkFreeway(world: World, i: number, dir: number, swapped?: number[]): boolean {
  if (!canLinkFreeway(world, i, dir)) {
    if (!swapped || !canLinkFreeway(world, i, dir, true)) return false;
    const run = [...freewayRunTiles(world, towards(world, faceTile(world, i, dir), dir))];
    swapFreewayLines(world, run);
    swapped.push(...run);
  }
  const a = faceTile(world, i, dir), back = opposite(dir);
  const b = towards(world, a, dir), a2 = openFace(world, a, dir), b2 = towards(world, a2, dir);
  const fw = world.layers.freeway;
  fw[a] |= dir; fw[a2] |= dir; fw[b] |= back; fw[b2] |= back;
  world.freewayVersion++;
  for (const t of [a, a2, b, b2]) markDirty(world, t);
  return true;
}

function markDirty(world: World, i: number): void {
  const { width } = world.grid;
  world.grid.markDirty(i % width, (i - (i % width)) / width);
}

/** Why a freeway tile cannot go over a tile, or null if it can. */
export type FreewayBlocker = 'offMap' | 'blocked' | 'hasFreeway';

/**
 * Whether a freeway tile can go over (tx, ty), and if not, why. It passes
 * over land, water, any road and ground track. 'blocked': a building, a zone,
 * an outside connection's tile, or elevated track (owner 2026-11-29: a
 * freeway and an elevated line block each other). 'hasFreeway': one is there.
 */
export function freewayBlocker(world: World, tx: number, ty: number): FreewayBlocker | null {
  if (!world.grid.inBounds(tx, ty)) return 'offMap';
  const L = world.layers;
  const i = world.grid.idx(tx, ty);
  if (L.freeway[i] & FREEWAY_PRESENT) return 'hasFreeway';
  if (L.building[i] !== BUILDING_NONE || L.zone[i] !== ZONE_NONE) return 'blocked';
  if (L.rail[i] & RAIL_ELEVATED) return 'blocked';
  // An outside connection's tile takes its own kind only: a freeway may stand on a freeway point's mouth, nothing else's.
  if (reservedAgainst(world, i, 'freeway')) return 'blocked';
  return null;
}

/** The (x, y) of every tile `shape` covers when laid at (tx, ty): a pair's lead then its partner, or a corner's four quarters in order. */
function shapeCells(tx: number, ty: number, shape: FreewayShape): [number, number][] {
  if (shape.kind === 'corner') return [[tx, ty], [tx + 1, ty], [tx, ty + 1], [tx + 1, ty + 1]];
  const s = shape.side;
  return [[tx, ty], [tx + (s === LINK_E ? 1 : s === LINK_W ? -1 : 0), ty + (s === LINK_S ? 1 : s === LINK_N ? -1 : 0)]];
}

/** The tiles `shape` would cover laid at (tx, ty), or null if any is off the map. */
export function freewayShapeTiles(world: World, tx: number, ty: number, shape: FreewayShape): number[] | null {
  const cells = shapeCells(tx, ty, shape);
  if (cells.some(([x, y]) => !world.grid.inBounds(x, y))) return null;
  return cells.map(([x, y]) => world.grid.idx(x, y));
}

/** Why `shape` cannot be laid at (tx, ty) (the first tile's reason, freewayBlocker), or null if it can. */
export function freewayShapeBlocker(world: World, tx: number, ty: number, shape: FreewayShape): FreewayBlocker | null {
  if (shape.kind === 'pair' ? !DIRS.includes(shape.side as 1) : !(shape.inner >= 0 && shape.inner <= 3)) return 'blocked';
  for (const [x, y] of shapeCells(tx, ty, shape)) {
    const why = freewayBlocker(world, x, y);
    if (why) return why;
  }
  return null;
}

/**
 * Money to lay `shape` at (tx, ty): BALANCE.freeway.costPerTile for each
 * tile, times the bridge multiplier for a tile over water (its pillars stand
 * in it). Null if it cannot go there.
 */
export function freewayBuildCost(world: World, tx: number, ty: number, shape: FreewayShape): number | null {
  if (freewayShapeBlocker(world, tx, ty, shape) !== null) return null;
  let cost = 0;
  for (const i of freewayShapeTiles(world, tx, ty, shape)!) {
    cost += BALANCE.freeway.costPerTile * (world.layers.terrain[i] === TERRAIN_WATER ? BALANCE.costs.bridgeMultiplier : 1);
  }
  return cost;
}

/** Swap lead and partner on `tiles`: all of a run (freewayRunTiles), or the lead line stops being one line. */
export function swapFreewayLines(world: World, tiles: readonly number[]): void {
  for (const t of tiles) if (hasFreeway(world, t)) { world.layers.freeway[t] ^= FREEWAY_LEAD; markDirty(world, t); }
  world.freewayVersion++;
}

/**
 * Lay `shape` at (tx, ty); false if it cannot go there. Trees under it go;
 * a road or ground track under it stays. The new unit is joined to nothing
 * (linkFreeway), except a corner's own outer line.
 */
export function layFreeway(world: World, tx: number, ty: number, shape: FreewayShape): boolean {
  if (freewayShapeBlocker(world, tx, ty, shape) !== null) return false;
  const tiles = freewayShapeTiles(world, tx, ty, shape)!;
  const fw = world.layers.freeway;
  if (shape.kind === 'pair') {
    fw[tiles[0]] = FREEWAY_PRESENT | FREEWAY_LEAD | (dirIndex(shape.side) << FREEWAY_SIDE_SHIFT);
    fw[tiles[1]] = FREEWAY_PRESENT | (dirIndex(opposite(shape.side)) << FREEWAY_SIDE_SHIFT);
  } else {
    const inner = shape.inner, far = 3 - inner;   // `far` is the outside of the bend, where the outer line turns
    for (let q = 0; q < 4; q++) {
      const lead = (q === inner) === shape.leadInner;
      let links = 0;
      if (q !== inner) {
        // The outer line: each end tile joins the turning tile, and it joins both.
        for (const o of q === far ? [0, 1, 2, 3].filter((k) => k !== inner && k !== far) : [far]) {
          links |= (o & 1) !== (q & 1) ? ((o & 1) > (q & 1) ? LINK_E : LINK_W) : (o >> 1) > (q >> 1) ? LINK_S : LINK_N;
        }
      }
      fw[tiles[q]] = FREEWAY_PRESENT | FREEWAY_CORNER | (lead ? FREEWAY_LEAD : 0) | (inner << FREEWAY_SIDE_SHIFT) | (q << FREEWAY_QUAD_SHIFT) | links;
    }
  }
  for (const i of tiles) { world.layers.vegetation[i] = VEG_NONE; markDirty(world, i); }
  world.freewayVersion++;
  return true;
}

/**
 * Every unit that goes when the unit over tile `i` is taken down: that unit, and with it any unit left covering
 * ONE tile of a freeway point's mouth (sim/connections.ts). A deck covers both tiles of a mouth or neither
 * (planFreeway's 'halfMouth'), so where two units cover a mouth between them, taking one takes the other.
 * Empty with no freeway on `i`.
 */
function unitsToRemove(world: World, i: number): number[][] {
  const first = freewayUnit(world, i);
  if (first.length === 0) return [];
  const units = [first];
  const gone = new Set(first);
  const mouths = world.connections.filter((c) => c.kind === 'freeway').map((c) => connectionTiles(world, c));
  for (let grew = mouths.length > 0; grew;) {
    grew = false;
    for (const [a, b] of mouths) {
      const left = gone.has(a) && !gone.has(b) ? b : gone.has(b) && !gone.has(a) ? a : -1;
      if (left < 0 || !hasFreeway(world, left)) continue;
      const unit = freewayUnit(world, left);
      units.push(unit);
      for (const t of unit) gone.add(t);
      grew = true;
    }
  }
  return units;
}

/**
 * Take down the freeway unit over (tx, ty): the whole pair or corner block.
 * The units it was joined to lose that join and become open ends. What is
 * under it is not touched. False if no freeway is there. A unit that would be
 * left covering half of a freeway point's mouth goes with it (unitsToRemove).
 */
export function removeFreeway(world: World, tx: number, ty: number): boolean {
  if (!world.grid.inBounds(tx, ty)) return false;
  const units = unitsToRemove(world, world.grid.idx(tx, ty));
  if (units.length === 0) return false;
  for (const unit of units) removeUnit(world, unit);
  world.freewayVersion++;
  return true;
}

function removeUnit(world: World, unit: number[]): void {
  const fw = world.layers.freeway;
  for (const t of unit) {
    for (const d of DIRS) {
      if (!(fw[t] & d)) continue;
      const n = towards(world, t, d);
      if (n >= 0 && !unit.includes(n)) { fw[n] &= ~opposite(d); markDirty(world, n); }
    }
  }
  for (const t of unit) { fw[t] = 0; markDirty(world, t); }
}

/**
 * What a cloverleaf (a `size` × `size` block anchored at (tx, ty); sim/freewayPieces.ts) placed OVER what is
 * already there would replace (owner, 2026-12-04), as a rail station drops onto existing track:
 *   freeway  deck tiles in its footprint that it takes over: straight pairs of a run that crosses (or ends in)
 *            the block along its MIDDLE two rows or its middle two columns, where a side takes a run's end.
 *            Once they are gone, what is left of the run ends at the block's side, in line, and joins it.
 *            A freeway BEND too (owner, 2026-12-27): a corner block standing exactly on the block's middle 2×2
 *            goes with the straight pairs of its two arms, and what is left of each arm ends at its side.
 *   highway  highway road tiles on those middle rows or columns: the road is cut to the block's sides, which
 *            each take a highway, so its traffic passes through the cloverleaf.
 * Any other freeway (off the middle, a corner block anywhere but the exact middle) or road in the footprint is
 * not replaceable: it blocks.
 */
export function cloverleafReplaces(world: World, tx: number, ty: number, size: number): { freeway: number[]; highway: number[] } {
  const out = { freeway: [] as number[], highway: [] as number[] };
  const { width } = world.grid, L = world.layers, m = size / 2 - 1;
  const mid = (d: number): boolean => d === m || d === m + 1;
  // A bend: one corner block exactly on the middle 2×2 (all four tiles, and the same block).
  if (world.grid.inBounds(tx + m, ty + m) && world.grid.inBounds(tx + m + 1, ty + m + 1)) {
    const c = (ty + m) * width + tx + m, block = [c, c + 1, c + width, c + width + 1];
    if (block.every((i) => isFreewayCorner(world, i))) {
      const unit = freewayUnit(world, c);
      if (unit.length === 4 && block.every((i) => unit.includes(i))) out.freeway.push(...block);
    }
  }
  for (let dy = 0; dy < size; dy++) for (let dx = 0; dx < size; dx++) {
    if (!world.grid.inBounds(tx + dx, ty + dy) || !(mid(dx) || mid(dy))) continue;
    const i = (ty + dy) * width + tx + dx;
    if (hasFreeway(world, i) && !isFreewayCorner(world, i)) {
      // Its partner must be in the same band: a pair lying across the middle rows (same column), or across the middle columns.
      const side = freewaySide(world, i);
      const across = side === LINK_N || side === LINK_S;
      const p = across ? dy + (side === LINK_S ? 1 : -1) : dx + (side === LINK_E ? 1 : -1);
      if (across ? mid(dy) && mid(p) : mid(dx) && mid(p)) out.freeway.push(i);
    }
    if (L.roadClass[i] === ROAD_HIGHWAY && (L.rail[i] & RAIL_SURFACE) === 0) out.highway.push(i);
  }
  return out;
}

/**
 * What a freeway end (a 2×2 block anchored at (tx, ty), turned `rot`; sim/freewayPieces.ts) placed OVER the end
 * of a run would replace (owner, 2026-12-04): the four deck tiles of the run's LAST TWO pairs, when its block
 * is exactly on them and faces the run. The pairs must be straight, lie across the block, and be joined to each
 * other and to a third straight pair beyond (the run's new end, which the piece then joins); the outer pair must
 * be the run's free end. Anything else: nothing (and the freeway in the footprint blocks, as before).
 */
export function freewayEndReplaces(world: World, tx: number, ty: number, rot: number): number[] {
  const r = rot & 3, { width } = world.grid, fw = world.layers.freeway;
  const turn = (dx: number, dy: number): [number, number] => (r === 0 ? [dx, dy] : r === 1 ? [-dy, dx] : r === 2 ? [-dx, -dy] : [dy, -dx]);
  const dirOf = (dx: number, dy: number) => (dx > 0 ? LINK_E : dx < 0 ? LINK_W : dy > 0 ? LINK_S : LINK_N);
  const at = (dx: number, dy: number): number => {
    const [x, y] = turn(dx, dy);
    return world.grid.inBounds(tx + x, ty + y) ? (ty + y) * width + tx + x : -1;
  };
  const run = dirOf(...turn(1, 0)), across = dirOf(...turn(0, 1));   // towards the run; from a pair's row-0 tile to its other tile
  for (let c = 0; c <= 2; c++) {
    const a = at(c, 0);
    if (a < 0 || at(c, 1) < 0 || !hasFreeway(world, a) || isFreewayCorner(world, a) || freewaySide(world, a) !== across) return [];
  }
  if (freewayOpenEnd(world, at(0, 0), opposite(run)) !== at(0, 1)) return [];
  if (!(fw[at(0, 0)] & run) || !(fw[at(1, 0)] & run)) return [];
  return [at(0, 0), at(0, 1), at(1, 0), at(1, 1)];
}

/** What the replaced deck tiles are worth against the price of the piece that replaces them (a cloverleaf, a freeway end): what they cost to lay (BALANCE.freeway.costPerTile each; a cloverleaf stands on land). */
export function replacedDeckRefund(tiles: number): number {
  return tiles * BALANCE.freeway.costPerTile;
}

/**
 * The unit of tile `i` (and any unit that goes with it, unitsToRemove) and every tile joined to them from outside:
 * what removeFreeway changes. Empty with no freeway.
 */
export function freewayRemovalTiles(world: World, i: number): number[] {
  const unit = unitsToRemove(world, i).flat();
  const out = [...unit];
  for (const t of unit) {
    for (const d of DIRS) {
      const n = world.layers.freeway[t] & d ? towards(world, t, d) : -1;
      if (n >= 0 && !out.includes(n)) out.push(n);
    }
  }
  return out;
}

const upkeepCache = new WeakMap<World, { version: number; upkeep: number }>();

/** Upkeep a game day of a freeway run of `tiles` tiles (both lines counted), for the tool's preview. */
export function freewayRunUpkeepPerDay(tiles: number): number {
  return tiles * BALANCE.freeway.maintenancePerTile * BALANCE.ticksPerDay;
}

/** Upkeep of all freeway per economy tick (BALANCE.freeway.maintenancePerTile for each tile). Recounted only after a freeway changes. */
export function freewayMaintenance(world: World): number {
  const hit = upkeepCache.get(world);
  if (hit && hit.version === world.freewayVersion) return hit.upkeep;
  const fw = world.layers.freeway;
  let tiles = 0;
  for (let i = 0; i < fw.length; i++) if (fw[i] & FREEWAY_PRESENT) tiles++;
  const upkeep = tiles * BALANCE.freeway.maintenancePerTile;
  upkeepCache.set(world, { version: world.freewayVersion, upkeep });
  return upkeep;
}

// ── The unlock ───────────────────────────────────────────────────────────────

/**
 * Set to skip the population unlock: main.ts sets it with ?debug=true, so a
 * freeway can be tried on any city.
 */
export const freewayUnlock = { skip: false };

/** Residents a city must have had before freeways and their pieces can be built (BALANCE.freeway.unlockPopulation; 0 = no lock). */
export function freewayUnlockPopulation(): number {
  const need = BALANCE.freeway.unlockPopulation;
  return need > 0 ? need : 0;
}

/**
 * Whether the city may build freeways yet: once its population has reached
 * the unlock (the highest it has been credited for counts, so it stays
 * unlocked if the city shrinks), as leisure buildings and capstones unlock.
 */
export function freewayUnlocked(world: World): boolean {
  if (freewayUnlock.skip) return true;
  const need = freewayUnlockPopulation();
  return need <= 0 || Math.max(world.stats.population, world.politics.peakPopulation) >= need;
}
