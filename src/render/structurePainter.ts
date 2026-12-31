// The standing layer, cached per 16×16 chunk (PERF_TRIAGE.md R1): wild trees, the one-tile clay sprites and the
// merged lots (2×2 towers and works, shop pairs), which were drawn tile by tile every frame (about 95% of a still
// frame zoomed out). ChunkCache decides when a chunk is drawn again; this decides what it holds.
//
// Everything leans out of its tiles: a one-tile building up to 0.21 tile up and 0.2 down, trees 0.75 up and 0.35
// sideways, a merged tower up to MAX_LOT_RISE up (its plain block before the art arrives, or in the Low buildings
// view; the art itself up to 2.35) with its shadow 1.7 to the right. So each chunk draws everything whose picture can
// reach it, in the map's own row-by-row order, clipped to its own square: what shows at a chunk's edge is exactly
// what the whole map would show there, and the chunks never overlap. Big buildings (most of them animate) and
// everything that moves stay drawn per frame (CanvasRenderer), over this layer. A merged lot faded because the
// pointer is behind it (`excluded`) is left out and drawn per frame too.

import type { World } from '../sim/World';
import type { ChunkPainter } from './ChunkCache';
import { CHUNK_SIZE } from '../sim/Grid';
import { BUILDING_NONE, BUILDING_SUBWAY_STATION, BUILDING_SUBWAY_CROSS, ROAD_NONE, VEG_NONE, ZONE_C, ZONE_NONE } from '../sim/constants';
import { isLargeBuilding } from '../sim/buildingShapes';
import { lotShape, LOT_SIZE } from '../sim/lots';
import { pickClaySprite, drawClaySprite, clayArtEpoch, lotVibe, LOOK_NO_POWER, type ClaySprite, type ClayVibe } from './clay/ClaySprites';
import { drawWildTrees, wildDensity, wildVariant, wildTreesEpoch } from './clay/wildTrees';
import { pairSprite, drawBigLot, drawPairLot, MAX_LOT_RISE } from './clay/bigLots';
import { railArtReady } from './clay/rail';
import { resolvePalette } from './CharacterPalette';
import { BALANCE } from '../data/balance';
import type { VibeState } from './SpriteTypes';
import { feelDesigns, inNightlife } from './clay/feelLook';
import { withNightPaving } from './clay/nightPaving';
import { drawMergedFront, mergedFrontCode, withFeelProps } from './clay/shopProps';

/** What the painter needs from the renderer. */
export interface StructureDeps {
  /** The tile size the ground chunk holding a tile was drawn at (trees switch from flat to clay at `clayTreeMinTile`). */
  groundTileSize(world: World, tx: number, ty: number): number;
  clayTreeMinTile: number;
  /** Whether the Low buildings view is on (towers show as low blocks). */
  low(): boolean;
  /** Merged lots (by anchor) left out: drawn per frame instead (faded while the pointer is behind them). */
  excluded(): ReadonlySet<number>;
}

/** What a one-tile lot draws: its sprite, dressing, look and status tint; or null for none (a road, a merged lot, a big building...). */
export interface TileSprite { clay: ClaySprite; variant: number; look: number; tint: string | null }

const vibe: VibeState = { egalitarian: 0, green: 0, planned: 0, isNight: false };
const ids = new WeakMap<ClaySprite, number>();
let nextId = 1;
const idOf = (s: ClaySprite): number => { let n = ids.get(s); if (n === undefined) { n = nextId++; ids.set(s, n); } return n; };

/** Whether tile `i` shows a wild tree (vegetation on otherwise untouched land). */
export function hasWildTree(world: World, i: number): boolean {
  const L = world.layers;
  return L.vegetation[i] !== VEG_NONE && L.roadClass[i] === ROAD_NONE && L.building[i] === BUILDING_NONE && L.zone[i] === ZONE_NONE;
}

/** Whether a merged pair of shops has its own art yet (until then its two tiles show one-tile sprites). */
export function pairArt(world: World, i: number): boolean {
  const shape = lotShape(world, i), anchor = world.lotAnchor(i);
  return (shape === 'wide' || shape === 'tall') && anchor >= 0 && pairSprite(shape, world.layers.visualVariant[anchor]) !== undefined;
}

/** The one-tile sprite tile `i` draws, as CanvasRenderer draws it per tile; null if it draws none. */
export function tileSprite(world: World, i: number): TileSprite | null {
  const L = world.layers;
  const zone = L.zone[i], building = L.building[i];
  if (zone === ZONE_NONE && building === BUILDING_NONE) return null;
  if (building !== BUILDING_NONE && isLargeBuilding(building)) return null;
  if ((building === BUILDING_SUBWAY_STATION || building === BUILDING_SUBWAY_CROSS) && railArtReady()) return null;
  const lotQ = L.lot[i];
  if ((lotQ >= 1 && lotQ <= 4) || (lotQ >= 5 && pairArt(world, i))) return null;
  vibe.egalitarian = (L.vibeEgalitarian[i] - 128) / 128;
  vibe.green = (L.vibeGreen[i] - 128) / 128;
  vibe.planned = (L.vibePlanned[i] - 128) / 128;
  const abandoned = L.abandoned[i] !== 0, dev = L.devLevel[i], variant = L.visualVariant[i];
  const clay = withFeelProps(world, i, pickClaySprite(zone, building, dev, vibe, abandoned, variant, i, feelDesigns(world, i)));
  if (!clay) return null;
  const look = building === BUILDING_NONE && !abandoned && L.power[i] === 0 ? LOOK_NO_POWER : 0;
  let tint: string | null = null;
  if (building === BUILDING_NONE) {
    // The plot hides the chunk layer's status tints, so they are repeated over it.
    if (abandoned) tint = 'rgba(24,18,12,0.38)';
    else if (look) tint = null;
    else if (dev >= 2 && (L.sewage[i] === 0 || L.services[i] === 0)) {
      const p = resolvePalette(world.character, BALANCE.character.axisMax);
      tint = L.sewage[i] === 0 ? p.noSewageTint : p.noServicesTint;
    }
  }
  return { clay, variant: variant >> 3, look, tint };
}

/** A merged lot's vibe, as CanvasRenderer._drawMergedLot works it out. */
export function mergedLotVibe(world: World, anchor: number): ClayVibe {
  const L = world.layers;
  vibe.egalitarian = (L.vibeEgalitarian[anchor] - 128) / 128;
  vibe.green = (L.vibeGreen[anchor] - 128) / 128;
  vibe.planned = (L.vibePlanned[anchor] - 128) / 128;
  return lotVibe(vibe, L.abandoned[anchor] !== 0, anchor, L.visualVariant[anchor]);
}

/** The anchor of the merged lot drawn at tile `i` (its last tile in draw order: a 2×2's bottom-left quarter, a pair's second tile), else −1. */
export function mergedLotDrawnAt(world: World, i: number): number {
  const q = world.layers.lot[i];
  if (q !== 3 && q !== 6 && q !== 8) return -1;
  const anchor = world.lotAnchor(i);
  if (anchor < 0) return -1;
  const shape = lotShape(world, anchor);
  // A pair without its art yet shows as two one-tile sprites.
  return shape === 'square' || pairArt(world, anchor) ? anchor : -1;
}

const tintCode = (t: string | null): number => (t === null ? 0 : t.length * 31 + t.charCodeAt(t.length - 2));
const vibeCode = (v: ClayVibe): number => (v === '' ? 0 : v.charCodeAt(0) * 3 + v.length);

/** Smoke and steam sources in a chunk, kept from its last paint: (tile index, sprite) pairs, drawn per frame. */
export const chunkEmitters = new Map<number, { i: number; clay: ClaySprite }[]>();

/** How far past a chunk's edges something drawn at a tile can reach into it, in tiles: rows below (a tower's rise), above, columns left (a lot's width and shadow), right. */
const REACH_BELOW = Math.ceil(MAX_LOT_RISE) + 2, REACH_ABOVE = 2, REACH_LEFT = 4, REACH_RIGHT = 2;
/** One-tile sprites and trees reach one tile at most. */
const RING = 1;

export function makeStructurePainter(deps: StructureDeps): ChunkPainter {
  /** Calls `fn` for each tile that can draw into chunk (cx, cy), in draw order, with whether it is in the one-tile ring. */
  const eachTile = (world: World, cx: number, cy: number, fn: (i: number, tx: number, ty: number, ring: boolean) => void): void => {
    const { width, height } = world.grid, ox = cx * CHUNK_SIZE, oy = cy * CHUNK_SIZE;
    const y0 = Math.max(0, oy - REACH_ABOVE), y1 = Math.min(height - 1, oy + CHUNK_SIZE - 1 + REACH_BELOW);
    const x0 = Math.max(0, ox - REACH_LEFT), x1 = Math.min(width - 1, ox + CHUNK_SIZE - 1 + REACH_RIGHT);
    for (let ty = y0; ty <= y1; ty++) for (let tx = x0; tx <= x1; tx++) {
      const ring = tx >= ox - RING && tx <= ox + CHUNK_SIZE - 1 + RING && ty >= oy - RING && ty <= oy + CHUNK_SIZE - 1 + RING;
      fn(ty * width + tx, tx, ty, ring);
    }
  };

  return {
    signature(world, cx, cy) {
      const L = world.layers;
      const clayTrees = deps.groundTileSize(world, cx * CHUNK_SIZE, cy * CHUNK_SIZE) >= deps.clayTreeMinTile;
      let h = (clayArtEpoch() * 7 + wildTreesEpoch() * 3 + (clayTrees ? 1 : 0) + (deps.low() ? 5 : 0)) | 0;
      eachTile(world, cx, cy, (i, _tx, _ty, ring) => {
        let v = 0;
        const la = mergedLotDrawnAt(world, i);
        if (la >= 0) {
          v = 0x20000000 + L.zone[la] * 0x100000 + L.visualVariant[la] * 0x1000 + vibeCode(mergedLotVibe(world, la)) * 8
            + (L.abandoned[la] ? 4 : 0) + (deps.excluded().has(la) ? 2 : 0) + (lotShape(world, la) === 'square' ? 1 : 0) + mergedFrontCode(world, la) * 0x4000000 + (L.zone[la] === ZONE_C && inNightlife(world, la) ? 0x800 : 0);
        } else if (!ring) {
          return;
        } else if (clayTrees && hasWildTree(world, i)) {
          v = 0x40000000 | L.vegetation[i];
        } else {
          const s = tileSprite(world, i);
          if (s) v = idOf(s.clay) * 1024 + s.variant * 16 + s.look * 4 + (L.fire[i] > 0 ? 2 : 0) + (L.abandoned[i] ? 1 : 0) + tintCode(s.tint) * 131072;
        }
        h = (Math.imul(h, 31) + v + i) | 0;
      });
      return h;
    },

    paint(ctx, world, cx, cy, ts) {
      const { width, height } = world.grid, L = world.layers;
      const W = ctx.canvas.width, H = ctx.canvas.height;
      ctx.setTransform(1, 0, 0, 1, 0, 0);
      ctx.clearRect(0, 0, W, H);
      ctx.save();
      ctx.beginPath(); ctx.rect(0, 0, W, H); ctx.clip();
      const clayTile = Math.ceil(ts);
      const clayTrees = deps.groundTileSize(world, cx * CHUNK_SIZE, cy * CHUNK_SIZE) >= deps.clayTreeMinTile;
      const low = deps.low();
      const ox = cx * CHUNK_SIZE, oy = cy * CHUNK_SIZE;
      const emitters: { i: number; clay: ClaySprite }[] = [];
      eachTile(world, cx, cy, (i, tx, ty, ring) => {
        const la = mergedLotDrawnAt(world, i);
        if (la >= 0) {
          if (deps.excluded().has(la)) return;
          // As CanvasRenderer._drawMergedLot draws it, at the exact tile size (not rounded up), from its anchor.
          const shape = lotShape(world, la)!, ax = la % width, ay = (la - ax) / width;
          const sx = Math.floor((ax - ox) * ts), sy = Math.floor((ay - oy) * ts);
          const zone = L.zone[la], variant = L.visualVariant[la], abandoned = L.abandoned[la] !== 0, v = mergedLotVibe(world, la);
          if (shape === 'square') drawBigLot(ctx, zone, variant, abandoned, sx, sy, ts, 1, low, v, true, (s) => withNightPaving(world, la, s));
          else drawPairLot(ctx, shape, variant, abandoned, sx, sy, ts, 1, v, true, (s) => withNightPaving(world, la, s));
          const { w, h } = LOT_SIZE[shape];
          drawMergedFront(ctx, world, la, w, sx, sy + (h - 1) * ts, ts, h);
          return;
        }
        if (!ring) return;
        const sx = Math.floor((tx - ox) * ts), sy = Math.floor((ty - oy) * ts);
        if (clayTrees && hasWildTree(world, i)) {
          let around = 0;
          for (let dy = -1; dy <= 1; dy++) for (let dx = -1; dx <= 1; dx++) {
            const nx = tx + dx, ny = ty + dy;
            if ((dx !== 0 || dy !== 0) && nx >= 0 && ny >= 0 && nx < width && ny < height && hasWildTree(world, ny * width + nx)) around++;
          }
          drawWildTrees(ctx, L.vegetation[i], wildVariant(tx, ty), wildDensity(around), sx, sy, clayTile, true);
          return;
        }
        const s = tileSprite(world, i);
        if (!s) return;
        drawClaySprite(ctx, s.clay, sx, sy, clayTile, s.variant, s.look, true);
        if (s.tint) { ctx.fillStyle = s.tint; ctx.fillRect(sx, sy, clayTile, clayTile); }
        const own = tx >= ox && tx < ox + CHUNK_SIZE && ty >= oy && ty < oy + CHUNK_SIZE;
        if (own && s.clay.emitters && L.abandoned[i] === 0 && L.fire[i] === 0) emitters.push({ i, clay: s.clay });
      });
      ctx.restore();
      chunkEmitters.set(cy * world.grid.chunkCols + cx, emitters);
    },
  };
}
