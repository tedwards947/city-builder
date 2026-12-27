// The swimming and diving in the aquatics center (drawn by clay/poolArt.ts): what happens at any moment, with no
// drawing in it. Everything follows from the time alone, so there is nothing to keep.

export const LANES = 8, POOL_LENGTH = 50, RACE = 62;
/** Off the blocks, into the water, and (from the last one in) out again onto the blocks. */
const GO = 5, IN = 5.9, OUT = 57;

/** A whole number's own fraction 0–1. */
function dice(n: number, k: number): number {
  let t = Math.imul(n + 1, 374761393) + Math.imul(k + 1, 668265263) | 0;
  t = Math.imul(t ^ t >>> 13, 1274126177);
  return ((t ^ t >>> 16) >>> 0) / 4294967296;
}

export interface Swimmer { /** Metres from the blocks. */ x: number; /** Above the water (metres); 0 when in it. */ up: number; /** Which way they face: 1 away from the blocks. */ dir: 1 | -1; /** How they are now. */ is: 'stand' | 'fly' | 'swim' | 'rest' }
const lanes: Swimmer[] = Array.from({ length: LANES }, () => ({ x: 0, up: 0, dir: 1, is: 'stand' }));

/** Seconds swimmer `lane` of race `n` takes there and back. */
const time = (n: number, lane: number): number => 40 + dice(n, lane) * 6;
/** How far a swimmer has come after a share `k` of the time: a little ahead or behind on the way out, made up on the way back. */
const distance = (n: number, lane: number, k: number): number => (k + (dice(n, lane + 20) - 0.5) * 0.06 * Math.sin(k * Math.PI)) * 2;

/** The race at `sec` seconds: there and back in eight lanes, one race after another. The same objects each call. */
export function raceAt(sec: number): readonly Swimmer[] {
  const n = Math.floor(sec / RACE), t = sec - n * RACE;
  lanes.forEach((s, i) => {
    s.up = 0; s.dir = 1;
    if (t < GO || t >= OUT + 1) { s.is = 'stand'; s.x = -0.9; s.up = 0.8; return; }
    if (t < IN) { const k = (t - GO) / (IN - GO); s.is = 'fly'; s.x = -0.9 + 3.9 * k; s.up = 0.8 * (1 - k) + 2.4 * k * (1 - k); return; }
    const k = (t - IN) / time(n, i);
    if (k < 1) { const far = Math.max(0, Math.min(2, distance(n, i, k))) * (POOL_LENGTH - 3.6), one = POOL_LENGTH - 3.6; s.is = 'swim'; s.dir = far < one ? 1 : -1; s.x = far < one ? 3 + far : 3 + 2 * one - far; if (s.dir < 0) s.x -= 2 * (1 - (s.x - 3) / one); return; }
    if (t < OUT) { s.is = 'rest'; s.x = 1; return; }
    // Out onto the block for the next race.
    const e = t - OUT; s.is = 'fly'; s.x = 1 - 1.9 * e; s.up = 0.8 * e + 1.2 * e * (1 - e);
  });
  return lanes;
}

/** How loud the stand is at `sec`: up as the swimmers come home, 0–1. */
export function cheerAt(sec: number): number {
  const t = sec % RACE;
  return t > 38 && t < 53 ? Math.min(1, (t - 38) / 3, (53 - t) / 3) : 0;
}

export const DIVE = 11;
export interface Diver { /** Which board, 0 the lowest. */ board: number; /** Metres out from the board's tip: below 0 still on it. */ out: number; /** Metres above the water; below 0 once under. */ up: number; /** Turns made in the air. */ turn: number; /** Seconds since the splash, else -1. */ splash: number; is: 'walk' | 'fall' | 'swim' | 'gone' }
const diver: Diver = { board: 0, out: 0, up: 0, turn: 0, splash: -1, is: 'gone' };

/** The diver at `sec`, off boards `heights` metres up: along the board, off it, and to the side. The same object each call. */
export function diverAt(sec: number, heights: readonly number[]): Diver {
  const n = Math.floor(sec / DIVE), t = sec - n * DIVE, d = diver, h = heights[d.board = Math.floor(dice(n, 3) * heights.length)]!;
  d.turn = 0; d.splash = -1;
  if (t < 3.4) { d.is = 'walk'; d.out = -4.6 * (1 - Math.min(1, t / 2.2)) - 0.2; d.up = h; return d; }
  // Up a little and down, slower than life so the eye can follow.
  const g = 5.5, v = 2.6, fall = (v + Math.sqrt(v * v + 2 * g * h)) / g, a = t - 3.4;
  if (a < fall) { d.is = 'fall'; d.out = -0.2 + 3 * a / fall; d.up = h + v * a - g * a * a / 2; d.turn = a / fall * (0.5 + d.board * 0.5); return d; }
  const s = a - fall;
  d.splash = s; d.up = -1; d.out = 2.8;
  if (s < 1) { d.is = 'gone'; return d; }
  d.is = s < 4 ? 'swim' : 'gone'; d.up = 0; d.out = 2.8 + Math.min(1, (s - 1) / 3) * 5;
  return d;
}

export const BATHERS = 24;
export interface Bather { /** 0–1 along and down the pool. */ x: number; y: number; dir: 1 | -1; is: 'swim' | 'float' | 'ring' }
const bathers: Bather[] = Array.from({ length: BATHERS }, () => ({ x: 0, y: 0, dir: 1, is: 'float' }));
/** People in the public pool: six swim lengths at the deep end's lanes, the rest splash about in the shallow half, some in a ring. */
export function bathersAt(sec: number): readonly Bather[] {
  bathers.forEach((b, i) => {
    if (i < 6) {
      const lap = 24 + dice(i, 1) * 10, k = (sec / lap + dice(i, 2)) % 1, back = k > 0.5;
      b.is = 'swim'; b.dir = back ? -1 : 1; b.x = 0.48 + 0.49 * (back ? 2 - 2 * k : 2 * k); b.y = (Math.floor(i / 2) * 2 + 1) / 6 + (back ? 0.055 : -0.055);
      return;
    }
    // A slow wander round a spot of their own.
    const cx = 0.17 + 0.24 * dice(i, 3), cy = 0.12 + 0.62 * ((i - 6 + dice(i, 4)) / (BATHERS - 6)), w = 0.1 + dice(i, 5) * 0.12;
    b.is = i % 5 === 0 ? 'ring' : 'float';
    b.x = cx + 0.045 * Math.sin(sec * w + i); b.y = cy + 0.05 * Math.sin(sec * w * 1.37 + i * 2.1);
    b.dir = Math.cos(sec * w + i) >= 0 ? 1 : -1;
  });
  return bathers;
}
