// The freeway tool's jog (owner, 2026-12-05): one drag with two corners that turn opposite ways, an S or Z, so a
// run can shift sideways and carry on the way it was going. And a ramp alongside a run turning its ground end to
// the road that is there.

import { describe, it, expect, beforeEach } from 'vitest';
import type { World } from '../sim/World';
import { CommandHistory } from '../commands/CommandHistory';
import { planFreeway, JOG_AHEAD, type FreewayPlan } from '../input/freewayPlan';
import { buildFreeway } from '../input/InputController';
import { placementFor, resetPlacementTurn } from '../input/placement';
import { freewayLinks, hasFreeway } from '../sim/freeway';
import { freewayPieceLinks, freewayPieceJoined } from '../sim/freewayPieces';
import { BUILDING_FREEWAY_RAMP as RAMP, ROAD_AVENUE, ROAD_STREET } from '../sim/constants';
import { PlaceBuildingCommand } from '../commands/PlaceBuildingCommand';
import { BulldozeCommand } from '../commands/BulldozeCommand';
import { LINK_E, LINK_N, LINK_S, LINK_W } from '../sim/rail';
import { BALANCE } from '../data/balance';
import { landWorld } from './pcTestWorld';
import { addFreewayConnection, connectionTiles } from '../sim/connections';

let w: World;
let history: CommandHistory;
const at = (x: number, y: number) => w.grid.idx(x, y);
const T = (tx: number, ty: number) => ({ tx, ty });
type P = { tx: number; ty: number };
const build = (a: P, b: P, axis: 'x' | 'y' | null = null, trail: P[] | null = null) => buildFreeway(w, history, a, b, axis, trail);
const corners = (p: FreewayPlan) => p.units.filter((u) => u.shape.kind === 'corner').length;
const deck = () => w.layers.freeway.reduce((n, f) => n + (f ? 1 : 0), 0);
/** The pointer's trail through these tiles, every tile on the way (each step along one axis). */
function path(...stops: [number, number][]): P[] {
  const out: P[] = [T(stops[0][0], stops[0][1])];
  for (let n = 1; n < stops.length; n++) {
    let [x, y] = [out[out.length - 1].tx, out[out.length - 1].ty];
    const [tx, ty] = stops[n];
    while (x !== tx || y !== ty) { if (x !== tx) x += Math.sign(tx - x); else y += Math.sign(ty - y); out.push(T(x, y)); }
  }
  return out;
}
/** Every link is answered from the other side, on the same line. */
function linksOk(): boolean {
  const fw = w.layers.freeway, width = w.grid.width;
  for (let i = 0; i < fw.length; i++) {
    if (!(fw[i] & 0x10)) continue;
    for (const [bit, step, back] of [[LINK_N, -width, LINK_S], [LINK_S, width, LINK_N], [LINK_E, 1, LINK_W], [LINK_W, -1, LINK_E]] as const) {
      if ((fw[i] & bit) && (!(fw[i + step] & back) || ((fw[i] ^ fw[i + step]) & 0x20))) return false;
    }
  }
  return true;
}
/** The tiles one line reaches from tile `i`, walking its links. */
function line(i: number): Set<number> {
  const seen = new Set<number>([i]), width = w.grid.width, todo = [i];
  while (todo.length > 0) {
    const t = todo.pop()!;
    for (const [bit, step] of [[LINK_N, -width], [LINK_S, width], [LINK_E, 1], [LINK_W, -1]] as const) {
      if ((freewayLinks(w, t) & bit) && !seen.has(t + step)) { seen.add(t + step); todo.push(t + step); }
    }
  }
  return seen;
}

beforeEach(() => {
  w = landWorld(48);
  w.connections = [];
  w.budget.money = 10_000_000;
  w.politics.peakPopulation = 1_000_000;
  history = new CommandHistory(w);
  resetPlacementTurn();
});

// The run: drawn south from (19, 5) to (19, 20). Lead column 19, partner column 20; its free end faces south at row 20.
describe('a jog out of a run\'s end', () => {
  beforeEach(() => { expect(build(T(19, 5), T(19, 20), 'y')).toBeNull(); });

  it('the owner\'s case: a drag begun beside the end, two tiles over, heading the same way, is a jog from that end', () => {
    // The pointer draws the lead line: begun on column 21, the new run's lead is column 21 and its partner column 22.
    const plan = planFreeway(w, T(21, 20), T(21, 34), 'y');
    expect(plan.ok).toBe(true);
    expect(corners(plan)).toBe(2);
    expect(plan.cost).toBe(plan.tiles.length * BALANCE.freeway.costPerTile);
    expect(plan.pc).toBeDefined();
    const before = deck(), money = w.budget.money;
    expect(build(T(21, 20), T(21, 34), 'y')).toBeNull();
    expect(linksOk()).toBe(true);
    // The tightest jog: two blocks back to back (rows 21–22, columns 19–22), then south on columns 21–22.
    for (const x of [19, 20, 21, 22]) for (const y of [21, 22]) expect(hasFreeway(w, at(x, y))).toBe(true);
    expect(hasFreeway(w, at(22, 34)) && hasFreeway(w, at(21, 34))).toBe(true);
    expect(hasFreeway(w, at(20, 23)) || hasFreeway(w, at(23, 23))).toBe(false);
    // One line each, from the old run's far end to the new end.
    expect(line(at(20, 5)).has(at(22, 34)) !== line(at(20, 5)).has(at(21, 34))).toBe(true);
    expect(line(at(19, 5)).has(at(22, 34)) !== line(at(19, 5)).has(at(21, 34))).toBe(true);
    expect(w.budget.money).toBe(money - plan.cost);
    // One undo step.
    history.undo();
    expect(deck()).toBe(before);
    expect(w.budget.money).toBe(money);
    expect(linksOk()).toBe(true);
  });

  it('works on either side, a tile or two over, begun level with the end or a little before or after it', () => {
    for (const x of [17, 18, 21, 22]) {
      for (const y of [18, 19, 20, 21, 22]) {
        const plan = planFreeway(w, T(x, y), T(x, 34), 'y');
        expect([x, y, plan.ok, corners(plan)]).toEqual([x, y, true, 2]);
        expect(build(T(x, y), T(x, 34), 'y')).toBeNull();
        expect(linksOk()).toBe(true);
        expect(line(at(20, 5)).size).toBeGreaterThan(16 + 12);
        expect(hasFreeway(w, at(x, 34))).toBe(true);
        history.undo();
      }
    }
  });

  it('begun beside the run further back than a start snaps, it still jogs from the end instead of "touching"', () => {
    for (const x of [18, 21]) {
      const plan = planFreeway(w, T(x, 17), T(x, 34), 'y');
      expect([x, plan.ok, corners(plan)]).toEqual([x, true, 2]);
    }
    // Not when no jog reaches the pointer: too short a drag stays refused.
    expect(planFreeway(w, T(18, 17), T(18, 21), 'y').ok).toBe(false);
    // And a run drawn beside the middle of another, far from its end, is refused as before.
    expect(build(T(30, 5), T(30, 40), 'y')).toBeNull();
    expect(planFreeway(w, T(32, 15), T(32, 25), 'y').reason).toBe('touching');
  });

  it('something in the way of the jog refuses it', () => {
    expect(w.placeBuilding(21, 21, 1)).toBe(true);
    const plan = planFreeway(w, T(22, 20), T(22, 34), 'y');
    expect(plan.ok).toBe(false);
    expect(build(T(22, 20), T(22, 34), 'y')).toBe('plan');
  });

  it('a start in line with the end is not a jog: straight on, or one corner, as before', () => {
    expect(corners(planFreeway(w, T(20, 22), T(20, 34), 'y'))).toBe(0);
    const l = planFreeway(w, T(20, 20), T(26, 30), 'y');
    expect(l.ok).toBe(true);
    expect(corners(l)).toBe(1);
  });
});

describe('a jog drawn with the pointer', () => {
  it('turns off the first line where the pointer left it, and ends in line with the pointer', () => {
    // East along row 30 to x 15, south to row 36, east again to x 30.
    const trail = path([5, 30], [15, 30], [15, 36], [30, 36]);
    const plan = planFreeway(w, T(5, 30), T(30, 36), 'x', false, trail);
    expect(plan.ok).toBe(true);
    expect(corners(plan)).toBe(2);
    expect(build(T(5, 30), T(30, 36), 'x', trail)).toBeNull();
    expect(linksOk()).toBe(true);
    expect(hasFreeway(w, at(30, 36))).toBe(true);
    expect(hasFreeway(w, at(15, 33))).toBe(true);                     // the middle leg runs down the column the pointer took
    expect(hasFreeway(w, at(18, 30)) || hasFreeway(w, at(10, 36))).toBe(false);
    expect(line(at(5, 30)).has(at(30, 36))).toBe(true);
    history.undo();
    expect(deck()).toBe(0);
  });

  it('a jog the other way (north), and one drawn north to south', () => {
    const up = path([5, 30], [15, 30], [15, 22], [30, 22]);
    expect(build(T(5, 30), T(30, 22), 'x', up)).toBeNull();
    expect(linksOk()).toBe(true);
    expect(line(at(5, 30)).has(at(30, 22))).toBe(true);
    history.undo();
    const down = path([40, 5], [40, 15], [33, 15], [33, 40]);
    expect(build(T(40, 5), T(33, 40), 'y', down)).toBeNull();
    expect(linksOk()).toBe(true);
    expect(line(at(40, 5)).has(at(33, 40))).toBe(true);
  });

  it('until the pointer is well past the turn it stays an L; with no trail it is always an L', () => {
    const turn = path([5, 30], [15, 30], [15, 36]);
    expect(corners(planFreeway(w, T(5, 30), T(15, 36), 'x', false, turn))).toBe(1);
    const drift = [...turn, T(16, 36), T(17, 36)];
    expect(corners(planFreeway(w, T(5, 30), T(17, 36), 'x', false, drift))).toBe(1);
    expect(JOG_AHEAD).toBeGreaterThanOrEqual(4);
    // A pointer that went straight across from start to end, on the slant, has drawn no jog: an L.
    const slant: P[] = [];
    for (let k = 0; k <= 25; k++) slant.push(T(5 + k, 30 + Math.round(k * 6 / 25)));
    const across = planFreeway(w, T(5, 30), T(30, 36), 'x', false, path(...slant.map((t) => [t.tx, t.ty] as [number, number])));
    expect(across.ok).toBe(true);
    expect(corners(across)).toBe(1);
    expect(corners(planFreeway(w, T(5, 30), T(30, 36), 'x'))).toBe(1);
  });

  it('from the end of a run, drawn off sideways and then on: a jog; off a corner block it keeps two straight pairs first', () => {
    expect(build(T(5, 10), T(12, 10), 'x')).toBeNull();               // lead row 10, partner row 11, free end at x 12
    const trail = path([12, 10], [14, 10], [14, 16], [30, 16]);
    const plan = planFreeway(w, T(12, 10), T(30, 16), 'x', false, trail);
    expect(plan.ok).toBe(true);
    expect(corners(plan)).toBe(2);
    expect(build(T(12, 10), T(30, 16), 'x', trail)).toBeNull();
    expect(linksOk()).toBe(true);
    expect(line(at(5, 10)).has(at(30, 16))).toBe(true);
    // The new end is a straight pair; a jog from a corner block's own face waits two pairs.
    expect(w.layFreeway(20, 30, { kind: 'corner', inner: 2, leadInner: false })).toBe(true);   // open faces: west and south
    const tight = planFreeway(w, T(21, 31), T(24, 40), 'y', false, path([21, 31], [24, 31], [24, 40]));
    expect(tight.ok).toBe(true);
    expect(corners(tight)).toBe(2);
    expect(tight.units[0].shape.kind).toBe('pair');
    expect(tight.units[1].shape.kind).toBe('pair');
  });
});

// A north–south freeway (columns 19 and 20) with an avenue crossing under it on row 20.
describe('a ramp turns its ground end to the road', () => {
  beforeEach(() => {
    expect(build(T(19, 5), T(19, 40), 'y')).toBeNull();
    for (let x = 10; x <= 30; x++) expect(w.setRoad(x, 20, ROAD_AVENUE)).toBe(true);
  });

  it('the owner\'s layout: north of the crossing road, on the east side, begun right at the road', () => {
    // Held on (21, 17) its four tiles are rows 16–19. The stub is the tile at the road (row 19), not the far one.
    const p = placementFor(w, RAMP, 21, 17);
    expect(p.check.ok).toBe(true);
    const links = freewayPieceLinks(w, p.tx, p.ty, RAMP, p.rot);
    expect([p.tx, p.ty]).toEqual([21, 19]);
    expect(links.roads).toEqual([at(21, 20)]);
    expect(links.lead).toBeGreaterThanOrEqual(0);
    expect(new PlaceBuildingCommand(p.tx, p.ty, RAMP, p.rot).execute(w)).toBe(true);
    expect(freewayPieceJoined(freewayPieceLinks(w, p.tx, p.ty, RAMP, p.rot))).toBe(true);
  });

  it('the same on every side of the crossing', () => {
    for (const [x, py, stubY] of [[21, 22, 21], [18, 17, 19], [18, 22, 21]] as const) {
      const p = placementFor(w, RAMP, x, py);
      const l = freewayPieceLinks(w, p.tx, p.ty, RAMP, p.rot);
      expect([x, py, p.check.ok, p.ty, l.lead >= 0, l.roads]).toEqual([x, py, true, stubY, true, [at(x, 20)]]);
    }
  });

  it('with no road at either end, or one at both, the turn is as it was', () => {
    const plain = placementFor(w, RAMP, 21, 30);
    expect(plain.check.ok).toBe(true);
    expect(freewayPieceLinks(w, plain.tx, plain.ty, RAMP, plain.rot).lead).toBeGreaterThanOrEqual(0);
    for (let x = 21; x <= 30; x++) expect(w.setRoad(x, 25, ROAD_STREET)).toBe(true);
    // Rows 21–24, between the two roads: a road at each end.
    const both = placementFor(w, RAMP, 21, 22);
    expect(both.check.ok).toBe(true);
    expect(both.rot).toBe(plain.rot);
    expect(freewayPieceLinks(w, both.tx, both.ty, RAMP, both.rot).roads.length).toBe(1);
  });
});

// ENG2's fuzz test (2026-12-05): a run carried on from an end was never checked against a freeway point's mouth,
// so its last pair could cover one mouth tile and not the other.
describe("a plan half on a freeway point's mouth", () => {
  const S = 47;                                                           // the south edge row
  const mouthCovered = () => connectionTiles(w, w.connections[0]).map((i) => hasFreeway(w, i));

  it("is refused when the run is carried on from an end (ENG2's layout)", () => {
    expect(addFreewayConnection(w, at(42, S))).toBe(true);                // mouth (42, S) and (43, S)
    expect(build(T(29, S - 10), T(29, S - 2), 'x')).toBeNull();
    const before = deck();
    const plan = planFreeway(w, T(31, S - 1), T(42, S - 4), 'y');
    expect(plan.ok).toBe(false);
    expect(plan.reason).toBe('halfMouth');
    expect(plan.blocked.length).toBeGreaterThan(0);
    expect(build(T(31, S - 1), T(42, S - 4), 'y')).not.toBeNull();
    expect(deck()).toBe(before);
    expect(mouthCovered()).toEqual([false, false]);
  });

  it('is refused for a fresh run when neither side covers both tiles', () => {
    expect(addFreewayConnection(w, at(42, S))).toBe(true);
    // Along the edge row, stopping on the first mouth tile: the partner to the south is off the map, and to the
    // north the run is half on the mouth.
    expect(planFreeway(w, T(36, S), T(42, S), 'x').ok).toBe(false);
    const north = planFreeway(w, T(36, S), T(42, S), 'x', true);
    expect(north.ok).toBe(false);
    expect(north.reason).toBe('halfMouth');
    expect(build(T(36, S), T(42, S), 'x')).not.toBeNull();
    expect(deck()).toBe(0);
  });

  it('still flips a fresh run that can cover both tiles, and a run in line joins', () => {
    expect(addFreewayConnection(w, at(42, S))).toBe(true);
    const plan = planFreeway(w, T(43, S - 8), T(43, S), 'y');             // lead on the mouth's second tile: the partner goes west
    expect(plan.ok).toBe(true);
    expect(build(T(43, S - 8), T(43, S), 'y')).toBeNull();
    expect(mouthCovered()).toEqual([true, true]);
  });

  it('bulldozing one of the two pairs that cover a mouth takes both, and undo puts both back', () => {
    expect(addFreewayConnection(w, at(42, S))).toBe(true);
    expect(build(T(36, S - 1), T(46, S - 1), 'x')).toBeNull();            // along the edge: rows S − 1 and S, over the mouth
    expect(mouthCovered()).toEqual([true, true]);
    const before = Array.from(w.layers.freeway), tiles = deck();
    // A pair away from the mouth goes alone.
    expect(history.run(new BulldozeCommand(38, S - 1))).toBe(true);
    expect(deck()).toBe(tiles - 2);
    history.undo();
    expect(Array.from(w.layers.freeway)).toEqual(before);
    // The pair on the mouth's second tile: the pair on its first tile goes too, and nothing else.
    expect(history.run(new BulldozeCommand(43, S - 1))).toBe(true);
    expect(mouthCovered()).toEqual([false, false]);
    expect(deck()).toBe(tiles - 4);
    expect(hasFreeway(w, at(41, S)) && hasFreeway(w, at(44, S))).toBe(true);
    expect(freewayLinks(w, at(41, S - 1)) & LINK_E).toBe(0);              // the runs left are open ends
    expect(freewayLinks(w, at(44, S - 1)) & LINK_W).toBe(0);
    history.undo();
    expect(Array.from(w.layers.freeway)).toEqual(before);
    history.redo();
    expect(mouthCovered()).toEqual([false, false]);
    expect(deck()).toBe(tiles - 4);
  });

  it('a freeway point cannot be added where a deck already stands', () => {
    expect(build(T(20, S - 6), T(20, S), 'y')).toBeNull();                // columns 20 and 21 to the edge
    expect(addFreewayConnection(w, at(21, S))).toBe(false);               // its first tile is under the deck
    expect(addFreewayConnection(w, at(19, S))).toBe(false);               // its second tile is
    expect(addFreewayConnection(w, at(22, S))).toBe(true);
  });
});
