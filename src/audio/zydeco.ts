import { buildTrack, chords, fromMidi, line, lineBeats, section, toMidi, type Section, type Voice } from './compose.ts';
import type { Instrument, Track } from './types';

/**
 * Zydeco arranger. Zydeco is the dance music of Creole southwest Louisiana: an accordion out front, a
 * rubboard (frottoir) scraping the beat, electric bass, drums and guitar. A song writes each lane of each
 * part in mini-notation (see compose.ts), and a lane's line repeats to fill the part. Drum lanes write `x` for
 * a hit. Chords come from `prog` (one per bar) played in the `comp` cell, where `x` is the chord; the bass cell
 * uses R = root, T = third, F = fifth, S = sixth (or a bass line can be written out in full).
 *
 * Lanes: 0 lead · 1 harmony · 2 answer · 3-5 chords · 6 bass · 7 kick · 8 snare · 9 rubboard · 10 triangle
 */

const SINGLE = ['lead', 'harm', 'answer', 'bass', 'kick', 'snare', 'rub', 'tri'] as const;
type Lane = typeof SINGLE[number] | 'comp';
const DRUMS = new Set<string>(['kick', 'snare', 'rub', 'tri']);
/** Each lane's level before a part's own `vel`. */
const LEVEL: Record<Lane, number> = { lead: 0.95, harm: 0.5, answer: 0.69, comp: 0.3, bass: 0.92, kick: 0.92, snare: 0.48, rub: 0.69, tri: 0.46 };

export interface Chord { root: string; notes: string }
export type PartSpec = {
  name: string;
  bars: number;
  prog?: string;
  /** Semitones to move the whole part (written in the song's home key). */
  key?: number;
  /** Harmonise the lead: each note doubled by the nearest chord tone at least a minor third below. */
  thirds?: boolean;
  vel?: Partial<Record<Lane, number>>;
} & Partial<Record<Exclude<Lane, 'harm'>, string>>;

const below = (p: string, notes: string): string => {
  const pcs = notes.split('+').map(n => toMidi(n) % 12);
  let m = toMidi(p) - 3;
  while (!pcs.includes(m % 12)) m--;
  return fromMidi(m);
};

function part(p: PartSpec, kit: Record<string, Chord>, meter: number, swing: number): Section {
  const beats = p.bars * meter;
  const prog = (p.prog ?? '').trim().split(/\s+/).filter(Boolean);
  const chordAt = (t: number): Chord => {
    const c = kit[prog[Math.floor(t / meter) % prog.length]];
    if (!c) throw new Error(`${p.name}: no chord at beat ${t}`);
    return c;
  };
  /** Late offbeats: an eighth on the half beat moves to `swing`. */
  const feel = (v: Voice): Voice => v.map(e => {
    const at = (t: number) => Math.abs(t % 1 - 0.5) < 1e-6 ? Math.floor(t) + swing : t;
    const t = at(e.t);
    return { ...e, t, len: at(e.t + e.len) - t };
  });
  const fill = (src: string, l: string, parse: (one: string, start: number) => Voice[]): Voice[] => {
    const one = lineBeats(src), n = beats / one;
    if (Math.abs(n - Math.round(n)) > 1e-6) throw new Error(`${p.name}.${l}: ${one} beats doesn't fill ${beats}`);
    const reps = Array.from({ length: Math.round(n) }, (_, k) => parse(src, k * one));
    return reps[0].map((_, i) => reps.flatMap(r => r[i]));
  };
  const level = (l: Lane, v: Voice) => feel(v).map(e => ({ ...e, vel: Math.min(1, (e.vel ?? 1) * LEVEL[l] * (p.vel?.[l] ?? 1)) }));
  const keyed = (v: Voice): Voice => p.key ? v.map(e => ({ ...e, pitch: fromMidi(toMidi(e.pitch) + p.key!) })) : v;
  const single = (l: Exclude<Lane, 'comp' | 'harm'>): Voice => {
    const src = p[l];
    if (!src) return [];
    if (DRUMS.has(l)) return fill(src.replace(/(^|\s)x:/g, '$1C4:'), l, (s, at) => [line(s, at)])[0];
    if (l !== 'bass' || !/(^|\s)[RTFS]:/.test(src)) return fill(src, l, (s, at) => [line(s, at)])[0];
    // R T F S are written as placeholder pitches, then moved onto each bar's root.
    const STEP: Record<string, number> = { R: 0, T: 4, F: 7, S: 9 };
    const placed = src.replace(/(^|\s)([RTFS]):/g, (_, sp, k) => `${sp}${fromMidi(24 + STEP[k])}:`);
    return fill(placed, l, (s, at) => [line(s, at)])[0]
      .map(e => ({ ...e, pitch: fromMidi(toMidi(chordAt(e.t).root) + toMidi(e.pitch) - 24) }));
  };
  const lead = single('lead');
  const harm = p.thirds ? lead.map(e => ({ ...e, pitch: below(e.pitch, chordAt(e.t).notes) })) : [];
  let comp: Voice[] = [[], [], []];
  if (p.comp) {
    const hits = fill(p.comp.replace(/(^|\s)x:/g, '$1C4:'), 'comp', (s, at) => [line(s, at)])[0];
    comp = [0, 1, 2].map(k => hits.flatMap(e => {
      const pitch = chords(`${chordAt(e.t).notes}:1`, 3)[k][0]?.pitch;
      return pitch ? [{ ...e, pitch }] : [];
    }));
  }
  return section(p.name, beats, [
    level('lead', keyed(lead)), level('harm', keyed(harm)), level('answer', keyed(single('answer'))), ...comp.map(c => level('comp', keyed(c))),
    level('bass', keyed(single('bass'))), level('kick', single('kick')), level('snare', single('snare')), level('rub', single('rub')), level('tri', single('tri')),
  ]);
}

/** A fast, straight two-step groove: chords and a hard snare on 2 and 4, a push into beat 3, the rubboard running. */
export const DRIVE = { comp: 'r:1 x:.5 r:.5', kick: 'x:1 r:.5 x:.5@.5', snare: 'r:1 x:1', rub: 'x:.5@.6 x:.5@.4 x:.5 x:.5@.5' };
export const DRIVE_MIX = { snare: 1.4, comp: 1.2, rub: 1.45, bass: 0.82 };
/** The backbeat for `bars` bars, the last one a snare fill. */
export const fill = (bars: number) => `${'r:1 x:1 r:1 x:1 '.repeat(bars - 1)}r:1 x:1 x:.5@.65 x:.5@.75 x:.5@.85 x:.5`;

/** Build a zydeco tune: the parts played in order. `swing` is where the offbeat eighth falls (0.5 is straight). */
export function zydeco(o: {
  song: string; bpm: number; meter?: 3 | 4; swing?: number; kit: Record<string, Chord>;
  inst?: { answer?: Instrument; comp?: Instrument }; parts: PartSpec[];
}): Track & { sectionNames: string[] } {
  const comp = o.inst?.comp ?? 'accordion';
  return {
    ...buildTrack({ name: o.song, genre: 'zydeco', bpm: o.bpm, sections: o.parts.map(p => part(p, o.kit, o.meter ?? 4, o.swing ?? 0.5)), form: o.parts.map(p => p.name) }),
    instruments: ['accordion', 'accordion', o.inst?.answer ?? 'phin', comp, comp, comp, 'bass', 'kick', 'snare', 'rubboard', 'ching'],
    pans: [0, 0.12, 0.35, -0.3, -0.3, -0.3, 0, 0, 0.08, 0.3, -0.4],
  };
}
