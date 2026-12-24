// Two free ends that face each other in line join, whichever side each run's hidden lead line is on (owner
// 2026-12-24: a 2-wide gap between two ends in the same columns showed red, "Line up with the freeway's end").
// A run that has turned a corner has its lead on the other side from a fresh run in the same columns.

import { describe, it, expect, beforeEach } from 'vitest';
import type { World } from '../sim/World';
import { CommandHistory } from '../commands/CommandHistory';
import { planFreeway } from '../input/freewayPlan';
import { buildFreeway } from '../input/InputController';
import { resetPlacementTurn } from '../input/placement';
import { freewayLinks, isFreewayLead, canLinkFreeway } from '../sim/freeway';
import { LINK_E, LINK_N, LINK_S, LINK_W } from '../sim/rail';
import { landWorld } from './pcTestWorld';
import { addFreewayConnection, freewayMouthLead } from '../sim/connections';

let w: World;
let history: CommandHistory;
const at = (x: number, y: number) => w.grid.idx(x, y);
const T = (tx: number, ty: number) => ({ tx, ty });
type P = { tx: number; ty: number };
const build = (a: P, b: P, axis: 'x' | 'y' | null = null, trail: P[] | null = null) => buildFreeway(w, history, a, b, axis, trail);
const deck = () => w.layers.freeway.reduce((n, f) => n + (f ? 1 : 0), 0);
/** Every link is answered from the other side, on the same line (lead to lead, partner to partner). */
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
/** A straight north-south run in columns x and x + 1 over rows y0..y1, its lead in column `lead`. */
function column(x: number, y0: number, y1: number, lead: number): void {
  for (let y = y0; y <= y1; y++) {
    expect(w.layFreeway(lead, y, { kind: 'pair', side: lead === x ? LINK_E : LINK_W })).toBe(true);
    if (y > y0) expect(w.linkFreeway(at(lead, y), LINK_N)).toBe(true);
  }
}

beforeEach(() => {
  w = landWorld(48);
  w.connections = [];
  w.budget.money = 10_000_000;
  w.politics.peakPopulation = 1_000_000;
  history = new CommandHistory(w);
  resetPlacementTurn();
});

describe('two ends in line with their leads on opposite sides', () => {
  // Upper run rows 8–15, lead in column 20. Lower run rows 21–28, lead in column 21. The gap: rows 16–20.
  const crossed = () => { column(20, 8, 15, 20); column(20, 21, 28, 21); };

  for (const [name, from, to] of [
    ['down the lead column', T(20, 15), T(20, 20)], ['down the other column', T(21, 15), T(21, 20)],
    ['up from the lower end', T(21, 21), T(21, 16)], ['up its other column', T(20, 21), T(20, 16)],
  ] as const) {
    it(`join when the gap is drawn ${name}, and undo puts both runs back as they were`, () => {
      crossed();
      const before = Uint16Array.from(w.layers.freeway), money = w.budget.money;
      const plan = planFreeway(w, from, to, 'y');
      expect(plan.reason).toBeUndefined();
      expect(plan.ok).toBe(true);
      expect(build(from, to, 'y')).toBeNull();
      expect(deck()).toBe(2 * 21);
      expect(linksOk()).toBe(true);
      const lead = isFreewayLead(w, at(20, 8)) ? at(20, 8) : at(21, 8);
      const one = line(lead);
      expect(one.size).toBe(21);                                    // one lead line, end to end
      for (const t of one) expect(isFreewayLead(w, t)).toBe(true);
      expect(history.undo()).toBeNull();
      expect(Array.from(w.layers.freeway)).toEqual(Array.from(before));
      expect(w.budget.money).toBe(money);
      history.redo();
      expect(linksOk()).toBe(true);
      expect(line(isFreewayLead(w, at(20, 8)) ? at(20, 8) : at(21, 8)).size).toBe(21);
    });
  }

  it('join when a fresh run is drawn across the whole gap', () => {
    crossed();
    expect(build(T(20, 16), T(20, 20), 'y')).toBeNull();
    expect(linksOk()).toBe(true);
    expect(line(isFreewayLead(w, at(20, 8)) ? at(20, 8) : at(21, 8)).size).toBe(21);
  });

  it('come from ordinary drawing: a run that turned a corner, and a fresh run below it', () => {
    expect(build(T(8, 8), T(20, 14), 'x', [T(8, 8), T(9, 8)])).toBeNull();   // east, then south: lead column 20, partner 19, ending at row 14
    expect(build(T(19, 20), T(19, 28), 'y')).toBeNull();                      // a fresh run in the same two columns: lead 19, partner 20
    const upper = [at(19, 14), at(20, 14)].find((t) => isFreewayLead(w, t))!, lower = [at(19, 20), at(20, 20)].find((t) => isFreewayLead(w, t))!;
    expect(upper % 48).not.toBe(lower % 48);                                  // the leads are crossed, and nothing shows it
    const n = deck();
    expect(build(T(20, 14), T(20, 19), 'y')).toBeNull();
    expect(deck()).toBe(n + 10);
    expect(linksOk()).toBe(true);
    const all = line([at(19, 28), at(20, 28)].find((t) => isFreewayLead(w, t))!);
    expect(all.has(at(8, 8)) || all.has(at(8, 9))).toBe(true);                // one lead line from the far end to where the first run began
  });

  it('join when the drag ends on the other end\'s own tile, or a tile into that run', () => {
    for (const [from, to] of [[T(20, 15), T(20, 21)], [T(20, 15), T(21, 21)], [T(20, 15), T(20, 22)], [T(21, 21), T(21, 15)]] as const) {
      w.layers.freeway.fill(0); history = new CommandHistory(w);
      crossed();
      expect(planFreeway(w, from, to, 'y').ok).toBe(true);
      expect(build(from, to, 'y')).toBeNull();
      expect(deck()).toBe(2 * 21);
      expect(linksOk()).toBe(true);
    }
  });

  it('a run that stands on a freeway point at the map\'s edge still carries its traffic after its lines are swapped', () => {
    expect(addFreewayConnection(w, at(30, 0))).toBe(true);          // the mouth: (30, 0) and (31, 0)
    column(30, 0, 8, 31);                                           // from the mouth south, lead in column 31
    column(30, 14, 22, 30);                                         // a second run below, lead in column 30
    const point = w.connections.find((c) => c.kind === 'freeway')!;
    expect(freewayMouthLead(w, point)).toBe(at(31, 0));
    expect(build(T(30, 14), T(30, 9), 'y')).toBeNull();             // drawn up from the lower run: the mouth's run is the one swapped
    expect(linksOk()).toBe(true);
    const lead = freewayMouthLead(w, point);
    expect(lead).toBe(at(30, 0));                                   // the point reads the lead off the layer
    expect(line(lead).has(at(30, 22))).toBe(true);
    history.undo();
    expect(freewayMouthLead(w, point)).toBe(at(31, 0));
  });

  it('the plain join rule is unchanged: crossed leads link only when asked to swap', () => {
    column(20, 8, 15, 20); column(20, 16, 20, 21);                  // edge to edge, crossed
    expect(canLinkFreeway(w, at(20, 15), LINK_S)).toBe(false);
    expect(w.linkFreeway(at(20, 15), LINK_S)).toBe(false);
    expect(canLinkFreeway(w, at(20, 15), LINK_S, true)).toBe(true);
    const swapped: number[] = [];
    expect(w.linkFreeway(at(20, 15), LINK_S, swapped)).toBe(true);
    expect(swapped.length).toBe(10);
    expect(linksOk()).toBe(true);
  });
});
