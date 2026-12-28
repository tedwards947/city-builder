// The extra flights of a busy airport (render/clay/airportSky.ts).

import { describe, it, expect } from 'vitest';
import { airportPlaneAt, CYCLE_S, RUNWAY, TAXI_Y, GATE_Y, GATES, type PlaneState } from '../render/clay/airportFlight';
import { AirportSky } from '../render/clay/airportSky';

const livery = (cycle: number, gate: number): string => `c${cycle}g${gate}`;
const STEP = 0.05;
type Seen = { id: string; p: PlaneState };
/** Every plane at `clock`, each under a name that stays its own. */
function planes(sky: AirportSky, clock: number, boost: number): Seen[] {
  const n = Math.floor(clock / CYCLE_S), main = airportPlaneAt(clock - n * CYCLE_S), out: Seen[] = main ? [{ id: `main${n}`, p: main }] : [];
  sky.at(clock, boost, livery).forEach((g, k) => {
    if (!g.flight) out.push({ id: g.parked, p: { x: GATES[k]!, y: GATE_Y, alt: 0, a: 1 } });
    else { if (g.flight.out) out.push({ id: g.flight.outLivery, p: g.flight.out }); if (g.flight.in) out.push({ id: g.flight.inLivery, p: g.flight.in }); }
  });
  return out;
}
/** Take-offs over `cycles` cycles. */
function flights(boost: number, cycles: number): number {
  const sky = new AirportSky(); let n = 0, was = new Set<string>();
  for (let t = 10; t < 10 + cycles * CYCLE_S; t += 0.25) {
    const up = new Set(planes(sky, t, boost).filter(({ p }) => p.x > 5 && p.alt > 0).map(({ id }) => id));
    for (const id of up) if (!was.has(id)) n++;
    was = up;
  }
  return n;
}

describe('a busy airport', () => {
  it('has 1 + 2 × boost flights a cycle', () => {
    expect(flights(0, 20)).toBe(20);
    expect(flights(1, 20)).toBe(60);
    expect(flights(0.5, 20)).toBe(40);
    expect(Math.abs(flights(0.2, 20) - 28)).toBeLessThanOrEqual(1);
  });

  it('at 0 the two parked planes are today\'s, cycle by cycle', () => {
    const sky = new AirportSky();
    for (let t = 0; t < 400; t += 0.5) sky.at(t, 0, livery).forEach((g, k) => expect(g).toEqual({ parked: livery(Math.floor(t / CYCLE_S), k), flight: null }));
  });

  it('no two planes share the runway, or touch on the ground', () => {
    const sky = new AirportSky();
    for (let t = 0; t < 5 * CYCLE_S; t += STEP) {
      const all = planes(sky, t, 1).map((q) => q.p);
      // On it, or about to touch down.
      const runway = all.filter((p) => p.y > TAXI_Y + 0.3 && (p.alt === 0 || (p.x < 0.8 && p.x > -1.5)));
      expect(runway.length, `runway at ${t.toFixed(2)}`).toBeLessThanOrEqual(1);
      const ground = all.filter((p) => p.alt === 0);
      for (let i = 0; i < ground.length; i++) for (let j = 0; j < i; j++) {
        const a = ground[i]!, b = ground[j]!;
        expect(Math.abs(a.x - b.x) >= 1.75 || Math.abs(a.y - b.y) >= 0.55, `two at ${t.toFixed(2)}: ${a.x.toFixed(2)},${a.y.toFixed(2)} and ${b.x.toFixed(2)},${b.y.toFixed(2)}`).toBe(true);
      }
      for (const p of all) expect(p.y).toBeLessThanOrEqual(RUNWAY.y);
    }
  });

  it('whatever the number does, no plane jumps, appears or goes on the ground', () => {
    const sky = new AirportSky();
    let was = new Map<string, PlaneState>();
    for (let k = 0; k * STEP < 40 * CYCLE_S; k++) {
      const t = 5 + k * STEP, boost = 0.02 + 0.98 * (Math.sin(k * 0.013) > 0 ? 1 : 0) * Math.abs(Math.sin(k * 0.31));   // far wilder than the sim's
      const now = new Map(planes(sky, t, boost).map(({ id, p }) => [id, p]));
      for (const [id, p] of now) {
        const q = was.get(id);
        if (q) expect(Math.hypot(p.x - q.x, p.y - q.y - (p.alt - q.alt)), `${id} at ${t.toFixed(2)}`).toBeLessThan(0.45);
        else if (was.size) expect(p.a, `${id} appears at ${t.toFixed(2)}`).toBeLessThan(0.1);
      }
      for (const [id, q] of was) if (!now.has(id)) expect(q.a, `${id} goes at ${t.toFixed(2)}`).toBeLessThan(0.1);
      was = now;
    }
  });

  it('when the number falls to 0 mid-flight, the flight is finished', () => {
    const sky = new AirportSky();
    sky.at(20, 1, livery);
    expect(sky.at(30, 1, livery)[0].flight).not.toBeNull();
    expect(sky.at(45, 0, livery)[0].flight?.in).not.toBeNull();
    expect(sky.at(63, 0, livery)[0].flight).toBeNull();
    expect(sky.at(63, 0, livery)[0].parked).toBe(livery(1, 0));   // the one that landed: not repainted where it stands
    expect(sky.at(100, 0, livery)[0]).toEqual({ parked: livery(1, 0), flight: null });
    expect(sky.at(150, 0, livery)[0]).toEqual({ parked: livery(2, 0), flight: null });
  });
});
