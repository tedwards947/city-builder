// Grazing livestock (render/livestock.ts): the clock stops with the game, beasts stay in their field, and a view
// with no farms asks for no frames.

import { describe, it, expect, beforeEach } from 'vitest';
import { GrazeClock, beastAt, Livestock } from '../render/livestock';
import { cellHerd, ROLE_PASTURE, ROLE_FEEDLOT, ROLE_PENS, FIELD, ANIM_MIN_TILE } from '../render/countryside';
import { frameReport, beginFrameReport, GRAZE_FPS } from '../render/frameReport';
import type { World } from '../sim/World';

const fakeWorld = (tick = 0) => ({ tick }) as unknown as World;

describe('the grazing clock', () => {
  it('runs while the sim ticks, and stops soon after it is paused', () => {
    const c = new GrazeClock(), w = fakeWorld(10);
    expect(c.advance(w, 0, false)).toBe(false);   // a world just seen: nothing known to be running yet
    let now = 0;
    for (let k = 0; k < 20; k++) { now += 100; if (k % 5 === 0) (w as { tick: number }).tick++; c.advance(w, now, false); }
    expect(c.t).toBeGreaterThan(1.5);
    // Paused: no more ticks. Within the hold the clock still runs; after it, it stands, and says so.
    const at = c.t;
    for (let k = 0; k < 30; k++) { now += 100; c.advance(w, now, false); }
    expect(c.advance(w, now + 100, false)).toBe(false);
    const stopped = c.t;
    expect(stopped).toBeLessThan(at + 1.6);
    for (let k = 0; k < 30; k++) { now += 100; c.advance(w, now, false); }
    expect(c.t).toBe(stopped);
  });

  it('stands still under reduced motion', () => {
    const c = new GrazeClock(), w = fakeWorld(0);
    c.advance(w, 0, true);
    for (let k = 1; k < 20; k++) { (w as { tick: number }).tick++; expect(c.advance(w, k * 100, true)).toBe(false); }
    expect(c.t).toBe(0);
  });

  it('does not leap after the loop slept', () => {
    const c = new GrazeClock(), w = fakeWorld(0);
    c.advance(w, 0, false);
    (w as { tick: number }).tick++; c.advance(w, 100, false);
    (w as { tick: number }).tick++; c.advance(w, 5100, false);
    expect(c.t).toBeLessThanOrEqual(0.35);
  });
});

describe('beasts at pasture, in a feedlot and in the pig paddock', () => {
  // An L-shaped field: the cell's tiles but for its north-east quarter.
  const cx = 3, cy = 2, ox = cx * FIELD, oy = cy * FIELD;
  const inField = (tx: number, ty: number) => tx >= ox && ty >= oy && tx < ox + FIELD && ty < oy + FIELD && !(tx >= ox + 8 && ty < oy + 8);
  const blockedFor = (extra: (x: number, y: number) => boolean) => (x: number, y: number) =>
    x < ox + 1.2 || y < oy + 1.2 || x > ox + FIELD - 1.2 || y > oy + FIELD - 1.2 || !inField(Math.floor(x), Math.floor(y)) || extra(x, y);

  for (const [name, role, farm] of [['dairy pasture', ROLE_PASTURE, 'dairy'], ['sheep pasture', ROLE_PASTURE, 'sheep'], ['feedlot', ROLE_FEEDLOT, 'beef'], ['pig paddock', ROLE_PENS, 'pigs']] as const) {
    it(`${name}: every beast stays on its field over ten minutes of play, and they move`, () => {
      const herd = cellHerd(cx, cy, role, farm, 'summer', inField), blocked = blockedFor(herd.blocked);
      expect(herd.beasts.length).toBeGreaterThan(5);
      const at = { x: 0, y: 0, dir: 1 };
      let moved = 0;
      for (const b of herd.beasts) {
        expect(inField(Math.floor(b.x), Math.floor(b.y))).toBe(true);
        let px = NaN;
        for (let t = 0; t < 600; t += 0.7) {
          beastAt(b, t, blocked, at);
          // On the field (its resting spot, or a spot the rules allowed), and never more than its roam and drift away.
          expect(inField(Math.floor(at.x), Math.floor(at.y))).toBe(true);
          expect(Math.abs(at.x - b.x)).toBeLessThan(b.roam * 2.5 + 0.01 + (b.group >= 0 ? Math.abs(b.x - b.gx) : 0));
          expect(Math.abs(at.dir)).toBe(1);
          if (!Number.isNaN(px) && Math.abs(at.x - px) > 1e-6) moved++;
          px = at.x;
        }
      }
      expect(moved).toBeGreaterThan(0);
    });
  }

  it('is the same wherever the frames fall (a function of the clock alone)', () => {
    const herd = cellHerd(cx, cy, ROLE_PASTURE, 'beef', 'spring', inField), blocked = blockedFor(herd.blocked);
    const a = { x: 0, y: 0, dir: 1 }, b = { x: 0, y: 0, dir: 1 };
    for (const beast of herd.beasts) { beastAt(beast, 123.4, blocked, a); beastAt(beast, 99, blocked, b); beastAt(beast, 123.4, blocked, b); expect(b).toEqual(a); }
  });

  it('winter: pasture beasts and pigs are indoors; feedlot cattle stand still', () => {
    expect(cellHerd(cx, cy, ROLE_PASTURE, 'dairy', 'winter', inField).beasts).toHaveLength(0);
    expect(cellHerd(cx, cy, ROLE_PENS, 'pigs', 'winter', inField).beasts).toHaveLength(0);
    const lot = cellHerd(cx, cy, ROLE_FEEDLOT, 'beef', 'winter', inField).beasts;
    expect(lot.length).toBeGreaterThan(0);
    expect(lot.every(b => b.roam === 0)).toBe(true);
  });
});

describe('the frames grazing asks for', () => {
  beforeEach(() => beginFrameReport());
  it('none on a map without countryside, at any zoom', () => {
    const l = new Livestock(), ctx = {} as CanvasRenderingContext2D;
    const w = { tick: 1, annex: null, buildings: [], grid: { width: 64, height: 64 } } as unknown as World;
    for (const ts of [8, ANIM_MIN_TILE, 64]) l.draw(ctx, w, ts, (x) => x * ts, (y) => y * ts, 0, 0, 63, 63, 1000);
    expect(frameReport.fps).toBe(0);
    expect(GRAZE_FPS % 1 === 0 && 60 % GRAZE_FPS === 0).toBe(true);
  });
});
