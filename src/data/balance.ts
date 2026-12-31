// All costs, tax rates, maintenance costs, and balance constants.
// No magic numbers in game code.

/** A kind of trip in the traffic system (sim/TrafficData.ts MARKET_DEFS). */
export type TrafficMarketKey = 'shopping' | 'jobs' | 'goods' | 'exports' | 'visitors' | 'leisure' | 'event' | 'students' | 'campus';

/**
 * What one building kind does in the traffic system (sim/buildingTraffic.ts).
 * Amounts are trips per tick for the whole building, shared evenly between
 * the streets and avenues that touch it. Anything left out is 0 (or 1 for a
 * multiplier): no effect.
 */
export interface BuildingTrafficRow {
  /** Trips it can take, per market: it is a destination (people working at a school, visitors to a landmark). */
  takes?: Partial<Record<TrafficMarketKey, number>>;
  /** Trips it puts on the road, per market: it is an origin (arrivals at an airport looking for shops or jobs). */
  sends?: Partial<Record<TrafficMarketKey, number>>;
  /** Money per trip it takes, per market, per tick (up to what it has room for). Trade, not tax. */
  incomePerTrip?: Partial<Record<TrafficMarketKey, number>>;
  /** City-wide growth demand multipliers while at least one of the kind stands with a road to it. */
  demandMult?: { R?: number; C?: number; I?: number };
}

/** What one leisure building kind is (BALANCE.leisure.kinds, sim/leisure.ts). */
export type CapstoneNeed = 'power' | 'water' | 'sewage' | 'police' | 'fire' | 'school' | 'hospital';

/** One capstone kind (BALANCE.capstones.kinds; sim/capstones.ts). */
export interface CapstoneRow {
  /** An old size of a capstone that grew: still works in a saved city, but is not offered, listed or placed (constants.ts currentKind). */
  retired?: boolean;
  need: CapstoneNeed;
  /** Footprint at rotation 0: tiles wide, tiles deep. */
  size: [number, number];
  /** Residents the city must have (or have had) before it can be built. */
  unlockPopulation: number;
  /** Extra cost a day for each resident it serves. */
  perResident: number;
  /** Utilities only: what it supplies. */
  output?: number;
}

/** One landmark kind (BALANCE.landmarks.kinds; sim/landmarks.ts). The fields are explained at the table. */
export interface LandmarkRow {
  id: string;
  zone: 'R' | 'C' | 'I';
  rung: string;
  size: [number, number];
  max: number;
  pcCost: number;
  landValue: { bonus: number; radius: number };
  capacity: { residents?: number; jobs?: number; shoppers?: number; visitors?: number };
  needs?: { water?: boolean; freewayAccessWithin?: number; harbor?: boolean; sparePower?: number; landValue?: number; services?: boolean };
  exportsMult?: number;
  ready: boolean;
  /** In the game for every player (not only under ?debug=true): see the table. */
  released?: boolean;
  /** Never placed by the player: something else turns into it (the athletes' village, sim/gamesVenues.ts). It is in no picker and never unlocks. */
  given?: boolean;
}

export interface LeisureRow {
  category: 'parks' | 'unique';
  unlockPopulation: number;
  pcCost: number;
  landValue: { bonus: number; radius: number };
  countsAsPark: boolean;
  /** Leisure trips a tick it can take (residents and tourists together). 0 or missing: it is not a destination yet. */
  capacity?: number;
  /** Its head start over other attractions, in street tiles of travel time: people go this much further for it. */
  appeal?: number;
  /** Tourists a tick it draws to the city while a road reaches it (the city's pull is the sum). */
  pull?: number;
  /** Money per leisure trip it takes, per tick. 0 or missing: free entry. */
  ticket?: number;
  /** Share of its arrivals that go on to the shops from its doors (free attractions: "they spend nearby"). */
  shopShare?: number;
}

export const BALANCE = {
  costs: {
    road: 10,
    bridgeMultiplier: 3,
    // Zoning is free in money (owner's decision after the PC play-test): the
    // cost of zoning is political, not financial. Set a price here and it is
    // charged per tile again.
    zoneR: 0,
    zoneC: 0,
    zoneI: 0,
    bulldoze: 5,
    // Landscaping (sim/landscaping.ts): per tree planted with the tree brush,
    // and per tree removed with the eraser. Balance Lab, owner 2026-11-19
    // (landscape suite): a tree beside level-3 homes repays 200 in about
    // 100–130 days; clearing costs what bulldozing does.
    tree: 200,
    treeClear: 5,
    // Per tile turned to water or to land with the water tools. Flooding a
    // building or zoned lot also costs `bulldoze` and its displacement PC.
    // 750 (landscape suite): a 20-tile canal is about 2 days of a 10k city's
    // surplus; filling a 10×10 block of water about a third of its month.
    water: 750,
  },
  // Placement cost and per-tick maintenance for every BUILDING_* kind.
  // Keyed by the numeric constant (1=power plant, 2=water tower, …, 8=park).
  buildings: {
    1: { cost: 2000, maintenance: 15  }, // BUILDING_POWER_PLANT
    2: { cost: 500,  maintenance: 6   }, // BUILDING_WATER_TOWER
    3: { cost: 1500, maintenance: 10  }, // BUILDING_SEWAGE_PLANT
    4: { cost: 1200, maintenance: 12  }, // BUILDING_POLICE
    5: { cost: 800,  maintenance: 10  }, // BUILDING_FIRE
    6: { cost: 1500, maintenance: 15  }, // BUILDING_SCHOOL
    7: { cost: 3000, maintenance: 25  }, // BUILDING_HOSPITAL
    8: { cost: 300,  maintenance: 4   }, // BUILDING_PARK
    // Large utilities. PLACEHOLDERS until the balance lab sets them: more
    // output per $ than the small ones (3×3: about 12× the output for 8× the
    // cost and upkeep; 2×2: about 5× for 3.5×). Outputs are under power /
    // water / sewage below.
    9:  { cost: 16000, maintenance: 120 }, // BUILDING_LARGE_POWER_PLANT (3×3)
    10: { cost: 1750,  maintenance: 21  }, // BUILDING_LARGE_WATER_PLANT (2×2)
    11: { cost: 5250,  maintenance: 35  }, // BUILDING_LARGE_SEWAGE_PLANT (2×2)
    // The seaport (a 4×3 yard plus a row of docks over open water). Placeholder
    // numbers until the lab tunes it: dear to build and dear to run.
    12: { cost: 200000, maintenance: 30 }, // BUILDING_SEAPORT_SMALL (4×3 yard): ports saved before the yard grew; the same numbers as 103
    103: { cost: 200000, maintenance: 30 }, // BUILDING_SEAPORT (6×4 yard). Bigger for looks only (owner 2026-12-15): trade is unchanged
    // The airport (12×5, one per city). Really expensive (owner, 2026-11-18;
    // Balance Lab): 10× the seaport, 220–320 days of a mature 10k city's
    // surplus; upkeep 1,200 a day. Its passengers pay it back in about 2 game
    // years (transit.buildings[13]).
    13: { cost: 2000000, maintenance: 150 }, // BUILDING_AIRPORT
    // Train stations (RAIL_DESIGN.md). Placeholders until the balance lab proposes them.
    // Stations: 27,500 / 20 (Balance Lab rail suite, owner 2026-11-19, after the station resize):
    // rail is gated by cost, so a starter line (two stations and 60 tiles, 79k) is a mid-game
    // buy, about twice a fresh city's bank at day 180. The smaller stations sell fewer rides,
    // so their upkeep came down from 25 (30,000 / 25 before).
    14: { cost: 27500, maintenance: 20 }, // BUILDING_STATION (straight, three platform tiles)
    15: { cost: 27500, maintenance: 20 }, // BUILDING_STATION_L (curved, 2×2)
    // The elevated station: 2× a ground station to build and to keep up (owner 2026-11-21, by the PM: between
    // the ground station at 1× and elevated track at 3× ground track). NOT measured: for the Balance Lab to check.
    33: { cost: 55000, maintenance: 40 }, // BUILDING_STATION_ELEVATED (three platform tiles overhead, nothing on the ground)
    // Rail phase 2 placeholders (RAIL_DESIGN.md, ENGINEER 3's starting numbers).
    16: { cost: 5000, maintenance: 5 },    // BUILDING_RAMP_ELEVATED (2×1) Owner-approved 2026-11-19.
    17: { cost: 15000, maintenance: 10 },  // BUILDING_RAMP_SUBWAY (2×1) Owner-approved 2026-11-19.
    18: { cost: 60000, maintenance: 40 },  // BUILDING_SUBWAY_STATION (2× a train station: the hole is the cost) Owner-approved 2026-11-19.
    38: { cost: 120000, maintenance: 60 }, // BUILDING_SUBWAY_CROSS (2× a subway station's price, 1.5× its upkeep; owner-approved 2026-12-07, RAIL_DESIGN.md "Cross station": at 60 a busy crossing at 30–40k pays its upkeep, a quiet one does not)
    // Freeway pieces (FREEWAY_DESIGN.md). PLACEHOLDERS for ENGINEER 3; no player can place one yet.
    34: { cost: 8000, maintenance: 8 },    // BUILDING_FREEWAY_RAMP (1×4)
    35: { cost: 20000, maintenance: 15 },  // BUILDING_FREEWAY_END (2×2; was the trumpet)
    // (36 was the freeway diamond: 25,000 and 20 upkeep. Removed 2026-12-05; persistence/freewayDiamond.ts.)
    // The cloverleaf's upkeep: 90 → 45 (owner 2026-12-05, ENGINEER 3): the upkeep per trip the diamond had (a piece since removed)
    // (20 for 720; 45 for 1,600). In the owner's freeway-test city its two cloverleaves carried 85 and 445 trips and
    // cost 1,440 a day of a −2.6k day; at 45 that is 720. The price stays: big and dear to build, by design.
    37: { cost: 150000, maintenance: 45 }, // BUILDING_FREEWAY_CLOVERLEAF (6×6)
    // Leisure (LEISURE_DESIGN.md). Parks are dear to run ("upkeep is high for all"; owner 2026-11-20:
    // they earn their keep in growth and land value, not cash). Parks that give park coverage (#447)
    // pay maintenance.serviceMult (0.75) on these, so they are set to land at 30 / 14 / 35 a tick; the
    // plaza is no service and pays its 15 in full. The museum: ENGINEER 3, leisure suite,
    // repays its cost in about 230–275 days.
    19: { cost: 6000,   maintenance: 40 },  // BUILDING_BIG_PARK (3×3): 30 a tick after the service ×0.75
    20: { cost: 8000,   maintenance: 47 },  // BUILDING_BEACH_PARK (3×2): 35 after ×0.75
    21: { cost: 4000,   maintenance: 15 },  // BUILDING_PLAZA (2×2)
    22: { cost: 250000, maintenance: 75 },  // BUILDING_MUSEUM (2×2, one per city)
    23: { cost: 400000, maintenance: 74 },  // BUILDING_STADIUM_SMALL (4×4 + plaza): the stadium of cities saved before it grew; the same numbers as 101
    104: { cost: 40000, maintenance: 60 },   // BUILDING_FAIRGROUND (6×6, one per city; the county fair): a big park's upkeep and a bit, no power or water
    101: { cost: 400000, maintenance: 74 }, // BUILDING_STADIUM (6×6 + plaza, one per city): stadium suite, tickets less upkeep about break-even to +400 a day. Bigger for looks only (owner 2026-12-15): seats, tickets and events are unchanged
    100: { cost: 1500,  maintenance: 0 },   // BUILDING_FARMSTEAD (2×2; sim/farmland.ts). PLACEHOLDER: a farmstead with four full cells earns about 45 a day
    24: { cost: 2500,   maintenance: 19 },  // BUILDING_MID_PARK (2×2): 14 after ×0.75
    25: { cost: 8000,   maintenance: 47 },  // BUILDING_LIDO (3×2), as the beach park until tuned: 35 after ×0.75
    110: { cost: 30000, maintenance: 40 },  // BUILDING_DRIVE_IN (3×3, one per city). PLACEHOLDER: five big parks to build, a big park's upkeep (30 a tick after the park service ×0.75)
    // Capstones (CAPSTONE_DESIGN.md, ENGINEER 3's model 2026-11-20): the airport's band to build. No fixed
    // upkeep: what one costs to run grows with the residents it serves (capstones.kinds[kind].perResident).
    26: { cost: 1000000, maintenance: 0 },  // BUILDING_SEWAGE_WORKS
    27: { cost: 1000000, maintenance: 0 },  // BUILDING_WATERWORKS
    28: { cost: 1250000, maintenance: 0 },  // BUILDING_FIRE_HQ
    29: { cost: 1500000, maintenance: 0 },  // BUILDING_POLICE_HQ
    30: { cost: 2000000, maintenance: 0 },  // BUILDING_GENERAL_HOSPITAL
    31: { cost: 2500000, maintenance: 0 },  // BUILDING_NUCLEAR_PLANT_SMALL (4×4): plants saved before it grew; the same numbers as 102
    102: { cost: 2500000, maintenance: 0 }, // BUILDING_NUCLEAR_PLANT (6×6). Bigger for looks only (owner 2026-12-15)
    32: { cost: 3000000, maintenance: 0 },  // BUILDING_UNIVERSITY
    // Landmarks (sim/landmarks.ts; `landmarks.kinds` below). ENGINEER 3 (2026-12-09, owner-approved): prices and
    // upkeep kept as they were. A 50k landmark is about a month of a 50k city's surplus and its upkeep ~2% of its
    // income; money is not the lever past ~40k (docs/LANDMARK_LAB.md).
    // The Herculean Games' venues (sim/gamesVenues.ts). PLACEHOLDERS for ENGINEER 3 to tune: with the bid, the Games
    // should cost about 30–45 days of a 100k city's gross income in all (EVENTS_DESIGN.md §3).
    105: { cost: 1500000, maintenance: 150 },  // BUILDING_AQUATICS (5×4)
    106: { cost: 1500000, maintenance: 150 },  // BUILDING_ARENA (4×4)
    107: { cost: 2500000, maintenance: 100 },  // BUILDING_VILLAGE (8×6), empty
    108: { cost: 0,       maintenance: 50 },   // BUILDING_VILLAGE_HOMES: never bought (the village becomes it); upkeep as the Garden Tower's
    109: { cost: 0,       maintenance: 0 },    // BUILDING_GAMES_MONUMENT (2×2): the prize, never bought, no upkeep (rule 9)
    39: { cost: 750000, maintenance: 50 },  // gardenTower
    40: { cost: 750000, maintenance: 50 },  // marketHall
    41: { cost: 900000, maintenance: 60 },  // officeTower
    42: { cost: 800000, maintenance: 60 },  // brewery
    43: { cost: 900000, maintenance: 60 },  // logisticsHub
    44: { cost: 1500000, maintenance: 100 },  // riversideLofts
    45: { cost: 1800000, maintenance: 120 },  // megaMall
    46: { cost: 1500000, maintenance: 100 },  // grandHotel
    47: { cost: 1800000, maintenance: 120 },  // researchPark
    48: { cost: 1600000, maintenance: 110 },  // filmStudio
    49: { cost: 3000000, maintenance: 200 },  // megastructure
    50: { cost: 3500000, maintenance: 220 },  // financialTower
    51: { cost: 3000000, maintenance: 200 },  // conventionCenter
    52: { cost: 3200000, maintenance: 220 },  // shipyard
    53: { cost: 3000000, maintenance: 200 },  // dataCenter
    54: { cost: 6000000, maintenance: 400 },  // arcology
    55: { cost: 5000000, maintenance: 350 },  // verticalGarden
    56: { cost: 4500000, maintenance: 300 },  // coopVillage
    57: { cost: 6000000, maintenance: 400 },  // worldTradeCenter
    58: { cost: 5000000, maintenance: 350 },  // departmentStore
    59: { cost: 5500000, maintenance: 380 },  // innovationCampus
  } as Record<number, { cost: number; maintenance: number }>,
  // ── Capstones (CAPSTONE_DESIGN.md, sim/capstones.ts) ─────────────────────────
  // Seven whole-city buildings, one of each per city. One row per kind:
  //   need              What it meets: a utility (power, water, sewage) or a service (police, fire, school, hospital).
  //   size              Footprint, tiles wide × deep at rotation 0. Read when the game starts: a change needs a
  //                     reload. The Fire Headquarters is its runway's length × 5 (owner 2026-11-21, at least 8×5);
  //                     the General Hospital 6×4 or 6×5 (the owner is choosing).
  //   unlockPopulation  Residents the city must have (or have had) before it can be built.
  //   perResident       What it costs a day for each resident it serves, on top of the normal running cost
  //                     (runningCost): about 1.5× what it replaces at every size. ENGINEER 3's starting rates.
  //   output            Utilities only: what it supplies. Far more than any city needs.
  // Build costs are in `buildings` above.
  //   closurePcShare    Bulldozing a service capstone charges the PC services rule for everyone left with no
  //                     service, but never more than this share of the city's PC cap (owner 2026-11-21).
  capstones: {
    closurePcShare: 0.5,
    kinds: {
      26: { need: 'sewage',   size: [4, 4], unlockPopulation: 10000, perResident: 0.155, output: 1000000 },  // Sewage Works
      27: { need: 'water',    size: [4, 4], unlockPopulation: 12500, perResident: 0.053, output: 1000000 },  // Waterworks (beside water)
      28: { need: 'fire',     size: [8, 5], unlockPopulation: 15000, perResident: 0.09 },                    // Fire Headquarters, with its runway
      29: { need: 'police',   size: [3, 3], unlockPopulation: 20000, perResident: 0.11 },                    // Police Headquarters (was 4×4: one saved at that size is cut down in place on load, persistence/mallResize.ts)
      30: { need: 'hospital', size: [6, 4], unlockPopulation: 25000, perResident: 0.07 },                    // General Hospital
      31: { need: 'power',    size: [4, 4], unlockPopulation: 30000, perResident: 0.20,  output: 1000000, retired: true },  // Nuclear Power Station at its old size: saved cities only
      102: { need: 'power',   size: [6, 6], unlockPopulation: 30000, perResident: 0.20,  output: 1000000 },  // Nuclear Power Station (6×6 since 2026-12-15; the same numbers)
      32: { need: 'school',   size: [8, 8], unlockPopulation: 40000, perResident: 0.07 },                    // University (0.06 → 0.07, ENGINEER 3 C3: the school's per-resident cost dilutes its premium; 1.11–1.27× → about 1.2–1.3×)
    } as Record<number, CapstoneRow>,
  },
  // ── Landmarks (LATE_GAME_DESIGN.md §1, sim/landmarks.ts) ─────────────────────
  // Unique buildings the player places, unlocked by the growth ladder. One row per kind (39 and up); the
  // price and upkeep are in `buildings` above.
  // ENGINEER 3, owner-approved 2026-12-09 (docs/LANDMARK_LAB.md). The Big City (50k) row is measured; the rest is a
  // first pass from the same rule, to measure as each row goes live:
  //   - homes ≈ 10% of the rung's population, big jobs ≈ 10–12%, clean industry ≈ 8%;
  //   - pcCost ≈ 15–20% of the PC cap at the rung (100 / 175 / 400 / 750), the co-op village half.
  // A homes landmark adds its residents at once; a jobs or shops landmark counts as zoned capacity (the land
  // it frees is the reward) and makes no pollution. The real PC price is often the site: clearing a built-up
  // block in the middle of a 56k city costs most of its cap in displacement. Price and upkeep are not the lever.
  // The logistics hub's freeway need is the owner's (freewayAccessWithin, engine's #797): not tuned here.
  //   id          Names its strings (buildings.<id>) and its tool.
  //   zone        'R' homes, 'C' shops, offices and visitors, 'I' industry: what its capacity counts as.
  //   rung        The growth ladder rung (growthLadder.rungs id) the city must have reached.
  //   size        Footprint, tiles wide × deep. Read when the game starts: a change needs a reload.
  //   max         How many a city may have (1 for all of them so far).
  //   pcCost      Political capital to build it.
  //   landValue   The lift to the land value around it: `bonus` on the tiles touching it, fading to nothing
  //               past `radius` tiles (as the leisure buildings').
  //   capacity    residents (it houses), jobs (it employs), shoppers (residents' shopping trips it can take),
  //               visitors (trips from outside the city it draws). Read by sim/landmarkCapacity.ts.
  //   needs       What the site or the city must have, each optional: water (water beside it),
  //               freewayAccessWithin (within this many tiles of a freeway ramp or freeway end whose freeway
  //               leads to an open freeway point at the map's edge: sim/landmarks.ts freewayAccessLack), harbor (a seaport in the
  //               city), sparePower (power supply minus demand at least this), landValue (the average land
  //               value under it at least this: "prime land"), services (power, water, sewage, police, fire,
  //               school and hospital cover all reach its site).
  //   exportsMult Multiplies the city's export trucks while it stands (the logistics hub).
  //   ready       false = a stub: listed, never unlocked. All 21 are ready (the rows past Big City since
  //               2026-12-09, to test under ?debug: their art is a placeholder block and docs/LANDMARK_LAB.md
  //               lists what to measure).
  //   released    true = in the game for every player: the Landmarks button, picker and tool. The rest are
  //               ?debug=true only (hidden from the picker, their tool not armed) until their art is done.
  //               Big City's five since 2026-12-12 (owner). The sim does not read it: a save with one keeps it.
  //   visitorsPerTrip  A landmark's `visitors` capacity ÷ this = the visitor trips a tick it can take.
  //   visitorIncome    Money per visitor trip it takes, per tick (trade, not tax), as the airport's passengers pay.
  landmarks: {
    // A station within leisure.event.walk.tiles of a landmark lets its workers, shoppers and visitors get off and walk
    // in to its gates, loading no street (TransitSystem "Walking in"; owner 2026-12-26: fill landmarks by train, not by
    // a pull on drivers, which jammed their districts). 1 = on, 0 = off. A landmark with no station near is unchanged.
    stationWalk: 1,
    // The riders' head start (TransitSystem._lmPrepare): people on a train count the platform beside a landmark as
    // up to `max` street tiles of travel nearer than it is (a train covers about 10 tiles of track in the time of
    // one street tile), so a line fills the landmark from far along it. Workers and shoppers only. The head start
    // is each landmark's own: each traffic pass it moves by `gain` × (how far the landmark is from `fill` full), at
    // most `step` either way, so it settles where the riders just fill it. max 0 = off (riders then come only if
    // the landmark is their nearest).
    // line: the head start backs off while the track at one of the landmark's platforms carries more than this
    // share of rail.capacity, so it never jams the line it relies on. A second station on another line brings more.
    // getOff: where the head start is held back, riders already passing the landmark's station still count the walk
    // in as this much shorter and get off there rather than ride on (no new riders, so no more load on the line).
    stationHeadStart: { max: 15, gain: 0.5, step: 0.5, fill: 0.95, line: 0.95, getOff: 15 },
    visitorsPerTrip: 10,
    visitorIncome: 2,
    kinds: {
      // Big City (50k), measured: all five together on two 56k cities, +4,700–5,000 residents in 120 days.
      39: { id: 'gardenTower', zone: 'R', rung: 'bigCity', size: [3, 3], max: 1, pcCost: 100, landValue: { bonus: 18, radius: 8 }, capacity: { residents: 5000 }, needs: { services: true }, ready: true, released: true },
      40: { id: 'marketHall', zone: 'C', rung: 'bigCity', size: [4, 3], max: 1, pcCost: 100, landValue: { bonus: 14, radius: 8 }, capacity: { shoppers: 5000, visitors: 1500 }, ready: true, released: true },
      41: { id: 'officeTower', zone: 'C', rung: 'bigCity', size: [2, 2], max: 1, pcCost: 100, landValue: { bonus: 28, radius: 12 }, capacity: { jobs: 6000 }, ready: true, released: true },
      42: { id: 'brewery', zone: 'I', rung: 'bigCity', size: [5, 4], max: 1, pcCost: 100, landValue: { bonus: 0, radius: 0 }, capacity: { jobs: 4000 }, ready: true, released: true },
      43: { id: 'logisticsHub', zone: 'I', rung: 'bigCity', size: [6, 4], max: 1, pcCost: 100, landValue: { bonus: 0, radius: 0 }, capacity: { jobs: 2500 }, needs: { freewayAccessWithin: 8 }, exportsMult: 1.5, ready: true, released: true },
      // The neighborhood an athletes' village becomes when the Games end (sim/gamesVenues.ts openVillage): a set
      // 5,000 residents, as the Garden Tower's. Any number may stand (one from each Games). PLACEHOLDER lift.
      108: { id: 'villageHomes', zone: 'R', rung: 'metropolis', size: [8, 6], max: 99, pcCost: 0, landValue: { bonus: 12, radius: 6 }, capacity: { residents: 5000 }, ready: true, given: true },
      // Metropolis (100k), first pass.
      44: { id: 'riversideLofts', zone: 'R', rung: 'metropolis', size: [4, 2], max: 1, pcCost: 175, landValue: { bonus: 22, radius: 8 }, capacity: { residents: 10000 }, needs: { water: true }, ready: true, released: true },
      45: { id: 'megaMall', zone: 'C', rung: 'metropolis', size: [5, 4], max: 1, pcCost: 175, landValue: { bonus: 12, radius: 10 }, capacity: { shoppers: 8000, visitors: 3000 }, ready: true, released: true },   // 12,000 / 4,000 jammed its site at 100k (owner 2026-12-09)
      46: { id: 'grandHotel', zone: 'C', rung: 'metropolis', size: [3, 3], max: 1, pcCost: 175, landValue: { bonus: 20, radius: 8 }, capacity: { jobs: 3000, visitors: 4000 }, ready: true, released: true },
      47: { id: 'researchPark', zone: 'I', rung: 'metropolis', size: [6, 5], max: 1, pcCost: 175, landValue: { bonus: 10, radius: 8 }, capacity: { jobs: 8000 }, needs: { services: true }, ready: true, released: true },
      48: { id: 'filmStudio', zone: 'I', rung: 'metropolis', size: [6, 4], max: 1, pcCost: 175, landValue: { bonus: 8, radius: 8 }, capacity: { jobs: 6000, visitors: 2000 }, ready: true, released: true },
      // Megacity (250k), first pass. The data center's sparePower (units of stats.powerSupply): a 250k city keeps
      // ~11,000–19,000 spare as it grows, so 20,000 asks for a big new plant (owner 2026-12-09; 5,000 was always met).
      49: { id: 'megastructure', zone: 'R', rung: 'megacity', size: [5, 4], max: 1, pcCost: 400, landValue: { bonus: 10, radius: 8 }, capacity: { residents: 25000 }, ready: true },
      50: { id: 'financialTower', zone: 'C', rung: 'megacity', size: [3, 3], max: 1, pcCost: 400, landValue: { bonus: 32, radius: 14 }, capacity: { jobs: 25000 }, ready: true },
      51: { id: 'conventionCenter', zone: 'C', rung: 'megacity', size: [6, 5], max: 1, pcCost: 400, landValue: { bonus: 14, radius: 10 }, capacity: { jobs: 4000, visitors: 12000 }, ready: true },
      52: { id: 'shipyard', zone: 'I', rung: 'megacity', size: [7, 5], max: 1, pcCost: 400, landValue: { bonus: 0, radius: 0 }, capacity: { jobs: 20000 }, needs: { water: true, harbor: true }, exportsMult: 1.25, ready: true },
      53: { id: 'dataCenter', zone: 'I', rung: 'megacity', size: [5, 4], max: 1, pcCost: 400, landValue: { bonus: 0, radius: 0 }, capacity: { jobs: 5000 }, needs: { sparePower: 20000 }, ready: true },
      // World City (500k), first pass. The arcology's landValue: no built 6×6 site averages more than ~95–104 at
      // 100k–1M (p99 ~80), so 150 could never be met; 85 is about the top 1% of sites in a 500k city (owner 2026-12-09).
      54: { id: 'arcology', zone: 'R', rung: 'worldCity', size: [6, 6], max: 1, pcCost: 750, landValue: { bonus: 24, radius: 12 }, capacity: { residents: 50000 }, needs: { landValue: 85, services: true }, ready: true },
      55: { id: 'verticalGarden', zone: 'R', rung: 'worldCity', size: [4, 4], max: 1, pcCost: 750, landValue: { bonus: 26, radius: 12 }, capacity: { residents: 30000 }, ready: true },
      56: { id: 'coopVillage', zone: 'R', rung: 'worldCity', size: [7, 6], max: 1, pcCost: 375, landValue: { bonus: 16, radius: 10 }, capacity: { residents: 20000 }, ready: true },
      57: { id: 'worldTradeCenter', zone: 'C', rung: 'worldCity', size: [4, 4], max: 1, pcCost: 750, landValue: { bonus: 36, radius: 16 }, capacity: { jobs: 50000 }, ready: true },
      58: { id: 'departmentStore', zone: 'C', rung: 'worldCity', size: [4, 3], max: 1, pcCost: 750, landValue: { bonus: 22, radius: 12 }, capacity: { shoppers: 30000, visitors: 8000 }, ready: true },
      59: { id: 'innovationCampus', zone: 'I', rung: 'worldCity', size: [8, 6], max: 1, pcCost: 750, landValue: { bonus: 14, radius: 10 }, capacity: { jobs: 40000 }, needs: { services: true }, ready: true },
    } as Record<number, LandmarkRow>,
  },
  // ── Outside connections (CONNECTIONS_DESIGN.md, sim/connections.ts) ─────────
  // The fixed points on the map's edges where a highway or a rail line joins the region.
  //   minSize    Maps smaller than this (the shorter side, in tiles) get no points.
  //   counts     Points by map size: the first row whose `upTo` is at least the shorter side
  //              (the last row for anything bigger). Owner 2026-11-20: small 2+2, medium 3+3,
  //              large 4+4, the tutorial 1 highway.
  //   minGap     No two points nearer than this share of the shorter side.
  //   cornerGap  No generated point nearer a corner than this share of the shorter side.
  //   inland     A generated point needs dry land this many tiles in from the edge (its own tile included).
  connections: {
    minSize: 48,
    counts: [
      { upTo: 64,  highway: 1, rail: 0 },
      { upTo: 128, highway: 2, rail: 2 },
      { upTo: 256, highway: 3, rail: 3 },
      { upTo: 512, highway: 4, rail: 4 },
    ] as { upTo: number; highway: number; rail: number }[],
    minGap: 0.2,
    cornerGap: 0.12,
    inland: 4,
    // What a joined highway point carries, per tick (sim/connectionTraffic.ts). Owner 2026-11-20;
    // PLACEHOLDERS for the Balance Lab. It all enters and leaves on the point's one highway tile (200 a tick).
    //   visitors      Tourists it can bring in (the airport brings 60): a gateway like the airport.
    //   exportTrucks  Export trucks it can take (a seaport takes 15), each earning port.exportIncomePerTrip.
    //   residentsOut  Residents travelling out it can take (the visitors market; the airport takes 100). They pay nothing.
    //   shopPull      Day-trippers (owner 2026-11-20): shoppers from the next town a tick for each developed
    //                 commerce level in the city. They come by highway only, enter as shopping trips at the
    //                 point's tile, and fill what room the highways' `visitors` have left after the tourists.
    //                 0 = none. At 0.02 a city with 1,500 commerce levels fills one highway.
    // ENGINEER 3, connections suite (owner 2026-11-21): inbound-heavy, so a second point splits the load. Residents
    // going out want far more room than points have (100–200 a tick stranded at 20–30k), so each joined point
    // runs full outbound either way; what splits is what comes in. One point onto an avenue jams it at peak
    // (1.02–1.33 at 20–30k), two don't (0.61–0.98). Export trucks are limited at the points (TrafficData).
    highway: { visitors: 70, exportTrucks: 10, residentsOut: 15, shopPull: 0.07 },
    // Visitor spending (owner 2026-12-05, ENGINEER 3): money a tick for each shopper from outside, the highway's
    // and rail's day-trippers and the freeway's regional shoppers (sim/connectionTraffic.ts visitorSpendingIncome).
    // Not tax, so the tax level does not scale it, like fares and export trucks (a truck earns port.exportIncomePerTrip,
    // 8). A 20k city's highway day-trippers (about 70 a tick) earn about 540 a day; a small town's few shops draw few.
    // 0 = off.
    visitorSpend: 1,
    // What a joined FREEWAY point carries, per tick (FREEWAY_DESIGN.md §8, phase 7a; sim/connectionTraffic.ts).
    // PLACEHOLDERS for ENGINEER 3: 3× a highway point, as the design says. Day-trippers use highway.shopPull.
    // `shopPull` (owner 2026-12-05, ENGINEER 3's proposal A): each open freeway point ALSO brings regional shoppers,
    // this many a tick for each developed commerce level, on top of the city's day-trippers and up to the room
    // the point has left (sim/connectionTraffic.ts regionalShoppers). Without it the day-trippers are one pool
    // shared between the points, so opening a freeway point added none. ENGINEER 3 (2026-12-05, medium 20k cities,
    // a spur to the 20k point): at 0.07 (the local pull) the point brings 2× the shoppers it did (58–154 a tick
    // against 29–77); at 0.14 (3×) they fill the landing road, so commuters (who skip a full entry) stop and
    // export trucks can drop (19 → 2 a tick in one city).
    // `points`: how many a NEW map gets, by its smaller side (owner, 2026-12-04: 128 → 1, 256 → 2, 512 → 4).
    // `unlockAt`: the population each opens at, in the order they are chosen; the same on every map, so a small
    // map has the 20k one only. A point is on the map from day one, shown locked (sim/connections.ts).
    freeway: {
      visitors: 210, exportTrucks: 30, residentsOut: 45, shopPull: 0.07,
      // Maps under `minSize` get none (they cannot reach 20k).
      minSize: 128,
      points: [{ upTo: 128, count: 1 }, { upTo: 256, count: 2 }, { upTo: 512, count: 4 }] as { upTo: number; count: number }[],
      unlockAt: [20000, 40000, 80000, 120000],
      // The first point's distance from the highway point, in tiles (owner 2026-12-05, ENGINEER 3 proposal B):
      // the city grows from the highway point, so a 20k city's spur is 40–60 tiles, not 100+.
      firstNear: [40, 60] as [number, number],
    },
    // What a joined rail point carries, per tick (sim/connectionRail.ts). Owner 2026-11-20: 3× a highway;
    // PLACEHOLDER. Visitors in only: tourists, and day-trippers at highway.shopPull, who ride in from the
    // point's track and get off at whichever station suits them. They pay no fare. No freight, and
    // residents do not ride out (rail out is after v1).
    rail: { visitors: 200 }, // owner 2026-11-21: about 3× a highway. new_city2: 122 in (pull and shops are the limit), track 0.49
    // Commuters (sim/commuters.ts; CONNECTIONS_DESIGN Q2 option B, owner 2026-11-30, ENGINEER 3's recipe):
    //   perEntry      Commuters a tick driving in at each open road entry point, filling jobs the city's own
    //                 workers leave empty (no more than that empty room). 0 = none.
    //   workerWeight  Workers each commuter counts as in the growth formula (counted outsiders never outnumber
    //                 the local workers). At 1–3 growth barely moved (±2%, lab model 2026-11-29); 8 is the pick.
    //   entryLoadMax  Commuters skip an entry already this loaded, and never push its road in over it themselves.
    //   rail          (Option C.) Commuters a tick riding in at each open rail point, in the room its `rail.visitors`
    //                 leave after tourists and day-trippers. They go before the road ones. 0 = none.
    //   perFreeway    Commuters a tick driving in at each open, joined freeway point (3× a highway point, as its
    //                 other numbers). They start on the freeway and go after rail, before the highway points.
    commuters: { perEntry: 30, workerWeight: 8, entryLoadMax: 1.0, rail: 100, perFreeway: 90 },

  },
  // ── Leisure and tourism (LEISURE_DESIGN.md, sim/leisure.ts) ──────────────────
  // One row per leisure building kind. ALL PLACEHOLDERS until the Balance Lab sets them.
  //   category          'parks' (Parks and leisure: repeatable) or 'unique' (Unique buildings: one per city).
  //   unlockPopulation  Residents the city must have (or have had) before it can be built. 0 = from the start.
  //   pcCost            Political capital it costs to build ("big projects cost PC"). 0 = none.
  //   landValue         Raises land value by `bonus` on the tiles touching it, falling in a straight line
  //                     to nothing just past `radius` tiles from its nearest tile. bonus 0 = no effect.
  //   countsAsPark      Counts as a park for the 2×2 lots' prime-spot rule (BALANCE.lots.parkRadius).
  leisure: {
    kinds: {
      8:  { category: 'parks',  unlockPopulation: 0,     pcCost: 0,   landValue: { bonus: 10, radius: 3 }, countsAsPark: true,  capacity: 4,   appeal: 5,  pull: 0,  ticket: 0, shopShare: 0   }, // the park: a little leisure (owner 2026-11-20); a small lift round it (owner 2026-12-13: before, only its coverage, which every covered tile has)
      19: { category: 'parks',  unlockPopulation: 0,     pcCost: 0,   landValue: { bonus: 30, radius: 5 }, countsAsPark: true,  capacity: 30,  appeal: 20, pull: 4,  ticket: 0, shopShare: 0.5 }, // big park
      20: { category: 'parks',  unlockPopulation: 0,     pcCost: 0,   landValue: { bonus: 20, radius: 5 }, countsAsPark: true,  capacity: 40,  appeal: 35, pull: 10, ticket: 0, shopShare: 0.5 }, // beach park
      21: { category: 'parks',  unlockPopulation: 0,     pcCost: 0,   landValue: { bonus: 40, radius: 4 }, countsAsPark: false, capacity: 20,  appeal: 15, pull: 6,  ticket: 0, shopShare: 0.5 }, // plaza / monument: the biggest lift
      22: { category: 'unique', unlockPopulation: 2000,  pcCost: 100, landValue: { bonus: 15, radius: 4 }, countsAsPark: false, capacity: 60,  appeal: 50, pull: 20, ticket: 3.5, shopShare: 0 }, // museum
      23: { category: 'unique', unlockPopulation: 10000, pcCost: 200, landValue: { bonus: 5,  radius: 3 }, countsAsPark: false }, // stadium: only a little; it is a destination on event days only (part 4)
      104: { category: 'unique', unlockPopulation: 20000, pcCost: 0,   landValue: { bonus: 30, radius: 5 }, countsAsPark: true }, // the fairground: a park between fairs (sim/countyFair.ts), no everyday visitors
      101: { category: 'unique', unlockPopulation: 10000, pcCost: 200, landValue: { bonus: 5,  radius: 3 }, countsAsPark: false }, // stadium, 6×6 (23 is the 4×4 one of older saves: the same row)
      // The Herculean Games' venues (sim/gamesVenues.ts). PLACEHOLDERS for ENGINEER 3. No unlock here: until the Games
      // ship they are placed under ?debug=true only (the toolbar), and then by the bid. The pool and the arena take
      // visitors from the day they are built; the empty village and the monument are not destinations.
      105: { category: 'unique', unlockPopulation: 0, pcCost: 0, landValue: { bonus: 15, radius: 5 }, countsAsPark: false, capacity: 80, appeal: 45, pull: 15, ticket: 2, shopShare: 0 },   // aquatics center: a big public pool
      106: { category: 'unique', unlockPopulation: 0, pcCost: 0, landValue: { bonus: 15, radius: 5 }, countsAsPark: false, capacity: 80, appeal: 50, pull: 20, ticket: 3, shopShare: 0 },   // arena
      107: { category: 'unique', unlockPopulation: 0, pcCost: 0, landValue: { bonus: 0,  radius: 0 }, countsAsPark: false },   // athletes' village, empty
      109: { category: 'unique', unlockPopulation: 0, pcCost: 0, landValue: { bonus: 0, radius: 0 }, countsAsPark: false },   // the Games' monument: its lift is by medal (games.monumentLift)
      // The drive-in theater (owner 2026-12-29). PLACEHOLDER numbers: between the big park and the museum, a small ticket.
      // A real park to the homes round it (owner 2026-12-29): park coverage with the big park's reach (service.coverageRange),
      // and a park for the 2×2 lots' prime spot. Its lift is the 2×2 park's amount over the big park's radius.
      110: { category: 'unique', unlockPopulation: 5000, pcCost: 0, landValue: { bonus: 20, radius: 5 }, countsAsPark: true, capacity: 30, appeal: 30, pull: 6, ticket: 1, shopShare: 0 },
      24: { category: 'parks',  unlockPopulation: 0,     pcCost: 0,   landValue: { bonus: 20, radius: 4 }, countsAsPark: true,  capacity: 14,  appeal: 12, pull: 2,  ticket: 0, shopShare: 0.5 }, // 2×2 park
      25: { category: 'parks',  unlockPopulation: 0,     pcCost: 0,   landValue: { bonus: 20, radius: 5 }, countsAsPark: true,  capacity: 40,  appeal: 35, pull: 10, ticket: 0, shopShare: 0.5 }, // lido (as the beach park until tuned)
    } as Record<number, LeisureRow>,
    // Leisure trips a home sends per level, per tick (the `leisure` traffic market). Residents go
    // less often than they shop (transit.tripsRtoC is 0.33). The market runs only while an
    // attraction with a capacity stands on a road. PLACEHOLDER.
    tripsPerLevel: 0.04,
    // The furthest anyone travels for leisure: travel time in street tiles (like transit.commuteMax,
    // which is 48), counted AFTER the attraction's head start: the best attraction is reached from
    // `reach` tiles away, one with 30 less appeal from 30 tiles nearer. Tourists and residents
    // share it. PLACEHOLDER.
    reach: 96,
    // Gateways: tourists a tick each building of the kind can bring in while a road reaches it.
    // Tourists = the city's pull (the sum of its attractions' `pull`), capped by the gateways'
    // total. Only the airport for now (border connections later). PLACEHOLDER.
    gateways: { 13: 60 } as Record<number, number>,
    // Homes need leisure to keep growing (owner 2026-11-20): a home growing to `fromLevel` or
    // beyond (to level 3, and four homes merging into a 2×2 tower) that no park covers (park
    // coverage, service.coverageRange of each park kind; owner 2026-11-20, not the leisure
    // market's reach) has its chance multiplied by `growthMult`. Lower levels are not affected.
    // growthMult 1 = off. Slows, does not stop, so cities built before leisure do not freeze.
    need: { fromLevel: 3, growthMult: 0.5 } as { fromLevel: number; growthMult: number },
    // Stadium events (sim/eventDays.ts): timed, not tied to the calendar. Times are sim ticks
    // (500 ms each at 1× speed: 120 ticks = 1 minute). Gaps 12–30 min at 1× (owner 2026-11-20:
    // "a bit more infrequent"). Toned down (owner 2026-11-20: the avenue fixes made cities ugly):
    // ENGINEER 3, stadium suite. A third of #444's crowd (fansPerLevel 0.27, 500 seats): on 15k+ cities
    // 1–2× more fans than seats. Only the crowd's own jam counts (jam.eventShare 1: the crowd alone fills
    // the street), no level drops (dropAfter 0), a jam costs about 0–2% of the PC cap an event, a smooth
    // event earns 5% of it back (up to the cap); tickets less upkeep +5 to +380 a day on the saved cities.
    //   duration           Length of an event (600 = 5 min at 1×).
    //   ramp, drain        Ticks at the start over which the crowd grows from nothing, and at the
    //                      end over which it drains (120 each = 1 min; the 3 min between is the peak).
    //   gapMin, gapMax     Ticks from the end of one event to the start of the next, drawn from the
    //                      city's seed with short gaps likelier (840–2400 = 7–20 min, middle draw ≈ 10).
    //   firstGap           Ticks from building the stadium to its first event.
    //   seats              Fans a tick the venue takes. 0 = no events.
    //   fansPerLevel       Fans each home level sends at the peak (shopping is transit.tripsRtoC, 0.33).
    //   touristFans        Fans arriving at the gateways at the peak, capped by what the gateways bring.
    //   ticket             Money per fan in the seats, per tick of the event.
    //   reach              Travel time (street tiles) beyond which fans do not come; jams make roads longer.
    //   jam                A home is stuck when a road beside it is at `load` × capacity or more and the
    //                      crowd alone is `eventShare` × capacity or more of that.
    //   pcPerStuckResident Political capital a resident costs if stuck for the whole event; charged
    //                      pass by pass while they are stuck, so fixing the jam mid-event stops it.
    //   stuckShare         Share of the event's traffic passes a home must be stuck for it to count
    //                      as a bad event for that home.
    //   dropAfter          Bad events (net of good ones) after which a home loses a level. 0 = never.
    //   smooth             An event where the fans in the seats are at least `minFill` of those who
    //                      wanted to come (up to the seats) and the residents stuck are at most
    //                      `maxStuckShare` of the population earns `pcShare` of the PC cap (up to the cap).
    event: {
      kind: 101, duration: 600, ramp: 120, drain: 120, gapMin: 1440, gapMax: 3600, firstGap: 600,
      seats: 500, fansPerLevel: 0.27, touristFans: 40, ticket: 1, reach: 120,
      jam: { load: 1, eventShare: 1, landValueOverflow: 0.25 }, pcPerStuckResident: 0.01, stuckShare: 0.25, dropAfter: 0,
      smooth: { minFill: 0.75, maxStuckShare: 0.06, pcShare: 0.05 },
      // Stations pay back (owner 2026-12-24, ENG3's stadium lab options B and C). Only fans with a seat set out
      // (the market is limited, TrafficData). The seats grow with the city: `seats`, or seatsPerResident ×
      // the population if that is more (500 up to 40,000 residents). Fans who get off at a station within
      // walk.tiles of the stadium walk in to its nearest walk.gates road gates (walk.timePerTile a tile on top
      // of the time to leave the train) and load no street; each pays railFare a tick on top of the ordinary
      // fare, Free Transit or not, for at most as many fans as the seats above `seats`.
      walk: { tiles: 6, timePerTile: 1, gates: 3 }, seatsPerResident: 0.0125, railFare: 2.5,
    } as { kind: number; duration: number; ramp: number; drain: number; gapMin: number; gapMax: number; firstGap: number;
      seats: number; fansPerLevel: number; touristFans: number; ticket: number; reach: number;
      jam: { load: number; eventShare: number; landValueOverflow: number }; pcPerStuckResident: number; stuckShare: number; dropAfter: number;
      smooth: { minFill: number; maxStuckShare: number; pcShare: number };
      walk: { tiles: number; timePerTile: number; gates: number }; seatsPerResident: number; railFare: number },
  },
  tax: {
    // Per developed level per sim tick.
    zoneR: 0.65,
    zoneC: 1.0,
    zoneI: 1.25,
    // Industry does not care about desirability: its tax uses this fixed
    // multiplier instead of landValue/128. (Industrial tiles pollute themselves
    // down to ~0 land value, which made them pay almost no tax.)
    industryLandValueMult: 0.6,
    // Homes and shops pay land-value-scaled tax: floor + (1 − floor) × lv/128.
    // 0 = plain lv/128. A floor stops homes on cheap land paying almost nothing.
    // 0.25 since the owner's economy decision of 2026-11-17 (the "Tight" preset).
    landValueFloor: 0.25,
    // The city's tax level (sim/tax.ts): one percentage the player sets, in
    // world.budget.taxLevel. Tax income is multiplied by level ÷ neutral, and
    // satisfaction gains satisfactionPerPoint for every point below neutral
    // (loses it for every point above). Growth demand in every zone is
    // multiplied by (neutral ÷ level) ^ demandStrength: 1 = the same rule as
    // the per-zone rates, 0 = no effect. At neutral nothing changes.
    // Tax exodus: for each point above neutral, every developed home has an
    // exodusPerPoint chance per growth pass (growth.tickInterval ticks) of
    // losing one level, down to an empty lot. 0 = off. 1e-4 (Balance Lab, owner
    // 2026-11-18): about 3.5% fewer residents after 150 days at 20 on a mature city.
    // 7e-5 since homes level up slower (owner 2026-11-19): a home that drops a
    // level takes longer to climb back, so the same exodus emptied more homes.
    // demandStrengthAbove: the strength used above neutral only (owner 2026-11-27):
    // 1.5, so level 15 multiplies demand by 0.54 (0.67 at 1) and 20 by 0.35. At 1
    // a growing town at 15 grew only 9–10% slower for 1.5× the tax; neutral and
    // below are unchanged. exodusPerPoint 4e-5 with it (7e-5 before): the stronger
    // penalty also slows a mature city's regrowth. At 7e-5 two saves lost more than 8%,
    // and at 5e-5 one still did; at 4e-5 every save loses 4.9–7.7% (tax.high 2–8%).
    // feltDays (owner 2026-11-29: "that's a quarter"): growth (demand and the exodus) follows the felt tax,
    // the mean of the level sampled once a day over the last feltDays days, not the level itself. Income
    // and satisfaction follow the level at once. One-sided (owner 2026-11-29): a rise is felt at once, a cut eases over feltDays. 90 game days is 6 real minutes at 1×, 2 at 3×.
    level: { min: 0, max: 20, neutral: 10, step: 1, satisfactionPerPoint: 0.01, demandStrength: 1, demandStrengthAbove: 1.5, exodusPerPoint: 0.00004, feltDays: 90 },
  },
  maintenance: {
    road: 0.04,
    // Multiplies the upkeep of service buildings (police, fire, school, hospital, park),
    // so the per-building figures in `buildings` are before this. 0.75 since the
    // owner's economy decision of 2026-11-17 (the "Tight" preset); it was 1.
    serviceMult: 0.75,
  },
  power: {
    plantOutput: 350,    // supply per plant
    largePlantOutput: 4200, // supply per large (3×3) plant. Placeholder: 12 small plants.
    perDevLevel: 2,      // demand per developed level
    propagationRange: 1, // tiles off road that receive power
  },
  water: {
    towerOutput: 250,    // supply per tower (zones it can serve)
    largePlantOutput: 1250, // supply per large (2×2) plant. Placeholder: 5 towers.
    perDevLevel: 1,      // demand per developed level
    propagationRange: 1, // tiles off road that receive water
  },
  sewage: {
    plantOutput: 300,    // capacity per plant (dev-level units)
    largePlantOutput: 1500, // capacity per large (2×2) plant. Placeholder: 5 small plants.
    perDevLevel: 2,      // demand per developed level (high-density zones produce more)
    propagationRange: 1, // tiles off road that receive sewage coverage
  },
  service: {
    // Reach in road steps along streets and avenues, per building kind
    // (4 police, 5 fire, 6 school, 7 hospital, 8 park, and the bigger parks: 24 the 2×2, 19 big, 20 beach, 25 lido, 110 the drive-in theater: every park kind counts as park coverage; bigger reaches further). Police, fire and
    // parks are served by reach alone. Schools and hospitals reach far and
    // are limited by capacity instead (owner's services numbers, 2026-11-17;
    // they were 8 and 8). A hospital keeps a real reach so it cannot be
    // hidden away in an industrial district.
    // Park ranges (ENG2 #447, kept by ENGINEER 3 2026-11-20 against the leisure need, which follows park
    // coverage): cities built with parks have 17–26% of homes lacking leisure, the park-poor gen-s1 45%.
    coverageRange: { 4: 15, 5: 15, 6: 20, 7: 30, 8: 6, 24: 9, 19: 12, 20: 12, 25: 12, 110: 12 } as Record<number, number>,
    // Residents one building can serve, by building kind (6 school, 7
    // hospital): a home is covered only if a building in reach has room for
    // it (sim/serviceCapacity.ts). 0 or missing = no limit, reach alone
    // decides. So schools and hospitals scale with population: you add one
    // when the existing ones are full, not when the city sprawls.
    // Police (4) and fire (5) too since the pacing change (owner, 2026-11-20): a growing
    // district needs another station, not just one in reach.
    capacity: { 4: 3000, 5: 4000, 6: 4000, 7: 8000 } as Record<number, number>,
    // Police, fire, school and hospital coverage crosses freeways, on and off at ramps, freeway ends and
    // cloverleafs (sim/serviceWalk.ts): this many deck tiles count as one road step of reach [1–8]. Parks do not cross.
    freewayTilesPerStep: 4,
  },
  // Running costs that grow with the city (sim/runningCost.ts; owner, 2026-11-20, pacing
  // option A): on top of each building's fixed upkeep, a day's cost per resident a police
  // station, fire station, school or hospital covers, and per unit of power, water and
  // sewage supplied. Large plants run at largePlantMult of the per-unit cost.
  // ENGINEER 3's numbers, tuned to the lab's econ.pace curve.
  runningCost: {
    perResident: { 4: 0.03, 5: 0.02, 6: 0.04, 7: 0.04 } as Record<number, number>,
    perUnit: { power: 0.05, water: 0.06, sewage: 0.04 },
    largePlantMult: 0.6,
    // The first this many residents are free: the costs above are scaled by
    // (population − freeResidents) ÷ population, so a town under it pays only fixed upkeep
    // and the early game is unchanged.
    freeResidents: 1000,
  },
  // Regional cover (sim/regionalCover.ts; owner 2026-12-14): a small town is covered by the region's police and
  // hospital. Cover is 1 up to `full` people and fades in a straight line to 0 at `none`. It cuts each lot's crime
  // target by cover × `crimeStrength` (0.85: what a police station in reach does), slows sickness by (1 − cover)
  // and eases it at the hospital's rate × cover. Below `alertsFrom` people: no crime or sickness toasts or pins.
  // `servicesShare`: in citizens' satisfaction (PoliticsSystem servicesCoverage) a home no service building covers
  // counts as cover × this much of a covered home, so a tiny town with no services sits just above neutral
  // satisfaction (0.75 against 0.7: at 0.3 the owner's 460-person town with its fire station taken away still lost
  // 60 PC in 90 days to failed requests; at 0.4 it holds) and does not bleed political capital; one school or park over the homes still does far more.
  // Residents' requests for a police station or a hospital are scaled by (1 − cover) (sim/requests.ts).
  regionalCover: { enabled: true, full: 1000, none: 5000, crimeStrength: 0.85, alertsFrom: 1500, servicesShare: 0.4 },
  // Sprawl costs money (sim/sprawl.ts, docs/SPRAWL_COST_DESIGN.md; owner 2026-12-15). Street, avenue and highway
  // upkeep × clamp(1 + slope × (ratio / target − 1), 1, cap), where ratio = frontage road tiles (a road the city owns
  // beside a zoned tile) per resident. Faded in from `fadeFrom` people (no change below) to `fadeTo` (in full).
  // target 0.115 is a planned city at 3.6k; a utilities-only sprawl sits at 0.185, so it pays the cap (×4.5) from 3.6k.
  // ENGINEER 3's lab, 2026-12-15 (seeds 7, 11 and 23): the sprawler then earns less a head than the planner across
  // 3.6k–5k ($0.14 against $0.18 a day) yet stays in profit there, drifting to break-even by about 7k; planned cities
  // (planner, chaser) stay under the target and pay nothing; nothing changes under 2k. At slope 4, cap 3 and a fade to
  // 5k it still out-earned the planner by about 2 to 1.
  sprawl: { enabled: true, target: 0.115, slope: 6, cap: 4.5, fadeFrom: 2000, fadeTo: 3600 },
  crime: {
    // Base crime added per tick per developed level.
    baseRateR: 0.7,
    baseRateC: 1.4,
    baseRateI: 0.5,
    // Crime reduction multiplier if police[i] === 1.
    policeEffectiveness: 0.15, // 85% reduction
    // Smoothing factor (blend rate toward target per tick).
    smoothing: 0.1,
    // Crime level (0-255) above which R/C zones can't grow.
    growthThreshold: 100,
    // Crime level (0-255) above which a tile slowly accumulates distress.
    // Sits above unpoliced commercial L2 (~112) so that level is stable.
    distressThreshold: 130,
    // Crime level (0-255) at which a tile is in severe distress and abandons fast.
    // Unpoliced commercial L3 peaks at ~168, so L3 commerce needs police.
    abandonThreshold: 150,
    // City-wide average crime (0-255) above which a crimeSpike alert fires.
    alertThreshold: 60,
    // Minimum ticks between repeated crimeSpike alerts.
    alertCooldownTicks: 40,
  },
  fire: {
    // Probability of fire starting per tick per developed level.
    baseProbability: 0.00015,
    // Risk factors
    riskR: 0.8,
    riskC: 1.0,
    riskI: 1.5,
    // Risk added per pollution level (0-255).
    pollutionRiskMult: 0.15,
    // Fire reduction multiplier if fireStation[i] === 1.
    fireStationEffectiveness: 0.05, // 95% reduction in fire risk/spread
    // Smoothing factor for fire risk.
    riskSmoothing: 0.1,
    // Fire spread probability to adjacent tiles per tick if burning.
    spreadProbability: 0.04,
    // Fire burn duration in ticks.
    burnDuration: 20,
    // Fire risk (0-255) above which abandonment might trigger. Only heavily
    // polluted L3 industry without a fire station gets this high (max ~128).
    abandonThreshold: 110,
    // Dev levels a building loses when a fire burns out on a tile with no fire
    // station coverage. Covered tiles are put out before they take damage.
    damageLevels: 1,
    // Minimum ticks between fireReport events (the grouped "fires with no
    // fire station in reach" alert). 40 ticks = 5 game days.
    reportCooldownTicks: 40,
  },
  education: {
    // Education gain per tick if school[i] === 1.
    baseRate: 2.0,
    // Education decay per tick if school[i] === 0.
    decayRate: 1.0,
    // Tax bonus multiplier for fully educated zones (education=255).
    // scales linearly from 1.0 (education=0) to 1.5 (education=255).
    taxMultiplier: 1.5,
    // Crime reduction multiplier for fully educated zones.
    // scales linearly from 1.0 (no effect) to 0.4 (60% reduction).
    crimeReduction: 0.4,
    // Education level (0-255) above which R zones can grow to level 3.
    growthThreshold: 100,
  },
  healthcare: {
    // Probability per tick of sickness increasing by 1 (no hospital coverage).
    // Expected 0→255 in ~850 ticks ≈ 106 game-days; actual path varies per zone.
    sicknessProbability: 0.3,
    // Probability per tick of sickness decreasing by 1 (hospital coverage).
    // Expected 255→0 in ~425 ticks ≈ 53 game-days.
    recoveryProbability: 0.6,
    // Tax income multiplier at maximum sickness (sickness=255).
    // Scales linearly: 1.0 at sickness=0 → taxPenalty at sickness=255.
    taxPenalty: 0.3,
    // Sickness level above which R zones cannot grow.
    growthThreshold: 180,
    // Probability of a death event per R zone per tick at maximum sickness (sickness=255).
    // At sickness=0, death chance is effectively 0.
    // Scales linearly: 0.000001 + (sickness/255) * deathChanceMax
    // Example: at sickness=255, ~1 death per ~330 ticks (~41 game-days) per zone.
    baseDeathChance: 0.000001,
    deathChanceMax: 0.003,
    // How long the "recent death" visual indicator persists (ticks, decrements by 1/tick).
    // 80 ticks = 10 game-days.
    deathVisualDuration: 80,
    // City-wide average sickness (0-255) above which a healthcareCrisis alert fires.
    crisisThreshold: 100,
    // Minimum ticks between repeated healthcareCrisis alerts.
    crisisCooldownTicks: 40,
  },
  landValue: {
    base: 60,             // starting value before modifiers (0–255 scale)
    serviceBonus: 35,     // if services[i] === 1 (any one service building or park in reach)
    // On top of that, a home or shop (R or C tile) gets this for EACH kind of service building that covers it
    // (a real building with a seat for it: regional cover does not count). So a city with all four earns its
    // services back in tax, which follows land value (owner 2026-12-15). 0 = off.
    // Off for now (ENGINEER 3's lab, 2026-12-15): at +4 the planner ended with 2.4× its bank and the chaser 1.4×, the
    // opposite of making money matter. Even +1 or +2 (with serviceBonus cut to 33 or 31 to pay for it) left the planner
    // 9–23% richer, and lowered the early lows, since a young town has only one or two kinds. The sprawl cost alone puts
    // the planner ahead of the sprawler (see `sprawl`). See docs/SPRAWL_COST_DESIGN.md, "Lab result 2".
    policeBonus: 0 as number, fireBonus: 0 as number, schoolBonus: 0 as number, hospitalBonus: 0 as number,
    powerBonus: 10,       // if power[i] === 1
    waterBonus: 10,       // if water[i] === 1
    pollutionPenalty: 0.85,  // multiplied by pollution byte value
    congestionPenalty: 0.35, // multiplied by max nearby congestion byte value
    industryRadius: 2,    // tiles to scan for nearby I zones
    industryPenalty: 24,  // per adjacent developed I zone tile
    neighborBonus: 8,     // per adjacent developed non-I zone tile
    // A home (R tile) gets this for each GREEN tile touching it: a park's tile (countsAsPark) or open land with
    // trees (no zone, road or building). Half a developed neighbour: a leafy suburb, whose lots touch parks and
    // woods instead of other lots, is not docked for its greenery (owner 2026-12-13, fancy-suburb save: its homes
    // were 115 against a dense core's 123, short 24 of neighbour bonus). Homes only; 0 turns it off.
    greenNeighborBonus: 4,
    abandonedPenalty: 20, // per adjacent abandoned tile
    // Trees nearby raise land value (LANDSCAPING_DESIGN.md): treeBonus per
    // tree tile within treeRadius tiles (a square, the tile itself included),
    // up to treeBonusMax in all. Wild and planted trees count alike. Applied
    // within reach of the built-up area only. Balance Lab, owner 2026-11-19
    // (landscape suite): 3 a tree, at most 16, so 6 trees max out a lot (+13
    // once land value settles; it eases in whole steps).
    treeBonus: 3,
    treeRadius: 2,
    treeBonusMax: 16,
    smoothing: 0.25,      // blend rate toward target per LandValueSystem tick
  },
  demand: {
    // Neutral (demand=1.0) ratio of (C+I) dev levels per R dev level
    jobsPerResident: 0.50,
    // Neutral ratio of R dev levels per C dev level
    residentsPerCommerce: 4,
    // Neutral ratio of (R+C) dev levels per I dev level
    workersPerIndustry: 6,
    min: 0.25,   // floor so a zone type never fully stalls
    max: 2.0,    // ceiling
  },
  pollution: {
    industryOutput: 40,  // added per industrial dev level per tick
    powerPlantOutput: 30,// added per power plant per tick
    // Added per tick on EACH tile of a large (3×3) power plant. Placeholder.
    // Pollution does not add up in a straight line (nine tiles side by side
    // keep each other topped up), so this is well under powerPlantOutput: at
    // 12 a large plant holds about 8× a small one's pollution for 12× the
    // power, and homes and shops touching it cannot grow. At 30 it would be
    // about 30× and blight a ring three tiles deep.
    largePowerPlantOutput: 12,
    // Added per tick on each tile of a seaport's yard (not its docks).
    // SWITCHED OFF at 0 until the lab sets it.
    seaportOutput: 0,
    decayRate: 0.97,     // fraction remaining after decay each tick (0-1)
    diffusionRate: 0.20, // fraction spreading to each of 4 neighbors per tick
    growthThreshold: 20, // 0-255: R/C zones above this can't grow
    // Vegetation pollution reduction — fraction of the current decay rate.
    // e.g. if decayRate is 0.94 and vegDecayMult is 0.9, the effective decay on that tile is 0.846.
    // 0.98 (landscape suite, owner 2026-11-19): a 3-tile tree belt cuts the
    // pollution at the homes behind it by about a quarter (0.95 cut 59%).
    vegDecayMult: 0.98,       // single tree / sparse
    vegDecayMultForest: 0.88,  // dense forest (species 1-6 are currently all treated same, but could differentiate)
  },
  growth: {
    tickInterval: 4,
    probability: 0.08,
    // Homes (R) roll their own chance by the level they are at (owner 2026-11-19,
    // docs/GROWTH_OPTIONS.md option B): empty → 1 at 8%, 1 → 2 at 4%, 2 → 3 at 2%,
    // so level 3 takes about twice as long. Shops and industry use `probability`.
    homeProbabilityByLevel: { 0: 0.08, 1: 0.04, 2: 0.02 } as Record<number, number>,
    maxLevel: 3,
    // Level 4 is a tile of a merged 2×2 lot (sim/lots.ts, BIG_LOTS_DESIGN.md), which lots do not
    // grow to (maxLevel stays 3): it holds 1.5× a level 3.
    popPerLevel: { 1: 4, 2: 10, 3: 20, 4: 30 } as Record<number, number>,
    // What a lot of each level counts for wherever a system multiplies by the level (taxes, trips,
    // utility demand, crime, fire risk, pollution, the demand tally). Levels 0–3 count as
    // themselves; a merged lot's tile as 4.5 = 1.5 × level 3. Keep in step with popPerLevel[4].
    levelWeight: [0, 1, 2, 3, 4.5] as readonly number[],
  },
  // Per road-class data — keyed by ROAD_STREET/AVENUE/HIGHWAY (1/2/3).
  // upgrade cost = roadClasses[target].cost − roadClasses[current].cost
  roadClasses: {
    1: { cost: 10,  maintenance: 0.04, capacity: 20,  speedMult: 1.0 }, // Street
    2: { cost: 50,  maintenance: 0.12, capacity: 80,  speedMult: 1.4 }, // Avenue
    3: { cost: 150, maintenance: 0.35, capacity: 200, speedMult: 2.0 }, // Highway
  } as Record<number, { cost: number; maintenance: number; capacity: number; speedMult: number }>,
  // Waterfront land value (owner 2026-12-06; sim/waterfront.ts). In the base game since 2026-12-07 (owner, after playing
  // the prototype); `enabled: false` switches it off (the lab). Homes and shops get bonus[d − 1] at Chebyshev distance d from the nearest water of a body of at
  // least minBody tiles (sea, lake, river, a dug canal); the nearest water only, so canals never add up.
  // A body smaller than fullBody gives its share (size / fullBody): a dug 12-tile pond gives a fifth, so ponds
  // dotted through a district do not print money; a canal joined to the sea or a river gets the full bonus.
  waterfront: {
    enabled: true as boolean,
    bonus: [16, 10, 4] as number[],
    view: 0.5,      // right on the water, each water tile beside it (at most 3) is worth this many developed neighbours
    minBody: 12,
    fullBody: 60,
  },
  // Students in traffic (owner 2026-12-07, TODO dd option B; sim/students.ts). In the base game since 2026-12-07 (owner,
  // after playing the prototype); `enabled: false` switches it off (the lab).
  //   perLevel       school trips a home sends per level weight (the `students` market; jobs are 0.34).
  //   schoolSeats    students one school takes (its doors' room); a full school passes the rest on to the next.
  //   campusPerLevel university trips a home sends per level weight, from anywhere in the city (the `campus` market).
  //   campusSeats    students the university takes, the city's own first, then from outside.
  //   campusWeight   road a university student takes up, as a share of a car (many walk, cycle or take the bus).
  //   regional       students from outside a tick, at most, by each open rail point, open freeway point and open
  //                  highway point (their own allowance, beside visitors and commuters), while the university has room.
  //   lateAt/lostAt  travel time to school (street tiles, jams included): from lateAt students start to miss the
  //                  start of school, at lostAt all of them do.
  //   maxLoss        the most a home's education can be held below full by late students (0.5: half).
  //   share          students per resident, for the Inspect count only.
  // Lab (2026-12-07): golden-1 education 243.3 → 243.2, fullcity 255 → 254.3; a jammed gen-s1-20k 254 → 235 and the
  // sprawling gen-suburban-20k 241 → 183, back up within 5–10 days of new schools. No school or the university is
  // among the 50 worst jams on any of them. STUDENTS_DESIGN.md has the rules and the lab.
  students: {
    enabled: true as boolean,
    perLevel: 0.05,
    schoolSeats: 40,
    campusPerLevel: 0.012,
    campusSeats: 200,
    campusWeight: 0.25,
    regional: { rail: 30, perFreeway: 30, perEntry: 10 },
    lateAt: 16,
    lostAt: 36,
    maxLoss: 0.5,
    share: 0.2,
  },
  // Road hierarchy (owner 2026-12-06, option A; sim/roadHierarchy.ts). In the base game since 2026-12-07 (owner, after
  // playing the prototype); `enabled: false` switches it off (the lab).
  // Homes like quiet streets, shops like busy roads. Avenues and highways are "busy" in proportion to the trips they
  // carry, not their class: a quiet avenue barely counts, a full one does.
  //   busyVolume    trips on an avenue or highway tile that count as fully busy (an avenue's capacity is 80).
  //   highwayMult   a highway's trips count this much more (it is louder for the same traffic).
  //   reach         homes feel a busy road within this many tiles (manhattan); weight 1 beside it, falling to 1/2 at the edge.
  //   quietBonus    land value for a home whose road access is streets only, × (1 − the noise it feels).
  //   noisePenalty  land value off a home at full noise.
  //   shopBonus     land value for a shop fronting a busy avenue or highway, × how busy (the busiest it touches).
  //   quietShopPenalty  land value off a shop with no busy road beside it, × (1 − how busy): no passing trade.
  //   streetJamShare    what a street's congestion counts for in land value's jam penalty (avenues and highways 1).
  //   shopJam       share of the jam penalty shops feel.
  //                 Both 1 since it shipped (owner, 2026-12-07, option A): the jam penalty as before. The prototype's
  //                 0.5 / 0.25 roughly tripled early income (fresh-map pace 0.25 → 0.71 a resident at 1k, day-300 bank
  //                 ~40k → ~470k) because tax reads land value; with 1 / 1 the hierarchy moves value between quiet streets
  //                 and busy roads instead of adding it (ROAD_HIERARCHY.md "Shipping lab").
  //   homeGrowth    homes grow up to this much faster on a quiet street and this much slower at full noise (× growth chance).
  //   shopGrowth    shops grow up to this much faster fronting a busy road.
  // Industry is indifferent (its tax does not read land value).
  // Suburbs (sim/suburbs.ts; NEIGHBORHOODS_DESIGN.md, owner 2026-12-30): a place with room and nothing pushing it
  // upward. Counted over the square of `reach` tiles round a tile, from what the player has laid out.
  suburbs: {
    // The growth rule (ZoneGrowthSystem, LotMergeSystem). PROTOTYPE: off here, so for the lab, the tests and the golden
    // city; main.ts turns it on with ?debug=true. Off: no rule, no extra random rolls, nothing marked.
    enabled: false as boolean,
    stepDown: true as boolean,     // a level-3 home standing in a suburb comes down to a nicer house, at the chance it grew
    niceLandValue: 10,   // land value a nicer house adds to its own tile (0–255 scale; small: it must not out-pay the block it replaces)
    together: 0.5,     // …and at least this share of the home-zoned tiles nearby have room and no pressure themselves [0.3–0.7]
    reach: 5,          // tiles each way that count as "nearby" (5 = an 11 × 11 square) [3–8]
    room: 1 / 3,       // at least this share of the land nearby is open or green [0.2–0.5]
    stationReach: 6,   // a station this close pushes a place upward (as far as people walk to one) [4–10]
    shops: 12,         // …or this many shop-zoned tiles nearby [6–30]
    towers: 4,         // …or this many tiles of merged home or shop lots nearby (4 = one 2 × 2) [2–16]
  },
  roads: {
    hierarchy: {
      enabled: true as boolean,
      busyVolume: 80,
      highwayMult: 1.5,
      reach: 2,
      quietBonus: 10,
      noisePenalty: 12,
      shopBonus: 18,
      quietShopPenalty: 16,
      streetJamShare: 1,
      shopJam: 1,
      homeGrowth: 0.15,
      shopGrowth: 0.2,
    },
  },
  // Freeways (FREEWAY_DESIGN.md). PLACEHOLDERS for ENGINEER 3 to set: nothing a player can reach
  // lays a freeway yet. Per TILE, and a freeway is 2 tiles wide, so a straight pair costs twice
  // this (1,200 to build, 2 to keep up: an elevated rail tile is 1,200 / 1.5, a highway tile 150 / 0.35).
  // A tile over water costs times costs.bridgeMultiplier. Upkeep is per economy tick, like a road's.
  // `capacity` and `speedMult` are for the WHOLE 2-wide freeway (only its lead line carries traffic in the
  // router): 4× a highway's capacity at speed 3 (a highway is 200 at 2.0). It was 400 (2×, ENGINEER 3's probe
  // #613); owner 2026-12-05: 800, because a 20k commute corridor ran a 400 freeway 1.2–2.1× full (500–840
  // trips) and at 800 it fits (0.76–1.13×) (ENGINEER 3's commute lab).
  freeway: {
    costPerTile: 2000, maintenancePerTile: 0.4, capacity: 800, speedMult: 3,
    // Residents before the freeway tool and its pieces unlock (owner, 2026-11-30: 20k; ENGINEER 3: a freeway
    // pays only once arterials jam). The same rule as leisure buildings and capstones (sim/freeway.ts freewayUnlocked).
    unlockPopulation: 20000,
    // The interchange pieces (sim/freewayPieces.ts), by building kind. The ends are where a freeway jams, so
    // these are the numbers that matter. The freeway end is sized to the freeway it ends (800) and the cloverleaf to
    // two of them (1,600) (owner 2026-12-05, with the freeway at 800; were 400 and 800).
    //   capacity: trips the piece passes before it counts as full (a highway tile is 200, the freeway 800).
    //             Past free flow it slows by the roads' formula, so a full ramp queues and sheds traffic.
    //   time:     what passing through the piece costs when empty, in street tiles.
    //   roads:    the road classes it may join (1 street, 2 avenue, 3 highway).
    // Their price and upkeep are in `buildings` above, like any building's.
    pieces: {
      // ENGINEER 3's lab (2026-12-01): a freeway over a city's most jammed arterial, a piece at each end. At 25–30k
      // a diamond runs 50–65% full and a ramp 60%; at 40k a diamond 90%, a ramp 116% (a big city wants diamonds).
      // At the placeholders (120 / 160) both were full at 25–30k and 133–166% at 40k: the new jam.
      34: { capacity: 180, time: 2, roads: [1, 2, 3] },   // BUILDING_FREEWAY_RAMP
      35: { capacity: 800, time: 1.5, roads: [1, 2, 3] }, // BUILDING_FREEWAY_END: a freeway comes down to any road (owner, 2026-12-04; was the trumpet, highway only)
      // The cloverleaf: free-flowing, the only way two freeways meet. Any of its four sides takes a freeway's end or a highway.
      37: { capacity: 1600, time: 0.5, roads: [3] },      // BUILDING_FREEWAY_CLOVERLEAF
    } as Record<number, { capacity: number; time: number; roads: number[] }>,
    // Living beside a freeway (sim/freewayNuisance.ts, FREEWAY_DESIGN.md §7). One source per pair, per
    // corner block and per piece, felt over the PC nuisance bands (weight 1 within 2 tiles, 0.6 within 4,
    // 0.3 within 6). ENGINEER 3, phase 4 (2026-12-01); 0 switches each part off.
    //   pollution:   noise: each tick a tile's pollution is at least this × weight (growth stops above 20).
    //   landValue:   off a tile's land value target × weight (a service is +35); pollution's own cost comes on top.
    // The PC for laying one near homes is politicalCapital.nuisance.freewayPerResident.
    nuisance: { pollution: 12, landValue: 12 },
  },
  // Rail (RAIL_DESIGN.md). Placeholder numbers until the balance lab proposes them.
  rail: {
    // Per tile of track, by level (the RAIL_ bits in sim/constants.ts): 1 = ground, 2 = elevated, 4 = subway.
    // Ground track on water costs times costs.bridgeMultiplier. Upkeep is per economy tick, like a road's.
    track: {
      1: { cost: 400, maintenance: 0.5 },   // ground (owner 2026-11-18; a highway is 150 / 0.35)
      // Owner-approved 2026-11-19 (RAIL_DESIGN.md): elevated 3× ground to build and to keep up;
      // subway 25× to build but only 4× to keep up (at 25× a 60-tile line would eat a 10k city's
      // whole surplus).
      2: { cost: 1200, maintenance: 1.5 },    // elevated
      4: { cost: 10000, maintenance: 2 },     // subway
    } as Record<number, { cost: number; maintenance: number }>,
    // Rail traffic (TransitSystem). Times are in street tiles, like road travel times.
    // Speed 10 and boarding 2 (owner 2026-11-18): a suburb 50–90 tiles out gets a third to a
    // half of the city's job access by rail; at 6 and 4 it was a fifth to a third.
    speedMult: 10,         // a tile of track takes 1 / speedMult (a highway's is 2)
    // 250 (owner 2026-11-18, rail suite): a full 3,200-resident suburb jams one line, and a
    // second line clears it.
    capacity: 250,         // riders a tile of track carries before it counts as full (a highway: 200)
    congestionDelay: 1,    // past transit.freeFlow × capacity: time × (1 + congestionDelay × (load − freeFlow))
    // A line past `jam.from` of its capacity JAMS: every tile of it takes
    // jam.delay × (load − jam.from) ^ jam.power street tiles longer (load counts up to 3).
    // This is in street tiles, not a multiple of the track's own tiny time, so a jammed line
    // can lose to a slower second line or to the road. delay 0 = no jam.
    jam: { from: 1, delay: 4, power: 1 },
    boardTime: 2,          // getting on at a station, and again getting off
    rampTime: 1,           // passing a ramp between ground and elevated or subway track: two ramps ≈ one busy level crossing (owner 2026-11-19)
    // Homes and shops (not industry) within `radius` tiles (manhattan) of a station that has a
    // road and riders grow `mult` times as fast (owner-approved, RAIL_DESIGN.md 2026-11-19).
    // Kept small: rail already gives a suburb its job access. mult 1 = off. Raised from 1.25
    // to 1.4 after the station resize (owner 2026-11-19): ×1.25 made homes only ~15% sooner
    // to level 3 (rail.stationGrowth); ×1.4 gives 17–26% on the saved cities.
    stationGrowth: { radius: 4, mult: 1.4 },
    // Junctions are the weak points: extra time to pass one, and less capacity. A 4-way is much worse.
    junction3: { delay: 1, capacityMult: 0.6 },
    junction4: { delay: 4, capacityMult: 0.35 },
    // The subway cross station (owner 2026-12-07): two lines cross under it with no junction delay and
    // full capacity each. A rider changing from one line to the other there takes transferTime street
    // tiles (the same as boardTime; a 4-way junction's delay is 4). For ENGINEER 3 to tune.
    crossStation: { transferTime: 2 },
    // A level crossing: cars wait carDelay × rail load × road load street tiles (each load
    // counted up to 1), trains wait trainDelay × road load. Owner 2026-11-19 (rail.crossing):
    // a full line across a busy avenue adds about 12% to the trips through it, so an elevated
    // hop pays off; a quiet line across a quiet street barely matters. Was one `delay` 2 both ways.
    // overlayCut: the traffic overlay (and the cars drawn) show a crossing tile's road as if it
    // had (1 − overlayCut × rail load) of its capacity, so the player sees where a line hurts.
    // Looks only: the simulation's congestion layer is untouched.
    crossing: { carDelay: 8, trainDelay: 2, overlayCut: 0.5 },
    fare: 0.5,             // income per rider boarding, per economy tick (like transit.buildings incomePerTrip)
  },
  transit: {
    flowInterval: 8,      // run every 8 ticks (slower than growth)
    // Trips put on the road per developed level of the ORIGIN zone tile.
    // A road tile is full (congestion 255) when the trips passing through it
    // reach its class capacity (street 20, avenue 80, highway 200).
    tripsRtoC: 0.33,      // homes → commerce
    tripsRtoI: 0.34,      // homes → industry
    tripsCtoI: 0.38,      // commerce → industry: shops fetching goods, per COMMERCE level
    // homes → places that draw visitors (an airport, a landmark), per home
    // level. Only buildings take these trips (`buildings` below), so with no
    // such building, or at 0, the visitors market does not run at all.
    // 0.05 (Balance Lab, owner 2026-11-18): a 10k city sends about 85 a tick.
    tripsVisitors: 0.05,
    // Trips a destination can take per developed level. Trips go to the
    // nearest destination; when it is full the overflow goes on to others with
    // room close by, and what still does not fit shows as over capacity.
    shopCapacity: 2,      // per commerce level
    jobCapacity: 2,       // per industry level
    // Goods trips each industry level can supply. At 0.55 a city zoned in
    // balance has no shortage; one with three times as many shops as
    // industry runs short (see goods below).
    goodsCapacity: 0.55,
    // A road tile gets slower once its load passes `freeFlow` × capacity:
    // travel time × (1 + congestionDelay × (load − freeFlow)), so a full road
    // (load 1.0) takes 1.5× as long. Traffic then prefers emptier routes.
    freeFlow: 0.5,
    congestionDelay: 1,
    // Travel time, in street tiles, at which accessibility reaches 0. A tile of
    // avenue or highway counts as 1 / speedMult street tiles.
    commuteMax: 48,
    // What each building kind does in traffic, keyed by building kind
    // (sim/buildingTraffic.ts): the trips it takes and sends per market, what
    // it earns per trip and what it does to growth demand. A new building
    // (an airport, a landmark) joins traffic by getting a row here; no engine
    // code is needed. A row's numbers ship at no effect until the Balance Lab
    // sets them (the airport's are set; the services' jobs wait on ENGINE). The seaport is not here: its trade has rules of its own
    // (BALANCE.port, sim/seaport.ts).
    buildings: {
      // A few people work at each service (owner: "a little"; 1 each, Balance
      // Lab 2026-11-18). Homes' accessibility counts zones only (#269), and
      // commuters who find one full drive on to the next door (#272).
      4: { takes: { jobs: 1 } },   // police: people who work there
      5: { takes: { jobs: 1 } },   // fire station
      6: { takes: { jobs: 1 } },   // school
      7: { takes: { jobs: 1 } },   // hospital
      // The airport (passengers only). Homes send it visitors, and the city
      // earns per passenger; arrivals leave it for the shops and to look for
      // work; while it stands on a road, shops are in more demand.
      13: {
        // Balance Lab, owner 2026-11-18. A 10k city fills 83–88% of the 100
        // seats a tick; a terminal on plain streets jams (the owner wants the
        // traffic). Arrivals don't pay.
        takes: { visitors: 100 }, incomePerTrip: { visitors: 6 },
        sends: { shopping: 30, jobs: 10 },
        demandMult: { C: 1.1 },
      },
    } as Record<number, BuildingTrafficRow>,
    congestionGrowthPenalty: 0.75, // max growth probability reduction at full congestion (congestion=255)
    // Growth multiplier floor for developed zone tiles with zero accessibility:
    // cut-off zones still creep along, but connectivity is a real drag.
    accessFloor: 0.05,
  },
  // ── Seaport trade (sim/seaport.ts) ───────────────────────────────────────────
  // Numbers from the Balance Lab's trade suite (preset "proposed"). The
  // city-wide industry boost and the truck weight are still at no effect.
  port: {
    // Export trips each developed industry level sends to a port within
    // reach. 0 = industry exports nothing.
    exportTripsPerLevel: 0.1,
    // The furthest industry may be from a port and still export: travel time
    // in street tiles, like transit.commuteMax.
    reach: 48,
    // Export trips one port can take per tick. 0 = ports take no exports.
    exportCapacity: 15,
    // Money per export trip the port has room for, per tick.
    exportIncomePerTrip: 8,
    // Goods trips one port can supply to shops per tick (an extra source in
    // the goods market, beside industry). 0 = ports import nothing.
    importCapacity: 200,
    // Industrial growth demand is multiplied by this, city-wide, while a
    // port is connected by road. 1 = no effect.
    industrialDemandMult: 1,
    // Road each export trip takes up: a truck counts as this many cars, so
    // the roads to a busy port fill up.
    truckWeight: 1,
    // Trade trips (exports plus imports) that make one ship call. Only the
    // ships graphics draws depend on it: the more trade, the more ships.
    tripsPerShip: 40,
  },
  // ── Shops need goods (sim/goods.ts) ──────────────────────────────────────────
  // When shops want more goods trips than industry and ports can supply, the
  // city-wide shortage (0–1) cuts shops' tax income and commercial demand by
  // shortage × these. The demand penalty is still off (the lab has no
  // target for it).
  goods: {
    shortageIncomePenalty: 0.25,
    shortageDemandPenalty: 0,
  },
  vegetation: {
    // Probability per grass/sand tile for a "seed" tree (starts a cluster)
    seedProbability: 0.012,
    // Probability per grass/sand tile for a sparse random tree
    sparseProbability: 0.02,
    // Probability to grow from an existing tree to a neighbor
    clusterGrowProbability: 0.45,
    // Multiplier for all probabilities if adjacent to water (lower = fewer trees)
    shorelinePenalty: 0.01,
  },
  // ── City Character ───────────────────────────────────────────────────────────
  // Each axis ranges from −axisMax to +axisMax.
  // Positive values lean toward: egalitarian / green / planned.
  // Negative values lean toward: laissez-faire / industrial / organic.
  // Add new nudge keys by adding entries here + handling them in CityCharacterSystem.
  character: {
    axisMax: 100,
    // Per-tick decay toward neutral — very slow so character accumulates and persists.
    // At axisMax with this rate: ~6000 ticks (~750 game-days) to fully decay.
    decayRate: 0.015,
    nudges: {
      egalitarian: {
        serviceBuilt:          3.0,  // placing police/fire/school/hospital
        parkBuilt:             1.0,  // parks are mildly egalitarian
        populationDisplaced:  -0.5,  // per resident displaced (bulldoze/repaint)
        industrialZone:       -1.0,  // per I zone painted
        residentialZone:       0.3,  // per R zone painted
      },
      green: {
        parkBuilt:             5.0,
        // Per tree planted with the tree brush, and per tree removed with the
        // eraser (a negative number makes clearing un-green). On the tree's
        // own tile; it spreads like any other nudge. Every nudge moves its
        // tile at least 1 step, and a park's 5 points are capped at 60, so
        // 0.05 a tree makes 50 trees about 0.8 of a park (landscape suite,
        // owner 2026-11-19).
        treePlanted:           0.05,
        treeCleared:          -0.05,
        industrialZone:       -3.0,  // per I zone painted
        powerPlantBuilt:      -2.0,
        residentialZone:       0.2,
        commercialZone:        0.1,
      },
      planned: {
        roadBuilt:             0.15, // roads = deliberate infrastructure
        serviceBuilt:          0.5,
        populationDisplaced:  -0.3,  // displacement = unplanned demolition
        residentialZone:       0.05,
      },
    },
  },

  // ── Localized vibes (VibeSystem) ─────────────────────────────────────────────
  // Vibe layers are bytes: 128 = neutral, 0 / 255 = the two extremes of an axis.
  // Annexing (sim/annex.ts; EXPANSION_DESIGN.md, owner 2026-12-12): a new game owns a small part of the map and
  // buys the rest plot by plot. The numbers are PLACEHOLDERS for the lab and the owner to tune.
  annex: {
    enabled: false,      // off: every map is fully owned, as before. the lab, the tests and the golden city run this way. The game itself (main.ts) turns it on for every new city unless ?annex=off
    // Tiles in a plot, by map size (√ of its area; between sizes, a straight line). ENGINEER 3, 2026-12-12: a
    // district is about 1,000 tiles on every size; these give about 9, 16 and 49 plots (measured 2026-12-24; the first estimate was 8, 19 and 48). The owner may still change them.
    plotTiles: [[128, 2000], [256, 3500], [512, 5500]] as [number, number][],
    // Plots a new game owns, by map size (rounded, at least one). ONE on every size (ENGINEER 3: it holds
    // roughly 9k, 15k and 25k residents).
    startPlots: [[128, 1], [256, 1], [512, 1]] as [number, number][],
    // The least dry land a new game owns, in tiles: while the start has less, the best plot touching it is added (islands: the
    // landing plot can be mostly sea; ENGINE 2026-12-24, a sweep found Small island starts of 550 tiles). ENGINEER 3,
    // 2026-12-24: at 1,000, island starts of 1,085–2,013 tiles filled before the first plot could be paid for (a 3–17
    // real-minute wait). At 1,500 the Small island starts of 1,085–1,460 take a second plot (2,500–3,000 tiles, 28–34%
    // of the island) and do not wait. Medium island starts (1,700–2,000) are over the line, unchanged, and still wait
    // 3–5 minutes; every other map type is unchanged. 2,000 would take them in too, but Small islands then start on 28–39%.
    minStartLand: 1500,
    waterCost: 3,        // a plot spreads this many times slower over water, so its edge settles in a river or on a coast [1–6]
    natureCost: 2,       // …and pays this many patch-steps to cross a change of land (open, forest, water), so an edge follows a forest's [0–5]
    wander: 0.25,        // how much a slow noise bends the edges elsewhere (0 = straight lines between seeds) [0–0.5]
    smoothPasses: 2,     // passes that move a patch with too few of its own around it to its neighbours' plot [0–4]
    minShare: 0.4,       // a plot under this share of the size aimed for joins a neighbour [0.2–0.6]
    // The highway laid from the edge to the start (layEdgeHighway): a tile over water counts as this many, a turn as this many.
    bridgeCost: 6,
    turnCost: 12,
    // What a plot costs (plotPrice; owner 2026-12-24, ENGINEER 3's option A). Money goes by the share of the
    // map's DRY land the city owns: money = `money` × (the plot's dry land ÷ the mean plot's, at least `minSize`)
    // × climb × ease, where s is the share owned halfway through the purchase, climb = e^(climbRate ×
    // (min(s, climbUntil) − the share a new game starts with)), never under 1, and ease = 1 + easeRate ×
    // max(0, s − climbUntil), rounded so the HUD shows exactly what is charged ($1M and up: to the $100k). Medium, first five bought: about $200k, $330k, $800k, $1.8M, $5M.
    // Political capital: `pc` for the first plot bought, × `factor` per plot bought since, never over
    // `pcCapShare` of the city's cap today (politics.pcCap), so a plot is always within reach.
    // `landPlotShare`: the mean plot (for the size and for s) is of the plots with at least this share of their tiles
    // dry (ENGINEER 3, 2026-12-24: counting open-sea plots made the mean small and every dry plot dear: on coastal
    // high-water Medium maps the first plot offered went from $198–314k to $149–205k and two 14-minute waits went; ordinary
    // Medium maps: two of four first plots $170k → $149k and $158k → $148k, the others and all times unchanged) [0–0.5].
    price: { money: 200000, climbRate: 12, climbUntil: 0.3, easeRate: 3, minSize: 0.25, landPlotShare: 0.1, pc: 20, factor: 1.5, pcCapShare: 0.5 },
    // The countryside's ground (sim/countryside.ts; docs/COUNTRYSIDE_ECOSYSTEM.md; owner's answers 2026-12-15).
    ground: {
      // Moisture, 0–1 for every patch = base + range × rain + waterWet × nearness to water. Rain is one slope
      // across the map (`slope` of it) plus a slow noise (grain: `noiseSpan` of the map's side).
      slope: 0.4,
      noiseSpan: 0.3,
      waterReach: 10,    // wetness from water: 1 beside it, falling to 0 this many patches away (10 = 40 tiles) [4–30]
      // By the New City "Countryside" choice (TerrainOptions.countryside). `desert`: the least and the most of
      // the land that may be desert before the rules below take their share (owner 2026-12-15: Dry at most
      // about 60%; Very dry about 85–90%, "imagine a desert island": there the sea barely wets the shore).
      rain: {
        farmland: { base: 0.3, range: 0.5, waterWet: 0.5, desert: [0, 0] },
        mixed: { base: -0.1, range: 1.0, waterWet: 0.5, desert: [0, 0.35] },
        dry: { base: 0.0, range: 0.4, waterWet: 0.5, desert: [0.3, 0.6] },
        verydry: { base: -0.1, range: 0.3, waterWet: 0.2, desert: [0.84, 0.88] },
      } as Record<'farmland' | 'mixed' | 'dry' | 'verydry', { base: number; range: number; waterWet: number; desert: [number, number] }>,
      // The bands, by moisture: desert < scrubAt ≤ scrub < grassAt ≤ grass < farmAt ≤ farmland. The map's woods
      // are forest where moisture is at least forestAt. (All four move together when `desert` moves scrubAt.)
      scrubAt: 0.25, grassAt: 0.33, farmAt: 0.38, forestAt: 0.38,
      scrubRing: 2,      // scrub at least this many patches wide lies between desert and anything greener (2 = 8 tiles) [1–4]
      buffer: 3,         // desert comes no nearer than this many patches to forest (3 = 12 tiles) [1–6]
      // Regions smaller than this many patches (16 tiles each) are given to the type around them.
      minForest: 12, minDesert: 60, minFarm: 48, minScrub: 12,
      smoothPasses: 2,   // passes that give a patch the type most of the patches around it have [0–4]
      // Trees along rivers (fitTrees; owner 2026-12-15): on grass within `reach` tiles of water that is NARROW
      // (water is at most `narrow` of the tiles within `look` tiles: a river, not a lake's or the sea's shore),
      // each tile with this `chance`.
      riparian: { reach: 3, look: 9, narrow: 0.3, chance: 0.5 },
      // The Ground brush (groundQuote; owner 2026-12-15: looks only, greening dearer). Money per dry tile painted:
      // to a greener ground, that ground's price; to a drier one (or one as green), `drier`. PLACEHOLDERS.
      paint: { grass: 40, scrub: 12, desert: 6, drier: 4 },
    },
    // Country roads and countryside farmsteads (sim/countryRoads.ts; docs/COUNTRYSIDE_ECOSYSTEM.md), made when the game starts.
    country: {
      roadEvery: 2,        // a section line every this many field cells (2 = every 32 tiles) [1–4]
      keepRoad: 0.85,      // a stretch of line with fields on ONE side is a road this often (both sides: always) [0–1]
      minCells: 2,         // a farmstead needs this many whole cells of its own plot (a last round takes single cells) [1–4]
      farmShare: 0.6,      // …each of them at least this share clear farmland ground [0–1]
      // No long lonely roads: a stretch of a farm's way to the hub over forest, scrub or desert up to `wildFree`
      // tiles long is fine; a longer one must serve a farmstead for every `wildPerFarm` tiles of it.
      wildFree: 24,
      wildPerFarm: 16,
    },
  },
  // Named districts (sim/districts.ts; VIBE_DESIGN.md, owner 2026-12-09). The drawing numbers are for
  // ENGINEER 3's border-stability sweep (districtStabilityProbe); the ranges in brackets are sensible ones.
  districts: {
    // Off here for the lab, the tests and the golden city; main.ts turns it on for every player unless the page
    // has ?districts=off (owner 2026-12-24). Off: nothing forms or is named, no Inspect row; saved records are kept.
    enabled: false,
    // Drawing: a district is a set of patches that share a vibe.
    patchSize: 4,        // tiles a side of a patch, the unit an outline is made of [2–6]
    patchLots: 2,        // a patch is built-up with at least this many developed lots [1–4]
    smoothPasses: 1,     // times a patch's vibe is blurred with the built-up patches beside it [0–3]
    evalEveryDays: 30,   // the outlines are edited this often, in game days (30 = 2 real minutes at 1×) [15–90]
    joinDistance: 0.35,  // a patch joins a district within this distance of its vibe (over the three axes, each -1 to 1) [0.2–0.6]
    hysteresis: 0.15,    // a border patch switches only if the other district is nearer by more than this [0.05–0.4]
    switchNeighbors: 3,  // …and at least this many of the 8 patches around it are already in it (3 lets a straight front move, not a spur) [2–5]
    leaveDistance: 0.5,  // a patch farther than this from its district's vibe peels off it (joinDistance + hysteresis: it will not rejoin) [0.4–0.8]
    leaveHoldPasses: 2,  // …once it has been that far for this many passes running [1–4]…
    peelMinPatches: 4,   // …as part of a connected, like-vibed group of at least this many such patches [3–8]…
    peelMinLots: 80,     // …and this many lots [40–150]: at least keepShare × minLots (37.5), so every group that peels is a district at once (ENGINEER 3's sweep on #845: at 30, small groups peeled off stable cities and were left with no district)
    peelFarShare: 0.3,   // …at least this share of the group's patches that far, that long, themselves (the rest: its milder rim) [0.2–0.6]
    minLots: 75,         // developed lots a like-vibed group needs to form a district [60–250] (150 until 2026-12-24: ENGINEER 3's 100 runs at 75 lost and merged no district, borders moved as much as at 150; first name at about 4 real minutes at 1×)
    keepShare: 0.5,      // a district under this share of minLots is not listed (its name waits) [0.3–0.8]
    maxLots: 600,        // a district stops growing here; what is beyond forms its own [400–1200]
    historicShare: 0.5,  // Historic: at least this share of its lots are established (0 = never)
    // Names: the flavors other than plain American (French, Spanish, Dutch, German, English) are spread out.
    flavorShare: 0.25,   // one such flavor may be at most this share of the city's named districts, and always at least one name [0.1–0.5]
    flavorNear: 6,       // a district does not take a flavor another district within this many patches already has (6 = 24 tiles) [2–12]
    // Character: an axis (-1 to 1) names a trait when it leans at least traitAt, and an end needs more than
    // the vibe layer says:
    traitAt: 0.1,
    industryShare: 0.1,     // Industrial: at least this share of the district's OWN lots are industry (not its neighbours')…
    pollutionAt: 20,        // …or pollution of at least this (0–255) on average at its lots (growth stops above 20)
    upscaleLandValue: 1.15, // Upscale: its homes' land value at least this × the city's home average; Affordable: at most 1 / this (0.87); in between, neither
  },
  vibe: {
    // Diffusion + decay run every simInterval ticks.
    simInterval: 4,
    // Byte units a tile moves per nudge point. The character.nudges values above
    // are in points: e.g. parkBuilt green 5.0 → +60 (capped), industrialZone
    // green −3.0 → −60 (capped), residentialZone egalitarian 0.3 → +8.
    nudgeByteScale: 25,
    // Cap on a single nudge so one action never saturates a tile.
    nudgeMaxBytes: 60,
    // Chance per sim step that a non-neutral tile steps 1 toward 128.
    // Integer steps gated by a roll — a fractional decay is lost to byte rounding.
    // 0.25 → a fully saturated, isolated region fades in ~2000 ticks (~250 game-days).
    decayProbability: 0.25,
    // 'legacy': the nudges above, diffused and decayed (they round away within days in play: docs/PC_OUTCOMES.md).
    // 'target' (owner 2026-11-23; the default since 2026-11-29): no decay or blur; each tile eases toward a target from what
    // stands around it (sim/vibeTargets.ts: trees and parks, straight roads and one dominant zone, home land
    // value against the city's median), so character lasts as long as the place does. A game year is about 24 real minutes at 1×.
    mode: 'target' as 'legacy' | 'target',
    targetRadius: 5,         // the box around a tile its target is read from (11 × 11 tiles)
    upscaleSpan: 0.3,        // Affordable / Upscale: homes this far below / above the city's median home land value lean all the way
    targetEveryDays: 10,     // how often the targets are worked out again
    targetHalfLifeDays: 360, // half the way to a new target in a game year (about 24 real minutes at 1×)
  },

  // ── Farmland (sim/farmland.ts) ───────────────────────────────────────────────
  // PLACEHOLDER for the lab and the owner ("modest!"): what a field tile of a farmstead with a road pays a game day.
  // 0.05: a farmstead with four full cells (900 field tiles) earns $45 a day.
  // The calendar (sim/calendar.ts).
  calendar: {
    // The calendar day a NEW game begins on (owner 2026-12-15: spring, not January, so the farms open with crops
    // in; not the tutorial, not old saves). 120 = 1 May: the farms' summer greens begin that day (April is
    // ploughed land with shoots). The weekday shown is still the simulation's (days played: day one is a Monday).
    newGameStartDay: 120,
  },
  farm: {
    incomePerTileDay: 0.05,
    // A farmstead placed away from a road lays a driveway to a street or avenue at most this many tiles off (owner 2026-12-15: "~10") [4–20]
    drivewayReach: 10,
  },

  // ── Abandonment ──────────────────────────────────────────────────────────────
  // Zones lose conditions long enough → distress accumulates → abandonment.
  // Abandoned tiles generate no income and cannot grow.
  // Conditions are checked every distressInterval ticks.
  // More contributors (crime, fire) can be added to AbandonmentSystem later.
  abandonment: {
    distressInterval: 4,    // ticks between distress checks (aligned with growth interval)
    abandonThreshold: 20,   // distress checks without conditions before abandonment (~10 game-days)
  },

  // ── Budget alerts ────────────────────────────────────────────────────────────
  // Money below zero blocks everything that costs money except bulldozing
  // (demolition is how a broke city cuts its upkeep).
  budget: {
    // Warn when, at the current net loss, the treasury runs dry within this many game-days.
    lowFundsWarningDays: 30,
    // Minimum ticks between repeated low-funds warnings.
    warningCooldownTicks: 240,
    // Debt as a failure condition (sim/debt.ts). Money may fall to minus the
    // debt limit: this many game days of the city's current expenses, and
    // never less than debtLimitMin. Warnings go out at half the limit and at
    // the limit.
    debtLimitDays: 30,
    debtLimitMin: 2000,
    // Past the limit for this many game days in a row: game over. Getting
    // back within the limit resets the count. The owner's number is 30.
    // 0 switches the countdown off (the limit then only warns). On since the
    // game-over screen exists (ui/DebtUi.ts).
    debtGraceDays: 30,
    // PC lost per game day while money is below zero, times cap ÷ max like
    // regeneration. 0 = off. 0.75: a city in debt for the 30-day grace period
    // loses about 15% of its cap.
    debtPcDrainPerDay: 0.75,
  },

  // When four top-level lots merge into a 2×2 building (sim/lots.ts, systems/LotMergeSystem.ts,
  // BIG_LOTS_DESIGN.md). The "prime spot" trigger: ENGINEER 3's numbers, approved by the owner 2026-11-19.
  lots: {
    // A ready block's chance to merge, per game day: homes and shops at `chancePerDay`, industry
    // at `industryChancePerDay`. Industry needs no prime spot (it merges anywhere), so at the
    // home/shop chance it made about three quarters of all merges, mostly at the city's edge;
    // a fifth of the chance keeps the towers downtown the headline (ENGINEER 3, owner-approved
    // 2026-11-20). Both 0 = no merges.
    chancePerDay: 0.006,
    industryChancePerDay: 0.0006,
    streakDays: 10,        // days in a row all four lots must count (happy, in a prime spot) before the block is ready
    minSatisfaction: 0.9,  // the city's satisfaction (0–1) a day needs to count
    maxPerDay: 2,          // merges per game day, city-wide
    spacing: 4,            // no merge within this many tiles of a merged lot
    // A prime spot, for homes and shops (industry merges anywhere):
    minLandValue: 55,      // land value (0–255) the lot needs: a low bar that screens out blight
    jobsRadius: 8,         // "jobs nearby" = developed shop and industry tiles within this many tiles
    topJobsShare: 0.1,     // in the city's top tenth for jobs nearby: prime
    parkRadius: 2,         // or within this of a park …
    waterRadius: 3,        // … or this of water, while at or above the city's median for jobs nearby
    // Downtown (owner, 2026-12-28: "an area of really dense train stations and high land value ... faster
    // uplevelling"). A home or shop lot with at least `minStations` stations in use (a road and any riders) within
    // `radius` tiles (manhattan), stations closer than `apart` to one already counted not counting again, on land worth
    // at least the city's `landShare` point among its top-level homes and shops, is downtown: a prime spot whatever its
    // jobs nearby; its block merges at chancePerDay × up to `chanceMult` (from 1 + a share at minStations to all of it
    // at `fullStations`), and may stand `spacing` from other towers. At most `areaCap` new home or shop towers a game
    // year in any `areaSize`×`areaSize` square (every home or shop tower, downtown or not), more downtown with more
    // stations in reach (`capByStations`, from minStations on; lots.ts areaCapFor). chanceMult 1 = off.
    downtown: { radius: 8, minStations: 2, fullStations: 4, apart: 3, landShare: 0.5, chanceMult: 2.5, spacing: 1, areaCap: 6, areaSize: 16, capByStations: [6, 9, 12] as readonly number[] },
  },

  ticksPerDay: 8,
  baseTickMs: 500,      // 2 ticks/sec at 1×
  // 25k since 2026-11-27 (owner; 20k before): at 20k a careful new city at neutral
  // tax could run dry around days 60–120 and stall (Balance Lab, fresh seeds 11 and 23).
  startingMoney: 25000,
  startingPoliticalCapital: 100,

  // ── Political Capital ────────────────────────────────────────────────────────
  // PC regenerates each tick based on citizen satisfaction.
  // These are the Balance Lab's tuned numbers ("preset T"), shipped 2026-11-18.
  // The numbers the lab tunes are the keys of PC_OFF (src/data/pcOff.ts, the
  // debug panel's Off preset: every PC effect at 0); src/balance/tunedT.ts
  // reads them back from here, so this block is the only copy of T.
  // Disruptive player actions drain it. The cap is enforced by PoliticsSystem.
  // The growth ladder (src/sim/growthLadder.ts; LATE_GAME_DESIGN.md §1, owner 2026-12-09). A rung is a title
  // for the city, reached when its largest population so far passes `population`; `id` names its strings
  // (ui.ladder.titles / reached) and is what an unlock asks for (hasReachedRung). `biggerThan` are real
  // cities the city grows past between rungs, with a toast each: about their real populations (city proper,
  // rounded), kept clear of the rungs and of each other so the news stays occasional. `id` → ui.ladder.cities.
  growthLadder: {
    rungs: [
      { id: 'town', population: 5000 },
      { id: 'city', population: 20000 },
      { id: 'bigCity', population: 50000 },
      { id: 'metropolis', population: 100000 },
      { id: 'megacity', population: 250000 },
      { id: 'worldCity', population: 500000 },
    ] as { id: string; population: number }[],
    biggerThan: [
      { id: 'banff', population: 8300 },
      { id: 'torshavn', population: 14000 },
      { id: 'juneau', population: 32000 },
      { id: 'monaco', population: 38000 },
      { id: 'cannes', population: 74000 },
      { id: 'santaFe', population: 88000 },
      { id: 'bruges', population: 119000 },
      { id: 'reykjavik', population: 140000 },
      { id: 'kamakura', population: 170000 },
      { id: 'geneva', population: 203000 },
      { id: 'strasbourg', population: 290000 },
      { id: 'florence', population: 367000 },
      { id: 'zurich', population: 430000 },
      { id: 'lisbon', population: 545000 },
      { id: 'copenhagen', population: 650000 },
      { id: 'oslo', population: 710000 },
      { id: 'marseille', population: 870000 },
      { id: 'amsterdam', population: 920000 },
    ] as { id: string; population: number }[],
  },
  politicalCapital: {
    // The cap at no population. Passive regeneration and the blight-clearing
    // reward stop at the cap; other one-off rewards may go over it.
    max: 150,
    // Extra cap per resident, so a bigger city can hold more (0.01 = +1 per
    // 100 people). 0 = off.
    capPerResident: 0.008,
    // PC banked above the cap fades: once per game day, this share of the
    // excess is lost (0.02 = 2% a day, half gone in about 35 days). It never
    // takes PC below the cap. 0 = off.
    overCapFadePerDay: 0.03,
    // Passive change per tick:
    //   (baseRegen + (satisfaction − neutralSatisfaction) × satisfactionRegenBonus)
    //     × (cap ÷ max)
    // The last factor makes a bigger city (a bigger cap) fill or drain
    // proportionally faster, so empty-to-full takes the same time at any size.
    // A positive result stops at the cap; a negative one drains PC, down to 0.
    // With the numbers below a city at satisfaction 1 earns 0.336 a tick at
    // the base cap, and one at 0.4 loses as much.
    baseRegen: 0,
    satisfactionRegenBonus: 1.12,
    // The satisfaction (0–1) at which the satisfaction part is zero: above it
    // the city earns, below it the city loses. (0, with a positive baseRegen,
    // means nothing ever drains.)
    neutralSatisfaction: 0.7,
    // Named satisfaction factors with weights (must sum to 1.0).
    // Keys are matched by name to SatisfactionFactor.name in PoliticsSystem.
    // Add new factors here + implement compute() in PoliticsSystem.defaultFactors().
    satisfactionWeights: {
      servicesCoverage: 0.40, // fraction of developed R zones with service coverage
      powerCoverage:    0.20, // fraction of developed zones with power
      waterCoverage:    0.20, // fraction of developed zones with water
      crime:            0.20, // (1 - average crime level)
    } as Record<string, number>,
    // The most one action may cost, as a share of the PC cap (owner 2026-11-22; the same 50% as closing a
    // service capstone, capstones.closurePcShare). A bigger bill is scaled down to this. 0 = no limit.
    maxActionShare: 0.5,
    // Costs for disruptive actions — applied at execute() time, same as money costs.
    // Gating: if budget.politicalCapital < cost, the action is blocked.
    disruptionCosts: {
      // Per displaced resident, times cap ÷ max: a bigger city (a bigger cap)
      // pays proportionally more, so a tower is the same share of the cap at
      // any size.
      bulldozePerPop: 2.33,
      abandonedBuildingReward: 3.5, // per abandoned building level cleared (clearing blight is popular)
    },
    // Unpopular things put near homes cost PC for each resident within reach,
    // less the further away they live. Homes built later next to one do not count.
    // A rate of 0 switches that nuisance off.
    nuisance: {
      // Fall-off bands by manhattan distance, nearest first: a home within
      // `within` tiles objects at `weight`. The last band is the radius. The
      // preview rings are drawn from these, so they always match the cost.
      bands: [
        { within: 2, weight: 1 },
        { within: 4, weight: 0.6 },
        { within: 6, weight: 0.3 },
      ] as { within: number; weight: number }[],
      // PC per resident at weight 1, for each industrial tile zoned.
      industrialPerResident: 0.0667,
      // PC per resident at weight 1, by building kind (1 = power plant, 3 =
      // sewage plant, 9 = large power plant, 11 = large sewage plant, 12 =
      // seaport, 34/35 the freeway pieces). A large building is felt from its nearest tile (a seaport
      // from its yard, not its docks). 9, 11 and 12 have no tuned number yet.
      // 34 = freeway ramp and 35 = trumpet (FREEWAY_DESIGN.md phase 4): a ramp as a freeway pair, a trumpet as two.
      // 37 = cloverleaf (phase 6; engine's PLACEHOLDER by the same rule of thumb, for ENGINEER 3: as six pairs).
      buildingPerResident: { 1: 0.267, 3: 0.178, 9: 0, 11: 0, 12: 0, 34: 0.03, 35: 0.06, 37: 0.18 } as Record<number, number>,
      // PC per resident at weight 1, for each tile of rail track laid, by level (the RAIL_ bits:
      // 1 ground, 2 elevated, 4 subway). Owner-approved (RAIL_DESIGN.md, 2026-11-19): a tile of
      // ground track is about a seventh of an industrial tile; elevated is worse (pillars and
      // noise over the street); a subway upsets nobody. Stations and ramps cost nothing, except the
      // elevated station: each of its platform tiles with no elevated track yet is charged as a tile of elevated track.
      trackPerResident: { 1: 0.01, 2: 0.015, 4: 0 } as Record<number, number>,
      // PC per resident at weight 1 for each freeway unit laid (a pair or a corner block: one source each;
      // sim/freewayNuisance.ts, FREEWAY_DESIGN.md phase 4). Elevated track is 0.015 a tile; a freeway pair
      // is two tiles of a louder road, 2× that. ENGINEER 3, 2026-12-01.
      freewayPerResident: 0.03,
    },
    // One-off PC rewards the first time the city's population reaches each
    // threshold, e.g. { population: 1000, reward: 20 }. They may go over the
    // cap. Each pays once per city, however the population moves afterwards.
    // An empty list switches them off.
    milestones: [
      { population: 1000, reward: 40 },
      { population: 2500, reward: 60 },
      { population: 5000, reward: 80 },
      { population: 10000, reward: 120 },
      { population: 25000, reward: 200 },
      { population: 50000, reward: 300 },
    ] as { population: number; reward: number }[],
    // Ordinances (src/sim/ordinances.ts): a lump of PC to enact, a daily PC
    // (and for some, money) upkeep, and multipliers the sim systems read
    // through ordinanceModifier(). 1 = no effect.
    // "Established" (Heritage Protection's establishedLandValue and
    // establishedDemolitionCost) is not defined yet: which tiles count is an
    // open design question for the owner and the PM. Until it is decided,
    // nothing reads those two names.
    // Heritage Protection: a tile counts as "established" once it has stayed
    // developed for this many game years (engine wires it). 0 = off.
    establishedYears: 1.5,
    // Resident requests (src/sim/requests.ts, RequestSystem). spawnEveryDays 0
    // would switch them off, as would days 0 for one kind.
    requests: {
      // A new request every this many game days while under maxOpen (0 = never). 6 → 12, and the eight ordinary kinds'
      // days 20 → 40 (owner 2026-12-24, "calmer": one at most every 48 s at 1×, 2 min 40 s to answer). ENGINEER 3: PC at
      // 60 min the same for a careful, a service-first and a neglectful player; a careful one reaches 10k ~1 min later.
      spawnEveryDays: 12,
      maxOpen: 3,
      cellSize: 12,       // neighbourhoods are cells of this many tiles square…
      minHomes: 6,        // …with at least this many developed homes
      randomness: 0.3,    // 0 = always the neediest; 1 = need counts for little
      // Rest after a request closes, in game days (owner 2026-12-15: a miss must not nag). The same
      // neighbourhood (request cell) does not ask for the same kind for cellAfterMiss days after a miss and
      // cellAfterMet days after it is met; after a miss no neighbourhood asks for that kind for kindAfterMiss
      // days (a kind's own cooldownDays wins). 0 = no rest. kindAfterMiss 20 → 180 (owner 2026-12-29: "fix the traffic
      // comes up in perpetuity, and maybe i don't want to fix it"): a kind the player lets lapse asks at most twice a
      // year; a met one keeps the short rests, since a player who answers wants more.
      cooldown: { kindAfterMiss: 180, cellAfterMiss: 60, cellAfterMet: 30 },
      // Per kind: a neighbourhood asks only when its need is above askAt (so
      // a well-served city goes quiet), and the request is met once the need
      // is down to metAt. Need is 0–1, see requests.ts.
      // A kind whose need swings by itself (traffic; school and hospital
      // seats; a power or water shortage) can be made durable:
      // smoothDays = judge it on the average of this many daily readings,
      // for asking and for meeting; holdDays = it is met only after passing
      // on this many daily checks in a row. Both default to 1 (the reading
      // of the day, met at once).
      kinds: {
        // A park request asks when most of a neighbourhood lacks a park (askAt), and is met as soon as any
        // park reaches any of its asking homes: they all lack one when it opens, so need < 1 (owner 2026-11-20).
        park: { days: 40, reward: 5.91, penalty: 8, askAt: 0.5, metAt: 0.9999 },
        police: { days: 40, reward: 5.91, penalty: 8, askAt: 0.5, metAt: 0.25 },
        fire: { days: 40, reward: 5.91, penalty: 8, askAt: 0.5, metAt: 0.25 },
        school: { days: 40, reward: 5.91, penalty: 8, askAt: 0.5, metAt: 0.25, smoothDays: 3, holdDays: 3 },
        hospital: { days: 40, reward: 5.91, penalty: 8, askAt: 0.5, metAt: 0.25, smoothDays: 3, holdDays: 3 },
        utilities: { days: 40, reward: 5.91, penalty: 8, askAt: 0.5, metAt: 0, smoothDays: 3, holdDays: 3 },
        trafficJam: { days: 40, reward: 5.91, penalty: 8, askAt: 0.1, metAt: 0.05, smoothDays: 3, holdDays: 3 },
        // Blight is met once the abandoned share of the area's lots has halved or is down to 2% (it was 0: one
        // new abandoned lot kept it from ever being met; owner 2026-12-15).
        blight: { days: 40, reward: 5.91, penalty: 8, askAt: 0.1, metAt: 0.02 },
        // "Residents want an airport" (owner, 2026-11-18): asked once the
        // city can pay for one and has none; met by an airport with a road
        // to its terminal. A long deadline and no penalty: it is a big ask,
        // not neglect. Reward 250 (Balance Lab, owner 2026-11-18): about one
        // full PC bar where it first fires (cap 230–245 at the 10–12k
        // residents a city has when it first holds the cash; airport.request);
        // it may take PC over the cap. Asked
        // once per city: never again after it is met, and after it expires
        // only once cooldownDays have passed.
        airport: { days: 120, reward: 250, penalty: 0, askAt: 0.5, metAt: 0, once: true, cooldownDays: 360 },
      } as Record<string, { days: number; reward: number; penalty: number; askAt: number; metAt: number; smoothDays?: number; holdDays?: number; once?: boolean; cooldownDays?: number }>,
    },
    // The toolbar tile and panel stay hidden while this is false
    // (ordinancesEnabled()).
    ordinancesEnabled: true as boolean,
    // dailyUpkeep ×2.5 on 2026-12-15 (owner, first step; a playtest decides any further step). The Balance Lab now
    // reads the real regen rate (#936), and at the old upkeep a happy city could keep all eight; ×2.3–4 meets
    // pc.ord.all (a 2k town can't keep all eight, a large city keeps 3 but not 5). enactCost unchanged.
    ordinances: {
      neighbourhoodWatch: { enactCost: 10, dailyUpkeep: 0.45, dailyMoney: 0, modifiers: { crime: 0.75 } },
      curfew: { enactCost: 17, dailyUpkeep: 0.9, dailyMoney: 0, modifiers: { crime: 0.55, commercialIncome: 0.9 } },
      cleanAirAct: { enactCost: 20, dailyUpkeep: 0.75, dailyMoney: 0, modifiers: { industrialPollution: 0.15, industrialGrowth: 0.8 } },
      businessIncentives: { enactCost: 17, dailyUpkeep: 0.6, dailyMoney: 0, modifiers: { commercialDemand: 1.4, industrialDemand: 1.4, commercialIncome: 0.8, industrialIncome: 0.8 } },
      // Free Transit's money cost grows with the city (owner 2026-11-21, ENGINEER 3's A/B check): fares lost
      // plus 0.075 a resident a day, so every saved city pays about $0.4–1.8k a day net of what fewer car
      // trips earn back (the fixed 700 left cities with little rail better off with it on).
      freeTransit: { enactCost: 20, dailyUpkeep: 0.6, dailyMoney: 0, dailyMoneyPerResident: 0.075, modifiers: { trafficTrips: 0.7 } },
      fastTrackPermits: { enactCost: 13, dailyUpkeep: 0.6, dailyMoney: 0, modifiers: { growth: 1.8, pollution: 1.15, crime: 1.15 } },
      eminentDomain: { enactCost: 27, dailyUpkeep: 0.8, dailyMoney: 0, modifiers: { displacementCost: 0.4, satisfaction: 0.88 } },
      heritageProtection: { enactCost: 20, dailyUpkeep: 0.6, dailyMoney: 0, modifiers: { establishedLandValue: 1.3, establishedDemolitionCost: 4 } },
    } as Record<string, { enactCost: number; dailyUpkeep: number; dailyMoney: number; dailyMoneyPerResident?: number; modifiers: Record<string, number> }>,
    // Opening a service building earns PC for the residents it covers; closing
    // one costs what they lose (see sim/serviceValue.ts).
    // A value of 0 switches that kind off.
    service: {
      // PC per resident for the first building of a kind covering them, by
      // building kind (4 police, 5 fire, 6 school, 7 hospital, 8 park).
      perResident: { 4: 0.0044, 5: 0.0044, 6: 0.00635, 7: 0.00398, 8: 0.00587 } as Record<number, number>,
      // Each further building of the same kind covering a resident is worth
      // this fraction of the one before. (Not used for a kind that has a
      // capacity, see service.capacity: those are priced by the residents
      // who gain or lose a seat.)
      repeatFactor: 0.45,
      // Closing a service costs this many times the value lost by residents
      // it leaves with no building of that kind. (Residents another still
      // covers are charged their reduced loss once, so moving a service is
      // cheap.) Keep it at 1 or more, or building and bulldozing a service
      // becomes a way to farm PC.
      closureMultiplier: 1.85,
    },
  },
  // The Herculean Games (sim/games.ts; rules 1–8 approved by the owner 2026-12-28, docs/GAMES_DESIGN.md). Debug only
  // until the owner has played it. Numbers from ENG3's 112 stand-in runs (2026-12-27); still open to tuning.
  // The classic car cruise from the drive-in theater (sim/cruise.ts; owner 2026-12-29). PLACEHOLDERS.
  cruise: {
    lengthMin: 16,        // road tiles: round one block of 3×3 lots
    lengthMax: 40,
    lengthTarget: 24,     // the suggested loop, between loops with as many shops, is the nearest this
    suggestVias: 60,      // tiles tried as the far point of a suggested loop
    ticks: 240,           // 30 game days: 2 minutes at 1×
    closureCost: 6,       // street tiles of time a car pays to enter a loop tile (the marathon's course: 24). Measured
                          // 2026-12-29 at 12, 6 and 3: 6 clears most cars off the loop and halves the hold-up round it
    repeatDays: 360,      // one game year from the last one's start
    shopBonus: 0.10,      // shops within `reach` of the loop pay this much more tax…
    bonusDays: 90,        // …for this long from the start (6 minutes at 1×)
    reach: 2,
    crowdShops: 30,       // shops along the loop for the fullest crowd (looks only)
    offers: 4,            // loops the card steps through ("Try another loop")…
    differShare: 0.6,     // …each sharing at most this much of the longer loop's tiles with every one before it
    busyAt: 128,          // "closes a busy road": congestion (0–255) this high or over…
    busyTiles: 3,         // …on this many of the loop's tiles
  },
  games: {
    minPopulation: 100_000,
    bidMoneyPerResident: 20,      // $2M at 100k
    bidPcShare: 0.3,
    prepDays: 360,                // rule 8: one game year (24 min at 1×)
    repeatDays: 1440,             // four game years
    calledOffDays: 1440,          // the wait after Games called off (rule 6: not ready at the deadline); asked of the owner
    repeatPcMult: 0.5,
    // Rule 1: the opening's places are `crowd` × the stadium's own seats (leisure.event: 0.0125 a resident, at
    // least 500), so 875 at 100k. Each session is `size` × that; the middle two split `shares` between the pool and the arena.
    crowd: 0.7,
    // `goldJam`: a session's own gold line for the jam, in place of medals.gold.jam: firmer at a venue's second use
    // (diving, volleyball, finals night, the closing), where a fix made in the break is tested.
    // The programme (the owner, 2026-12-28: "it just needs to be richer"). Seven sessions, about 24½ minutes at 1×.
    // `key` names it (ui.games.session.<key>); `size` × the opening's places, `shares` between its venues; `ticks` its
    // length (120 = 1 min at 1×); `weight` its points in the result. The later session at a venue has the bigger crowd
    // there (pool: swimming 1.0 then diving 1.3; arena: gymnastics 0.6 then volleyball 1.2; the stadium's crowd peaks at
    // the closing), so a fix made in a break is tested by the next use. Finals night (the PM's, 2026-12-28; the owner
    // has not seen it yet): delete its line to drop it.
    sessions: [
      { key: 'opening', venues: ['stadium'], size: 1, shares: [1], ticks: 300, weight: 1 },
      { key: 'swimming', venues: ['aquatics'], size: 1, shares: [1], ticks: 240, weight: 1 },
      { key: 'athletics', venues: ['stadium', 'arena'], size: 1.5, shares: [0.6, 0.4], ticks: 300, weight: 1 },
      { key: 'diving', venues: ['aquatics'], size: 1.3, shares: [1], ticks: 240, weight: 1, goldJam: 0.15 },
      { key: 'volleyball', venues: ['arena'], size: 1.2, shares: [1], ticks: 240, weight: 1, goldJam: 0.15 },
      { key: 'finals', venues: ['stadium', 'aquatics', 'arena'], size: 2.2, shares: [0.5, 0.25, 0.25], ticks: 360, weight: 2, goldJam: 0.15 },
      { key: 'closing', venues: ['stadium'], size: 2, shares: [1], ticks: 300, weight: 1, goldJam: 0.15 },
    ] as { key: string; venues: string[]; size: number; shares: number[]; ticks: number; weight: number; goldJam?: number }[],
    // Which programme a running Games was saved under: a save from another (the four-session debug Games before
    // 2026-12-28) is dropped on load with its bid refunded (games.ts keepLoaded).
    programme: 2,
    sessionTicks: 300,            // 2½ min at 1× (a session with no `ticks` of its own)
    ramp: 60,
    drain: 60,
    breakTicks: 160,              // 80 s
    fanScale: 3,
    wantShare: 1.1,
    touristFans: 100,
    jamRing: 8,
    // Rule 2: walkers from a station lift at most this share of a venue's jam (the fair: all of it).
    walkLiftMax: 0.5,
    // Rule 4: per venue, as at the fair; a session's jam is its venues' weighted by crowd, every venue must reach the fill.
    medals: { gold: { fill: 0.75, stuck: 0.005, jam: 0.2 }, silver: { fill: 0.5, stuck: 0.02, jam: 0.4 } },
    // Rule 3: points over the sessions (gold 3, silver 2, bronze 1), × each session's weight (finals night 2): 24 at
    // most. Gold at 23 (the owner, 2026-12-28): at most one silver in an ordinary session, every other session gold,
    // so no bronze and no silver finals night. Silver at 15.
    goldPoints: 23,
    silverPoints: 15,
    // Rule 5: the most a break can move toward one venue.
    splitMax: 0.8,
    // Sessions at several venues (athletics, finals night): each venue's handicap for the crowd (road tiles) moves
    // steerStep a pass, down while it is under steerFull of its places and another is full, up while it is full, to
    // steerMax at most, so each draws its own share (games.ts steerShares).
    steerStep: 3,
    steerFull: 0.97,
    steerMax: 24,
    // No split when the pool and the arena share at least this share of the smaller one's streets (jamRing).
    splitShared: 0.25,
    // The card warns at the offer and while preparing when everyday traffic already jams this share of a venue's streets.
    alreadyJammed: 0.3,
    // Stage 2c sets these; a first guess so a debug Games pays something.
    rewards: {
      gold: { pcShare: 0.6, spending: 1.5, lift: 20 },
      silver: { pcShare: 0.4, spending: 1.25, lift: 12 },
      bronze: { pcShare: 0.2, spending: 1.1, lift: 0 },
    },
    // The broadcast rights (the owner, 2026-12-28): paid once at the end, this share of the bid's cash. Gold pays it all
    // back, silver half, bronze nothing.
    broadcast: { gold: 1, silver: 0.5, bronze: 0 },
    boostDays: 360,
    liftRadius: 12,
    // Rule 9 (owner, 2026-12-28): the monument lifts the land round it for good, by the city's best medal, as a
    // leisure building does (full on the tiles beside it, nothing past the radius). No upkeep. ENG3's runs over two
    // game years: about +$50–200 a day at bronze, +1% of income at silver, +2–2.7% at gold.
    // Rule 9's second part (owner, 2026-12-28, size S): the airport's passenger room and arrivals × this, by the best
    // medal, for any airport. ENG3's runs (gold): a full airport's passengers 100 → 135 a tick, its income $4,800 →
    // $6,480 a day on the owner's 235k (+3% of the city's); a quiet one (14% full) gets more arrivals but little money.
    airportPrize: { gold: 1.35, silver: 1.2, bronze: 1.1 },
    monumentLift: {
      gold: { bonus: 60, radius: 16 },
      silver: { bonus: 45, radius: 12 },
      bronze: { bonus: 30, radius: 6 },
    },
  },
} as const;
