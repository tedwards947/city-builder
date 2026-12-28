// What is on at the arena once the Games are over (owner, 2026-12-26): a concert, then a play, then a match, then nothing,
// and round again, for variety to look at. Only how it looks: no traffic, money or leisure follows from it.
//
// Worked out from the game day and where the building stands, so nothing is saved, it stops while the game is paused and
// two arenas are rarely at the same show. The people leave, the floor changes while nobody is in, and the next lot arrive.

export type Show = 'concert' | 'theatre' | 'match' | 'quiet';
export const SHOWS: readonly Show[] = ['concert', 'theatre', 'match', 'quiet'];
/** Game days a show is on for, coming and going included (20 s at 1×). */
export const SHOW_DAYS = 5;

export interface ShowNow {
  use: Show; next: Show;
  /** How far the floor has changed into the next show's, 0–1: only while the arena is empty. */
  turn: number;
  /** How full the seats are, 0–1, and how much the performers are there. */
  full: number; act: number;
}

const ramp = (v: number, a: number, b: number): number => { const u = Math.max(0, Math.min(1, (v - a) / (b - a))); return u * u * (3 - 2 * u); };

/** What is on `days` game days in (with their fraction), at the arena whose corner is tile `anchor`. */
export function showAt(days: number, anchor: number): ShowNow {
  const round = SHOWS.length * SHOW_DAYS, at = (days + (anchor * 7.31) % round) % round, n = Math.floor(at / SHOW_DAYS) % SHOWS.length, u = at - n * SHOW_DAYS;
  const use = SHOWS[n]!;
  return {
    use, next: SHOWS[(n + 1) % SHOWS.length]!, turn: ramp(u, 4.6, 5),
    full: use === 'quiet' ? 0 : Math.min(ramp(u, 0.1, 0.9), 1 - ramp(u, 3.8, 4.55)),
    act: Math.min(ramp(u, 0.55, 0.85), 1 - ramp(u, 3.6, 3.85)),
  };
}

/** The show standing still, for Reduce animation: everyone in and on, and the next one simply there when its days come. */
export const heldShow = (s: ShowNow): ShowNow => ({ ...s, turn: 0, full: s.use === 'quiet' ? 0 : 1, act: 1 });

/** Game days with the time since the last tick counted in, so nothing moves in half-second steps. */
export class SmoothDays {
  private tick = -1; private since = 0; private part = 0;
  private readonly ticksPerDay: number; private readonly tickMs: number;
  constructor(ticksPerDay: number, tickMs = 500) { this.ticksPerDay = ticksPerDay; this.tickMs = tickMs; }
  at(tick: number, now: number, speed: number): number {
    if (tick !== this.tick) { this.tick = tick; this.since = now; }
    // Paused: it stays where it is.
    this.part = speed > 0 ? Math.min(1, Math.max(0, now - this.since) * speed / this.tickMs) : this.part;
    if (speed === 0) this.since = now - this.part * this.tickMs;
    return (tick + this.part) / this.ticksPerDay;
  }
}
