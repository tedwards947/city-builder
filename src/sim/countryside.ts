// The countryside's ground (docs/COUNTRYSIDE_ECOSYSTEM.md; owner's answers 2026-12-15). Only in a game with land
// to buy (sim/annex.ts); numbers in BALANCE.annex.ground.
//
//   Moisture     One number for every patch of the plots' grid (4 × 4 tiles): a seeded "rain" (one slope across
//                the whole map plus a slow noise: a wet side and a dry side) scaled by the New City "Countryside"
//                choice, plus nearness to water. Everything below follows from it.
//   Bands        The ground types are bands of moisture, always in this order, wet to dry: FOREST (the map's own
//                woods, where it is wet enough for them), FARMLAND, GRASS, SCRUB, DESERT. Made once with the map
//                and saved with the plots (world.annex.ground). None only for a patch that is all water.
//   Rules        These hold on every map (tests in countryside.test.ts):
//                · Desert touches only desert, scrub and water: scrub at least `scrubRing` patches wide lies
//                  between it and anything greener, and it keeps `buffer` patches from forest. So desert never
//                  touches forest (the owner's rule) or farmland.
//                · No small regions: a desert, a farm belt or a scrap of scrub or grass under its least size
//                  is given to the type round it.
//                · Farmland keeps to the field grid: a 16 × 16 field cell is farmland all over (its woods and
//                  water apart) or not at all.
//                · How much is desert is held to the choice's range (`desert`: Dry at most 60%; Very dry about 85–90%).
//   Trees        fitTrees: no tree stands on scrub or desert; a line of trees is planted along rivers. The
//                light scatter on grass and farmland, the woods and the starting land are left as the map made them.
//   What shows   groundAt: on land not owned, the ground as made. On land the city owns, desert and scrub keep
//                their look (owner: "no lawn; lawns come with buildings"); farmland, grass and forest show nothing
//                of their own (the city's fields are its farmsteads': sim/farmland.ts; its woods are its trees).
//   The brush    The player may paint the ground of the city's own land Grass, Scrub or Desert, a patch at a time
//                (groundQuote; commands/PaintGroundCommand.ts). Looks only.
//   Play         Nothing in the simulation reads the ground: farms work on any of it (owner, 2026-12-15).

import type { World } from './World';
import { BALANCE } from '../data/balance';
import { TERRAIN_GRASS, TERRAIN_WATER, VEG_NONE } from './constants';
import { mulberry32 } from './rng';
import { fbm, mapKindFor } from './terrainGen';
import { patchClasses, PATCH_WATER, PATCH_FOREST, type AnnexState } from './annex';

export const GROUND_NONE = 0, GROUND_FARMLAND = 1, GROUND_FOREST = 2, GROUND_DESERT = 3, GROUND_GRASS = 4, GROUND_SCRUB = 5;
export type Ground = 0 | 1 | 2 | 3 | 4 | 5;
const GROUND_MAX = 5;
type Grid = Pick<AnnexState, 'size' | 'cols' | 'rows'>;

const DX8 = [-1, 1, 0, 0, -1, 1, -1, 1], DY8 = [0, 0, -1, 1, -1, -1, 1, 1];

/**
 * How far each patch is from the nearest patch `from` picks, in patches (a step sideways 1, a diagonal step √2: so
 * a band round a lake is round, not a diamond); Infinity if there is none.
 */
export function patchDistance(cols: number, rows: number, from: (q: number) => boolean): Float32Array {
  const n = cols * rows, d = new Float32Array(n).fill(Infinity), D = Math.SQRT2;
  for (let q = 0; q < n; q++) if (from(q)) d[q] = 0;
  const relax = (q: number, x: number, y: number, dx: number, dy: number, w: number): void => {
    const nx = x + dx, ny = y + dy;
    if (nx >= 0 && ny >= 0 && nx < cols && ny < rows && d[ny * cols + nx] + w < d[q]) d[q] = d[ny * cols + nx] + w;
  };
  for (let y = 0; y < rows; y++) for (let x = 0; x < cols; x++) { const q = y * cols + x; relax(q, x, y, -1, 0, 1); relax(q, x, y, 0, -1, 1); relax(q, x, y, -1, -1, D); relax(q, x, y, 1, -1, D); }
  for (let y = rows - 1; y >= 0; y--) for (let x = cols - 1; x >= 0; x--) { const q = y * cols + x; relax(q, x, y, 1, 0, 1); relax(q, x, y, 0, 1, 1); relax(q, x, y, 1, 1, D); relax(q, x, y, -1, 1, D); }
  return d;
}

/** Each region (patches of one type joined edge to edge) of type `g` smaller than `min` patches is handed to `to`. */
function dropSmall(ground: Uint8Array, cols: number, rows: number, g: number, min: number, to: (q: number) => number): void {
  const n = cols * rows, seen = new Uint8Array(n);
  for (let s = 0; s < n; s++) {
    if (ground[s] !== g || seen[s]) continue;
    const region = [s];
    seen[s] = 1;
    for (let h = 0; h < region.length; h++) {
      const q = region[h], x = q % cols, y = (q - x) / cols;
      for (let d = 0; d < 4; d++) {
        const nx = x + DX8[d], ny = y + DY8[d];
        if (nx < 0 || ny < 0 || nx >= cols || ny >= rows) continue;
        const r = ny * cols + nx;
        if (ground[r] === g && !seen[r]) { seen[r] = 1; region.push(r); }
      }
    }
    if (region.length < min) for (const q of region) ground[q] = to(q);
  }
}

/** The patch grid of a map: the plots' grid (sim/annex.ts makePlots uses the same). */
export function patchGrid(world: World): Grid {
  const size = Math.max(1, Math.floor(BALANCE.districts.patchSize));
  return { size, cols: Math.ceil(world.grid.width / size), rows: Math.ceil(world.grid.height / size) };
}

/** The moisture of every patch, 0 (driest) to 1 (see the top of the file). `cls`: patchClasses of the map. */
export function makeMoisture(world: World, a: Grid, cls: Uint8Array): Float32Array {
  const G = BALANCE.annex.ground, { cols, rows } = a, n = cols * rows;
  const R = G.rain[world.terrainOptions.countryside ?? 'farmland'];
  const rng = mulberry32((world.seed ^ 0xFA2B1AD) >>> 0);
  const water = patchDistance(cols, rows, (q) => cls[q] === PATCH_WATER);
  const angle = rng() * Math.PI * 2, ax = Math.cos(angle), ay = Math.sin(angle);
  const span = (Math.abs(ax) * cols + Math.abs(ay) * rows) / 2, grain = Math.max(4, Math.max(cols, rows) * G.noiseSpan);
  const salt = (world.seed ^ 0x3A1F) | 0;
  const m = new Float32Array(n);
  for (let q = 0; q < n; q++) {
    const x = q % cols, y = (q - x) / cols;
    const slope = 0.5 + 0.5 * ((x - cols / 2) * ax + (y - rows / 2) * ay) / span;
    // fbm keeps to the middle of 0–1: stretched here so the noise matters as much as the slope.
    const noise = Math.max(0, Math.min(1, 0.5 + (fbm(salt, x / grain, y / grain, 3) - 0.5) * 2));
    const rain = G.slope * slope + (1 - G.slope) * noise;
    const wet = Math.max(0, 1 - water[q] / Math.max(1, G.waterReach));
    m[q] = Math.max(0, Math.min(1, R.base + R.range * rain + R.waterWet * wet));
  }
  return m;
}

/**
 * The ground type of every patch, for a map just generated (see the top of the file). From the map's seed and
 * land alone: `world.rng` is not touched, and the map is not changed (fitTrees does that).
 */
export function makeGround(world: World, a: Grid): Uint8Array {
  const G = BALANCE.annex.ground, { cols, rows } = a, n = cols * rows;
  const R = G.rain[world.terrainOptions.countryside ?? 'farmland'];
  const cls = patchClasses(world, a.size, cols, rows);
  const m = makeMoisture(world, a, cls);
  // A shore patch (mostly water, some land) has ground too, or its land would show as a dark scrap on a desert coast.
  const dry = new Uint8Array(n), { width, height } = world.grid, terrain = world.layers.terrain;
  for (let y = 0; y < height; y++) for (let x = 0; x < width; x++) if (terrain[y * width + x] !== TERRAIN_WATER) dry[Math.floor(y / a.size) * cols + Math.floor(x / a.size)] = 1;
  // Where desert begins: the band's own line, moved so the desert is a share of the land in the choice's range.
  const land: number[] = [];
  for (let q = 0; q < n; q++) if (dry[q]) land.push(m[q]);
  land.sort((p, q) => p - q);
  const quantile = (share: number): number => land.length === 0 ? 0 : share <= 0 ? -1 : share >= 1 ? 2 : land[Math.min(land.length - 1, Math.floor(share * land.length))];
  const scrubAt = Math.min(Math.max(G.scrubAt, quantile(R.desert[0])), quantile(R.desert[1])), shift = scrubAt - G.scrubAt;
  const grassAt = G.grassAt + shift, farmAt = G.farmAt + shift, forestAt = G.forestAt + shift;
  const byMoisture = (q: number): number => m[q] >= farmAt ? GROUND_FARMLAND : m[q] >= grassAt ? GROUND_GRASS : m[q] >= scrubAt ? GROUND_SCRUB : GROUND_DESERT;
  let ground = new Uint8Array(n);
  // Forest: the map's own woods, where it is wet enough for them, and not the small ones.
  for (let q = 0; q < n; q++) if (cls[q] === PATCH_FOREST && m[q] >= forestAt) ground[q] = GROUND_FOREST;
  dropSmall(ground, cols, rows, GROUND_FOREST, G.minForest, () => GROUND_NONE);
  for (let q = 0; q < n; q++) if (dry[q] && ground[q] !== GROUND_FOREST) ground[q] = byMoisture(q);
  // Smooth: an open patch with at least 5 of the 8 around it of one other open type takes that type.
  const count = new Array<number>(GROUND_MAX + 1).fill(0);
  for (let pass = 0; pass < G.smoothPasses; pass++) {
    const next = ground.slice();
    for (let q = 0; q < n; q++) {
      if (ground[q] === GROUND_NONE || ground[q] === GROUND_FOREST) continue;
      const x = q % cols, y = (q - x) / cols;
      count.fill(0);
      for (let d = 0; d < 8; d++) {
        const nx = x + DX8[d], ny = y + DY8[d];
        if (nx >= 0 && ny >= 0 && nx < cols && ny < rows) count[ground[ny * cols + nx]]++;
      }
      for (let g = 1; g <= GROUND_MAX; g++) if (g !== ground[q] && g !== GROUND_FOREST && count[g] >= 5) next[q] = g;
    }
    ground = next;
  }
  // Desert keeps its distance from forest.
  const wood = patchDistance(cols, rows, (q) => ground[q] === GROUND_FOREST);
  const keepOff = (): void => { for (let q = 0; q < n; q++) if (ground[q] === GROUND_DESERT && wood[q] <= G.buffer) ground[q] = GROUND_SCRUB; };
  keepOff();
  // No confetti: a region too small is given to the type it lies in.
  dropSmall(ground, cols, rows, GROUND_DESERT, G.minDesert, () => GROUND_SCRUB);
  dropSmall(ground, cols, rows, GROUND_FARMLAND, G.minFarm, () => GROUND_GRASS);
  dropSmall(ground, cols, rows, GROUND_SCRUB, G.minScrub, (q) => m[q] >= (grassAt + scrubAt) / 2 ? GROUND_GRASS : GROUND_DESERT);
  keepOff();
  dropSmall(ground, cols, rows, GROUND_GRASS, G.minScrub, () => GROUND_FARMLAND);
  // Farmland keeps to the field grid: a field cell is farmland all over (its woods and water apart) when at
  // least half its open land is, and none of it otherwise (that farmland is grass).
  const B = Math.max(1, Math.round(16 / a.size));
  for (let by = 0; by < rows; by += B) for (let bx = 0; bx < cols; bx += B) {
    let farm = 0, open = 0;
    for (let y = by; y < Math.min(rows, by + B); y++) for (let x = bx; x < Math.min(cols, bx + B); x++) {
      const g = ground[y * cols + x];
      if (g === GROUND_NONE || g === GROUND_FOREST) continue;
      open++;
      if (g === GROUND_FARMLAND) farm++;
    }
    if (farm === 0 || farm === open) continue;
    const to = farm * 2 >= open ? GROUND_FARMLAND : GROUND_GRASS;
    for (let y = by; y < Math.min(rows, by + B); y++) for (let x = bx; x < Math.min(cols, bx + B); x++) {
      const q = y * cols + x, g = ground[q];
      if (g === GROUND_NONE || g === GROUND_FOREST) continue;
      if (to === GROUND_FARMLAND || g === GROUND_FARMLAND) ground[q] = to;
    }
  }
  // …and a farm belt (cells with farmland, joined side to side) under the least size is grass, cell by cell.
  {
    const bc = Math.ceil(cols / B), br = Math.ceil(rows / B), farmIn = new Int32Array(bc * br), seen = new Uint8Array(bc * br);
    for (let q = 0; q < n; q++) if (ground[q] === GROUND_FARMLAND) farmIn[Math.floor(Math.floor(q / cols) / B) * bc + Math.floor((q % cols) / B)]++;
    for (let s = 0; s < bc * br; s++) {
      if (farmIn[s] === 0 || seen[s]) continue;
      const belt = [s];
      let size = 0;
      seen[s] = 1;
      for (let h = 0; h < belt.length; h++) {
        const c = belt[h], x = c % bc, y = (c - x) / bc;
        size += farmIn[c];
        for (let d = 0; d < 4; d++) {
          const nx = x + DX8[d], ny = y + DY8[d];
          if (nx >= 0 && ny >= 0 && nx < bc && ny < br && farmIn[ny * bc + nx] > 0 && !seen[ny * bc + nx]) { seen[ny * bc + nx] = 1; belt.push(ny * bc + nx); }
        }
      }
      if (size >= G.minFarm) continue;
      for (const c of belt) {
        const x0 = (c % bc) * B, y0 = Math.floor(c / bc) * B;
        for (let y = y0; y < Math.min(rows, y0 + B); y++) for (let x = x0; x < Math.min(cols, x0 + B); x++) if (ground[y * cols + x] === GROUND_FARMLAND) ground[y * cols + x] = GROUND_GRASS;
      }
    }
  }
  // The bands keep their order: scrub `scrubRing` patches wide lies between desert and anything greener.
  const green = patchDistance(cols, rows, (q) => ground[q] === GROUND_FARMLAND || ground[q] === GROUND_FOREST || ground[q] === GROUND_GRASS);
  for (let q = 0; q < n; q++) if (ground[q] === GROUND_DESERT && green[q] < G.scrubRing + 0.5) ground[q] = GROUND_SCRUB;
  dropSmall(ground, cols, rows, GROUND_DESERT, G.minDesert, () => GROUND_SCRUB);   // what the ring cut off
  return ground;
}

/**
 * Make the map's trees fit the ground (a map just generated): every tree on scrub or desert goes, and a line of
 * trees is planted along the rivers (a River map's narrow water: not a lake's or the sea's shore), where the ground is not
 * scrub or desert. The whole map, the starting land too. Everything else stands as the map made it: the woods, and
 * the light scatter on grass and farmland the Vegetation setting gives. Own seeded rng. Returns the trees taken and planted.
 */
export function fitTrees(world: World, a: Grid & Pick<AnnexState, 'ground'>): { taken: number; planted: number } {
  const T = BALANCE.annex.ground.riparian, { width, height } = world.grid, { cols, size, ground } = a;
  const veg = world.layers.vegetation, terrain = world.layers.terrain;
  const groundOf = (x: number, y: number): number => ground[Math.floor(y / size) * cols + Math.floor(x / size)];
  let taken = 0, planted = 0;
  for (let y = 0; y < height; y++) for (let x = 0; x < width; x++) {
    const i = y * width + x, g = groundOf(x, y);
    if (veg[i] !== VEG_NONE && (g === GROUND_DESERT || g === GROUND_SCRUB)) { veg[i] = VEG_NONE; taken++; world.grid.markDirty(x, y); }
  }
  // Water counted over any rectangle in one step: a table of running sums.
  const S = new Int32Array((width + 1) * (height + 1));
  for (let y = 0; y < height; y++) for (let x = 0; x < width; x++) {
    S[(y + 1) * (width + 1) + x + 1] = (terrain[y * width + x] === TERRAIN_WATER ? 1 : 0) + S[y * (width + 1) + x + 1] + S[(y + 1) * (width + 1) + x] - S[y * (width + 1) + x];
  }
  const waterIn = (x: number, y: number, r: number): number => {
    const x0 = Math.max(0, x - r), y0 = Math.max(0, y - r), x1 = Math.min(width, x + r + 1), y1 = Math.min(height, y + r + 1);
    return S[y1 * (width + 1) + x1] - S[y0 * (width + 1) + x1] - S[y1 * (width + 1) + x0] + S[y0 * (width + 1) + x0];
  };
  const tilesIn = (x: number, y: number, r: number): number => (Math.min(width, x + r + 1) - Math.max(0, x - r)) * (Math.min(height, y + r + 1) - Math.max(0, y - r));
  // Only a River map (and the old Classic generator) has rivers: the other kinds' water is lakes and sea.
  const kind = mapKindFor(world.terrainOptions.mapType ?? 'classic', world.seed);
  if (kind !== null && kind !== 'river') return { taken, planted };
  const rng = mulberry32((world.seed ^ 0x51DE7) >>> 0), main = 1 + Math.floor(rng() * 6);
  for (let y = 0; y < height; y++) for (let x = 0; x < width; x++) {
    const roll = rng(), pick = rng();                    // drawn for every tile, so the rolls do not depend on the land
    const i = y * width + x;
    if (terrain[i] !== TERRAIN_GRASS || veg[i] !== VEG_NONE || roll >= T.chance) continue;
    const g = groundOf(x, y);
    if (g === GROUND_DESERT || g === GROUND_SCRUB || g === GROUND_NONE) continue;
    if (waterIn(x, y, T.reach) === 0 || waterIn(x, y, T.look) > T.narrow * tilesIn(x, y, T.look)) continue;
    veg[i] = pick < 0.75 ? main : 1 + Math.floor((pick - 0.75) * 4 * 6);
    planted++;
    world.grid.markDirty(x, y);
  }
  return { taken, planted };
}

/**
 * The ground showing at tile `i`. On land not owned: as it was made. On land the city owns: desert and scrub
 * still (they keep their look when annexed; what is built on them draws over it), nothing for the rest. None on
 * water or in a game with no land to buy.
 */
export function groundAt(world: World, i: number): Ground {
  const a = world.annex;
  if (!a) return GROUND_NONE;
  const W = world.grid.width, x = i % W, q = Math.floor(((i - x) / W) / a.size) * a.cols + Math.floor(x / a.size);
  const g = a.ground[q] as Ground;
  return a.owned[a.plotOf[q]] !== 1 || g === GROUND_DESERT || g === GROUND_SCRUB ? g : GROUND_NONE;
}

/** What the Ground brush paints (commands/PaintGroundCommand.ts). */
export type PaintGround = typeof GROUND_GRASS | typeof GROUND_SCRUB | typeof GROUND_DESERT;
/** How green a ground type is, for the brush's price: desert 0, scrub 1, the rest 2. */
const greenness = (g: number): number => g === GROUND_DESERT ? 0 : g === GROUND_SCRUB ? 1 : 2;

/**
 * What painting `tiles` (tile indices) with `ground` would do and cost: the patches of the ground's grid (4 × 4
 * tiles) under them that are not all water and not that ground already, the dry tiles in those patches, and the
 * price (BALANCE.annex.ground.paint: per dry tile; greener costs the target's price, drier or as green the cheap
 * `drier`). Ownership is the command's business. Nothing in a game with no land to buy.
 */
export function groundQuote(world: World, tiles: readonly number[], ground: PaintGround): { patches: number[]; tiles: number; cost: number; affordable: boolean } {
  const a = world.annex, out = { patches: [] as number[], tiles: 0, cost: 0, affordable: true };
  if (!a) return out;
  const P = BALANCE.annex.ground.paint, { width, height } = world.grid, n = width * height, seen = new Set<number>();
  const price = ground === GROUND_GRASS ? P.grass : ground === GROUND_SCRUB ? P.scrub : P.desert;
  for (const i of tiles) {
    if (i < 0 || i >= n) continue;
    const x = i % width, q = Math.floor(((i - x) / width) / a.size) * a.cols + Math.floor(x / a.size);
    if (seen.has(q)) continue;
    seen.add(q);
    const now = a.ground[q];
    if (now === GROUND_NONE || now === ground) continue;
    let dry = 0;
    const x0 = (q % a.cols) * a.size, y0 = Math.floor(q / a.cols) * a.size;
    for (let y = y0; y < Math.min(height, y0 + a.size); y++) for (let tx = x0; tx < Math.min(width, x0 + a.size); tx++) if (world.layers.terrain[y * width + tx] !== TERRAIN_WATER) dry++;
    out.patches.push(q);
    out.tiles += dry;
    out.cost += dry * (greenness(ground) > greenness(now) ? price : P.drier);
  }
  out.affordable = world.budget.money >= out.cost;
  return out;
}

/** `ground` for a save: runs of (type, count) over the patches. */
export function packGround(ground: Uint8Array): number[] {
  const runs: number[] = [];
  for (let q = 0; q < ground.length;) {
    let e = q + 1;
    while (e < ground.length && ground[e] === ground[q]) e++;
    runs.push(ground[q], e - q);
    q = e;
  }
  return runs;
}

/** Saved ground read back for `n` patches. All none (plain land everywhere) if it is missing or damaged: scenery must never cost a city its save. */
export function unpackGround(raw: unknown, n: number): Uint8Array {
  const ground = new Uint8Array(n);
  if (!Array.isArray(raw) || raw.length % 2 !== 0) return ground;
  let q = 0;
  for (let k = 0; k < raw.length; k += 2) {
    const g = Number(raw[k]), len = Number(raw[k + 1]);
    if (!Number.isInteger(g) || g < 0 || g > GROUND_MAX || !Number.isInteger(len) || len < 1 || q + len > n) return new Uint8Array(n);
    ground.fill(g, q, q + len);
    q += len;
  }
  return q === n ? ground : new Uint8Array(n);
}
