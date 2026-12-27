// Freeway interchange pieces (FREEWAY_DESIGN.md, phase 3): the only way on and
// off a freeway. A piece is a building: placed, priced, bulldozed and undone
// like any other (its shape is in sim/buildingShapes.ts). What makes it a
// piece is what it JOINS, worked out here from where it stands:
//
//   RAMP (1×4)     Runs ALONGSIDE a freeway. Its merge tile (the far end from
//                  the stub) stands beside a straight pair: the tile on one
//                  side of it must be a tile of a straight pair, with the
//                  pair's other tile beyond it (either side of the strip;
//                  not at a corner). Its stub, at ground level, joins the
//                  road tile straight beyond it. It reads as one lane, one
//                  way; in the traffic system it carries both ways.
//   END (2×2)      A run ENDS into it and comes down to the ground: the two
//                  tiles beyond one side of the block must be the free end
//                  of a run, in line. Each of its two lanes joins the road
//                  tile straight beyond the opposite side (any road class).
//                  Was the trumpet (highway only) until 2026-12-04.
//   CLOVERLEAF     A big square. The middle two tiles beyond each of its four
//                  sides are the free end of a run (joined) or a highway
//                  (joined). The only piece that joins two or more freeways:
//                  runs cannot cross, so each ends at one of its sides.
//   END + CLOVERLEAF  A freeway end may stand squarely against a cloverleaf's
//                  side (its high side on the side's middle two tiles) with no
//                  run between them (owner 2026-12-26): the two join each
//                  other. The end then reaches the cloverleaf's runs through
//                  it, and counts for the cloverleaf as a way on if it has a
//                  road. With no run at the cloverleaf neither carries anything.
//
// Which road classes a piece may join, and its capacity and delay, are in
// BALANCE.freeway.pieces. In the traffic system a piece is ONE node, with that
// capacity and delay, between the freeway's lead tile and its roads
// (TransitSystem). A piece that lacks either side joins nothing and carries
// nothing: freewayPieceLinks says which side is missing.
//
// A piece is not required to stand at a freeway when it is placed (like a rail
// ramp): the player may build the piece first and the run to it after.

import type { World } from './World';
import { BUILDING_FREEWAY_RAMP, BUILDING_FREEWAY_END, BUILDING_FREEWAY_CLOVERLEAF, ROAD_NONE, isFreewayPieceKind } from './constants';
import { CLOVERLEAF_SIZE } from './buildingShapes';
import { BALANCE } from '../data/balance';
import { hasFreeway, isFreewayCorner, isFreewayLead, freewaySide, freewayOpenEnd, freewayBlocker, freewayBuildCost } from './freeway';
import { trafficVolume, freewayNode, type TrafficData } from './TrafficData';

// The LINK_ direction bits (sim/rail.ts), as sim/freeway.ts has them.
const LINK_N = 1, LINK_E = 2, LINK_S = 4, LINK_W = 8;

/** Whether `kind` is a freeway interchange piece. */
export function isFreewayPiece(kind: number): boolean {
  return isFreewayPieceKind(kind);
}

/**
 * A piece's traffic numbers (BALANCE.freeway.pieces): capacity (at least 1), delay in street tiles (0 or more)
 * and the road classes it joins.
 */
export function freewayPieceNumbers(kind: number): { capacity: number; time: number; roads: readonly number[] } {
  const row = BALANCE.freeway.pieces[kind];
  if (!row) return { capacity: 1, time: 0, roads: [] };
  return { capacity: row.capacity > 0 ? row.capacity : 1, time: row.time > 0 ? row.time : 0, roads: row.roads };
}

/**
 * What a piece joins: the freeway lead tiles (`leads`; a cloverleaf may join up to four runs, the others one)
 * and the road tiles. `lead` is the first of `leads`, or -1 if it does not stand at a freeway as its kind needs.
 */
export interface FreewayPieceLinks {
  lead: number;
  leads: number[];
  roads: number[];
  /** Anchor tiles of the pieces it stands squarely against (a freeway end and a cloverleaf, with no run between). */
  pieces: number[];
  /** Freeways it reaches: its own runs, plus 1 for a freeway end whose cloverleaf stands at a run. */
  reach: number;
  /** Ways on to the ground: its roads, plus for a cloverleaf each freeway end against it that has a road. */
  exits: number;
}

/** (dx, dy) turned `rot` quarter turns clockwise, as building shapes are (sim/buildingShapes.ts). */
function turn(dx: number, dy: number, rot: number): [number, number] {
  const r = rot & 3;
  return r === 0 ? [dx, dy] : r === 1 ? [-dy, dx] : r === 2 ? [-dx, -dy] : [dy, -dx];
}
const dirOf = (dx: number, dy: number) => (dx > 0 ? LINK_E : dx < 0 ? LINK_W : dy > 0 ? LINK_S : LINK_N);

/**
 * What the piece `kind` anchored at (tx, ty) and turned `rot` joins, with the
 * map as it is now. For any other kind: nothing.
 */
export function freewayPieceLinks(world: World, tx: number, ty: number, kind: number, rot = 0): FreewayPieceLinks {
  const out = ownLinks(world, tx, ty, kind, rot);
  out.reach = out.leads.length;
  out.exits = out.roads.length;
  const { width } = world.grid;
  for (const p of out.pieces) {
    const px = p % width, py = (p - px) / width;
    const other = ownLinks(world, px, py, world.layers.building[p], world.buildingRot[p] ?? 0);
    if (kind === BUILDING_FREEWAY_END) { if (other.leads.length > 0) out.reach++; }
    else if (other.roads.length > 0) out.exits++;
  }
  return out;
}

/** The pair of tiles a and b as one number, whichever way round. */
const pairKey = (a: readonly [number, number], b: readonly [number, number], width: number): string => {
  const i = a[1] * width + a[0], j = b[1] * width + b[0];
  return i < j ? `${i},${j}` : `${j},${i}`;
};
const STEP: Record<number, [number, number]> = { [LINK_N]: [0, -1], [LINK_E]: [1, 0], [LINK_S]: [0, 1], [LINK_W]: [-1, 0] };

/**
 * Whether a freeway end anchored at (ex, ey) and turned `erot` stands squarely against the cloverleaf anchored at
 * (cx, cy): the end's high side (where a run would end into it) lies on the middle two tiles of one of the
 * cloverleaf's sides. One row off, or turned any other way, it does not.
 */
function endMeetsCloverleaf(world: World, ex: number, ey: number, erot: number, cx: number, cy: number): boolean {
  const { width } = world.grid;
  const [[ea, eb, toEnd]] = freewayPieceSeats(ex, ey, BUILDING_FREEWAY_END, erot);   // the two tiles beyond the end's high side
  const want = pairKey(ea, eb, width);
  for (const [ca, cb, towards] of freewayPieceSeats(cx, cy, BUILDING_FREEWAY_CLOVERLEAF)) {
    // The cloverleaf's own edge tiles on this side are one step in from its seats; the end must face out of it.
    const [sx, sy] = STEP[towards], [ox, oy] = STEP[toEnd];
    if (ox !== -sx || oy !== -sy) continue;
    if (pairKey([ca[0] + sx, ca[1] + sy], [cb[0] + sx, cb[1] + sy], width) === want) return true;
  }
  return false;
}

/** freewayPieceLinks without `reach` and `exits` (which look at the pieces it stands against). */
function ownLinks(world: World, tx: number, ty: number, kind: number, rot: number): FreewayPieceLinks {
  const out: FreewayPieceLinks = { lead: -1, leads: [], roads: [], pieces: [], reach: 0, exits: 0 };
  if (!isFreewayPiece(kind)) return out;
  const { width } = world.grid;
  const at = (dx: number, dy: number): number => {
    const [x, y] = turn(dx, dy, rot);
    return world.grid.inBounds(tx + x, ty + y) ? (ty + y) * width + tx + x : -1;
  };
  const allowed = freewayPieceNumbers(kind).roads;
  const road = (i: number) => { if (i >= 0 && world.layers.roadClass[i] !== ROAD_NONE && allowed.includes(world.layers.roadClass[i])) out.roads.push(i); };
  const [fx, fy] = turn(1, 0, rot);              // from a freeway end towards its run
  const toPiece = dirOf(-fx, -fy);

  if (kind === BUILDING_FREEWAY_RAMP) {
    // Stub (0, 0), merge tile (3, 0). The freeway's near tile is beside the merge tile, at (3, 1) or (3, −1), its other tile beyond.
    for (const side of [1, -1]) {
      const near = at(3, side), [sx, sy] = turn(0, side, rot);
      if (near >= 0 && hasFreeway(world, near) && !isFreewayCorner(world, near) && freewaySide(world, near) === dirOf(sx, sy)) {
        out.lead = isFreewayLead(world, near) ? near : at(3, 2 * side);
        break;
      }
    }
    road(at(-1, 0));
  } else if (kind === BUILDING_FREEWAY_END) {
    // The block is (0, 0)–(1, 1); the run's end is the two tiles at (2, 0) and (2, 1); its lanes' roads are at (−1, 0) and (−1, 1).
    const a = at(2, 0), b = at(2, 1);
    if (a >= 0 && b >= 0 && freewayOpenEnd(world, a, toPiece) === b) out.lead = isFreewayLead(world, a) ? a : b;
    else if (a >= 0 && b >= 0 && world.layers.building[a] === BUILDING_FREEWAY_CLOVERLEAF && world.layers.building[b] === BUILDING_FREEWAY_CLOVERLEAF) {
      // No run, but a cloverleaf's side: joined to it if it stands squarely against the side's middle.
      const c = world.buildingAnchorAt(a);
      if (c >= 0 && c === world.buildingAnchorAt(b) && endMeetsCloverleaf(world, tx, ty, rot, c % width, (c - (c % width)) / width)) out.pieces.push(c);
    }
    road(at(-1, 0)); road(at(-1, 1));
  } else {
    // The cloverleaf's block is never turned. The middle two tiles beyond each side are a freeway's free end, in
    // line (it joins that run), or a highway (it joins that road).
    const n = CLOVERLEAF_SIZE, m = n / 2 - 1;
    const sides: [number, number, number, number, number][] = [
      [n, m, n, m + 1, LINK_W], [-1, m, -1, m + 1, LINK_E], [m, n, m + 1, n, LINK_N], [m, -1, m + 1, -1, LINK_S],   // east, west, south, north: (a), (b), and the way from them to the piece
    ];
    for (const [x0, y0, x1, y1, towards] of sides) {
      const a = at(x0, y0), b = at(x1, y1);
      if (a >= 0 && b >= 0 && freewayOpenEnd(world, a, towards) === b) out.leads.push(isFreewayLead(world, a) ? a : b);
      else if (a >= 0 && b >= 0 && world.layers.building[a] === BUILDING_FREEWAY_END && world.layers.building[b] === BUILDING_FREEWAY_END) {
        // A freeway end squarely against this side, its high side to the cloverleaf: the two join each other.
        const e = world.buildingAnchorAt(a);
        if (e >= 0 && e === world.buildingAnchorAt(b) && endMeetsCloverleaf(world, e % width, (e - (e % width)) / width, world.buildingRot[e] ?? 0, tx, ty)) out.pieces.push(e);
      }
      else { road(a); road(b); }
    }
  }
  if (out.lead >= 0 && !isFreewayLead(world, out.lead)) out.lead = -1;
  if (out.lead >= 0) out.leads.push(out.lead);
  out.leads = out.leads.filter((l) => l >= 0 && isFreewayLead(world, l));
  out.lead = out.leads.length > 0 ? out.leads[0] : -1;
  return out;
}

/**
 * Where a cloverleaf or a freeway end takes a run: for each side that does, the two tiles against the piece (a
 * run's free end standing on them, facing the piece, is joined) and the way from them to the piece (a LINK_ bit).
 * Nothing for any other kind.
 */
export function freewayPieceSeats(tx: number, ty: number, kind: number, rot = 0): [[number, number], [number, number], number][] {
  const spot = (dx: number, dy: number): [number, number] => { const [x, y] = turn(dx, dy, rot); return [tx + x, ty + y]; };
  if (kind === BUILDING_FREEWAY_END) {
    const [fx, fy] = turn(1, 0, rot);
    return [[spot(2, 0), spot(2, 1), dirOf(-fx, -fy)]];
  }
  if (kind !== BUILDING_FREEWAY_CLOVERLEAF) return [];
  const n = CLOVERLEAF_SIZE, m = n / 2 - 1;
  return [[[tx + n, ty + m], [tx + n, ty + m + 1], LINK_W], [[tx - 1, ty + m], [tx - 1, ty + m + 1], LINK_E],
    [[tx + m, ty + n], [tx + m + 1, ty + n], LINK_N], [[tx + m, ty - 1], [tx + m + 1, ty - 1], LINK_S]];
}

/** What the pairs of a gap fill cost to lay (the normal deck price, bridges and all); null if one cannot be laid. */
export function freewayGapFillCost(world: World, pairs: readonly FreewayGapPair[]): number | null {
  let price = 0;
  for (const p of pairs) {
    const c = freewayBuildCost(world, p.tx, p.ty, { kind: 'pair', side: p.side });
    if (c === null) return null;
    price += c;
  }
  return price;
}

/** The most tiles of open air between a piece and a run's free end that placing the piece closes (freewayGapFill). */
export const FREEWAY_GAP_MAX = 2;

/** One pair to lay to close a gap: its lead tile, the side its partner is on, and the way to the run (to join it). */
export interface FreewayGapPair { tx: number; ty: number; side: number; back: number }

/**
 * The pairs that would carry a run's free end up to a cloverleaf or a freeway end standing at (tx, ty) (owner
 * 2026-12-10: a run that stopped ONE tile short of a cloverleaf joined nothing, and the gap was hard to see).
 * For each side where the piece takes a run (a cloverleaf's four, a freeway end's one): if the two tiles against
 * the piece hold no freeway but a run's free end stands in line 1 or 2 tiles (FREEWAY_GAP_MAX) further out,
 * facing the piece, with nothing in the way and no other freeway beside the gap: one pair per tile of the gap, nearest the run first, each with the
 * run's own lead and partner lines. `touched` are the run's two end tiles (their stored links change when the
 * first pair is joined). Empty for any other kind, or with no such run.
 */
export function freewayGapFill(world: World, tx: number, ty: number, kind: number, rot = 0): { pairs: FreewayGapPair[]; touched: number[] } {
  const out = { pairs: [] as FreewayGapPair[], touched: [] as number[] };
  if (kind !== BUILDING_FREEWAY_END && kind !== BUILDING_FREEWAY_CLOVERLEAF) return out;
  const { width } = world.grid;
  const sides = freewayPieceSeats(tx, ty, kind, rot);
  for (const [a, b, towards] of sides) {
    const ox = towards === LINK_W ? 1 : towards === LINK_E ? -1 : 0, oy = towards === LINK_N ? 1 : towards === LINK_S ? -1 : 0;   // away from the piece
    const away = dirOf(ox, oy);
    const idx = (p: [number, number], k: number): number => (world.grid.inBounds(p[0] + ox * k, p[1] + oy * k) ? (p[1] + oy * k) * width + p[0] + ox * k : -1);
    const clear = (p: [number, number], k: number): boolean => idx(p, k) >= 0 && !hasFreeway(world, idx(p, k)) && freewayBlocker(world, p[0] + ox * k, p[1] + oy * k) === null;
    if (!clear(a, 0) || !clear(b, 0)) continue;                    // a run is already there, or something stands in the way
    for (let gap = 1; gap <= FREEWAY_GAP_MAX; gap++) {
      const ra = idx(a, gap), rb = idx(b, gap);
      if (ra >= 0 && rb >= 0 && freewayOpenEnd(world, ra, towards) === rb) {
        // No new tile may touch a freeway it does not join (tiles that touch without joining look joined and
        // carry nothing): the only freeway beside the gap may be the run's own two end tiles.
        const mine = new Set<number>([ra, rb]);
        for (let k = 0; k < gap; k++) { mine.add(idx(a, k)); mine.add(idx(b, k)); }
        let touching = false;
        for (let k = 0; k < gap && !touching; k++) {
          for (const p of [a, b]) {
            const x = p[0] + ox * k, y = p[1] + oy * k;
            for (const [nx, ny] of [[x + 1, y], [x - 1, y], [x, y + 1], [x, y - 1]]) {
              if (!world.grid.inBounds(nx, ny)) continue;
              const ni = ny * width + nx;
              if (hasFreeway(world, ni) && !mine.has(ni)) touching = true;
            }
          }
        }
        if (touching) break;
        const [lead, partner] = isFreewayLead(world, ra) ? [a, b] : [b, a];
        const side = dirOf(partner[0] - lead[0], partner[1] - lead[1]);
        for (let k = gap - 1; k >= 0; k--) out.pairs.push({ tx: lead[0] + ox * k, ty: lead[1] + oy * k, side, back: away });
        out.touched.push(ra, rb);
        break;
      }
      if (!clear(a, gap) || !clear(b, gap)) break;                 // something else in the gap
    }
  }
  return out;
}

/**
 * Whether a piece carries traffic: it joins a freeway and something to go on to. For the ramp and the end
 * that is a road; a cloverleaf also works between two freeways with no road at all. A freeway end against a
 * cloverleaf reaches the cloverleaf's runs; a cloverleaf counts such an end, if it has a road, as a way on.
 */
export function freewayPieceJoined(links: FreewayPieceLinks): boolean {
  return links.reach > 0 && links.reach + links.exits >= 2;
}

/**
 * The ground-level FEET of the piece `kind` anchored at (tx, ty) and turned `rot`: each a tile of the piece with
 * the way (a LINK_ bit) from it to the road tile it joins. The ramp's stub, the end's two lanes. Road drawing treats a foot as a street neighbour, so the road draws a junction to it.
 */
export function freewayPieceFeet(world: World, tx: number, ty: number, kind: number, rot = 0): { tile: number; dir: number }[] {
  const feet: [number, number, number, number][] =          // (dx, dy) of the foot, (dx, dy) of the way out
    kind === BUILDING_FREEWAY_RAMP ? [[0, 0, -1, 0]]
    : kind === BUILDING_FREEWAY_END ? [[0, 0, -1, 0], [0, 1, -1, 0]]
    : [];
  const out: { tile: number; dir: number }[] = [];
  for (const [dx, dy, ox, oy] of feet) {
    const [x, y] = turn(dx, dy, rot), [wx, wy] = turn(ox, oy, rot);
    if (world.grid.inBounds(tx + x, ty + y)) out.push({ tile: (ty + y) * world.grid.width + tx + x, dir: dirOf(wx, wy) });
  }
  return out;
}

let feetMemo: { world: World; edits: number; feet: Map<number, number> } | null = null;
/** Every piece foot in the city: tile → the LINK_ bits of the ways it joins a road. Worked out once per edit. */
export function freewayFeet(world: World): Map<number, number> {
  if (feetMemo && feetMemo.world === world && feetMemo.edits === world.grid.edits) return feetMemo.feet;
  const feet = new Map<number, number>();
  for (const b of world.buildings) {
    if (!isFreewayPiece(b.kind)) continue;
    for (const f of freewayPieceFeet(world, b.tx, b.ty, b.kind, b.rot ?? 0)) feet.set(f.tile, (feet.get(f.tile) ?? 0) | f.dir);
  }
  feetMemo = { world, edits: world.grid.edits, feet };
  return feet;
}

/** Every freeway piece standing in the city, with what it joins. */
export function freewayPieces(world: World): { anchor: number; kind: number; links: FreewayPieceLinks }[] {
  const out: { anchor: number; kind: number; links: FreewayPieceLinks }[] = [];
  const { width } = world.grid;
  for (const b of world.buildings) {
    if (!isFreewayPiece(b.kind)) continue;
    out.push({ anchor: b.ty * width + b.tx, kind: b.kind, links: freewayPieceLinks(world, b.tx, b.ty, b.kind, b.rot ?? 0) });
  }
  return out;
}

/** Trips passing through the piece anchored at tile `anchor`, all markets (0 if it joins nothing). */
export function freewayPieceVolume(d: TrafficData, anchor: number): number {
  return trafficVolume(d, freewayNode(d, anchor));
}

/** How full the piece of `kind` anchored at `anchor` is: trips ÷ its capacity (1 = full). */
export function freewayPieceLoad(d: TrafficData, anchor: number, kind: number): number {
  return freewayPieceVolume(d, anchor) / freewayPieceNumbers(kind).capacity;
}
