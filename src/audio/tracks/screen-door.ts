import { DRIVE, DRIVE_MIX, fill, zydeco } from '../zydeco.ts';

// Hard-driving zydeco in E at 198 BPM, almost straight. There is no introduction: the accordion slams into a
// stabbing riff in two-note chords over a walking bass, all on one chord, with lifts up a fourth to A. Between the
// riffs come a low verse, two guitar choruses, a breakdown that builds from the bass, and an accordion solo.

const A = 5; // the lift, E up to A
const bars = (...b: string[]) => b.join(' | ');

const STAB = 'E4:.5 E4:.5 r:.5 G4:.25 G#4:.75 B4:.5 r:1';
const RIFF = bars(STAB, 'C#5:.5 B4:.5 G#4:.5 B4:.5 r:.5 G#4:.5 F#4:.5 E4:.5', STAB, 'r:.5 E4:.5 G#4:.5 B4:1 C#5:.5 B4:1',
  'B4:.5 B4:.5 B4:.5 C#5:1 B4:.5 G#4:1', 'r:.5 E4:.5 F#4:.5 G#4:.5 F#4:.5 E4:1 r:.5', 'B4:.5 B4:.5 B4:.5 C#5:1 E5:.5 C#5:1', 'C#5:.5 B4:.5 G#4:.5 F#4:.5 E4:1 r:1');
/** The guitar's jabs in the riff's holes. */
const JABS = bars('r:3 E4:.5 G#4:.5', 'r:4', 'r:3 B4:.5 G#4:.5', 'r:4', 'r:4', 'r:3.5 B4:.5', 'r:4', 'r:3 E4:.5 G#4:.5');

const VERSE_1 = bars('r:.5 B3:.5 E4:.5 F#4:.5 G#4:1 F#4:.5 E4:.5', 'r:.5 G#4:.5 F#4:.5 E4:.5 C#4:.5 E4:1.5', 'r:.5 B3:.5 E4:.5 F#4:.5 G#4:.5 B4:1 G#4:.5', 'F#4:1.5 E4:.5 F#4:1 r:1',
  'r:.5 B4:.5 B4:.5 G#4:.5 B4:.5 C#5:1 B4:.5', 'G#4:.5 F#4:.5 E4:.5 G#4:1.5 r:1', 'G4:.25 G#4:.75 F#4:.5 E4:.5 C#4:.5 E4:.5 F#4:1', 'E4:2 r:2');
const VERSE_2 = bars('G#4:.5 G#4:.5 B4:1 G#4:.5 F#4:.5 E4:1', 'r:.5 C#4:.5 E4:.5 F#4:.5 E4:2', 'G#4:.5 G#4:.5 B4:1 C#5:.5 B4:.5 G#4:1', 'r:.5 F#4:.5 G#4:.5 F#4:.5 E4:.5 C#4:.5 B3:1',
  'r:.5 E4:.5 E4:.5 F#4:.5 G#4:.5 B4:.5 C#5:1', 'E5:1 C#5:.5 B4:1 G#4:.5 B4:1', 'G4:.25 G#4:.75 B4:.5 G#4:.5 F#4:.5 E4:.5 F#4:1', 'E4:1 r:1 E4:.5 F#4:.5 G#4:.5 B4:.5');
const VERSE_REPLIES = bars('r:4', 'r:2.5 B3:.5 E4:.5 G#4:.5', 'r:4', 'r:4', 'r:4', 'r:3 E4:.5 G#4:.5', 'r:4', 'r:2 G#4:.5 F#4:.5 E4:1');

const GUITAR_1 = bars('r:.5 B4:.5 C#5:.5 E5:1 C#5:.5 B4:.5 G#4:.5', 'B4:.5 G4:.25 G#4:.25 E4:.5 F#4:.5 G#4:.5 E4:1.5', 'E4:.5 G#4:.5 B4:.5 E4:.5 G#4:.5 B4:.5 C#5:.5 B4:.5', 'G#4:.5 F#4:.5 E4:1 r:2',
  'r:.5 E5:.5 E5:.5 C#5:.5 B4:.5 C#5:.5 E5:1', 'r:.5 C#5:.5 B4:.5 G#4:.5 F#4:.5 G#4:.5 B4:1', 'G4:.25 G#4:.75 B4:.5 G4:.25 G#4:.75 B4:.5 C#5:.5 B4:.5', 'G#4:.5 E4:.5 F#4:.5 E4:1 r:1.5');
const GUITAR_2 = bars('E4:.5 E4:.5 G4:.25 G#4:.25 E4:.5 B3:.5 E4:.5 G#4:1', 'r:.5 B4:.5 C#5:.5 B4:.5 G#4:.5 E4:.5 F#4:1', 'D5:.5 B4:.5 G#4:.5 D5:.5 B4:.5 G#4:.5 D5:.5 B4:.5', 'C#5:.5 B4:.5 G#4:.5 E4:.5 r:2',
  'E5:.5 E5:.5 r:.5 E5:.5 D5:.5 B4:.5 D5:1', 'r:.5 E5:.5 G5:.25 G#5:.75 E5:.5 C#5:.5 B4:1', 'G#4:.5 B4:.5 C#5:.5 E5:.5 C#5:.5 B4:.5 G#4:.5 F#4:.5', 'E4:1.5 B3:.5 E4:1 r:1');

const SOLO_1 = bars('E5:.5 C#5:.5 B4:.5 E5:.5 C#5:.5 B4:.5 G#4:.5 B4:.5', 'r:.5 C#5:.5 E5:.5 C#5:.5 B4:.5 G#4:.5 B4:1', 'G4:.25 G#4:.25 B4:.5 G4:.25 G#4:.25 B4:.5 C#5:.5 B4:.5 G#4:.5 F#4:.5', 'E4:1.5 r:2.5',
  'G#5:1 F#5:.5 E5:.5 C#5:.5 E5:1.5', 'r:.5 B4:.5 C#5:.5 E5:.5 F#5:.5 E5:.5 C#5:1', 'E5:.5 E5:.5 E5:.5 D5:.5 E5:.5 D5:.5 B4:1', 'G#4:.5 B4:.5 E5:2 r:1');
const SOLO_2 = bars('B4:.5 B4:.5 B4:.5 B4:.5 G#4:.5 B4:.5 C#5:1', 'B4:.5 B4:.5 B4:.5 B4:.5 C#5:.5 E5:.5 C#5:1', 'G#5:.5 E5:.5 B4:.5 G#5:.5 E5:.5 B4:.5 G#5:.5 E5:.5', 'F#5:.5 D#5:.5 B4:.5 F#5:.5 D#5:.5 B4:.5 F#5:.5 D#5:.5',
  'E5:.5 C#5:.5 B4:.5 G#4:.5 B4:.5 G#4:.5 F#4:.5 E4:.5', 'r:.5 E4:.5 F#4:.5 G4:.25 G#4:.75 B4:.5 C#5:1', 'E5:1.5 C#5:.5 B4:1 G#4:1', 'E4:2 r:2');

const WALK = 'R:1 T:1 F:1 S:1', ROLL = 'R:1 R:.5 F:.5 S:1 F:1';
const BAND = { prog: 'E', ...DRIVE, bass: WALK };
const MIX = DRIVE_MIX, FULL = { ...DRIVE_MIX, rub: 1.6 };
/** One hit, then four bars of rubboard alone. */
const STOPS = { prog: 'E', comp: 'x:.5 r:7.5', bass: 'R:.5 r:7.5', kick: 'x:8', snare: 'x:8', rub: `x:.5 r:.5 x:.5@.6 x:.5@.4 ${'x:.5 x:.5@.5 x:.5@.6 x:.5@.4 '.repeat(3)}`.trim(), vel: { comp: 2, rub: 1.3 } };

export const track = zydeco({
  song: 'Screen Door', bpm: 198, swing: 0.54, kit: { E: { root: 'E2', notes: 'G#3+B3+E4' } },
  parts: [
    { name: 'Riff', bars: 8, ...BAND, lead: RIFF, thirds: true, vel: MIX },
    { name: 'Riff with guitar', bars: 8, ...BAND, snare: fill(8), lead: RIFF, thirds: true, answer: JABS, vel: MIX },
    { name: 'Verse', bars: 8, ...BAND, bass: ROLL, lead: VERSE_1, vel: { ...MIX, snare: 1.2, rub: 1.25 } },
    { name: 'Verse, part two', bars: 8, ...BAND, bass: ROLL, snare: fill(8), lead: VERSE_2, vel: { ...MIX, snare: 1.25, rub: 1.3 } },
    { name: 'Riff 2', bars: 8, ...BAND, lead: RIFF, thirds: true, answer: JABS, vel: MIX },
    { name: 'Guitar', bars: 8, ...BAND, bass: ROLL, answer: GUITAR_1, vel: { ...MIX, answer: 1.2 } },
    { name: 'Guitar 2', bars: 8, ...BAND, bass: ROLL, snare: fill(8), comp: 'r:1 x:.5 x:.5@.6', answer: GUITAR_2, vel: { ...MIX, answer: 1.25 } },
    { name: 'Up to A', bars: 8, ...BAND, key: A, lead: RIFF, thirds: true, vel: FULL },
    { name: 'Stops', bars: 4, ...STOPS },
    // Breakdown: the bass walks out alone, then the accordion pumps low and climbs.
    { name: 'Bass walks', bars: 4, prog: 'E', bass: WALK, rub: 'r:1 x:.5 x:.5@.5', vel: { rub: 1.1 } },
    { name: 'Build', bars: 8, prog: 'E', bass: WALK, rub: DRIVE.rub, kick: 'x:1', thirds: true,
      lead: bars(...Array(2).fill('E4:.5@.8 E4:.5@.8 E4:.5@.8 r:.5 E4:.5@.8 E4:.5@.8 G#4:.5@.8 F#4:.5@.8'), ...Array(2).fill('G#4:.5@.85 G#4:.5@.85 G#4:.5@.85 r:.5 G#4:.5@.85 G#4:.5@.85 B4:.5@.85 G#4:.5@.85'),
        ...Array(2).fill('B4:.5@.9 B4:.5@.9 B4:.5@.9 r:.5 B4:.5@.9 B4:.5@.9 C#5:.5@.9 B4:.5@.9'), 'D5:.5 D5:.5 D5:.5 D5:.5 D5:.5 D5:.5 D5:.5 D5:.5', 'D5:.5 D5:.5 D5:.5 D5:.5 r:2'),
      snare: `r:16 | r:1 x:1@.5 r:1 x:1@.6 | r:1 x:1@.7 r:1 x:1@.8 | ${'x:.5@.6 x:.5@.7 '.repeat(4)}| x:.5@.8 x:.5@.85 x:.5@.9 x:.5 r:2`, vel: { ...MIX, rub: 1.3 } },
    { name: 'Verse again', bars: 8, ...BAND, bass: ROLL, snare: fill(8), lead: VERSE_1, thirds: true, answer: VERSE_REPLIES, vel: MIX },
    { name: 'Accordion solo', bars: 8, ...BAND, lead: SOLO_1, vel: FULL },
    { name: 'Accordion solo 2', bars: 8, ...BAND, snare: fill(8), lead: SOLO_2, thirds: true, vel: FULL },
    { name: 'Up to A again', bars: 8, ...BAND, key: A, kick: 'x:1', lead: RIFF, thirds: true, answer: JABS, vel: FULL },
    { name: 'Stops again', bars: 4, ...STOPS },
    { name: 'Last riff', bars: 8, ...BAND, kick: 'x:1', snare: fill(8), lead: RIFF, thirds: true, vel: FULL },
    { name: 'Last riff with guitar', bars: 8, ...BAND, kick: 'x:1', lead: RIFF, thirds: true, answer: JABS, vel: { ...FULL, answer: 1.15 } },
    { name: 'End', bars: 2, prog: 'E', lead: 'E4:.5 E4:.5 r:.5 G4:.25 G#4:.75 E4:.5 r:1 | r:4', thirds: true, comp: 'x:.5 r:2 x:.5 r:1 | r:4', bass: 'R:.5 R:.5 r:1.5 R:.5 r:1 | r:4', kick: 'x:2.5 x:1.5 | r:4', snare: 'x:2.5 x:1.5 | r:4', rub: 'x:1 x:1.5 x:1.5 | r:4', vel: MIX },
  ],
});
