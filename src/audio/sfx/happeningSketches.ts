// Sketches for the disaster (happening) cues. Preview only (happening-preview.html), for the owner to pick.
import { N, bell, kalimba, marimba, noise, tone } from './synth';

type Ctx = BaseAudioContext;
type Out = AudioNode;
export interface Sketch { label: string; blurb: string; play: (ac: Ctx, o: Out, t: number) => void }
export interface Pair { label: string; blurb: string; good: Sketch['play']; bad: Sketch['play'] }

const feltDrum = (ac: Ctx, o: Out, t: number, peak: number) => {
  tone(ac, o, { t, f: 80, f2: 52, glide: 0.3, a: 0.006, d: 0.9, peak });
  noise(ac, o, { t, d: 0.06, peak: peak * 0.25, type: 'lowpass', f: 500 });
};
const pipe = (ac: Ctx, o: Out, t: number, f: number, len: number, peak: number, f2?: number) => {
  tone(ac, o, { t, f, f2, glide: len, type: 'triangle', a: 0.06, hold: len, d: 0.25, peak, vib: [5, f * 0.004], lp: f * 3 });
  noise(ac, o, { t, a: 0.05, hold: len, d: 0.2, peak: peak * 0.4, f, Q: 9 });
};

/** Forecast: a heatwave is on its way (10-20 days out). Subtle, a little ominous. */
export const forecastSketches: Sketch[] = [
  {
    label: 'F1 · Far drum, low bell',
    blurb: 'Two soft, far-off drum beats, then a low felt bell that sinks a half step. Quiet.',
    play: (ac, o, t) => {
      feltDrum(ac, o, t, 0.12); feltDrum(ac, o, t + 0.45, 0.09);
      bell(ac, o, { t: t + 0.8, f: N('A4'), d: 1.2, peak: 0.05, bright: 0.35 });
      bell(ac, o, { t: t + 1.25, f: N('G#4'), d: 1.6, peak: 0.045, bright: 0.3 });
    },
  },
  {
    label: 'F2 · Marimba sigh',
    blurb: 'Two low marimba notes falling a minor third over a breathy low pipe that swells and fades.',
    play: (ac, o, t) => {
      pipe(ac, o, t, N('D4'), 1.4, 0.03);
      marimba(ac, o, { t: t + 0.15, f: N('F4'), d: 0.6, peak: 0.1 });
      marimba(ac, o, { t: t + 0.6, f: N('D4'), d: 0.9, peak: 0.1 });
    },
  },
  {
    label: 'F3 · Heat shimmer',
    blurb: 'A faint, wavering high shimmer rising out of nothing, and a low kalimba "dum… dum" under it.',
    play: (ac, o, t) => {
      for (const dt of [-12, 12]) tone(ac, o, { t, f: N('E6'), type: 'triangle', detune: dt, a: 0.8, hold: 0.4, d: 0.8, peak: 0.012, vib: [6, 8] });
      kalimba(ac, o, { t: t + 0.5, f: N('E3'), d: 0.8, peak: 0.12 });
      kalimba(ac, o, { t: t + 1.05, f: N('B2'), d: 1.1, peak: 0.11 });
    },
  },
];

/** The scorecard: the city came through well (good) or badly (bad). Each pair shares one hook. */
export const resultSketches: Pair[] = [
  {
    label: 'R1 · Kalimba',
    blurb: 'Good: "da-da-da DAA" up a bright major chord. Bad: the same rhythm, sagging into minor and falling home.',
    good: (ac, o, t) => ['C5', 'E5', 'G5', 'C6'].forEach((n, i) => kalimba(ac, o, { t: t + i * 0.1, f: N(n), d: i === 3 ? 1 : 0.4, peak: 0.1, pan: (i - 1.5) * 0.2 })),
    bad: (ac, o, t) => ['C5', 'Eb5', 'D5', 'G4'].forEach((n, i) => kalimba(ac, o, { t: t + i * 0.14, f: N(n), d: i === 3 ? 1 : 0.4, peak: 0.09, pan: (i - 1.5) * 0.2 })),
  },
  {
    label: 'R2 · Felt bells',
    blurb: 'Good: two bells rising a fourth, with a little sparkle. Bad: two muffled bells falling a half step.',
    good: (ac, o, t) => {
      bell(ac, o, { t, f: N('G5'), d: 0.8, peak: 0.08, bright: 0.5 });
      bell(ac, o, { t: t + 0.18, f: N('C6'), d: 1.2, peak: 0.09, bright: 0.55 });
      ['E6', 'G6', 'C7'].forEach((n, i) => bell(ac, o, { t: t + 0.4 + i * 0.06, f: N(n), d: 0.4, peak: 0.025, bright: 0.4 }));
    },
    bad: (ac, o, t) => {
      bell(ac, o, { t, f: N('E5'), d: 0.7, peak: 0.07, bright: 0.3 });
      bell(ac, o, { t: t + 0.35, f: N('D#5'), d: 1.3, peak: 0.065, bright: 0.25 });
    },
  },
  {
    label: 'R3 · Marimba and pipe',
    blurb: 'Good: a marimba skip up that lands on a held, breathy pipe note. Bad: a marimba skip down, the pipe bending flat.',
    good: (ac, o, t) => {
      [['C5', 0], ['D5', 0.12], ['E5', 0.24], ['G5', 0.42]].forEach(([n, at]) => marimba(ac, o, { t: t + (at as number), f: N(n as string), d: 0.35, peak: 0.12 }));
      pipe(ac, o, t + 0.42, N('G5'), 0.7, 0.04);
    },
    bad: (ac, o, t) => {
      [['G4', 0], ['F4', 0.14], ['D4', 0.28], ['C4', 0.48]].forEach(([n, at]) => marimba(ac, o, { t: t + (at as number), f: N(n as string), d: 0.4, peak: 0.12 }));
      pipe(ac, o, t + 0.48, N('C5'), 0.8, 0.035, N('C5') * 0.94);
    },
  },
];
