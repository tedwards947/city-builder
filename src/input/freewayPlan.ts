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
  reason?: 'blocked' | 'offMap' | 'tooTight' | 'notAnEnd';
}

type Vec = readonly [number, number];
const linkOf = ([x, y]: Vec): number => (x > 0 ? LINK_E : x < 0 ? LINK_W : y > 0 ? LINK_S : LINK_N);
const neg = ([x, y]: Vec): Vec => [-x, -y];

/**
 * The plan for a drag from `start` to `end`. `axis` is the axis of the first
 * leg ('x' or 'y'); null takes the longer way first (Auto mode, where there is
 * no first movement to go by).
 */
export function planFreeway(world: World, start: TilePos, end: TilePos, axis: Axis | null = null): FreewayPlan {
  const plan: FreewayPlan = { units: [], tiles: [], blocked: [], cost: 0, ok: false, affordable: false };
  const { width } = world.grid;
  const inBounds = (x: number, y: number) => world.grid.inBounds(x, y);
  if (!inBounds(start.tx, start.ty)) { plan.reason = 'offMap'; return plan; }

  // The way the first leg runs. A drag that has not left its tile yet runs east.
  const ex = end.tx - start.tx, ey = end.ty - start.ty;
  const first: Axis = axis ?? (Math.abs(ex) >= Math.abs(ey) ? 'x' : 'y');
  let d: Vec = first === 'x' ? [ex < 0 ? -1 : 1, 0] : [0, ey < 0 ? -1 : 1];
  // A still click (no drag) lays a 2×2 block: two pairs (owner 2026-12-01). On open land they run east from
  // the tile clicked, which is the block's north-west tile; on the free end of a run they carry it on two pairs.
  const still = ex === 0 && ey === 0;
  if (still && hasFreeway(world, start.ty * width + start.tx)) {
    for (const v of [[1, 0], [-1, 0], [0, 1], [0, -1]] as const) {
      if (freewayOpenEnd(world, start.ty * width + start.tx, linkOf(v)) >= 0) { d = v; break; }
    }
  }

  // Where the lead line starts, and which side the partner is on.
  let lx = start.tx, ly = start.ty;
  let s: Vec = [-d[1], d[0]];            // the right-hand side of d (screen y grows downward)
  let extending = false, fromCorner = false;
  const si = start.ty * width + start.tx;
  if (hasFreeway(world, si)) {
    // Only the free end of a run can be drawn on from: the new run continues it.
    const other = freewayOpenEnd(world, si, linkOf(d));
    if (other < 0) { plan.reason = 'notAnEnd'; return plan; }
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

  if (still || perp === 0 || perp === 1) {
    // Straight: the pointer is on the lead line or the partner line.
    const last = still ? 1 : Math.max(0, along);
    for (let k = 0; k <= last; k++) {
      const [links, tries] = firstLinks(k);
      pair(k, 0, s, links, tries | (k === last ? linkOf(d) : 0));
    }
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
  }

  // What it covers, what is in the way, and the price.
  for (const u of plan.units) {
    const tiles = freewayShapeTiles(world, u.tx, u.ty, u.shape);
    if (!tiles) { plan.reason ??= 'offMap'; continue; }
    for (const i of tiles) {
      const x = i % width, y = (i - x) / width;
      plan.tiles.push({ tx: x, ty: y });
      if (freewayBlocker(world, x, y) !== null) plan.blocked.push({ tx: x, ty: y });
      plan.cost += BALANCE.freeway.costPerTile * (world.layers.terrain[i] === TERRAIN_WATER ? BALANCE.costs.bridgeMultiplier : 1);
    }
  }
  if (plan.blocked.length > 0) plan.reason ??= 'blocked';
  plan.ok = plan.units.length > 0 && plan.reason === undefined;
  // Political capital for the homes beside it: one quote for the whole drag, so each home is counted once.
  if (plan.ok) plan.pc = pcQuoteMany(world, plan.units.map((u) => ({ type: 'freeway' as const, tx: u.tx, ty: u.ty, shape: u.shape })));
  plan.affordable = plan.ok && freewayUnlocked(world) && world.budget.money >= plan.cost && (plan.pc?.affordable ?? true);
  return plan;
}
