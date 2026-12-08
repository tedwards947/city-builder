// The standing layer, cached per 16×16 chunk (PERF_TRIAGE.md R1): wild trees and the one-tile clay sprites, which
// were drawn tile by tile every frame (about 95% of a still frame zoomed out). ChunkCache decides when a chunk is
// drawn again; this decides what it holds.
//
// A sprite or a clump of trees leans out of its tile (a building up to 0.21 tile up and 0.2 down, trees 0.75 up and
// 0.35 sideways), so each chunk also draws the ring of tiles just outside it, in the same row-by-row order as the
// map, clipped to its own square: what shows at a chunk's edge is exactly what the whole map would show there, and
// the chunks never overlap. Merged lots, big buildings and everything that moves stay drawn per frame
// (CanvasRenderer), over this layer.

import type { World } from '../sim/World';
import type { ChunkPainter } from './ChunkCache';
import { CHUNK_SIZE } from '../sim/Grid';
import { BUILDING_NONE, BUILDING_SUBWAY_STATION, BUILDING_SUBWAY_CROSS, ROAD_NONE, VEG_NONE, ZONE_NONE } from '../sim/constants';
import { isLargeBuilding } from '../sim/buildingShapes';
import { lotShape } from '../sim/lots';
import { pickClaySprite, drawClaySprite, clayArtEpoch, LOOK_NO_POWER, type ClaySprite } from './clay/ClaySprites';
import { drawWildTrees, wildDensity, wildVariant, wildTreesEpoch } from './clay/wildTrees';
import { pairSprite } from './clay/bigLots';
import { railArtReady } from './clay/rail';
import { resolvePalette } from './CharacterPalette';
import { BALANCE } from '../data/balance';
import type { VibeState } from './SpriteTypes';

/** What the painter needs from the renderer: the tile size the ground chunk holding a tile was drawn at (trees switch to clay from 8 px). */
export interface StructureDeps {
  groundTileSize(world: World, tx: number, ty: number): number;
  clayTreeMinTile: number;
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
function pairArt(world: World, i: number): boolean {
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
  const clay = pickClaySprite(zone, building, dev, vibe, abandoned, variant, i);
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

const tintCode = (t: string | null): number => (t === null ? 0 : t.length * 31 + t.charCodeAt(t.length - 2));

/** Smoke and steam sources in a chunk, kept from its last paint: (tile index, sprite) pairs, drawn per frame. */
export const chunkEmitters = new Map<number, { i: number; clay: ClaySprite }[]>();

export function makeStructurePainter(deps: StructureDeps): ChunkPainter {
  /** The ring around the chunk that is drawn too (clipped), and the extra ring a tree's density reads. */
  const RING = 1;
  return {
    signature(world, cx, cy) {
      const { width, height } = world.grid, L = world.layers;
      const x0 = Math.max(0, cx * CHUNK_SIZE - RING - 1), x1 = Math.min(width - 1, (cx + 1) * CHUNK_SIZE + RING);
      const y0 = Math.max(0, cy * CHUNK_SIZE - RING - 1), y1 = Math.min(height - 1, (cy + 1) * CHUNK_SIZE + RING);
      const clayTrees = deps.groundTileSize(world, cx * CHUNK_SIZE, cy * CHUNK_SIZE) >= deps.clayTreeMinTile;
      let h = (clayArtEpoch() * 7 + wildTreesEpoch() * 3 + (clayTrees ? 1 : 0)) | 0;
      for (let ty = y0; ty <= y1; ty++) for (let tx = x0; tx <= x1; tx++) {
        const i = ty * width + tx;
        let v = 0;
        if (clayTrees && hasWildTree(world, i)) v = 0x40000000 | L.vegetation[i];
        else {
          const s = tileSprite(world, i);
          if (s) v = idOf(s.clay) * 1024 + s.variant * 16 + s.look * 4 + (L.fire[i] > 0 ? 2 : 0) + (L.abandoned[i] ? 1 : 0) + tintCode(s.tint) * 131072;
        }
        h = (Math.imul(h, 31) + v) | 0;
      }
      return h;
    },

    paint(ctx, world, cx, cy, ts) {
      const { width, height } = world.grid;
      const W = ctx.canvas.width, H = ctx.canvas.height;
      ctx.setTransform(1, 0, 0, 1, 0, 0);
      ctx.clearRect(0, 0, W, H);
      ctx.save();
      ctx.beginPath(); ctx.rect(0, 0, W, H); ctx.clip();
      const clayTile = Math.ceil(ts);
      const clayTrees = deps.groundTileSize(world, cx * CHUNK_SIZE, cy * CHUNK_SIZE) >= deps.clayTreeMinTile;
      const ox = cx * CHUNK_SIZE, oy = cy * CHUNK_SIZE;
      const emitters: { i: number; clay: ClaySprite }[] = [];
      const x0 = Math.max(0, ox - RING), x1 = Math.min(width - 1, ox + CHUNK_SIZE - 1 + RING);
      const y0 = Math.max(0, oy - RING), y1 = Math.min(height - 1, oy + CHUNK_SIZE - 1 + RING);
      for (let ty = y0; ty <= y1; ty++) for (let tx = x0; tx <= x1; tx++) {
        const i = ty * width + tx;
        const sx = Math.floor((tx - ox) * ts), sy = Math.floor((ty - oy) * ts);
        if (clayTrees && hasWildTree(world, i)) {
          let around = 0;
          for (let dy = -1; dy <= 1; dy++) for (let dx = -1; dx <= 1; dx++) {
            const nx = tx + dx, ny = ty + dy;
            if ((dx !== 0 || dy !== 0) && nx >= 0 && ny >= 0 && nx < width && ny < height && hasWildTree(world, ny * width + nx)) around++;
          }
          drawWildTrees(ctx, world.layers.vegetation[i], wildVariant(tx, ty), wildDensity(around), sx, sy, clayTile, true);
          continue;
        }
        const s = tileSprite(world, i);
        if (!s) continue;
        drawClaySprite(ctx, s.clay, sx, sy, clayTile, s.variant, s.look, true);
        if (s.tint) { ctx.fillStyle = s.tint; ctx.fillRect(sx, sy, clayTile, clayTile); }
        const own = tx >= ox && tx < ox + CHUNK_SIZE && ty >= oy && ty < oy + CHUNK_SIZE;
        if (own && s.clay.emitters && world.layers.abandoned[i] === 0 && world.layers.fire[i] === 0) emitters.push({ i, clay: s.clay });
      }
      ctx.restore();
      chunkEmitters.set(cy * world.grid.chunkCols + cx, emitters);
    },
  };
}
