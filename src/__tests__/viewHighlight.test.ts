// Buildings picked out in an info view (render/viewHighlight.ts, TODO z): each view marks the buildings it is about,
// a service's capstone with it, and the views with nothing to mark draw nothing.

import { describe, it, expect, beforeAll } from 'vitest';
import { landWorld } from './pcTestWorld';
import { viewTarget, drawViewHighlight } from '../render/viewHighlight';
import {
  BUILDING_SCHOOL, BUILDING_UNIVERSITY, BUILDING_POLICE, BUILDING_POLICE_HQ, BUILDING_FIRE, BUILDING_FIRE_HQ, BUILDING_HOSPITAL,
  BUILDING_GENERAL_HOSPITAL, BUILDING_PARK, BUILDING_BIG_PARK, BUILDING_PLAZA,
} from '../sim/constants';

function recorder() {
  const calls: string[] = [];
  const ctx = new Proxy({} as Record<string, unknown>, { get: (_t, k: string) => (..._a: unknown[]) => { calls.push(k); }, set: () => true });
  return { ctx: ctx as unknown as CanvasRenderingContext2D, calls };
}

beforeAll(() => {
  if (!('Path2D' in globalThis)) (globalThis as Record<string, unknown>).Path2D = class { moveTo() {} lineTo() {} arc() {} rect() {} closePath() {} };
});

describe('view highlight', () => {
  it('each view marks its own buildings, capstones too', () => {
    const is = (view: Parameters<typeof viewTarget>[0], kind: number) => viewTarget(view)?.match(kind) ?? false;
    expect(is('school', BUILDING_SCHOOL) && is('school', BUILDING_UNIVERSITY)).toBe(true);
    expect(is('police', BUILDING_POLICE) && is('police', BUILDING_POLICE_HQ) && is('crime', BUILDING_POLICE)).toBe(true);
    expect(is('fireCover', BUILDING_FIRE) && is('fireCover', BUILDING_FIRE_HQ) && is('fire', BUILDING_FIRE)).toBe(true);
    expect(is('health', BUILDING_HOSPITAL) && is('health', BUILDING_GENERAL_HOSPITAL)).toBe(true);
    expect(is('landValue', BUILDING_PARK) && is('landValue', BUILDING_BIG_PARK) && is('landValue', BUILDING_PLAZA)).toBe(true);
    expect(is('school', BUILDING_POLICE) || is('police', BUILDING_SCHOOL) || is('landValue', BUILDING_SCHOOL)).toBe(false);
    for (const v of ['none', 'vibe', 'neighbourhoods'] as const) expect(viewTarget(v)).toBeNull();
  });

  it('marks the buildings in view, and nothing in a view about none', () => {
    const w = landWorld(64);
    expect(w.placeBuilding(20, 20, BUILDING_SCHOOL)).toBe(true);
    expect(w.placeBuilding(40, 20, BUILDING_SCHOOL)).toBe(true);
    expect(w.placeBuilding(30, 30, BUILDING_POLICE)).toBe(true);
    const X = (t: number) => t * 24, Y = (t: number) => t * 24;
    const school = recorder();
    expect(drawViewHighlight(school.ctx, w, 'school', X, Y, 24, 0, 0, 63, 63)).toBe(2);
    expect(school.calls).toContain('arc');
    expect(drawViewHighlight(recorder().ctx, w, 'school', X, Y, 24, 0, 0, 30, 30)).toBe(1);   // the one at (40, 20) is out of view
    const none = recorder();
    expect(drawViewHighlight(none.ctx, w, 'vibe', X, Y, 24, 0, 0, 63, 63)).toBe(0);
    expect(none.calls).toEqual([]);
  });
});
