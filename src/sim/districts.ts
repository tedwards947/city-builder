// Named districts (VIBE_DESIGN.md, owner 2026-12-09): the built-up parts of the city, each with a character
// from the three vibe layers and a name it keeps.
//
//   A district   is a block of `BALANCE.districts.cellSize` tiles square (24: about 400 m, 2 × 2 of the request
//                cells) with at least `minLots` developed lots of any zone. Empty land has none. Once it has
//                formed it stays listed down to `keepLots`, so a label does not flicker.
//                (v1: a block can cut a real neighbourhood along a grid line. A smarter grouping can come later
//                without renaming anything: a saved district is an ANCHOR LOT, not a block.)
//   Character    the vibe layers averaged over its lots, as three axes from -1 to 1, each end checked against
//                what is really there (the layers alone mislead: no parks reads as far below neutral on green
//                as some industry does, and the egalitarian layer is how EVEN home values are, not how high):
//                  green       Green (+)       Industrial (-)  only with industry in or beside the block
//                                                              (`industryLots` developed I lots in it and the 8
//                                                              around) or pollution at its lots (`pollutionAt`);
//                                                              else no parks is neutral
//                  planned     Planned (+)     Organic (-)     as the layer has it: straight streets and one
//                                                              zone dominating are what it measures
//                  affordable  Affordable (+)  Upscale (-)     (the vibeEgalitarian layer) Upscale only where
//                                                              homes' land value is high (`upscaleLandValue` ×
//                                                              the city's home average), Affordable only where
//                                                              it is not; a block with no homes is neutral
//                A trait is named for each axis that leans at least `traitAt`. `strength` (0 to 1) is how far
//                the strongest axis leans; `lean` is that end. Later work (destinations, mini-events, rare
//                buildings) builds on strength.
//   Name         given once, by DistrictSystem on the game day the district forms, and saved (world.districts:
//                the anchor lot, the name's index in data/districtNames, the day). Picked from the unused names
//                that suit it: Green -> leafy, Industrial -> industrial, Upscale -> upscale, else neutral; a
//                'water' name only if the block holds water, a 'center' name only for the city's first district.
//                The pick is seeded by the city's seed and the anchor, and draws nothing from world.rng. A name
//                is never used twice in a city. With no name left (or no list) the district waits unnamed.
//
// OFF unless BALANCE.districts.enabled (main.ts turns it on with ?debug=true, until the map labels, the
// reviewed zh / ja names and these checks have been seen in play): a name is permanent once given, so players'
// cities get none yet. While off nothing forms, nothing is named, and districts() is empty.
//
// Nothing in the simulation reads districts yet: the layers, stats and budget are untouched.

import type { World } from './World';
import { BALANCE } from '../data/balance';
import { TERRAIN_WATER, ZONE_I, ZONE_R } from './constants';
import { districtNameList, districtNameText, listOf, type DistrictTag } from '../data/districtNames';

export type DistrictTrait = 'green' | 'industrial' | 'planned' | 'organic' | 'affordable' | 'upscale';
export interface DistrictAxes { green: number; planned: number; affordable: number }
/** A saved district: its anchor lot (a tile index), its name's index in the name list (-1: not named yet), the game day it formed. */
export interface SavedDistrict { tile: number; name: number; day: number }

export interface District {
  /** Its anchor lot's tile index: the same for the district's whole life. */
  id: number;
  /** Index into the name list (data/districtNames), or -1 while it has no name. See districtName(). */
  nameIndex: number;
  /** The game day it formed (-1: built up, but not yet seen by a daily pass). */
  day: number;
  /** Developed lots in it now. */
  lots: number;
  /** Where a label goes, in tiles (may be fractional): the middle of its lots. */
  labelX: number; labelY: number;
  /** The box around its lots, in tiles, inclusive. */
  bounds: { x0: number; y0: number; x1: number; y1: number };
  axes: DistrictAxes;
  /** The named ends, in axis order (green, planned, affordable); empty if it leans nowhere. */
  traits: DistrictTrait[];
  /** The end it leans to most, or null. */
  lean: DistrictTrait | null;
  /** How far the strongest axis leans, 0 to 1. */
  strength: number;
}

interface Config { enabled: boolean; cellSize: number; minLots: number; keepLots: number; traitAt: number; industryLots: number; pollutionAt: number; upscaleLandValue: number }
/** Districts are on (BALANCE.districts.enabled). */
export const districtsEnabled = (): boolean => cfg().enabled === true;
const cfg = (): Config => BALANCE.districts;

/** The block of tile (tx, ty). */
export function districtCell(world: World, tx: number, ty: number): number {
  const cs = cfg().cellSize;
  return Math.floor(ty / cs) * Math.ceil(world.grid.width / cs) + Math.floor(tx / cs);
}
const cellOfTile = (world: World, i: number): number => {
  const W = world.grid.width, x = i % W;
  return districtCell(world, x, (i - x) / W);
};

interface Acc { lots: number; sx: number; sy: number; x0: number; y0: number; x1: number; y1: number; g: number; p: number; e: number; ind: number; pol: number; homes: number; lv: number }

/** Every block's developed lots: how many, where, and their vibe. */
function measure(world: World): Map<number, Acc> {
  const out = new Map<number, Acc>();
  const { zone, devLevel, abandoned, vibeGreen, vibePlanned, vibeEgalitarian, pollution, landValue } = world.layers;
  const W = world.grid.width;
  const { zoned, zonedCount } = world.index;      // read once: outside a tick every read scans the map again
  for (let k = 0; k < zonedCount; k++) {
    const i = zoned[k];
    if (devLevel[i] === 0 || abandoned[i]) continue;
    const x = i % W, y = (i - x) / W, c = districtCell(world, x, y);
    let a = out.get(c);
    if (!a) out.set(c, a = { lots: 0, sx: 0, sy: 0, x0: x, y0: y, x1: x, y1: y, g: 0, p: 0, e: 0, ind: 0, pol: 0, homes: 0, lv: 0 });
    a.lots++; a.sx += x; a.sy += y;
    if (x < a.x0) a.x0 = x; if (x > a.x1) a.x1 = x;
    if (y < a.y0) a.y0 = y; if (y > a.y1) a.y1 = y;
    a.g += vibeGreen[i] - 128; a.p += vibePlanned[i] - 128; a.e += vibeEgalitarian[i] - 128;
    a.pol += pollution[i];
    if (zone[i] === ZONE_I) a.ind++;
    else if (zone[i] === ZONE_R) { a.homes++; a.lv += landValue[i]; }
  }
  return out;
}

const clamp1 = (v: number): number => Math.max(-1, Math.min(1, v));
/**
 * Every block's axes: the vibe layers' averages, with each end kept only where the city bears it out (see the
 * top of the file).
 */
function axesOfAll(world: World, accs: Map<number, Acc>): Map<number, DistrictAxes> {
  const { cellSize, industryLots, pollutionAt, upscaleLandValue } = cfg();
  const cols = Math.ceil(world.grid.width / cellSize), rows = Math.ceil(world.grid.height / cellSize);
  let homes = 0, lv = 0;
  for (const a of accs.values()) { homes += a.homes; lv += a.lv; }
  const cityLv = homes > 0 ? lv / homes : 0;
  const out = new Map<number, DistrictAxes>();
  for (const [c, a] of accs) {
    const n = Math.max(1, a.lots) * 128;
    let green = clamp1(a.g / n), affordable = clamp1(a.e / n);
    if (green < 0) {
      let ind = 0;
      const cx = c % cols, cy = Math.floor(c / cols);
      for (let dy = -1; dy <= 1; dy++) for (let dx = -1; dx <= 1; dx++) {
        const x = cx + dx, y = cy + dy;
        if (x >= 0 && y >= 0 && x < cols && y < rows) ind += accs.get(y * cols + x)?.ind ?? 0;
      }
      if (ind < industryLots && a.pol / Math.max(1, a.lots) < pollutionAt) green = 0;
    }
    const rich = a.homes > 0 && cityLv > 0 && a.lv / a.homes >= upscaleLandValue * cityLv;
    if (a.homes === 0 || (affordable < 0 && !rich) || (affordable > 0 && rich)) affordable = 0;
    out.set(c, { green, planned: clamp1(a.p / n), affordable });
  }
  return out;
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

function holdsWater(world: World, cell: number): boolean {
  const cs = cfg().cellSize, { width, height } = world.grid, cols = Math.ceil(width / cs);
  const x0 = (cell % cols) * cs, y0 = Math.floor(cell / cols) * cs, terrain = world.layers.terrain;
  for (let y = y0; y < Math.min(height, y0 + cs); y++) {
    for (let x = x0; x < Math.min(width, x0 + cs); x++) if (terrain[y * width + x] === TERRAIN_WATER) return true;
  }
  return false;
}

/** A whole number from the city's seed and a tile, well mixed (for the seeded pick; world.rng is not drawn from). */
function mix(seed: number, tile: number): number {
  let h = (seed ^ 0x9E3779B9) + Math.imul(tile + 1, 0x85EBCA6B) | 0;
  h = Math.imul(h ^ (h >>> 16), 0x45D9F3B);
  h = Math.imul(h ^ (h >>> 16), 0x45D9F3B);
  return (h ^ (h >>> 16)) >>> 0;
}

/**
 * The index of an unused name for a district, or -1 if none is left. Best first: a 'center' name for the
 * city's first district, then a name of the district's kind (`tag`), then a 'water' name where there is water;
 * among the equally good, one drawn by the city's seed and the anchor tile.
 */
export function pickDistrictName(seed: number, tile: number, tag: DistrictTag, water: boolean, first: boolean, used: ReadonlySet<number>): number {
  const list = districtNameList();
  let best: number[] = [], bestScore = -1;
  for (let k = 0; k < list.length; k++) {
    if (used.has(k)) continue;
    const e = list[k];
    if (!e || typeof e.name !== 'string') continue;
    const geo = listOf(e.geo), byWater = geo.includes('water'), center = geo.includes('center');
    if ((byWater && !water) || (center && !first)) continue;
    const score = (center ? 4 : 0) + (listOf(e.tags).includes(tag) ? 2 : 0) + (byWater ? 1 : 0);
    if (score > bestScore) { bestScore = score; best = [k]; }
    else if (score === bestScore) best.push(k);
  }
  return best.length ? best[mix(seed, tile) % best.length] : -1;
}

const cache = new WeakMap<World, { day: number; saved: number; list: District[]; byCell: Map<number, District> }>();
const dayOf = (world: World): number => Math.floor(world.tick / BALANCE.ticksPerDay);

function build(world: World, accs: Map<number, Acc>, axesBy = axesOfAll(world, accs)): District[] {
  const { minLots, keepLots } = cfg();
  const saved = new Map<number, SavedDistrict>();
  for (const d of world.districts) { const c = cellOfTile(world, d.tile); if (!saved.has(c)) saved.set(c, d); }
  const list: District[] = [], byCell = new Map<number, District>();
  for (const c of [...accs.keys()].sort((a, b) => a - b)) {
    const a = accs.get(c)!, s = saved.get(c);
    if (a.lots < (s ? keepLots : minLots)) continue;
    const axes = axesBy.get(c)!;
    const d: District = {
      id: s ? s.tile : -1 - c, nameIndex: s ? s.name : -1, day: s ? s.day : -1, lots: a.lots,
      labelX: a.sx / a.lots + 0.5, labelY: a.sy / a.lots + 0.5,
      bounds: { x0: a.x0, y0: a.y0, x1: a.x1, y1: a.y1 },
      axes, ...districtCharacter(axes),
    };
    list.push(d); byCell.set(c, d);
  }
  cache.set(world, { day: dayOf(world), saved: world.districts.length, list, byCell });
  return list;
}

const NONE = { day: -1, saved: -1, list: [] as District[], byCell: new Map<number, District>() };

function cached(world: World) {
  if (!districtsEnabled()) return NONE;
  let c = cache.get(world);
  if (!c || c.day !== dayOf(world) || c.saved !== world.districts.length) { build(world, measure(world)); c = cache.get(world)!; }
  return c;
}

/**
 * The city's districts now, in map order (for the map's labels and Inspect). Worked out once a game day (by
 * DistrictSystem's pass, or on the first call of a day), so it is cheap to call every frame; a district built
 * today shows from the next game day. Empty while districts are off.
 */
export function districts(world: World): readonly District[] {
  return cached(world).list;
}

/** The district tile (tx, ty) is in, or null on land that is not built up. */
export function districtAt(world: World, tx: number, ty: number): District | null {
  return cached(world).byCell.get(districtCell(world, tx, ty)) ?? null;
}

/** A district's name in `locale` ('en', 'zh', 'ja'), or null while it has none. */
export function districtName(d: District, locale: string): string | null {
  return districtNameText(d.nameIndex, locale);
}

/**
 * The daily pass (DistrictSystem): a block that has become built up forms a district, anchored at its lot
 * nearest the middle of its lots; every district without a name is given one if one is left. The most built-up
 * forms first, so in a city loaded from before districts the biggest is the 'center'.
 */
export function updateDistricts(world: World): void {
  if (!districtsEnabled()) return;
  const accs = measure(world), axesBy = axesOfAll(world, accs);
  const { minLots } = cfg();
  const have = new Set<number>(world.districts.map((d) => cellOfTile(world, d.tile)));
  const forming = [...accs.entries()].filter(([c, a]) => a.lots >= minLots && !have.has(c))
    .sort((a, b) => b[1].lots - a[1].lots || a[0] - b[0]);
  if (forming.length) {
    // Each forming block's lot nearest the middle of its lots.
    const want = new Map<number, { mx: number; my: number; tile: number; d: number }>();
    for (const [c, a] of forming) want.set(c, { mx: a.sx / a.lots, my: a.sy / a.lots, tile: -1, d: Infinity });
    const { devLevel, abandoned } = world.layers, W = world.grid.width;
    const { zoned, zonedCount } = world.index;
    for (let k = 0; k < zonedCount; k++) {
      const i = zoned[k];
      if (devLevel[i] === 0 || abandoned[i]) continue;
      const x = i % W, y = (i - x) / W, w = want.get(districtCell(world, x, y));
      if (!w) continue;
      const d = (x - w.mx) ** 2 + (y - w.my) ** 2;
      if (d < w.d || (d === w.d && i < w.tile)) { w.d = d; w.tile = i; }
    }
    const day = dayOf(world);
    for (const [c] of forming) world.districts.push({ tile: want.get(c)!.tile, name: -1, day });
  }
  if (districtNameList().length && world.districts.some((d) => d.name < 0)) {
    const used = new Set<number>();
    for (const d of world.districts) if (d.name >= 0) used.add(d.name);
    world.districts.forEach((d, k) => {
      if (d.name >= 0) return;
      const c = cellOfTile(world, d.tile), a = accs.get(c);
      if (!a) return;                           // nothing stands there now: it waits
      d.name = pickDistrictName(world.seed, d.tile, districtNameTag(axesBy.get(c)!), holdsWater(world, c), k === 0, used);
      if (d.name >= 0) used.add(d.name);
    });
  }
  build(world, accs, axesBy);
}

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
    out.push({ tile, name, day });
  }
  return out;
}
