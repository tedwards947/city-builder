// What the static chunk layer looks like: terrain, roads, the flat buildings
// under the clay sprites, status tints and pollution. ChunkCache decides WHEN a
// chunk is redrawn; this file decides WHAT is drawn, and `chunkSignature` says
// which changes in the world change that picture.

import type { World } from '../sim/World';
import { CHUNK_SIZE } from '../sim/Grid';
import { resolveTilePalette } from './CharacterPalette';
import { drawClayRoad } from './clay/roads';
import { drawRailTile } from './clay/rail';
import { railLinks } from '../sim/rail';
import { drawnRoadAt, drawnRoadsAround } from './drawnRoads';
import { drawFlatTree, drawFlatZoneBuilding, drawFlatLotSlice, drawFlatBuilding } from './flatTiles';
import { BALANCE } from '../data/balance';
import { isLargeBuilding } from '../sim/buildingShapes';
import { BIG_SLAB } from './clay/bigBuildings';
import {
  TERRAIN_GRASS, TERRAIN_WATER,
  isFreewayPieceKind, ZONE_NONE, ROAD_NONE, ROAD_HIGHWAY, VEG_NONE, BUILDING_NONE, RAIL_GROUND, BUILDING_STATION, BUILDING_STATION_L, BUILDING_STATION_ELEVATED, BUILDING_RAMP_ELEVATED, BUILDING_RAMP_SUBWAY,
} from '../sim/constants';
import { offMapSide } from './clay/connectionStubs';
import type { ChunkPainter } from './ChunkCache';
import { waterMap } from './waterMap';
import { paintWaterGround } from './waterColour';
import { paintCountryside, countrysideSignature } from './countryside';

/** Tile size (px) from which trees are clay sprites drawn per frame; below it they are flat marks in the chunk layer. */
export const CLAY_TREE_MIN_TILE = 8;

// Pollution haze colour by layer value (0–255).
const _pollutionColors: string[] = Array.from({ length: 256 }, (_, v) => {
  const alpha = Math.min(0.65, (v / 255) * 0.85);
  return `rgba(160,80,0,${alpha.toFixed(3)})`;
});

/**
 * Hash of everything `paintChunk` reads for one chunk. Values are reduced
 * to what is actually drawn (palette buckets, marker thresholds), so sim
 * noise that does not change the picture does not change the signature.
 * KEEP IN SYNC with `paintChunk`: a layer read there must be mixed in here
 * (chunkPainter.test.ts fails if one is missing).
 */
export function chunkSignature(world: World, cx: number, cy: number): number {
  const L = world.layers;
  const { width, height } = world.grid;
  const x0 = cx * CHUNK_SIZE, y0 = cy * CHUNK_SIZE;
  const x1 = Math.min(x0 + CHUNK_SIZE, width), y1 = Math.min(y0 + CHUNK_SIZE, height);
  let h = 0x811c9dc5 | 0;

  for (let ty = y0; ty < y1; ty++) {
    for (let i = ty * width + x0, end = ty * width + x1; i < end; i++) {
      const terrain = L.terrain[i], zone = L.zone[i], dev = L.devLevel[i];
      const a = terrain | (zone << 4) | (L.roadClass[i] << 8) | (L.building[i] << 12)
              | (L.vegetation[i] << 20) | (dev << 24);
      // Same bucketing as resolveTilePalette.
      const b = Math.round(L.vibeEgalitarian[i] / 12) | (Math.round(L.vibeGreen[i] / 12) << 5)
              | (Math.round(L.vibePlanned[i] / 12) << 10)
              | (L.power[i] !== 0 ? 1 << 15 : 0) | (L.water[i] !== 0 ? 1 << 16 : 0)
              | (L.sewage[i] !== 0 ? 1 << 17 : 0) | (L.services[i] !== 0 ? 1 << 18 : 0)
              | (L.abandoned[i] !== 0 ? 1 << 19 : 0) | (L.visualVariant[i] << 20);
      const pollution = L.pollution[i] > 8 && terrain !== TERRAIN_WATER ? L.pollution[i] : 0;
      // Crime, sickness and deaths are not drawn into chunks any more (they
      // are per-frame badges and pins), so they are not part of the signature.
      const c = pollution | (L.rail[i] << 8) | (L.lot[i] << 16);
      h = Math.imul(h ^ a, 0x9e3779b1); h ^= h >>> 15;
      h = Math.imul(h ^ b, 0x85ebca6b); h ^= h >>> 13;
      h = Math.imul(h ^ c, 0xc2b2ae35); h ^= h >>> 16;
    }
  }

  // A road tile is drawn from its neighbours' classes, and a neighbour's
  // drawn class depends on its own neighbours (see drawnRoadClass), so the
  // two rings of tiles just outside the chunk matter too.
  // Track joins its neighbours the same way (sim/rail.ts railLinks), so their track counts too.
  const R = L.roadClass, RL = L.rail;
  const at = (tx: number, ty: number): number => (tx >= 0 && ty >= 0 && tx < width && ty < height ? R[ty * width + tx] | (RL[ty * width + tx] << 4) : 0);
  let ring = 0;
  for (let d = 1; d <= 2; d++) {
    for (let tx = x0 - 1; tx <= x1; tx++) ring = (Math.imul(ring, 31) + (at(tx, y0 - d) | at(tx, y1 + d - 1) << 2)) | 0;
    for (let ty = y0; ty < y1; ty++) ring = (Math.imul(ring, 31) + (at(x0 - d, ty) | at(x1 + d - 1, ty) << 2)) | 0;
  }
  // The forest floor's corners read whether the tiles just outside the chunk are trees.
  const V = L.vegetation, Z = L.zone, B = L.building;
  const treeAt = (tx: number, ty: number): number => { if (tx < 0 || ty < 0 || tx >= width || ty >= height) return 0; const i = ty * width + tx; return V[i] !== 0 && R[i] === 0 && B[i] === 0 && Z[i] === 0 ? 1 : 0; };
  for (let tx = x0; tx < x1; tx++) ring = (Math.imul(ring, 31) + (treeAt(tx, y0 - 1) | treeAt(tx, y1) << 1)) | 0;
  for (let ty = y0; ty < y1; ty++) ring = (Math.imul(ring, 31) + (treeAt(x0 - 1, ty) | treeAt(x1, ty) << 1)) | 0;
  h = Math.imul(h ^ ring, 0x9e3779b1);
  // The water's colour comes from how far it is from land, three tiles round the chunk (render/waterColour.ts).
  const wm = waterMap(world);
  for (let ty = Math.max(0, y0 - 3); ty < Math.min(height, y1 + 3); ty++) for (let tx = Math.max(0, x0 - 3); tx < Math.min(width, x1 + 3); tx++) {
    const j = ty * width + tx;
    if (wm.shade[j] !== 0) h = Math.imul(h ^ (Math.round(wm.shade[j] * 255) | (tx - x0 + 3) << 8 | (ty - y0 + 3) << 16), 0x9e3779b1);
  }
  // The countryside on land not owned (render/countryside.ts) changes only when a plot is bought.
  h = Math.imul(h ^ countrysideSignature(world, cx, cy, CHUNK_SIZE), 0x85ebca6b);
  return h ^ (h >>> 15);
}

/** Draws chunk (cx, cy) into its own canvas at `ts` pixels per tile. */
export function paintChunk(chunkCtx: CanvasRenderingContext2D, world: World, cx: number, cy: number, ts: number): void {
  const tileX0 = cx * CHUNK_SIZE;
  const tileY0 = cy * CHUNK_SIZE;

  // Fill background with a localized grass color to avoid gaps between tiles/chunks
  const basePalette = resolveTilePalette(
      world.layers.vibeEgalitarian[world.grid.idx(tileX0, tileY0)],
      world.layers.vibeGreen[world.grid.idx(tileX0, tileY0)],
      world.layers.vibePlanned[world.grid.idx(tileX0, tileY0)],
      BALANCE.character.axisMax
  );
  chunkCtx.fillStyle = basePalette.grass;
  chunkCtx.fillRect(0, 0, chunkCtx.canvas.width, chunkCtx.canvas.height);

  chunkCtx.globalAlpha = 1.0;
  paintWaterGround(chunkCtx, waterMap(world), world.grid.width, world.grid.height, tileX0, tileY0, CHUNK_SIZE, ts);
  chunkCtx.imageSmoothingEnabled = false;

  for (let ty = tileY0; ty < tileY0 + CHUNK_SIZE && ty < world.grid.height; ty++) {
    for (let tx = tileX0; tx < tileX0 + CHUNK_SIZE && tx < world.grid.width; tx++) {
      const i = world.grid.idx(tx, ty);
      const terrain = world.layers.terrain[i];
      
      // Resolve localized palette for this tile
      const localP = resolveTilePalette(
          world.layers.vibeEgalitarian[i],
          world.layers.vibeGreen[i],
          world.layers.vibePlanned[i],
          BALANCE.character.axisMax
      );

      const sxi = Math.floor((tx - tileX0) * ts);
      const syi = Math.floor((ty - tileY0) * ts);
      // The last column and row run on to the canvas edge. The chunk is copied to the screen at a whole
      // pixel, so the next chunk can start up to a pixel past this one's last tile; the spare pixel must
      // be this tile's ground, not the grass fill, or a green seam shows across the sea every chunk.
      const exi = tx + 1 - tileX0 === CHUNK_SIZE ? chunkCtx.canvas.width : Math.floor((tx + 1 - tileX0) * ts);
      const eyi = ty + 1 - tileY0 === CHUNK_SIZE ? chunkCtx.canvas.height : Math.floor((ty + 1 - tileY0) * ts);
      
      // Draw localized terrain
      if (terrain === TERRAIN_WATER) {
          continue;   // the water painted above shows
      } else if (terrain === TERRAIN_GRASS) {
          chunkCtx.fillStyle = localP.grass;
      } else {
          chunkCtx.fillStyle = localP.sand;
      }
      chunkCtx.fillRect(sxi, syi, exi - sxi, eyi - syi);
    }
  }

  for (let ty = tileY0; ty < tileY0 + CHUNK_SIZE && ty < world.grid.height; ty++) {
    for (let tx = tileX0; tx < tileX0 + CHUNK_SIZE && tx < world.grid.width; tx++) {
      const i = world.grid.idx(tx, ty);
      
      // Resolve localized palette again for building pass
      const localP = resolveTilePalette(
          world.layers.vibeEgalitarian[i],
          world.layers.vibeGreen[i],
          world.layers.vibePlanned[i],
          BALANCE.character.axisMax
      );

      const terrain    = world.layers.terrain[i];
      const zone       = world.layers.zone[i];
      const road       = world.layers.roadClass[i];
      const building   = world.layers.building[i];
      const vegetation = world.layers.vegetation[i];
      const dev        = world.layers.devLevel[i];
      const powered    = world.layers.power[i] !== 0;
      const watered    = world.layers.water[i] !== 0;
      const sewaged    = world.layers.sewage[i] !== 0;
      const serviced   = world.layers.services[i] !== 0;
      const pollutionV    = world.layers.pollution[i];
      const isAbandoned   = world.layers.abandoned[i] !== 0;
      const visualVariant = world.layers.visualVariant[i];

      const sxi = Math.floor((tx - tileX0) * ts);
      const syi = Math.floor((ty - tileY0) * ts);
      const tsi = Math.ceil(ts) + 1;

      // From CLAY_TREE_MIN_TILE up, trees are clay sprites drawn per frame (see CanvasRenderer).
      if (ts < CLAY_TREE_MIN_TILE && vegetation !== VEG_NONE && road === ROAD_NONE && building === BUILDING_NONE && zone === ZONE_NONE) {

        drawFlatTree(chunkCtx, vegetation, sxi, syi, tsi, ts, localP);
      }

      if (zone !== ZONE_NONE && road === ROAD_NONE && building === BUILDING_NONE) {
        // A merged 2×2 lot: a placeholder slab until its art exists (graphics).
        if (world.layers.lot[i] !== 0) drawFlatLotSlice(chunkCtx, zone, world.layers.lot[i], sxi, syi, tsi, ts, localP, isAbandoned);
        else drawFlatZoneBuilding(chunkCtx, zone, dev, sxi, syi, tsi, ts, localP, isAbandoned, visualVariant % 4);
      }

      // A highway or track on an outside connection's tile runs on off the map (clay/connectionStubs.ts).
      if (road !== ROAD_NONE) {
        // A highway specifically: drawn art and its off-map stub, not a rule.
        const around = drawnRoadsAround(world, tx, ty), off = road === ROAD_HIGHWAY ? offMapSide(world, i, 'highway') : -1;
        if (off >= 0) around[off] = ROAD_HIGHWAY;
        drawClayRoad(chunkCtx, drawnRoadAt(world, tx, ty), around, terrain === TERRAIN_WATER, sxi, syi, Math.ceil(ts));
      }

      // Ground track (clay/rail.ts); a station's platform track is drawn over its picture instead.
      if ((world.layers.rail[i] & RAIL_GROUND) !== 0 && building === BUILDING_NONE) {
        const off = offMapSide(world, i, 'rail');
        drawRailTile(chunkCtx, railLinks(world, i) | (off >= 0 ? 1 << off : 0), sxi, syi, Math.ceil(ts), road !== ROAD_NONE, terrain === TERRAIN_WATER);
      }

      if (building !== BUILDING_NONE) {
        // A big building's tiles are each a slice of one plain slab; the live
        // layer draws its outline and shapes on top (clay/bigBuildings.ts).
        if (isLargeBuilding(building)) {
          // A dock stands over the water: leave the water showing under it.
          // A station's picture brings its own ground (clay/rail.ts), so it gets none; nor does a freeway piece (render/freewayArt.ts).
          if (world.buildingPartRoleAt(tx, ty) !== 'dock' && building !== BUILDING_STATION && building !== BUILDING_STATION_L && building !== BUILDING_STATION_ELEVATED && building !== BUILDING_RAMP_ELEVATED && building !== BUILDING_RAMP_SUBWAY && !isFreewayPieceKind(building)) { chunkCtx.fillStyle = BIG_SLAB; chunkCtx.fillRect(sxi, syi, tsi, tsi); }
        }
        else drawFlatBuilding(chunkCtx, building, sxi, syi, tsi, ts, localP, visualVariant);
      }

      if (!isAbandoned && !powered && zone !== ZONE_NONE && road === ROAD_NONE && building === BUILDING_NONE) {
        chunkCtx.fillStyle = localP.noPowerTint;
        chunkCtx.fillRect(sxi + 1, syi + 1, tsi - 2, tsi - 2);
      }
      if (!isAbandoned && !watered && dev >= 1 && zone !== ZONE_NONE && road === ROAD_NONE && building === BUILDING_NONE) {
        chunkCtx.fillStyle = localP.noWaterTint;
        chunkCtx.fillRect(sxi + 1, syi + 1, tsi - 2, tsi - 2);
      }
      if (!isAbandoned && !sewaged && dev >= 2 && zone !== ZONE_NONE && road === ROAD_NONE && building === BUILDING_NONE) {
        chunkCtx.fillStyle = localP.noSewageTint;
        chunkCtx.fillRect(sxi + 1, syi + 1, tsi - 2, tsi - 2);
      }
      if (!isAbandoned && !serviced && dev >= 2 && zone !== ZONE_NONE && road === ROAD_NONE && building === BUILDING_NONE) {
        chunkCtx.fillStyle = localP.noServicesTint;
        chunkCtx.fillRect(sxi + 1, syi + 1, tsi - 2, tsi - 2);
      }

      if (pollutionV > 8 && terrain !== TERRAIN_WATER) {
        chunkCtx.fillStyle = _pollutionColors[pollutionV];
        chunkCtx.fillRect(sxi, syi, tsi, tsi);
      }
    }
  }
  // The countryside on land not owned: dry scrub, farm fields and their tracks (render/countryside.ts).
  paintCountryside(chunkCtx, world, tileX0, tileY0, Math.min(CHUNK_SIZE, world.grid.width - tileX0), Math.min(CHUNK_SIZE, world.grid.height - tileY0), ts);
  paintGroundGuides(chunkCtx, world, tileX0, tileY0, ts);
}

/** From this tile size (zoom 1.2) the tile grid shows. */
export const GRID_MIN_TILE = 19.2;

/**
 * The tile grid and the forest floor, on the ground and still, so drawn into the chunk once instead of over the
 * whole view every frame (owner, 2026-12-09: as efficient as possible). The grid's faint lines on each land tile's top
 * and left edge; then a darker floor under forests (every tree tile that touches another, outer corners rounded,
 * one fill so nothing darkens twice), where trees are clay sprites (from CLAY_TREE_MIN_TILE).
 */
function paintGroundGuides(ctx: CanvasRenderingContext2D, world: World, tileX0: number, tileY0: number, ts: number): void {
  const { width, height } = world.grid;
  const n = Math.min(CHUNK_SIZE, width - tileX0), m = Math.min(CHUNK_SIZE, height - tileY0);
  if (ts >= GRID_MIN_TILE) {
    ctx.strokeStyle = 'rgba(0,0,0,0.15)';
    ctx.lineWidth = 1;
    ctx.beginPath();
    // Each land tile's top and left edge: no grid on the water.
    for (let ty = 0; ty < m; ty++) for (let tx = 0; tx < n; tx++) {
      if (world.layers.terrain[(tileY0 + ty) * width + tileX0 + tx] === TERRAIN_WATER) continue;
      const x = Math.floor(tx * ts) + 0.5, y = Math.floor(ty * ts) + 0.5;
      ctx.moveTo(x, Math.floor((ty + 1) * ts)); ctx.lineTo(x, y); ctx.lineTo(Math.floor((tx + 1) * ts), y);
    }
    ctx.stroke();
  }
  if (ts < CLAY_TREE_MIN_TILE) return;
  const L = world.layers;
  const tree = (tx: number, ty: number): boolean => {
    if (tx < 0 || ty < 0 || tx >= width || ty >= height) return false;
    const i = ty * width + tx;
    return L.vegetation[i] !== VEG_NONE && L.roadClass[i] === ROAD_NONE && L.building[i] === BUILDING_NONE && L.zone[i] === ZONE_NONE;
  };
  const radius = ts * 0.45;
  ctx.beginPath();
  for (let ty = tileY0; ty < tileY0 + m; ty++) for (let tx = tileX0; tx < tileX0 + n; tx++) {
    if (!tree(tx, ty)) continue;
    const no = tree(tx, ty - 1), so = tree(tx, ty + 1), we = tree(tx - 1, ty), ea = tree(tx + 1, ty);
    if (!no && !so && !we && !ea) continue;   // a lone tree has no floor
    const x0 = Math.floor((tx - tileX0) * ts), y0 = Math.floor((ty - tileY0) * ts);
    const x1 = Math.floor((tx + 1 - tileX0) * ts), y1 = Math.floor((ty + 1 - tileY0) * ts);
    ctx.roundRect(x0, y0, x1 - x0, y1 - y0, [no || we ? 0 : radius, no || ea ? 0 : radius, so || ea ? 0 : radius, so || we ? 0 : radius]);
  }
  ctx.fillStyle = 'rgba(38,84,40,0.4)';
  ctx.fill();
}

export const chunkPainter: ChunkPainter = { signature: chunkSignature, paint: paintChunk };
