// The freeway tool's plan (FREEWAY_DESIGN.md, the drag tool): from the tile a
// drag (or, in Auto mode, a first click) started on to the tile it is on now,
// which freeway units would be laid, how they join, what they cost and what is
// in the way. Pure: it reads the world and changes nothing. The preview and the
// build both use it, so what the player sees is what is built.
//
// The pointer draws the LEAD line; the partner line goes beside it:
//   - a fresh run puts the partner south of a lead line drawn east or west, and
//     east of one drawn north or south: where the press showed it, so the run
//     grows from the pressed block whichever way it is drawn;
//   - a drag that starts on the free end of a run CONTINUES that run and keeps
//     its sides, whichever of its two tiles the pointer is on.
// A click with no drag lays a 2×2 block (two pairs), or carries a run on by two pairs.
// A drag is straight, has ONE right-angle corner (a 2×2 block), or has TWO that
// turn opposite ways: a jog, an S or Z, which ends on a line parallel to the
// one it began on (owner 2026-12-05). The first leg runs along the axis the
// pointer first moved on, and the last leg ends in line with the pointer.
// Which of the L and the jog a drag gets follows the pointer's trail: where it
// left the first leg's line is where the jog turns off it. More corners take
// more drags. Right angles only. A corner drawn off the end of a corner block
// needs MIN_STRAIGHT straight pairs first; the two corners of one jog may
// stand back to back (the tightest jog moves the freeway two tiles sideways).

import type { World } from '../sim/World';
import { BALANCE } from '../data/balance';
import { TERRAIN_WATER } from '../sim/constants';
import {
  freewayBlocker, freewayOpenEnd, freewayShapeTiles, freewayUnlocked, hasFreeway, isFreewayCorner, isFreewayLead, freewayRunTiles,
  type FreewayShape,
} from '../sim/freeway';
import type { Axis, TilePos } from './dragPath';
import { freewayPieceSeats, FREEWAY_GAP_MAX } from '../sim/freewayPieces';
import { pcQuoteMany, type PcQuote } from '../sim/politics';
import { connectionTiles } from '../sim/connections';

const LINK_N = 1, LINK_E = 2, LINK_S = 4, LINK_W = 8;
/** Straight pairs a run needs between two corners (owner 2026-11-29: right angles only, 2 straight tiles between corners). */
export const MIN_STRAIGHT = 2;
/** Columns the pointer must be past a jog's first corner block before the drag is a jog and not an L: room for the second block's far column and two pairs. */
export const JOG_AHEAD = 4;
/** Columns the pointer must have run along the last leg's line (within a row of where it is now) before the drag is a jog: a pointer going straight across from start to end, on the slant, gets an L. */
export const JOG_SETTLED = 3;
/** How near (in tiles, each way) a fresh run that would touch a freeway looks for that freeway's free end, to jog out of it instead. */
export const JOG_REACH = 6;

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
  reason?: 'blocked' | 'offMap' | 'tooTight' | 'notAnEnd' | 'touching' | 'halfMouth';
}

/** The mouth tile the planned tiles cover of a freeway point whose other mouth tile they do not; -1 if none. */
function halfOnMouth(world: World, planned: ReadonlySet<number>): number {
  for (const c of world.connections) {
    if (c.kind !== 'freeway') continue;
    const [a, b] = connectionTiles(world, c);
    if (planned.has(a) !== planned.has(b)) return planned.has(a) ? a : b;
  }
  return -1;
}

/** How near (in tiles, each way) a start must be to the free end of a run to start on that end instead. */
export const SNAP_TILES = 2;

/**
 * Where a drag or click that starts on `start` really starts: on the nearest free end of a run within
 * SNAP_TILES tiles each way, if there is one; else on `start` itself. A start on a freeway tile is not moved.
 */
export function freewaySnapStart(world: World, start: TilePos, reach = SNAP_TILES): TilePos {
  const { width } = world.grid;
  if (!world.grid.inBounds(start.tx, start.ty) || hasFreeway(world, start.ty * width + start.tx)) return start;
  let best: TilePos = start, bestDist = Infinity;
  for (let dy = -reach; dy <= reach; dy++) {
    for (let dx = -reach; dx <= reach; dx++) {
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
 * no first movement to go by). `trail` is the tiles the pointer has been on,
 * in order (a drag); it decides between an L and a jog, and where the jog
 * turns. Without one, only a start that was moved onto a run's end from off
 * its line jogs (the run is carried on beside where the drag began).
 */
export function planFreeway(world: World, start: TilePos, end: TilePos, axis: Axis | null = null, otherSide = false, trail: readonly TilePos[] | null = null, reach = SNAP_TILES, closeGap = true, upToEnd = true): FreewayPlan {
  const rawStart = start;
  // A drag that ends ON another run (its free end's own tile, or a tile or two into it) is drawn up to that
  // end, which is how many people draw a join (owner's play, 2026-12-24). Only if that plan can be laid.
  if (upToEnd && world.grid.inBounds(end.tx, end.ty) && world.grid.inBounds(start.tx, start.ty) && hasFreeway(world, end.ty * world.grid.width + end.tx) && (end.tx !== start.tx || end.ty !== start.ty)) {
    const dx = end.tx - start.tx, dy = end.ty - start.ty;
    const steps: [number, number][] = Math.abs(dx) >= Math.abs(dy) ? [[Math.sign(dx), 0], [0, Math.sign(dy)]] : [[0, Math.sign(dy)], [Math.sign(dx), 0]];
    for (const [sx, sy] of steps) {
      if (sx === 0 && sy === 0) continue;
      for (let back = 1; back <= 3; back++) {
        const to = { tx: end.tx - sx * back, ty: end.ty - sy * back };
        if (!world.grid.inBounds(to.tx, to.ty) || (to.tx === start.tx && to.ty === start.ty)) break;
        if (hasFreeway(world, to.ty * world.grid.width + to.tx)) continue;
        const short = planFreeway(world, start, to, axis, otherSide, trail, reach, closeGap, false);
        if (short.ok) return short;
        break;
      }
    }
  }
  const plan: FreewayPlan = { units: [], tiles: [], blocked: [], cost: 0, ok: false, affordable: false };
  const { width } = world.grid;
  const inBounds = (x: number, y: number) => world.grid.inBounds(x, y);
  if (!inBounds(start.tx, start.ty)) { plan.reason = 'offMap'; return plan; }

  // A still click (no drag) lays a 2×2 block: two pairs (owner 2026-12-01). On open land they run east from
  // the tile clicked, which is the block's north-west tile; on the free end of a run they carry it on two pairs.
  const still = end.tx === start.tx && end.ty === start.ty;
  // A start beside the free end of a run starts ON that end (owner 2026-12-03): the run is carried on, not begun
  // again a tile off it.
  start = freewaySnapStart(world, start, reach);

  // The way the first leg runs. A drag that has not left its tile yet runs east.
  const ex = end.tx - start.tx, ey = end.ty - start.ty;
  const first: Axis = axis ?? (Math.abs(ex) >= Math.abs(ey) ? 'x' : 'y');
  let d: Vec = first === 'x' ? [ex < 0 ? -1 : 1, 0] : [0, ey < 0 ? -1 : 1];

  // Where the lead line starts, and which side the partner is on.
  let lx = start.tx, ly = start.ty;
  // A fresh run keeps its partner on the side the press showed (the 2×2 block under a still pointer), whichever
  // way it is then drawn, so the first step of a drag never moves it (owner 2026-12-05): SOUTH of the lead row
  // for a run east or west, EAST of the lead column for a run north or south. Unless asked for the other side.
  const shown: Vec = d[0] !== 0 ? [0, 1] : [1, 0];
  let s: Vec = otherSide ? neg(shown) : shown;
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

  // The far end of the plan: its last lead and partner tiles and the way it is heading (for a run it meets there).
  let farLead: [number, number] = [lx, ly], farPartner: [number, number] = [lx + s[0], ly + s[1]], farDir: Vec = d;
  const firstAt = (k: number, r: number): [number, number] => [lx + k * d[0] + r * s[0], ly + k * d[1] + r * s[1]];

  /**
   * One leg from (ox, oy) heading `dd` with its partner on side `ss`, and what follows it: straight to the
   * pointer if it is on the leg's two rows; else `m` pairs (as many as reach the pointer's column, unless
   * `jogAt` gives fewer), a corner block, and the rest. After the first corner of a jog the rest is another
   * such leg, which turns back the way the first one ran.
   */
  const leg = (ox: number, oy: number, dd: Vec, ss: Vec, isFirst: boolean, jogAt: number | null): void => {
    const at = (k: number, r: number): [number, number] => [ox + k * dd[0] + r * ss[0], oy + k * dd[1] + r * ss[1]];
    const px = end.tx - ox, py = end.ty - oy;
    const along = px * dd[0] + py * dd[1], perp = px * ss[0] + py * ss[1];
    const back = linkOf(neg(dd));
    // The first unit joins the run it continues; a fresh run joins a free end behind it if one happens to be there.
    const linksOf = (n: number): [number, number] => (n > 0 || !isFirst || extending ? [back, 0] : [0, back]);
    const pair = (k: number, r: number, side: Vec, links: number, tryLinks: number): void => {
      const [x, y] = at(k, r);
      plan.units.push({ tx: x, ty: y, shape: { kind: 'pair', side: linkOf(side) }, links, tryLinks });
    };
    if ((isFirst && still) || perp === 0 || perp === 1) {
      // Straight: the pointer is on the lead line or the partner line.
      const last = isFirst && still ? 1 : Math.max(0, along);
      for (let k = 0; k <= last; k++) {
        const [links, tries] = linksOf(k);
        pair(k, 0, ss, links, tries | (k === last ? linkOf(dd) : 0));
      }
      farLead = at(last, 0); farPartner = at(last, 1); farDir = dd;
      return;
    }
    // A corner. Turning towards the partner side, the lead line takes the outside of the bend;
    // turning away from it, the inside.
    const toPartner = perp >= 2;
    const d2: Vec = toPartner ? ss : neg(ss);
    const m = jogAt ?? Math.max(0, toPartner ? along - 1 : along);     // pairs before the corner block
    if (isFirst && fromCorner && m < MIN_STRAIGHT) plan.reason = 'tooTight';
    for (let k = 0; k < m; k++) { const [links, tries] = linksOf(k); pair(k, 0, ss, links, tries); }
    // The block: columns m and m + 1 of both lines. Its inner tile is in the first column, on the side it turns to.
    const corners = [at(m, 0), at(m + 1, 0), at(m, 1), at(m + 1, 1)];
    const nx = Math.min(...corners.map((c) => c[0])), ny = Math.min(...corners.map((c) => c[1]));
    const [ix, iy] = at(m, toPartner ? 1 : 0);
    const [links, tries] = linksOf(m);
    plan.units.push({ tx: nx, ty: ny, shape: { kind: 'corner', inner: (ix - nx) + 2 * (iy - ny), leadInner: !toPartner }, links, tryLinks: tries });
    // The next leg, from just past the block. Its lead column is the block's far column when the lead went
    // round the outside, its near one when it took the inside.
    const col = toPartner ? m + 1 : m, side: Vec = toPartner ? neg(dd) : dd;
    if (jogAt !== null) {
      const [x, y] = at(col, toPartner ? 2 : -1);
      leg(x, y, d2, side, false, null);
      return;
    }
    // An L: straight on to the pointer's row.
    const from = toPartner ? 2 : -1, to = perp, step = toPartner ? 1 : -1;
    const back2 = linkOf(neg(d2));
    for (let r = from; toPartner ? r <= to : r >= to; r += step) pair(col, r, side, back2, r === to ? linkOf(d2) : 0);
    farLead = at(col, to); farPartner = at(toPartner ? m : m + 1, to); farDir = d2;
  };

  // An L or a jog? In the first leg's own coordinates (`along` it from the first new lead tile, `perp` towards
  // the partner side): the jog's first block stands where the pointer's trail last left the leg's two rows,
  // and the drag is a jog once the pointer is JOG_AHEAD columns past it and has run JOG_SETTLED columns along
  // the line it is on now. With no trail, only a start that was moved onto the run's end from off its line
  // jogs, at once.
  let jogAt: number | null = null;
  {
    const coords = (t: TilePos): [number, number] => [(t.tx - lx) * d[0] + (t.ty - ly) * d[1], (t.tx - lx) * s[0] + (t.ty - ly) * s[1]];
    const [along, perp] = coords(end);
    if (!still && perp !== 0 && perp !== 1) {
      const toPartner = perp >= 2;
      const points = trail && trail.length > 0 ? trail : [rawStart];
      let left: number | null = null;                        // the column the trail last left the leg's rows at
      for (let i = points.length - 1; i >= 0; i--) {
        const [a, r] = coords(points[i]);
        if (r === 0 || r === 1) { left = a; break; }
      }
      let m: number | null = left === null ? 0 : trail && trail.length > 1 ? Math.max(0, toPartner ? left - 1 : left) : null;
      if (m !== null && fromCorner) m = Math.max(m, MIN_STRAIGHT);
      let settled = true;
      if (trail && trail.length > 1) {
        let entered = along;                                 // the column the trail came to the pointer's line at, to stay
        for (let i = points.length - 1; i >= 0; i--) {
          const [a, r] = coords(points[i]);
          if (Math.abs(r - perp) > 1) break;
          entered = a;
        }
        // And it crossed from the first line to this one steeply (no shallower than one row a column): a slant is no jog.
        settled = along - entered >= JOG_SETTLED && (left === null || entered - left <= Math.abs(perp));
      }
      if (m !== null && settled && along >= m + JOG_AHEAD) jogAt = m;
    }
  }
  leg(lx, ly, d, s, true, jogAt);

  // A run drawn to within 1 or 2 tiles (FREEWAY_GAP_MAX) of a standing cloverleaf or freeway end, in line with a
  // side of it that takes a run, is carried up to the piece (owner 2026-12-10: a run that stopped one tile short
  // of a cloverleaf joined nothing, and the gap was hard to see). The extra pairs are part of the plan: its
  // price, its preview and its one undo step. Only over clear tiles that touch no other freeway; if the plan
  // cannot be laid or paid for with them, it is planned again without (`closeGap` false).
  let extended = false;
  if (closeGap && plan.reason === undefined && plan.units.length > 0) {
    const mine = new Set<number>();
    for (const u of plan.units) for (const i of freewayShapeTiles(world, u.tx, u.ty, u.shape) ?? []) mine.add(i);
    const seats: [[number, number], [number, number], number][] = [];
    for (const b of world.buildings) seats.push(...freewayPieceSeats(b.tx, b.ty, b.kind, b.rot ?? 0));
    const same = (p: [number, number], x: number, y: number) => p[0] === x && p[1] === y;
    const carryOn = (lead: [number, number], partner: [number, number], dir: Vec): void => {
      if (seats.length === 0) return;
      const add: [number, number][] = [];
      for (let g = 1; g <= FREEWAY_GAP_MAX; g++) {
        const ax = lead[0] + dir[0] * g, ay = lead[1] + dir[1] * g, bx = partner[0] + dir[0] * g, by = partner[1] + dir[1] * g;
        if (!inBounds(ax, ay) || !inBounds(bx, by)) return;
        // Both tiles clear, and beside no freeway but this plan's own.
        for (const [x, y] of [[ax, ay], [bx, by]]) {
          const i = y * width + x;
          if (hasFreeway(world, i) || mine.has(i) || freewayBlocker(world, x, y) !== null) return;
          for (const [nx, ny] of [[x - 1, y], [x + 1, y], [x, y - 1], [x, y + 1]]) {
            if (inBounds(nx, ny) && hasFreeway(world, ny * width + nx) && !mine.has(ny * width + nx)) return;
          }
        }
        add.push([ax, ay]);
        const seat = seats.some(([a, b, towards]) => towards === linkOf(dir) && ((same(a, ax, ay) && same(b, bx, by)) || (same(a, bx, by) && same(b, ax, ay))));
        if (!seat) continue;
        const side = linkOf([partner[0] - lead[0], partner[1] - lead[1]] as Vec);
        for (const [x, y] of add) {
          plan.units.push({ tx: x, ty: y, shape: { kind: 'pair', side }, links: linkOf(neg(dir)), tryLinks: 0 });
          mine.add(y * width + x); mine.add((y + partner[1] - lead[1]) * width + x + partner[0] - lead[0]);
        }
        extended = true;
        return;
      }
    };
    carryOn(farLead, farPartner, farDir);
    if (!extending) carryOn(firstAt(0, 0), firstAt(0, 1), neg(d));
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
      if (freewayOpenEnd(world, ai, linkOf(neg(dir))) !== bi) return;
      // In line with a free end. Its lead may be on the other side (it cannot be seen): the build swaps that
      // run's lines to join it (sim/freeway.ts linkFreeway), unless it is the very run this one is carried on from.
      if (isFreewayLead(world, ai) || !extending || !freewayRunTiles(world, ai).has(si)) { joined.add(ai); joined.add(bi); }
    };
    meets(farLead, farPartner, farDir);
    if (!extending) meets(firstAt(0, 0), firstAt(0, 1), neg(d));
    touching: for (const i of planned) {
      const x = i % width, y = (i - x) / width;
      for (const [nx, ny] of [[x - 1, y], [x + 1, y], [x, y - 1], [x, y + 1]]) {
        if (!inBounds(nx, ny)) continue;
        const ni = ny * width + nx;
        if (hasFreeway(world, ni) && !planned.has(ni) && !joined.has(ni)) { plan.reason = 'touching'; plan.blocked.push({ tx: x, ty: y }); break touching; }
      }
    }
  }
  // A freeway point's mouth at the map's edge is two tiles (sim/connections.ts). A plan that covers one and not
  // the other joins nothing and leaves the mouth half under a deck, so it is refused: a fresh run, a run
  // carried on from an end, and either partner side alike (ENG2's fuzz test, 2026-12-05).
  if (plan.reason === undefined) {
    const half = halfOnMouth(world, planned);
    if (half >= 0) { plan.reason = 'halfMouth'; plan.blocked.push({ tx: half % width, ty: (half - half % width) / width }); }
  }
  plan.ok = plan.units.length > 0 && plan.reason === undefined;
  // Political capital for the homes beside it: one quote for the whole drag, so each home is counted once.
  if (plan.ok) plan.pc = pcQuoteMany(world, plan.units.map((u) => ({ type: 'freeway' as const, tx: u.tx, ty: u.ty, shape: u.shape })));
  plan.affordable = plan.ok && freewayUnlocked(world) && world.budget.money >= plan.cost && (plan.pc?.affordable ?? true);
  // The pairs that carry it up to a piece are an extra: without the means for them, the run as drawn.
  if (extended && !plan.affordable) {
    const plain = planFreeway(world, rawStart, end, axis, otherSide, trail, reach, false);
    if (plain.ok) return plain;
  }
  // A fresh run that would touch another without joining may line up with it with its partner on the other
  // side (a run drawn towards a free end from the far side has its right hand on the wrong side of it).
  if (plan.reason === 'touching' && !extending && !otherSide) {
    const flipped = planFreeway(world, rawStart, end, axis, true, trail, reach);
    if (flipped.ok) return flipped;
  }
  // Still touching a freeway, or on one: a run begun beside another, further from its free end than a start is
  // moved. If that end is near and a jog out of it reaches the pointer, carry the run on from it (owner
  // 2026-12-05) instead of refusing. Only a jog: anything else from that end is not what was drawn.
  const onFreeway = plan.reason === 'blocked' && plan.blocked.every((t) => hasFreeway(world, t.ty * width + t.tx));
  if ((plan.reason === 'touching' || onFreeway) && !extending && !otherSide && reach < JOG_REACH) {
    const jog = planFreeway(world, rawStart, end, axis, false, trail, JOG_REACH);
    if (jog.ok && jog.units.filter((u) => u.shape.kind === 'corner').length === 2) return jog;
  }
  // A fresh run half on a mouth is planned with its partner on the other side, if that covers both tiles. A run
  // carried on from an end has its sides fixed, so its refusal stands.
  if (plan.reason === 'halfMouth' && !extending && !otherSide) {
    const flipped = planFreeway(world, rawStart, end, axis, true, trail, reach);
    if (flipped.ok) return flipped;
  }
  return plan;
}
