// Service capacity (SERVICES_DESIGN.md): a school or hospital serves a limited
// number of residents within its reach. A home is covered only if it has a
// seat.
//
// The rule is a pure function of the map, with nothing saved:
//   - every (home, building) pair in reach is taken in order of road
//     distance, then building (by its anchor tile), then the order the
//     building's road walk reaches the home;
//   - going down that order, a home not yet seated takes a seat at the
//     building if the building has room for the whole home.
// So a home goes to its nearest building with room, overflow falls to the next
// nearest by itself, and the result does not depend on the order things were
// built in. When homes near a full building grow, the farthest seated homes
// lose their seats; there is no "keep my seat".
//
// A kind's capacity comes from BALANCE.service.capacity. 0 or missing means no
// limit: the kind is served by reach alone, as police, fire and parks are.
//
// A residential landmark is seated too, as one GROUP (sim/landmarkSeats.ts):
// where a building's walk in that order first meets a tile of its footprint,
// it takes whatever room the building has left, up to its residents still
// unseated. So it is split over the buildings around it, and competes with the
// homes for the same seats; a home still takes a seat whole or not at all.
//
// Pure: reads the world, changes nothing. ServiceSystem uses assignSeats() to
// decide which homes its school and hospital layers leave uncovered; the
// queries at the bottom are for the UI and the PC rule.

import type { World } from './World';
import { ZONE_R } from './constants';
import { BALANCE } from '../data/balance';
import { computeServiceCoverage, publishedReaches } from './systems/ServiceSystem';
import { isServiceCapstone, serviceBaseKind, serviceRange } from './capstones';
import type { SeatGroup } from './landmarkSeats';
import { landmarkSeatGroups } from './landmarkCapacity';

/** Residents a building of `kind` can serve; 0 = no limit (reach alone decides). */
export function serviceCapacity(kind: number): number {
  const c = (BALANCE.service.capacity as Record<number, number>)[kind];
  return c !== undefined && c > 0 && Number.isFinite(c) ? c : 0;
}

/** Whether `kind` serves a limited number of residents (a capacity is set). */
export function hasCapacity(kind: number): boolean {
  return serviceCapacity(kind) > 0;
}

/** What one building reaches: its tiles and each tile's distance in road steps. */
export interface BuildingReach {
  /** The building's anchor tile index. */
  anchor: number;
  tiles: Int32Array;
  /** Road steps from the building to the road tile each tile sits beside (parallel to `tiles`). */
  dist: Uint16Array;
  /** Residents this building can seat, if not its kind's capacity: Infinity for a service capstone (sim/capstones.ts). */
  room?: number;
}

/** The reach of a `kind` building at (tx, ty), with distances, by the same road walk coverage uses. */
export function buildingReach(world: World, tx: number, ty: number, kind: number, range?: number): BuildingReach {
  const dist = new Map<number, number>();
  const covered = computeServiceCoverage(world, tx, ty, kind, range, dist);
  const tiles = Int32Array.from(covered);
  const d = new Uint16Array(tiles.length);
  for (let k = 0; k < tiles.length; k++) d[k] = dist.get(tiles[k]) ?? 0;
  return { anchor: world.grid.idx(tx, ty), tiles, dist: d, ...(isServiceCapstone(kind) ? { room: Infinity } : {}) };
}

/** Residents of an occupied, non-abandoned home on tile `i`; 0 for anything else. */
export function homeResidents(world: World, i: number): number {
  const { zone, devLevel, abandoned } = world.layers;
  if (zone[i] !== ZONE_R || devLevel[i] === 0 || abandoned[i] !== 0) return 0;
  return BALANCE.growth.popPerLevel[devLevel[i]] ?? 0;
}

/** The outcome of seating a city's homes at the buildings of one kind. */
export interface Seating {
  /** Per building, in the order given: residents seated there. */
  seated: Float64Array;
  /** Per building: residents of homes it reaches that have no seat anywhere. */
  inReachUnseated: Float64Array;
  /** Home tile → index of the building it is seated at. */
  seatOf: Map<number, number>;
  /** Homes in reach of at least one building but seated nowhere: every building that reaches them is full. */
  full: Set<number>;
  /** Per landmark group (landmarkSeatGroups order): its residents with a place at one of these buildings. */
  groupSeated: Float64Array;
}

/**
 * Whether no home can be turned away: every building has room for all the
 * residents it reaches, so every home in reach is seated and coverage is plain
 * reach. One pass over the reach tiles, no sorting.
 */
export function nothingIsFull(world: World, reaches: readonly BuildingReach[], capacity: number): boolean {
  if (capacity <= 0) return true;
  if (landmarkSeatGroups(world).length > 0) return false;   // a landmark's residents count too: the full seating decides
  for (const r of reaches) {
    const room = r.room ?? capacity;
    if (room === Infinity) continue;
    let residents = 0;
    for (let k = 0; k < r.tiles.length; k++) {
      residents += homeResidents(world, r.tiles[k]);
      if (residents > room) return false;
    }
  }
  return true;
}

/**
 * The seating itself, without allocating per home. `seatAt` (one entry per
 * tile, filled with −1 by the caller) comes back holding, for every occupied
 * home in reach: the index into `reaches` of the building it is seated at,
 * or −2 if it has no seat. `seated` (one entry per building) comes back with
 * the residents seated at each. Returns how many homes were left without a seat.
 * With `groups` (landmarks, see the top of the file), `groupSeated` (one entry
 * per group) comes back with each group's residents that have a place.
 *
 * Each reach must list its tiles nearest first (as the road walk gives them),
 * so the order "distance, then building, then walk order" is had by taking
 * each building's tiles one distance at a time: no sorting.
 */
export function seatHomes(
  world: World, reaches: readonly BuildingReach[], capacity: number, seatAt: Int32Array, seated: Float64Array,
  groups: readonly SeatGroup[] = [], groupSeated?: Float64Array,
): number {
  const nB = reaches.length;
  seated.fill(0);
  groupSeated?.fill(0);
  if (nB === 0) return 0;
  // Landmark groups: which group a footprint tile is of, the residents each still has to seat, and which
  // buildings each has met already (a building gives a group one share, where its walk first meets it).
  let groupOf: Map<number, number> | null = null;
  let left: Float64Array | null = null, met: Uint8Array[] | null = null;
  if (groups.length > 0 && groupSeated) {
    groupOf = new Map();
    for (let g = 0; g < groups.length; g++) for (const t of groups[g].tiles) groupOf.set(t, g);
    left = Float64Array.from(groups, (g) => Math.max(0, g.residents));
    met = groups.map(() => new Uint8Array(nB));
  }
  // Buildings are taken by anchor tile so the order they were built in cannot matter.
  const byAnchor = reaches.map((_, k) => k).sort((x, y) => reaches[x].anchor - reaches[y].anchor);
  const { zone, devLevel, abandoned } = world.layers;
  const popPerLevel = BALANCE.growth.popPerLevel;
  const kindRoom = capacity > 0 ? capacity : Infinity;
  const next = new Int32Array(nB);
  let unseated = 0;
  for (let d = 0, open = nB; open > 0; d++) {
    open = 0;
    for (let r = 0; r < nB; r++) {
      const b = byAnchor[r];
      const tiles = reaches[b].tiles, dist = reaches[b].dist, len = tiles.length;
      const room = reaches[b].room ?? kindRoom;
      let k = next[b];
      while (k < len && dist[k] <= d) {
        const i = tiles[k++];
        if (groupOf !== null) {
          const g = groupOf.get(i);
          if (g !== undefined) {
            if (met![g][b] === 0) {
              met![g][b] = 1;
              const take = Math.min(left![g], room - seated[b]);
              if (take > 0) { seated[b] += take; left![g] -= take; groupSeated![g] += take; }
            }
            continue;
          }
        }
        const at = seatAt[i];
        if (at >= 0) continue;
        if (zone[i] !== ZONE_R || devLevel[i] === 0 || abandoned[i] !== 0) continue;
        const pop = popPerLevel[devLevel[i]] ?? 0;
        if (pop === 0) continue;
        if (seated[b] + pop > room) {
          if (at === -1) { seatAt[i] = -2; unseated++; }
          continue;
        }
        seated[b] += pop;
        seatAt[i] = b;
        if (at === -2) unseated--;
      }
      next[b] = k;
      if (k < len) open++;
    }
  }
  return unseated;
}

/**
 * Seat the city's homes at these buildings (all of one kind), each serving up
 * to `capacity` residents (0 = no limit). See the top of the file for the rule.
 */
export function assignSeats(world: World, reaches: readonly BuildingReach[], capacity: number): Seating {
  const nB = reaches.length;
  const seated = new Float64Array(nB);
  const inReachUnseated = new Float64Array(nB);
  const seatOf = new Map<number, number>();
  const full = new Set<number>();
  const groups = landmarkSeatGroups(world);
  const groupSeated = new Float64Array(groups.length);
  if (nB === 0) return { seated, inReachUnseated, seatOf, full, groupSeated };

  const seatAt = new Int32Array(world.grid.width * world.grid.height).fill(-1);
  seatHomes(world, reaches, capacity, seatAt, seated, groups, groupSeated);
  for (let b = 0; b < nB; b++) {
    const tiles = reaches[b].tiles;
    for (let k = 0; k < tiles.length; k++) {
      const i = tiles[k], at = seatAt[i];
      if (at === b) seatOf.set(i, b);
      else if (at === -2) {
        // No seat anywhere: counted against each building that reaches the home.
        full.add(i);
        inReachUnseated[b] += homeResidents(world, i);
      }
    }
  }
  return { seated, inReachUnseated, seatOf, full, groupSeated };
}

// ── Queries for the UI and the PC rule ──────────────────────────────────────

interface KindSeating {
  edits: number; day: number; range: number; capacity: number;
  reaches: BuildingReach[];
  seating: Seating;
  /** Building anchor → its index in `reaches`. */
  indexOf: Map<number, number>;
  /** coverageTiles' answer for this seating, made when first asked. */
  tiles?: Uint8Array;
}

const cache = new WeakMap<World, Map<number, KindSeating>>();

/** The seating of every standing building of `kind`, remembered until the map changes or the game day ends. */
function kindSeating(world: World, kind: number): KindSeating {
  let byKind = cache.get(world);
  if (!byKind) { byKind = new Map(); cache.set(world, byKind); }
  kind = serviceBaseKind(kind);   // a service capstone is seated with the small buildings of its kind
  const range = BALANCE.service.coverageRange[kind] ?? -1;
  const capacity = serviceCapacity(kind);
  const day = Math.floor(world.tick / BALANCE.ticksPerDay);
  const have = byKind.get(kind);
  if (have && have.edits === world.grid.edits && have.day === day && have.range === range && have.capacity === capacity) return have;

  // The walk ServiceSystem made for this map (same tiles, order and distances), when it is still the map as it is.
  const walked = publishedReaches(world)?.kinds.get(kind);
  const reaches: BuildingReach[] = walked && walked.capacity === capacity ? walked.reaches : [];
  const indexOf = new Map<number, number>();
  if (reaches.length > 0) for (let k = 0; k < reaches.length; k++) indexOf.set(reaches[k].anchor, k);
  else for (const b of world.buildings) {
    if (serviceBaseKind(b.kind) !== kind) continue;
    const r = buildingReach(world, b.tx, b.ty, b.kind);
    indexOf.set(r.anchor, reaches.length);
    reaches.push(r);
  }
  const fresh = { edits: world.grid.edits, day, range, capacity, reaches, seating: assignSeats(world, reaches, capacity), indexOf };
  byKind.set(kind, fresh);
  return fresh;
}

/** How full a service building is. */
export interface BuildingSeats {
  /** Residents it can serve; 0 = no limit. */
  capacity: number;
  /** Residents seated at it now. */
  seated: number;
  /** Residents of homes it reaches that have no seat anywhere (it and every other in reach are full). */
  inReachUnseated: number;
}

/**
 * How full the service building standing at (tx, ty) is (any of its tiles
 * will do), or null if there is no service building there. For a kind with no
 * capacity, `seated` is the residents nearer to it than to any other of its
 * kind, and nobody is unseated.
 */
export function buildingSeats(world: World, tx: number, ty: number): BuildingSeats | null {
  if (!world.grid.inBounds(tx, ty)) return null;
  const at = world.buildingAnchorAt(world.grid.idx(tx, ty));
  if (at < 0) return null;
  const kind = world.layers.building[at];
  if (serviceRange(kind) === undefined) return null;
  const s = kindSeating(world, kind);
  const b = s.indexOf.get(at);
  if (b === undefined) return null;
  return { capacity: s.reaches[b].room === Infinity ? 0 : s.capacity, seated: s.seating.seated[b], inReachUnseated: s.seating.inReachUnseated[b] };
}

/** Where a home is served for one kind of service. */
export interface HomeSeat {
  /** The tile of the building it is seated at, or null if it has no seat. */
  seatedAt: { tx: number; ty: number } | null;
  /** Why it has no seat: no building of the kind reaches it, or every one that does is full. Null when seated. */
  reason: 'outOfReach' | 'full' | null;
}

/** Where the home on (tx, ty) is served for `kind`, or null if the tile is not an occupied home. */
export function homeSeat(world: World, tx: number, ty: number, kind: number): HomeSeat | null {
  if (!world.grid.inBounds(tx, ty)) return null;
  const i = world.grid.idx(tx, ty);
  if (homeResidents(world, i) === 0) return null;
  const s = kindSeating(world, kind);
  const b = s.seating.seatOf.get(i);
  if (b !== undefined) {
    const a = s.reaches[b].anchor, w = world.grid.width;
    return { seatedAt: { tx: a % w, ty: (a - (a % w)) / w }, reason: null };
  }
  return { seatedAt: null, reason: s.seating.full.has(i) ? 'full' : 'outOfReach' };
}

/** coverageTiles' values: a tile no building reaches, one in some building's reach, a home no building reaches, a home whose buildings are all full. */
export const COVER_NONE = 0, COVER_IN = 1, COVER_HOME_OUT = 2, COVER_HOME_FULL = 3;

/**
 * For the coverage views (render/coverageView.ts): per map tile, COVER_IN where some building of `kind` reaches it,
 * COVER_HOME_OUT on an occupied home no building reaches, COVER_HOME_FULL on one in reach whose every building is
 * full (schools, hospitals), else COVER_NONE. The same array is returned until the answer may change (the map, the
 * game day), so a caller can keep what it made from it.
 */
export function coverageTiles(world: World, kind: number): Uint8Array {
  const s = kindSeating(world, kind);
  if (s.tiles) return s.tiles;
  const n = world.grid.width * world.grid.height, t = new Uint8Array(n);
  for (const r of s.reaches) for (let k = 0; k < r.tiles.length; k++) t[r.tiles[k]] = COVER_IN;
  for (let i = 0; i < n; i++) {
    if (world.layers.zone[i] !== ZONE_R || homeResidents(world, i) === 0 || s.seating.seatOf.has(i)) continue;
    if (s.seating.full.has(i)) t[i] = COVER_HOME_FULL;
    else if (t[i] !== COVER_IN) t[i] = COVER_HOME_OUT;
  }
  s.tiles = t;
  return t;
}

/** The anchor tiles of every standing building seated with `kind` (a service capstone counts with its small kind). */
export function serviceAnchors(world: World, kind: number): number[] {
  return kindSeating(world, kind).reaches.map((r) => r.anchor);
}

/** The tiles reached by the buildings of `kind` whose anchor is not in `known` (the ones opened since `known` was taken). */
export function reachOfOthers(world: World, kind: number, known: ReadonlySet<number>): Set<number> {
  const out = new Set<number>();
  for (const r of kindSeating(world, kind).reaches) {
    if (known.has(r.anchor)) continue;
    for (let k = 0; k < r.tiles.length; k++) out.add(r.tiles[k]);
  }
  return out;
}

// ── What-if: opening or closing one building ────────────────────────────────

/** How the city's seats would change if one building of a kind opened or closed. */
export interface SeatChange {
  /** Homes (tile indices) with no seat now that would have one. */
  gained: number[];
  /** Homes seated now that would have none. Homes that only move to another building are in neither list. */
  lost: number[];
  gainedResidents: number;
  lostResidents: number;
  /** Opening only: residents the new building itself would seat (some may come from other buildings). */
  seatedAtNew: number;
}

let lastChange: { world: World; edits: number; tick: number; key: string; change: SeatChange } | null = null;

function seatChange(world: World, kind: number, key: string, alter: (reaches: BuildingReach[]) => { reaches: BuildingReach[]; added: number }): SeatChange {
  const capacity = serviceCapacity(serviceBaseKind(kind));
  const memoKey = kind + ':' + capacity + ':' + (serviceRange(kind) ?? -1) + ':' + key;
  if (lastChange && lastChange.world === world && lastChange.edits === world.grid.edits && lastChange.tick === world.tick && lastChange.key === memoKey) {
    return lastChange.change;
  }
  const standing = kindSeating(world, kind).reaches;
  // Both seatings are taken now, from the same homes, so only the building makes the difference.
  const before = assignSeats(world, standing, capacity);
  const { reaches, added } = alter(standing);
  const after = assignSeats(world, reaches, capacity);
  const change: SeatChange = { gained: [], lost: [], gainedResidents: 0, lostResidents: 0, seatedAtNew: added >= 0 ? after.seated[added] : 0 };
  for (const i of after.seatOf.keys()) {
    if (!before.seatOf.has(i)) { change.gained.push(i); change.gainedResidents += homeResidents(world, i); }
  }
  for (const i of before.seatOf.keys()) {
    if (!after.seatOf.has(i)) { change.lost.push(i); change.lostResidents += homeResidents(world, i); }
  }
  change.gained.sort((a, b) => a - b);
  change.lost.sort((a, b) => a - b);
  lastChange = { world, edits: world.grid.edits, tick: world.tick, key: memoKey, change };
  return change;
}

/**
 * How seats would change if a `kind` building opened at (tx, ty). The answer
 * for the tile last asked about is remembered for the rest of the tick, so a
 * hover priced every frame costs one seating.
 */
export function seatsIfOpened(world: World, tx: number, ty: number, kind: number): SeatChange {
  return seatChange(world, kind, 'open:' + world.grid.idx(tx, ty), (standing) => ({
    reaches: [...standing, buildingReach(world, tx, ty, kind)], added: standing.length,
  }));
}

/**
 * The residents of `group` (a landmark not yet in the city: the Games' village before it becomes homes) who would have a
 * place at a `kind` building if it joined the seating now, with the city's homes and landmarks as they are. Null when
 * the kind has no capacity (reach decides) or none of it stands.
 */
export function groupSeatsIfAdded(world: World, group: SeatGroup, kind: number): { seated: number; residents: number } | null {
  const capacity = serviceCapacity(serviceBaseKind(kind));
  if (!(capacity > 0) || !(group.residents > 0)) return null;
  const reaches = kindSeating(world, kind).reaches;
  if (reaches.length === 0) return { seated: 0, residents: group.residents };
  const groups = [...landmarkSeatGroups(world).filter((g) => g.anchor !== group.anchor), group];
  const groupSeated = new Float64Array(groups.length);
  const seatAt = new Int32Array(world.grid.width * world.grid.height).fill(-1);
  seatHomes(world, reaches, capacity, seatAt, new Float64Array(reaches.length), groups, groupSeated);
  return { seated: Math.min(group.residents, groupSeated[groups.length - 1]), residents: group.residents };
}

/** How seats would change if the `kind` building anchored at tile index `anchor` closed. */
export function seatsIfClosed(world: World, anchor: number, kind: number): SeatChange {
  return seatChange(world, kind, 'close:' + anchor, (standing) => ({
    reaches: standing.filter((r) => r.anchor !== anchor), added: -1,
  }));
}
