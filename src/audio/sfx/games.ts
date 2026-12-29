// The Herculean Games' own sounds (the owner's picks, 2026-12-29), made with the little clay people of clay.ts.
// Which plays when: src/audio/gamesSounds.ts.

import { N, R, crackle, kalimba, marimba, noise, poisson, tone } from './synth';
import { drum, feltBell, foot, mittens, voice, type Ctx, type Out } from './clay';

/** A springy hop, up or down. */
const boing = (ac: Ctx, o: Out, t: number, f: number, f2: number, d = 0.22, peak = 0.1) =>
  tone(ac, o, { t, f, f2, glide: d * 0.8, type: 'triangle', a: 0.006, hold: d * 0.4, d: d * 0.6, peak, vib: [19, f * 0.05], lp: 2200 });
const slide = (ac: Ctx, o: Out, t: number, f: number, f2: number, d: number, peak = 0.05) => {
  tone(ac, o, { t, f, f2, glide: d, a: 0.03, hold: d - 0.06, d: 0.06, peak, vib: [6, f * 0.012] });
  noise(ac, o, { t, a: 0.03, hold: d - 0.06, d: 0.06, peak: peak * 0.25, f, f2, glide: d, Q: 7 });
};
const drop = (ac: Ctx, o: Out, t: number, f: number, peak: number) => tone(ac, o, { t, f, f2: f * 1.9, glide: 0.04, a: 0.003, d: 0.055, peak, pan: R(-0.5, 0.5) });
/** Water: a slap, a low gulp, a wash, and drops falling back. `size` 0 a plip to 1 a cannonball. */
function splash(ac: Ctx, o: Out, t: number, size: number, peak = 0.16): void {
  tone(ac, o, { t, f: 260 - 120 * size, f2: 520 - 240 * size, glide: 0.13, a: 0.005, d: 0.16 + 0.1 * size, peak });
  noise(ac, o, { t, a: 0.004, d: 0.12 + 0.5 * size, peak: peak * (0.3 + 0.8 * size), f: 1700, f2: 600, Q: 0.6 });
  const n = Math.round(4 + 14 * size);
  for (let i = 0; i < n; i++) drop(ac, o, t + 0.12 + (0.2 + 0.7 * size) * Math.random() ** 0.8, R(500, 1300), peak * R(0.15, 0.4));
}
/** A flame catching: a soft low whoomp and its crackle. */
function fwoomp(ac: Ctx, o: Out, t: number, peak = 0.3): void {
  noise(ac, o, { t, a: 0.12, d: 0.9, peak, type: 'lowpass', f: 260, f2: 900, glide: 0.25, brown: true });
  tone(ac, o, { t: t + 0.05, f: 70, f2: 130, glide: 0.2, a: 0.08, d: 0.45, peak: peak * 0.5 });
  poisson(t + 0.1, t + 1.9, 16, x => crackle(ac, o, x, 0.8));
}

/** Seconds into its sound that the fire takes, the diver goes in, and the jumper lands, to time them to the picture. */
export const FIRE_AT = 1.7, SPLASH_AT = 1.2, LAND_AT = 1;

/** The fire bowl is lit: the little people hum one warm chord that opens as the fire takes (1.7 s in: FIRE_AT). */
export function hushThenGlow(ac: Ctx, o: Out, t: number): void {
  crackle(ac, o, t + 0.1, 1.2); crackle(ac, o, t + 0.4, 1); crackle(ac, o, t + 0.75, 1.2);
  (['C4', 'G4', 'E4', 'C5', 'D5'] as const).forEach((n, i) => voice(ac, o, { t: t + 0.25 + i * 0.22, f: N(n), len: 3 - i * 0.22, peak: 0.06, from: 'mm', to: 'ah', pan: (i - 2) * 0.3, a: 0.35, d: 0.8 }));
  fwoomp(ac, o, t + 1.7, 0.26); drum(ac, o, t + 1.75, 0.12, 62);
}
/** Boing-oing off the board, a long whistle down, SPLOOSH (1.2 s in: SPLASH_AT), and mittens clapping. */
export function cannonball(ac: Ctx, o: Out, t: number): void {
  boing(ac, o, t, 170, 230, 0.2, 0.12); boing(ac, o, t + 0.26, 190, 310, 0.24, 0.13); slide(ac, o, t + 0.55, 1150, 380, 0.62, 0.05); splash(ac, o, t + 1.2, 1, 0.2); mittens(ac, o, t + 2.0, 1, 0.1, 46);
}
/** Three springy hops, each higher, a soft landing in the sand (1.02 s in: LAND_AT), and mittens clapping. */
export function hopSkipSand(ac: Ctx, o: Out, t: number): void {
  [[0, 200], [0.27, 260], [0.54, 330]].forEach(([dt, f]) => { foot(ac, o, t + dt, 0.12, 180, 0); boing(ac, o, t + dt + 0.02, f, f * 1.7, 0.2, 0.1); });
  noise(ac, o, { t: t + 1.02, a: 0.006, d: 0.28, peak: 0.16, f: 1500, f2: 700, Q: 0.6 }); drum(ac, o, t + 1.02, 0.15, 90); mittens(ac, o, t + 1.35, 1.2, 0.085);
}
/** A marimba does the cartwheels, stops dead (0.98 s in: LAND_AT), and ta-da. */
export function tumblingRun(ac: Ctx, o: Out, t: number): void {
  const roll = ['C4', 'E4', 'G4', 'E4', 'D4', 'F#4', 'A4', 'F#4', 'E4', 'G#4', 'B4', 'G#4']; roll.forEach((n, i) => marimba(ac, o, { t: t + i * 0.072, f: N(n), d: 0.16, peak: 0.1 + i * 0.003, pan: -0.5 + i * 0.09 }));
  drum(ac, o, t + 0.98, 0.17, 95);
  for (const [dt, d] of [[1.3, 0.12], [1.46, 0.6]]) for (const n of ['A4', 'C#5', 'E5']) marimba(ac, o, { t: t + dt, f: N(n), d, peak: 0.085 });
  mittens(ac, o, t + 1.75, 0.95, 0.075);
}
/** Volleyball with a balloon: squeaky bips that hang in the air too long, then a smack and a raspberry. */
export function balloonBall(ac: Ctx, o: Out, t: number): void {
  [[0, 520], [0.52, 620], [1.04, 740]].forEach(([dt, f], i) => { tone(ac, o, { t: t + dt, f: f * 0.6, f2: f, glide: 0.04, a: 0.003, d: 0.13, peak: 0.15, pan: i % 2 ? 0.4 : -0.4 }); tone(ac, o, { t: t + dt + 0.03, f: f * 1.5, f2: f * 1.75, glide: 0.07, type: 'triangle', a: 0.01, d: 0.06, peak: 0.035 }); });
  noise(ac, o, { t: t + 1.6, d: 0.07, peak: 0.28, f: 1100, Q: 0.7 }); tone(ac, o, { t: t + 1.6, f: 640, f2: 180, glide: 0.1, a: 0.002, d: 0.12, peak: 0.18 });
  tone(ac, o, { t: t + 1.75, f: 190, f2: 95, glide: 0.5, type: 'sawtooth', a: 0.01, hold: 0.3, d: 0.15, peak: 0.1, lp: 750, vib: [27, 40] });
}
/** The players call it themselves: hup, hup, HA! over a hand drum, with a kalimba wink. */
export function teamHuddle(ac: Ctx, o: Out, t: number): void {
  [[0, 340], [0.34, 400]].forEach(([dt, f], i) => { voice(ac, o, { t: t + dt, f, f2: f * 1.1, len: 0.07, peak: 0.13, from: 'ah', pan: i ? 0.35 : -0.35, d: 0.05 }); drum(ac, o, t + dt, 0.12, 125); });
  for (let i = 0; i < 5; i++) { const k = R(0.8, 1.35); voice(ac, o, { t: t + 0.68 + R(0, 0.02), f: 500 * k, f2: 390 * k * R(0.96, 1.04), len: 0.24 * R(0.75, 1), peak: 0.085, from: 'ah', pan: R(-0.6, 0.6), d: 0.2, vib: 0.02 }); } drum(ac, o, t + 0.68, 0.22, 80); noise(ac, o, { t: t + 0.68, d: 0.05, peak: 0.14, f: 1300, Q: 0.8 });
  kalimba(ac, o, { t: t + 1.12, f: N('E5'), d: 0.25, peak: 0.08 }); kalimba(ac, o, { t: t + 1.24, f: N('A5'), d: 0.5, peak: 0.09 });
}
/** A session opens its doors: three felt chimes, like a theatre asking everyone to find their seats. */
export function frontOfHouse(ac: Ctx, o: Out, t: number): void {
  ['G4', 'D5', 'A4'].forEach((n, i) => { feltBell(ac, o, t + i * 0.24, N(n), 0.13, 1.1); marimba(ac, o, { t: t + i * 0.24, f: N(n), d: 0.4, peak: 0.06 }); });
}
/** The closing fireworks: each rocket a run up the tines that bursts into falling notes. */
export function kalimbaRockets(ac: Ctx, o: Out, t: number): void {
  const up = ['E4', 'G4', 'A4', 'B4', 'D5', 'E5'], shower = ['B5', 'G5', 'A5', 'E5', 'D5', 'B4'];
  [[0, 1, -0.4], [1.5, 1.335, 0.4], [3, 1.498, 0]].forEach(([at, k, pan]) => {
    up.forEach((n, i) => kalimba(ac, o, { t: t + at + i * 0.052, f: N(n) * k, d: 0.12, peak: 0.05 + i * 0.006, pan }));
    drum(ac, o, t + at + 0.42, 0.13, 72); feltBell(ac, o, t + at + 0.42, N('E6') * k, 0.05, 1);
    shower.forEach((n, i) => kalimba(ac, o, { t: t + at + 0.5 + i * 0.1 + i * i * 0.012, f: N(n) * k, d: 0.6, peak: 0.075 * (1 - i * 0.1), pan: pan + (i % 2 ? 0.3 : -0.3) }));
  });
  for (const n of ['E3', 'B3', 'G4']) tone(ac, o, { t: t + 4.3, f: N(n), a: 0.1, d: 1.2, peak: 0.05 });
}
