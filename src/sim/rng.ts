// Deterministic PRNG. Never call Math.random() in sim code.
// mulberry32 — fast, high quality, zero dependencies.

/** A generator whose place in its sequence can be read and set back (`state`), so an action that is taken back can leave no trace. */
export type Rng = (() => number) & { state: number };

export function mulberry32(seed: number): Rng {
  let a = seed >>> 0;
  const next = function () {
    a = (a + 0x6D2B79F5) >>> 0;
    let t = a;
    t = Math.imul(t ^ (t >>> 15), t | 1);
    t ^= t + Math.imul(t ^ (t >>> 7), t | 61);
    return ((t ^ (t >>> 14)) >>> 0) / 4294967296;
  };
  Object.defineProperty(next, 'state', { get: () => a, set: (v: number) => { a = v >>> 0; } });
  return next as Rng;
}
