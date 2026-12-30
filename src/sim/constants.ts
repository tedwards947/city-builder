// Tile layer enums — one byte per tile per layer.

// Terrain layer
export const TERRAIN_GRASS = 0;
export const TERRAIN_WATER = 1;
export const TERRAIN_SAND  = 2;

// Zone layer
export const ZONE_NONE = 0;
export const ZONE_R    = 1;
export const ZONE_C    = 2;
export const ZONE_I    = 3;

// Road class layer
export const ROAD_NONE    = 0;
export const ROAD_STREET  = 1;
export const ROAD_AVENUE  = 2;
export const ROAD_HIGHWAY = 3;

// Rail track levels: bits of world.layers.rail, so a tile can hold more than one (sim/rail.ts).
export const RAIL_NONE     = 0;
export const RAIL_GROUND   = 1;
export const RAIL_ELEVATED = 2;
export const RAIL_SUBWAY   = 4;
/** The levels that take up the surface of a tile (elevated stands on pillars); subway does not. */
export const RAIL_SURFACE  = RAIL_GROUND | RAIL_ELEVATED;

// Freeway tiles: bit fields of each 16-bit word of world.layers.freeway (sim/freeway.ts explains them).
export const FREEWAY_NONE       = 0;
/** The neighbours the tile's line continues to (LINK_ bits, sim/rail.ts). */
export const FREEWAY_LINKS      = 0x000f;
export const FREEWAY_PRESENT    = 0x0010;
/** A lead tile (the router's line); without it, a partner tile. */
export const FREEWAY_LEAD       = 0x0020;
/** Two bits: a pair's side (0 N, 1 E, 2 S, 3 W), or a corner block's inner quarter. */
export const FREEWAY_SIDE_SHIFT = 6;
export const FREEWAY_CORNER     = 0x0100;
/** Two bits: which quarter of its corner block the tile is (0 NW, 1 NE, 2 SW, 3 SE). */
export const FREEWAY_QUAD_SHIFT = 9;

// Building layer
export const BUILDING_NONE         = 0;
export const BUILDING_POWER_PLANT  = 1;
export const BUILDING_WATER_TOWER  = 2;
export const BUILDING_SEWAGE_PLANT = 3;
// Service buildings (coverage system)
export const BUILDING_POLICE   = 4;
export const BUILDING_FIRE     = 5;
export const BUILDING_SCHOOL   = 6;
export const BUILDING_HOSPITAL = 7;
export const BUILDING_PARK     = 8;
// Large utilities: several tiles each (shapes in sim/buildingShapes.ts).
// Not offered by the toolbar outside ?debug=true until their numbers are set.
export const BUILDING_LARGE_POWER_PLANT  = 9;   // 3×3
export const BUILDING_LARGE_WATER_PLANT  = 10;  // 2×2
export const BUILDING_LARGE_SEWAGE_PLANT = 11;  // 2×2
export const BUILDING_SEAPORT            = 103; // a 6×4 yard on land with a row of docks over open water (bigger since 2026-12-15)
export const BUILDING_SEAPORT_SMALL      = 12;  // the seaport before that: a 4×3 yard and four docks. Loads and works; cannot be placed any more.
export const BUILDING_STATION            = 14;  // train station, straight: three platform tiles in a row (sim/buildingShapes.ts)
export const BUILDING_STATION_L          = 15;  // train station, curved: 2×2, the platform round the corner, a house on the fourth tile
export const BUILDING_RAMP_ELEVATED      = 16;  // 2×1 ramp: ground track at the anchor end, elevated at the other
export const BUILDING_RAMP_SUBWAY        = 17;  // 2×1 ramp: ground track at the anchor end, subway at the other
export const BUILDING_STATION_ELEVATED   = 33;  // elevated train station: a 3-tile platform overhead and nothing on the ground (sim/buildingShapes.ts overheadPlatform; owner 2026-11-21)
// Freeway interchange pieces (FREEWAY_DESIGN.md; shapes in sim/buildingShapes.ts, what each joins in sim/freewayPieces.ts).
export const BUILDING_FREEWAY_RAMP       = 34;  // 1×4 alongside a freeway: a stub at a road, two climbing tiles, a merge tile beside the run
export const BUILDING_FREEWAY_END        = 35;  // 2×2 in line with a run's end, down to the ground: each lane joins the road straight beyond (was the trumpet)
// 36 was the freeway diamond (removed 2026-12-05: a save's diamonds become four ramps each, persistence/freewayDiamond.ts). Do not reuse the number.
export const BUILDING_FREEWAY_CLOVERLEAF = 37;  // 6×6: each side takes the end of a freeway run or a highway
/** Whether `kind` is a freeway interchange piece (what each joins: sim/freewayPieces.ts). */
export function isFreewayPieceKind(kind: number): boolean {
  return kind >= BUILDING_FREEWAY_RAMP && kind <= BUILDING_FREEWAY_CLOVERLEAF && kind !== 36;
}
export const BUILDING_SUBWAY_CROSS       = 38;  // subway cross station: a 1×1 entrance over two 3-tile subway platforms that cross under it (sim/buildingShapes.ts CROSS_PLATFORM; RAIL_DESIGN.md "Cross station")
export const BUILDING_SUBWAY_STATION     = 18;  // 1×1 entrance over a 3-tile subway platform (sim/buildingShapes.ts subwayPlatform)
export const BUILDING_AIRPORT            = 13;  // 12×5, one per city, never turned (shape and rules in sim/buildingShapes.ts)
// Leisure (LEISURE_DESIGN.md; shapes in sim/buildingShapes.ts, rules and numbers in sim/leisure.ts and BALANCE.leisure).
export const BUILDING_BIG_PARK   = 19;  // 3×3, repeatable
export const BUILDING_BEACH_PARK = 20;  // 3×2 on land at the water's edge, repeatable
export const BUILDING_PLAZA      = 21;  // 2×2 plaza with a monument, repeatable
export const BUILDING_MUSEUM     = 22;  // 2×2, one per city
// The stadium grew (owner 2026-12-15: 4×4 looked small beside the 6×5 Mega Mall). A new kind for the new size,
// so a city saved with the old one keeps it as it stands: every footprint comes from the kind alone.
export const BUILDING_STADIUM       = 101; // 6×6 bowl plus a 2-tile entrance plaza, one per city (either size)
export const BUILDING_STADIUM_SMALL = 23;  // the stadium before that: 4×4 bowl plus the plaza. Loads, works and draws; cannot be placed any more.
/**
 * Buildings that grew (graphics' scale pass, owner 2026-12-15) took a new kind for the new size, so that one
 * saved at the old size keeps its tiles: every footprint comes from the kind alone. This maps an old-size
 * kind to today's; any other kind to itself. Two kinds with the same answer are the same building to the
 * rules (one per city, names, what it does).
 */
export function currentKind(kind: number): number {
  return kind === BUILDING_STADIUM_SMALL ? BUILDING_STADIUM : kind === BUILDING_NUCLEAR_PLANT_SMALL ? BUILDING_NUCLEAR_PLANT : kind === BUILDING_SEAPORT_SMALL ? BUILDING_SEAPORT : kind;
}
/** The old-size kind of a building that grew (see currentKind), or -1 for a kind that never changed size. */
export function oldSizeKind(kind: number): number {
  return kind === BUILDING_STADIUM ? BUILDING_STADIUM_SMALL : kind === BUILDING_NUCLEAR_PLANT ? BUILDING_NUCLEAR_PLANT_SMALL : kind === BUILDING_SEAPORT ? BUILDING_SEAPORT_SMALL : -1;
}
/** Whether `kind` is a seaport, of either size. */
export function isSeaportKind(kind: number): boolean { return kind === BUILDING_SEAPORT || kind === BUILDING_SEAPORT_SMALL; }
/** Whether `kind` is the nuclear plant, of either size. */
export function isNuclearKind(kind: number): boolean { return kind === BUILDING_NUCLEAR_PLANT || kind === BUILDING_NUCLEAR_PLANT_SMALL; }
/** Whether `kind` is the stadium, of either size. */
export function isStadiumKind(kind: number): boolean { return kind === BUILDING_STADIUM || kind === BUILDING_STADIUM_SMALL; }
export const BUILDING_FAIRGROUND = 104; // 6×6, one per city: the county fair's venue (sim/countyFair.ts), a park between fairs
// The Herculean Games' venues (sim/gamesVenues.ts; EVENTS_DESIGN.md §3). The main stadium is BUILDING_STADIUM.
export const BUILDING_AQUATICS       = 105; // 5×4 aquatics center, one per city: a public pool (leisure) from the day it is built
export const BUILDING_ARENA          = 106; // 4×4 arena, one per city: leisure
export const BUILDING_VILLAGE        = 107; // 8×6 athletes' village, empty; one at a time. It BECOMES BUILDING_VILLAGE_HOMES when the Games end
export const BUILDING_VILLAGE_HOMES  = 108; // 8×6 neighborhood a village became: a landmark row (5,000 residents). Never placed by the player
export const BUILDING_DRIVE_IN        = 110; // 3×3 drive-in movie theater, one per city: a park that takes a few visitors, and the start of the yearly car cruise
export const BUILDING_GAMES_MONUMENT = 109; // 2×2 domed temple, one per city: placed free once the city has a Games medal, which it shows
export const BUILDING_LIDO       = 25;  // 3×2 seaside lido at the water's edge, repeatable (owner 2026-11-20: a second beach park type)
// Capstones (CAPSTONE_DESIGN.md; sizes, unlocks and numbers in BALANCE.capstones, rules in sim/capstones.ts):
// one of each per city, numbered in the order they unlock.
export const BUILDING_SEWAGE_WORKS     = 26;
export const BUILDING_WATERWORKS       = 27;  // a pump station: beside water
export const BUILDING_FIRE_HQ          = 28;  // with a runway
export const BUILDING_POLICE_HQ        = 29;
export const BUILDING_GENERAL_HOSPITAL = 30;
export const BUILDING_NUCLEAR_PLANT       = 102; // 6×6 (bigger since 2026-12-15)
export const BUILDING_NUCLEAR_PLANT_SMALL = 31;  // the nuclear plant before that: 4×4. Loads and works; cannot be placed any more.
export const BUILDING_UNIVERSITY       = 32;
// 39–59 are the landmarks (BALANCE.landmarks).
export const BUILDING_FARMSTEAD  = 100; // 2×2 barn, silo and house: farms the field cells round it (sim/farmland.ts)
export const BUILDING_MID_PARK   = 24;  // 2×2 park, repeatable (owner 2026-11-20: a size between the 1×1 park and the 3×3)


// Vegetation layer
export const VEG_NONE   = 0;
export const VEG_TREE_1 = 1;
export const VEG_TREE_2 = 2;
export const VEG_TREE_3 = 3;
export const VEG_TREE_4 = 4;
export const VEG_TREE_5 = 5;
export const VEG_TREE_6 = 6;
