// Freeways phase 4 (FREEWAY_DESIGN.md §7, sim/freewayNuisance.ts): living beside a freeway. One source
// per pair, per corner block and per piece; pollution, land value and the PC quote read the same layer.

import { describe, it, expect, beforeEach, afterEach } from 'vitest';
import type { World } from '../sim/World';
import { BALANCE } from '../data/balance';
import { BUILDING_FREEWAY_RAMP, ZONE_R } from '../sim/constants';
import { LINK_S, LINK_W } from '../sim/rail';
import { freewayNuisance, freewayNuisanceIfAny, freewaySources, freewayWeightAt } from '../sim/freewayNuisance';
import { pcQuote, pcQuoteMany } from '../sim/politics';
import { BuildFreewayCommand } from '../commands/BuildFreewayCommand';
import { PollutionSystem } from '../sim/systems/PollutionSystem';
import { LandValueSystem } from '../sim/systems/LandValueSystem';
import { landWorld, homes, withoutActionCap } from './pcTestWorld';

withoutActionCap();

const N = BALANCE.freeway.nuisance as { pollution: number; landValue: number };
const shipped = { ...N };
// Tests run with PC switched off (PC_OFF): turn the freeway's rate on, at its shipped value.
const PCN = BALANCE.politicalCapital.nuisance as { freewayPerResident?: number };
const RATE = 0.03;
let savedRate: number | undefined;
beforeEach(() => { savedRate = PCN.freewayPerResident; PCN.freewayPerResident = RATE; });
afterEach(() => { PCN.freewayPerResident = savedRate; });
const POP = BALANCE.growth.popPerLevel[3];
let w: World;
const idx = (x: number, y: number) => w.grid.idx(x, y);
const pair = (x: number, y: number) => ({ type: 'freeway' as const, tx: x, ty: y, shape: { kind: 'pair' as const, side: LINK_S } });
/** A straight run heading east: leads on row `y`, partners on row `y + 1`. */
function runEast(x0: number, x1: number, y: number): void {
  for (let x = x0; x <= x1; x++) {
    expect(w.layFreeway(x, y, { kind: 'pair', side: LINK_S })).toBe(true);
    if (x > x0) expect(w.linkFreeway(idx(x, y), LINK_W)).toBe(true);
  }
}

beforeEach(() => {
  w = landWorld(48);
  w.connections = [];
  w.budget.money = 10_000_000;
  w.budget.politicalCapital = 1000;
  w.politics.peakPopulation = 1_000_000;   // a city that has unlocked freeways (phase 5: BuildFreewayCommand refuses with 'locked' before 20k)
});
afterEach(() => { Object.assign(N, shipped); });

describe('the freewayNuisance layer', () => {
  it('is felt from each unit\'s nearest tile over the PC nuisance bands, strongest source wins', () => {
    expect(freewayNuisanceIfAny(w)).toBeNull();
    runEast(10, 20, 20);   // rows 20 (leads) and 21 (partners)
    const L = freewayNuisance(w);
    expect(freewaySources(w).length).toBe(11);   // one per pair, not per tile
    expect(L[idx(15, 20)]).toBe(255);            // under it
    expect(L[idx(15, 23)]).toBe(255);            // 2 below the partner row
    expect(L[idx(15, 25)]).toBe(Math.round(255 * freewayWeightAt(4)));
    expect(L[idx(15, 14)]).toBe(Math.round(255 * freewayWeightAt(6)));
    expect(L[idx(15, 13)]).toBe(0);              // past the radius
    expect(L[idx(15, 27)]).toBe(Math.round(255 * 0.3));
    expect(freewayNuisanceIfAny(w)).toBe(L);
  });

  it('counts a corner block once, and an interchange piece as a source', () => {
    expect(w.layFreeway(10, 10, { kind: 'corner', inner: 3, leadInner: false })).toBe(true);
    expect(freewaySources(w)).toHaveLength(1);
    expect(freewaySources(w)[0]).toHaveLength(4);
    expect(w.placeBuilding(30, 30, BUILDING_FREEWAY_RAMP)).toBe(true);
    expect(freewaySources(w)).toHaveLength(2);
    expect(freewayNuisance(w)[idx(30, 32)]).toBe(255);
  });

  it('is rebuilt when the freeway changes', () => {
    runEast(10, 12, 20);
    expect(freewayNuisance(w)[idx(11, 23)]).toBe(255);
    for (let x = 10; x <= 12; x++) expect(w.removeFreeway(x, 20)).toBe(true);
    expect(freewayNuisance(w)[idx(11, 23)]).toBe(0);
    expect(freewayNuisanceIfAny(w)).toBeNull();
  });
});

describe('pollution and land value beside a freeway', () => {
  it('holds pollution at a floor of `pollution` × weight, and nothing without a freeway', () => {
    homes(w, 10, 23, 20, 27, 2);
    const sys = new PollutionSystem();
    sys.update(w);
    expect(w.layers.pollution[idx(15, 23)]).toBe(0);
    runEast(5, 25, 20);
    for (let k = 0; k < 20; k++) sys.update(w);
    // The floor, less what spreads away to the quieter tiles beyond before the next tick restores it.
    expect(w.layers.pollution[idx(15, 23)]).toBeGreaterThanOrEqual(N.pollution * 0.7);
    expect(w.layers.pollution[idx(15, 23)]).toBeLessThanOrEqual(N.pollution);
    expect(w.layers.pollution[idx(15, 27)]).toBeLessThan(w.layers.pollution[idx(15, 23)]);
    N.pollution = 0;
    const off = new PollutionSystem();
    w.layers.pollution.fill(0);
    off.update(w);
    expect(w.layers.pollution[idx(15, 23)]).toBe(0);
  });

  it('lowers land value beside it', () => {
    homes(w, 10, 23, 20, 30, 2);
    const settle = () => { const lv = new LandValueSystem(); for (let k = 0; k < 200; k++) lv.update(w); return w.layers.landValue[idx(15, 23)]; };
    N.pollution = 0;   // land value's own term only
    const before = settle();
    runEast(5, 25, 20);
    const after = settle();
    // Within the last few points of its target (land value eases in by whole steps).
    expect(before - after).toBeGreaterThanOrEqual(N.landValue * 0.6);
    expect(before - after).toBeLessThanOrEqual(N.landValue + 1);
  });
});

describe('the PC quote for laying a freeway', () => {
  it('charges each home within the bands perResident × weight, one source per unit', () => {
    homes(w, 15, 22, 15, 22, 3);   // one level-3 home right below the partner row
    homes(w, 15, 26, 15, 26, 3);   // one 5 tiles down from it (weight 0.3)
    const q = pcQuote(w, pair(15, 20));
    expect(q.displacedPopulation).toBe(0);
    const near = q.parts.find((p) => p.reason === 'nuisance' && p.ty === 22)!;
    const far = q.parts.find((p) => p.reason === 'nuisance' && p.ty === 26)!;
    expect(near.amount).toBeCloseTo(-POP * RATE * 1);
    expect(far.amount).toBeCloseTo(-POP * RATE * freewayWeightAt(5));
    // A drag adds up over its units, as track does over its tiles.
    const drag = pcQuoteMany(w, [14, 15, 16].map((x) => pair(x, 20)));
    expect(drag.cost).toBeGreaterThan(q.cost * 2);
    // A corner is one source.
    const corner = pcQuote(w, { type: 'freeway', tx: 15, ty: 19, shape: { kind: 'corner', inner: 3, leadInner: false } });
    expect(corner.parts.filter((p) => p.reason === 'nuisance' && p.ty === 22)).toHaveLength(1);
  });

  it('is nothing where it cannot be laid, or with perResident 0', () => {
    homes(w, 15, 22, 15, 22, 3);
    expect(pcQuote(w, pair(15, 22)).parts).toHaveLength(0);   // over a home: refused by the layer's rules
    PCN.freewayPerResident = 0;
    expect(pcQuote(w, pair(15, 20)).cost).toBe(0);
  });

  it('is charged by BuildFreewayCommand and refunded on undo', () => {
    homes(w, 15, 22, 17, 22, 3);
    const pc = w.budget.politicalCapital;
    const q = pcQuote(w, pair(16, 20));
    expect(q.cost).toBeGreaterThan(0);
    const cmd = new BuildFreewayCommand(16, 20, { kind: 'pair', side: LINK_S });
    expect(cmd.execute(w)).toBe(true);
    expect(w.budget.politicalCapital).toBeCloseTo(pc - q.cost);
    cmd.undo(w);
    expect(w.budget.politicalCapital).toBeCloseTo(pc);
    // Refused for lack of PC.
    w.budget.politicalCapital = 0;
    const broke = new BuildFreewayCommand(16, 20, { kind: 'pair', side: LINK_S });
    expect(broke.execute(w)).toBe(false);
    expect(broke.failReason).toBe('politicalCapital');
  });

  it('prices an interchange piece by the building quote', () => {
    homes(w, 30, 33, 31, 33, 3);
    const q = pcQuote(w, { type: 'building', tx: 30, ty: 30, kind: BUILDING_FREEWAY_RAMP });
    expect(q.parts.filter((p) => p.reason === 'nuisance').length).toBeGreaterThan(0);
    expect(w.layers.zone[idx(30, 33)]).toBe(ZONE_R);
  });
});
