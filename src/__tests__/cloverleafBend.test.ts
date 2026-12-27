// A cloverleaf placed over a freeway BEND (owner, 2026-12-27; beside cloverleafOver.test.ts): held with its middle
// 2×2 exactly on the corner block, it takes the corner and the straight pairs of both arms over. What is left of
// each arm ends at its side and joins it, the other two sides stay open, and one undo puts everything back.

import { describe, it, expect, beforeEach } from 'vitest';
import type { World } from '../sim/World';
import { PlaceBuildingCommand } from '../commands/PlaceBuildingCommand';
import { BuildFreewayCommand } from '../commands/BuildFreewayCommand';
import { planFreeway } from '../input/freewayPlan';
import { freewayPieceLinks, freewayPieceJoined } from '../sim/freewayPieces';
import { cloverleafReplaces, hasFreeway, isFreewayCorner, freewayUnit } from '../sim/freeway';
import { CLOVERLEAF_SIZE } from '../sim/buildingShapes';
import { BUILDING_FREEWAY_CLOVERLEAF as CLOVER, BUILDING_FREEWAY_RAMP as RAMP, BUILDING_FREEWAY_END as END, ROAD_HIGHWAY } from '../sim/constants';
import { LINK_S } from '../sim/rail';
import { BALANCE } from '../data/balance';
import { TransitSystem } from '../sim/systems/TransitSystem';
import { createSystems, refreshCoverage } from '../sim/createSystems';
import { freewayPieceVolume } from '../sim/freewayPieces';
import { ROAD_STREET, ZONE_R, ZONE_I } from '../sim/constants';
import { landWorld } from './pcTestWorld';

let w: World;
const idx = (x: number, y: number) => w.grid.idx(x, y);
const T = (tx: number, ty: number) => ({ tx, ty });
const PRICE = () => BALANCE.buildings[CLOVER].cost, TILE = () => BALANCE.freeway.costPerTile;
const links = (x: number, y: number) => freewayPieceLinks(w, x, y, CLOVER, 0);

/** Draw a freeway with the tool from `a` to `b`, the first leg along `axis` (one bend when they aren't in line). */
function draw(a: { tx: number; ty: number }, b: { tx: number; ty: number }, axis: 'x' | 'y'): void {
  const plan = planFreeway(w, a, b, axis);
  expect(plan.ok).toBe(true);
  for (const u of plan.units) expect(new BuildFreewayCommand(u.tx, u.ty, u.shape, u.links, u.tryLinks).execute(w)).toBe(true);
}
/** The NW tile of the one corner block on the map. */
function corner(): { x: number; y: number } {
  const i = w.layers.freeway.findIndex((_, k) => isFreewayCorner(w, k));
  expect(i).toBeGreaterThanOrEqual(0);
  const nw = Math.min(...freewayUnit(w, i));
  return { x: nw % w.grid.width, y: Math.floor(nw / w.grid.width) };
}
const m = CLOVERLEAF_SIZE / 2 - 1;
/** Freeway tiles in the cloverleaf's footprint anchored at (x, y). */
function deckIn(x: number, y: number): number {
  let n = 0;
  for (let dy = 0; dy < CLOVERLEAF_SIZE; dy++) for (let dx = 0; dx < CLOVERLEAF_SIZE; dx++) if (hasFreeway(w, idx(x + dx, y + dy))) n++;
  return n;
}

beforeEach(() => {
  w = landWorld(64);
  w.connections = [];
  w.budget.money = 10_000_000;
  w.budget.politicalCapital = 100_000;
  w.politics.peakPopulation = 1_000_000;
});

// The four turns, each drawn both ways round (so the lead is on the inside of the bend and on the outside).
const BENDS: [string, [number, number], [number, number], 'x' | 'y'][] = [
  ['west then south', [12, 30], [32, 50], 'x'],
  ['south then west', [32, 50], [12, 30], 'y'],
  ['west then north', [12, 30], [32, 10], 'x'],
  ['north then west', [32, 10], [12, 30], 'y'],
  ['east then south', [52, 30], [32, 50], 'x'],
  ['south then east', [32, 50], [52, 30], 'y'],
  ['east then north', [52, 30], [32, 10], 'x'],
  ['north then east', [32, 10], [52, 30], 'y'],
];

describe('a cloverleaf over a freeway bend', () => {
  for (const [name, a, b, axis] of BENDS) {
    it(`takes over the corner and both arms (${name}); the arms join two sides, the other two stay open; undo restores it`, () => {
      draw(T(a[0], a[1]), T(b[0], b[1]), axis);
      const c = corner(), x = c.x - m, y = c.y - m;
      const before = Array.from(w.layers.freeway), money = w.budget.money, pc = w.budget.politicalCapital;
      const deck = deckIn(x, y);
      expect(deck).toBe(4 + 2 * 2 * m);                                   // the corner block and two pairs of each arm
      const check = w.checkPlacement(x, y, CLOVER);
      expect(check.ok).toBe(true);
      expect(check.replaces!.freeway.length).toBe(deck);                  // "Replaces N freeway tiles", and the refund
      const place = new PlaceBuildingCommand(x, y, CLOVER);
      expect(place.execute(w)).toBe(true);
      expect(deckIn(x, y)).toBe(0);
      expect(w.budget.money).toBe(money - (PRICE() - deck * TILE()));
      const l = links(x, y);
      expect(l.leads.length).toBe(2);                                     // one arm at each of two sides
      expect(l.roads).toEqual([]);
      expect(freewayPieceJoined(l)).toBe(true);
      // Each lead is just outside the block, on a middle row or column, and no corner tile is left anywhere.
      for (const lead of l.leads) {
        const lx = lead % w.grid.width - x, ly = Math.floor(lead / w.grid.width) - y;
        expect((lx === -1 || lx === CLOVERLEAF_SIZE) ? (ly === m || ly === m + 1) : ((ly === -1 || ly === CLOVERLEAF_SIZE) && (lx === m || lx === m + 1))).toBe(true);
      }
      expect(w.layers.freeway.some((_, k) => isFreewayCorner(w, k))).toBe(false);
      // The two sides without an arm are open: a highway laid up to one is taken as a road.
      const open: [number, number][] = [[x - 1, y + m], [x + CLOVERLEAF_SIZE, y + m], [x + m, y - 1], [x + m, y + CLOVERLEAF_SIZE]];
      const free = open.filter(([ox, oy]) => !hasFreeway(w, idx(ox, oy)));
      expect(free.length).toBe(2);
      expect(w.setRoad(free[0][0], free[0][1], ROAD_HIGHWAY)).toBe(true);
      expect(links(x, y).roads).toEqual([idx(free[0][0], free[0][1])]);
      w.clearTile(free[0][0], free[0][1]);
      // One undo: the layers bit for bit, the money and the political capital.
      place.undo(w);
      expect(Array.from(w.layers.freeway)).toEqual(before);
      expect(w.budget.money).toBe(money);
      expect(w.budget.politicalCapital).toBe(pc);
      expect(w.buildings.length).toBe(0);
      // Redo gives the same as the first time.
      expect(place.execute(w)).toBe(true);
      expect(links(x, y).leads.sort()).toEqual(l.leads.sort());
    });
  }

  it('carries commuters from one arm to the other through the piece, and the road network and services with them', () => {
    // Homes on a street at the west arm's freeway end, industry on a street at the south arm's.
    draw(T(12, 30), T(32, 50), 'x');
    const W = w.grid.width;
    const endAt = (near: [number, number]): { road: number } => {
      for (let ay = near[1] - 3; ay <= near[1] + 3; ay++) for (let ax = near[0] - 3; ax <= near[0] + 3; ax++) for (let rot = 0; rot < 4; rot++) {
        if (!w.canPlaceBuilding(ax, ay, END, rot) || freewayPieceLinks(w, ax, ay, END, rot).lead < 0) continue;
        expect(w.placeBuilding(ax, ay, END, rot)).toBe(true);
        // Its road goes straight on from its low side: away from the run.
        const tiles = w.buildingTilesAt(ax, ay), xs = tiles.map((i) => i % W), ys = tiles.map((i) => Math.floor(i / W));
        const lead = freewayPieceLinks(w, ax, ay, END, rot).lead, lx = lead % W, ly = Math.floor(lead / W);
        const x0 = Math.min(...xs), x1 = Math.max(...xs), y0 = Math.min(...ys), y1 = Math.max(...ys);
        const road = lx > x1 ? idx(x0 - 1, y0) : lx < x0 ? idx(x1 + 1, y0) : ly > y1 ? idx(x0, y0 - 1) : idx(x0, y1 + 1);
        return { road };
      }
      throw new Error('no freeway end fits');
    };
    const west = endAt([12, 30]), south = endAt([32, 50]);
    const wx = west.road % W, wy = Math.floor(west.road / W), sx = south.road % W, sy = Math.floor(south.road / W);
    for (let x = 3; x <= wx; x++) expect(w.setRoad(x, wy, ROAD_STREET)).toBe(true);
    for (let y = sy; y <= 60; y++) expect(w.setRoad(sx, y, ROAD_STREET)).toBe(true);
    for (let x = 3; x <= 7; x++) { const i = idx(x, wy - 1); w.layers.zone[i] = ZONE_R; w.layers.devLevel[i] = 2; w.layers.landValue[i] = 128; }
    for (let y = 56; y <= 59; y++) { const i = idx(sx + 1, y); w.layers.zone[i] = ZONE_I; w.layers.devLevel[i] = 3; w.layers.landValue[i] = 128; }
    const flow = BALANCE.transit.flowInterval;
    let pass = 0;
    const traffic = () => { const t = new TransitSystem(); for (let k = 0; k < 12; k++) { w.tick = ++pass * flow; t.update(w); } return w.traffic!; };
    const sim = createSystems();
    const home = idx(5, wy);
    // Before: round the bend.
    expect(traffic().jobs.field.dist[home]).toBeLessThan(Infinity);
    refreshCoverage(w, sim);
    expect(w.layers.roadNet[home]).toBe(w.layers.roadNet[idx(sx, 58)]);
    // The cloverleaf over the bend: the same trips, now through the piece.
    const c = corner(), x = c.x - m, y = c.y - m;
    const place = new PlaceBuildingCommand(x, y, CLOVER);
    expect(place.execute(w)).toBe(true);
    const t = traffic();
    expect(t.jobs.field.dist[home]).toBeLessThan(Infinity);
    expect(freewayPieceVolume(t, idx(x, y))).toBeGreaterThan(1);
    refreshCoverage(w, sim);
    expect(w.layers.roadNet[home]).toBe(w.layers.roadNet[idx(sx, 58)]);
    // Undone: round the bend again.
    place.undo(w);
    expect(traffic().jobs.field.dist[home]).toBeLessThan(Infinity);
  });

  it('traffic passes from one arm to the other through the piece: both arms are its node\'s', () => {
    draw(T(12, 30), T(32, 50), 'x');
    const c = corner(), x = c.x - m, y = c.y - m;
    expect(new PlaceBuildingCommand(x, y, CLOVER).execute(w)).toBe(true);
    const l = links(x, y);
    expect(l.leads.length).toBe(2);
    expect(l.reach).toBeGreaterThanOrEqual(2);
    expect(freewayPieceJoined(l)).toBe(true);
  });

  it('must be exactly on the corner: a tile off any way, it is refused and nothing changes', () => {
    draw(T(12, 30), T(32, 50), 'x');
    const c = corner(), x = c.x - m, y = c.y - m;
    const before = Array.from(w.layers.freeway), money = w.budget.money;
    for (const [dx, dy] of [[1, 0], [-1, 0], [0, 1], [0, -1], [1, 1], [-1, -1], [2, 0], [0, -2]]) {
      expect(w.canPlaceBuilding(x + dx, y + dy, CLOVER)).toBe(false);
      expect(cloverleafReplaces(w, x + dx, y + dy, CLOVERLEAF_SIZE).freeway.some((i) => isFreewayCorner(w, i))).toBe(false);
      expect(new PlaceBuildingCommand(x + dx, y + dy, CLOVER).execute(w)).toBe(false);
    }
    expect(Array.from(w.layers.freeway)).toEqual(before);
    expect(w.budget.money).toBe(money);
  });

  it('a second corner in the footprint, or an arm that bends again inside it, still blocks', () => {
    draw(T(12, 30), T(32, 50), 'x');
    const c = corner(), x = c.x - m, y = c.y - m;
    // A lone corner block in the footprint's corner, away from the arms.
    const far = [[x, y], [x + CLOVERLEAF_SIZE - 2, y], [x, y + CLOVERLEAF_SIZE - 2], [x + CLOVERLEAF_SIZE - 2, y + CLOVERLEAF_SIZE - 2]]
      .find(([fx, fy]) => w.layFreeway(fx, fy, { kind: 'corner', inner: 0, leadInner: true }));
    expect(far).toBeDefined();
    const check = w.checkPlacement(x, y, CLOVER);
    expect(check.ok).toBe(false);
    expect(check.blocked.length).toBe(4);
    expect(check.replaces!.freeway.length).toBeGreaterThan(0);            // centred all the same: the tool does not say "centre it"
    // An arm that bends again at the block's edge: its second corner block is half inside the footprint.
    w = landWorld(64); w.connections = []; w.budget.money = 10_000_000; w.budget.politicalCapital = 100_000; w.politics.peakPopulation = 1_000_000;
    expect(w.layFreeway(30, 30, { kind: 'corner', inner: 0, leadInner: true })).toBe(true);    // the bend: open to the west and the north
    expect(w.layFreeway(30, 27, { kind: 'corner', inner: 0, leadInner: true })).toBe(true);    // straight above it, three rows up: rows 27–28
    expect(w.layFreeway(30, 29, { kind: 'pair', side: 2 })).toBe(true);                        // the pair between them (row 29)
    expect(w.canPlaceBuilding(30 - m, 30 - m, CLOVER)).toBe(false);
    expect(cloverleafReplaces(w, 30 - m, 30 - m, CLOVERLEAF_SIZE).freeway.filter((i) => isFreewayCorner(w, i)).length).toBe(4);   // only the middle one
  });

  it('arms that end inside the block, or exactly at its side, are cut back like a straight run\'s end', () => {
    // A bend with one pair on each arm: both arms end inside the block. Nothing is left to join.
    expect(w.layFreeway(30, 30, { kind: 'corner', inner: 0, leadInner: true })).toBe(true);
    expect(w.layFreeway(30, 29, { kind: 'pair', side: 2 })).toBe(true);                        // north arm, one pair (row 29)
    expect(w.linkFreeway(idx(30, 29), LINK_S)).toBe(true);
    expect(w.layFreeway(29, 30, { kind: 'pair', side: LINK_S })).toBe(true);                   // west arm, one pair (column 29)
    expect(w.linkFreeway(idx(29, 30), 2)).toBe(true);
    const x = 30 - m, y = 30 - m, money = w.budget.money, before = Array.from(w.layers.freeway);
    const check = w.checkPlacement(x, y, CLOVER);
    expect(check.ok).toBe(true);
    expect(check.replaces!.freeway.length).toBe(8);
    const place = new PlaceBuildingCommand(x, y, CLOVER);
    expect(place.execute(w)).toBe(true);
    expect(w.budget.money).toBe(money - (PRICE() - 8 * TILE()));
    expect(links(x, y).leads).toEqual([]);
    expect(w.layers.freeway.every((f) => f === 0)).toBe(true);
    place.undo(w);
    expect(Array.from(w.layers.freeway)).toEqual(before);
    // Arms that end exactly at the block's sides (two pairs each): all of both go, nothing is left outside.
    expect(w.layFreeway(30, 28, { kind: 'pair', side: 2 })).toBe(true);
    expect(w.linkFreeway(idx(30, 28), LINK_S)).toBe(true);
    expect(w.layFreeway(28, 30, { kind: 'pair', side: LINK_S })).toBe(true);
    expect(w.linkFreeway(idx(28, 30), 2)).toBe(true);
    expect(w.checkPlacement(x, y, CLOVER).replaces!.freeway.length).toBe(12);
    expect(new PlaceBuildingCommand(x, y, CLOVER).execute(w)).toBe(true);
    expect(w.layers.freeway.every((f) => f === 0)).toBe(true);
    expect(links(x, y).leads).toEqual([]);
  });

  it('a ramp or a freeway end on an arm inside the footprint still blocks; a ramp just outside stays joined', () => {
    draw(T(8, 30), T(32, 54), 'x');
    const c = corner(), x = c.x - m, y = c.y - m;
    // A ramp alongside the west arm, wholly outside the block: joined before and after.
    const rampSpot = (() => {
      for (const ry of [c.y - 1, c.y + 2]) for (let rx = x - 8; rx <= x - 4; rx++) for (let rot = 0; rot < 4; rot++) {
        if (w.canPlaceBuilding(rx, ry, RAMP, rot) && freewayPieceLinks(w, rx, ry, RAMP, rot).lead >= 0) {
          const shape = [0, 1, 2, 3].map((k) => (rot === 0 ? [rx + k, ry] : rot === 2 ? [rx - k, ry] : rot === 1 ? [rx, ry + k] : [rx, ry - k]));
          if (shape.every(([sx]) => sx < x)) return { rx, ry, rot };
        }
      }
      return null;
    })();
    expect(rampSpot).not.toBeNull();
    expect(w.placeBuilding(rampSpot!.rx, rampSpot!.ry, RAMP, rampSpot!.rot)).toBe(true);
    const leadBefore = freewayPieceLinks(w, rampSpot!.rx, rampSpot!.ry, RAMP, rampSpot!.rot).lead;
    expect(leadBefore).toBeGreaterThanOrEqual(0);
    // A ramp alongside the west arm INSIDE the footprint blocks the cloverleaf.
    const inside = (() => {
      for (const ry of [c.y - 1, c.y + 2]) for (let rx = x - 3; rx <= x + 1; rx++) for (let rot = 0; rot < 4; rot++) {
        if (w.canPlaceBuilding(rx, ry, RAMP, rot) && freewayPieceLinks(w, rx, ry, RAMP, rot).lead >= 0) return { rx, ry, rot };
      }
      return null;
    })();
    expect(inside).not.toBeNull();
    expect(w.canPlaceBuilding(x, y, CLOVER)).toBe(true);
    expect(w.placeBuilding(inside!.rx, inside!.ry, RAMP, inside!.rot)).toBe(true);
    expect(w.canPlaceBuilding(x, y, CLOVER)).toBe(false);
    expect(w.clearTile(inside!.rx, inside!.ry)).toBe(true);
    expect(w.canPlaceBuilding(x, y, CLOVER)).toBe(true);
    expect(new PlaceBuildingCommand(x, y, CLOVER).execute(w)).toBe(true);
    expect(freewayPieceLinks(w, rampSpot!.rx, rampSpot!.ry, RAMP, rampSpot!.rot).lead).toBe(leadBefore);
  });

  it('a freeway end on a short arm inside the footprint blocks', () => {
    expect(w.layFreeway(30, 30, { kind: 'corner', inner: 0, leadInner: true })).toBe(true);
    expect(w.layFreeway(29, 30, { kind: 'pair', side: LINK_S })).toBe(true);                   // west arm, one pair
    expect(w.linkFreeway(idx(29, 30), 2)).toBe(true);
    const x = 30 - m, y = 30 - m;
    expect(w.canPlaceBuilding(x, y, CLOVER)).toBe(true);
    expect(w.placeBuilding(27, 30, END, 0)).toBe(true);                                        // its block is x 27–28: inside the footprint
    expect(freewayPieceLinks(w, 27, 30, END, 0).lead).toBeGreaterThanOrEqual(0);
    expect(w.canPlaceBuilding(x, y, CLOVER)).toBe(false);
  });
});
