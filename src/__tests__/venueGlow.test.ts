// The event venues and streets at night (render/clay/venueGlow.ts, streetLights.ts) and the drive-in's films.

import { describe, expect, it, vi } from 'vitest';
import { BUILDING_ARENA, BUILDING_DRIVE_IN, BUILDING_FAIRGROUND, BUILDING_STADIUM, BUILDING_VILLAGE, ROAD_NONE, ROAD_STREET } from '../sim/constants';
import { World } from '../sim/World';
import { screenAt } from '../render/clay/driveInArt';
import { FILM_REEL, FILMS, filmLight } from '../render/clay/driveInFilms';
import { hasPennants, pennantPoles } from '../render/clay/marathonArt';
import { buntingPoles } from '../render/clay/cruiseArt';
import type { CourseTile } from '../render/clay/marathonCourse';
import { venueGlow } from '../render/clay/venueGlow';

/** A canvas that takes any call and counts the pictures laid on it. */
function fakeCanvas(): { ctx: CanvasRenderingContext2D; laid: () => number } {
  let n = 0;
  const state: Record<string, unknown> = { globalAlpha: 1, globalCompositeOperation: 'source-over', getTransform: () => ({ a: 1 }) };
  const ctx = new Proxy(state, { get: (t, k) => (k === 'drawImage' ? () => { n++; } : k in t ? t[k as string] : () => ({ addColorStop: () => undefined })), set: (t, k, v) => { t[k as string] = v; return true; } });
  return { ctx: ctx as unknown as CanvasRenderingContext2D, laid: () => n };
}

describe('the venues at night', () => {
  it('has lights for the venues and for no other building', () => {
    for (const k of [BUILDING_FAIRGROUND, BUILDING_DRIVE_IN, BUILDING_STADIUM, BUILDING_ARENA]) expect(venueGlow(k)?.live).toBeTypeOf('function');
    expect(venueGlow(1)).toBeNull();
  });

  it('is dark while nothing is on: nothing is drawn, no picture is made', () => {
    const make = vi.fn(() => ({ getContext: () => null }));
    vi.stubGlobal('document', { createElement: make });
    const world = new World(64, 64);
    for (const kind of [BUILDING_FAIRGROUND, BUILDING_DRIVE_IN, BUILDING_STADIUM, BUILDING_ARENA, BUILDING_VILLAGE]) {
      const { ctx, laid } = fakeCanvas(), frame = { ctx, world, anchor: 20 * 64 + 20, L: 0, T: 0, tile: 48, px: 48, dark: 1, now: 1000, speed: 1, may: true };
      venueGlow(kind)!.live!(frame);
      expect(laid(), `kind ${kind}`).toBe(0);
      expect(frame.may).toBe(true);
    }
    expect(make).not.toHaveBeenCalled();
    vi.unstubAllGlobals();
  });
});

describe('bulbs on the event streets', () => {
  const N = ROAD_NONE, tile = (from: number, to: number, arms = [N, N, N, N], corner = 2): CourseTile => ({ i: 0, x: 0, y: 0, from, to, cls: ROAD_STREET, arms, crossing: false, corner });

  it('hangs them where the pennants are', () => {
    expect(hasPennants(tile(3, 1), 2, -1, 0)).toBe(true);
    expect(hasPennants(tile(3, 1), 3, -1, 0)).toBe(false);
    expect(hasPennants(tile(3, 1), 2, -1, 2)).toBe(false);   // the arch
    expect(hasPennants(tile(3, 0), 2, -1, 0)).toBe(false);   // a bend
    const [a, b] = pennantPoles(tile(3, 1));
    expect(a.x).toBeCloseTo(b.x); expect(Math.abs(a.y - b.y)).toBeGreaterThan(0.3);
  });

  it('hangs none over a bend of the cruise, nor across a side road', () => {
    expect(buntingPoles(tile(3, 1))).not.toBeNull();
    expect(buntingPoles(tile(3, 0))).toBeNull();
    expect(buntingPoles(tile(3, 1, [ROAD_STREET, N, N, N]))).toBeNull();
    expect(buntingPoles(tile(2, 0, [N, ROAD_STREET, N, N]))).toBeNull();
  });
});

describe("the drive-in's films", () => {
  it('has four, each a title and four scenes, and draws every moment of them', () => {
    expect(FILMS).toHaveLength(4);
    for (const film of FILMS) {
      expect(film).toHaveLength(5);
      for (const scene of film) for (let t = 0; t <= 1; t += 0.05) expect(() => scene.draw(fakeCanvas().ctx, t, t * 4)).not.toThrow();
    }
  });

  it('throws light of more than one colour, at any second and for any showing', () => {
    for (let no = 0; no < 9; no++) {
      const seen = new Set<string>();
      for (let s = -1; s < FILM_REEL + 2; s += 0.5) seen.add(filmLight(no, s));
      expect(seen.size).toBeGreaterThan(1);
    }
  });

  it('fits the screen, which stands at the back of the plot', () => {
    const s = screenAt(0, 0, 100);
    expect(s.x).toBeGreaterThan(50); expect(s.x + s.w).toBeLessThan(250);
    expect(s.y).toBeGreaterThan(-15); expect(s.y + s.h).toBeLessThan(50); expect(s.w / s.h).toBeGreaterThan(3);
  });
});
