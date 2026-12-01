// Freeway interchange pieces (FREEWAY_DESIGN.md, phase 3): the only way on and
// off a freeway. A piece is a building: placed, priced, bulldozed and undone
// like any other (its shape is in sim/buildingShapes.ts). What makes it a
// piece is what it JOINS, worked out here from where it stands:
//
//   RAMP (2×1)     Its high end stands beside a freeway: the tile straight on
//                  from the high end must be a tile of a straight pair, with
//                  the pair's other tile beyond it (so the ramp is side-on to
//                  the run, on either side of it, anywhere along it; not at a
//                  corner). Its low end joins every road tile beside it:
//                  straight on, or on either side.
//   TRUMPET (2×2)  A run ENDS into it: the two tiles beyond one side of the
//                  block must be the free end of a run, in line. The two tiles
//                  beyond the opposite side are its road ports: it joins each
//                  that is a highway.
//   DIAMOND        Four ramp tiles at the corners where a road passes UNDER a
//                  freeway: the freeway's three pairs between the ramps must
//                  be there, straight. It joins the crossing road (an avenue
//                  or a highway) just outside the deck on each side, and its
//                  signals slow the road's two tiles under the deck
//                  (freewayPieceCrossing; BALANCE …pieces[36].signalDelay).
//   CLOVERLEAF     A big square. The middle two tiles beyond each of its four
//                  sides are the free end of a run (joined) or a highway
//                  (joined). The only piece that joins two or more freeways:
//                  runs cannot cross, so each ends at one of its sides.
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
import { BUILDING_FREEWAY_RAMP, BUILDING_FREEWAY_TRUMPET, BUILDING_FREEWAY_DIAMOND, ROAD_NONE, isFreewayPieceKind } from './constants';
import { CLOVERLEAF_SIZE } from './buildingShapes';
import { BALANCE } from '../data/balance';
import { hasFreeway, isFreewayCorner, isFreewayLead, freewaySide, freewayOpenEnd } from './freeway';
import { trafficVolume, freewayNode, type TrafficData } from './TrafficData';

// The LINK_ direction bits (sim/rail.ts), as sim/freeway.ts has them.
const LINK_N = 1, LINK_E = 2, LINK_S = 4, LINK_W = 8;

/** Whether `kind` is a freeway interchange piece. */
export function isFreewayPiece(kind: number): boolean {
  return isFreewayPieceKind(kind);
}

/**
 * A piece's traffic numbers (BALANCE.freeway.pieces): capacity (at least 1), delay in street tiles (0 or more),
 * the road classes it joins, and for a diamond the delay its signals add to the road under the deck (0 for the rest).
 */
export function freewayPieceNumbers(kind: number): { capacity: number; time: number; roads: readonly number[]; signalDelay: number } {
  const row = BALANCE.freeway.pieces[kind];
  if (!row) return { capacity: 1, time: 0, roads: [], signalDelay: 0 };
  const signal = row.signalDelay ?? 0;
  return { capacity: row.capacity > 0 ? row.capacity : 1, time: row.time > 0 ? row.time : 0, roads: row.roads, signalDelay: signal > 0 ? signal : 0 };
}

/**
 * What a piece joins: the freeway lead tiles (`leads`; a cloverleaf may join up to four runs, the others one)
 * and the road tiles. `lead` is the first of `leads`, or -1 if it does not stand at a freeway as its kind needs.
 */
export interface FreewayPieceLinks {
  lead: number;
  leads: number[];
  roads: number[];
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
  const out: FreewayPieceLinks = { lead: -1, leads: [], roads: [] };
  if (!isFreewayPiece(kind)) return out;
  const { width } = world.grid;
  const at = (dx: number, dy: number): number => {
    const [x, y] = turn(dx, dy, rot);
    return world.grid.inBounds(tx + x, ty + y) ? (ty + y) * width + tx + x : -1;
  };
  const allowed = freewayPieceNumbers(kind).roads;
  const road = (i: number) => { if (i >= 0 && world.layers.roadClass[i] !== ROAD_NONE && allowed.includes(world.layers.roadClass[i])) out.roads.push(i); };
  const [fx, fy] = turn(1, 0, rot);              // from the piece towards the freeway
  const toFreeway = dirOf(fx, fy), toPiece = dirOf(-fx, -fy);

  if (kind === BUILDING_FREEWAY_RAMP) {
    // Low end (0, 0), high end (1, 0); the freeway's near tile at (2, 0), its other tile beyond.
    const near = at(2, 0);
    if (near >= 0 && hasFreeway(world, near) && !isFreewayCorner(world, near) && freewaySide(world, near) === toFreeway) {
      out.lead = isFreewayLead(world, near) ? near : at(3, 0);
    }
    road(at(-1, 0)); road(at(0, -1)); road(at(0, 1));
  } else if (kind === BUILDING_FREEWAY_TRUMPET) {
    // The block is (0, 0)–(1, 1); the run's end is the two tiles at (2, 0) and (2, 1); the highway at (−1, 0) or (−1, 1).
    const a = at(2, 0), b = at(2, 1);
    if (a >= 0 && b >= 0 && freewayOpenEnd(world, a, toPiece) === b) out.lead = isFreewayLead(world, a) ? a : b;
    road(at(-1, 0)); road(at(-1, 1));
  } else if (kind === BUILDING_FREEWAY_DIAMOND) {
    // Ramps at (0, 0), (2, 0), (0, 3), (2, 3). The freeway runs through rows 1 and 2: three straight pairs, at
    // columns 0, 1 and 2, each lying across the rows. The road runs through column 1: it joins at (1, 0) and (1, 3).
    const [ax, ay] = turn(0, 1, rot);
    const across = dirOf(ax, ay);        // from a row-1 tile to the row-2 tile of its pair
    let whole = true;
    for (let c = 0; c < 3 && whole; c++) {
      const t = at(c, 1);
      whole = t >= 0 && hasFreeway(world, t) && !isFreewayCorner(world, t) && freewaySide(world, t) === across;
    }
    if (whole) out.lead = isFreewayLead(world, at(1, 1)) ? at(1, 1) : at(1, 2);
    road(at(1, 0)); road(at(1, 3));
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
 * Whether a piece carries traffic: it joins a freeway and something to go on to. For the ramp, trumpet and
 * diamond that is a road; a cloverleaf also works between two freeways with no road at all.
 */
export function freewayPieceJoined(links: FreewayPieceLinks): boolean {
  return links.leads.length > 0 && links.leads.length + links.roads.length >= 2;
}

/**
 * The road tiles a diamond's signals slow: the crossing road's tiles under the freeway's deck (two of them).
 * Empty for any other kind, and where no road passes under.
 */
export function freewayPieceCrossing(world: World, tx: number, ty: number, kind: number, rot = 0): number[] {
  if (kind !== BUILDING_FREEWAY_DIAMOND) return [];
  const out: number[] = [];
  for (const [dx, dy] of [[1, 1], [1, 2]] as const) {
    const [x, y] = turn(dx, dy, rot);
    if (world.grid.inBounds(tx + x, ty + y) && world.layers.roadClass[(ty + y) * world.grid.width + tx + x] !== ROAD_NONE) out.push((ty + y) * world.grid.width + tx + x);
  }
  return out;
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
