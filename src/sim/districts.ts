// Named districts (VIBE_DESIGN.md, owner 2026-12-09): parts of the city that share a vibe, each with a
// character and a name it keeps. Numbers in BALANCE.districts.
//
// OFF unless BALANCE.districts.enabled: main.ts turns it on for every player (owner 2026-12-24) unless the
// page has ?districts=off; the lab, the tests and the golden city run with it off. A name is permanent once
// given. While off nothing forms, nothing is named, and districts() is empty; saved records are kept.
//
//   Patches      The map is cut into PATCHES of `patchSize` tiles square (4). A district is a set of patches,
//                so its outline follows blocks, with no single-tile spurs. A patch is built-up with at least
//                `patchLots` developed lots; its vibe is its lots' three vibe layers, blurred `smoothPasses`
//                times with the built-up patches beside it.
//   Drawing      The patch -> district assignment (world.districtOwn) is SAVED, and a pass every
//                `evalEveryDays` only EDITS it (redrawDistricts), in this order:
//                  1. a patch with no lot left leaves its district;
//                  2. a district with no patch (a saved anchor with nothing drawn yet) grows from its anchor;
//                  3. a border patch SWITCHES to the district beside it only if it is nearer to that one's
//                     vibe by more than `hysteresis`, at least `switchNeighbors` of the 8 patches around it
//                     are already there (3: a straight front can move, a spur cannot grow), and it is not
//                     its district's anchor patch (one sweep a pass: a changing area is redrawn a ring of
//                     patches a pass, over months);
//                  3b. a CONNECTED GROUP of patches PEELS OFF its district, whole (owner 2026-12-10: an area
//                     redeveloped into something else is its own place): patches farther than `leaveDistance`
//                     from their district's vibe for `leaveHoldPasses` passes running, with the patches
//                     joined to them edge to edge that would not join the district today and are alike
//                     them (a changed block's blurred rim), at least `peelMinPatches` patches and `peelMinLots` lots, at least
//                     `peelFarShare` of them far for that long themselves (one far patch does not take a mild rim with it; a patch
//                     or two is noise: ENGINEER 3 found stable cities peeling as much as a redeveloped block
//                     when patches went one at a time). The smallest groups first, never more than half a
//                     district's lots in a pass. A group of `keepShare` × `minLots` lots or more is a NEW
//                     district at once; a smaller one has none. If the anchor's patch peels, the name stays
//                     with what remains and the anchor moves to the middle of it;
//                  4. a built-up patch with no district JOINS one it touches if within `joinDistance` of its
//                     vibe and the district stays within `maxLots`;
//                  5. what is left forms NEW districts where a like-vibed, connected group has `minLots`
//                     lots, grown from its densest patch and capped at `maxLots`. A group too small, or land
//                     too empty, has NO district: not every lot is in one.
//                Nothing is ever recomputed from scratch, so loading a city never moves a border, and an
//                anchor moves only when its own patch peels off. A district under `keepShare` × `minLots` lots is not listed (its record
//                and name wait for it). One that loses its last patch is DORMANT (`gone`: the day): its name
//                is never given to another place, and building again on its anchor's patch brings it back.
//   Character    Its lots' vibe layers averaged, as three axes from -1 to 1, each end kept only where the city
//                bears it out (no parks reads as far below neutral on green as some industry; and the
//                vibeEgalitarian layer, home land value against the city's median home since 2026-12-10,
//                eases over a game year, so it is also checked against what the homes are worth today):
//                  green       Green (+)       Industrial (-)  only if `industryShare` of its OWN lots are
//                                                              industry, or its lots' average pollution is
//                                                              `pollutionAt` (industry next door does not
//                                                              count: ENGINEER 3 found 2 of 8 districts
//                                                              Industrial with no industry of their own)
//                  planned     Planned (+)     Organic (-)     as the layer has it
//                  affordable  Affordable (+)  Upscale (-)     (vibeEgalitarian) Upscale only where its homes'
//                                                              land value is `upscaleLandValue` × the city's
//                                                              home average or more, Affordable only at
//                                                              1 / that or less (0.87); a typical district,
//                                                              in between, is neither; no homes: neither
//                A trait is named per axis leaning at least `traitAt`; `strength` (0 to 1) is the strongest
//                lean and `lean` its end. `historic`: at least `historicShare` of its lots are established
//                (sim/established.ts). Display only for now: Heritage Protection still works lot by lot.
//                `density` (its homes' mean level) and `wealth` (their land value ÷ the city's home average)
//                come from the retired neighbourhood identities prototype, for later work to read.
//   Name         Given once, on the day after the district forms, and saved (world.districts: the ANCHOR LOT,
//                the name's index in data/districtNames, the day). From the unused names that suit it: a
//                'center' name for the city's first district, then Green -> leafy, Industrial -> industrial,
//                Upscale -> upscale, else neutral; a 'water' name only if it holds or touches water. Seeded
//                by the city's seed and the anchor; nothing is drawn from world.rng. Never used twice in a
//                city. With no name left (or no list loaded) it waits unnamed. FLAVORS are spread out: a
//                name that sounds French, Spanish, Dutch, German or English (its `flavor`; plain American
//                is not rationed) is passed over while that flavor has `flavorShare` of the city's names
//                (always room for one), or a district within `flavorNear` patches has it. Flavor never
//                leaves a district unnamed: the nearby rule gives way first, then the share, then the kind.
//
// Nothing in the simulation reads districts yet: the layers, stats and budget are untouched.

import type { World } from './World';
import { BALANCE } from '../data/balance';
import { TERRAIN_WATER, ZONE_I, ZONE_R } from './constants';
import { districtNameList, districtNameText, districtNameFlavor, listOf, PLAIN_FLAVOR, type DistrictTag } from '../data/districtNames';
import { DAYS_PER_YEAR, establishedAfterYears } from './established';

export type DistrictTrait = 'green' | 'industrial' | 'planned' | 'organic' | 'affordable' | 'upscale';
export interface DistrictAxes { green: number; planned: number; affordable: number }
/**
 * A saved district: its anchor lot (a tile index), its name's index in the name list (-1: not named yet), the
 * game day it formed, and, while it is DORMANT (it lost its last patch: every building in it came down), the
 * day that happened. A dormant record keeps its anchor and its name: the name is never given to another place,
 * and a district that grows again from the anchor's patch is the old one, name and all.
 */
export interface SavedDistrict { tile: number; name: number; day: number; gone?: number }

export interface District {
  /** Its anchor lot's tile index (it changes only if the anchor's patch peels off: use `index` to follow a district). */
  id: number;
  /** Its place in world.districts, which is also its number in districtPatches().own: the same for its whole life. */
  index: number;
  /** Index into the name list (data/districtNames), or -1 while it has no name. See districtName(). */
  nameIndex: number;
  /** The game day it formed. */
  day: number;
  /** Developed lots in it now, and how many patches it covers. */
  lots: number; patches: number;
  /** Where a label goes, in tiles (may be fractional): the middle of its lots. */
  labelX: number; labelY: number;
  /** The box around its patches, in tiles, inclusive. */
  bounds: { x0: number; y0: number; x1: number; y1: number };
  axes: DistrictAxes;
  /** The named ends, in axis order (green, planned, affordable); empty if it leans nowhere. */
  traits: DistrictTrait[];
  /** The end it leans to most, or null. */
  lean: DistrictTrait | null;
  /** How far the strongest axis leans, 0 to 1. */
  strength: number;
  /** Most of its lots are established (old enough for Heritage Protection). */
  historic: boolean;
  /** Its homes' mean level (1 = houses … 4 = towers on merged lots); 0 with no homes. */
  density: number;
  /** Its homes' land value ÷ the city's home average (1 = typical for this city); 0 with no homes. */
  wealth: number;
}

interface Config {
  enabled: boolean; traitAt: number; industryShare: number; pollutionAt: number; upscaleLandValue: number;
  patchSize: number; patchLots: number; smoothPasses: number; evalEveryDays: number; joinDistance: number;
  hysteresis: number; switchNeighbors: number; leaveDistance: number; leaveHoldPasses: number; peelMinPatches: number; peelMinLots: number; peelFarShare: number; minLots: number; keepShare: number; maxLots: number; historicShare: number; flavorShare: number; flavorNear: number;
}
const cfg = (): Config => BALANCE.districts;
/** Districts are on (BALANCE.districts.enabled). */
export const districtsEnabled = (): boolean => cfg().enabled === true;

const dayOf = (world: World): number => Math.floor(world.tick / BALANCE.ticksPerDay);

// ── Patches ──────────────────────────────────────────────────────────────────────────────────────────────

interface Patches {
  P: number; cols: number; rows: number; n: number;
  lots: Uint16Array; built: Uint8Array; water: Uint8Array;
  /** Sums over a patch's lots: vibe (byte - 128), pollution, industry lots, homes, homes' land value, established lots, x, y. */
  g: Float32Array; p: Float32Array; e: Float32Array; pol: Float32Array; ind: Uint16Array; homes: Uint16Array; lv: Float32Array; lvl: Float32Array; est: Uint16Array; sx: Float32Array; sy: Float32Array;
  /** A built-up patch's blurred vibe, -1 to 1 an axis. */
  vg: Float32Array; vp: Float32Array; ve: Float32Array;
}

const patchGrid = (world: World): { P: number; cols: number; rows: number; n: number } => {
  const P = Math.max(1, Math.floor(cfg().patchSize));
  const cols = Math.ceil(world.grid.width / P), rows = Math.ceil(world.grid.height / P);
  return { P, cols, rows, n: cols * rows };
};

/** Each patch's lots and what they are like. One pass over the zoned tiles and one over the terrain. */
function measure(world: World): Patches {
  const { P, cols, rows, n } = patchGrid(world);
  const m: Patches = {
    P, cols, rows, n, lots: new Uint16Array(n), built: new Uint8Array(n), water: new Uint8Array(n),
    g: new Float32Array(n), p: new Float32Array(n), e: new Float32Array(n), pol: new Float32Array(n), ind: new Uint16Array(n),
    homes: new Uint16Array(n), lv: new Float32Array(n), lvl: new Float32Array(n), est: new Uint16Array(n), sx: new Float32Array(n), sy: new Float32Array(n),
    vg: new Float32Array(n), vp: new Float32Array(n), ve: new Float32Array(n),
  };
  const L = world.layers, W = world.grid.width, H = world.grid.height;
  const after = establishedAfterYears(), today = dayOf(world) + 1, since = world.developedSince;
  const { zoned, zonedCount } = world.index;      // read once: outside a tick every read scans the map again
  for (let k = 0; k < zonedCount; k++) {
    const i = zoned[k];
    if (L.devLevel[i] === 0 || L.abandoned[i]) continue;
    const x = i % W, y = (i - x) / W, q = Math.floor(y / P) * cols + Math.floor(x / P);
    m.lots[q]++; m.sx[q] += x; m.sy[q] += y;
    m.g[q] += L.vibeGreen[i] - 128; m.p[q] += L.vibePlanned[i] - 128; m.e[q] += L.vibeEgalitarian[i] - 128;
    m.pol[q] += L.pollution[i];
    if (L.zone[i] === ZONE_I) m.ind[q]++;
    else if (L.zone[i] === ZONE_R) { m.homes[q]++; m.lv[q] += L.landValue[i]; m.lvl[q] += L.devLevel[i]; }
    if (after > 0 && since[i] > 0 && (today - since[i]) / DAYS_PER_YEAR >= after) m.est[q]++;
  }
  const terrain = L.terrain;
  for (let y = 0; y < H; y++) {
    const row = Math.floor(y / P) * cols;
    for (let x = 0; x < W; x++) if (terrain[y * W + x] === TERRAIN_WATER) m.water[row + Math.floor(x / P)] = 1;
  }
  const patchLots = cfg().patchLots;
  for (let q = 0; q < n; q++) {
    if (m.lots[q] < patchLots) continue;
    m.built[q] = 1;
    const d = m.lots[q] * 128;
    m.vg[q] = m.g[q] / d; m.vp[q] = m.p[q] / d; m.ve[q] = m.e[q] / d;
  }
  // Blur the vibe over the built-up patches beside each, so one odd patch does not stand apart.
  for (let pass = Math.max(0, Math.floor(cfg().smoothPasses)); pass > 0; pass--) {
    const g = m.vg.slice(), p = m.vp.slice(), e = m.ve.slice();
    for (let q = 0; q < n; q++) {
      if (!m.built[q]) continue;
      let sg = g[q], sp = p[q], se = e[q], c = 1;
      const x = q % cols;
      const add = (r: number) => { if (m.built[r]) { sg += g[r]; sp += p[r]; se += e[r]; c++; } };
      if (q >= cols) add(q - cols);
      if (x > 0) add(q - 1);
      if (x < cols - 1) add(q + 1);
      if (q + cols < n) add(q + cols);
      m.vg[q] = sg / c; m.vp[q] = sp / c; m.ve[q] = se / c;
    }
  }
  return m;
}

/** The patches beside `q` (up, left, right, down), fewer at the map's edge. */
function beside(m: { cols: number; n: number }, q: number, out: number[]): number[] {
  out.length = 0;
  const x = q % m.cols;
  if (q >= m.cols) out.push(q - m.cols);
  if (x > 0) out.push(q - 1);
  if (x < m.cols - 1) out.push(q + 1);
  if (q + m.cols < m.n) out.push(q + m.cols);
  return out;
}

/** The up to 8 patches around `q`. */
function around(m: { cols: number; rows: number }, q: number, out: number[]): number[] {
  out.length = 0;
  const x = q % m.cols, y = (q - x) / m.cols;
  for (let dy = -1; dy <= 1; dy++) for (let dx = -1; dx <= 1; dx++) {
    if (!dx && !dy) continue;
    const ax = x + dx, ay = y + dy;
    if (ax >= 0 && ay >= 0 && ax < m.cols && ay < m.rows) out.push(ay * m.cols + ax);
  }
  return out;
}

const patchOfTile = (world: World, m: { P: number; cols: number }, tile: number): number => {
  const W = world.grid.width, x = tile % W;
  return Math.floor((tile - x) / W / m.P) * m.cols + Math.floor(x / m.P);
};

/** world.districtOwn sized for the map (all -1 if it was not, or was made for another patch size). */
function ownOf(world: World, n: number): Int16Array {
  if (world.districtOwn.length !== n) world.districtOwn = new Int16Array(n).fill(-1);
  return world.districtOwn;
}

// ── Each district's totals ───────────────────────────────────────────────────────────────────────────────

interface Agg {
  patches: number; lots: number; g: number; p: number; e: number; pol: number; ind: number; homes: number; lv: number; lvl: number; est: number;
  sx: number; sy: number; x0: number; y0: number; x1: number; y1: number; water: boolean;
  /** Its mean blurred vibe, weighted by lots (what a patch is compared with). */
  vg: number; vp: number; ve: number;
}

function totals(world: World, m: Patches, own: Int16Array): Agg[] {
  const aggs: Agg[] = world.districts.map(() => ({
    patches: 0, lots: 0, g: 0, p: 0, e: 0, pol: 0, ind: 0, homes: 0, lv: 0, lvl: 0, est: 0,
    sx: 0, sy: 0, x0: Infinity, y0: Infinity, x1: -Infinity, y1: -Infinity, water: false, vg: 0, vp: 0, ve: 0,
  }));
  const nb: number[] = [];
  for (let q = 0; q < m.n; q++) {
    const k = own[q];
    if (k < 0 || k >= aggs.length) continue;
    const a = aggs[k], w = m.lots[q];
    a.patches++; a.lots += w;
    a.g += m.g[q]; a.p += m.p[q]; a.e += m.e[q]; a.pol += m.pol[q]; a.ind += m.ind[q]; a.homes += m.homes[q]; a.lv += m.lv[q]; a.lvl += m.lvl[q]; a.est += m.est[q];
    a.sx += m.sx[q]; a.sy += m.sy[q];
    a.vg += m.vg[q] * w; a.vp += m.vp[q] * w; a.ve += m.ve[q] * w;
    const px = q % m.cols, py = (q - px) / m.cols;
    if (px < a.x0) a.x0 = px; if (px > a.x1) a.x1 = px;
    if (py < a.y0) a.y0 = py; if (py > a.y1) a.y1 = py;
    if (m.water[q]) a.water = true;
    for (const r of beside(m, q, nb)) if (m.water[r]) a.water = true;
  }
  for (const a of aggs) if (a.lots > 0) { a.vg /= a.lots; a.vp /= a.lots; a.ve /= a.lots; }
  return aggs;
}

const dist = (m: Patches, q: number, a: { vg: number; vp: number; ve: number }): number =>
  Math.hypot(m.vg[q] - a.vg, m.vp[q] - a.vp, m.ve[q] - a.ve);

// ── Character ────────────────────────────────────────────────────────────────────────────────────────────

const clamp1 = (v: number): number => Math.max(-1, Math.min(1, v));

/** A district's axes: the layers' averages over its lots, each end kept only where the city bears it out. */
function axesOf(a: Agg, cityHomeLv: number): DistrictAxes {
  const { industryShare, pollutionAt, upscaleLandValue } = cfg();
  const n = Math.max(1, a.lots) * 128;
  let green = clamp1(a.g / n), affordable = clamp1(a.e / n);
  if (green < 0 && a.ind < industryShare * a.lots && a.pol / Math.max(1, a.lots) < pollutionAt) green = 0;
  // Its homes' value against the city's home average: Upscale only at upscaleLandValue × or more, Affordable
  // only at 1 / upscaleLandValue × or less, and a typical district (in between) is neither.
  const wealth = a.homes > 0 && cityHomeLv > 0 ? a.lv / a.homes / cityHomeLv : 1;
  const rich = wealth >= upscaleLandValue, cheap = wealth <= 1 / upscaleLandValue;
  if (a.homes === 0 || (affordable < 0 && !rich) || (affordable > 0 && !cheap)) affordable = 0;
  return { green, planned: clamp1(a.p / n), affordable };
}

function cityHomeLandValue(m: Patches): number {
  let homes = 0, lv = 0;
  for (let q = 0; q < m.n; q++) { homes += m.homes[q]; lv += m.lv[q]; }
  return homes > 0 ? lv / homes : 0;
}

const ENDS: readonly [keyof DistrictAxes, DistrictTrait, DistrictTrait][] = [
  ['green', 'green', 'industrial'], ['planned', 'planned', 'organic'], ['affordable', 'affordable', 'upscale'],
];

/** The traits, the strongest lean and its strength for a district's axes. */
export function districtCharacter(axes: DistrictAxes): { traits: DistrictTrait[]; lean: DistrictTrait | null; strength: number } {
  const at = cfg().traitAt;
  const traits: DistrictTrait[] = [];
  let lean: DistrictTrait | null = null, strength = 0;
  for (const [axis, plus, minus] of ENDS) {
    const v = axes[axis], end = v >= 0 ? plus : minus;
    if (Math.abs(v) >= at) traits.push(end);
    if (Math.abs(v) > strength) { strength = Math.abs(v); lean = Math.abs(v) >= at ? end : null; }
  }
  return { traits, lean, strength: Math.min(1, strength) };
}

/** The kind of name that suits a character: the stronger of its Green / Industrial and Upscale leans, else neutral. */
export function districtNameTag(axes: DistrictAxes): DistrictTag {
  const at = cfg().traitAt, green = Math.abs(axes.green), upscale = -axes.affordable;
  if (upscale >= at && upscale > green) return 'upscale';
  if (green >= at) return axes.green > 0 ? 'leafy' : 'industrial';
  return 'neutral';
}

// ── Names ────────────────────────────────────────────────────────────────────────────────────────────────

/** A whole number from the city's seed and a tile, well mixed (for the seeded pick; world.rng is not drawn from). */
function mix(seed: number, tile: number): number {
  let h = (seed ^ 0x9E3779B9) + Math.imul(tile + 1, 0x85EBCA6B) | 0;
  h = Math.imul(h ^ (h >>> 16), 0x45D9F3B);
  h = Math.imul(h ^ (h >>> 16), 0x45D9F3B);
  return (h ^ (h >>> 16)) >>> 0;
}

/**
 * What the city's names sound like so far, for spreading the flavors out: how many districts have a name (live
 * and dormant), how many of each flavor other than the plain one, and the flavors of the districts near this one.
 */
export interface NameFlavors { named: number; counts: ReadonlyMap<string, number>; near: ReadonlySet<string> }

/**
 * The index of an unused name for a district, or -1 if none is left. Best first: a 'center' name for the
 * city's first district, then a name of the district's kind (`tag`), then (with `flavors`) a name whose flavor
 * the city is not yet full of, then one whose flavor no district nearby has, then a 'water' name where there is
 * water; among the equally good, one drawn by the city's seed and the anchor tile. So flavor never leaves a
 * district unnamed: the nearby rule gives way first, then the share, and only then the kind of name.
 */
export function pickDistrictName(seed: number, tile: number, tag: DistrictTag, water: boolean, first: boolean, used: ReadonlySet<number>, flavors?: NameFlavors): number {
  const list = districtNameList();
  // A flavor may hold this many of the city's names once this one is given: its share, and always at least one.
  const room = flavors ? Math.max(1, Math.floor(cfg().flavorShare * (flavors.named + 1))) : 0;
  let best: number[] = [], bestScore = -1;
  for (let k = 0; k < list.length; k++) {
    if (used.has(k)) continue;
    const e = list[k];
    if (!e || typeof e.name !== 'string') continue;
    const geo = listOf(e.geo), byWater = geo.includes('water'), center = geo.includes('center');
    if ((byWater && !water) || (center && !first)) continue;
    const flavor = typeof e.flavor === 'string' && e.flavor ? e.flavor : PLAIN_FLAVOR;
    const plain = !flavors || flavor === PLAIN_FLAVOR;
    const share = plain || (flavors!.counts.get(flavor) ?? 0) < room, apart = plain || !flavors!.near.has(flavor);
    const score = (center ? 32 : 0) + (listOf(e.tags).includes(tag) ? 16 : 0) + (share ? 8 : 0) + (share && apart ? 4 : 0) + (apart ? 2 : 0) + (byWater ? 1 : 0);
    if (score > bestScore) { bestScore = score; best = [k]; }
    else if (score === bestScore) best.push(k);
  }
  return best.length ? best[mix(seed, tile) % best.length] : -1;
}

function nameDistricts(world: World, aggs: Agg[], cityLv: number): void {
  if (!districtNameList().length || !world.districts.some((d) => d.name < 0)) return;
  const used = new Set<number>(), counts = new Map<string, number>();
  const given = (name: number): void => {
    used.add(name);
    const f = districtNameFlavor(name);
    if (f !== PLAIN_FLAVOR) counts.set(f, (counts.get(f) ?? 0) + 1);
  };
  for (const d of world.districts) if (d.name >= 0) given(d.name);
  // Where each district is, in patches: its outline's box, or (dormant: nothing drawn) its anchor's patch.
  const P = Math.max(1, Math.floor(cfg().patchSize)), W = world.grid.width, reach = cfg().flavorNear;
  const box = (k: number): [number, number, number, number] => {
    const a = aggs[k];
    if (a && a.lots > 0) return [a.x0, a.y0, a.x1, a.y1];
    const t = world.districts[k].tile, x = Math.floor((t % W) / P), y = Math.floor(Math.floor(t / W) / P);
    return [x, y, x, y];
  };
  world.districts.forEach((d, k) => {
    const a = aggs[k];
    if (d.name >= 0 || !a || a.lots === 0) return;     // nothing drawn for it now: it waits
    const near = new Set<string>(), b = box(k);
    world.districts.forEach((o, j) => {
      if (j === k || o.name < 0) return;
      const f = districtNameFlavor(o.name);
      if (f === PLAIN_FLAVOR) return;
      const c = box(j), gap = Math.max(c[0] - b[2], b[0] - c[2], c[1] - b[3], b[1] - c[3], 0);
      if (gap <= reach) near.add(f);
    });
    d.name = pickDistrictName(world.seed, d.tile, districtNameTag(axesOf(a, cityLv)), a.water, k === 0, used, { named: used.size, counts, near });
    if (d.name >= 0) given(d.name);
  });
}

// ── Drawing the districts ────────────────────────────────────────────────────────────────────────────────

/** One pass of redrawDistricts, for the stability probe. */
export interface DistrictEvaluation {
  day: number;
  /** Districts with any patch after the pass. */
  districts: number;
  /** Patches (and the lots on them) that went from one district to another. */
  patchesSwitched: number; lotsSwitched: number;
  /** Patches with no district that joined one (new districts' patches are not counted), and patches that left for none. */
  patchesJoined: number; patchesLeft: number;
  /** Districts formed, districts that lost their last patch (now dormant), and dormant ones that grew again from their anchor. */
  births: number; deaths: number; revived: number;
  /** Patches (and the lots on them) that peeled off a district they had grown unlike. */
  patchesPeeled: number; lotsPeeled: number;
  /** Anchors that moved: only when the anchor's own patch peeled off (the name stays with what remains). */
  anchorMoves: number;
  /** Patches that went back to a district they had left within the last 3 passes. */
  flips: number;
}
interface Probe { evaluations: DistrictEvaluation[]; passes: number; left: Map<number, { from: number; pass: number }>; far: Map<number, number> }
const probes = new WeakMap<World, Probe>();
const probeOf = (world: World): Probe => {
  let p = probes.get(world);
  if (!p) probes.set(world, p = { evaluations: [], passes: 0, left: new Map(), far: new Map() });
  return p;
};
const KEPT_EVALUATIONS = 240;

/**
 * For the balance lab (ENGINEER 3's border-stability sweep): every redraw pass this session, oldest first
 * (the last 240). Not saved.
 */
export function districtStabilityProbe(world: World): { evaluations: readonly DistrictEvaluation[] } {
  return { evaluations: probeOf(world).evaluations };
}

/** A number that changes whenever any patch changes district (a quick "did a border move"). */
export function districtBorderHash(world: World): number {
  let h = 0x811c9dc5;
  const own = world.districtOwn;
  for (let q = 0; q < own.length; q++) { h ^= own[q] & 0xffff; h = Math.imul(h, 0x01000193); }
  return h >>> 0;
}

/**
 * Grow a district from patch `seed` over built-up patches with no district, nearest first in the order they
 * are reached, each within joinDistance of the group's vibe so far, up to `maxLots` lots. Returns its patches
 * (not yet written to `own`).
 */
function grow(m: Patches, own: Int16Array, taken: Uint8Array, seed: number): { patches: number[]; lots: number } {
  const { joinDistance, maxLots } = cfg();
  const patches = [seed], nb: number[] = [];
  const mean = { vg: m.vg[seed], vp: m.vp[seed], ve: m.ve[seed] };
  let lots = m.lots[seed];
  taken[seed] = 1;
  for (let head = 0; head < patches.length; head++) {
    for (const r of beside(m, patches[head], nb)) {
      if (!m.built[r] || own[r] >= 0 || taken[r]) continue;
      if (lots + m.lots[r] > maxLots || dist(m, r, mean) > joinDistance) continue;
      taken[r] = 1; patches.push(r);
      const w = m.lots[r], t = lots + w;
      mean.vg = (mean.vg * lots + m.vg[r] * w) / t; mean.vp = (mean.vp * lots + m.vp[r] * w) / t; mean.ve = (mean.ve * lots + m.ve[r] * w) / t;
      lots = t;
    }
  }
  return { patches, lots };
}

/**
 * For each group of patches (`groupOf[patch]` = its group, -1 none): the developed lot nearest the middle of
 * the group's lots (the lowest tile index on a tie), or -1 for a group with no lot.
 */
function middleLots(world: World, m: Patches, groupOf: Int32Array, groups: number): number[] {
  const mid = Array.from({ length: groups }, () => ({ sx: 0, sy: 0, lots: 0, tile: -1, d: Infinity }));
  for (let q = 0; q < m.n; q++) { const g = groupOf[q]; if (g >= 0) { mid[g].sx += m.sx[q]; mid[g].sy += m.sy[q]; mid[g].lots += m.lots[q]; } }
  const { devLevel, abandoned } = world.layers, W = world.grid.width;
  const { zoned, zonedCount } = world.index;
  for (let k = 0; k < zonedCount; k++) {
    const i = zoned[k];
    if (devLevel[i] === 0 || abandoned[i]) continue;
    const x = i % W, y = (i - x) / W, g = groupOf[Math.floor(y / m.P) * m.cols + Math.floor(x / m.P)];
    if (g < 0) continue;
    const w = mid[g], d = (x - w.sx / w.lots) ** 2 + (y - w.sy / w.lots) ** 2;
    if (d < w.d || (d === w.d && i < w.tile)) { w.d = d; w.tile = i; }
  }
  return mid.map((w) => w.tile);
}

/**
 * The pass that edits the districts' outlines (every evalEveryDays, and the first time): see "Drawing" at the
 * top of the file. Writes world.districtOwn and may add records to world.districts.
 */
export function redrawDistricts(world: World, m: Patches = measure(world)): void {
  const c = cfg(), own = ownOf(world, m.n), probe = probeOf(world), pass = ++probe.passes, nb: number[] = [], ring: number[] = [];
  const ev: DistrictEvaluation = { day: dayOf(world), districts: 0, patchesSwitched: 0, lotsSwitched: 0, patchesJoined: 0, patchesLeft: 0, births: 0, deaths: 0, revived: 0, patchesPeeled: 0, lotsPeeled: 0, anchorMoves: 0, flips: 0 };
  const had = new Uint8Array(world.districts.length);
  for (let q = 0; q < m.n; q++) if (own[q] >= 0 && own[q] < had.length) had[own[q]] = 1;
  const leave = (q: number) => { probe.left.set(q, { from: own[q], pass }); own[q] = -1; };

  // 1. A patch with no lot left (or whose district is gone from the list) has no district.
  for (let q = 0; q < m.n; q++) {
    if (own[q] < 0) continue;
    if (own[q] >= world.districts.length) { own[q] = -1; continue; }
    if (m.lots[q] === 0) { leave(q); ev.patchesLeft++; }
  }

  // 2. A district with nothing drawn grows from its anchor (a city from before the outlines, or one rebuilt).
  let aggs = totals(world, m, own);
  const taken = new Uint8Array(m.n);
  world.districts.forEach((d, k) => {
    if (aggs[k].patches > 0) return;
    const seed = patchOfTile(world, m, d.tile);
    if (!m.built[seed] || own[seed] >= 0) return;
    for (const q of grow(m, own, taken, seed).patches) own[q] = k;
  });
  aggs = totals(world, m, own);
  const anchorPatch = new Int32Array(world.districts.length);
  world.districts.forEach((d, k) => { anchorPatch[k] = patchOfTile(world, m, d.tile); });

  // 3. Border patches switch, all judged on the outlines as they stood (one sweep).
  const switches: [number, number][] = [];
  for (let q = 0; q < m.n; q++) {
    const a = own[q];
    if (a < 0 || !m.built[q] || anchorPatch[a] === q) continue;
    let best = -1, bestD = dist(m, q, aggs[a]) - c.hysteresis;
    around(m, q, ring);
    for (const r of beside(m, q, nb)) {
      const b = own[r];
      if (b < 0 || b === a || b === best) continue;
      let count = 0;
      for (const s of ring) if (own[s] === b) count++;
      if (count < c.switchNeighbors || aggs[b].lots + m.lots[q] > c.maxLots) continue;
      const d = dist(m, q, aggs[b]);
      if (d < bestD) { bestD = d; best = b; }
    }
    if (best >= 0) switches.push([q, best]);
  }
  for (const [q, b] of switches) {
    const was = probe.left.get(q);
    if (was && was.from === b && pass - was.pass <= 3) ev.flips++;
    probe.left.set(q, { from: own[q], pass });
    own[q] = b;
    ev.patchesSwitched++; ev.lotsSwitched += m.lots[q];
  }
  if (switches.length) aggs = totals(world, m, own);

  // Found districts on groups of patches: each gets a record anchored at its lot nearest the middle of its lots.
  const found = (groups: number[][]): void => {
    if (groups.length === 0) return;
    const mark = new Int32Array(m.n).fill(-1);
    groups.forEach((patches, k) => { for (const q of patches) mark[q] = k; });
    const tiles = middleLots(world, m, mark, groups.length);
    groups.forEach((patches, k) => {
      if (world.districts.length >= 0x7fff) return;
      const index = world.districts.length;
      world.districts.push({ tile: tiles[k], name: -1, day: ev.day });
      for (const q of patches) own[q] = index;
      ev.births++;
    });
  };

  // 3b. A CONNECTED GROUP of patches that has grown unlike its district peels off it, whole.
  const far = new Uint8Array(m.n);
  for (let q = 0; q < m.n; q++) {
    const a = own[q];
    if (a >= 0 && m.built[q] && dist(m, q, aggs[a]) > c.leaveDistance) { far[q] = 1; probe.far.set(q, (probe.far.get(q) ?? 0) + 1); }
    else probe.far.delete(q);
  }
  if (probe.far.size > 0) {
    // The groups: from a patch that has been far for leaveHoldPasses passes running, out through the patches
    // of its district joined to it edge to edge that would not join the district today (beyond joinDistance:
    // the blurred rim of a changed block is not as far gone as its middle, and goes with it) and are alike each
    // other (each within joinDistance of the group's vibe so far).
    const ripe = (q: number): boolean => far[q] === 1 && (probe.far.get(q) ?? 0) >= c.leaveHoldPasses;
    const gone = (q: number, a: number): boolean => own[q] === a && m.built[q] === 1 && dist(m, q, aggs[a]) > c.joinDistance;
    const seen = new Uint8Array(m.n);
    const groups: { a: number; patches: number[]; lots: number; ripe: number }[] = [];
    for (let q0 = 0; q0 < m.n; q0++) {
      if (seen[q0] || !ripe(q0)) continue;
      const a = own[q0], patches = [q0], mean = { vg: m.vg[q0], vp: m.vp[q0], ve: m.ve[q0] };
      let lots = m.lots[q0];
      seen[q0] = 1;
      for (let head = 0; head < patches.length; head++) {
        for (const r of beside(m, patches[head], nb)) {
          if (seen[r] || !gone(r, a) || dist(m, r, mean) > c.joinDistance) continue;
          seen[r] = 1; patches.push(r);
          const w = m.lots[r], t = lots + w;
          mean.vg = (mean.vg * lots + m.vg[r] * w) / t; mean.vp = (mean.vp * lots + m.vp[r] * w) / t; mean.ve = (mean.ve * lots + m.ve[r] * w) / t;
          lots = t;
        }
      }
      groups.push({ a, patches, lots, ripe: patches.reduce((k, q) => k + (ripe(q) ? 1 : 0), 0) });
    }
    // The smallest first, and never more than half a district's lots in a pass (so of two halves that have
    // grown apart, the smaller goes and the name stays with the larger).
    groups.sort((x, y) => x.a - y.a || x.lots - y.lots || x.patches[0] - y.patches[0]);
    const peeled = new Float64Array(world.districts.length), lostAnchor: number[] = [], toFound: number[][] = [];
    for (const g of groups) {
      if (g.patches.length < c.peelMinPatches || g.lots < c.peelMinLots) continue;   // a patch or two is noise, not a place
      if (g.ripe < c.peelFarShare * g.patches.length) continue;                      // one far patch does not take a mild rim with it
      if (peeled[g.a] + g.lots > 0.5 * aggs[g.a].lots) continue;
      peeled[g.a] += g.lots;
      for (const q of g.patches) {
        if (anchorPatch[g.a] === q) lostAnchor.push(g.a);
        leave(q); probe.far.delete(q);
        ev.patchesPeeled++; ev.lotsPeeled += m.lots[q];
      }
      // Big enough to be listed: a district of its own at once. Smaller: no district (it may join a neighbour below).
      if (g.lots >= c.keepShare * c.minLots) toFound.push(g.patches);
    }
    if (lostAnchor.length) {
      // The name stays with what remains: its anchor moves to the lot nearest the middle of the remainder.
      const groupOf = new Int32Array(m.n).fill(-1);
      for (let q = 0; q < m.n; q++) { const g = lostAnchor.indexOf(own[q]); if (g >= 0) groupOf[q] = g; }
      middleLots(world, m, groupOf, lostAnchor.length).forEach((tile, g) => {
        if (tile < 0) return;
        const k = lostAnchor[g];
        world.districts[k].tile = tile; anchorPatch[k] = patchOfTile(world, m, tile);
        ev.anchorMoves++;
      });
    }
    found(toFound);
    if (ev.patchesPeeled) aggs = totals(world, m, own);
  }

  // 4. Built-up patches with no district join one they touch, a ring at a time.
  for (let round = 0; round < 4; round++) {
    const joins: [number, number][] = [];
    for (let q = 0; q < m.n; q++) {
      if (own[q] >= 0 || !m.built[q]) continue;
      let best = -1, bestD = c.joinDistance;
      for (const r of beside(m, q, nb)) {
        const b = own[r];
        if (b < 0 || b === best || aggs[b].lots + m.lots[q] > c.maxLots) continue;
        const d = dist(m, q, aggs[b]);
        if (d <= bestD) { bestD = d; best = b; }
      }
      if (best >= 0) joins.push([q, best]);
    }
    if (!joins.length) break;
    for (const [q, b] of joins) {
      if (aggs[b].lots + m.lots[q] > c.maxLots) continue;
      const was = probe.left.get(q);
      if (was && was.from === b && pass - was.pass <= 3) ev.flips++;
      own[q] = b; aggs[b].lots += m.lots[q]; ev.patchesJoined++;
    }
    aggs = totals(world, m, own);
  }

  // 5. New districts from what is left, densest patch first; a group under minLots gets none.
  const free: number[] = [];
  for (let q = 0; q < m.n; q++) if (own[q] < 0 && m.built[q]) free.push(q);
  free.sort((a, b) => m.lots[b] - m.lots[a] || a - b);
  taken.fill(0);
  const born: number[][] = [];
  for (const seed of free) {
    if (taken[seed] || own[seed] >= 0) continue;
    const g = grow(m, own, taken, seed);
    if (g.lots >= c.minLots) born.push(g.patches);
  }
  found(born);

  const has = new Uint8Array(world.districts.length);
  for (let q = 0; q < m.n; q++) if (own[q] >= 0) has[own[q]] = 1;
  for (let k = 0; k < has.length; k++) {
    const d = world.districts[k];
    if (has[k]) {
      ev.districts++;
      if (d.gone !== undefined) { delete d.gone; ev.revived++; }    // rebuilt on its old spot: the old district again
    } else if (k < had.length && had[k]) { d.gone = ev.day; ev.deaths++; }
  }
  for (const [q, was] of probe.left) if (pass - was.pass > 3) probe.left.delete(q);
  probe.evaluations.push(ev);
  if (probe.evaluations.length > KEPT_EVALUATIONS) probe.evaluations.shift();
}

// ── The list ─────────────────────────────────────────────────────────────────────────────────────────────

interface Listing { day: number; saved: number; hash: number; list: District[]; byIndex: (District | undefined)[] }
const cache = new WeakMap<World, Listing>();
const NONE: Listing = { day: -1, saved: -1, hash: 0, list: [], byIndex: [] };

function build(world: World, m: Patches, aggs: Agg[], cityLv: number): Listing {
  const c = cfg(), keep = c.minLots * c.keepShare;
  const list: District[] = [], byIndex: (District | undefined)[] = [];
  world.districts.forEach((s, k) => {
    const a = aggs[k];
    if (!a || a.patches === 0 || a.lots < keep) return;
    const axes = axesOf(a, cityLv);
    const d: District = {
      id: s.tile, index: k, nameIndex: s.name, day: s.day, lots: a.lots, patches: a.patches,
      labelX: a.sx / a.lots + 0.5, labelY: a.sy / a.lots + 0.5,
      bounds: { x0: a.x0 * m.P, y0: a.y0 * m.P, x1: Math.min(world.grid.width, (a.x1 + 1) * m.P) - 1, y1: Math.min(world.grid.height, (a.y1 + 1) * m.P) - 1 },
      axes, ...districtCharacter(axes),
      historic: c.historicShare > 0 && a.est >= c.historicShare * a.lots,
      density: a.homes > 0 ? a.lvl / a.homes : 0,
      wealth: a.homes > 0 && cityLv > 0 ? a.lv / a.homes / cityLv : 0,
    };
    list.push(d); byIndex[k] = d;
  });
  const listing = { day: dayOf(world), saved: world.districts.length, hash: districtBorderHash(world), list, byIndex };
  cache.set(world, listing);
  return listing;
}

function cached(world: World): Listing {
  if (!districtsEnabled()) return NONE;
  const c = cache.get(world);
  if (c && c.day === dayOf(world) && c.saved === world.districts.length && c.hash === districtBorderHash(world)) return c;
  // Outside the daily pass (a city just loaded): list what is saved; nothing is redrawn or named here.
  const m = measure(world), own = ownOf(world, m.n);
  return build(world, m, totals(world, m, own), cityHomeLandValue(m));
}

/**
 * The city's districts now, in the order they formed (for the map's labels and Inspect). Worked out once a
 * game day (by DistrictSystem's pass, or on the first call of a day), so it is cheap to call every frame.
 * Empty while districts are off.
 */
export function districts(world: World): readonly District[] {
  return cached(world).list;
}

/** The district tile (tx, ty) is in, or null where there is none. */
export function districtAt(world: World, tx: number, ty: number): District | null {
  const listing = cached(world);
  if (listing === NONE || tx < 0 || ty < 0 || tx >= world.grid.width || ty >= world.grid.height) return null;
  const { P, cols } = patchGrid(world), own = world.districtOwn;
  const k = own.length ? own[Math.floor(ty / P) * cols + Math.floor(tx / P)] : -1;
  return k >= 0 ? listing.byIndex[k] ?? null : null;
}

/**
 * For drawing outlines: which district each patch is in. `own[py * cols + px]` is a District's `index`, or -1;
 * a patch is `size` tiles square. An edge between two patches with different owners is a border. (A district
 * that is not listed, being too small now, still owns its patches: check against districts().)
 */
export function districtPatches(world: World): { size: number; cols: number; rows: number; own: Int16Array } {
  const { P, cols, rows, n } = patchGrid(world);
  return { size: P, cols, rows, own: districtsEnabled() ? ownOf(world, n) : new Int16Array(n).fill(-1) };
}

/** A district's name in `locale` ('en', 'zh', 'ja'), or null while it has none. */
export function districtName(d: District, locale: string): string | null {
  return districtNameText(d.nameIndex, locale);
}

/** Worlds that have had a daily pass in this session (see updateDistricts). */
const passed = new WeakSet<World>();

/**
 * The daily pass (DistrictSystem): every evalEveryDays (and the first time) the outlines are edited; every day
 * a district without a name is given one if one is left, and the list is worked out again.
 */
export function updateDistricts(world: World): void {
  if (!districtsEnabled()) return;
  const m = measure(world);
  const every = Math.max(1, Math.floor(cfg().evalEveryDays));
  // The first time: a world whose outlines were never drawn. Its array's length does not tell: a reader (the
  // renderer's districtPatches, Inspect) sizes it, all -1, before the first pass, and a save from before
  // districts then waited up to evalEveryDays for its first outlines (graphics, 2026-12-24). So: once per
  // world in a session, if no patch has an owner.
  const first = !passed.has(world) && (world.districtOwn.length !== m.n || !world.districtOwn.some((k) => k >= 0));
  passed.add(world);
  if (first || world.districtOwn.length !== m.n || dayOf(world) % every === 0) redrawDistricts(world, m);
  const aggs = totals(world, m, ownOf(world, m.n)), cityLv = cityHomeLandValue(m);
  nameDistricts(world, aggs, cityLv);
  build(world, m, aggs, cityLv);
}

// ── Saving ───────────────────────────────────────────────────────────────────────────────────────────────

/** Saved districts read back from a save: whole numbers on the map, one per anchor, a name used once. */
export function cleanDistricts(raw: unknown, tiles: number): SavedDistrict[] {
  if (!Array.isArray(raw)) return [];
  const out: SavedDistrict[] = [], anchors = new Set<number>(), names = new Set<number>();
  for (const r of raw as Partial<SavedDistrict>[]) {
    const tile = Math.floor(Number(r?.tile)), day = Math.floor(Number(r?.day)) || 0;
    let name = Math.floor(Number(r?.name));
    if (!(tile >= 0 && tile < tiles) || anchors.has(tile)) continue;
    if (!(name >= 0) || names.has(name)) name = -1;
    anchors.add(tile); if (name >= 0) names.add(name);
    const gone = Math.floor(Number(r?.gone));
    out.push(gone >= 0 && r?.gone !== undefined && r?.gone !== null ? { tile, name, day, gone } : { tile, name, day });
  }
  return out;
}

/** world.districtOwn for a save: the patch size and the owners as runs (owner, count, owner, count…). Null if nothing is drawn. */
export function packDistrictPatches(world: World): { size: number; runs: number[] } | null {
  const own = world.districtOwn;
  if (!own.length || !own.some((k) => k >= 0)) return null;
  const runs: number[] = [];
  for (let q = 0; q < own.length;) {
    let e = q + 1;
    while (e < own.length && own[e] === own[q]) e++;
    runs.push(own[q], e - q);
    q = e;
  }
  return { size: patchGrid(world).P, runs };
}

/**
 * The saved outlines read back. Empty (so the next pass draws from the anchors) if they are missing, were made
 * for another patch size or map, or name a district the save does not have.
 */
export function unpackDistrictPatches(world: World, raw: unknown): Int16Array {
  const { P, n } = patchGrid(world), none = new Int16Array(0);
  const r = raw as { size?: unknown; runs?: unknown } | null | undefined;
  if (!r || r.size !== P || !Array.isArray(r.runs) || r.runs.length % 2 !== 0) return none;
  const own = new Int16Array(n);
  let q = 0;
  for (let k = 0; k < r.runs.length; k += 2) {
    const owner = Math.floor(Number(r.runs[k])), count = Math.floor(Number(r.runs[k + 1]));
    if (!(owner >= -1 && owner < world.districts.length) || !(count > 0) || q + count > n) return none;
    own.fill(owner, q, q + count);
    q += count;
  }
  return q === n ? own : none;
}
