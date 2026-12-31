// Numbers for how neighbourhoods change (sim/peopleChange.ts; docs/people-mock/CHANGE.md). Off unless
// main.ts turns it on, as it does since 1.3, so they stand apart from BALANCE like PEOPLE does. Times are in game years (24 real minutes at 1×).

export const PEOPLE_CHANGE = {
  /** Off: nothing here runs, nothing is saved, and people.ts behaves exactly as without it. */
  enabled: false,

  // The scene: how known a place's art scene is, 0 to sceneMax. It grows while artists are concentrated round a place.
  /** Artists round a place count from this many times their share of the whole city… */
  sceneFrom: 1.25,
  /** …and never from fewer than this share of the people round about (a town with hardly any artists has no scene). */
  sceneAtLeast: 0.1,
  /** …and make a full-strength scene this much (times their share, and at least sceneAtLeast) above that. */
  sceneSpan: 2.3,
  /** Neighbouring places' artists count this much each (a place's own count once). */
  sceneSpread: 0.25,
  /** Per year: how fast it grows at full strength, and how much of it fades. */
  sceneRise: 0.8,
  sceneFade: 0.3,
  sceneMax: 3,
  /** A city loaded without these numbers: a Hipster place where people live starts with this much scene (more and techies rush in),
   *  a Post-gentrified one this much done up. */
  seedScene: 0.3,
  seedDoneUp: 0.4,

  /** Artists like a new scene and go off a famous one: + artScene × scene − artFame × scene². */
  artScene: 2.5,
  artFame: 0.9,
  /** Techies like any scene: + tecScene × scene. */
  tecScene: 1.6,

  // Done up: how much nicer a place's homes have become, 0 to doneUpMax, read by the people as land value (a rank, 0 to 1).
  /** Per year, times how fast techies and the wealthy are arriving (share a year) and how far below the top the place is. */
  doneUpRate: 3.2,
  /** Per year: homes age. */
  doneUpFade: 0.2,
  doneUpMax: 0.8,

  /** Each place likes each group a little more or less than the next (± this), fixed by where it is: identical places don't move in step. */
  quirk: 0.15,

  // The feel. Hipster gains this much at a full scene round about; Post-gentrified needs this much done up round about to show in full.
  hipsterScene: 0.25,
  /** How far Hipster reads the people right round a place (1) rather than people.ts's wider circle (0). Post-gentrified always reads them. */
  hipsterTight: 0,
  gentrifiedDoneUp: 0.25,
};
