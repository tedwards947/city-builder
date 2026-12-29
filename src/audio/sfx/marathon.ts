// The marathon's own sounds (the owner's picks, 2026-12-29), made with the little clay people of clay.ts.
// Which plays when: src/audio/marathonSounds.ts.

import { N, R, kalimba, marimba, noise, poisson, tone } from './synth';
import { foot, knock, mittens, voice, type Ctx, type Out } from './clay';
import type { LoopHandle } from './sounds';

/** A clay pot struck with the palm: a hollow bop with a small upward bend. */
const pot = (ac: Ctx, o: Out, t: number, f: number, peak: number, pan = 0) => {
  tone(ac, o, { t, f, f2: f * 1.12, glide: 0.07, a: 0.003, d: 0.2, peak, pan });
  tone(ac, o, { t, f: f * 2.7, a: 0.002, d: 0.05, peak: peak * 0.3, pan });
  noise(ac, o, { t, d: 0.02, peak: peak * 0.5, f: 900, Q: 1, pan });
};
/** A reedy little wooden toot, comb and paper. */
const toot = (ac: Ctx, o: Out, t: number, f: number, len: number, peak = 0.07) => {
  tone(ac, o, { t, f: f * 0.88, f2: f, glide: 0.05, type: 'square', a: 0.02, hold: len, d: 0.07, peak: peak * 0.55, lp: 1300 });
  tone(ac, o, { t, f: f * 0.88, f2: f, glide: 0.05, type: 'sawtooth', detune: 12, a: 0.02, hold: len, d: 0.07, peak: peak * 0.6, lp: 1700, vib: [24, f * 0.02] });
};
/** Everybody pleased, without a voice in it: mittens, a wooden rattle, and two kalimba notes up. */
const hooray = (ac: Ctx, o: Out, t: number, lo: string, hi: string, peak = 0.08, len = 1.2) => {
  mittens(ac, o, t, len, peak, 46);
  for (let i = 0; i < 6; i++) knock(ac, o, t + 0.05 + i * 0.055, i % 2 ? 900 : 1050, peak * 0.4, 0.3, 0.03);
  kalimba(ac, o, { t: t + 0.08, f: N(lo), d: 0.3, peak, pan: -0.2 }); kalimba(ac, o, { t: t + 0.22, f: N(hi), d: 0.7, peak: peak * 1.1, pan: 0.2 });
};

/** A wave sets off: a comb-and-paper horn goes parp, paaarp, and mittens and a rattle see them on their way. */
export function paperHorn(ac: Ctx, o: Out, t: number): void {
  toot(ac, o, t, N('F4'), 0.1); toot(ac, o, t + 0.24, N('Bb4'), 0.55, 0.08); hooray(ac, o, t + 0.9, 'D5', 'F5', 0.08, 1.1);
}
/** A pack comes through the finish: a wooden bar for every runner, a few, then a flood, then the last one home. */
export function onePlinkEach(ac: Ctx, o: Out, t: number): void {
  const scale = ['C5', 'D5', 'E5', 'G5', 'A5', 'C6'];
  for (let i = 0; i < 26; i++) { const x = i / 25, at = 1.9 * (0.5 + 0.5 * Math.sign(x - 0.5) * Math.abs(2 * x - 1) ** 2.2); marimba(ac, o, { t: t + at, f: N(scale[Math.floor(R(0, 6))]), d: 0.2, peak: 0.1, pan: R(-0.5, 0.5) }); }
  marimba(ac, o, { t: t + 2.45, f: N('G4'), d: 0.35, peak: 0.13 }); marimba(ac, o, { t: t + 2.62, f: N('C5'), d: 0.5, peak: 0.13 });
  mittens(ac, o, t + 2.6, 0.55, 0.05);
}
/** The race has jammed the streets: four bump into each other, and the last one says oof. */
export function softPileUp(ac: Ctx, o: Out, t: number): void {
  [0, 0.17, 0.3, 0.4].forEach((dt, i) => pot(ac, o, t + dt, 300 - i * 38, 0.14, -0.4 + i * 0.25));
  voice(ac, o, { t: t + 0.55, f: 420, f2: 270, len: 0.2, peak: 0.13, from: 'oo', to: 'oo', pan: 0.3 });
  foot(ac, o, t + 1.0, 0.1, 210, 0.1); foot(ac, o, t + 1.13, 0.08, 230, 0.2);
}

/** Calls fn on every multiple of `step` seconds in [t0, t1), with its count. */
const every = (t0: number, t1: number, step: number, fn: (t: number, i: number) => void) => { for (let i = Math.ceil(t0 / step - 1e-6); i * step < t1 - 1e-6; i++) fn(i * step, i); };
/** Runners close by: three small ones you can follow, quick wooden steps, a puff of breath, now and then a hup. */
export const littleFeet = {
  start: (): LoopHandle => ({ set: () => {}, stop: () => {} }),
  events(ac: Ctx, o: Out, t0: number, t1: number): void {
    [[0.31, 300, -0.45], [0.343, 390, 0.1], [0.287, 480, 0.5]].forEach(([step, f, pan]) => every(t0, t1, step, (t, i) => {
      knock(ac, o, t + 0.01, f * (i % 2 ? 1.12 : 1), 0.07, pan, 0.04);
      if (i % 4 === 2) noise(ac, o, { t: t + 0.08, a: 0.03, d: 0.07, peak: 0.03, f: 1500 + f, Q: 2, pan });
    }));
    poisson(t0, t1, 0.4, t => { const f = R(420, 600); voice(ac, o, { t, f, f2: f * 1.15, len: 0.06, peak: 0.06, from: 'ah', pan: R(-0.6, 0.6), d: 0.05 }); });
  },
};
