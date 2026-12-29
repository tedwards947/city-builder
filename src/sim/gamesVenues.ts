// The Herculean Games' buildings (EVENTS_DESIGN.md §3). The event itself (bid, sessions, crowds, medals) is not
// here: this is what stands on the map, and the two things the event does to it.
//
//   Aquatics center  BUILDING_AQUATICS 5×4, one per city. A public pool: a leisure building from the day it is built.
//   Arena            BUILDING_ARENA 4×4, one per city. Leisure likewise. Its changing shows are looks only.
//   Athletes' village BUILDING_VILLAGE 8×6. EMPTY: no residents, only its upkeep. One at a time.
//   Neighborhood     BUILDING_VILLAGE_HOMES 8×6: what a village BECOMES when its Games end (openVillage). A landmark
//                    row (BALANCE.landmarks.kinds, `given`), so its set 5,000 residents live, shop, work, take seats
//                    at services and draw power and water exactly as the Garden Tower's do (sim/landmarkCapacity.ts):
//                    short of power, water or a road it stands empty; short of services it is two-thirds full.
//                    The player never places it. Any number may stand: each Games needs a new village.
//   Monument         BUILDING_GAMES_MONUMENT 2×2, one per city, free. It can be placed only once the city has a
//                    Games medal, and shows the city's BEST one (monumentMedal). The medal is the event log's
//                    (world.bigEventLog.games), not the building's: bulldoze it and place it elsewhere and it is the
//                    same monument; a better medal at a later Games changes the one standing.
//   Main stadium     the city's stadium (isStadiumKind), nothing new.
//
// NOTHING NEW IS SAVED. The village's state is its building kind (so a save, a bulldoze and an undo carry it as they
// carry any building), and the monument's medal is the log's.
//
// Sizes, shapes and one-per-city: sim/buildingShapes.ts. Prices, upkeep, leisure and landmark rows: data/balance.ts
// (placeholders until tuned). When each may be placed: gamesBuildingAllowed below (the place command refuses
// otherwise, so no hotkey, remembered tool or redo gets round the toolbar). A save holding them loads and plays everywhere.

import type { World, BuildingEntity } from './World';
import { BUILDING_AQUATICS, BUILDING_ARENA, BUILDING_VILLAGE, BUILDING_VILLAGE_HOMES, BUILDING_GAMES_MONUMENT, BUILDING_AIRPORT } from './constants';
import { recordMedal, bestMedal, type Medal } from './bigEvents';
import { setLeisureLandValue } from './leisure';
import { landmarkRow } from './landmarks';
import { landmarkNeeds, landmarkLevels } from './landmarkCapacity';
import { groupSeatsIfAdded } from './serviceCapacity';
import { footprintTiles } from './buildingShapes';
import { setBuildingTrafficScale, buildingTripsAt } from './buildingTraffic';
import { BALANCE } from '../data/balance';

/** The venues a Games needs besides the stadium, by name. */
export const GAMES_VENUES = { aquatics: BUILDING_AQUATICS, arena: BUILDING_ARENA, village: BUILDING_VILLAGE } as const;

/** Whether `kind` is one of the Games' buildings (the neighborhood a village became too). */
export function isGamesKind(kind: number): boolean {
  return kind === BUILDING_AQUATICS || kind === BUILDING_ARENA || kind === BUILDING_VILLAGE || kind === BUILDING_VILLAGE_HOMES || kind === BUILDING_GAMES_MONUMENT;
}

/**
 * Whether the player may place a Games building now (true for any other kind). The pool and the arena: from the
 * first bid on, and for good after (they stay public buildings). The village: while a Games is being prepared (each
 * Games needs a new one). The monument: once the city has a Games medal. The neighborhood is never placed.
 * commands/PlaceBuildingCommand.ts refuses on this; the toolbar lists by it (sim/games.ts gamesToolShown).
 */
export function gamesBuildingAllowed(world: World, kind: number): boolean {
  if (!isGamesKind(kind)) return true;
  const e = world.bigEvent?.kind === 'games' ? world.bigEvent : null;
  if (kind === BUILDING_AQUATICS || kind === BUILDING_ARENA) return e !== null || world.bigEventLog.games !== undefined;
  if (kind === BUILDING_VILLAGE) return e?.phase === 'preparing';
  if (kind === BUILDING_GAMES_MONUMENT) return monumentMedal(world) !== null;
  return false;
}

/** The first building of `kind`, or null. */
function first(world: World, kind: number): BuildingEntity | null {
  return world.buildings.find((b) => b.kind === kind) ?? null;
}

/** The athletes' village waiting for its Games (the empty one), or null. */
export function gamesVillage(world: World): BuildingEntity | null { return first(world, BUILDING_VILLAGE); }

/** What the Games need of a village before athletes can move in, in the order a player would fix them. */
export type VillageNeed = 'road' | 'power' | 'water' | 'sewage' | 'police' | 'fire' | 'school' | 'hospital';

/**
 * What the empty village still lacks ("needs power, water and services"): judged on its footprint as a landmark's
 * needs are, any tile will do. Empty list: ready. With no village, null.
 */
export function villageLacks(world: World): VillageNeed[] | null {
  const v = gamesVillage(world);
  if (!v) return null;
  const tiles = world.buildingTilesAt(v.tx, v.ty), L = world.layers;
  const lacks: VillageNeed[] = [];
  if (world.buildingAccessRoads(v.tx, v.ty).length === 0) lacks.push('road');
  const layers: [VillageNeed, ArrayLike<number>][] = [['power', L.power], ['water', L.water], ['sewage', L.sewage], ['police', L.police], ['fire', L.fireStation], ['school', L.school], ['hospital', L.hospital]];
  for (const [need, layer] of layers) if (!tiles.some((i) => layer[i] !== 0)) lacks.push(need);
  return lacks;
}

/**
 * THE VILLAGE BECOMES HOMES (for the event, when the Games end): the empty village turns into a neighborhood of
 * 5,000, in place. False with no empty village. Its residents arrive as the landmark rules let them (at once if it
 * has a road, power, water and services).
 * It emits 'villageHomes' { tx, ty }: CommandHistory then forgets the step that placed the village and every older
 * one, so an undo can neither take the homes away for the village's price nor bring the empty village back.
 */
export function openVillage(world: World): boolean {
  const v = gamesVillage(world);
  if (!v) return false;
  world.beforeEdit?.();
  const { width } = world.grid;
  for (const i of world.buildingTilesAt(v.tx, v.ty)) {
    world.layers.building[i] = BUILDING_VILLAGE_HOMES;
    world.grid.markDirty(i % width, (i - (i % width)) / width);
  }
  v.kind = BUILDING_VILLAGE_HOMES;
  world.invalidateIndex();
  world.events.emit('villageHomes', { tx: v.tx, ty: v.ty });
  return true;
}

/** What the village will bring when it becomes homes (villageNeeds): for the card's warning before the Games end. */
export interface VillageNeeds {
  /** The residents who would move in now: `upTo` at the occupancy its site gives (landmark rules). */
  residents: number;
  /** Its full capacity (5,000). */
  upTo: number;
  /** 0–1: what it would run at now (1 with everything; about 2/3 with a road, power and water but not all services; 0 without those). */
  occupancy: number;
  /** What keeps it below full (road, power, water, sewage, services, school, hospital, pollution, police), empty at full. */
  holdsBack: string[];
  /** The extra power, water and sewage those residents need (the units PowerSystem and the others count in). */
  power: number;
  water: number;
  sewage: number;
  /**
   * Which of the three the city doesn't have the spare for now (supply − demand), so the new homes would cause a
   * shortage. Judged on the full 5,000 (if anyone would come): they are charged for in the first moment, before the
   * services' seats settle.
   */
  short: ('power' | 'water' | 'sewage')[];
}

/**
 * What the empty village would bring if it became homes now: the residents (at the occupancy its site gives them), the
 * extra power, water and sewage, and which of those the city can't spare. The village is judged as the neighborhood it
 * becomes (BUILDING_VILLAGE_HOMES' row, on the same footprint). Null with no empty village.
 */
export function villageNeeds(world: World): VillageNeeds | null {
  const v = gamesVillage(world), row = landmarkRow(BUILDING_VILLAGE_HOMES);
  if (!v || !row) return null;
  const upTo = Math.max(0, row.capacity.residents ?? 0), { width, height } = world.grid;
  // Its schools, hospitals, police and fire stations: the seats its 5,000 would get if they moved in now, competing with
  // the homes and landmarks already seated (the empty village has none yet, and reach alone would read as met).
  const group = { anchor: v.ty * width + v.tx, tiles: footprintTiles(width, height, v.tx, v.ty, v.kind, v.rot ?? 0) ?? [], residents: upTo };
  const n = landmarkNeeds(world, v, row, (kind) => groupSeatsIfAdded(world, group, kind)), occ = n.occupancy;
  const levels = landmarkLevels(row);
  const all = (levels.homes + levels.jobs + levels.shops) * occ;   // as landmarkUtilityLevels counts a working landmark
  const power = Math.round(all * BALANCE.power.perDevLevel), water = Math.round(all * BALANCE.water.perDevLevel), sewage = Math.round(all * BALANCE.sewage.perDevLevel);
  const peak = (perLevel: number) => Math.round((levels.homes + levels.jobs + levels.shops) * perLevel);
  const s = world.stats, short: VillageNeeds['short'] = [];
  if (occ > 0 && s.powerSupply - s.powerDemand < peak(BALANCE.power.perDevLevel)) short.push('power');
  if (occ > 0 && s.waterSupply - s.waterDemand < peak(BALANCE.water.perDevLevel)) short.push('water');
  if (occ > 0 && s.sewageSupply - s.sewageDemand < peak(BALANCE.sewage.perDevLevel)) short.push('sewage');
  return { residents: Math.round(upTo * occ), upTo, occupancy: occ, holdsBack: n.needs.filter((x) => !x.met).map((x) => x.key), power, water, sewage, short };
}

/** The neighborhoods that villages became, oldest first. */
export function villageHomes(world: World): BuildingEntity[] { return world.buildings.filter((b) => b.kind === BUILDING_VILLAGE_HOMES); }

/** The medal the monument shows: the city's best at the Games, or null before it has one (no monument can be placed). */
export function monumentMedal(world: World): Medal | null { return bestMedal(world.bigEventLog.games); }

/**
 * AWARD THE MONUMENT (for the event, with the Games' result): the player may now place it, free, and a standing one
 * shows the best medal so far. This IS the event log's entry for the Games (bigEvents.recordMedal: one more held,
 * best kept), so an event that finishes through the shared rules has already done it: call one or the other, not both.
 * Returns the medal the monument shows now.
 */
export function awardMonument(world: World, medal: Medal): Medal {
  recordMedal(world, 'games', medal);
  const m = first(world, BUILDING_GAMES_MONUMENT);
  if (m) { const { width } = world.grid; for (const i of world.buildingTilesAt(m.tx, m.ty)) world.grid.markDirty(i % width, (i - (i % width)) / width); }
  return monumentMedal(world)!;
}

// Rule 9: the monument lifts the land round it by the city's best medal (BALANCE.games.monumentLift), wherever the
// player puts it; nothing before a medal (it can't be placed then anyway).
const LIFT = BALANCE.games.monumentLift;
setLeisureLandValue(BUILDING_GAMES_MONUMENT, (world) => { const m = monumentMedal(world); return m ? LIFT[m] : null; }, Math.max(LIFT.gold.radius, LIFT.silver.radius, LIFT.bronze.radius));

// Rule 9, the second part (owner, 2026-12-28, size S): the airport's passenger room and its arrivals × the best
// medal's multiplier (BALANCE.games.airportPrize), for any airport standing or built later. Exactly 1 with no medal,
// so a city without one is as before; nothing at all with no airport.
const AIR = BALANCE.games.airportPrize;
/** What the city's airport takes and sends is multiplied by now: 1 with no Games medal. */
export function airportPrize(world: World): number { const m = monumentMedal(world); return m ? AIR[m] : 1; }
setBuildingTrafficScale(BUILDING_AIRPORT, airportPrize);

const SKY_DAYS = 2;   // the sky number eases toward its target over about this many game days
const sky = new WeakMap<World, { anchor: number; v: number; tick: number }>();
/**
 * FOR THE ART: how much of the Games' prize the city's airport shows in the sky now, 0–1 (a city has one airport at
 * most: onePerCity). Exactly 0 with no Games medal (today's sky) or no airport; 1 at gold on a busy airport. It is the prize's share (bronze 0.29, silver 0.57, gold 1 at size S) × how
 * busy the airport is against its shipped room (passengers and arrivals a tick ÷ the row's own, at most 1), eased
 * over about two game days so it never jumps with a traffic pass. Graphics: flights per 70 s = 1 + 2 × this.
 */
export function airportSkyBoost(world: World): number {
  const b = first(world, BUILDING_AIRPORT);
  if (!b) { sky.delete(world); return 0; }
  const m = airportPrize(world), share = AIR.gold > 1 ? Math.max(0, Math.min(1, (m - 1) / (AIR.gold - 1))) : 0;
  let target = 0;
  if (share > 0) {
    const row = BALANCE.transit.buildings[BUILDING_AIRPORT], tr = buildingTripsAt(world, b.tx, b.ty);
    const room = (row?.takes?.visitors ?? 0) + (row?.sends?.shopping ?? 0) + (row?.sends?.jobs ?? 0);
    const now = tr ? (tr.takes.find((q) => q.market === 'visitors')?.trips ?? 0) + tr.sends.reduce((a, q) => a + q.trips, 0) : 0;
    target = room > 0 ? share * Math.min(1, now / room) : 0;
  }
  const anchor = b.ty * world.grid.width + b.tx, had = sky.get(world);
  if (!had || had.anchor !== anchor || target === 0) { sky.set(world, { anchor, v: target, tick: world.tick }); return target; }
  const dt = Math.max(0, world.tick - had.tick), k = 1 - Math.exp(-dt / (SKY_DAYS * BALANCE.ticksPerDay));
  const v = had.v + (target - had.v) * k;
  sky.set(world, { anchor, v, tick: world.tick });
  return v;
}

/** The monument standing, or null. */
export function gamesMonument(world: World): BuildingEntity | null { return first(world, BUILDING_GAMES_MONUMENT); }

/**
 * FOR THE ART. What each building looks like now:
 *   village   'empty' (built, waiting), 'games' (a Games is running: athletes in), 'homes' (a neighborhood);
 *   monument  its medal.
 */
export type VillageLook = 'empty' | 'games' | 'homes';
export function villageLook(world: World, b: BuildingEntity): VillageLook {
  if (b.kind === BUILDING_VILLAGE_HOMES) return 'homes';
  return world.bigEvent?.kind === 'games' && world.bigEvent.phase === 'running' ? 'games' : 'empty';
}
