// Where the airport's planes go and when (drawn by clay/airport.ts; the extra flights are clay/airportSky.ts): places in tiles
// from the block's top-left corner, times in seconds of a cycle.

// ── Layout, in tiles from the footprint's top-left corner ──
/** Runway: centre line (the middle of the runway row), width, ends (approach lights fill the grass west of it, in the overrun). */
export const RUNWAY = { y: 4.5, w: 0.8, x0: -1.4, x1: 13.9 };
/** Gate row (planes' wheels), taxilane, the three gates' plane centres, where arrivals leave the runway and departures join it. */
export const GATE_Y = 2.3, TAXI_Y = 3.0, GATES = [2.9, 5.6, 8.3] as const, EXIT_X = 7.4, DEPART_X = 2.6;
/** Where an arriving plane touches down. A plane is this many tiles long. */
export const TOUCH_X = 0.8, PLANE = 2;
/** Seconds in one cycle: land, park, turn round, take off, a little quiet. Planes stay in sight a long way out (owner: they should last longer before fading). */
export const CYCLE_S = 70;
/** The approach takes LAND_S seconds; everything on the ground runs SHIFT seconds later than the first cut's 5 s approach did. */
export const LAND_S = 12, SHIFT = LAND_S - 5;

const E = (f: number) => f * f * (3 - 2 * f), clamp = (v: number, a: number, b: number) => Math.max(a, Math.min(b, v));
const lerp = (a: number, b: number, f: number) => a + (b - a) * f, seg = (c: number, t0: number, t1: number) => clamp((c - t0) / (t1 - t0), 0, 1);

/** A plane: wheels at (x, y) tiles, `alt` tiles up in the air, opacity `a`. */
export interface PlaneState { x: number; y: number; alt: number; a: number }

/** An approach at second `t` of its LAND_S: a long one, in sight from 18 tiles out. */
export function approachAt(t: number): PlaneState { const f = t / LAND_S; return { x: TOUCH_X - 18 * (1 - f), y: RUNWAY.y, alt: 4 * Math.pow(1 - f, 1.3), a: seg(t, 0, 1.5) }; }
/** A take-off at second `t` from standing on the runway: rolling, then climbing out of sight; null once gone. */
export function takeOffAt(t: number): PlaneState | null {
  if (t >= 10) return null;
  const f = t / 10, x = DEPART_X + 34 * f * f;
  return { x, y: RUNWAY.y, alt: Math.max(0, x - DEPART_X - 6.5) * 0.35, a: 1 - seg(x, 25, 34) };
}

/** The plane of the cycle at second `c` (0 ≤ c < CYCLE_S), or null in the quiet at the end. */
export function airportPlaneAt(t: number): PlaneState | null {
  const at = (x: number, y: number, alt = 0, a = 1): PlaneState => ({ x, y, alt, a });
  const R = RUNWAY.y, G = GATES[2];
  if (t < LAND_S) return approachAt(t);
  const c = t - SHIFT;
  if (c < 10) { const f = (c - 5) / 5; return at(lerp(TOUCH_X, EXIT_X, 1 - (1 - f) * (1 - f)), R); }                 // roll-out
  if (c < 13.5) return at(EXIT_X, lerp(R, GATE_Y, E((c - 10) / 3.5)));                                                // slide off the runway
  if (c < 16) { const f = (c - 13.5) / 2.5; return at(lerp(EXIT_X, G, 1 - (1 - f) * (1 - f)), GATE_Y); }             // pull up to the bridge
  if (c < 34) return at(G, GATE_Y);
  if (c < 36) { const f = E((c - 34) / 2); return at(G - 0.5 * f, lerp(GATE_Y, TAXI_Y, f)); }                         // pushback off the gate
  if (c < 44) return at(lerp(G - 0.5, DEPART_X, E((c - 36) / 8)), TAXI_Y);                                            // pushed along the taxilane
  if (c < 45.5) return at(DEPART_X, TAXI_Y);
  if (c < 49) return at(DEPART_X, lerp(TAXI_Y, R, E((c - 45.5) / 3.5)));                                              // slide onto the runway
  return takeOffAt(c - 49);
}

/** How far the active gate's bridge is out at second `c`: 0 pulled back … 1 at the door. */
export function bridgeOut(t: number): number {
  const c = t - SHIFT;
  return c < 16 ? 0 : c < 17.5 ? E((c - 16) / 1.5) : c < 31.5 ? 1 : c < 33 ? 1 - E((c - 31.5) / 1.5) : 0;
}
