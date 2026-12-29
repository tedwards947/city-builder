// The sound kit the owner picked on the review page (two rounds, Nov 2026):
// clay-feeling sounds made of wood, felt, kalimba and soft bells, plus a few
// distant realistic ones (sirens, fire, traffic). Each one-shot schedules
// itself at time `t` on `out`; `arg` is a small per-sound variation (a level, a
// tile count in a drag).

import { N, R, bed, bell, bird, brownNoise, carPass, fm, horn, kalimba, marimba, noise, poisson, tone } from './synth';
import type { Bed } from './synth';
import { cheer, fullTime, kickoff } from './stadium';
import { littleFeet, onePlinkEach, paperHorn, softPileUp } from './marathon';
import { feltHush, steppingStones, type MedalRank } from './clay';
import { balloonBall, cannonball, frontOfHouse, hopSkipSand, hushThenGlow, kalimbaRockets, teamHuddle, tumblingRun } from './games';

type Play = (ac: BaseAudioContext, out: AudioNode, t: number, arg?: number) => void;
export interface OneShot { /** Seconds until it has died away. */ len: number; play: Play }

const brass = (ac: BaseAudioContext, o: AudioNode, t: number, n: string, hold: number, peak = 0.06) => {
  for (const dt of [-7, 7]) tone(ac, o, { t, f: N(n), type: 'sawtooth', detune: dt, a: 0.025, hold, d: 0.25, peak, lp: 2400, vib: [5, 2] });
};
/** The fanfare brass at a frequency, for sounds that move with an argument. */
const brassF = (ac: BaseAudioContext, o: AudioNode, t: number, f: number, hold: number, peak: number) => {
  for (const dt of [-7, 7]) tone(ac, o, { t, f, type: 'sawtooth', detune: dt, a: 0.025, hold, d: 0.3, peak, lp: 2400, vib: [5, 2] });
};
const bubble = (ac: BaseAudioContext, o: AudioNode, t: number, f: number, peak = 0.06) =>
  tone(ac, o, { t, f, f2: f * 1.7, glide: 0.035, a: 0.004, d: 0.045, peak });
const windClick = (ac: BaseAudioContext, o: AudioNode, t: number, i: number, lift = 0) =>
  fm(ac, o, { t, f: 900 - i * 45 + lift, ratio: 1.5, index: 300, d: 0.025, peak: 0.12 });
/** A felt-wrapped bell: a bell with its overtones damped. */
const feltBell = (ac: BaseAudioContext, o: AudioNode, t: number, f: number, peak: number) => bell(ac, o, { t, f, d: 0.7, peak, bright: 0.45 });
/** One breathy pipe of a wooden train whistle. */
const pipe = (ac: BaseAudioContext, o: AudioNode, t: number, f: number, len: number, peak: number) => {
  tone(ac, o, { t, f, type: 'triangle', a: 0.04, hold: len, d: 0.12, peak, vib: [5.5, f * 0.004], lp: f * 3 });
  noise(ac, o, { t, a: 0.03, hold: len, d: 0.1, peak: peak * 0.5, f, Q: 9 });
};
/** A gain of k in front of `o`: the stadium cues were voiced on the review page and scaled down here. */
const level = (ac: BaseAudioContext, o: AudioNode, k: number) => { const g = ac.createGain(); g.gain.value = k; g.connect(o); return g; };
/**
 * A train far off: a long, low swell of rumble that drifts across (dir 1 left to right, -1 back) and
 * opens up a little as it passes nearest.
 */
function distantTrain(ac: BaseAudioContext, o: AudioNode, t: number, peak: number, dir: number, D = 9) {
  const src = ac.createBufferSource();
  src.buffer = brownNoise(ac); src.loop = true;
  const fl = ac.createBiquadFilter(); fl.type = 'lowpass'; fl.Q.value = 0.8;
  const g = ac.createGain();
  g.gain.value = 0;
  src.connect(fl); fl.connect(g);
  let node: AudioNode = g;
  if (typeof ac.createStereoPanner === 'function') {
    const p = ac.createStereoPanner(); g.connect(p); node = p;
    p.pan.setValueAtTime(-0.4 * dir, t); p.pan.linearRampToValueAtTime(0.4 * dir, t + D);
  }
  node.connect(o);
  const mid = t + D / 2;
  g.gain.setValueAtTime(0.0001, t); g.gain.exponentialRampToValueAtTime(peak, mid); g.gain.exponentialRampToValueAtTime(0.0001, t + D);
  fl.frequency.setValueAtTime(140, t); fl.frequency.exponentialRampToValueAtTime(420, mid); fl.frequency.exponentialRampToValueAtTime(140, t + D);
  src.start(t, Math.random() * 2); src.stop(t + D + 0.1);
}

/** Wind-up pace for each game speed: gaps between clicks are multiplied by this (1× is unhurried, 3× races). */
const WIND_PACE: Record<number, number> = { 1: 1.5, 2: 0.95, 3: 0.55 };

export const SOUNDS = {
  // ── Interface ─────────────────────────────────────────────────────────────
  /** Picking a build tool. */
  clayTap: { len: 0.2, play: (ac, o, t) => {
    fm(ac, o, { t, f: 380, ratio: 1.47, index: 260, d: 0.08, peak: 0.3 });
    noise(ac, o, { t, d: 0.012, peak: 0.08, type: 'lowpass', f: 1800 });
  } },
  /** View tools, overlays, menu buttons, speed changes. */
  softTick: { len: 0.15, play: (ac, o, t) => {
    noise(ac, o, { t, d: 0.025, peak: 0.28, type: 'bandpass', f: 3800, Q: 1.5 });
    tone(ac, o, { t, f: 2300, d: 0.035, peak: 0.05 });
  } },
  /** Small controls inside panels. */
  feltTick: { len: 0.15, play: (ac, o, t) => {
    noise(ac, o, { t, a: 0.002, d: 0.022, peak: 0.24, f: 2200, Q: 1.2 });
    fm(ac, o, { t, f: 900, ratio: 1.5, index: 80, d: 0.02, peak: 0.06 });
  } },
  flyoutOpen: { len: 0.35, play: (ac, o, t) => {
    marimba(ac, o, { t, f: N('G4'), d: 0.12, peak: 0.12 });
    marimba(ac, o, { t: t + 0.06, f: N('C5'), d: 0.16, peak: 0.12 });
  } },
  flyoutClose: { len: 0.35, play: (ac, o, t) => {
    marimba(ac, o, { t, f: N('C5'), d: 0.12, peak: 0.1 });
    marimba(ac, o, { t: t + 0.06, f: N('G4'), d: 0.16, peak: 0.1 });
  } },
  /** Wind-up toy running down. */
  pause: { len: 0.9, play: (ac, o, t) => {
    let tt = t;
    for (let i = 0; i < 9; i++) { windClick(ac, o, tt, i); tt += 0.03 + i * 0.012; }
  } },
  /** Wind-up toy picking up; `arg` is the new game speed (1–3): faster and a little higher for each. */
  resume: { len: 1.3, play: (ac, o, t, speed = 1) => {
    const s = Math.max(1, Math.min(3, Math.round(speed)));
    const pace = WIND_PACE[s], lift = (s - 1) * 110;
    let tt = t;
    for (let i = 8; i >= 0; i--) { windClick(ac, o, tt, i, lift); tt += (0.03 + i * 0.012) * pace; }
  } },
  /** Felt buzz: placement refused. */
  refused: { len: 0.35, play: (ac, o, t) => {
    for (const f of [98, 104]) tone(ac, o, { t, f, type: 'triangle', a: 0.015, d: 0.16, peak: 0.2, lp: 420 });
    noise(ac, o, { t, d: 0.05, peak: 0.12, type: 'lowpass', f: 300, brown: true });
  } },
  /** Page flip, swept down. */
  undo: { len: 0.25, play: (ac, o, t) => {
    noise(ac, o, { t, a: 0.01, d: 0.06, peak: 0.14, f: 2500, f2: 1200, Q: 1 });
    noise(ac, o, { t: t + 0.04, d: 0.04, peak: 0.06, f: 1800, Q: 1 });
  } },
  /** Page flip, swept up. */
  redo: { len: 0.25, play: (ac, o, t) => {
    noise(ac, o, { t, a: 0.01, d: 0.06, peak: 0.14, f: 1200, f2: 2500, Q: 1 });
    noise(ac, o, { t: t + 0.04, d: 0.04, peak: 0.06, f: 2200, Q: 1 });
  } },

  // ── Building ──────────────────────────────────────────────────────────────
  /** Asphalt press: one road tile. */
  roadTile: { len: 0.15, play: (ac, o, t) => {
    noise(ac, o, { t, d: 0.06, peak: 0.25, type: 'lowpass', f: 350, brown: true });
    tone(ac, o, { t, f: 120, f2: 80, d: 0.05, peak: 0.12 });
  } },
  /** The heavier press when a road is finished. */
  roadDone: { len: 0.35, play: (ac, o, t) => fm(ac, o, { t, f: 140, ratio: 1.02, index: 300, d: 0.2, peak: 0.3 }) },
  /** Felt stamp: one zoned tile; `arg` is its place in the drag, so a long drag climbs slowly. */
  zoneTile: { len: 0.1, play: (ac, o, t, i = 0) => {
    tone(ac, o, { t, f: 180 * Math.pow(2, Math.min(i, 24) / 24), a: 0.004, d: 0.05, peak: 0.17 });
    noise(ac, o, { t, d: 0.02, peak: 0.05, type: 'lowpass', f: 600 });
  } },
  /** Clay thunk: a building placed. */
  placed: { len: 0.8, play: (ac, o, t) => {
    fm(ac, o, { t, f: 120, ratio: 1.02, index: 350, d: 0.25, peak: 0.4 });
    noise(ac, o, { t, d: 0.12, peak: 0.25, type: 'lowpass', f: 400, brown: true });
    noise(ac, o, { t: t + 0.05, a: 0.03, d: 0.4, peak: 0.03, type: 'highpass', f: 2500 });
  } },
  /** Crumble, without debris. */
  bulldoze: { len: 0.7, play: (ac, o, t) => noise(ac, o, { t, a: 0.01, d: 0.6, peak: 0.4, type: 'lowpass', f: 700, f2: 150, brown: true }) },
  /** Wood block, higher for each level (arg = level 1..3). */
  grows: { len: 0.15, play: (ac, o, t, level = 1) => {
    fm(ac, o, { t, f: [520, 620, 740][Math.max(0, Math.min(2, level - 1))], ratio: 2.0, index: 120, d: 0.06, peak: 0.15 });
  } },
  /** Hollow thump. */
  abandoned: { len: 1.1, play: (ac, o, t) => {
    tone(ac, o, { t, f: 70, d: 1.0, peak: 0.3 });
    tone(ac, o, { t, f: 104, d: 0.7, peak: 0.1 });
    noise(ac, o, { t, d: 0.2, peak: 0.1, type: 'lowpass', f: 250, brown: true });
  } },

  // ── Political capital ─────────────────────────────────────────────────────
  /** Kalimba shimmer, rising. */
  pcGain: { len: 0.7, play: (ac, o, t) => {
    ['C5', 'E5', 'G5', 'A5', 'C6'].forEach((n, i) => kalimba(ac, o, { t: t + i * 0.045, f: N(n), d: 0.4, peak: 0.08, pan: i % 2 ? 0.35 : -0.35 }));
  } },
  /** Kalimba shimmer, falling. */
  pcSpend: { len: 0.7, play: (ac, o, t) => {
    ['C6', 'A5', 'G5', 'E5', 'C5'].forEach((n, i) => kalimba(ac, o, { t: t + i * 0.045, f: N(n), d: 0.4, peak: 0.07, pan: i % 2 ? 0.35 : -0.35 }));
  } },
  /** Brass fanfare. */
  milestone: { len: 2.2, play: (ac, o, t) => {
    brass(ac, o, t, 'G4', 0.08); brass(ac, o, t + 0.14, 'C5', 0.08); brass(ac, o, t + 0.28, 'E5', 0.08);
    for (const n of ['C5', 'E5', 'G5', 'C4']) brass(ac, o, t + 0.42, n, 0.75, 0.045);
  } },
  /**
   * The city reaches a new title (sim/growthLadder.ts); `arg` is the rung, 0 Town to 5 World City. Kalimba
   * leaping up the chord to a held top note ("da-da-da DAAA"), each rung a step higher and fuller: marimba
   * from City, a bell from Big City, brass from Metropolis, a drum and cymbal swell from Megacity, sparkles
   * at World City. The owner's pick (hook A) from the review page, Dec 2026.
   */
  cityRung: { len: 2.6, play: (ac, o, t, arg = 0) => {
    const r = Math.max(0, Math.min(5, Math.round(arg)));
    const k = 2 ** ([0, 2, 4, 5, 7, 7][r] / 12), at = (n: string, oct = 0) => N(n) * k * 2 ** oct;
    const hook = ['G4', 'C5', 'E5', 'G5'], step = 0.11, top = t + 3 * step;
    hook.forEach((n, i) => kalimba(ac, o, { t: t + i * step, f: at(n), d: i === 3 ? 1.1 : 0.45, peak: 0.1, pan: (i - 1.5) * 0.2 }));
    if (r >= 1) hook.forEach((n, i) => marimba(ac, o, { t: t + i * step, f: at(n, -1), d: 0.35, peak: 0.1 }));
    if (r >= 2) bell(ac, o, { t: top, f: at('C6'), d: 1.3, peak: 0.07, bright: 0.6 });
    if (r >= 3) for (const n of ['C4', 'E4', 'G4']) brassF(ac, o, top, at(n), 0.5 + r * 0.12, 0.03 + r * 0.004);
    if (r >= 4) {
      noise(ac, o, { t: top - 0.3, a: 0.3, d: 0.6, peak: 0.05, type: 'highpass', f: 5000, Q: 0.6 }); // cymbal swell
      tone(ac, o, { t: top, f: 90, f2: 55, glide: 0.25, a: 0.004, d: 0.7, peak: 0.16 });           // felt drum
      noise(ac, o, { t: top, d: 0.05, peak: 0.05, type: 'lowpass', f: 600 });
    }
    if (r >= 5) ['E6', 'G6', 'C7', 'G6', 'C7'].forEach((n, i) => bell(ac, o, { t: top + 0.15 + i * 0.07, f: N(n), d: 0.5, peak: 0.04, bright: 0.5 }));
  } },
  /** The city grows past a real city's population: a soft two-note kalimba, kept quiet as it comes often. */
  biggerThan: { len: 0.7, play: (ac, o, t) => {
    kalimba(ac, o, { t, f: N('G5'), d: 0.35, peak: 0.06, pan: -0.2 });
    kalimba(ac, o, { t: t + 0.09, f: N('D6'), d: 0.5, peak: 0.055, pan: 0.2 });
  } },
  /** Gavel: two knocks. */
  gavel: { len: 0.7, play: (ac, o, t) => {
    for (const dt of [0, 0.2]) {
      fm(ac, o, { t: t + dt, f: 210, ratio: 1.42, index: 500, d: 0.12, peak: 0.38 });
      noise(ac, o, { t: t + dt, d: 0.03, peak: 0.18, type: 'lowpass', f: 900 });
      noise(ac, o, { t: t + dt + 0.02, a: 0.02, d: 0.25, peak: 0.035, type: 'lowpass', f: 300, brown: true });
    }
  } },
  /** Power sag: ordinances suspended. */
  suspended: { len: 1.0, play: (ac, o, t) => {
    for (const n of ['G3', 'B3', 'D4']) tone(ac, o, { t, f: N(n), f2: N(n) * 0.92, type: 'sawtooth', a: 0.02, d: 0.85, peak: 0.05, lp: 1200, lp2: 300 });
  } },
  /** Doorbell: a request opened. */
  requestOpened: { len: 1.5, play: (ac, o, t) => {
    bell(ac, o, { t, f: N('E5'), d: 0.9, peak: 0.13, bright: 0.6 });
    bell(ac, o, { t: t + 0.35, f: N('C5'), d: 1.1, peak: 0.13, bright: 0.6 });
  } },
  /** Thank-you chime. */
  requestMet: { len: 1.2, play: (ac, o, t) => {
    ['C5', 'E5', 'G5'].forEach((n, i) => bell(ac, o, { t: t + i * 0.08, f: N(n), d: 0.6, peak: 0.08 }));
    bell(ac, o, { t: t + 0.24, f: N('C6'), d: 0.9, peak: 0.09 });
  } },
  /** Deflate. */
  requestFailed: { len: 0.8, play: (ac, o, t) => {
    tone(ac, o, { t, f: 520, f2: 160, glide: 0.6, d: 0.65, peak: 0.1 });
    noise(ac, o, { t, a: 0.02, d: 0.5, peak: 0.05, f: 1500, f2: 500, Q: 1 });
  } },

  // ── Alerts and toasts ─────────────────────────────────────────────────────
  toastInfo: { len: 0.15, play: (ac, o, t) => tone(ac, o, { t, f: 480, f2: 720, glide: 0.03, d: 0.06, peak: 0.13 }) },
  toastWarning: { len: 0.35, play: (ac, o, t) => {
    for (const dt of [0, 0.16]) tone(ac, o, { t: t + dt, f: N('A4'), type: 'triangle', d: 0.09, peak: 0.17 });
  } },
  /** Woodblock triple. */
  toastAlert: { len: 0.35, play: (ac, o, t) => {
    for (const dt of [0, 0.1, 0.2]) {
      fm(ac, o, { t: t + dt, f: 880, ratio: 2.0, index: 500, d: 0.06, peak: 0.2 });
      noise(ac, o, { t: t + dt, d: 0.01, peak: 0.08, f: 2500, Q: 1.5 });
    }
  } },
  powerOut: { len: 1.0, play: (ac, o, t) => {
    noise(ac, o, { t, d: 0.02, peak: 0.25, f: 1800, Q: 2 });
    for (const f of [60, 120]) tone(ac, o, { t, f, f2: f * 0.35, glide: 0.8, type: 'sawtooth', a: 0.005, d: 0.9, peak: 0.08, lp: 500 });
  } },
  powerBack: { len: 1.0, play: (ac, o, t) => {
    for (const f of [60, 120]) tone(ac, o, { t, f: f / 3, f2: f, glide: 0.5, type: 'sawtooth', a: 0.3, hold: 0.2, d: 0.35, peak: 0.07, lp: 500 });
    bell(ac, o, { t: t + 0.55, f: N('E6'), d: 0.4, peak: 0.04 });
  } },
  /** Bottle emptying: glugs falling in pitch. */
  waterOut: { len: 0.9, play: (ac, o, t) => {
    [700, 600, 520, 440, 370].forEach((f, i) => {
      const tt = t + i * 0.16;
      bubble(ac, o, tt, f, 0.1);
      noise(ac, o, { t: tt, d: 0.05, peak: 0.05, f, Q: 6 });
    });
  } },
  /** Bottle filling: a rising ring. */
  waterBack: { len: 1.4, play: (ac, o, t) => {
    noise(ac, o, { t, a: 0.1, hold: 1.0, d: 0.25, peak: 0.28, f: 300, f2: 1600, glide: 1.2, Q: 10 });
    noise(ac, o, { t, a: 0.1, hold: 1.0, d: 0.25, peak: 0.03, type: 'highpass', f: 3000 });
  } },
  /** Coins slipping. */
  moneyLow: { len: 0.8, play: (ac, o, t) => {
    [0, 0.1, 0.22, 0.38, 0.6].forEach((dt, i) => fm(ac, o, { t: t + dt, f: 3200 - i * 260, ratio: 2.1, index: 800, d: 0.08, peak: 0.06, pan: R(-0.4, 0.4) }));
  } },
  /** Ledger balanced. */
  debtCleared: { len: 0.8, play: (ac, o, t) => {
    noise(ac, o, { t, d: 0.015, peak: 0.1, type: 'highpass', f: 3500 });
    noise(ac, o, { t: t + 0.09, d: 0.02, peak: 0.1, type: 'highpass', f: 3200 });
    marimba(ac, o, { t: t + 0.25, f: N('C5'), d: 0.3 });
    marimba(ac, o, { t: t + 0.37, f: N('G5'), d: 0.4 });
    noise(ac, o, { t: t + 0.55, a: 0.03, d: 0.12, peak: 0.04, f: 1800, Q: 1 });
  } },
  /** A distant police siren. */
  crime: { len: 2.5, play: (ac, o, t) => tone(ac, o, { t, f: 800, type: 'triangle', a: 0.7, hold: 0.9, d: 0.8, peak: 0.06, lp: 1500, vib: [1.6, 170] }) },
  /** A distant ambulance. */
  health: { len: 2.3, play: (ac, o, t) => {
    for (let i = 0; i < 6; i++) {
      tone(ac, o, { t: t + i * 0.36, f: i % 2 ? N('G5') : N('B5'), type: 'triangle', a: 0.02, hold: 0.28, d: 0.06, peak: 0.05 * (1 - Math.abs(i - 2.5) / 4), lp: 2000 });
    }
  } },

  // ── Fire ──────────────────────────────────────────────────────────────────
  /** The firehouse bell, struck with a felt hammer. */
  fireStart: { len: 1.7, play: (ac, o, t) => {
    [0, 0.18, 0.36, 0.54, 0.9, 1.08].forEach(dt => bell(ac, o, { t: t + dt, f: N('A5'), d: 0.5, peak: 0.09, bright: 0.5 }));
  } },
  /** Ember jump: a pop, then sparks flying across. */
  fireSpread: { len: 0.9, play: (ac, o, t) => {
    noise(ac, o, { t, d: 0.03, peak: 0.2, type: 'lowpass', f: 900, pan: -0.6 });
    for (let i = 0; i < 6; i++) noise(ac, o, { t: t + 0.05 + i * 0.07, a: 0.001, d: 0.012, peak: 0.09, type: 'highpass', f: R(2500, 4500), pan: -0.6 + i * 0.24 });
    noise(ac, o, { t: t + 0.5, a: 0.08, d: 0.3, peak: 0.1, f: 500, f2: 1500, Q: 0.8, pan: 0.6 });
  } },
  /** Steam hiss (no crackles: the owner found them distracting). */
  fireOut: { len: 1.4, play: (ac, o, t) => noise(ac, o, { t, a: 0.05, d: 1.2, peak: 0.12, type: 'highpass', f: 2500, f2: 5000 }) },

  // ── Rail (review page, Nov 2026: "Distant rumble", "Platform hand bell", "Air sigh") ──
  /** A train on screen, heard far off; arg = how busy the line is, 0..1. */
  railRumble: { len: 9.2, play: (ac, o, t, busy = 0.5) => distantTrain(ac, o, t, 0.04 + 0.06 * busy, Math.random() < 0.5 ? 1 : -1) },
  /** Now and then, a faint wooden whistle far away. */
  railWhistle: { len: 1.4, play: (ac, o, t) => {
    for (const [dt, len] of [[0, 0.25], [0.4, 0.7]]) for (const st of [0, 4, 7]) pipe(ac, o, t + dt, N('C5') * Math.pow(2, st / 12), len, 0.012);
  } },
  /** A train easing to a stop at a platform: a soft falling breath of brakes, then a little release of air. Kept just above the ambience. */
  trainSigh: { len: 1.7, play: (ac, o, t) => {
    noise(ac, o, { t, a: 0.15, hold: 0.4, d: 0.5, peak: 0.03, f: 2400, f2: 700, Q: 1.4 });
    noise(ac, o, { t: t + 1.05, a: 0.02, d: 0.5, peak: 0.02, type: 'highpass', f: 2800 });
  } },
  /** The platform hand bell as a train comes to rest, rung twice. Kept just above the ambience. */
  trainBell: { len: 1.4, play: (ac, o, t) => {
    for (const dt of [0, 0.32]) { feltBell(ac, o, t + dt, N('A5'), 0.04); feltBell(ac, o, t + dt + 0.012, N('A5') * 1.003, 0.016); }
  } },

  // ── Stadium events (review page, Nov 2026: "Horn into fanfare", all three cheers, "Final whistle") ──
  // From a few streets away and just above the ambience; kick-off is a touch more noticeable.
  /** The event starts: a wooden horn, a felt drum roll and fanfare, and the crowd answering. */
  stadiumKickoff: { len: 6.8, play: (ac, o, t) => kickoff(ac, level(ac, o, 0.45), t) },
  /** A moment in the match; arg picks it: 0 a distant cheer, 1 a goal with a rattle, 2 a near miss. */
  stadiumCheer: { len: 4.4, play: (ac, o, t, which = 0) => cheer(ac, level(ac, o, 0.4), t, which) },
  /** The event ends: three whistles, a last cheer, and applause thinning out as the crowd leaves. */
  stadiumFullTime: { len: 7.6, play: (ac, o, t) => fullTime(ac, level(ac, o, 0.4), t) },

  // ── The big events: the marathon, their result, the Herculean Games ──
  raceStart: { len: 2.1, play: (ac, o, t) => paperHorn(ac, level(ac, o, 0.8), t) },
  raceFinish: { len: 3.2, play: (ac, o, t) => onePlinkEach(ac, level(ac, o, 0.78), t) },
  raceStuck: { len: 1.6, play: (ac, o, t) => softPileUp(ac, level(ac, o, 0.78), t) },
  /** A marathon's or a Games' result: `arg` 0 called off, 1 bronze, 2 silver, 3 gold. */
  eventMedal: { len: 3.7, play: (ac, o, t, rank = 1) => steppingStones(ac, level(ac, o, 0.8), t, rank as MedalRank) },
  gamesSession: { len: 1.9, play: (ac, o, t) => frontOfHouse(ac, level(ac, o, 0.5), t) },
  gamesFire: { len: 4.8, play: (ac, o, t) => hushThenGlow(ac, level(ac, o, 0.73), t) },
  gamesFireworks: { len: 5.6, play: (ac, o, t) => kalimbaRockets(ac, level(ac, o, 1.35), t) },
  gamesDive: { len: 3.2, play: (ac, o, t) => cannonball(ac, level(ac, o, 0.95), t) },
  gamesHop: { len: 2.6, play: (ac, o, t) => hopSkipSand(ac, o, t) },
  gamesTumble: { len: 2.7, play: (ac, o, t) => tumblingRun(ac, level(ac, o, 0.77), t) },
  gamesBalloon: { len: 2.7, play: (ac, o, t) => balloonBall(ac, o, t) },
  gamesHuddle: { len: 1.9, play: (ac, o, t) => teamHuddle(ac, level(ac, o, 0.76), t) },
} satisfies Record<string, OneShot>;

export type SfxName = keyof typeof SOUNDS;

// ── Loops ─────────────────────────────────────────────────────────────────────
// A loop has a continuous bed and random events, both following one parameter
// `v` in 0..1 (city size, congestion). Events are scheduled a second
// ahead at a time by whoever runs the loop.

export interface LoopHandle { set(v: number): void; stop(t: number): void }
export interface LoopDef {
  start(ac: BaseAudioContext, out: AudioNode, v: number): LoopHandle;
  events(ac: BaseAudioContext, out: AudioNode, t0: number, t1: number, v: number): void;
}
const follow = (ac: BaseAudioContext, b: Bed, gain: (v: number) => number) => (v: number) => b.g.gain.setTargetAtTime(gain(v), ac.currentTime, 0.3);

const loopLevels = new WeakMap<AudioNode, GainNode>();
/** As `level`, but the same node each time for one running loop: its events are scheduled over and over. */
const loopLevel = (ac: BaseAudioContext, o: AudioNode, k: number): GainNode => {
  let g = loopLevels.get(o);
  if (!g) loopLevels.set(o, g = level(ac, o, k));
  return g;
};

export const LOOPS = {
  /** Breeze, birds and the odd car passing. */
  smallTown: {
    start: (ac, o, v) => {
      const wind = bed(ac, o, { f: 500, gain: 0.08, lfo: [0.1, 200], lfoGain: [0.13, 0.4] });
      const traffic = bed(ac, o, { f: 180, gain: 0.1 * v });
      return { set: follow(ac, traffic, x => 0.1 * x), stop: t => { wind.stop(t); traffic.stop(t); } };
    },
    events: (ac, o, t0, t1, v) => {
      poisson(t0, t1, 0.6 * (1 - 0.6 * v), t => bird(ac, o, t));
      poisson(t0, t1, 0.08 + 0.25 * v, t => carPass(ac, o, t));
    },
  },
  /** Traffic rumble, a murmur of people, horns and bus brakes. */
  downtown: {
    start: (ac, o, v) => {
      const rumble = bed(ac, o, { f: 220, gain: 0.1 + 0.1 * v });
      const murmur = bed(ac, o, { brown: false, type: 'bandpass', f: 600, Q: 0.7, gain: 0.015 + 0.025 * v, lfoGain: [0.7, 0.3] });
      const r = follow(ac, rumble, x => 0.1 + 0.1 * x), m = follow(ac, murmur, x => 0.015 + 0.025 * x);
      return { set: x => { r(x); m(x); }, stop: t => { rumble.stop(t); murmur.stop(t); } };
    },
    events: (ac, o, t0, t1, v) => {
      poisson(t0, t1, 0.05 + 0.2 * v, t => {
        const f = R(300, 460), pan = R(-0.7, 0.7);
        horn(ac, o, t, f, R(0.08, 0.25), 0.025, pan);
        if (Math.random() < 0.3) horn(ac, o, t + 0.25, f, 0.1, 0.025, pan);
      });
      poisson(t0, t1, 0.05 + 0.05 * v, t => noise(ac, o, { t, a: 0.05, d: 0.6, peak: 0.025, type: 'highpass', f: 3000, pan: R(-0.6, 0.6) }));
      poisson(t0, t1, 0.15 + 0.3 * v, t => carPass(ac, o, t, 0.04));
    },
  },
  /** Horn chorus over idling traffic, for jammed roads up close. */
  trafficJam: {
    start: (ac, o, v) => {
      const idle = bed(ac, o, { f: 150, gain: 0.12 * v });
      return { set: follow(ac, idle, x => 0.12 * x), stop: idle.stop };
    },
    events: (ac, o, t0, t1, v) => poisson(t0, t1, 0.3 + 2 * v, t => horn(ac, o, t, R(260, 520), R(0.06, 0.35), R(0.015, 0.035), R(-0.9, 0.9))),
  },
  /** People at a big event's venue, or along the marathon's finish. */
  venueHush: { start: (ac, o) => feltHush.start(ac, loopLevel(ac, o, 0.68)), events: (ac, o, t0, t1) => feltHush.events(ac, loopLevel(ac, o, 0.68), t0, t1) },
  /** The marathon's runners, close by. */
  littleFeet: { start: () => littleFeet.start(), events: (ac, o, t0, t1) => littleFeet.events(ac, loopLevel(ac, o, 1.25), t0, t1) },
} satisfies Record<string, LoopDef>;

export type LoopName = keyof typeof LOOPS;
