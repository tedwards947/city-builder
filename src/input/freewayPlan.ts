// The freeway tool's plan (FREEWAY_DESIGN.md, the drag tool): from the tile a
// drag (or, in Auto mode, a first click) started on to the tile it is on now,
// which freeway units would be laid, how they join, what they cost and what is
// in the way. Pure: it reads the world and changes nothing. The preview and the
// build both use it, so what the player sees is what is built.
//
// The pointer draws the LEAD line; the partner line goes beside it:
//   - a fresh run puts the partner on the right of the way it is drawn
//     (drawn east, the partner is to the south);
//   - a drag that starts on the free end of a run CONTINUES that run and keeps
//     its sides, whichever of its two tiles the pointer is on.
// A click with no drag lays a 2×2 block (two pairs), or carries a run on by two pairs.
// A drag is straight, or has ONE right-angle corner (a 2×2 block): the first
// leg runs along the axis the pointer first moved on, the second leg ends in
// line with the pointer. More corners take more drags. Right angles only, and
// two corners need at least MIN_STRAIGHT straight pairs between them.

import type { World } from '../sim/World';
import { BALANCE } from '../data/balance';
import { TERRAIN_WATER } from '../sim/constants';
import {
  freewayBlocker, freewayOpenEnd, freewayShapeTiles, freewayUnlocked, hasFreeway, isFreewayCorner, isFreewayLead,
  type FreewayShape,
} from '../sim/freeway';
import type { Axis, TilePos } from './dragPath';
import { pcQuoteMany, type PcQuote } from '../sim/politics';
import { connectionTiles } from '../sim/connections';

const LINK_N = 1, LINK_E = 2, LINK_S = 4, LINK_W = 8;
/** Straight pairs a run needs between two corners (owner 2026-11-29: right angles only, 2 straight tiles between corners). */
export const MIN_STRAIGHT = 2;

/** One unit of a plan, as BuildFreewayCommand takes it. */
export interface FreewayPlanUnit {
  tx: number; ty: number;
  shape: FreewayShape;
  /** Directions (LINK_ bits) it must join in: the unit before it in the plan, or the run it continues. */
  links: number;
  /** Directions it joins in if something is there to join: the far end meeting another run. */
  tryLinks: number;
}

export interface FreewayPlan {
  units: FreewayPlanUnit[];
  /** Every tile the plan covers, both lines. */
  tiles: TilePos[];
  /** The tiles of those something stands on (a building, a zone, elevated track, a freeway). */
  blocked: TilePos[];
  cost: number;
  /** It can be laid: something to lay, nothing in the way, on the map, corners far enough apart. */
  ok: boolean;
  /** `ok`, the city has unlocked freeways, and it has the money and the political capital. */
  affordable: boolean;
  /** The political capital the whole plan costs (sim/politics.ts pcQuoteMany); only when `ok`. */
  pc?: PcQuote;
  /** Why it is not `ok`, for the preview's label. */
  reason?: 'blocked' | 'offMap' | 'tooTight' | 'notAnEnd' | 'touching';
}

/** Whether the planned tiles cover one tile of some freeway point's mouth and not the other. */
function halfOnMouth(world: World, planned: ReadonlySet<number>): boolean {
  for (const c of world.connections) {
    if (c.kind !== 'freeway') continue;
    const [a, b] = connectionTiles(world, c);
    if (planned.has(a) !== planned.has(b)) return true;
  }
  return false;
}

/** How near (in tiles, each way) a start must be to the free end of a run to start on that end instead. */
export const SNAP_TILES = 2;

/**
 * Where a drag or click that starts on `start` really starts: on the nearest free end of a run within
 * SNAP_TILES tiles each way, if there is one; else on `start` itself. A start on a freeway tile is not moved.
 */
export function freewaySnapStart(world: World, start: TilePos): TilePos {
  const { width } = world.grid;
  if (!world.grid.inBounds(start.tx, start.ty) || hasFreeway(world, start.ty * width + start.tx)) return start;
  let best: TilePos = start, bestDist = Infinity;
  for (let dy = -SNAP_TILES; dy <= SNAP_TILES; dy++) {
    for (let dx = -SNAP_TILES; dx <= SNAP_TILES; dx++) {
      const x = start.tx + dx, y = start.ty + dy;
      if (!world.grid.inBounds(x, y)) continue;
      const i = y * width + x;
      if (!hasFreeway(world, i)) continue;
      if (![LINK_N, LINK_E, LINK_S, LINK_W].some((dir) => freewayOpenEnd(world, i, dir) >= 0)) continue;
      const dist = Math.abs(dx) + Math.abs(dy);
      if (dist < bestDist) { bestDist = dist; best = { tx: x, ty: y }; }
    }
  }
  return best;
}

type Vec = readonly [number, number];
const linkOf = ([x, y]: Vec): number => (x > 0 ? LINK_E : x < 0 ? LINK_W : y > 0 ? LINK_S : LINK_N);
const neg = ([x, y]: Vec): Vec => [-x, -y];

/**
 * The plan for a drag from `start` to `end`. `axis` is the axis of the first
 * leg ('x' or 'y'); null takes the longer way first (Auto mode, where there is
 * no first movement to go by).
 */
export function planFreeway(world: World, start: TilePos, end: TilePos, axis: Axis | null = null, otherSide = false): FreewayPlan {
  const rawStart = start;
  const plan: FreewayPlan = { units: [], tiles: [], blocked: [], cost: 0, ok: false, affordable: false };
  const { width } = world.grid;
  const inBounds = (x: number, y: number) => world.grid.inBounds(x, y);
  if (!inBounds(start.tx, start.ty)) { plan.reason = 'offMap'; return plan; }

  // A still click (no drag) lays a 2×2 block: two pairs (owner 2026-12-01). On open land they run east from
  // the tile clicked, which is the block's north-west tile; on the free end of a run they carry it on two pairs.
  const still = end.tx === start.tx && end.ty === start.ty;
  // A start beside the free end of a run starts ON that end (owner 2026-12-03): the run is carried on, not begun
  // again a tile off it.
  start = freewaySnapStart(world, start);

  // The way the first leg runs. A drag that has not left its tile yet runs east.
  const ex = end.tx - start.tx, ey = end.ty - start.ty;
  const first: Axis = axis ?? (Math.abs(ex) >= Math.abs(ey) ? 'x' : 'y');
  let d: Vec = first === 'x' ? [ex < 0 ? -1 : 1, 0] : [0, ey < 0 ? -1 : 1];

  // Where the lead line starts, and which side the partner is on.
  let lx = start.tx, ly = start.ty;
  let s: Vec = otherSide ? [d[1], -d[0]] : [-d[1], d[0]];   // the right-hand side of d (screen y grows downward), unless asked for the other
  let extending = false, fromCorner = false;
  const si = start.ty * width + start.tx;
  let endOther = -1;
  if (hasFreeway(world, si)) {
    // Only the free end of a run can be drawn on from, and the new run leaves it the way the end faces:
    // dragging straight on carries the run on, dragging sideways makes a corner. (An end open two ways, a
    // lone pair, goes the way the pointer went.)
    let best = -Infinity;
    let open: Vec | null = null;
    for (const v of [[1, 0], [-1, 0], [0, 1], [0, -1]] as const) {
      if (freewayOpenEnd(world, si, linkOf(v)) < 0) continue;
      const toward = v[0] * ex + v[1] * ey;
      if (toward > best) { best = toward; open = v; }
    }
    if (!open) { plan.reason = 'notAnEnd'; return plan; }
    d = open;
    const other = freewayOpenEnd(world, si, linkOf(d));
    endOther = other;
    const lead = isFreewayLead(world, si) ? si : other, partner = lead === si ? other : si;
    s = [(partner % width) - (lead % width), Math.floor(partner / width) - Math.floor(lead / width)];
    lx = (lead % width) + d[0]; ly = Math.floor(lead / width) + d[1];
    extending = true;
    fromCorner = isFreewayCorner(world, si);
  }

  // The pointer in the run's own coordinates: `along` the first leg from the first new lead tile, `perp` towards the partner side.
  const px = end.tx - lx, py = end.ty - ly;
  const along = px * d[0] + py * d[1], perp = px * s[0] + py * s[1];
  const at = (k: number, r: number): [number, number] => [lx + k * d[0] + r * s[0], ly + k * d[1] + r * s[1]];
  const back = linkOf(neg(d));
  const pair = (k: number, r: number, side: Vec, links: number, tryLinks: number): void => {
    const [x, y] = at(k, r);
    plan.units.push({ tx: x, ty: y, shape: { kind: 'pair', side: linkOf(side) }, links, tryLinks });
  };
  // The first unit joins the run it continues; a fresh run joins a free end behind it if one happens to be there.
  const firstLinks = (n: number) => (n > 0 ? [back, 0] : extending ? [back, 0] : [0, back]);

  // The far end of the plan: its last lead and partner tiles and the way it is heading (for a run it meets there).
  let farLead: [number, number], farPartner: [number, number], farDir: Vec;
  if (still || perp === 0 || perp === 1) {
    // Straight: the pointer is on the lead line or the partner line.
    const last = still ? 1 : Math.max(0, along);
    for (let k = 0; k <= last; k++) {
      const [links, tries] = firstLinks(k);
      pair(k, 0, s, links, tries | (k === last ? linkOf(d) : 0));
    }
    farLead = at(last, 0); farPartner = at(last, 1); farDir = d;
  } else {
    // One corner. Turning towards the partner side, the lead line takes the outside of the bend;
    // turning away from it, the inside.
    const toPartner = perp >= 2;
    const d2: Vec = toPartner ? s : neg(s);
    const m = Math.max(0, toPartner ? along - 1 : along);     // pairs before the corner block
    if (fromCorner && m < MIN_STRAIGHT) plan.reason = 'tooTight';
    for (let k = 0; k < m; k++) { const [links, tries] = firstLinks(k); pair(k, 0, s, links, tries); }
    // The block: columns m and m + 1 of both lines. Its inner tile is in the first column, on the side it turns to.
    const corners = [at(m, 0), at(m + 1, 0), at(m, 1), at(m + 1, 1)];
    const nx = Math.min(...corners.map((c) => c[0])), ny = Math.min(...corners.map((c) => c[1]));
    const [ix, iy] = at(m, toPartner ? 1 : 0);
    const [links, tries] = firstLinks(m);
    plan.units.push({ tx: nx, ty: ny, shape: { kind: 'corner', inner: (ix - nx) + 2 * (iy - ny), leadInner: !toPartner }, links, tryLinks: tries });
    // The second leg, from just past the block to the pointer's row. Its lead column is the block's far
    // column when the lead went round the outside, its near one when it took the inside.
    const col = toPartner ? m + 1 : m, side: Vec = toPartner ? neg(d) : d;
    const from = toPartner ? 2 : -1, to = perp, step = toPartner ? 1 : -1;
    const back2 = linkOf(neg(d2));
    for (let r = from; toPartner ? r <= to : r >= to; r += step) pair(col, r, side, back2, r === to ? linkOf(d2) : 0);
    farLead = at(col, to); farPartner = at(toPartner ? m : m + 1, to); farDir = d2;
  }

  // What it covers, what is in the way, and the price.
  const planned = new Set<number>();
  for (const u of plan.units) {
    const tiles = freewayShapeTiles(world, u.tx, u.ty, u.shape);
    if (!tiles) { plan.reason ??= 'offMap'; continue; }
    for (const i of tiles) {
      const x = i % width, y = (i - x) / width;
      plan.tiles.push({ tx: x, ty: y });
      planned.add(i);
      if (freewayBlocker(world, x, y) !== null) plan.blocked.push({ tx: x, ty: y });
      plan.cost += BALANCE.freeway.costPerTile * (world.layers.terrain[i] === TERRAIN_WATER ? BALANCE.costs.bridgeMultiplier : 1);
    }
  }
  if (plan.blocked.length > 0) plan.reason ??= 'blocked';

  // A freeway may not lie edge to edge with another without joining it (owner 2026-12-03): two decks that
  // touch but do not join look joined and carry nothing across. The only freeway tiles a plan may touch are
  // the end it carries on from, and a free end it meets in line at either of its own ends (which it joins).
  if (plan.reason === undefined) {
    const joined = new Set<number>();
    if (extending) { joined.add(si); joined.add(endOther); }
    const meets = (lead: [number, number], partner: [number, number], dir: Vec): void => {
      const a = [lead[0] + dir[0], lead[1] + dir[1]], b = [partner[0] + dir[0], partner[1] + dir[1]];
      if (!inBounds(a[0], a[1]) || !inBounds(b[0], b[1])) return;
      const ai = a[1] * width + a[0], bi = b[1] * width + b[0];
      if (isFreewayLead(world, ai) && freewayOpenEnd(world, ai, linkOf(neg(dir))) === bi) { joined.add(ai); joined.add(bi); }
    };
    meets(farLead, farPartner, farDir);
    if (!extending) meets(at(0, 0), at(0, 1), neg(d));
    touching: for (const i of planned) {
      const x = i % width, y = (i - x) / width;
      for (const [nx, ny] of [[x - 1, y], [x + 1, y], [x, y - 1], [x, y + 1]]) {
        if (!inBounds(nx, ny)) continue;
        const ni = ny * width + nx;
        if (hasFreeway(world, ni) && !planned.has(ni) && !joined.has(ni)) { plan.reason = 'touching'; plan.blocked.push({ tx: x, ty: y }); break touching; }
      }
    }
  }
  plan.ok = plan.units.length > 0 && plan.reason === undefined;
  // Political capital for the homes beside it: one quote for the whole drag, so each home is counted once.
  if (plan.ok) plan.pc = pcQuoteMany(world, plan.units.map((u) => ({ type: 'freeway' as const, tx: u.tx, ty: u.ty, shape: u.shape })));
  plan.affordable = plan.ok && freewayUnlocked(world) && world.budget.money >= plan.cost && (plan.pc?.affordable ?? true);
  // A fresh run that would touch another without joining may line up with it with its partner on the other
  // side (a run drawn towards a free end from the far side has its right hand on the wrong side of it).
  if (plan.reason === 'touching' && !extending && !otherSide) {
    const flipped = planFreeway(world, rawStart, end, axis, true);
    if (flipped.ok) return flipped;
  }
  // The same for a freeway point's mouth at the map's edge (sim/connections.ts): a fresh run that would cover
  // only one of its two tiles joins nothing, so it is planned with its partner on the other side if that covers both.
  if (plan.ok && !extending && !otherSide && halfOnMouth(world, planned)) {
    const flipped = planFreeway(world, rawStart, end, axis, true);
    if (flipped.ok && !halfOnMouth(world, new Set(flipped.tiles.map((t) => t.ty * width + t.tx)))) return flipped;
  }
  return plan;
}
