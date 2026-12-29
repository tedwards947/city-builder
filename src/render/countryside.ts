// The countryside on land the city does not own (sim/countryside.ts; owner's picks 2026-12-13, review/countryside):
//
//   Desert     A · dry scrub: flat sand tile by tile, a shade off from tile to tile, scrub clumps and dry tufts.
//   Roads      Country roads on land not owned (annex.roads: scenery until the plot is bought): packed gravel.
//   Farmland   C · farmsteads: fields on one map-wide grid of 16 × 16-tile cells. A farmstead (barn, silo, house on a
//              2 × 2 yard) sits at a grid corner and works the four cells round it; each cell's field is one crop in
//              rows, and a dirt track runs down the one-tile lane on each worked cell's west and north edge (the
//              lanes: x % 16 = 0 or y % 16 = 0). Farmland no farmstead works stays grass.
//   Forest     A · as it is: the map's own trees.
//
// The ground is baked into the map's chunks (chunkPainter.ts paintChunk), so it costs nothing a frame; the
// farmsteads stand up out of the ground and are drawn each frame (render/landOverlay.ts), few at a time.
// Small things (bushes) are drawn about three times life size, as the wild trees are; fields, tracks and buildings
// are true size (17 m a tile, 0.04 tile of height a metre: docs/SCALE.md).
//
// The fields come from the engine (sim/farmland.ts farmStatus): the city's own (`state`: 1 cut off from the roads, drawn
// faded; 2 alive), worked by its farmstead buildings (BUILDING_FARMSTEAD), and the countryside's would-be fields
// (`country`) round annex.farmsteads. Nothing is made up here: a map with no countryside farmsteads shows none.

import type { World } from '../sim/World';
import type { AnnexState } from '../sim/annex';
import { GROUND_FARMLAND, GROUND_DESERT, GROUND_SCRUB, GROUND_GRASS } from '../sim/countryside';
import { patchLoops, smoothLoop } from './landOverlay';
import { TERRAIN_GRASS, BUILDING_FARMSTEAD } from '../sim/constants';
import { farmStatus } from '../sim/farmland';
import { calendarDay } from '../sim/calendar';

export const FIELD = 16;

// ── Small helpers ────────────────────────────────────────────────────────────────────────────────────────────────

/** A fixed draw in [0, 1) for (x, y, k): the same everywhere, so chunks meet without seams. */
export function hash(x: number, y: number, k = 0): number {
  let h = (x * 374761393 + y * 668265263 + k * 2147483647) | 0;
  h = Math.imul(h ^ (h >>> 13), 1274126177);
  return ((h ^ (h >>> 16)) >>> 0) / 4294967296;
}
export type RGB = readonly [number, number, number];
const rgb = (c: RGB, f = 1): string => `rgb(${Math.min(255, Math.round(c[0] * f))},${Math.min(255, Math.round(c[1] * f))},${Math.min(255, Math.round(c[2] * f))})`;


// ── What the countryside holds ───────────────────────────────────────────────────────────────────────────────────

/**
 * Per tile: 0 nothing, 1 a field, 2 a farm lane (track), 3 a farmstead's yard, 4 a field cut off from the roads,
 * 5 desert sand, 6 a country road (scenery on land not owned: annex.roads).
 */
export const C_NONE = 0, C_FIELD = 1, C_LANE = 2, C_YARD = 3, C_DULL = 4, C_SAND = 5, C_ROAD = 6, C_DRIVE = 7, C_SCRUB = 8, C_PASTURE = 9;   // 8 dry grass (scrub), 9 pasture

export interface Countryside {
  state: AnnexState; version: number; farms: number; layout: number; fields: number;
  /** The farming season it was drawn for (SEASONS index); fields are redrawn when it turns. */
  season: number;
  /** Per tile, what the countryside makes of it (C_…). */
  tiles: Uint8Array;
  /** Per 16-tile cell: how its farm uses it (ROLE_…). */
  roles: Uint8Array;
  /** Per cell: its farm's type (FARM_KINDS index), or 255 for none. */
  kinds: Uint8Array;
  /** The countryside's farmsteads (land not owned), by their yard's north-west tile. */
  steads: { x: number; y: number }[];
  /** Nothing on any tile: all the city's land, no farmstead, no desert or scrub. An edit then costs nothing to follow. */
  bare: boolean;
}

const memo = new WeakMap<World, Countryside>();

// ── Farm types and seasons (owner's picks, 2026-12-14: review/farms) ─────────────────────────────────────────────
/** What a farm keeps. Picked from its farmstead's tile, so it never changes (and a countryside farm keeps its type when bought). */
export const FARM_KINDS = ['crops', 'dairy', 'beef', 'pigs', 'sheep'] as const;
export type FarmKind = typeof FARM_KINDS[number];
/** Half the farms grow crops; the rest keep one kind of livestock. */
export function farmKindAt(tx: number, ty: number): FarmKind {
  const r = hash(tx, ty, 77);
  return r < 0.5 ? 'crops' : FARM_KINDS[1 + Math.floor((r - 0.5) * 8)];
}
/** How a farm uses a cell: crops, pasture, a beef feedlot, pig pens. */
export const ROLE_NONE = 0, ROLE_CROP = 1, ROLE_PASTURE = 2, ROLE_FEEDLOT = 3, ROLE_PENS = 4;
/** The farming seasons (no snow: owner, 2026-12-14). A 360-day year of 30-day months: Dec–Feb winter, Mar–Apr spring, May–Jul summer, Aug–Sep harvest, Oct–Nov autumn. */
export const SEASONS = ['winter', 'spring', 'summer', 'harvest', 'autumn'] as const;
const SEASON_OF_MONTH = [0, 0, 1, 1, 2, 2, 2, 3, 3, 4, 4, 0];
export function farmSeason(world: World): number {
  const day = calendarDay(world) % 360;   // the calendar's day, not days played: a new game begins in spring (world.startDay)
  return SEASON_OF_MONTH[Math.floor(day / 30)];
}
const sameArray = (p: Uint8Array, q: Uint8Array) => p.length === q.length && p.every((v, k) => v === q[k]);

/**
 * What the countryside makes of each tile, worked out again only when ownership, the farms (farmStatus version), the
 * layout or the fields' ground change. Null with no annexing.
 */
export function countryside(world: World): Countryside | null {
  const a = world.annex;
  if (!a) return null;
  const fs = farmStatus(world), hit = memo.get(world), season = farmSeason(world);
  if (hit && hit.state === a && hit.version === a.version && hit.farms === fs.version && hit.layout === world.layoutVersion && hit.fields === world.fieldVersion) {
    // A season's turn: the fields look different, so the chunks look again (once).
    if (hit.season !== season) { hit.season = season; world.grid.markAllDirty(); }
    return hit;
  }
  const { width: W, height: H } = world.grid, L = world.layers, key = { state: a, version: a.version, farms: fs.version, layout: world.layoutVersion, fields: world.fieldVersion, season };
  if (!fs.any && !a.owned.includes(0) && !a.ground.includes(GROUND_DESERT) && !a.ground.includes(GROUND_SCRUB)) {
    if (hit?.bare) return Object.assign(hit, key);
    const cells = Math.ceil(W / FIELD) * Math.ceil(H / FIELD);
    const none: Countryside = { ...key, tiles: new Uint8Array(W * H), roles: new Uint8Array(cells), kinds: new Uint8Array(cells).fill(255), steads: [], bare: true };
    if (hit) world.grid.markAllDirty();
    memo.set(world, none);
    return none;
  }
  // What the last drawing was made from is kept, so after an edit only the cells it changed are worked out again, with
  // the cells round them (a full build is the same work on every cell). New land or ground starts afresh.
  const farm = fs.any ? [fs.state, fs.drive, fs.country] : [], inputs = [L.terrain, L.roadClass, L.building, L.rail, L.zone, L.vegetation, ...farm];
  const last = hit && !hit.bare && hit.state === a && hit.version === a.version && hit.steads.length === a.farmsteads.length ? works.get(hit) : undefined;
  const keep = last && last.inputs.length === inputs.length ? last : undefined;
  const cols = Math.ceil(W / FIELD), rows = Math.ceil(H / FIELD), todo = new Uint8Array(cols * rows);
  const work: Work = keep ?? { inputs: inputs.map((v) => v.slice()), first: new Int32Array(cols * rows).fill(-1), steadYard: new Uint8Array(W * H) };
  const tiles = keep ? hit!.tiles : new Uint8Array(W * H), steads: Countryside['steads'] = keep ? hit!.steads : a.farmsteads.map((s) => ({ x: s.x, y: s.y }));
  if (keep) inputs.forEach((now, k) => changedCells(now, keep.inputs[k], W, H, cols, rows, todo));
  else {
    todo.fill(1);
    for (const s of steads) for (let dy = 0; dy < 2; dy++) for (let dx = 0; dx < 2; dx++) if (s.x + dx < W && s.y + dy < H) work.steadYard[(s.y + dy) * W + s.x + dx] = 1;
  }
  let changed = false;
  for (let k = 0; k < todo.length; k++) {
    if (todo[k] === 0) continue;
    const cx = k % cols, cy = (k - cx) / cols, x0 = cx * FIELD, y0 = cy * FIELD, now = cellTiles(world, a, farm, work.steadYard, cx, cy);
    work.first[k] = -1;
    for (let ty = y0; ty < Math.min(H, y0 + FIELD); ty++) for (let tx = x0; tx < Math.min(W, x0 + FIELD); tx++) {
      const i = ty * W + tx, v = now[(ty - y0) * FIELD + tx - x0];
      if (work.first[k] < 0 && (v === C_FIELD || v === C_DULL)) work.first[k] = i;
      if (tiles[i] !== v) { tiles[i] = v; changed = true; }
    }
  }
  // Each worked cell's farm (the farmstead working it), that farm's type, and how it uses the cell: dairy and sheep
  // graze all their cells; beef keeps a feedlot in its first cell (north-west first), pigs their pens; the rest crops.
  const kinds = new Uint8Array(cols * rows).fill(255), roles = new Uint8Array(cols * rows), byFarm = new Map<number, number[]>();
  for (let k = 0; k < work.first.length; k++) {
    const first = work.first[k];
    if (first < 0) continue;
    let anchor = fs.any && fs.owner[first] > 0 ? fs.owner[first] - 1 : -1;
    if (anchor < 0) {   // a countryside cell: the nearest countryside farmstead
      let best = Infinity;
      const mx = (k % cols) * FIELD + 8, my = Math.floor(k / cols) * FIELD + 8;
      for (const st of steads) { const d = Math.abs(st.x + 1 - mx) + Math.abs(st.y + 1 - my); if (d < best) { best = d; anchor = st.y * W + st.x; } }
    }
    if (anchor < 0) continue;
    kinds[k] = FARM_KINDS.indexOf(farmKindAt(anchor % W, Math.floor(anchor / W)));
    (byFarm.get(anchor) ?? byFarm.set(anchor, []).get(anchor)!).push(k);   // in order: north-west first
  }
  for (const cells of byFarm.values()) cells.forEach((k, n) => {
    const kind = FARM_KINDS[kinds[k]];
    roles[k] = kind === 'dairy' || kind === 'sheep' ? ROLE_PASTURE : kind === 'beef' ? (n === 0 ? ROLE_FEEDLOT : ROLE_PASTURE) : kind === 'pigs' && n === 0 ? ROLE_PENS : ROLE_CROP;
  });
  // It changed, or the season turned: have the chunks look again. All of them, not only those near the edit: a tool marks
  // just the chunk it worked in, and the one beside it may lean on that tile too (the forest floor's corners).
  if (hit && (hit.season !== season || (keep ? changed : !sameArray(hit.tiles, tiles)))) world.grid.markAllDirty();
  if (keep && !changed && sameArray(hit!.kinds, kinds) && sameArray(hit!.roles, roles)) return Object.assign(hit!, key);
  const out: Countryside = { ...key, tiles, roles, kinds, steads, bare: false };
  works.set(out, work);
  memo.set(world, out);
  return out;
}

/** What a Countryside was made from, kept to tell what an edit changed. */
interface Work {
  /** Copies of the layers it reads (and the farms' state, driveways and countryside fields, when there are farms). */
  inputs: Uint8Array[];
  /** Per cell, its first field tile, or -1. */
  first: Int32Array;
  /** Per tile, 1 in a countryside farmstead's yard. */
  steadYard: Uint8Array;
}
const works = new WeakMap<Countryside, Work>();

/**
 * Marks in `todo` the cells where `now` differs from `was`, and the eight round each (a tile's neighbours, up to three
 * away, decide whether it is a crumb), and brings `was` up to date. Four tiles at a time where they are the same.
 */
function changedCells(now: Uint8Array, was: Uint8Array, W: number, H: number, cols: number, rows: number, todo: Uint8Array): void {
  const n = W * H, words = now.byteOffset % 4 === 0 ? n >> 2 : 0;
  const see = (i: number): void => {
    if (now[i] === was[i]) return;
    was[i] = now[i];
    const cx = Math.floor((i % W) / FIELD), cy = Math.floor(i / W / FIELD);
    for (let y = Math.max(0, cy - 1); y <= Math.min(rows - 1, cy + 1); y++) for (let x = Math.max(0, cx - 1); x <= Math.min(cols - 1, cx + 1); x++) todo[y * cols + x] = 1;
  };
  if (words > 0) {
    const p = new Uint32Array(now.buffer, now.byteOffset, words), q = new Uint32Array(was.buffer, was.byteOffset, words);
    for (let k = 0; k < words; k++) if (p[k] !== q[k]) for (let i = k * 4; i < k * 4 + 4; i++) see(i);
  }
  for (let i = words * 4; i < n; i++) see(i);
}

/** Tiles round a cell that can decide whether its edge tiles are crumbs: one for each pass. */
const RIM = 3, BOX = FIELD + 2 * RIM;
const box = new Uint8Array(BOX * BOX), cellOut = new Uint8Array(FIELD * FIELD);

/** What the countryside makes of each tile of cell (cx, cy), row by row (a shared array: read it at once). `farm`: the farms' state, driveways and countryside fields, or empty. */
function cellTiles(world: World, a: AnnexState, farm: readonly Uint8Array[], steadYard: Uint8Array, cx: number, cy: number): Uint8Array {
  const { width: W, height: H } = world.grid, L = world.layers, S = a.size, roads = a.roads, x0 = cx * FIELD, y0 = cy * FIELD;
  box.fill(C_NONE);
  const [state, drive, country] = farm;
  let fields = false;
  // The cell, then the rim round it too if it has a field.
  const lay = (rim: number): void => {
    for (let ty = Math.max(0, y0 - rim); ty < Math.min(H, y0 + FIELD + rim); ty++) for (let tx = Math.max(0, x0 - rim); tx < Math.min(W, x0 + FIELD + rim); tx++) {
      const i = ty * W + tx;
      // The city's own fields, a farmstead's driveway (a dirt track from its yard to the street), the yards (the building
      // is drawn over its yard); then the countryside's would-be fields and yards: only those the engine placed. A map with
      // none (Very dry, some Dry maps) has none drawn either, so annexing never promises farms that are not there.
      let v = C_NONE;
      if (steadYard[i] === 1 || L.building[i] === BUILDING_FARMSTEAD) v = C_YARD;
      else if (state && drive[i]) v = C_DRIVE;
      else if (state && state[i]) v = state[i] === 2 ? C_FIELD : C_DULL;
      else if (state && country[i]) v = C_FIELD;
      if (v === C_FIELD || v === C_DULL) fields = true;
      box[(ty - y0 + RIM) * BOX + tx - x0 + RIM] = v;
    }
  };
  lay(0);
  if (fields) {
    lay(RIM);
    // No confetti (owner, 2026-12-14: a farm in woodland was "way too gorey"): a field tile with fewer than two field
    // tiles beside it is left as plain ground. The simulation now drops such crumbs itself and keeps fields to whole
    // cells, never split by a plot border (sim/farmland.ts, #891), so this is a guard that finds little to do.
    for (let pass = 0; pass < RIM; pass++) {
      const drop: number[] = [];
      for (let y = 0; y < BOX; y++) for (let x = 0; x < BOX; x++) {
        const q = y * BOX + x, v = box[q];
        if (v !== C_FIELD && v !== C_DULL) continue;
        let k = 0;
        if (x > 0 && box[q - 1] === v) k++;
        if (x < BOX - 1 && box[q + 1] === v) k++;
        if (y > 0 && box[q - BOX] === v) k++;
        if (y < BOX - 1 && box[q + BOX] === v) k++;
        if (k < 2) drop.push(q);
      }
      if (!drop.length) break;
      for (const q of drop) box[q] = C_NONE;
    }
  }
  // Country roads, and the desert: open ground in desert patches on land not owned, tile by tile.
  cellOut.fill(C_NONE);
  for (let ty = y0; ty < Math.min(H, y0 + FIELD); ty++) for (let tx = x0; tx < Math.min(W, x0 + FIELD); tx++) {
    const i = ty * W + tx, q = Math.floor(ty / S) * a.cols + Math.floor(tx / S), mine = a.owned[a.plotOf[q]] === 1, road = roads !== undefined && roads[i] !== 0;
    let v = box[(ty - y0 + RIM) * BOX + tx - x0 + RIM];
    if (road && !mine) v = C_ROAD;
    else if (v === C_NONE && !road && L.terrain[i] === TERRAIN_GRASS && L.roadClass[i] === 0 && L.building[i] === 0 && L.rail[i] === 0) {
      // Desert and scrub keep their look on land the city owns too, until something is zoned or built there
      // (owner, 2026-12-15: "no lawn; lawns come with buildings"). Pasture (grass, and farmland nobody works) shows
      // only on land not owned.
      const g = a.ground[q];
      if ((g === GROUND_DESERT || g === GROUND_SCRUB) && (!mine || L.zone[i] === 0)) v = g === GROUND_DESERT ? C_SAND : C_SCRUB;
      else if (!mine && (g === GROUND_GRASS || g === GROUND_FARMLAND) && L.vegetation[i] === 0) v = C_PASTURE;
    }
    cellOut[(ty - y0) * FIELD + tx - x0] = v;
  }
  return cellOut;
}

// ── Painting the ground (into a chunk) ───────────────────────────────────────────────────────────────────────────

const DRY_GRASS: RGB = [168, 160, 104], PASTURE: RGB = [118, 160, 84];   // dry grass (scrub) and pasture (owner's picks, 2026-12-15)
const SAND: RGB = [222, 200, 152], SAGE: RGB = [128, 142, 96], SAGE_DARK: RGB = [112, 126, 82], DRY: RGB = [190, 176, 112];
const TRACK: RGB = [180, 154, 110], DIRT_ROAD: RGB = [166, 144, 106];

/**
 * Paints the countryside ground of the chunk whose north-west tile is (x0, y0), `n` × `m` tiles at `ts` px a tile,
 * into `ctx` (the chunk's own canvas, its origin at that tile). Everything is square to the tiles, like the rest of
 * the map (owner, 2026-12-14).
 */
export function paintCountryside(ctx: CanvasRenderingContext2D, world: World, x0: number, y0: number, n: number, m: number, ts: number): void {
  const c = countryside(world);
  if (!c) return;
  const { width: W, height: H } = world.grid, L = world.layers, t = c.tiles;
  // The chunk's far edge is the canvas's edge (it is a pixel or two wider than n × ts): stopping short leaves a seam.
  const X = (tx: number) => (tx >= x0 + n ? ctx.canvas.width : Math.floor((tx - x0) * ts)), Y = (ty: number) => (ty >= y0 + m ? ctx.canvas.height : Math.floor((ty - y0) * ts));
  const at = (tx: number, ty: number) => (tx >= 0 && ty >= 0 && tx < W && ty < H ? t[ty * W + tx] : C_NONE);
  const detail = ts >= 6;
  // Desert, tile by tile: flat sand, each tile only a shade off its neighbours (owner: the old desert was too splotchy).
  for (let ty = y0; ty < y0 + m; ty++) for (let tx = x0; tx < x0 + n; tx++) {
    const kind = at(tx, ty);
    if (kind !== C_SAND && kind !== C_SCRUB && kind !== C_PASTURE) continue;
    ctx.fillStyle = rgb(kind === C_SAND ? SAND : kind === C_SCRUB ? DRY_GRASS : PASTURE, 0.985 + 0.03 * hash(tx, ty, 1));
    ctx.fillRect(X(tx), Y(ty), X(tx + 1) - X(tx), Y(ty + 1) - Y(ty));
  }
  // Plants (owner's picks, 2026-12-15, review/flora; each 16-tile cell keeps one look). Desert: saguaro country,
  // Joshua trees, or low and sparse. Scrub: sagebrush, or bunchgrass. Pasture: a few clover patches. They stand up
  // the screen, so the row below this chunk and the columns either side are drawn too (their tops reach onto this
  // canvas); back to front, a row's plants over the row behind.
  if (detail) for (let ty = y0; ty <= y0 + m; ty++) for (let tx = x0 - 1; tx <= x0 + n; tx++) {
    const kind = at(tx, ty);
    if (kind !== C_SAND && kind !== C_SCRUB && kind !== C_PASTURE) continue;
    const r = hash(tx, ty, 2), look = hash(Math.floor(tx / FIELD), Math.floor(ty / FIELD), 41), k = ty * 4096 + tx;
    const x = Math.floor((tx - x0) * ts), y = Math.floor((ty - y0) * ts), px = x + ts * (0.3 + 0.4 * hash(tx, ty, 3)), py = y + ts * (0.55 + 0.35 * hash(tx, ty, 4));
    if (kind === C_SAND) {
      if (look < 1 / 3) { if (r < 0.035) saguaro(ctx, px, py, ts, k); else if (r < 0.07) barrel(ctx, px, py, ts); else if (r < 0.1) pear(ctx, px, py, ts, k); else if (r < 0.2) scrubClump(ctx, px, py, ts); else if (r > 0.975) rock(ctx, px, py, ts); }
      else if (look < 2 / 3) { if (r < 0.03) joshua(ctx, px, py, ts, k); else if (r < 0.06) barrel(ctx, px, py, ts); else if (r < 0.2) scrubClump(ctx, px, py, ts); else if (r > 0.97) rock(ctx, px, py, ts); }
      else { if (r < 0.05) barrel(ctx, px, py, ts); else if (r < 0.09) pear(ctx, px, py, ts, k); else if (r < 0.2) scrubClump(ctx, px, py, ts); else if (r > 0.975) rock(ctx, px, py, ts); }
    } else if (kind === C_SCRUB) {
      if (look < 0.5) { if (r < 0.26) scrubClump(ctx, px, py, ts, SAGE); else if (r < 0.62) tufts(ctx, x, y, ts, k); }
      else { if (r < 0.22) tussock(ctx, px, py, ts); else if (r < 0.32) scrubClump(ctx, px, py, ts, SAGE_DARK); else if (r < 0.6) tufts(ctx, x, y, ts, k); }
    } else if (r < 0.12) {
      ctx.fillStyle = rgb([PASTURE[0] * 1.12, PASTURE[1] * 1.12, PASTURE[2] * 1.12]);
      const s = Math.max(1, Math.round(ts * 0.18)); ctx.fillRect(x + ts * hash(tx, ty, 5) * 0.7, y + ts * hash(ty, tx, 6) * 0.7, s, s);
    }
  }
  // Fields, by how their farm uses them (crops through the seasons, pasture, a feedlot, pens), then the hedgerows on
  // the cells' edge lines, then driveways, yards and country roads.
  const cols = Math.ceil(W / FIELD), season = SEASONS[c.season];
  const cellPath = (cx: number, cy: number, kind: number): Path2D | null => {
    const path = new Path2D(); let any = false;
    for (const loop of patchLoops(FIELD, FIELD, (x, y) => x >= 0 && y >= 0 && x < FIELD && y < FIELD && at(cx * FIELD + x, cy * FIELD + y) === kind)) {
      any = true;
      const pts = smoothLoop(loop, 0);
      path.moveTo(X(cx * FIELD + pts[0][0]), Y(cy * FIELD + pts[0][1]));
      for (let k = 1; k < pts.length; k++) path.lineTo(X(cx * FIELD + pts[k][0]), Y(cy * FIELD + pts[k][1]));
      path.closePath();
    }
    return any ? path : null;
  };
  const cellKind = (cx: number, cy: number): number => {
    for (let ty = cy * FIELD; ty < cy * FIELD + FIELD; ty++) for (let tx = cx * FIELD; tx < cx * FIELD + FIELD; tx++) { const v = at(tx, ty); if (v === C_FIELD || v === C_DULL) return v; }
    return C_NONE;
  };
  for (let cy = Math.floor(y0 / FIELD); cy * FIELD < y0 + m; cy++) for (let cx = Math.floor(x0 / FIELD); cx * FIELD < x0 + n; cx++) {
    const kind = cellKind(cx, cy);
    if (!kind) continue;
    const path = cellPath(cx, cy, kind);
    if (!path) continue;
    const k = cy * cols + cx, role = c.roles[k] || ROLE_CROP, farm = c.kinds[k] === 255 ? 'crops' : FARM_KINDS[c.kinds[k]];
    const fx = X(cx * FIELD), fy = Y(cy * FIELD), w = X((cx + 1) * FIELD) - fx, h = Y((cy + 1) * FIELD) - fy;
    const dull = kind === C_DULL, fade = fieldFade(dull);
    const inField = (tx: number, ty: number) => at(tx, ty) === kind;
    ctx.save(); ctx.clip(path);
    if (role === ROLE_PASTURE) paintPasture(ctx, cx, cy, fx, fy, w, h, ts, farm, season, fade, detail, inField, X, Y);
    else if (role === ROLE_FEEDLOT) paintFeedlot(ctx, cx, cy, fx, fy, w, h, ts, season, fade, detail, inField, X, Y);
    else if (role === ROLE_PENS) paintPens(ctx, cx, cy, fx, fy, w, h, ts, season, fade, detail, inField, X, Y);
    else paintCrop(ctx, cx, cy, fx, fy, w, h, ts, season, fade, detail);
    if (dull && detail) { ctx.fillStyle = 'rgba(110,120,70,0.55)'; for (let q = 0; q < 90; q++) ctx.fillRect(fx + hash(cx, cy, 200 + q) * w, fy + hash(cy, cx, 300 + q) * h, ts * 0.12, ts * 0.12); }
    ctx.restore();
    // Livestock is fenced in, a little inside the hedge: white rails for dairy, wire for beef and pigs, stone for sheep.
    if (role !== ROLE_CROP && detail) {
      ctx.save(); ctx.clip(path);
      ctx.strokeStyle = farm === 'dairy' ? 'rgba(244,244,238,0.9)' : farm === 'sheep' ? rgb(fade([168, 164, 152])) : rgb(fade([96, 72, 52]));
      ctx.lineWidth = Math.max(1, ts * (farm === 'sheep' ? 0.12 : 0.05) * 2); ctx.stroke(path);
      ctx.restore();
    }
  }
  // Hedgerows (owner, 2026-12-14: not road-like tracks): a hedge 5 m wide on each worked cell's outline, half each side
  // of the line, so the cells round this chunk are drawn too (their halves fall on this canvas).
  if (detail) for (let cy = Math.floor(y0 / FIELD) - 1; cy * FIELD < y0 + m + FIELD; cy++) for (let cx = Math.floor(x0 / FIELD) - 1; cx * FIELD < x0 + n + FIELD; cx++) {
    const kind = cellKind(cx, cy);
    if (!kind) continue;
    const path = cellPath(cx, cy, kind);
    if (!path) continue;
    ctx.lineJoin = 'miter'; ctx.lineCap = 'square';
    ctx.strokeStyle = rgb(kind === C_DULL ? [96, 112, 76] : [62, 104, 54]); ctx.lineWidth = Math.max(2, ts * 0.32); ctx.stroke(path);
    ctx.strokeStyle = rgb(kind === C_DULL ? [112, 128, 88] : [86, 132, 70]); ctx.lineWidth = Math.max(1, ts * 0.1); ctx.setLineDash([ts * 0.16, ts * 0.5]); ctx.stroke(path); ctx.setLineDash([]);
  }
  // Driveways, yards and country roads: square strips joined to their neighbours, like the game's own roads.
  for (let ty = y0; ty < y0 + m; ty++) for (let tx = x0; tx < x0 + n; tx++) {
    const v = at(tx, ty);
    const x = X(tx), y = Y(ty), w = X(tx + 1) - x, h = Y(ty + 1) - y;
    if (v === C_YARD) { ctx.fillStyle = rgb([196, 172, 128]); ctx.fillRect(x, y, w, h); continue; }
    if (v !== C_DRIVE && v !== C_ROAD) continue;
    // A driveway is 6 m of dirt with a grass crown between two wheel ruts; a country road 8.5 m of packed gravel.
    const road = v === C_ROAD, sw = Math.round(ts * (road ? 0.5 : 0.36)), col = road ? DIRT_ROAD : TRACK;
    const isRoad = (qx: number, qy: number) => qx >= 0 && qy >= 0 && qx < W && qy < H && L.roadClass[qy * W + qx] !== 0;
    const joins = (dx: number, dy: number) => {
      const u = at(tx + dx, ty + dy);
      if (road) return u === C_ROAD || isRoad(tx + dx, ty + dy);
      return u === C_DRIVE || u === C_YARD || u === C_ROAD || isRoad(tx + dx, ty + dy);
    };
    const ox = x + Math.round((w - sw) / 2), oy = y + Math.round((h - sw) / 2);
    ctx.fillStyle = rgb(col);
    ctx.fillRect(ox, oy, sw, sw);
    if (joins(0, -1)) ctx.fillRect(ox, y, sw, oy - y);
    if (joins(0, 1)) ctx.fillRect(ox, oy + sw, sw, y + h - oy - sw);
    if (joins(-1, 0)) ctx.fillRect(x, oy, ox - x, sw);
    if (joins(1, 0)) ctx.fillRect(ox + sw, oy, x + w - ox - sw, sw);
    if (!detail) continue;
    const ns = joins(0, -1) || joins(0, 1), ew = joins(-1, 0) || joins(1, 0);
    if (road) {
      // Darker edges, so it reads as a made road rather than a track.
      ctx.fillStyle = rgb(col, 0.82);
      const e = Math.max(1, Math.round(ts * 0.04));
      if (ns && !ew) { ctx.fillRect(ox, y, e, h); ctx.fillRect(ox + sw - e, y, e, h); }
      if (ew && !ns) { ctx.fillRect(x, oy, w, e); ctx.fillRect(x, oy + sw - e, w, e); }
    } else {
      // The grass crown down the middle.
      ctx.fillStyle = rgb([128, 150, 92]);
      const g = Math.max(1, Math.round(sw * 0.28));
      if (ns && !ew) ctx.fillRect(ox + Math.round((sw - g) / 2), y, g, h);
      if (ew && !ns) ctx.fillRect(x, oy + Math.round((sw - g) / 2), w, g);
    }
  }
}

// ── Desert plants (owner's picks, 2026-12-15): from above, their height drawn up the screen, about as large as the
// game's trees draw. Square, blocky shapes lit on the left.
const shade = (ctx: CanvasRenderingContext2D, x: number, y: number, w: number, h: number) => { ctx.fillStyle = 'rgba(40,30,10,0.28)'; ctx.fillRect(x, y, w, h); };
/** A saguaro: a column with an arm or two, about 12 m, drawn 0.75 tile tall. */
function saguaro(ctx: CanvasRenderingContext2D, x: number, y: number, T: number, k: number): void {
  const g: RGB = [86, 132, 72], gl: RGB = [112, 160, 90], cw = Math.max(2, Math.round(T * 0.14)), H = T * 0.75;
  shade(ctx, x + cw * 0.5, y - cw * 0.2, T * 0.42, cw * 0.8);
  const col = (cx: number, top: number, bot: number) => { ctx.fillStyle = rgb(g); ctx.fillRect(cx, top, cw, bot - top); ctx.fillStyle = rgb(gl); ctx.fillRect(cx, top, Math.max(1, cw * 0.4), bot - top); ctx.fillStyle = rgb(g, 1.1); ctx.fillRect(cx, top - cw * 0.3, cw, cw * 0.4); };
  col(x - cw / 2, y - H, y);
  if (hash(k, 1, 2) < 0.8) { ctx.fillStyle = rgb(g); ctx.fillRect(x - cw * 1.8, y - H * 0.5, cw * 1.3, cw * 0.8); col(x - cw * 1.8, y - H * 0.8, y - H * 0.45); }
  if (hash(k, 2, 3) < 0.7) { ctx.fillStyle = rgb(g); ctx.fillRect(x + cw / 2, y - H * 0.4, cw * 1.2, cw * 0.8); col(x + cw * 1.1, y - H * 0.68, y - H * 0.35); }
}
/** A Joshua tree: a short trunk forking into spiky tufts, about 8 m. */
function joshua(ctx: CanvasRenderingContext2D, x: number, y: number, T: number, k: number): void {
  const trunk: RGB = [128, 112, 86], leaf: RGB = [104, 132, 76], H = T * 0.55, tw = Math.max(2, T * 0.07);
  shade(ctx, x, y - tw, T * 0.5, tw * 1.5);
  ctx.fillStyle = rgb(trunk); ctx.fillRect(x - tw / 2, y - H * 0.6, tw, H * 0.6);
  for (let b = 0; b < 3; b++) {
    const bx = x + (b - 1) * T * 0.14, by = y - H * (0.75 + 0.15 * hash(k, b, 4)), s = T * 0.13;
    ctx.fillStyle = rgb(trunk); ctx.fillRect(Math.min(x, bx), by, Math.abs(bx - x) + tw, tw); ctx.fillRect(bx - tw / 2, by, tw, y - H * 0.6 - by);
    ctx.fillStyle = rgb(leaf); ctx.fillRect(bx - s / 2, by - s, s, s); ctx.fillStyle = rgb(leaf, 1.2); ctx.fillRect(bx - s / 2, by - s, s / 2, s / 2);
  }
}
/** A barrel cactus: a fat knob, 1 m, a red flower on top. */
function barrel(ctx: CanvasRenderingContext2D, x: number, y: number, T: number): void {
  const s = T * 0.2; shade(ctx, x - s * 0.2, y - s * 0.3, s * 1.3, s * 0.6);
  ctx.fillStyle = rgb([96, 140, 78]); ctx.fillRect(x - s / 2, y - s, s, s); ctx.fillStyle = rgb([126, 168, 96]); ctx.fillRect(x - s / 2, y - s, s * 0.4, s);
  ctx.fillStyle = rgb([220, 120, 90]); ctx.fillRect(x - s * 0.15, y - s * 1.1, s * 0.3, s * 0.2);
}
/** A prickly pear: flat paddles stacked, 1.5 m. */
function pear(ctx: CanvasRenderingContext2D, x: number, y: number, T: number, k: number): void {
  const p = T * 0.15; shade(ctx, x - p * 0.4, y - p * 0.3, p * 2.6, p * 0.6);
  for (const [dx, dy] of [[-0.6, -1], [0.3, -1.2], [-0.1, -1.9], [0.9, -1.8]].slice(0, 3 + Math.floor(hash(k, 9, 1) * 2))) {
    ctx.fillStyle = rgb([110, 150, 84]); ctx.fillRect(x + dx * p, y + dy * p, p, p * 0.9); ctx.fillStyle = rgb([136, 172, 104]); ctx.fillRect(x + dx * p, y + dy * p, p * 0.4, p * 0.9);
  }
}
/** Low scrub (creosote, sagebrush): a squat clump of grey-green blocks. */
function scrubClump(ctx: CanvasRenderingContext2D, x: number, y: number, T: number, col: RGB = [124, 132, 90]): void {
  const s = T * 0.13; shade(ctx, x - s, y - s * 0.4, s * 2.6, s * 0.8);
  ctx.fillStyle = rgb(col, 0.85); ctx.fillRect(x - s * 1.1, y - s, s * 1.2, s); ctx.fillRect(x + s * 0.1, y - s * 0.9, s * 1.1, s * 0.9);
  ctx.fillStyle = rgb(col); ctx.fillRect(x - s * 0.6, y - s * 1.5, s * 1.2, s); ctx.fillStyle = rgb(col, 1.15); ctx.fillRect(x - s * 0.6, y - s * 1.5, s * 0.5, s * 0.5);
}
/** Dry grass: a few short straw strokes in a tile. */
function tufts(ctx: CanvasRenderingContext2D, x: number, y: number, T: number, k: number): void {
  ctx.strokeStyle = rgb(DRY); ctx.lineWidth = Math.max(1, T * 0.04); ctx.beginPath();
  for (let q = 0; q < 4; q++) { const gx = x + T * (0.15 + 0.7 * hash(k, q, 10)), gy = y + T * (0.3 + 0.6 * hash(q, k, 20)); ctx.moveTo(gx, gy); ctx.lineTo(gx + T * 0.04, gy - T * 0.14); }
  ctx.stroke();
}
/** Bunchgrass: a tussock, a squat straw block with a lit top. */
function tussock(ctx: CanvasRenderingContext2D, x: number, y: number, T: number): void {
  const s = T * 0.16; shade(ctx, x - s * 0.3, y - s * 0.2, s * 1.4, s * 0.5);
  ctx.fillStyle = rgb([176, 164, 100]); ctx.fillRect(x - s / 2, y - s * 0.8, s, s * 0.8); ctx.fillStyle = rgb([204, 190, 124]); ctx.fillRect(x - s / 2, y - s * 0.8, s, s * 0.3);
}
function rock(ctx: CanvasRenderingContext2D, x: number, y: number, T: number): void {
  const s = T * 0.14; shade(ctx, x - s * 0.2, y - s * 0.2, s * 1.3, s * 0.5);
  ctx.fillStyle = rgb([176, 168, 152]); ctx.fillRect(x - s / 2, y - s * 0.7, s, s * 0.7); ctx.fillStyle = rgb([206, 198, 182]); ctx.fillRect(x - s / 2, y - s * 0.7, s * 0.5, s * 0.3);
}

// ── Field looks (painted into a chunk, clipped to the field) ─────────────────────────────────────────────────────
export type Fade = (q: RGB) => RGB;
const CROP_SUMMER: readonly RGB[] = [[128, 170, 82], [104, 150, 70], [150, 178, 92], [176, 182, 96]];   // wheat, maize, greens, barley

/** Crops in the season: winter bare stubble, spring ploughed with shoots, summer green, harvest gold half cut with bales, autumn ploughed. */
function paintCrop(ctx: CanvasRenderingContext2D, cx: number, cy: number, fx: number, fy: number, w: number, h: number, ts: number, season: string, fade: Fade, detail: boolean): void {
  const crop = Math.floor(hash(cx, cy, 3) * CROP_SUMMER.length), across = hash(cx, cy, 5) < 0.5;
  const look: { base: RGB; row: RGB } = season === 'winter' ? { base: [146, 126, 98], row: [172, 154, 118] }
    : season === 'spring' ? { base: [150, 112, 76], row: [118, 168, 80] }
    : season === 'summer' ? { base: CROP_SUMMER[crop], row: [CROP_SUMMER[crop][0] * 0.84, CROP_SUMMER[crop][1] * 0.84, CROP_SUMMER[crop][2] * 0.84] }
    : season === 'harvest' ? { base: crop === 1 ? [196, 170, 96] : [218, 188, 104], row: [194, 160, 78] }
    : { base: [128, 94, 62], row: [104, 74, 48] };
  ctx.fillStyle = rgb(fade(look.base)); ctx.fillRect(fx, fy, w, h);
  if (!detail) return;
  const step = Math.max(2.5, ts * 0.32);
  const rows = (x1: number, y1: number, col: RGB, lw: number) => {
    ctx.strokeStyle = rgb(fade(col)); ctx.lineWidth = lw; ctx.beginPath();
    if (across) for (let x = fx + step / 2; x < x1; x += step) { ctx.moveTo(x, fy); ctx.lineTo(x, y1); }
    else for (let y = fy + step / 2; y < y1; y += step) { ctx.moveTo(fx, y); ctx.lineTo(x1, y); }
    ctx.stroke();
  };
  rows(fx + w, fy + h, look.row, Math.max(1, ts * (season === 'spring' ? 0.07 : 0.1)));
  if (season === 'harvest') {
    // Half cut: pale stubble with round bales (1.5 m, drawn about 2.7 times life size like the beasts).
    const cut = 0.3 + 0.4 * hash(cx, cy, 6), x1 = across ? fx + w * cut : fx + w, y1 = across ? fy + h : fy + h * cut;
    ctx.fillStyle = rgb(fade([230, 210, 148])); ctx.fillRect(fx, fy, x1 - fx, y1 - fy);
    rows(x1, y1, [214, 190, 124], Math.max(1, ts * 0.05));
    const r = ts * 0.2;
    for (let q = 0; q < 12; q++) {
      const bx = fx + hash(cx, cy, 60 + q) * Math.max(0, x1 - fx - r * 2.4), by = fy + hash(cy, cx, 70 + q) * Math.max(0, y1 - fy - r * 1.7);
      ctx.fillStyle = 'rgba(60,40,10,0.28)'; ctx.fillRect(bx + r * 0.5, by + r * 0.6, r * 2.4, r * 1.6);
      ctx.fillStyle = rgb(fade([214, 184, 112])); ctx.fillRect(bx, by, r * 2.4, r * 1.7);
      ctx.fillStyle = rgb(fade([232, 206, 140])); ctx.fillRect(bx, by, r * 2.4, r * 0.5);
    }
  }
}

/**
 * From this tile size (zoom 0.5) the beasts graze: they are drawn each frame by render/livestock.ts and left out of
 * the chunk. Below it (from 8 px a tile, where they are a few pixels long) they stand still in the chunk, at no cost
 * a frame.
 */
export const ANIM_MIN_TILE = 16;
/** Below this tile size no beasts are drawn at all. */
export const BEAST_MIN_TILE = 8;

/**
 * A beast from above, about 2.7 times life size: an oblong body (cattle, pigs) or a square one (sheep), a head.
 * `dir` 1 faces east, −1 west (by default, from its hash).
 */
export function beast(ctx: CanvasRenderingContext2D, x: number, y: number, ts: number, kind: string, k: number, fade: Fade, dir = hash(k, 7, 1) < 0.5 ? 1 : -1): void {
  if (kind === 'sheep') {
    const r = ts * 0.13;
    ctx.fillStyle = 'rgba(30,40,20,0.25)'; ctx.fillRect(x - r * 0.6, y - r * 0.5, r * 2, r * 2);
    ctx.fillStyle = rgb(fade([246, 244, 236])); ctx.fillRect(x - r, y - r, r * 2, r * 2);
    ctx.fillStyle = rgb(fade([60, 56, 52])); ctx.fillRect(dir > 0 ? x + r : x - r * 1.6, y - r * 0.35, r * 0.6, r * 0.7);
    return;
  }
  const L = ts * (kind === 'pigs' ? 0.3 : 0.4), Wd = ts * (kind === 'pigs' ? 0.18 : 0.2);
  const body: RGB = kind === 'pigs' ? [236, 176, 170] : kind === 'beef' ? (hash(k, 3, 2) < 0.5 ? [122, 74, 48] : [52, 44, 40]) : [244, 242, 236];
  ctx.fillStyle = 'rgba(30,40,20,0.25)'; ctx.fillRect(x - L / 2 + Wd * 0.3, y - Wd / 2 + Wd * 0.4, L, Wd);
  ctx.fillStyle = rgb(fade(body)); ctx.fillRect(x - L / 2, y - Wd / 2, L, Wd);
  if (kind === 'dairy') { ctx.fillStyle = rgb(fade([34, 32, 32])); ctx.fillRect(x - L * 0.3, y - Wd / 2, L * 0.25, Wd * 0.6); ctx.fillRect(x + L * 0.1, y - Wd * 0.1, L * 0.22, Wd * 0.6); }
  ctx.fillStyle = rgb(fade([body[0] * 0.8, body[1] * 0.8, body[2] * 0.8])); ctx.fillRect(dir > 0 ? x + L / 2 : x - L / 2 - Wd * 0.55, y - Wd * 0.32, Wd * 0.55, Wd * 0.64);
}

/** A field cut off from the roads is drawn faded. */
export const fieldFade = (dull: boolean): Fade => (q) => (dull ? [q[0] * 0.45 + 82, q[1] * 0.45 + 74, q[2] * 0.45 + 58] : q);
/** A pig that has been in the wallow. */
export const muddyFade = (fade: Fade): Fade => (q) => fade([q[0] * 0.6 + 50, q[1] * 0.55 + 40, q[2] * 0.5 + 30]);

/**
 * One beast of a field's herd: where it stands at rest (tiles, fractional), what it is, its hash key, whether it is
 * muddy, how far it wanders from there (tiles; 0 stands still), and its group (−1 none), whose members now and then
 * drift together (render/livestock.ts).
 */
export interface Beast { x: number; y: number; kind: string; k: number; muddy: boolean; roam: number; group: number; gx: number; gy: number }
/** A field's herd, and what in the field a beast must not walk onto (the pig huts). */
export interface Herd { beasts: Beast[]; blocked: (x: number, y: number) => boolean }
const NO_HERD: Herd = { beasts: [], blocked: () => false };

/** Pig huts and wallows on a pens cell, the same for the chunk's picture and the herd. */
interface PenLayout { mud: Set<number>; wallows: [number, number][]; huts: [number, number, boolean][]; inner: (tx: number, ty: number) => boolean }
function penLayout(cx: number, cy: number, inField: (tx: number, ty: number) => boolean): PenLayout {
  const ox = cx * FIELD, oy = cy * FIELD, inner = (tx: number, ty: number) => tx >= ox + 2 && ty >= oy + 2 && tx < ox + FIELD - 2 && ty < oy + FIELD - 2 && inField(tx, ty);
  // Wallows: 2 to 4 small ones, well apart, each a 2 or 3 × 2 block with a one-tile bite or nub so no two look alike.
  const mud = new Set<number>(), wallows: [number, number][] = [];
  const nw = 2 + Math.floor(hash(cx, cy, 80) * 3);
  for (let i = 0; i < 12 && wallows.length < nw; i++) {
    const wx = ox + 3 + Math.floor(hash(cx, cy, 81 + i) * (FIELD - 7)), wy = oy + 3 + Math.floor(hash(cy, cx, 95 + i) * (FIELD - 7));
    if (wallows.some(([ax, ay]) => Math.max(Math.abs(ax - wx), Math.abs(ay - wy)) < 5)) continue;
    const ww = 2 + Math.floor(hash(i, cx, 89) * 2), tiles: [number, number][] = [];
    for (let dy = 0; dy < 2; dy++) for (let dx = 0; dx < ww; dx++) tiles.push([wx + dx, wy + dy]);
    const r = hash(cx, i, 91);
    if (r < 0.35) tiles.splice(Math.floor(hash(cy, i, 92) * tiles.length), 1);   // a bite out of a corner or edge
    else if (r < 0.75) tiles.push([wx + Math.floor(hash(i, cy, 93) * ww), hash(cx, cy, 94 + i) < 0.5 ? wy - 1 : wy + 2]);   // a nub on top or below
    let any = false;
    for (const [tx, ty] of tiles) if (inner(tx, ty)) { mud.add(ty * 4096 + tx); any = true; }
    if (any) wallows.push([wx + 0.5 + Math.floor(ww / 2) * 0.5, wy + 1]);
  }
  // Huts: 5 to 7 corrugated A-frames, loosely spaced (at least 3 tiles apart), never on the mud, door facing a way of its own.
  const huts: [number, number, boolean][] = [], want = 5 + Math.floor(hash(cx, cy, 100) * 3);
  for (let q = 0; q < 40 && huts.length < want; q++) {
    const hx = ox + 2 + hash(cx, cy, 101 + q) * (FIELD - 5), hy = oy + 2 + hash(cy, cx, 151 + q) * (FIELD - 5);
    if (!inner(Math.floor(hx), Math.floor(hy)) || !inner(Math.floor(hx + 1), Math.floor(hy + 1)) || mud.has(Math.floor(hy) * 4096 + Math.floor(hx))) continue;
    if (huts.some(([ax, ay]) => Math.max(Math.abs(ax - hx), Math.abs(ay - hy)) < 3)) continue;
    huts.push([hx, hy, hash(Math.floor(hx * 7), Math.floor(hy * 5), 102) < 0.45]);
  }
  return { mud, wallows, huts, inner };
}

/**
 * The herd on cell (cx, cy) for its role and farm in `season`: pasture in loose groups (none in winter, they are
 * indoors), a feedlot's cattle along their troughs (all year, standing still in winter), free-range pigs (in their
 * huts in winter). `inField` says which tiles are the field's.
 */
export function cellHerd(cx: number, cy: number, role: number, farm: string, season: string, inField: (tx: number, ty: number) => boolean): Herd {
  const beasts: Beast[] = [], winter = season === 'winter';
  if (role === ROLE_PASTURE) {
    if (winter) return NO_HERD;
    for (let gi = 0; gi < 4; gi++) {
      const gx = cx * FIELD + 2 + hash(cx, cy, 10 + gi) * (FIELD - 4), gy = cy * FIELD + 2 + hash(cy, cx, 20 + gi) * (FIELD - 4), n = 4 + Math.floor(hash(gi, cx, 30) * 6);
      for (let q = 0; q < n; q++) {
        const x = gx + (hash(gi, q, 40) - 0.5) * 4, y = gy + (hash(q, gi, 50) - 0.5) * 3.2;
        if (!inField(Math.floor(x), Math.floor(y))) continue;
        beasts.push({ x, y, kind: farm, k: gi * 31 + q + cx, muddy: false, roam: farm === 'sheep' ? 1.1 : 1.3, group: cy * 4096 * 4 + cx * 4 + gi, gx, gy });
      }
    }
    return { beasts, blocked: () => false };
  }
  if (role === ROLE_FEEDLOT) {
    for (let r = 1; r < FIELD; r += 4) for (let q = 0; q < 18; q++) {
      const x = cx * FIELD + 1 + hash(cy * 16 + r, q, 3) * (FIELD - 2), y = cy * FIELD + r + 0.6 + hash(q, cx * 16 + r, 4) * 1.6;
      // (Where the field is cut short, by woods or a plot's edge, the pen there stands empty.)
      if (!inField(Math.floor(x - 0.25), Math.floor(y)) || !inField(Math.floor(x + 0.25), Math.floor(y))) continue;
      beasts.push({ x, y, kind: 'beef', k: r * 13 + q, muddy: false, roam: winter ? 0 : 0.3, group: -1, gx: 0, gy: 0 });
    }
    return { beasts, blocked: () => false };
  }
  if (role === ROLE_PENS) {
    if (winter) return NO_HERD;
    const { mud, wallows, huts, inner } = penLayout(cx, cy, inField), ox = cx * FIELD, oy = cy * FIELD;
    const onHut = (px: number, py: number) => huts.some(([ax, ay]) => px > ax - 0.3 && px < ax + 1.2 && py > ay - 0.2 && py < ay + 1.1);
    // Pigs: 10 to 15 roaming, about a third of them lolling in a wallow (muddied, and staying in it).
    const pigs = 10 + Math.floor(hash(cx, cy, 110) * 6);
    for (let q = 0; q < pigs; q++) {
      const inMud = q % 3 === 0 && wallows.length > 0;
      const [wx, wy] = inMud ? wallows[q % wallows.length] : [0, 0];
      const px = inMud ? wx + (hash(q, cx, 111) - 0.5) * 1.6 : ox + 2.5 + hash(cx, q, 112) * (FIELD - 5), py = inMud ? wy + (hash(cy, q, 113) - 0.5) * 1.4 : oy + 2.5 + hash(q, cy, 114) * (FIELD - 5);
      if (!inner(Math.floor(px), Math.floor(py)) || onHut(px, py)) continue;
      const muddy = inMud && mud.has(Math.floor(py) * 4096 + Math.floor(px));
      beasts.push({ x: px, y: py, kind: 'pigs', k: cx * 97 + cy * 13 + q, muddy, roam: muddy ? 0.35 : 1.2, group: muddy ? -1 : cy * 4096 * 4 + cx * 4, gx: ox + FIELD / 2, gy: oy + FIELD / 2 });
    }
    return { beasts, blocked: (x, y) => !inner(Math.floor(x), Math.floor(y)) || onHut(x, y) };
  }
  return NO_HERD;
}

/** The herd standing still, painted into the chunk (tile sizes BEAST_MIN_TILE up to ANIM_MIN_TILE). */
function paintHerd(ctx: CanvasRenderingContext2D, herd: Herd, ts: number, fade: Fade, X: (tx: number) => number, Y: (ty: number) => number): void {
  if (ts < BEAST_MIN_TILE || ts >= ANIM_MIN_TILE) return;
  for (const b of herd.beasts) beast(ctx, X(Math.floor(b.x)) + (b.x - Math.floor(b.x)) * ts, Y(Math.floor(b.y)) + (b.y - Math.floor(b.y)) * ts, ts, b.kind, b.k, b.muddy ? muddyFade(fade) : fade);
}

/** Pasture: grass in grazed stripes, the herd in loose groups (indoors in winter). */
function paintPasture(ctx: CanvasRenderingContext2D, cx: number, cy: number, fx: number, fy: number, w: number, h: number, ts: number, farm: string, season: string, fade: Fade, detail: boolean, inField: (tx: number, ty: number) => boolean, X: (tx: number) => number, Y: (ty: number) => number): void {
  const g: RGB = season === 'winter' ? [138, 146, 104] : farm === 'dairy' ? [128, 176, 88] : farm === 'sheep' ? [150, 186, 104] : [146, 168, 88];
  ctx.fillStyle = rgb(fade(g)); ctx.fillRect(fx, fy, w, h);
  if (!detail) return;
  ctx.fillStyle = rgb(fade([g[0] * 0.94, g[1] * 0.94, g[2] * 0.94])); for (let y = fy; y < fy + h; y += ts * 4) ctx.fillRect(fx, y, w, ts * 2);
  paintHerd(ctx, cellHerd(cx, cy, ROLE_PASTURE, farm, season, inField), ts, fade, X, Y);
}

/** A beef feedlot: dirt pens with long troughs, cattle packed in. */
function paintFeedlot(ctx: CanvasRenderingContext2D, cx: number, cy: number, fx: number, fy: number, w: number, h: number, ts: number, season: string, fade: Fade, detail: boolean, inField: (tx: number, ty: number) => boolean, X: (tx: number) => number, Y: (ty: number) => number): void {
  ctx.fillStyle = rgb(fade([150, 124, 92])); ctx.fillRect(fx, fy, w, h);
  if (!detail) return;
  for (let r = 1; r < FIELD; r += 4) {
    const y = fy + r * ts;
    ctx.fillStyle = rgb(fade([176, 178, 180])); ctx.fillRect(fx + ts, y, w - 2 * ts, ts * 0.22);
    ctx.strokeStyle = rgb(fade([96, 72, 52])); ctx.lineWidth = Math.max(1, ts * 0.05); ctx.strokeRect(fx + ts * 0.5, y - ts, w - ts, ts * 3.4);
  }
  paintHerd(ctx, cellHerd(cx, cy, ROLE_FEEDLOT, 'beef', season, inField), ts, fade, X, Y);
}

/**
 * Free-range pigs (owner, 2026-12-15: the old rows of pens read as a factory farm): a grass paddock with a few blocky
 * mud wallows, 5 to 7 A-frame huts dotted about, and a dozen or so pigs roaming (in their huts in winter, noses out).
 * Everything sits at least two tiles in from the cell's edge, clear of the hedge and fence.
 */
function paintPens(ctx: CanvasRenderingContext2D, cx: number, cy: number, fx: number, fy: number, w: number, h: number, ts: number, season: string, fade: Fade, detail: boolean, inField: (tx: number, ty: number) => boolean, X: (tx: number) => number, Y: (ty: number) => number): void {
  const winter = season === 'winter', g: RGB = winter ? [138, 146, 104] : [140, 170, 90];
  ctx.fillStyle = rgb(fade(g)); ctx.fillRect(fx, fy, w, h);
  if (!detail) return;
  ctx.fillStyle = rgb(fade([g[0] * 0.95, g[1] * 0.95, g[2] * 0.95])); for (let y = fy; y < fy + h; y += ts * 4) ctx.fillRect(fx, y, w, ts * 2);
  const TX = (t: number) => X(Math.floor(t)) + (t - Math.floor(t)) * ts, TY = (t: number) => Y(Math.floor(t)) + (t - Math.floor(t)) * ts;
  const { mud, wallows, huts } = penLayout(cx, cy, inField);
  ctx.fillStyle = rgb(fade(winter ? [130, 110, 86] : [146, 114, 80]));
  for (const k of mud) { const tx = k % 4096, ty = Math.floor(k / 4096); ctx.fillRect(X(tx), Y(ty), X(tx + 1) - X(tx), Y(ty + 1) - Y(ty)); }
  // A wet puddle in each wallow (one tile, darker).
  ctx.fillStyle = rgb(fade(winter ? [114, 98, 82] : [118, 90, 64]));
  for (const [wx, wy] of wallows) { const tx = Math.floor(wx), ty = Math.floor(wy); if (mud.has(ty * 4096 + tx)) ctx.fillRect(X(tx) + ts * 0.15, Y(ty) + ts * 0.2, ts * 0.7, ts * 0.6); }
  for (const [hx, hy, across] of huts) {
    const x = TX(hx), y = TY(hy), hw = ts * (across ? 0.8 : 0.56), hl = ts * (across ? 0.56 : 0.8);
    ctx.fillStyle = 'rgba(30,40,20,0.3)'; ctx.fillRect(x + ts * 0.12, y + ts * 0.12, hw, hl);
    // Two roof slopes either side of the ridge, the shaded one on the right or below.
    ctx.fillStyle = rgb(fade([188, 192, 196]));
    if (across) ctx.fillRect(x, y, hw, hl / 2); else ctx.fillRect(x, y, hw / 2, hl);
    ctx.fillStyle = rgb(fade([146, 150, 158]));
    if (across) ctx.fillRect(x, y + hl / 2, hw, hl / 2); else ctx.fillRect(x + hw / 2, y, hw / 2, hl);
    // The open end, dark, with straw on the ground before it.
    const d = ts * 0.14;
    ctx.fillStyle = rgb(fade([214, 190, 120]));
    if (across) ctx.fillRect(x + hw, y + hl * 0.1, d * 1.6, hl * 0.8); else ctx.fillRect(x + hw * 0.1, y + hl, hw * 0.8, d * 1.6);
    ctx.fillStyle = rgb(fade([70, 62, 56]));
    if (across) ctx.fillRect(x + hw - d * 0.6, y + hl * 0.25, d * 0.6, hl * 0.5); else ctx.fillRect(x + hw * 0.25, y + hl - d * 0.6, hw * 0.5, d * 0.6);
    // In winter the pigs are inside: a pink snout looks out of about half the doors.
    if (winter && ts >= BEAST_MIN_TILE && hash(Math.floor(hx), Math.floor(hy), 103) < 0.5) {
      ctx.fillStyle = rgb(fade([236, 176, 170]));
      if (across) ctx.fillRect(x + hw, y + hl * 0.35, d, hl * 0.3); else ctx.fillRect(x + hw * 0.35, y + hl, hw * 0.3, d);
    }
  }
  paintHerd(ctx, cellHerd(cx, cy, ROLE_PENS, 'pigs', season, inField), ts, fade, X, Y);
}

/** Mixed into chunk (cx, cy)'s signature: ownership, and what the farms make of the chunk's tiles and those one tile round it (a hedge on its edge falls half on this side). */
export function countrysideSignature(world: World, cx: number, cy: number, size: number): number {
  const c = countryside(world);
  if (!c) return 0;
  const W = world.grid.width, H = world.grid.height;
  let h = (c.version * 2654435761 + 1) | 0, farm = false;
  for (let ty = Math.max(0, cy * size - 1); ty < Math.min(H, (cy + 1) * size + 1); ty++) for (let tx = Math.max(0, cx * size - 1); tx < Math.min(W, (cx + 1) * size + 1); tx++) { const v = c.tiles[ty * W + tx]; h = (Math.imul(h, 31) + v) | 0; if (v === C_FIELD || v === C_DULL) farm = true; }
  // A chunk with fields changes with the season; one without does not.
  return farm ? (Math.imul(h, 31) + c.season + 1) | 0 : h;
}

// ── Farmsteads (drawn each frame) ────────────────────────────────────────────────────────────────────────────────

/**
 * A farmstead on its 2 × 2 yard, north-west corner at tile (tx, ty), `T` px a tile, `X`/`Y` a tile's screen
 * corner: a red barn (20 × 12 m, 9 m high) with a grey gable roof, a silo (6 m across, 18 m), a white farmhouse
 * (10 × 8 m, two storeys) and a tractor. `dull`: its farm is cut off from the roads.
 */
export function drawFarmstead(ctx: CanvasRenderingContext2D, tx: number, ty: number, T: number, X: (tx: number) => number, Y: (ty: number) => number, dull = false, kind: FarmKind = 'crops'): void {
  const tone = (c: RGB): RGB => (dull ? [c[0] * 0.55 + 70, c[1] * 0.55 + 62, c[2] * 0.55 + 50] : c);
  const x = X(tx), y = Y(ty), H = T * 0.04;
  if (kind !== 'crops') { drawLivestockStead(ctx, x, y, T, H, kind, tone, dull); return; }
  // The barn along the yard's north side.
  const bx = x + T * 0.12, by = y + T * 0.2, bw = T * 1.2, bd = T * 0.7, bh = 9 * H;
  ctx.fillStyle = 'rgba(30,24,16,0.3)'; ctx.fillRect(bx + T * 0.12, by + bd - bh * 0.2, bw, bh * 0.5 + T * 0.08);
  ctx.fillStyle = rgb(tone([178, 74, 56])); ctx.fillRect(bx, by + bd - bh, bw, bh);
  ctx.fillStyle = rgb(tone([236, 228, 212])); ctx.fillRect(bx + bw * 0.38, by + bd - bh * 0.85, bw * 0.24, bh * 0.85);
  ctx.fillStyle = rgb(tone([118, 112, 106])); ctx.fillRect(bx, by - bh, bw, bd / 2);
  ctx.fillStyle = rgb(tone([146, 138, 130])); ctx.fillRect(bx, by - bh + bd / 2, bw, bd / 2);
  ctx.strokeStyle = 'rgba(40,30,20,0.35)'; ctx.lineWidth = 1; ctx.strokeRect(bx + 0.5, by - bh + 0.5, bw - 1, bd + bh - 1);
  // The silo, east of the barn.
  const sx = x + T * 1.62, sr = T * 0.18, sb = y + T * 0.95, sh = 18 * H;
  ctx.fillStyle = 'rgba(30,24,16,0.3)'; ctx.beginPath(); ctx.ellipse(sx + sr * 0.8, sb + sr * 0.3, sr * 1.6, sr * 0.6, 0, 0, Math.PI * 2); ctx.fill();
  const g = ctx.createLinearGradient(sx - sr, 0, sx + sr, 0); g.addColorStop(0, rgb(tone([226, 228, 230]))); g.addColorStop(1, rgb(tone([160, 164, 170])));
  ctx.fillStyle = g; ctx.fillRect(sx - sr, sb - sh, sr * 2, sh); ctx.beginPath(); ctx.ellipse(sx, sb, sr, sr * 0.45, 0, 0, Math.PI); ctx.fill();
  ctx.fillStyle = rgb(tone([200, 204, 210])); ctx.beginPath(); ctx.ellipse(sx, sb - sh, sr, sr * 0.6, 0, 0, Math.PI * 2); ctx.fill();
  // The farmhouse, south-west.
  const hx = x + T * 0.2, hy = y + T * 1.3, hw = T * 0.6, hd = T * 0.45, hh = 6 * H;
  ctx.fillStyle = 'rgba(30,24,16,0.28)'; ctx.fillRect(hx + T * 0.08, hy + hd - hh * 0.2, hw, hh * 0.4 + T * 0.06);
  ctx.fillStyle = rgb(tone([238, 232, 220])); ctx.fillRect(hx, hy + hd - hh, hw, hh);
  ctx.fillStyle = rgb(tone([132, 88, 64])); ctx.fillRect(hx, hy - hh, hw, hd);
  ctx.fillStyle = rgb(tone([60, 70, 84])); for (let k = 0; k < 2; k++) ctx.fillRect(hx + hw * (0.2 + 0.45 * k), hy + hd - hh * 0.7, hw * 0.16, hh * 0.3);
  // The tractor.
  if (!dull) {
    ctx.fillStyle = rgb([84, 140, 70]); ctx.fillRect(x + T * 1.2, y + T * 1.55, T * 0.3, T * 0.18);
    ctx.fillStyle = rgb([40, 40, 40]); ctx.fillRect(x + T * 1.2, y + T * 1.7, T * 0.09, T * 0.08); ctx.fillRect(x + T * 1.41, y + T * 1.7, T * 0.09, T * 0.08);
  }
}

/** A livestock farm's buildings on its yard (owner's picks, 2026-12-14): dairy a long white milking barn and two blue
 * silos; beef a red barn and a hay stack; pigs a low shed and a feed bin; sheep a stone barn with a slate roof. */
function drawLivestockStead(ctx: CanvasRenderingContext2D, x: number, y: number, T: number, H: number, kind: FarmKind, tone: (c: RGB) => RGB, dull: boolean): void {
  const box = (bx: number, by: number, bw: number, bd: number, bh: number, wall: RGB, roof: RGB) => {   // shadow, front wall, a two-slope roof
    ctx.fillStyle = 'rgba(30,24,16,0.3)'; ctx.fillRect(bx + T * 0.1, by + bd - bh * 0.2, bw, bh * 0.4 + T * 0.08);
    ctx.fillStyle = rgb(tone(wall)); ctx.fillRect(bx, by + bd - bh, bw, bh);
    ctx.fillStyle = rgb(tone(roof), 0.8); ctx.fillRect(bx, by - bh, bw, bd / 2); ctx.fillStyle = rgb(tone(roof)); ctx.fillRect(bx, by - bh + bd / 2, bw, bd / 2);
    ctx.strokeStyle = 'rgba(40,30,20,0.35)'; ctx.lineWidth = 1; ctx.strokeRect(bx + 0.5, by - bh + 0.5, bw - 1, bd + bh - 1);
  };
  const silo = (sx: number, sb: number, sr: number, sh: number, col: RGB) => {
    ctx.fillStyle = rgb(tone(col), 0.78); ctx.fillRect(sx - sr, sb - sh, sr * 2, sh);
    ctx.fillStyle = rgb(tone(col), 1.06); ctx.fillRect(sx - sr, sb - sh, sr, sh);
    ctx.fillStyle = rgb(tone(col), 1.12); ctx.fillRect(sx - sr, sb - sh - sr * 0.5, sr * 2, sr);
  };
  const bale = (bx: number, by: number) => { const r = T * 0.2; ctx.fillStyle = 'rgba(60,40,10,0.28)'; ctx.fillRect(bx + r * 0.5, by + r * 0.6, r * 2.4, r * 1.6); ctx.fillStyle = rgb(tone([214, 184, 112])); ctx.fillRect(bx, by, r * 2.4, r * 1.7); ctx.fillStyle = rgb(tone([232, 206, 140])); ctx.fillRect(bx, by, r * 2.4, r * 0.5); };
  if (kind === 'dairy') {        // a long white milking barn (30 × 12 m, 6 m high), two blue silos
    box(x + T * 0.05, y + T * 0.3, T * 1.6, T * 0.7, 6 * H, [236, 234, 226], [128, 134, 140]);
    silo(x + T * 1.78, y + T * 1.0, T * 0.14, 16 * H, [70, 110, 160]); silo(x + T * 1.78, y + T * 1.55, T * 0.12, 13 * H, [70, 110, 160]);
  } else if (kind === 'beef') {  // a red barn (20 × 12 m, 9 m) and a stack of hay
    box(x + T * 0.12, y + T * 0.2, T * 1.2, T * 0.7, 9 * H, [178, 74, 56], [118, 112, 106]);
    if (!dull) for (let k = 0; k < 4; k++) bale(x + T * (1.3 + 0.2 * (k % 2)), y + T * (0.95 + 0.3 * Math.floor(k / 2)));
  } else if (kind === 'pigs') {  // a low grey shed (24 × 10 m, 4 m) and a feed bin
    box(x + T * 0.12, y + T * 0.4, T * 1.4, T * 0.6, 4 * H, [196, 190, 176], [120, 124, 130]);
    silo(x + T * 1.7, y + T * 1.3, T * 0.12, 10 * H, [210, 212, 214]);
  } else {                       // sheep: a stone barn (19 × 12 m, 7 m) with a slate roof
    box(x + T * 0.15, y + T * 0.3, T * 1.1, T * 0.7, 7 * H, [176, 170, 156], [92, 96, 104]);
  }
}

/** The countryside's farmsteads in view, each frame (from tile size 4: below it they are specks). */
export function drawCountryFarmsteads(ctx: CanvasRenderingContext2D, world: World, T: number, X: (tx: number) => number, Y: (ty: number) => number, x0: number, y0: number, x1: number, y1: number): void {
  const c = countryside(world);
  if (!c || T < 4) return;
  for (const s of c.steads) {
    const tx = s.x, ty = s.y;
    if (tx > x1 + 1 || ty > y1 + 2 || tx + 2 < x0 || ty + 2 < y0) continue;
    drawFarmstead(ctx, tx, ty, T, X, Y, false, farmKindAt(tx, ty));
  }
}
