// Who lives where, and what each place feels like (NEIGHBORHOODS_DESIGN.md, owner 2026-12-30). ?debug=true only:
// main.ts adds PeopleSystem to the tick only then. NOTHING IN THE SIMULATION READS THIS, it draws nothing from
// world.rng, it emits nothing and it is not saved: a city played with debug off is exactly the one it always was.
//
// FOR OTHER CODE (all null / 0 / empty while it is not running; in a test or a tool call settlePeople(world) first):
//   peopleAt(world, tx, ty)     the residents there, as shares of the eight groups; null where nobody lives
//   touristsAt(world, tx, ty)   how much of a draw it is for visitors, 0 to 1 (they don't live there)
//   feelAt(world, tx, ty)       { feel, strength }; 'everyday' is a feel, strength 0; null where hardly anything stands
//   peopleMap(world)            all of it by patch, for drawing, with a `version` that moves only when it looks different
//   feelClusters(world)         connected places of one feel, biggest first, with a spot for a label
//
// How it works. The unit is the districts' PATCH, 4 × 4 tiles.
//   Goal       Every few days (PEOPLE.lookEveryDays) each patch is measured: land value, shops, towers, traffic, parks,
//              how far to a station, the university, water, industry… Each group wants different things (`wants`), and
//              there is only so much of each group in the city (`groupSizes`). Everyone is shared out so that every home
//              is filled and every group is as big as it is: each group has a `pull`, turned up or down until it fits.
//   Moving in  The live mix then eases toward that goal, a day at a time, so a new station changes who lives round it
//              over a few real minutes. A patch with its first homes starts at its goal; so does a city just loaded.
//   Feel       Scored from the live mix round a place and what stands there, eased the same way. A place keeps its feel
//              until another is clearly stronger, so nothing flickers.
//
// RULE (owner): no group, place or picture is based on race, ethnicity or where people come from, or on a stand-in
// for them. Crime and schooling are not read either: they can't tell places apart in a well-run city.

import { PEOPLE } from '../data/people';
import { BALANCE } from '../data/balance';
import { runSteps, type Steps, type System } from './Scheduler';
import { suburbSteps } from './suburbs';
import { changeDay, changeFeel, changeLikings, doneUpRank, loadFeel, peopleChangeOn, restChange } from './peopleChange';
import type { World } from './World';
import {
  BUILDING_AQUATICS, BUILDING_ARENA, BUILDING_BEACH_PARK, BUILDING_BIG_PARK, BUILDING_DRIVE_IN, BUILDING_FAIRGROUND,
  BUILDING_GAMES_MONUMENT, BUILDING_LIDO, BUILDING_MID_PARK, BUILDING_MUSEUM, BUILDING_PARK, BUILDING_STADIUM,
  BUILDING_STADIUM_SMALL, BUILDING_STATION, BUILDING_STATION_ELEVATED, BUILDING_STATION_L, BUILDING_SUBWAY_CROSS,
  BUILDING_SUBWAY_STATION, BUILDING_UNIVERSITY, TERRAIN_WATER, ZONE_C, ZONE_I, ZONE_R,
} from './constants';

export const RESIDENTS = ['students', 'singles', 'artists', 'techies', 'working', 'comfortable', 'wealthy', 'shopkeepers'] as const;
export type Resident = typeof RESIDENTS[number];
export type ResidentMix = Record<Resident, number>;
/** 'everyday' first: it is feel number 0 in PeopleMap.feel. */
export const FEELS = ['everyday', 'industrial', 'college', 'nightlife', 'hipster', 'gentrified', 'food', 'bougie', 'tourist', 'suburb'] as const;
export type Feel = typeof FEELS[number];

const NG = RESIDENTS.length, NF = FEELS.length, P = 4;
const [STU, SIN, ART, TEC, WOR, COM, WEA, KEY] = [0, 1, 2, 3, 4, 5, 6, 7];

/** What stands at a place, as the feel reads it (each 0 to about 1), eased like the mix. */
const PLACE = ['industry', 'shops', 'nearIndustry', 'water', 'tourists', 'space', 'loose'] as const;
const NP = PLACE.length;
const [P_IND, P_SHOP, P_NEAR_IND, P_WATER, P_TOUR, P_SPACE, P_LOOSE] = [0, 1, 2, 3, 4, 5, 6];

export interface PeopleMap {
  /** A patch is `size` tiles square; arrays are by patch, py * cols + px. */
  size: number; cols: number; rows: number;
  /** Shares of the groups, RESIDENTS.length a patch; all 0 where nobody lives. */
  mix: Float32Array;
  /** The biggest group (an index into RESIDENTS), or 255 where nobody lives. */
  top: Uint8Array;
  /** An index into FEELS, or 255 where hardly anything stands; and how strong it is, 0 to 255. */
  feel: Uint8Array; strength: Uint8Array;
  /** Visitors, 0 to 255. */
  tourists: Uint8Array;
  /** Goes up when a top group or a feel changes anywhere, or a strength by a step you could see. */
  version: number;
}
export interface FeelCluster { feel: Feel; patches: number; /** A spot for its label, in tiles, inside the cluster. */ x: number; y: number }

interface State extends PeopleMap {
  n: number;
  /** 1: people live there; 1: it has a feel. */
  lives: Uint8Array; built: Uint8Array;
  goalMix: Float32Array;
  /** The mix of everyone round about (what the feel reads, shops included), and what stands there. */
  round: Float32Array; goalRound: Float32Array; place: Float32Array; goalPlace: Float32Array;
  pull: Float64Array;
  sizes: Float64Array;
  job: Steps | null;
  settled: boolean; lookedOn: number;
  clusters: { version: number; list: FeelCluster[] } | null;
}
const states = new WeakMap<World, State>();

// ── Reading it ───────────────────────────────────────────────────────────────────────────────────────────

const running = (world: World): State | null => { const s = states.get(world); return s?.settled ? s : null; };
const patchAt = (world: World, s: State, tx: number, ty: number): number =>
  tx < 0 || ty < 0 || tx >= world.grid.width || ty >= world.grid.height ? -1 : Math.floor(ty / P) * s.cols + Math.floor(tx / P);

export function peopleAt(world: World, tx: number, ty: number): ResidentMix | null {
  const s = running(world), q = s ? patchAt(world, s, tx, ty) : -1;
  if (!s || q < 0 || s.top[q] === 255) return null;
  const out = {} as ResidentMix;
  RESIDENTS.forEach((g, j) => { out[g] = s.mix[q * NG + j]; });
  return out;
}

export function touristsAt(world: World, tx: number, ty: number): number {
  const s = running(world), q = s ? patchAt(world, s, tx, ty) : -1;
  return s && q >= 0 ? s.tourists[q] / 255 : 0;
}

export function feelAt(world: World, tx: number, ty: number): { feel: Feel; strength: number } | null {
  const s = running(world), q = s ? patchAt(world, s, tx, ty) : -1;
  return s && q >= 0 && s.feel[q] !== 255 ? { feel: FEELS[s.feel[q]], strength: s.strength[q] / 255 } : null;
}

export const peopleMap = (world: World): Readonly<PeopleMap> | null => running(world);

/** Each group's share of the whole city, as it is meant to be (they don't add up to a place you can point at). */
export function cityPeople(world: World): ResidentMix | null {
  const s = running(world);
  return s ? Object.fromEntries(RESIDENTS.map((g, j) => [g, s.sizes[j]])) as ResidentMix : null;
}

export function feelClusters(world: World): readonly FeelCluster[] {
  const s = running(world);
  if (!s) return [];
  if (s.clusters?.version === s.version) return s.clusters.list;
  const seen = new Uint8Array(s.n), list: FeelCluster[] = [];
  for (let q0 = 0; q0 < s.n; q0++) {
    const f = s.feel[q0];
    if (seen[q0] || f === 0 || f === 255) continue;
    const group = [q0];
    seen[q0] = 1;
    let sx = 0, sy = 0;
    for (let head = 0; head < group.length; head++) {
      const q = group[head], x = q % s.cols, y = (q - x) / s.cols;
      sx += x; sy += y;
      if (x > 0 && !seen[q - 1] && s.feel[q - 1] === f) { seen[q - 1] = 1; group.push(q - 1); }
      if (x < s.cols - 1 && !seen[q + 1] && s.feel[q + 1] === f) { seen[q + 1] = 1; group.push(q + 1); }
      if (y > 0 && !seen[q - s.cols] && s.feel[q - s.cols] === f) { seen[q - s.cols] = 1; group.push(q - s.cols); }
      if (y < s.rows - 1 && !seen[q + s.cols] && s.feel[q + s.cols] === f) { seen[q + s.cols] = 1; group.push(q + s.cols); }
    }
    // The patch nearest the middle: a bent cluster's middle may lie outside it.
    const mx = sx / group.length, my = sy / group.length;
    let best = q0, bestD = Infinity;
    for (const q of group) { const x = q % s.cols, d = (x - mx) ** 2 + ((q - x) / s.cols - my) ** 2; if (d < bestD) { bestD = d; best = q; } }
    list.push({ feel: FEELS[f], patches: group.length, x: (best % s.cols + 0.5) * P, y: (Math.floor(best / s.cols) + 0.5) * P });
  }
  list.sort((a, b) => b.patches - a.patches || a.y - b.y || a.x - b.x);
  s.clusters = { version: s.version, list };
  return list;
}

// ── Measuring the city ───────────────────────────────────────────────────────────────────────────────────

const setOf = (...kinds: number[]): Uint8Array => { const a = new Uint8Array(256); for (const k of kinds) a[k] = 1; return a; };
const GREENS = setOf(BUILDING_PARK, BUILDING_BIG_PARK, BUILDING_BEACH_PARK, BUILDING_MID_PARK);
const BIG_PARKS = setOf(BUILDING_BIG_PARK, BUILDING_BEACH_PARK, BUILDING_MID_PARK, BUILDING_LIDO);
const STATIONS = setOf(BUILDING_STATION, BUILDING_STATION_L, BUILDING_STATION_ELEVATED, BUILDING_SUBWAY_STATION, BUILDING_SUBWAY_CROSS);
const VENUES = setOf(BUILDING_MUSEUM, BUILDING_STADIUM, BUILDING_STADIUM_SMALL, BUILDING_AQUATICS, BUILDING_ARENA, BUILDING_DRIVE_IN);
const BEACHES = setOf(BUILDING_BEACH_PARK, BUILDING_LIDO);
/** What visitors come to see: the landmarks (kinds 39–59, sim/landmarks.ts) and the one-of-a-kind venues. */
const SIGHTS = setOf(...Array.from({ length: 21 }, (_, k) => 39 + k), BUILDING_MUSEUM, BUILDING_STADIUM, BUILDING_STADIUM_SMALL,
  BUILDING_FAIRGROUND, BUILDING_AQUATICS, BUILDING_ARENA, BUILDING_GAMES_MONUMENT, BUILDING_DRIVE_IN);

const clamp01 = (v: number): number => Math.max(0, Math.min(1, v));

/** Tile sums and distances over the part of the map with a city on it, read at the patches' middles. Scratch is reused. */
class Survey {
  private readonly sums: Float64Array;
  private readonly far: Float32Array;
  private readonly W: number; private readonly x0: number; private readonly y0: number; private readonly w: number; private readonly h: number;
  private readonly cx: Int32Array; private readonly cy: Int32Array;
  constructor(W: number, x0: number, y0: number, w: number, h: number, cx: Int32Array, cy: Int32Array) {
    this.W = W; this.x0 = x0; this.y0 = y0; this.w = w; this.h = h; this.cx = cx; this.cy = cy;
    this.sums = new Float64Array((w + 1) * (h + 1));
    this.far = new Float32Array(w * h);
  }

  /** The sum of `value` over the square of `radius` round each patch's middle. */
  around(value: (i: number) => number, radius: number): Float32Array {
    const { W, x0, y0, w, h, sums, cx, cy } = this, out = new Float32Array(cx.length), S = w + 1;
    for (let y = 0; y < h; y++) {
      let row = 0;
      for (let x = 0, i = (y0 + y) * W + x0; x < w; x++, i++) { row += value(i); sums[(y + 1) * S + x + 1] = sums[y * S + x + 1] + row; }
    }
    for (let m = 0; m < out.length; m++) {
      const x = cx[m] - x0, y = cy[m] - y0;
      const a = Math.max(0, x - radius), b = Math.max(0, y - radius), c = Math.min(w, x + radius + 1), d = Math.min(h, y + radius + 1);
      out[m] = sums[d * S + c] - sums[b * S + c] - sums[d * S + a] + sums[b * S + a];
    }
    return out;
  }

  /** Tiles from each patch's middle to the nearest tile that `is` one, straight over anything (999: none). */
  toNearest(is: (i: number) => boolean): Float32Array {
    const { W, x0, y0, w, h, far, cx, cy } = this, D = Math.SQRT2;
    for (let y = 0; y < h; y++) for (let x = 0, k = y * w, i = (y0 + y) * W + x0; x < w; x++, k++, i++) {
      let v = is(i) ? 0 : 999;
      if (v) {
        if (x > 0) v = Math.min(v, far[k - 1] + 1);
        if (y > 0) {
          v = Math.min(v, far[k - w] + 1);
          if (x > 0) v = Math.min(v, far[k - w - 1] + D);
          if (x < w - 1) v = Math.min(v, far[k - w + 1] + D);
        }
      }
      far[k] = v;
    }
    for (let y = h - 1; y >= 0; y--) for (let x = w - 1, k = y * w + x; x >= 0; x--, k--) {
      let v = far[k];
      if (v === 0) continue;
      if (x < w - 1) v = Math.min(v, far[k + 1] + 1);
      if (y < h - 1) {
        v = Math.min(v, far[k + w] + 1);
        if (x < w - 1) v = Math.min(v, far[k + w + 1] + D);
        if (x > 0) v = Math.min(v, far[k + w - 1] + D);
      }
      far[k] = v;
    }
    const out = new Float32Array(cx.length);
    for (let m = 0; m < out.length; m++) out[m] = far[(cy[m] - y0) * w + cx[m] - x0];
    return out;
  }
}

/**
 * Each value's place among the `on` ones, 0 to 1. Where they span less than `spread` a place means little: it is
 * flattened toward the middle, or for a `count` (towers, shops) toward 0, and none of it is always 0.
 */
function ranked(v: Float32Array, on: readonly number[], spread: number, count = false): Float32Array {
  const out = new Float32Array(v.length), sorted = Float32Array.from(on, (m) => v[m]).sort(), M = sorted.length;
  if (M === 0) return out;
  const firm = Math.min(1, (sorted[Math.floor(0.95 * (M - 1))] - sorted[Math.floor(0.05 * (M - 1))]) / spread);
  const bound = (x: number, after: boolean): number => {
    let lo = 0, hi = M;
    while (lo < hi) { const k = (lo + hi) >> 1; if (sorted[k] < x || (after && sorted[k] === x)) lo = k + 1; else hi = k; }
    return lo;
  };
  for (const m of on) {
    out[m] = count ? firm * bound(v[m], false) / M
      : 0.5 + ((bound(v[m], false) + bound(v[m], true)) / 2 / M - 0.5) * firm;   // ties share their middle place
  }
  return out;
}

/**
 * How big each group is in this city, as shares: small towns are mostly families, students follow the universities, and
 * the more of the homes have a station close by (`transit`, 0 to 1) the more young singles and techies come.
 */
export function groupSizes(population: number, universities: number, transit = 0): Float64Array {
  const S = PEOPLE.supply, out = new Float64Array(NG), pop = Math.max(1, population);
  const city = clamp01(Math.log(pop / S.town) / Math.log(S.city / S.town));
  out[STU] = S.students.base + Math.min(S.students.most, universities * S.students.perUniversity / pop);
  out[SIN] = S.singles.base + S.singles.city * city + S.singles.stations * transit;
  out[ART] = S.artists.base + S.artists.city * city;
  out[TEC] = S.techies.base + S.techies.city * city + S.techies.stations * transit;
  out[WEA] = S.wealthy.base + S.wealthy.city * city;
  out[KEY] = S.shopkeepers.base + S.shopkeepers.city * city;
  const families = 1 - out.reduce((a, b) => a + b, 0);
  out[WOR] = families * S.workingShare; out[COM] = families * (1 - S.workingShare);
  return out;
}

/** Work out where everyone would like to end up, into the state's goals, in pieces of a few ms. */
function* lookSteps(world: World, s: State): Steps {
  const L = world.layers, W = world.grid.width, H = world.grid.height, { n, cols, rows } = s;
  const dev = (i: number, z: number): boolean => L.zone[i] === z && L.devLevel[i] > 0 && !L.abandoned[i];
  const is = (set: Uint8Array) => (i: number): boolean => set[L.building[i]] === 1;

  // Which patches have homes, and which have enough standing on them to feel like something.
  const units = new Float32Array(n), lots = new Uint8Array(n), works = new Uint8Array(n);
  const { zoned, zonedCount } = world.index;
  for (let k = 0; k < zonedCount; k++) {
    const i = zoned[k];
    if (L.devLevel[i] === 0 || L.abandoned[i]) continue;
    const x = i % W, q = Math.floor((i - x) / W / P) * cols + Math.floor(x / P);
    lots[q]++;
    if (L.zone[i] === ZONE_I) works[q]++;
    else if (L.zone[i] === ZONE_R) units[q] += L.devLevel[i] === 4 ? 5 : L.devLevel[i];
  }
  const ids: number[] = [], homes: number[] = [];
  let x0 = W, y0 = H, x1 = 0, y1 = 0;
  for (let q = 0; q < n; q++) {
    const home = units[q] >= PEOPLE.minHomes;
    if (!home && lots[q] < PEOPLE.minLots) continue;
    if (home) homes.push(ids.length);
    ids.push(q);
    const x = (q % cols) * P, y = Math.floor(q / cols) * P;
    x0 = Math.min(x0, x); y0 = Math.min(y0, y); x1 = Math.max(x1, x + P); y1 = Math.max(y1, y + P);
  }
  const C = ids.length;
  if (C === 0) { s.lives.fill(0); s.built.fill(0); s.goalMix.fill(0); s.goalRound.fill(0); s.goalPlace.fill(0); return; }
  const PAD = 24;   // what lies this far outside the city still counts (water, a station, an airport's edge)
  x0 = Math.max(0, x0 - PAD); y0 = Math.max(0, y0 - PAD); x1 = Math.min(W, x1 + PAD); y1 = Math.min(H, y1 + PAD);
  const cx = Int32Array.from(ids, (q) => Math.min(W - 1, (q % cols) * P + 2)), cy = Int32Array.from(ids, (q) => Math.min(H - 1, Math.floor(q / cols) * P + 2));
  const survey = new Survey(W, x0, y0, x1 - x0, y1 - y0, cx, cy);
  yield;

  const dUni = survey.toNearest((i) => L.building[i] === BUILDING_UNIVERSITY); yield;
  const dInd = survey.toNearest((i) => dev(i, ZONE_I)); yield;
  // Artists also see factories that stand empty (sim/peopleChange.ts, only while it is on).
  const dOld = peopleChangeOn() ? survey.toNearest((i) => L.zone[i] === ZONE_I && L.devLevel[i] > 0) : dInd;
  if (dOld !== dInd) yield;
  const dWater = survey.toNearest((i) => L.terrain[i] === TERRAIN_WATER); yield;
  const dPark = survey.toNearest(is(BIG_PARKS)); yield;
  const dStn = survey.toNearest(is(STATIONS)); yield;
  const dFree = survey.toNearest((i) => L.freeway[i] !== 0); yield;
  const dVenue = survey.toNearest(is(VENUES)); yield;
  const dSight = survey.toNearest(is(SIGHTS)); yield;
  const dBeach = survey.toNearest(is(BEACHES)); yield;
  const shops = survey.around((i) => (dev(i, ZONE_C) ? 1 : 0), 7); yield;
  const homesNear = survey.around((i) => (dev(i, ZONE_R) ? 1 : 0), 7); yield;
  const towers = survey.around((i) => (L.devLevel[i] === 4 && L.zone[i] !== ZONE_I && !L.abandoned[i] ? 1 : 0), 6); yield;
  const shopTowers = survey.around((i) => (L.devLevel[i] === 4 && dev(i, ZONE_C) ? 1 : 0), 9); yield;
  const value = survey.around((i) => (dev(i, ZONE_R) ? L.landValue[i] : 0), 3); yield;
  const valued = survey.around((i) => (dev(i, ZONE_R) ? 1 : 0), 3); yield;
  const jams = survey.around((i) => (L.roadClass[i] ? L.congestion[i] : 0), 4); yield;
  const roads = survey.around((i) => (L.roadClass[i] ? 1 : 0), 4); yield;
  const greenery = survey.around((i) => (L.vegetation[i] || GREENS[L.building[i]] ? 1 : 0), 6); yield;
  // How open the land is (roads and water left out).
  const open = survey.around((i) => (L.terrain[i] !== TERRAIN_WATER && !L.roadClass[i] && !L.freeway[i] && (!L.building[i] || GREENS[L.building[i]]) && !(L.zone[i] && L.devLevel[i]) ? 1 : 0), 5); yield;
  const land = survey.around((i) => (L.terrain[i] !== TERRAIN_WATER && !L.roadClass[i] ? 1 : 0), 5); yield;
  // Homes standing in a suburb (sim/suburbs.ts: room, and nothing pushing them upward), as a share of a patch's homes.
  const suburb = yield* suburbSteps(world), loose = new Float32Array(n), houses = new Uint8Array(n);
  yield;
  const now = world.index;   // read again: ticks have passed since the first list
  for (let k = 0; k < now.zonedCount; k++) {
    const i = now.zoned[k];
    if (!dev(i, ZONE_R)) continue;
    const x = i % W, q = Math.floor((i - x) / W / P) * cols + Math.floor(x / P);
    houses[q]++; loose[q] += suburb[i];
  }

  const rent = new Float32Array(C), shopShare = new Float32Array(C), jam = new Float32Array(C), space = new Float32Array(C);
  for (let m = 0; m < C; m++) {
    rent[m] = value[m] / Math.max(1, valued[m]);
    shopShare[m] = shops[m] / Math.max(1, shops[m] + homesNear[m]);
    jam[m] = jams[m] / Math.max(1, roads[m]);
    space[m] = open[m] / Math.max(1, land[m]);
  }
  const R = PEOPLE.spread;
  const rRent = ranked(rent, homes, R.rent), rShop = ranked(shopShare, homes, R.shops, true), rTower = ranked(towers, homes, R.towers, true);
  const rJam = ranked(jam, homes, R.jam), rGreen = ranked(greenery, homes, R.green), rCore = ranked(shopTowers, homes, R.core, true);
  yield;

  // What each group makes of each place with homes: its wants, as a weight.
  const M = homes.length, K = new Float64Array(M * NG), u = new Float64Array(NG);
  const near = (d: Float32Array, m: number, r: number): number => Math.exp(-d[m] / r);
  for (let k = 0; k < M; k++) {
    const m = homes[k], e = doneUpRank(world, ids[m], rRent[m]), c = rShop[m], t = rTower[m], j = rJam[m], g = rGreen[m], core = rCore[m];
    const uni = near(dUni, m, 22), ind = near(dInd, m, 7), water = near(dWater, m, 7), park = near(dPark, m, 5), stn = near(dStn, m, 6), free = near(dFree, m, 6), venue = near(dVenue, m, 10);
    u[STU] = 5 * uni + 0.8 * stn + 0.6 * c - 1.2 * e;
    u[SIN] = 1.6 * c + 1.3 * t + 2.4 * stn + 0.8 * venue - 0.4 * e - 0.4 * ind;
    u[ART] = 3.2 * (dOld === dInd ? ind : near(dOld, m, 7)) + 0.7 * c + 0.8 * stn - 1.8 * e;
    u[TEC] = 1.5 * core + 1.9 * stn + 0.9 * e + 0.7 * t + 0.5 * c + 0.6 * uni + 0.5 * ind - 0.6 * j;
    u[WOR] = 0.7 * ind - 1.5 * e + 0.6 * j + 0.4 * free + 0.3 * (1 - c);
    u[COM] = 1.5 * (1 - c) + 0.8 * park + 0.7 * g + 0.5 * e - 1.6 * ind - 0.6 * j - 0.6 * t + 3.2 * Math.max(0, space[m] - 0.3);
    // Either the waterfront and the parks, or a tower downtown.
    u[WEA] = Math.max(2.2 * e + 2.4 * water + 0.9 * park + 0.6 * g - 2.2 * ind - 0.9 * j - 0.6 * free, 2.4 * e + 1.6 * core + 1.1 * t - ind - 0.6 * j - 0.3);
    u[KEY] = 3 * Math.max(0, 1 - Math.abs(shopShare[m] - 0.42) / 0.3) + 0.6 * stn - 1.5 * e - 2 * t - 0.4 * ind;   // not where the towers are: that is nightlife's
    changeLikings(world, ids[m], cols, u);   // how places change over the years (sim/peopleChange.ts): nothing while it is off
    for (let g2 = 0; g2 < NG; g2++) K[k * NG + g2] = Math.exp(u[g2] / PEOPLE.sharpness);
  }
  yield;

  // Share everyone out: turn each group's pull up or down until the homes are full and the groups the right size.
  let universities = 0;
  for (const b of world.buildings) if (b.kind === BUILDING_UNIVERSITY) universities++;
  let total = 0, served = 0;
  for (const m of homes) { total += units[ids[m]]; served += units[ids[m]] * clamp01((14 - dStn[m]) / 7); }
  const sizes = groupSizes(world.stats.population, universities, served / Math.max(1, total)), pull = s.pull, got = new Float64Array(NG);

  for (let round = 0; round < 300 && M > 0; round++) {
    got.fill(0);
    for (let k = 0; k < M; k++) {
      let z = 0;
      for (let j = 0; j < NG; j++) z += K[k * NG + j] * pull[j];
      const f = units[ids[homes[k]]] / z;
      for (let j = 0; j < NG; j++) got[j] += K[k * NG + j] * pull[j] * f;
    }
    let off = 0;
    for (let j = 0; j < NG; j++) { const r = sizes[j] * total / Math.max(1e-9, got[j]); off = Math.max(off, Math.abs(r - 1)); pull[j] *= r; }
    if (off < 0.002) break;
    if (round % 15 === 14) yield;
  }
  yield;

  // The mix by patch, blurred twice with the homes beside it.
  let mix = new Float32Array(n * NG);
  const lives = new Uint8Array(n);
  for (let k = 0; k < M; k++) {
    const q = ids[homes[k]];
    let z = 0;
    lives[q] = 1;
    for (let j = 0; j < NG; j++) z += K[k * NG + j] * pull[j];
    for (let j = 0; j < NG; j++) mix[q * NG + j] = K[k * NG + j] * pull[j] / z;
  }
  for (let pass = 0; pass < 2; pass++) {
    const from = mix;
    mix = new Float32Array(n * NG);
    for (const m of homes) {
      const q = ids[m], x = q % cols;
      const w = x > 0 && lives[q - 1] ? 1 : 0, e = x < cols - 1 && lives[q + 1] ? 1 : 0, a = q >= cols && lives[q - cols] ? 1 : 0, b = q + cols < n && lives[q + cols] ? 1 : 0;
      for (let j = 0; j < NG; j++) {
        const o = q * NG + j;
        mix[o] = (2 * from[o] + (w && from[o - NG]) + (e && from[o + NG]) + (a && from[o - cols * NG]) + (b && from[o + cols * NG])) / (2 + w + e + a + b);
      }
    }
  }
  yield;

  // Who is round about each place (a street of shops takes its feel from its neighbours), and what stands there.
  const round = new Float32Array(n * NG), place = new Float32Array(n * NP), built = new Uint8Array(n);
  for (let m = 0; m < C; m++) {
    if (m > 0 && m % 1024 === 0) yield;
    const q = ids[m];
    if (lots[q] < PEOPLE.minLots) continue;
    built[q] = 1;
    const px = q % cols, py = (q - px) / cols;
    let sum = 0;
    for (let dy = -3; dy <= 3; dy++) for (let dx = -3; dx <= 3; dx++) {
      const x = px + dx, y = py + dy, o = y * cols + x;
      if (x < 0 || y < 0 || x >= cols || y >= rows || !lives[o]) continue;
      const f = units[o] * Math.exp(-(dx * dx + dy * dy) / 2);
      sum += f;
      for (let j = 0; j < NG; j++) round[q * NG + j] += mix[o * NG + j] * f;
    }
    if (sum > 0) for (let j = 0; j < NG; j++) round[q * NG + j] /= sum;
    const shop = shops[m] / (shops[m] + homesNear[m] + 1), o = q * NP;
    place[o + P_IND] = works[q] / lots[q];
    place[o + P_SHOP] = shop;
    place[o + P_NEAR_IND] = near(dInd, m, 7);
    place[o + P_WATER] = near(dWater, m, 6);
    place[o + P_TOUR] = Math.min(1, near(dSight, m, 11) + 0.8 * near(dBeach, m, 8) + 0.7 * near(dWater, m, 4) * shop + 0.25 * shop * near(dStn, m, 4));
    place[o + P_SPACE] = space[m];
    place[o + P_LOOSE] = houses[q] ? loose[q] / houses[q] : 0;
  }
  s.sizes = sizes;
  s.goalMix = mix; s.goalRound = round; s.goalPlace = place; s.lives = lives; s.built = built;
}

// ── Moving in ────────────────────────────────────────────────────────────────────────────────────────────

/** `live` a step nearer `goal`, `size` numbers a patch: at once where there was nothing before, gone where there is nothing now. */
function ease(live: Float32Array, goal: Float32Array, on: Uint8Array, was: (q: number) => boolean, size: number, rate: number): void {
  for (let q = 0; q < on.length; q++) {
    const o = q * size;
    if (!on[q]) { if (was(q)) live.fill(0, o, o + size); continue; }
    const r = was(q) ? rate : 1;
    for (let j = o; j < o + size; j++) live[j] += (goal[j] - live[j]) * r;
  }
}

/** Every feel's score where the people round about are `m` (at `a`) and the place is `f` (at `b`), into `out`. */
export function feelScores(m: ArrayLike<number>, a: number, f: ArrayLike<number>, b: number, out: Float64Array): void {
  const stu = m[a + STU], sin = m[a + SIN], art = m[a + ART], tec = m[a + TEC], wor = m[a + WOR], com = m[a + COM], wea = m[a + WEA], key = m[a + KEY];
  const ind = f[b + P_IND], shop = f[b + P_SHOP], tour = f[b + P_TOUR];
  out[0] = 0;
  out[1] = 4 * ind - 1;   // half of its lots
  out[2] = 1.9 * stu;
  out[3] = 1.725 * (sin + 0.7 * stu + 0.6 * art + 0.3 * tec) * Math.min(1, shop / 0.33) - 0.55 * (wor + com);
  out[4] = 2.6 * art + 0.3 * sin + 0.25 * f[b + P_NEAR_IND] - 0.3 * wea;
  out[5] = 1.75 * tec + 0.5 * wea + 0.7 * Math.min(art, 0.2) - 0.25 * wor - 0.08 + 0.3 * f[b + P_NEAR_IND];   // near old industry, until places remember what they were
  out[6] = 2.3 * key * Math.min(1, shop / 0.3);
  out[7] = 1.9 * wea + 0.25 * f[b + P_WATER] - 0.2 * shop;
  out[8] = 1.5 * tour * Math.min(1, 0.35 + 2 * shop) - 0.1;
  out[9] = ind < 0.3 && wea < 0.35 ? f[b + P_LOOSE] * (1 + 0.6 * com + 0.4 * f[b + P_SPACE]) : 0;
}

const scores = new Float64Array(NF);
/** Read the feel, the top group and the visitors off the live numbers. */
function readOff(world: World, s: State): void {
  const { feelAt: at, feelHold: hold } = PEOPLE;
  let changed = false;
  for (let q = 0; q < s.n; q++) {
    let top = 255;
    if (s.lives[q]) {
      top = 0;
      for (let j = 1; j < NG; j++) if (s.mix[q * NG + j] > s.mix[q * NG + top]) top = j;
      const was = s.top[q];   // a tie doesn't flicker
      if (was < NG && was !== top && s.mix[q * NG + top] < s.mix[q * NG + was] + 0.015) top = was;
    }
    let feel = 255, strength = 0;
    if (s.built[q]) {
      feelScores(s.round, q * NG, s.place, q * NP, scores);
      changeFeel(world, q, s.round, q * NG, scores);
      let best = 1;
      for (let k = 2; k < NF; k++) if (scores[k] > scores[best]) best = k;
      const was = s.feel[q];
      if (was === 255) feel = loadFeel(world, q, scores[best] >= at ? best : 0);   // a city just loaded keeps the feel it had
      else if (was === 0) feel = scores[best] >= at + hold ? best : 0;
      else {
        feel = was;
        if (scores[best] > scores[was] + hold) feel = best;
        if (scores[feel] < at - hold) feel = 0;
      }
      if (feel > 0) strength = Math.round(255 * clamp01(0.35 + (scores[feel] - at) * 1.3));
    }
    if (top !== s.top[q] || feel !== s.feel[q]) changed = true;
    s.top[q] = top; s.feel[q] = feel;
    if (Math.abs(strength - s.strength[q]) >= 14 || (strength === 0) !== (s.strength[q] === 0)) { s.strength[q] = strength; changed = true; }
    s.tourists[q] = s.built[q] ? Math.round(255 * clamp01(s.place[q * NP + P_TOUR])) : 0;
  }
  if (changed) s.version++;
}

/** The feel people.ts alone gives patch q from its goals (no history, no holding on): for sim/peopleChange.ts to start from. */
function plainFeel(s: State, q: number): number {
  if (!s.built[q]) return 255;
  feelScores(s.goalRound, q * NG, s.goalPlace, q * NP, scores);
  let best = 1;
  for (let k = 2; k < NF; k++) if (scores[k] > scores[best]) best = k;
  return scores[best] >= PEOPLE.feelAt ? best : 0;
}

function moveIn(world: World, s: State, rate: number): void {
  // `top` and `feel` still say who was there before: 255 is a patch with nothing yet.
  ease(s.mix, s.goalMix, s.lives, (q) => s.top[q] !== 255, NG, rate);
  ease(s.round, s.goalRound, s.built, (q) => s.feel[q] !== 255, NG, rate);
  ease(s.place, s.goalPlace, s.built, (q) => s.feel[q] !== 255, NP, rate);
  readOff(world, s);
}

function stateOf(world: World): State {
  let s = states.get(world);
  if (s) return s;
  const cols = Math.ceil(world.grid.width / P), rows = Math.ceil(world.grid.height / P), n = cols * rows;
  s = {
    size: P, cols, rows, n, version: 0, settled: false, lookedOn: -Infinity, job: null, clusters: null,
    mix: new Float32Array(n * NG), goalMix: new Float32Array(n * NG), round: new Float32Array(n * NG), goalRound: new Float32Array(n * NG),
    place: new Float32Array(n * NP), goalPlace: new Float32Array(n * NP),
    top: new Uint8Array(n).fill(255), feel: new Uint8Array(n).fill(255), strength: new Uint8Array(n), tourists: new Uint8Array(n),
    lives: new Uint8Array(n), built: new Uint8Array(n), pull: new Float64Array(NG).fill(1), sizes: new Float64Array(NG),
  };
  states.set(world, s);
  return s;
}

const dayOf = (world: World): number => Math.floor(world.tick / BALANCE.ticksPerDay);

/** Everyone where they want to be, now: for a test, a tool or a picture. In the game people take their time. */
export function settlePeople(world: World): void {
  states.delete(world);
  const s = stateOf(world);
  runSteps(lookSteps(world, s));
  while (restChange(world, s, (q) => plainFeel(s, q))) runSteps(lookSteps(world, s));
  s.lookedOn = dayOf(world); s.settled = true;
  moveIn(world, s, 1);
}

/** Keeps it going, tick by tick. Last in the tick; only main.ts adds it, and only with ?debug=true. */
export class PeopleSystem implements System {
  update(world: World): void { runSteps(this.steps(world)); }

  *steps(world: World): Steps {
    const s = stateOf(world);
    if (!s.settled) {   // a city just begun or loaded: all of it in this tick, a piece at a time
      yield* lookSteps(world, s);
      while (restChange(world, s, (q) => plainFeel(s, q))) yield* lookSteps(world, s);
      s.lookedOn = dayOf(world); s.settled = true;
      moveIn(world, s, 1);
      return;
    }
    if (!s.job && dayOf(world) - s.lookedOn >= PEOPLE.lookEveryDays) { s.job = lookSteps(world, s); s.lookedOn = dayOf(world); }
    for (let k = 0; k < PEOPLE.piecesPerTick && s.job; k++) {
      if (s.job.next().done) s.job = null;
      yield;
    }
    // Once a day, half a day after the day's own work.
    if (world.tick % BALANCE.ticksPerDay === BALANCE.ticksPerDay >> 1) moveIn(world, s, 1 - Math.pow(0.5, 1 / PEOPLE.halfLifeDays));
    // Places change over the years (sim/peopleChange.ts), once a day on a tick of its own: nothing while it is off.
    if (world.tick % BALANCE.ticksPerDay === BALANCE.ticksPerDay - 2) changeDay(world, s);
  }
}
