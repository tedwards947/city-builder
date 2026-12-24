// Ruining shops and industry on purpose must not fill the PC bar (audit 2026-12-24): taking their road costs nothing,
// so clearing the ruins they become pays nothing. Blight the player did not make still pays.
import { describe, it, expect } from 'vitest';
import { landWorld } from './pcTestWorld';
import type { World } from '../sim/World';
import { BALANCE } from '../data/balance';
import { CommandHistory } from '../commands/CommandHistory';
import { BuildRoadCommand } from '../commands/BuildRoadCommand';
import { BulldozeCommand } from '../commands/BulldozeCommand';
import { PaintZoneCommand } from '../commands/PaintZoneCommand';
import { pcQuote, pruneCutOff } from '../sim/politics';
import { serialize, deserialize } from '../persistence/Serializer';
import { ZONE_C, ZONE_I, ROAD_STREET, ROAD_HIGHWAY } from '../sim/constants';

const W = 48, REWARD = 3 * BALANCE.politicalCapital.disruptionCosts.abandonedBuildingReward;
/** A street along y = 10 from x = 10 to 19 with level-3 shops above it and industry below. */
function strip(): { w: World; h: CommandHistory } {
  const w = landWorld(W); w.budget.money = 1e6; w.budget.politicalCapital = 20;
  for (let x = 10; x < 20; x++) {
    w.setRoad(x, 10, ROAD_STREET);
    w.setZone(x, 9, ZONE_C); w.layers.devLevel[w.grid.idx(x, 9)] = 3;
    w.setZone(x, 11, ZONE_I); w.layers.devLevel[w.grid.idx(x, 11)] = 3;
  }
  return { w, h: new CommandHistory(w) };
}
const ruin = (w: World) => { for (let x = 10; x < 20; x++) for (const y of [9, 11]) w.layers.abandoned[w.grid.idx(x, y)] = 1; };
const reward = (w: World, x: number, y: number) => pcQuote(w, { type: 'bulldoze', tx: x, ty: y }).reward;

describe('ruins of shops and industry', () => {
  it('pay when the player did not make them', () => {
    const { w, h } = strip();
    ruin(w);
    expect(reward(w, 12, 9)).toBeCloseTo(REWARD, 6);
    expect(h.run(new BulldozeCommand(12, 9))).toBe(true);
    expect(w.budget.politicalCapital).toBeCloseTo(20 + REWARD, 6);
  });

  it('pay nothing after the player bulldozed their street', () => {
    const { w, h } = strip();
    h.beginBatch(); for (let x = 10; x < 20; x++) h.run(new BulldozeCommand(x, 10)); h.endBatch();
    expect(w.budget.politicalCapital).toBe(20);                     // cutting them off is free…
    expect(w.cutOff.size).toBe(20);
    ruin(w);
    expect(reward(w, 12, 9)).toBe(0);                               // …so the ruins are worth nothing
    h.beginBatch();
    for (let x = 10; x < 20; x++) { h.run(new BulldozeCommand(x, 9)); h.run(new PaintZoneCommand(x, 11, ZONE_I)); }
    h.endBatch();
    expect(w.budget.politicalCapital).toBe(20);
    pruneCutOff(w);
    expect(w.cutOff.size).toBe(0);                                  // cleared lots are forgotten
  });

  it('pay nothing after a highway replaced their street', () => {
    const { w, h } = strip();
    h.beginBatch(); for (let x = 10; x < 20; x++) h.run(new BuildRoadCommand(x, 10, ROAD_HIGHWAY)); h.endBatch();
    expect(w.layers.abandoned[w.grid.idx(12, 9)]).toBe(1);          // abandoned at once
    const pc = w.budget.politicalCapital;
    h.beginBatch(); for (let x = 10; x < 20; x++) for (const y of [9, 11]) h.run(new PaintZoneCommand(x, y, y === 9 ? ZONE_C : ZONE_I)); h.endBatch();
    expect(w.budget.politicalCapital).toBe(pc);
  });

  it('pay nothing after the player took their street back with undo', () => {
    const w = landWorld(W); w.budget.money = 1e6; w.budget.politicalCapital = 20;
    const h = new CommandHistory(w);
    h.beginBatch(); for (let x = 10; x < 20; x++) h.run(new BuildRoadCommand(x, 10)); h.endBatch();
    for (let x = 10; x < 20; x++) { w.setZone(x, 9, ZONE_C); w.layers.devLevel[w.grid.idx(x, 9)] = 3; }
    expect(h.undo()).toBeNull();
    for (let x = 10; x < 20; x++) w.layers.abandoned[w.grid.idx(x, 9)] = 1;
    expect(reward(w, 12, 9)).toBe(0);
  });

  it('pay again once the cut is undone, or the street is back and the shop has recovered', () => {
    const { w, h } = strip();
    h.run(new BulldozeCommand(12, 10));
    expect(w.cutOff.size).toBe(2);
    h.undo();
    expect(w.cutOff.size).toBe(0);

    h.run(new BulldozeCommand(12, 10));
    pruneCutOff(w);
    expect(w.cutOff.size).toBe(2);                                  // no road, not yet a ruin: still marked
    h.run(new BuildRoadCommand(12, 10));
    w.layers.abandoned[w.grid.idx(12, 9)] = 1;                      // the shop fell before the street came back; the factory did not
    pruneCutOff(w);
    expect([...w.cutOff]).toEqual([w.grid.idx(12, 9)]);
    expect(reward(w, 12, 9)).toBe(0);
    w.layers.abandoned[w.grid.idx(12, 11)] = 1;                     // later, real blight
    expect(reward(w, 12, 11)).toBeCloseTo(REWARD, 6);
  });

  it('are remembered by a save', () => {
    const { w, h } = strip();
    h.run(new BulldozeCommand(12, 10));
    const back = deserialize(serialize(w));
    expect([...back.cutOff].sort()).toEqual([...w.cutOff].sort());
    expect(deserialize({ ...serialize(w), cutOff: undefined }).cutOff.size).toBe(0);
  });
});
