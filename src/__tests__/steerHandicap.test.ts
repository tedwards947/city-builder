// A steering handicap (DoorProvider `steer`, the Games' shared crowd): it decides which door a trip takes, but the
// market's reach is judged without it, so nobody within reach is stranded by it. A plain handicap (an
// attraction's appeal) still counts towards the reach.

import { describe, it, expect, afterEach } from 'vitest';
import { TransitSystem } from '../sim/systems/TransitSystem';
import { addDoorProvider } from '../sim/TrafficData';
import { ROAD_STREET, ZONE_R } from '../sim/constants';
import { BALANCE } from '../data/balance';
import { landWorld } from './pcTestWorld';

const LE = BALANCE.leisure as unknown as { reach: number };
const shippedReach = LE.reach;
const ROW = 13;
let remove: (() => void) | null = null;
const reset = (): void => { remove?.(); remove = null; };
afterEach(() => { LE.reach = shippedReach; reset(); });

/** A street along ROW, four level-2 homes from x = 10, and doors of the leisure market at road tiles `doors` (x, handicap, steer). */
function run(doors: { x: number; head: number; steer: boolean }[]) {
  const w = landWorld(96);
  for (let x = 2; x <= 93; x++) w.setRoad(x, ROW, ROAD_STREET);
  for (let k = 0; k < 4; k++) { const i = w.grid.idx(10 + k, ROW + 1); w.layers.zone[i] = ZONE_R; w.layers.devLevel[i] = 2; w.layers.landValue[i] = 128; }
  remove = addDoorProvider((_w, market, add) => {
    if (market !== 'leisure') return;
    for (const d of doors) add(w.grid.idx(d.x, ROW), 1000, d.head, d.steer);
  });
  const t = new TransitSystem();
  w.tick = BALANCE.transit.flowInterval;
  t.update(w);
  const f = w.traffic!.leisure.field;
  return { demand: f.demand, stranded: f.stranded, load: (x: number) => f.doorLoad[w.grid.idx(x, ROW)] };
}

describe('a steering handicap', () => {
  it('leaves the reach alone: a home within reach of a steered door still goes', () => {
    LE.reach = 30;
    // About 22 tiles from the homes, so 37 with a handicap of 15.
    const plain = run([{ x: 35, head: 15, steer: false }]);
    expect(plain.demand).toBe(0);   // an appeal handicap counts, as before
    expect(plain.stranded).toBeGreaterThan(0);
    reset();
    const steered = run([{ x: 35, head: 15, steer: true }]);
    expect(steered.stranded).toBe(0);
    expect(steered.demand).toBeCloseTo(plain.stranded, 6);
  });

  it('still decides which door a trip takes', () => {
    LE.reach = 60;
    // The nearer door (about 7 tiles) is steered away by 20; the farther (about 17) has none.
    const r = run([{ x: 20, head: 20, steer: true }, { x: 30, head: 0, steer: true }]);
    expect(r.stranded).toBe(0);
    expect(r.load(30)).toBeGreaterThan(0);
    expect(r.load(20)).toBe(0);
  });

  it('on a tile two doors share, the smaller start decides the reach whatever order they come in', () => {
    LE.reach = 20;
    // About 22 tiles away: beyond the reach with a start of 0.
    const one = run([{ x: 35, head: 0, steer: true }]).stranded;
    expect(one).toBeGreaterThan(0);
    reset();
    expect(run([{ x: 35, head: 15, steer: true }, { x: 35, head: 0, steer: true }]).stranded).toBeCloseTo(one, 6);
    reset();
    expect(run([{ x: 35, head: 0, steer: true }, { x: 35, head: 15, steer: true }]).stranded).toBeCloseTo(one, 6);
    reset();
    // A plain handicap under a steered one on the same tile: the plain one's start counts, and it is travel.
    expect(run([{ x: 35, head: 15, steer: true }, { x: 35, head: 2, steer: false }]).stranded).toBeCloseTo(one, 6);
  });

  it('beyond the reach without it, a steered door strands as any door does', () => {
    LE.reach = 15;
    const r = run([{ x: 35, head: 5, steer: true }]);
    expect(r.demand).toBe(0);
    expect(r.stranded).toBeGreaterThan(0);
  });
});
