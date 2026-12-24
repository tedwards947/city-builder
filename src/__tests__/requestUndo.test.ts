// A request's reward must not survive the undo of the building that earned it (audit 2026-12-24: build the
// requested airport, collect 250 PC, undo, keep the PC and get the $2.0M back).
import { describe, it, expect } from 'vitest';
import { landWorld, homes } from './pcTestWorld';
import type { World } from '../sim/World';
import { BALANCE } from '../data/balance';
import { CommandHistory } from '../commands/CommandHistory';
import { PlaceBuildingCommand } from '../commands/PlaceBuildingCommand';
import { BuildRoadCommand } from '../commands/BuildRoadCommand';
import { openRequest, meetRequest } from '../sim/requests';
import { BUILDING_AIRPORT, BUILDING_POLICE, BUILDING_SCHOOL } from '../sim/constants';

const AREA = { x0: 0, y0: 0, x1: 15, y1: 15 };
const reward = (kind: string) => BALANCE.politicalCapital.requests.kinds[kind].reward;
function town(): { w: World; h: CommandHistory } {
  const w = landWorld(48); homes(w, 2, 2, 8, 4);
  w.budget.money = 1e8; w.budget.politicalCapital = 40; w.tick = 800;
  for (let x = 20; x <= 40; x++) w.setRoad(x, 19, 1);
  return { w, h: new CommandHistory(w) };
}
const later = (w: World, days = 1) => { w.tick += days * BALANCE.ticksPerDay; };

describe('undoing the building that met a request', () => {
  it('takes the airport reward back with the refund, and residents may ask again', () => {
    const { w, h } = town();
    const req = openRequest(w, 'airport', AREA, 120, 1);
    later(w, 3);
    const money = w.budget.money;
    expect(h.run(new PlaceBuildingCommand(20, 20, BUILDING_AIRPORT))).toBe(true);
    const pc = w.budget.politicalCapital;                           // after whatever placing it cost
    later(w);
    meetRequest(w, req);
    expect(w.budget.politicalCapital).toBeCloseTo(pc + reward('airport'), 6);
    expect(w.politics.requestNotBefore.airport).toBe(Number.MAX_SAFE_INTEGER);

    expect(h.undo()).toBeNull();
    expect(w.budget.money).toBe(money);
    expect(w.budget.politicalCapital).toBeCloseTo(40, 6);           // no PC kept
    expect(w.politics.requestNotBefore.airport).toBeUndefined();
    expect(w.buildings.some((b) => b.kind === BUILDING_AIRPORT)).toBe(false);

    h.redo();                                                       // and it is not paid twice, nor taken back twice
    const again = w.budget.politicalCapital;
    expect(h.undo()).toBeNull();
    expect(w.budget.politicalCapital).toBeCloseTo(40, 6);
    expect(again).toBeLessThanOrEqual(40);
  });

  it('is refused once the reward has been spent', () => {
    const { w, h } = town();
    const req = openRequest(w, 'airport', AREA, 120, 1);
    later(w);
    h.run(new PlaceBuildingCommand(20, 20, BUILDING_AIRPORT));
    later(w);
    meetRequest(w, req);
    w.budget.politicalCapital = 10;                                 // spent on something else
    expect(h.undo()).toBe('politicalCapital');
    expect(w.buildings.some((b) => b.kind === BUILDING_AIRPORT)).toBe(true);
    expect(w.budget.politicalCapital).toBe(10);
  });

  it('charges the step that built what was asked for, not the steps around it', () => {
    const { w, h } = town();
    h.run(new PlaceBuildingCommand(30, 20, BUILDING_SCHOOL));       // before the request: never charged
    later(w);
    const req = openRequest(w, 'police', AREA, 20, 1);
    later(w);
    h.run(new PlaceBuildingCommand(22, 20, BUILDING_POLICE));
    h.run(new PlaceBuildingCommand(26, 20, BUILDING_SCHOOL));
    h.run(new BuildRoadCommand(10, 30));
    later(w);
    meetRequest(w, req);
    const pc = () => w.budget.politicalCapital;
    let at = pc();
    h.undo();                                                       // the road
    expect(pc()).toBe(at);
    h.undo(); at = pc();                                            // the later school (its own PC, if any, goes back)
    h.undo();                                                       // the police station: its own PC and the reward
    const own = pc() - at;
    h.redo(); at = pc(); h.undo();
    expect(pc() - at).toBeCloseTo(own + reward('police'), 6);       // the second time there is no reward left to take
    at = pc();
    h.undo();                                                       // the school from before the request
    expect(pc() - at).toBeGreaterThanOrEqual(-1e-9);
  });

  it('a request met with nothing built since it was asked costs no undo', () => {
    const undoDelta = (ask: boolean): number => {
      const { w, h } = town();
      h.run(new PlaceBuildingCommand(22, 20, BUILDING_POLICE));
      later(w);
      if (ask) { const req = openRequest(w, 'police', AREA, 20, 1); later(w); meetRequest(w, req); }
      const at = w.budget.politicalCapital;
      expect(h.undo()).toBeNull();
      return w.budget.politicalCapital - at;
    };
    expect(undoDelta(true)).toBeCloseTo(undoDelta(false), 6);       // the station was there first: the reward is not its
  });
});
