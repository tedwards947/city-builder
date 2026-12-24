// Freeways phase 5 (FREEWAY_DESIGN.md): the build tool. The plan a drag gives (input/freewayPlan.ts),
// building from it as one undo step, the 20k unlock, the pieces turning to meet a freeway, and the
// tool's place among the tools.

import { describe, it, expect, beforeEach, afterEach } from 'vitest';
import type { World } from '../sim/World';
import { CommandHistory } from '../commands/CommandHistory';
import { BuildFreewayCommand } from '../commands/BuildFreewayCommand';
import { PlaceBuildingCommand } from '../commands/PlaceBuildingCommand';
import { planFreeway, freewaySnapStart, MIN_STRAIGHT } from '../input/freewayPlan';
import { buildFreeway, buildingKindForPlacing, isPaintTool, commandForTool } from '../input/InputController';
import { placementFor, resetPlacementTurn } from '../input/placement';
import {
  freewayLinks, freewayUnit, freewayUnlock, freewayUnlocked, freewayUnlockPopulation, hasFreeway, isFreewayCorner, isFreewayLead, freewaySide,
} from '../sim/freeway';
import { freewayPieceLinks } from '../sim/freewayPieces';
import { buildingUnlocked, unlockPopulation } from '../sim/leisure';
import { BUILDING_FREEWAY_RAMP as RAMP, BUILDING_FREEWAY_END as TRUMPET, ROAD_HIGHWAY, ROAD_STREET, TERRAIN_WATER, ZONE_R } from '../sim/constants';
import { LINK_E, LINK_N, LINK_S, LINK_W } from '../sim/rail';
import { freewayRows } from '../ui/TileInfoPanel';
import { BALANCE } from '../data/balance';
import { landWorld, homes } from './pcTestWorld';

const F = BALANCE.freeway;
let w: World;
let history: CommandHistory;
const at = (x: number, y: number) => w.grid.idx(x, y);
const T = (tx: number, ty: number) => ({ tx, ty });
const build = (a: { tx: number; ty: number }, b: { tx: number; ty: number }, axis: 'x' | 'y' | null = null) => buildFreeway(w, history, a, b, axis);
/** Every lead tile's stored links point at lead tiles that link back, and the same for partners. */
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
/** How many tiles the lead line reaches from tile `i`, walking its links. */
function leadLineLength(i: number): number {
  const seen = new Set<number>([i]), width = w.grid.width;
  const todo = [i];
  while (todo.length > 0) {
    const t = todo.pop()!;
    for (const [bit, step] of [[LINK_N, -width], [LINK_S, width], [LINK_E, 1], [LINK_W, -1]] as const) {
      if ((freewayLinks(w, t) & bit) && !seen.has(t + step)) { seen.add(t + step); todo.push(t + step); }
    }
  }
  return seen.size;
}

beforeEach(() => {
  w = landWorld(48);
  w.connections = [];
  w.budget.money = 10_000_000;
  w.politics.peakPopulation = 1_000_000;
  history = new CommandHistory(w);
  resetPlacementTurn();
});
afterEach(() => { freewayUnlock.skip = false; });

describe('the plan of a drag', () => {
  it('straight: the pointer draws the lead line; the partner goes south of a run east or west, east of a run north or south', () => {
    const east = planFreeway(w, T(10, 10), T(15, 10), 'x');
    expect(east.ok).toBe(true);
    expect(east.units.length).toBe(6);
    expect(east.units.every((u) => u.shape.kind === 'pair' && u.shape.side === LINK_S && u.ty === 10)).toBe(true);
    expect(east.tiles.length).toBe(12);
    expect(east.cost).toBe(12 * F.costPerTile);
    expect(planFreeway(w, T(15, 10), T(10, 10), 'x').units.every((u) => u.shape.kind === 'pair' && u.shape.side === LINK_S)).toBe(true);   // drawn west: partner south still
    expect(planFreeway(w, T(10, 10), T(10, 15), 'y').units.every((u) => u.shape.kind === 'pair' && u.shape.side === LINK_E)).toBe(true);   // drawn south: partner east
    expect(planFreeway(w, T(10, 15), T(10, 10), 'y').units.every((u) => u.shape.kind === 'pair' && u.shape.side === LINK_E)).toBe(true);   // drawn north: partner east
  });

  it('the first step of a drag never moves the block the press showed: every way, the run starts on the pressed tile with its partner where it was', () => {
    // The press shows the 2×2 block with the pressed tile at its north-west: (20, 20), (21, 20), (20, 21), (21, 21).
    const press = planFreeway(w, T(20, 20), T(20, 20));
    expect(press.tiles).toEqual([T(20, 20), T(20, 21), T(21, 20), T(21, 21)]);
    const shown = new Set(press.tiles.map((t) => t.tx + ',' + t.ty));
    for (const [dx, dy, axis, side, partner] of [[1, 0, 'x', LINK_S, T(20, 21)], [-1, 0, 'x', LINK_S, T(20, 21)], [0, 1, 'y', LINK_E, T(21, 20)], [0, -1, 'y', LINK_E, T(21, 20)]] as const) {
      for (const n of [1, 2, 6]) {
        const plan = planFreeway(w, T(20, 20), T(20 + n * dx, 20 + n * dy), axis, false, [T(20, 20), T(20 + dx, 20 + dy)]);
        expect(plan.ok).toBe(true);
        // The first unit is the pressed tile and its partner, both inside the block the press showed.
        expect([plan.units[0].tx, plan.units[0].ty, plan.units[0].shape]).toEqual([20, 20, { kind: 'pair', side }]);
        expect(plan.tiles[0]).toEqual(T(20, 20));
        expect(plan.tiles[1]).toEqual(partner);
        expect(shown.has(plan.tiles[1].tx + ',' + plan.tiles[1].ty)).toBe(true);
        expect(plan.units.every((u) => u.shape.kind === 'pair' && u.shape.side === side)).toBe(true);
      }
    }
  });

  it('a still click lays a 2×2 block from the tile clicked, and on a free end carries the run on by two pairs', () => {
    const block = planFreeway(w, T(10, 10), T(10, 10));
    expect(block.units.length).toBe(2);
    expect(block.tiles).toEqual([T(10, 10), T(10, 11), T(11, 10), T(11, 11)]);
    expect(block.cost).toBe(4 * F.costPerTile);
    expect(build(T(10, 10), T(10, 10))).toBeNull();
    expect(leadLineLength(at(10, 10))).toBe(2);
    // A still click on the run's east end (either tile) adds two more pairs eastward; on its west end, westward.
    expect(build(T(11, 11), T(11, 11))).toBeNull();
    expect(leadLineLength(at(10, 10))).toBe(4);
    expect(hasFreeway(w, at(13, 10))).toBe(true);
    expect(build(T(10, 10), T(10, 10))).toBeNull();
    expect(hasFreeway(w, at(8, 11))).toBe(true);
    expect(leadLineLength(at(10, 10))).toBe(6);
    // In the middle of a run a still click does nothing.
    expect(planFreeway(w, T(10, 10), T(10, 10)).reason).toBe('notAnEnd');
    expect(linksOk()).toBe(true);
  });

  it('a pointer that strays onto the partner row is still straight', () => {
    const p = planFreeway(w, T(10, 10), T(15, 11), 'x');
    expect(p.units.length).toBe(6);
    expect(p.units.every((u) => u.shape.kind === 'pair')).toBe(true);
  });

  it('each unit joins the one before it, and the far end joins on if something is there', () => {
    const p = planFreeway(w, T(10, 10), T(13, 10), 'x');
    expect(p.units.map((u) => u.links)).toEqual([0, LINK_W, LINK_W, LINK_W]);
    expect(p.units[0].tryLinks).toBe(LINK_W);
    expect(p.units[3].tryLinks).toBe(LINK_E);
  });

  it('one corner, either way, and the second leg ends in line with the pointer', () => {
    // Drawn east then south (towards the partner side): the lead takes the outside of the bend.
    const right = planFreeway(w, T(10, 10), T(16, 16), 'x');
    expect(right.ok).toBe(true);
    const corner = right.units.find((u) => u.shape.kind === 'corner')!;
    expect(corner.shape).toEqual({ kind: 'corner', inner: 2, leadInner: false });
    expect([corner.tx, corner.ty]).toEqual([15, 10]);                       // the block is x 15–16, y 10–11: its far column is the pointer's
    const leg2 = right.units.filter((u) => u.shape.kind === 'pair' && u.ty >= 12);
    expect(leg2.every((u) => u.tx === 16 && u.shape.kind === 'pair' && u.shape.side === LINK_W)).toBe(true);
    expect(leg2[leg2.length - 1].ty).toBe(16);
    // Drawn east then north (away from the partner side): the lead takes the inside.
    const left = planFreeway(w, T(10, 20), T(16, 14), 'x');
    const c2 = left.units.find((u) => u.shape.kind === 'corner')!;
    expect(c2.shape).toEqual({ kind: 'corner', inner: 0, leadInner: true });
    expect([c2.tx, c2.ty]).toEqual([16, 20]);                               // the block is x 16–17, y 20–21: its near column is the pointer's
    const up = left.units.filter((u) => u.shape.kind === 'pair' && u.ty < 20);
    expect(up.every((u) => u.tx === 16 && u.shape.kind === 'pair' && u.shape.side === LINK_E)).toBe(true);
    expect(up[up.length - 1].ty).toBe(14);
  });

  it('the first leg follows the axis the pointer first moved on; with none, the longer way goes first', () => {
    const yFirst = planFreeway(w, T(10, 10), T(16, 20), 'y');
    expect(yFirst.units[0].shape).toEqual({ kind: 'pair', side: LINK_E });  // heading south first
    const auto = planFreeway(w, T(10, 10), T(16, 20), null);
    expect(auto.units[0].shape).toEqual({ kind: 'pair', side: LINK_E });
    expect(planFreeway(w, T(10, 10), T(20, 16), null).units[0].shape).toEqual({ kind: 'pair', side: LINK_S });
  });

  it('says what is in the way, and costs more over water', () => {
    w.setZone(12, 10, ZONE_R);
    const p = planFreeway(w, T(10, 10), T(15, 10), 'x');
    expect(p.ok).toBe(false);
    expect(p.reason).toBe('blocked');
    expect(p.blocked).toEqual([T(12, 10)]);
    w.layers.terrain[at(12, 20)] = TERRAIN_WATER;
    expect(planFreeway(w, T(10, 20), T(15, 20), 'x').cost).toBe((11 + BALANCE.costs.bridgeMultiplier) * F.costPerTile);
    expect(planFreeway(w, T(44, 10), T(60, 10), 'x').reason).toBe('offMap');
    w.budget.money = 100;
    const poor = planFreeway(w, T(10, 30), T(15, 30), 'x');
    expect(poor.ok).toBe(true);
    expect(poor.affordable).toBe(false);
  });
});

describe('building from the plan', () => {
  it('a drag is one undo step, joined end to end', () => {
    const money = w.budget.money;
    expect(build(T(10, 10), T(16, 16), 'x')).toBeNull();
    expect(linksOk()).toBe(true);
    expect(leadLineLength(at(10, 10))).toBe(5 + 3 + 5);                     // 5 pairs, the corner's 3 outer tiles, 5 pairs
    expect(isFreewayCorner(w, at(15, 10))).toBe(true);
    expect(w.budget.money).toBe(money - (10 + 4 + 10) * F.costPerTile);
    history.undo();
    expect(w.layers.freeway.every((f) => f === 0)).toBe(true);
    expect(w.budget.money).toBe(money);
    history.redo();
    expect(leadLineLength(at(10, 10))).toBe(13);
  });

  it('the inside-lead corner joins up too', () => {
    expect(build(T(10, 20), T(16, 14), 'x')).toBeNull();
    expect(linksOk()).toBe(true);
    expect(leadLineLength(at(10, 20))).toBe(6 + 1 + 6);                     // 6 pairs, the corner's inner lead tile, 6 pairs
  });

  it('a drag from the free end of a run carries it on, from either of its two tiles, keeping its sides', () => {
    expect(build(T(10, 10), T(14, 10), 'x')).toBeNull();                    // lead row 10, partner row 11
    expect(build(T(14, 11), T(18, 11), 'x')).toBeNull();                    // started on the PARTNER tile of the end
    expect(leadLineLength(at(10, 10))).toBe(9);
    expect(isFreewayLead(w, at(18, 10))).toBe(true);
    expect(freewaySide(w, at(18, 10))).toBe(LINK_S);
    // Carried on westward from the other end: the sides stay (partner south), though a fresh run drawn west would put it north.
    expect(build(T(10, 10), T(7, 10), 'x')).toBeNull();
    expect(freewaySide(w, at(7, 10))).toBe(LINK_S);
    expect(leadLineLength(at(7, 10))).toBe(12);
    expect(linksOk()).toBe(true);
  });

  it('a drag cannot start in the middle of a run or cross one', () => {
    expect(build(T(10, 10), T(20, 10), 'x')).toBeNull();
    expect(planFreeway(w, T(15, 10), T(15, 20), 'y').reason).toBe('notAnEnd');
    expect(build(T(15, 10), T(15, 20), 'y')).toBe('plan');
    const cross = planFreeway(w, T(15, 5), T(15, 20), 'y');
    expect(cross.ok).toBe(false);
    expect(cross.reason).toBe('blocked');
  });

  it('a run drawn up to the free end of another joins it', () => {
    expect(build(T(20, 10), T(25, 10), 'x')).toBeNull();
    expect(build(T(10, 10), T(19, 10), 'x')).toBeNull();                    // ends beside the first run's west end, in line
    expect(leadLineLength(at(10, 10))).toBe(16);
  });

  it('a start within two tiles of a free end starts ON that end: the owner\'s case becomes a joined corner', () => {
    // An east–west run (lead row 10, partner row 11) ending at x 20. Then a north–south run begun one tile
    // off its end, at (21, 10), and dragged south.
    expect(build(T(10, 10), T(20, 10), 'x')).toBeNull();
    expect(freewaySnapStart(w, T(21, 10))).toEqual(T(20, 10));
    expect(build(T(21, 10), T(21, 20), 'y')).toBeNull();
    expect(linksOk()).toBe(true);
    expect(w.layers.freeway.some((f) => (f & 0x110) === 0x110)).toBe(true);   // a corner block was laid
    expect(isFreewayCorner(w, at(21, 10))).toBe(true);
    expect(leadLineLength(at(10, 10))).toBeGreaterThan(11 + 3 + 5);          // one line from the west end round the corner and south
    expect(hasFreeway(w, at(22, 20)) || hasFreeway(w, at(21, 20))).toBe(true);
  });

  it('snapped, straight on carries the run on and a still click adds two pairs; three tiles away nothing snaps', () => {
    expect(build(T(10, 10), T(20, 10), 'x')).toBeNull();
    expect(freewaySnapStart(w, T(22, 12))).toEqual(T(20, 11));               // two tiles each way: the nearer end tile
    expect(freewaySnapStart(w, T(23, 10))).toEqual(T(23, 10));               // three away: left alone
    expect(freewaySnapStart(w, T(15, 10))).toEqual(T(15, 10));               // on a freeway tile: never moved
    expect(build(T(22, 11), T(26, 11), 'x')).toBeNull();                     // begun two tiles past the end, dragged on east
    expect(leadLineLength(at(10, 10))).toBe(17);
    expect(build(T(27, 9), T(27, 9))).toBeNull();                            // a still click beside the new end: two more pairs
    expect(leadLineLength(at(10, 10))).toBe(19);
    expect(linksOk()).toBe(true);
    // The preview before the click is the same plan: its tiles are where the pairs will go, not under the pointer.
    expect(planFreeway(w, T(29, 12), T(29, 12)).tiles).toEqual([T(29, 10), T(29, 11), T(30, 10), T(30, 11)]);
  });

  it('a run may not lie edge to edge with another without joining it', () => {
    expect(build(T(10, 10), T(20, 10), 'x')).toBeNull();                     // rows 10–11
    // Alongside it, on the next two rows, well away from its ends.
    const beside = planFreeway(w, T(13, 12), T(17, 12), 'x');
    expect(beside.ok).toBe(false);
    expect(beside.reason).toBe('touching');
    expect(build(T(13, 12), T(17, 12), 'x')).toBe('plan');
    // A run that ends side-on against it.
    expect(planFreeway(w, T(15, 20), T(15, 12), 'y').reason).toBe('touching');
    // With a tile's gap it is fine.
    expect(planFreeway(w, T(13, 13), T(17, 13), 'x').ok).toBe(true);
    expect(planFreeway(w, T(15, 20), T(15, 13), 'y').ok).toBe(true);
    // Meeting its free end in line still joins (and is not "touching").
    expect(build(T(30, 10), T(21, 10), 'x')).toBeNull();
    expect(leadLineLength(at(10, 10))).toBe(21);
    expect(linksOk()).toBe(true);
  });

  it('a run drawn towards another run\'s end on either of its two rows joins it; it is never left touching', () => {
    expect(build(T(20, 10), T(25, 10), 'x')).toBeNull();                     // rows 10–11, west end at x 20
    // One row low, the pointer is on the end's second row: the run is laid in line with it (rows 10–11) and joins,
    // whichever side its lead is on (2026-12-24).
    const second = planFreeway(w, T(10, 11), T(19, 11), 'x');
    expect(second.ok).toBe(true);
    expect(second.tiles.every((t) => t.ty === 10 || t.ty === 11)).toBe(true);
    expect(planFreeway(w, T(10, 10), T(19, 10), 'x').ok).toBe(true);         // in line: fine
  });

  it('two corners need straight tiles between them', () => {
    expect(MIN_STRAIGHT).toBe(2);
    expect(w.layFreeway(20, 40, { kind: 'corner', inner: 2, leadInner: false })).toBe(true);   // open faces: west and south
    expect(freewayUnit(w, at(21, 41)).length).toBe(4);
    // Carried on south from the corner block's own face: a turn at once, or after one pair, is too tight.
    expect(planFreeway(w, T(21, 41), T(24, 42), 'y').reason).toBe('tooTight');
    expect(planFreeway(w, T(21, 41), T(24, 43), 'y').reason).toBe('tooTight');
    expect(build(T(21, 41), T(24, 43), 'y')).toBe('plan');
    // After two straight pairs it may turn; straight on is always fine.
    expect(planFreeway(w, T(21, 41), T(24, 44), 'y').ok).toBe(true);
    expect(planFreeway(w, T(21, 41), T(21, 46), 'y').ok).toBe(true);
    // A turn straight off a plain pair is fine too.
    expect(build(T(30, 10), T(31, 10), 'x')).toBeNull();
    expect(planFreeway(w, T(31, 10), T(32, 14), 'x').ok).toBe(true);
  });

  it('refused for money as a whole: nothing is left half built', () => {
    w.budget.money = 5 * F.costPerTile;
    expect(build(T(10, 10), T(15, 10), 'x')).toBe('funds');
    expect(w.layers.freeway.every((f) => f === 0)).toBe(true);
    expect(w.budget.money).toBe(5 * F.costPerTile);
  });
});

describe('political capital', () => {
  it('the plan quotes the whole drag once, and the build charges it and refunds it on undo', () => {
    homes(w, 10, 12, 20, 13);                                              // homes just south of where the run will go
    const far = planFreeway(w, T(10, 30), T(20, 30), 'x');
    expect(far.pc?.cost ?? 0).toBe(0);                                      // nobody near: no charge
    const near = planFreeway(w, T(10, 9), T(20, 9), 'x');
    expect(near.pc!.cost).toBeGreaterThan(0);
    w.budget.politicalCapital = 1000;
    expect(near.affordable).toBe(true);
    const before = w.budget.politicalCapital;
    expect(build(T(10, 9), T(20, 9), 'x')).toBeNull();
    expect(w.budget.politicalCapital).toBeLessThan(before);
    expect(before - w.budget.politicalCapital).toBeCloseTo(near.pc!.cost, 1);     // what the preview said
    history.undo();
    expect(w.budget.politicalCapital).toBeCloseTo(before, 6);
  });

  it('a city short of political capital is refused, with nothing left half built', () => {
    homes(w, 10, 12, 20, 13);
    w.budget.politicalCapital = 0.01;
    const plan = planFreeway(w, T(10, 9), T(20, 9), 'x');
    expect(plan.ok).toBe(true);
    expect(plan.affordable).toBe(false);
    expect(build(T(10, 9), T(20, 9), 'x')).toBe('politicalCapital');
    expect(w.layers.freeway.every((f) => f === 0)).toBe(true);
    expect(w.budget.politicalCapital).toBeCloseTo(0.01, 6);
  });
});

describe('the unlock', () => {
  it('freeways and their pieces unlock at the population in BALANCE, and stay unlocked', () => {
    expect(freewayUnlockPopulation()).toBe(20000);
    w.politics.peakPopulation = 0;
    expect(freewayUnlocked(w)).toBe(false);
    expect(buildingUnlocked(w, RAMP)).toBe(false);
    expect(unlockPopulation(TRUMPET)).toBe(20000);
    const cmd = new BuildFreewayCommand(10, 10, { kind: 'pair', side: LINK_S });
    expect(cmd.execute(w)).toBe(false);
    expect(cmd.failReason).toBe('locked');
    const piece = new PlaceBuildingCommand(20, 20, RAMP, 0);
    expect(piece.execute(w)).toBe(false);
    expect(piece.failReason).toBe('locked');
    expect(build(T(10, 10), T(15, 10), 'x')).toBe('locked');
    expect(planFreeway(w, T(10, 10), T(15, 10), 'x').affordable).toBe(false);
    w.stats.population = 20000;
    expect(freewayUnlocked(w)).toBe(true);
    w.stats.population = 5000; w.politics.peakPopulation = 20000;         // the city shrank
    expect(freewayUnlocked(w)).toBe(true);
    expect(new BuildFreewayCommand(10, 10, { kind: 'pair', side: LINK_S }).execute(w)).toBe(true);
  });

  it('?debug=true skips it, for the run and the pieces', () => {
    w.politics.peakPopulation = 0;
    freewayUnlock.skip = true;
    expect(build(T(10, 10), T(15, 10), 'x')).toBeNull();
    expect(new PlaceBuildingCommand(20, 20, TRUMPET, 0).execute(w)).toBe(true);
  });
});

describe('the tools', () => {
  it('the freeway tool drags; the ramp and freeway end tools place buildings', () => {
    expect(isPaintTool('freeway')).toBe(true);
    expect(buildingKindForPlacing('freewayRamp')).toBe(RAMP);
    expect(buildingKindForPlacing('freewayEnd')).toBe(TRUMPET);
    expect(commandForTool('freewayRamp', 20, 20, w)).toBeInstanceOf(PlaceBuildingCommand);
    expect(commandForTool('freeway', 20, 20, w)).toBeNull();                // it lays a whole plan, not a tile
  });

  it('a ramp held beside a freeway turns to stand at it, on either side', () => {
    expect(build(T(10, 20), T(30, 20), 'x')).toBeNull();                    // lead row 20, partner row 21
    w.setRoad(18, 22, ROAD_STREET);
    // South of the run: pointing at (20, 22), the row under the partner row, lays it alongside: stub (19, 22), merge tile (22, 22).
    const p = placementFor(w, RAMP, 20, 22);
    expect(p.check.ok).toBe(true);
    expect([p.tx, p.ty, p.rot]).toEqual([19, 22, 0]);
    const links = freewayPieceLinks(w, p.tx, p.ty, RAMP, p.rot);
    expect(links.lead).toBe(at(22, 20));
    expect(links.roads).toEqual([at(18, 22)]);
    // North of the run, on row 19: merge tile (17, 19).
    const n = placementFor(w, RAMP, 15, 19);
    expect(freewayPieceLinks(w, n.tx, n.ty, RAMP, n.rot).lead).toBe(at(17, 20));
    // Held across the run's line of travel (beyond its end), no turn meets it: it still fits, joined to nothing.
    const off = placementFor(w, RAMP, 40, 5);
    expect(off.check.ok).toBe(true);
    expect(freewayPieceLinks(w, off.tx, off.ty, RAMP, off.rot).lead).toBe(-1);
  });

  it('a freeway end held at the end of a run turns to meet it', () => {
    expect(build(T(20, 20), T(30, 20), 'x')).toBeNull();
    w.setRoad(17, 20, ROAD_HIGHWAY);
    const p = placementFor(w, TRUMPET, 18, 20);
    expect(p.check.ok).toBe(true);
    const links = freewayPieceLinks(w, p.tx, p.ty, TRUMPET, p.rot);
    expect(links.lead).toBe(at(20, 20));
    expect(links.roads).toEqual([at(17, 20)]);
  });

  it('Inspect names a freeway overhead, its open end, and a piece that joins nothing', () => {
    expect(build(T(20, 20), T(30, 20), 'x')).toBeNull();
    expect(freewayRows(w, at(25, 20))).toContain('Freeway overhead');
    expect(freewayRows(w, at(25, 20))).not.toContain('Open end');
    expect(freewayRows(w, at(30, 21))).toContain('Open end');
    expect(freewayRows(w, at(5, 5))).toBe('');
    expect(w.placeBuilding(5, 30, RAMP, 0)).toBe(true);
    expect(freewayRows(w, at(6, 30))).toContain('no freeway');
    expect(hasFreeway(w, at(25, 21))).toBe(true);
  });
});
