// The little clay people of the city's big events (the owner's picks, 2026-12-29): felt feet, mittens clapping, wood,
// and small voices that grunt and hum. Never a crowd calling out: the synthesised "yay" and "ooh" were creepy.

import { N, R, bed, bell, fm, kalimba, marimba, noise, poisson, tone } from './synth';
import type { LoopHandle } from './sounds';

export type Ctx = BaseAudioContext;
export type Out = AudioNode;

// ── The cast ────────────────────────────────────────────────────────────────

type Vowel = 'ah' | 'oh' | 'oo' | 'ee' | 'mm';
const VOWEL: Record<Vowel, [number, number]> = { ah: [900, 1500], oh: [600, 1050], oo: [430, 900], ee: [380, 2500], mm: [330, 800] };

interface VoiceOpts { t: number; f: number; len: number; peak: number; f2?: number; from?: Vowel; to?: Vowel; pan?: number; a?: number; d?: number; vib?: number }
/** One little clay person singing or calling: a soft reedy tone through two small-mouth formants. */
export function voice(ac: Ctx, out: Out, o: VoiceOpts): void {
  const { t, f, len, peak, f2, from = 'ah', to = from, pan = 0, a = 0.03, d = 0.12, vib = 0.012 } = o;
  const end = t + len + d + 0.05;
  const osc = ac.createOscillator(); osc.type = 'sawtooth';
  osc.frequency.setValueAtTime(f, t);
  if (f2) osc.frequency.exponentialRampToValueAtTime(f2, t + len);
  const lfo = ac.createOscillator(), depth = ac.createGain();
  lfo.frequency.value = R(5, 6.5); depth.gain.value = f * vib;
  lfo.connect(depth); depth.connect(osc.frequency);
  const g = ac.createGain(); g.gain.value = 0;
  g.gain.setValueAtTime(0.0001, t);
  g.gain.linearRampToValueAtTime(peak, t + a);
  g.gain.linearRampToValueAtTime(peak * 0.8, t + Math.max(a + 0.01, len));
  g.gain.exponentialRampToValueAtTime(0.0001, t + Math.max(a + 0.01, len) + d);
  for (let k = 0; k < 2; k++) {
    const bp = ac.createBiquadFilter(), lv = ac.createGain();
    bp.type = 'bandpass'; bp.Q.value = 3; lv.gain.value = [2.2, 0.8][k];
    bp.frequency.setValueAtTime(VOWEL[from][k], t);
    bp.frequency.linearRampToValueAtTime(VOWEL[to][k], t + len);
    osc.connect(bp); bp.connect(lv); lv.connect(g);
  }
  if (typeof ac.createStereoPanner === 'function') { const p = ac.createStereoPanner(); p.pan.value = pan; g.connect(p); p.connect(out); } else g.connect(out);
  for (const n of [osc, lfo]) { n.start(t); n.stop(end); }
}

/** Tiny applause: mittens patting, thinning out. */
export function mittens(ac: Ctx, o: Out, t: number, len: number, peak = 0.06, rate = 38): void {
  poisson(t, t + len, rate, x => {
    if (Math.random() < Math.pow((x - t) / len, 1.4)) return;
    noise(ac, o, { t: x, d: R(0.018, 0.035), peak: peak * R(0.5, 1), f: R(600, 1300), Q: 1.4, pan: R(-0.6, 0.6) });
  });
}
export const knock = (ac: Ctx, o: Out, t: number, f: number, peak: number, pan = 0, d = 0.07) => {
  fm(ac, o, { t, f, ratio: 1.47, index: f * 0.7, d, peak, pan });
  noise(ac, o, { t, d: 0.012, peak: peak * 0.25, type: 'lowpass', f: 1800, pan });
};
export const drum = (ac: Ctx, o: Out, t: number, peak: number, f = 80) => {
  tone(ac, o, { t, f: f * 1.5, f2: f, glide: 0.05, a: 0.003, d: 0.32, peak });
  noise(ac, o, { t, d: 0.04, peak: peak * 0.4, type: 'lowpass', f: 420 });
};
/** A felt-soled foot. */
export const foot = (ac: Ctx, o: Out, t: number, peak: number, f = R(170, 290), pan = R(-0.7, 0.7)) => {
  tone(ac, o, { t, f: f * 1.5, f2: f, glide: 0.02, a: 0.002, d: 0.045, peak, pan });
  noise(ac, o, { t, d: 0.022, peak: peak * 0.6, type: 'lowpass', f: 1300, pan });
};
export const feltBell = (ac: Ctx, o: Out, t: number, f: number, peak: number, d = 0.9) => bell(ac, o, { t, f, d, peak, bright: 0.4 });

/** 0 no medal (called off), then bronze, silver, gold. */
export type MedalRank = 0 | 1 | 2 | 3;
/** A result: one three-note skip on the kalimba; silver asks it again higher, gold answers it and lands to applause; none strolls home. */
export function steppingStones(ac: Ctx, o: Out, t: number, m: MedalRank): void {
  if (m === 0) {
    // The same skip strolling home: a warm arm round the shoulder.
    ([['D5', 0], ['C5', 0.24], ['A4', 0.48], ['F4', 0.84]] as const).forEach(([n, dt], i) => kalimba(ac, o, { t: t + dt, f: N(n), d: i === 3 ? 1.3 : 0.55, peak: 0.11 }));
    for (const n of ['F3', 'A3', 'C4']) tone(ac, o, { t: t + 0.84, f: N(n), a: 0.06, d: 1.2, peak: 0.045 });
    foot(ac, o, t + 1.35, 0.09, 200, 0); foot(ac, o, t + 1.53, 0.09, 200, 0);
    return;
  }
  const phrases = [['D5', 'C5', 'F5'], ['D5', 'C5', 'G5'], ['F5', 'G5', 'A5']].slice(0, m);
  const step = 0.13, bar = 0.52;
  phrases.forEach((p, k) => p.forEach((n, i) => {
    const at = t + k * bar + i * step, last = i === 2;
    kalimba(ac, o, { t: at, f: N(n), d: last ? 0.8 : 0.35, peak: 0.11, pan: (i - 1) * 0.25 });
    marimba(ac, o, { t: at, f: N(n) / 2, d: last ? 0.5 : 0.25, peak: m > 1 ? 0.09 : 0.05 });
    if (last && m > 1) feltBell(ac, o, at, N(n) * 2, 0.035);
    if (last) drum(ac, o, at, 0.05 + 0.02 * m, 88);
  }));
  if (m < 3) return;
  const top = t + 3 * bar;
  kalimba(ac, o, { t: top, f: N('C6'), d: 1.6, peak: 0.11 });
  feltBell(ac, o, top, N('C6'), 0.08, 1.8); drum(ac, o, top, 0.17, 65);
  for (const n of ['F3', 'C4', 'F4', 'A4']) { marimba(ac, o, { t: top, f: N(n), d: 0.8, peak: 0.07 }); tone(ac, o, { t: top, f: N(n), a: 0.04, d: 1.5, peak: 0.03 }); }
  ['F6', 'A6', 'C7', 'A6'].forEach((n, i) => feltBell(ac, o, top + 0.16 + i * 0.09, N(n), 0.03, 0.5));
  mittens(ac, o, top + 0.2, 1.6, 0.08, 46);
}

/** A venue in use: a soft warm swell with now and then a hum or a shuffle in it, like a theatre before the lights go down. */
export const feltHush = {
  start(ac: Ctx, o: Out): LoopHandle {
    const beds = [bed(ac, o, { f: 420, gain: 0.16, lfoGain: [0.11, 0.35] }), bed(ac, o, { type: 'bandpass', f: 620, Q: 1.6, gain: 0.13, lfo: [0.23, 130], lfoGain: [0.17, 0.4] })];
    return { set: () => {}, stop: t => beds.forEach(b => b.stop(t)) };
  },
  events(ac: Ctx, o: Out, t0: number, t1: number): void {
    poisson(t0, t1, 0.35, t => foot(ac, o, t, 0.05));
    poisson(t0, t1, 0.8, t => { const f = R(230, 330); voice(ac, o, { t, f, f2: f * R(0.9, 1.1), len: R(0.5, 1.1), peak: 0.018, from: 'mm', to: 'oh', pan: R(-0.7, 0.7), a: 0.25, d: 0.4 }); });
  },
};
