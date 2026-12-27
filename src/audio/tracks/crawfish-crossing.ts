import { zydeco, type Chord, type PartSpec } from '../zydeco.ts';

// A swung zydeco two-step in G at 184 BPM. The chorus is a "da-da DUM" stutter that climbs with the chords.
// Plain, singing verses leave it room; a "holler" with the band stopping on beat 1 leads back to it. In the
// middle the guitar takes a break, then everything drops to rubboard and kick while accordion and guitar trade
// the stutter. Verse 2 moves up to C, which is also the holler's first chord, and the last choruses lift to A.

const G: Chord = { root: 'G2', notes: 'G3+B3+D4' }, C: Chord = { root: 'C2', notes: 'G3+C4+E4' }, D: Chord = { root: 'D2', notes: 'F#3+A3+D4' };

const HOOK = 'B4:.5 B4:.5 D5:1 B4:.5 A4:.5 G4:1 | E4:.5 G4:.5 A4:1 G4:2 | C5:.5 C5:.5 E5:1 C5:.5 A4:.5 G4:1 | B4:.5 D5:.5 E5:1 D5:2 |'
  + ' B4:.5 B4:.5 D5:1 B4:.5 A4:.5 G4:1 | E4:.5 G4:.5 A4:1 G4:2 | A4:.5 A4:.5 C5:1 A4:.5 F#4:.5 D4:1 | A4:.5 B4:.5 A4:1 G4:2';
const HOOK_CHORDS = 'G G C G G G D G';
/** The guitar's replies, inside the hook's held notes. */
const REPLIES = 'r:4 | r:2 D4:.5 E4:.5 G4:1 | r:4 | r:2 G4:.5 A4:.5 B4:1 | r:4 | r:2 D4:.5 E4:.5 G4:1 | r:4 | r:2 B4:.5 A4:.5 G4:1';

const VERSE = 'D4:1 G4:1 G4:1 A4:1 | B4:3 r:1 | C5:1 C5:1 B4:1 A4:1 | G4:3 r:1 | D4:1 G4:1 G4:1 A4:1 | B4:2 G4:2 | A4:1 A4:1 G4:1 E4:1 | D4:3 r:1 |'
  + ' D4:1 G4:1 G4:1 A4:1 | B4:3 r:1 | C5:1 C5:1 D5:1 E5:1 | D5:3 r:1 | E5:1 D5:1 B4:1 G4:1 | A4:1 B4:1 A4:2 | G4:3 r:1';
const VERSE_CHORDS = 'G G C G G G D D G G C G G D G G';
const VERSE_REPLIES = 'r:4 | r:2 G4:.5 A4:.5 B4:1 | r:4 | r:2 D4:.5 E4:.5 G4:1 | r:4 | r:4 | r:4 | r:2 F#4:.5 A4:.5 D5:1 |'
  + ' r:4 | r:2 G4:.5 A4:.5 B4:1 | r:4 | r:2 B4:.5 A4:.5 G4:1 | r:4 | r:4 | r:2 D4:.5 E4:.5 G4:1 | r:4';

const HOLLER = 'E5:.5 E5:.5 G5:1 E5:2 | D5:.5 D5:.5 E5:1 D5:2 | C5:.5 C5:.5 E5:1 C5:2 | B4:.5 B4:.5 D5:1 B4:2 |'
  + ' E5:.5 E5:.5 G5:1 E5:2 | D5:.5 D5:.5 E5:1 D5:2 | A4:1 B4:1 C5:1 C#5:1 | D5:3 r:1';
const HOLLER_CHORDS = 'C G C G C G D D';
const HOLLER_REPLIES = 'r:2 E4:.5 E4:.5 G4:1 | r:2 D4:.5 D4:.5 E4:1 | r:2 C4:.5 C4:.5 E4:1 | r:2 B3:.5 B3:.5 D4:1 |'
  + ' r:2 E4:.5 E4:.5 G4:1 | r:2 D4:.5 D4:.5 E4:1 | r:4 | r:2 F#4:.5 A4:.5 D5:1';

const BREAK = 'G4:.5 B4:.5 D5:.5 B4:.5 G4:.5 A4:.5 B4:1 | D5:.5 B4:.5 A4:.5 G4:.5 E4:1 D4:1 | C5:.5 E5:.5 G5:.5 E5:.5 C5:.5 D5:.5 E5:1 | D5:.5 B4:.5 A4:.5 B4:.5 D5:2 |'
  + ' G4:.5 B4:.5 D5:.5 B4:.5 G4:.5 A4:.5 B4:1 | D5:.5 B4:.5 A4:.5 G4:.5 E4:1 D4:1 | A4:.5 C5:.5 D5:.5 C5:.5 A4:.5 F#4:.5 D4:1 | E4:.5 G4:.5 A4:.5 B4:.5 G4:2';
/** Two beats of call, then the same two beats from the guitar. */
const CALLS = ['B4:.5 B4:.5 D5:1', 'B4:.5 A4:.5 G4:1', 'C5:.5 C5:.5 E5:1', 'B4:.5 A4:.5 G4:1'];
const CALL = CALLS.map(c => `${c} r:2`).join(' | '), ECHO = CALLS.map(c => `r:2 ${c}`).join(' | ');

const SCRAPE = 'x:.5@.6 x:.5@.35 x:.5 x:.5@.4';
const CHANK = 'r:1 x:.5 r:.5';
const TWO_STEP = 'R:1 r:1 F:1 r:1', WALK = 'R:1 T:1 F:1 S:1';
/** A backbeat for `bars` bars, the last one a snare fill. */
const withFill = (bars: number) => `${'r:1 x:1 r:1 x:1 '.repeat(bars - 1)}r:1 x:1 x:.5@.7 x:.5@.8 x:.5@.9 x:.5`;

const BAND: Partial<PartSpec> = { comp: CHANK, bass: TWO_STEP, kick: 'x:2', snare: 'r:1 x:1', rub: SCRAPE };
const DRIVE: Partial<PartSpec> = { ...BAND, bass: WALK, kick: 'x:1', tri: 'x:2' };
const DRIVE_VEL = { rub: 1.15, tri: 0.7 };
const STOPS: Partial<PartSpec> = { comp: 'x:.5 r:3.5', bass: 'R:1 r:3', kick: 'x:4', rub: SCRAPE };
const LIFT = 2; // the last choruses, G up to A

export const track = zydeco({
  song: 'Crawfish Crossing', bpm: 184, swing: 0.64, kit: { G, C, D },
  parts: [
    { name: 'Rubboard', bars: 2, rub: SCRAPE, vel: { rub: 1.25 } },
    { name: 'Band in', bars: 4, prog: 'G', ...BAND, lead: 'r:12 | r:2 D4:.5 E4:.5 G4:.5 A4:.5' },
    { name: 'Chorus 1', bars: 8, prog: HOOK_CHORDS, ...BAND, lead: HOOK },
    { name: 'Chorus 1 replies', bars: 8, prog: HOOK_CHORDS, ...BAND, snare: withFill(8), lead: HOOK, answer: REPLIES },
    { name: 'Verse 1', bars: 16, prog: VERSE_CHORDS, ...BAND, snare: withFill(16), lead: `${VERSE} | r:2 G4:.5 A4:.5 B4:.5 D5:.5`, vel: { lead: 0.9, comp: 0.85, rub: 0.85 } },
    { name: 'Holler 1', bars: 8, prog: HOLLER_CHORDS, ...STOPS, lead: HOLLER, vel: { comp: 1.4, rub: 0.8 } },
    { name: 'Chorus 2', bars: 8, prog: HOOK_CHORDS, ...DRIVE, snare: withFill(8), lead: HOOK, thirds: true, vel: DRIVE_VEL },
    { name: 'Guitar break', bars: 8, prog: HOOK_CHORDS, ...BAND, bass: WALK, answer: BREAK, vel: { answer: 1.35 } },
    // Breakdown: no chords or snare; the bass comes back for the second half.
    { name: 'Breakdown', bars: 4, lead: CALL, answer: ECHO, kick: 'x:1', rub: SCRAPE, vel: { lead: 0.85, answer: 1.2, kick: 0.85, rub: 1.3 } },
    { name: 'Breakdown bass', bars: 4, prog: 'G G C G', lead: CALL, answer: ECHO, bass: TWO_STEP, kick: 'x:1', rub: SCRAPE, vel: { lead: 0.9, answer: 1.2, rub: 1.25 } },
    // Four bars on G, the fifth of C (written on D and moved down), climbing into verse 2.
    { name: 'Climb', bars: 4, prog: 'D', key: -7, comp: CHANK, bass: 'D3:1', kick: 'x:1', rub: SCRAPE,
      lead: 'A4:.5 A4:.5 C5:1 A4:.5 A4:.5 C5:1 | B4:.5 B4:.5 D5:1 B4:.5 B4:.5 D5:1 | C5:.5 C5:.5 E5:1 C5:.5 C5:.5 E5:1 | D5:.5 D5:.5 F#5:1 D5:2',
      snare: 'r:8 | r:1 x:1@.6 r:1 x:1@.7 | x:.5@.5 x:.5@.55 x:.5@.65 x:.5@.7 x:.5@.8 x:.5@.85 x:.5@.95 x:.5' },
    { name: 'Verse 2', bars: 16, prog: VERSE_CHORDS, key: 5, ...BAND, snare: withFill(16), lead: `${VERSE} | r:4`, thirds: true, answer: VERSE_REPLIES, vel: { lead: 0.88, comp: 0.8 } },
    { name: 'Holler 2', bars: 8, prog: HOLLER_CHORDS, ...STOPS, lead: HOLLER, answer: HOLLER_REPLIES, vel: { comp: 1.4, rub: 0.85 } },
    { name: 'Lift', bars: 2, prog: 'D', key: LIFT, comp: CHANK, bass: 'R:1', kick: 'x:1', rub: SCRAPE,
      lead: 'A4:.5 A4:.5 C5:1 A4:.5 A4:.5 C5:1 | D5:2 D4:.5 E4:.5 G4:.5 A4:.5', snare: 'r:1 x:1 r:1 x:1 | x:.5@.6 x:.5@.65 x:.5@.7 x:.5@.75 x:.5@.8 x:.5@.85 x:.5@.95 x:.5' },
    { name: 'Chorus 3', bars: 8, prog: HOOK_CHORDS, key: LIFT, ...DRIVE, lead: HOOK, answer: REPLIES, vel: DRIVE_VEL },
    { name: 'Chorus 4', bars: 8, prog: HOOK_CHORDS, key: LIFT, ...DRIVE, snare: withFill(8), lead: HOOK, thirds: true, answer: REPLIES, vel: { ...DRIVE_VEL, answer: 1.1 } },
    // The last line three times, the middle one with the band stopping.
    { name: 'Tag', bars: 2, prog: 'D G', key: LIFT, ...DRIVE, lead: HOOK.split('|').slice(6).join('|'), thirds: true, vel: DRIVE_VEL },
    { name: 'Tag stops', bars: 2, prog: 'D G', key: LIFT, ...STOPS, lead: HOOK.split('|').slice(6).join('|'), vel: { comp: 1.4 } },
    { name: 'Tag again', bars: 2, prog: 'D G', key: LIFT, ...DRIVE, lead: HOOK.split('|').slice(6).join('|'), thirds: true, vel: DRIVE_VEL },
    { name: 'End', bars: 2, prog: 'G', key: LIFT, lead: 'D5:.5 B4:.5 A4:1 G4:1 r:1 | G4:1 r:3', thirds: true, comp: 'r:2 x:.5 r:1.5 | x:1 r:3', bass: 'r:2 R:1 r:1 | R:1 r:3', kick: 'r:2 x:2 | x:4', rub: 'x:.5 x:.5@.5 x:1 x:2 | x:4' },
  ],
});
