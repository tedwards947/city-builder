// A road edit's traffic pass spread over frames (TransitSystem.refreshInFrames; owner 2026-12-01: deleting
// roads in quick succession stuttered, a whole pass being about 110 ms on fullcity). The staged pass must
// publish exactly what the whole pass would, start over on another edit, and stand in for a tick's work.

import { describe, it, expect, beforeEach, afterEach } from 'vitest';
import { World } from '../sim/World';
import { TransitSystem } from '../sim/systems/TransitSystem';
import { BALANCE } from '../data/balance';
import { TERRAIN_GRASS, VEG_NONE, ZONE_R, ZONE_C, ZONE_I, ROAD_STREET, ROAD_NONE } from '../sim/constants';

const interval = BALANCE.transit.flowInterval;
const shippedFrom = TransitSystem.stagedFromRoads;

/** A grid town: streets every 6 tiles, homes, shops and industry between them. */
function town(): World {
  const size = 44;
  const w = new World(size, size, 0);
  for (let y = 4; y <= 40; y++) for (let x = 4; x <= 40; x++) {
    const i = w.grid.idx(x, y);
    w.layers.terrain[i] = TERRAIN_GRASS; w.layers.vegetation[i] = VEG_NONE;
    if (x % 6 === 4 || y % 6 === 4) w.layers.roadClass[i] = ROAD_STREET;
    else if ((x + y) % 2 === 0) {
      const d = ((x / 12) | 0) + ((y / 12) | 0);
      w.layers.zone[i] = d % 3 === 0 ? ZONE_C : d % 3 === 1 ? ZONE_I : ZONE_R;
      w.layers.devLevel[i] = 1 + ((x + 2 * y) % 3);
      w.layers.landValue[i] = 128;
    }
  }
  return w;
}
const cut = (w: World, x: number, y: number) => { w.layers.roadClass[w.grid.idx(x, y)] = ROAD_NONE; };
const picture = (w: World) => ({ volume: Array.from(w.traffic!.jobs.volume), congestion: Array.from(w.layers.congestion) });
/** A clock that moves 10 ms each time it is read: each frame's budget allows exactly one round. */
const slowClock = () => { let t = 0; return () => (t += 10); };

function settled(): { w: World; sys: TransitSystem } {
  const w = town();
  const sys = new TransitSystem();
  sys.recompute(w);
  w.tick = interval + 1;
  return { w, sys };
}

beforeEach(() => { TransitSystem.stagedFromRoads = 0; });
afterEach(() => { TransitSystem.stagedFromRoads = shippedFrom; });

describe('traffic after a road edit, spread over frames', () => {
  it('publishes exactly what the whole pass does, a round a frame, nothing before the last frame', () => {
    const a = settled(), b = settled();
    cut(a.w, 16, 10); cut(b.w, 16, 10);
    a.sys.refreshIfRoadsChanged(a.w);

    const v = b.w.traffic!.version, clock = slowClock();
    let frames = 0;
    b.sys.refreshInFrames(b.w, clock);           // the edit: the inputs are read, no round yet
    expect(b.sys.settlingAfterEdit).toBe(true);
    while (b.sys.settlingAfterEdit && frames < 40) {
      expect(b.w.traffic!.version).toBe(v);       // the old picture stays up until the new one is whole
      b.sys.refreshInFrames(b.w, clock);
      frames++;
    }
    expect(b.w.traffic!.version).toBe(v + 1);
    expect(frames).toBeGreaterThan(1);
    expect(frames).toBeLessThanOrEqual(13);       // up to 12 rounds, then the finish
    expect(picture(b.w)).toEqual(picture(a.w));
  });

  it('starts over on another edit, so a burst ends in one pass for the roads as they are', () => {
    const a = settled(), b = settled();
    cut(a.w, 16, 10); cut(a.w, 22, 16);
    a.sys.refreshIfRoadsChanged(a.w);

    const v = b.w.traffic!.version, clock = slowClock();
    cut(b.w, 16, 10);
    b.sys.refreshInFrames(b.w, clock);
    b.sys.refreshInFrames(b.w, clock);
    cut(b.w, 22, 16);                              // a second delete mid-pass
    for (let k = 0; k < 40 && (b.sys.settlingAfterEdit || b.w.traffic!.version === v); k++) b.sys.refreshInFrames(b.w, clock);
    expect(b.w.traffic!.version).toBe(v + 1);     // one pass published, not two
    // For the roads as they are now. It carries on from the round it had run (as a tick's pass does when the
    // roads change under it), so it is close to the whole pass, not equal to the bit.
    const pa = picture(a.w).congestion, pb = picture(b.w).congestion;
    let diff = 0, n = 0, worst = 0;
    for (let i = 0; i < pa.length; i++) if (b.w.layers.roadClass[i]) { const d = Math.abs(pa[i] - pb[i]); diff += d; n++; worst = Math.max(worst, d); }
    expect(diff / n).toBeLessThan(0.5);   // of 255 (0.002 when written)
    expect(worst).toBeLessThanOrEqual(8);
  });

  it('a tick during it takes a round instead of running a whole pass, a due tick too', () => {
    const { w, sys } = settled();
    const v = w.traffic!.version;
    cut(w, 16, 10);
    sys.refreshInFrames(w, slowClock());
    w.tick = interval * 2;                         // due
    sys.update(w);
    expect(sys.settlingAfterEdit).toBe(true);
    expect(w.traffic!.version).toBe(v);
    // An edit seen first by a tick starts the frames' pass too.
    cut(w, 22, 16);
    w.tick++;
    sys.update(w);
    expect(sys.settlingAfterEdit).toBe(true);
    expect(w.traffic!.version).toBe(v);
  });

  it('a small road network runs the pass whole at once, as before', () => {
    TransitSystem.stagedFromRoads = shippedFrom;   // 2000: this town has a few hundred road tiles
    const { w, sys } = settled();
    const v = w.traffic!.version;
    cut(w, 16, 10);
    sys.refreshInFrames(w);
    expect(sys.settlingAfterEdit).toBe(false);
    expect(w.traffic!.version).toBe(v + 1);
  });
});
