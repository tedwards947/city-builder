// The basketball played in the Games' arena (drawn by clay/arenaArt.ts): what happens at any moment, with no drawing in it.
//
// One possession after another, TURN seconds each: up the court, two passes, a shot, and the other side's ball. Where
// everyone is follows from the time alone, so there is nothing to keep, and a possession starts where the last ended.
// The court is 28 × 15 m; side 0 attacks to the right.

export const COURT_W = 28, COURT_D = 15, SIDE = 5, TURN = 14;
/** Metres from the end line to the middle of the ring, and its height. */
const RING = 1.6, RING_UP = 3.05;
/** When the shot leaves the hands and when it reaches the ring. */
const SHOT = 10.2, AT_RING = 11.2, LOOSE = 12;

/** Four sets of places for the side with the ball, attacking right: one guard brings it up. */
const SETS: readonly (readonly (readonly [number, number])[])[] = [
  [[18.5, 7.5], [20.5, 2.2], [20.5, 12.8], [25, 3.6], [24.4, 10.4]],
  [[18, 5.5], [22, 1.6], [19.5, 11.5], [26, 12.6], [23.6, 6.4]],
  [[19, 9.5], [19, 3.5], [23.5, 13.2], [25.6, 2.4], [23.2, 8.6]],
  [[17.8, 7.5], [21.5, 3.4], [22, 11.8], [26.2, 5.2], [25.4, 12.4]],
];

/** A whole number's own fraction 0–1. */
function dice(n: number, k: number): number {
  let t = Math.imul(n + 1, 374761393) + Math.imul(k + 1, 668265263) | 0;
  t = Math.imul(t ^ t >>> 13, 1274126177);
  return ((t ^ t >>> 16) >>> 0) / 4294967296;
}

type Spot = [number, number];
/** Where player `i` of `side` stands at mark `m` (0 set up, 1 and 2 after a cut, 3 the end) of possession `n`. */
function mark(n: number, side: number, i: number, m: number): Spot {
  const attacking = (n & 1) === side, right = (n & 1) === 0, set = SETS[Math.floor(dice(n, 0) * SETS.length)]!;
  // The players trade places with each cut, but the guard stays out.
  const place = (who: number, at: number): Spot => {
    const [x, y] = set[who === 0 ? 0 : 1 + (who - 1 + at * (dice(n, 9) < 0.5 ? 1 : 3)) % 4]!;
    return [x + (dice(n, who * 4 + at) - 0.5) * 1.6, y + (dice(n, who * 4 + at + 40) - 0.5) * 1.4];
  };
  let x: number, y: number;
  if (m === 3) {
    // The shot is up: everyone under the ring, and the other side's guard takes the ball.
    if (!attacking && i === 0) { x = COURT_W - RING - 0.6; y = COURT_D / 2 + 0.8; }
    else { const a = dice(n, i + side * 5 + 60) * Math.PI - Math.PI / 2, r = 2.4 + dice(n, i + side * 5 + 70) * 3.4; x = COURT_W - RING - r * Math.cos(a); y = COURT_D / 2 + r * Math.sin(a) * 1.2; }
  } else {
    [x, y] = place(i, m);
    // Each defender keeps between their player and the ring.
    if (!attacking) { const k = 0.28; x += (COURT_W - RING - x) * k; y += (COURT_D / 2 - y) * k; }
  }
  return right ? [x, y] : [COURT_W - x, COURT_D - y];
}

const MARKS = [5, 7.4, 9.8, 13.4];
/** Where player `i` of `side` is at `t` seconds into possession `n`. */
function spot(n: number, side: number, i: number, t: number): Spot {
  let m = 0;
  while (m < 3 && t > MARKS[m]!) m++;
  const a = m ? mark(n, side, i, m - 1) : mark(n - 1, side, i, 3), b = mark(n, side, i, m), from = m ? MARKS[m - 1]! : 0;
  const late = dice(n, i + side * 5 + m * 10 + 80) * 0.15, k = Math.max(0, Math.min(1, ((t - from) / (MARKS[m]! - from) - late) / 0.85)), e = k * k * (3 - 2 * k);
  return [a[0] + (b[0] - a[0]) * e, a[1] + (b[1] - a[1]) * e];
}

/** Everyone at one moment: x, y of the ten players (side 0 first), and the ball's x, y and height (metres). */
export interface Moment { players: Float32Array; ball: Float32Array; /** Seconds since the last basket went in. */ scored: number; /** Who is shooting (0–9), else -1. */ shooter: number }
const moment: Moment = { players: new Float32Array(20), ball: new Float32Array(3), scored: 99, shooter: -1 };

/** Whether possession `n` ends in a basket. */
export const goesIn = (n: number): boolean => dice(n, 5) < 0.6;

/** The game at `sec` seconds. The same object each call. */
export function basketballAt(sec: number): Moment {
  const n = Math.floor(sec / TURN), t = sec - n * TURN, side = n & 1, o = moment;
  for (let s = 0; s < 2; s++) for (let i = 0; i < SIDE; i++) { const [x, y] = spot(n, s, i, t); o.players[(s * SIDE + i) * 2] = x; o.players[(s * SIDE + i) * 2 + 1] = y; }
  const second = 1 + Math.floor(dice(n, 6) * 4), third = 1 + (second + Math.floor(dice(n, 7) * 3)) % 4;
  const ringX = side ? RING : COURT_W - RING, ringY = COURT_D / 2, b = o.ball;
  const hold = (who: number, at: number, dribble: boolean): [number, number, number] => { const [x, y] = spot(n, who < SIDE ? 0 : 1, who % SIDE, at); return [x + 0.45, y + 0.05, dribble ? 0.15 + 0.85 * Math.abs(Math.cos(at * 5.2)) : 1.3]; };
  const us = side * SIDE, them = (1 - side) * SIDE;
  const fly = (a: readonly number[], z: readonly number[], k: number, up: number): void => { b[0] = a[0]! + (z[0]! - a[0]!) * k; b[1] = a[1]! + (z[1]! - a[1]!) * k; b[2] = a[2]! + (z[2]! - a[2]!) * k + up * 4 * k * (1 - k); };
  const ring = [ringX, ringY, RING_UP];
  if (t < 5.7) b.set(hold(us, t, true));
  else if (t < 6.3) fly(hold(us, 5.7, true), hold(us + second, 6.3, false), (t - 5.7) / 0.6, 0.4);
  else if (t < 8) b.set(hold(us + second, t, t > 6.6 && t < 7.7));
  else if (t < 8.6) fly(hold(us + second, 8, false), hold(us + third, 8.6, false), (t - 8) / 0.6, 0.4);
  else if (t < SHOT) b.set(hold(us + third, t, t > 8.8 && t < 9.7));
  else if (t < AT_RING) fly(hold(us + third, SHOT, false), ring, (t - SHOT) / (AT_RING - SHOT), 1.9);
  else if (t < LOOSE) {
    // Through the net and down, or up off the ring.
    const k = (t - AT_RING) / (LOOSE - AT_RING);
    if (goesIn(n)) { b[0] = ringX; b[1] = ringY; b[2] = RING_UP * (1 - k * k); } else fly(ring, hold(them, LOOSE, false), k, 0.8);
  } else if (t < 12.6 && goesIn(n)) fly([ringX, ringY, 0], hold(them, 12.6, false), (t - LOOSE) / 0.6, 0.3);
  else b.set(hold(them, t, false));
  // At the turn the ball is in the hands that bring it up next.
  o.shooter = t > SHOT - 0.35 && t < SHOT + 0.5 ? us + third : -1;
  o.scored = t >= AT_RING && goesIn(n) ? t - AT_RING : t < 1 && n > 0 && goesIn(n - 1) ? t + TURN - AT_RING : 99;
  return o;
}
