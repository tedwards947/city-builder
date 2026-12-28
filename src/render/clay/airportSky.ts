// The extra flights of an airport busier than usual (after the Herculean Games). Looks only: nothing simulated or saved.
//
// Today's flight (clay/airport.ts airportPlaneAt) keeps gate 3 and its timetable to the second. Gates 1 and 2, where a
// plane is otherwise parked for good, each get one chance in every cycle of CYCLE_S seconds to send theirs off and take
// another in. `boost` (0–1, sim/gamesVenues.ts airportSkyBoost) is the share of those chances taken, so 1 + 2 × boost flights a cycle; at 0 none, and the
// airport looks exactly as it did.
//
// THE RUNWAY, in seconds of the cycle, everything on (P today's flight, 1 and 2 the gates'):
//     P lands 11–20 · 2 lands 21–31 · 1 leaves 32–40 · 1 lands 41–51 · P leaves 52–61 · 2 leaves 64–72 (2 into the next)
// so they never share it, nor the taxilane (airportSky.test.ts looks at every moment).
//
// A chance is taken or not when it comes up, and then kept: whatever the number does meanwhile, a plane that has set
// out finishes its flight, and no plane appears or goes except by flying.

import { CYCLE_S, DEPART_X, EXIT_X, GATES, GATE_Y, RUNWAY, TAXI_Y, TOUCH_X, approachAt, takeOffAt, type PlaneState } from './airportFlight';

const E = (f: number) => f * f * (3 - 2 * f), clamp = (v: number) => Math.max(0, Math.min(1, v));
const lerp = (a: number, b: number, f: number) => a + (b - a) * f, seg = (t: number, t0: number, t1: number) => clamp((t - t0) / (t1 - t0));

/** One gate's flight, in seconds of the cycle it starts in (gate 2's runs on into the next). */
interface Times { start: number; push: number; tow: number; lineUp: number; touch: number; end: number }
export const TIMES: readonly [Times, Times] = [
  { start: 24, push: 26, tow: 28, lineUp: 32, touch: 42.5, end: 62 },
  { start: 56.5, push: 58.5, tow: 60.5, lineUp: 64, touch: 92.5, end: 108.5 },
];

export interface GateFlight {
  /** The plane leaving and the one coming in; null before and after. */
  out: PlaneState | null; in: PlaneState | null;
  /** Whether each is behind its tug now. */
  outTug: boolean; inTug: boolean;
  /** The bridge: 0 pulled back … 1 at the door. */
  bridge: number;
}

/** Gate `g`'s (0 or 1) flight at second `t` on the clock of its TIMES. */
export function gateFlightAt(g: 0 | 1, t: number): GateFlight {
  const T = TIMES[g], X = GATES[g], at = (x: number, y: number): PlaneState => ({ x, y, alt: 0, a: 1 });
  const back = Math.max(DEPART_X, X - 0.5);   // pushed off the gate, a little back
  let out: PlaneState | null, land: PlaneState | null = null;
  if (t < T.push) out = at(X, GATE_Y);
  else if (t < T.push + 2) { const f = E((t - T.push) / 2); out = at(lerp(X, back, f), lerp(GATE_Y, TAXI_Y, f)); }
  else if (t < T.lineUp) out = at(lerp(back, DEPART_X, E(seg(t, T.tow, T.tow + 3))), TAXI_Y);
  else if (t < T.lineUp + 3.5) out = at(DEPART_X, lerp(TAXI_Y, RUNWAY.y, E((t - T.lineUp) / 3.5)));
  else out = takeOffAt(t - T.lineUp - 3.5);
  const c = t - T.touch, tow = g === 0 ? 6.5 : 3;   // to gate 1 it is further along the taxilane
  if (c >= -12 && c < 0) land = approachAt(c + 12);
  else if (c >= 0 && c < 5) { const f = c / 5; land = at(lerp(TOUCH_X, EXIT_X, 1 - (1 - f) * (1 - f)), RUNWAY.y); }
  else if (c >= 5 && c < 8.5) land = at(EXIT_X, lerp(RUNWAY.y, TAXI_Y, E((c - 5) / 3.5)));
  else if (c >= 8.5 && c < 9 + tow) land = at(lerp(EXIT_X, X, E(seg(c, 9, 9 + tow))), TAXI_Y);
  else if (c >= 9 + tow) land = at(X, lerp(TAXI_Y, GATE_Y, E(seg(c, 9 + tow, 11 + tow))));
  return {
    out, in: land,
    outTug: t >= T.push && t < T.lineUp - 0.5, inTug: c >= 8.5 && c < 11 + tow,
    bridge: t < T.push ? 1 - E(seg(t, T.start, T.start + 1.5)) : E(seg(c, 11.5 + tow, 13 + tow)),
  };
}

export interface GateNow { /** The parked plane's livery while no flight is on. */ parked: string; flight: (GateFlight & { outLivery: string; inLivery: string; /** Seconds since it began, and to its end. */ since: number; left: number }) | null }

interface Gate { cycle: number; chance: number; flying: boolean; livery: string; next: string }

/** An airport's extra flights from one frame to the next. */
export class AirportSky {
  private owed = 0.5;   // so that half the chances taken is every second one, from the first
  private readonly gates: Gate[] = [0, 1].map(() => ({ cycle: NaN, chance: NaN, flying: false, livery: '', next: '' }));

  /** Both gates at second `clock`. `livery(cycle, gate)`: the plane parked there in that cycle on a day with no extra flights. */
  at(clock: number, boost: number, livery: (cycle: number, gate: number) => string): [GateNow, GateNow] {
    const b = boost > 0 ? Math.min(1, boost) : 0, cycle = Math.floor(clock / CYCLE_S);
    const now = this.gates.map((q, g) => {
      const T = TIMES[g]!, chance = Math.floor((clock - T.start) / CYCLE_S), t = clock - chance * CYCLE_S;
      if (chance !== q.chance) {
        if (q.flying) q.livery = q.next;
        q.chance = chance;
        this.owed += b;
        q.flying = b > 0 && this.owed >= 1 - 1e-9;
        if (q.flying) { this.owed -= 1; q.next = livery(chance + 1, g); }
      }
      if (q.flying && t >= T.end) { q.flying = false; q.livery = q.next; }
      // On usual days the parked planes change with the cycle; after a drop to 0 (the airport cut off) not before the next.
      if (!q.livery || (b === 0 && !q.flying && cycle !== q.cycle)) q.livery = livery(cycle, g);
      q.cycle = cycle;
      return { parked: q.livery, flight: q.flying ? { ...gateFlightAt(g as 0 | 1, t), outLivery: q.livery, inLivery: q.next, since: t - T.start, left: T.end - t } : null };
    });
    return [now[0]!, now[1]!];
  }
}
