// Numbers for who lives where and what a place feels like (sim/people.ts; NEIGHBORHOODS_DESIGN.md). Debug-only for
// now, so they stand apart from BALANCE. Hand-made guesses that began as the PM's mock (docs/people-mock).

export const PEOPLE = {
  /** The city is looked at again this often, in game days (a day is 4 s at 1×)… */
  lookEveryDays: 5,
  /** …the work spread over ticks, this many pieces a tick (about 40 pieces, each a few ms at most on the largest map). */
  piecesPerTick: 3,
  /** Half of a move is done in this many days: 15 days = 1 real minute at 1×, so a change has settled in about 4. */
  halfLifeDays: 15,

  /** Home units (a home's level, 5 for a tower on a merged lot) a patch needs to have residents of its own. */
  minHomes: 3,
  /** Developed lots a patch needs to have a feel. */
  minLots: 3,
  /** How sharply a group sorts itself into the places it likes best (lower = sharper). */
  sharpness: 0.33,

  /** How much of a city each group is: `base`, plus what the city itself adds. What is left over is families. */
  supply: {
    /** A small town has few of the city groups: their extra fades in between these populations. */
    town: 15_000, city: 150_000,
    students: { base: 0.012, perUniversity: 16_000, most: 0.1 },   // people a university draws; `most`: never above base + this
    singles: { base: 0.05, city: 0.022, stations: 0.09 },   // `stations`: with every home near one
    artists: { base: 0.01, city: 0.055 },
    techies: { base: 0.02, city: 0.02, stations: 0.075 },
    wealthy: { base: 0.03, city: 0.05 },
    shopkeepers: { base: 0.04, city: 0.035 },
    /** Of the families, this share are working families; the rest are comfortable ones. */
    workingShare: 0.58,
  },

  /**
   * Places are ranked against the rest of the city (its cheapest home land to its priciest, and so on). In a city
   * where they hardly differ a rank means little, so it is flattened until the spread reaches this much:
   * land value (0–255), share of shops, tower lots, congestion (0–255), green tiles, shop towers nearby.
   */
  spread: { rent: 40, shops: 0.35, towers: 12, jam: 60, green: 30, core: 12 },

  /** A feel must score this to show; below it a place is everyday. */
  feelAt: 0.62,
  /** A place keeps its feel until another scores this much more (and everyday until a feel is this far over feelAt). */
  feelHold: 0.06,
} as const;
