// A refused undo must leave the city, the stack and the listeners EXACTLY as they were (CITY-ONCALL on #1177: the
// put-back of an undo an event refuses could be refused itself in debt, half work in a stroke, and kept the political
// capital it charged). Used by the fair's, the marathon's and the Games' tests.

import { expect } from 'vitest';
import type { World } from '../sim/World';
import type { CommandHistory } from '../commands/CommandHistory';
import { serialize } from '../persistence/Serializer';

/** The whole saved city as one string (typed arrays spelled out). */
export function savedCity(w: World): string {
  return JSON.stringify(serialize(w), (_, v) => (ArrayBuffer.isView(v) ? Array.from(v as unknown as ArrayLike<number>) : v));
}

/** Undo is refused, twice over, and nothing at all has changed or been heard. */
export function expectUndoRefusedExactly(w: World, h: CommandHistory): void {
  const heard: string[] = [];
  const types = ['pcChanged', 'pcAction', 'roadLost', 'tileCleared', 'buildingPlaced', 'buildingRemoved', 'roadBuilt', 'moneyChanged'];
  const on = types.map((type) => { const f = () => heard.push(type); w.events.on(type, f); return [type, f] as const; });
  for (let k = 0; k < 2; k++) {
    const before = savedCity(w), cut = [...w.cutOff].sort(), stack = [h.canUndo, h.canRedo], rng = rngAt(w);
    expect(h.undo()).toBe('eventOn');
    expect([...w.cutOff].sort()).toEqual(cut);
    expect(w.budget.money).toBe(JSON.parse(before).budget.money);
    expect(w.budget.politicalCapital).toBe(JSON.parse(before).budget.politicalCapital);
    expect(savedCity(w) === before, 'the whole saved city').toBe(true);
    expect([h.canUndo, h.canRedo]).toEqual(stack);
    expect(heard).toEqual([]);
    expect(rngAt(w), 'the random numbers').toBe(rng);
  }
  for (const [type, f] of on) w.events.off(type, f);
}

/** Where the city's random numbers are (sim/rng.ts). */
export const rngAt = (w: World): number => (w.rng as unknown as { state: number }).state;

/**
 * CITY-ONCALL's test (#1179): a city where undo was pressed and refused must run on exactly like its twin where
 * undo was never pressed. `outcome(press)` builds the city afresh, presses undo while the event runs if `press`
 * (it must be refused), lets the event end, does the real undo, and returns the city; both must be the same city.
 */
export function expectLikeTwin(outcome: (press: boolean) => { w: World; h: CommandHistory }): void {
  const a = outcome(true), b = outcome(false);
  expect(a.w.budget.money, 'money after the real undo').toBe(b.w.budget.money);
  expect(a.w.budget.politicalCapital, 'political capital after the real undo').toBe(b.w.budget.politicalCapital);
  expect(rngAt(a.w), 'the random numbers').toBe(rngAt(b.w));
  expect(savedCity(a.w) === savedCity(b.w), 'the whole saved city').toBe(true);
  expect([a.h.canUndo, a.h.canRedo]).toEqual([b.h.canUndo, b.h.canRedo]);
  // And on from there: the step redone and undone again.
  for (const { h } of [a, b]) { h.redo(); h.undo(); }
  expect(savedCity(a.w) === savedCity(b.w), 'after redo and undo').toBe(true);
}
