// Living beside a freeway (FREEWAY_DESIGN.md §7, phase 4). One derived layer,
// `freewayNuisance(world)`, says how much each tile feels the freeways near it,
// and pollution (noise), land value and the PC quote all read the same sources
// and the same fall-off, so the three agree on who is affected.
//
//   SOURCES    One per freeway UNIT, not per tile, so a 2-wide freeway is not
//              counted twice: a pair (its two tiles), a corner block (its four
//              tiles: one source, so a bend is not charged three times), and
//              each interchange piece (a building: its footprint). A home's
//              distance to a source is to its nearest tile.
//   FALL-OFF   The PC nuisance bands (BALANCE.politicalCapital.nuisance.bands:
//              weight 1 within 2 tiles, 0.6 within 4, 0.3 within 6), by
//              manhattan distance. The tiles under the freeway are weight 1.
//   THE LAYER  Per tile, the strongest weight of any source, × 255 (0 = no
//              freeway near). The strongest, not the sum: a home beside a
//              freeway is beside it, however long the freeway is.
//   EFFECTS    BALANCE.freeway.nuisance:
//                - pollution: each tick a tile's pollution is at least
//                  `pollution` × weight (noise; it then spreads like any);
//                - land value: `landValue` × weight off a tile's target;
//              and BALANCE.politicalCapital.nuisance.freewayPerResident:
//                - PC: laying a unit costs that per resident at
//                  weight 1 in each home within the bands (pcQuote's
//                  'freeway' action). A drag adds up over its units, as
//                  track does over its tiles. Pieces are priced by the
//                  building quote (nuisance.buildingPerResident[34, 35]).
//
// Rebuilt when the freeway layer or the pieces change (`freewayVersion`, and the
// pieces standing); not saved. A map with no freeway costs one cached check.

import type { World } from './World';
import { BALANCE } from '../data/balance';
import { FREEWAY_PRESENT } from './constants';
import { freewayUnit } from './freeway';
import { isFreewayPiece } from './freewayPieces';

const bands = () => BALANCE.politicalCapital.nuisance.bands;

/** The fall-off weight at manhattan distance `d` from a source (1 under it, 0 past the last band). */
export function freewayWeightAt(d: number): number {
  if (d <= 0) return 1;
  for (const b of bands()) if (d <= b.within) return b.weight;
  return 0;
}

/** How far a freeway is felt, in tiles (the last band). */
export function freewayRadius(): number {
  const b = bands();
  return b.length > 0 ? b[b.length - 1].within : 0;
}

/** Every source on the map: each freeway unit's tiles, and each interchange piece's footprint. */
export function freewaySources(world: World): number[][] {
  const out: number[][] = [];
  const fw = world.layers.freeway;
  const seen = new Set<number>();
  if (world.freewayVersion !== 0) {
    for (let i = 0; i < fw.length; i++) {
      if (!(fw[i] & FREEWAY_PRESENT) || seen.has(i)) continue;
      const unit = freewayUnit(world, i);
      for (const t of unit) seen.add(t);
      if (unit.length > 0) out.push(unit);
    }
  }
  for (const b of world.buildings) {
    if (!isFreewayPiece(b.kind)) continue;
    const tiles = world.buildingTilesAt(b.tx, b.ty);
    out.push(tiles.length > 0 ? tiles : [b.ty * world.grid.width + b.tx]);
  }
  return out;
}

/**
 * Calls `visit(tile, weight)` once for each tile within the bands of the source on `tiles`
 * (the tiles themselves included, at weight 1), with the weight at its distance to the nearest of them.
 */
export function forEachNear(world: World, tiles: readonly number[], visit: (i: number, weight: number) => void): void {
  if (tiles.length === 0) return;
  const { width, height } = world.grid;
  const r = freewayRadius();
  let x0 = Infinity, x1 = -Infinity, y0 = Infinity, y1 = -Infinity;
  for (const t of tiles) {
    const x = t % width, y = (t - x) / width;
    if (x < x0) x0 = x; if (x > x1) x1 = x;
    if (y < y0) y0 = y; if (y > y1) y1 = y;
  }
  for (let y = Math.max(0, y0 - r); y <= Math.min(height - 1, y1 + r); y++) {
    for (let x = Math.max(0, x0 - r); x <= Math.min(width - 1, x1 + r); x++) {
      let d = Infinity;
      for (const t of tiles) {
        const tx = t % width, ty = (t - tx) / width;
        const m = Math.abs(x - tx) + Math.abs(y - ty);
        if (m < d) d = m;
      }
      const w = freewayWeightAt(d);
      if (w > 0) visit(y * width + x, w);
    }
  }
}

const cache = new WeakMap<World, { key: string; layer: Uint8Array; any: boolean }>();

/** Per tile, 0–255: how much the nearest freeway (or interchange piece) is felt there. Read only; do not keep across ticks. */
export function freewayNuisance(world: World): Uint8Array {
  return build(world).layer;
}

/** The layer, or null when no freeway or piece stands on the map (so a system can skip it). */
export function freewayNuisanceIfAny(world: World): Uint8Array | null {
  const c = build(world);
  return c.any ? c.layer : null;
}

function build(world: World): { layer: Uint8Array; any: boolean } {
  const n = world.grid.width * world.grid.height;
  let pieces = '';
  for (const b of world.buildings) if (isFreewayPiece(b.kind)) pieces += `${b.tx},${b.ty},${b.kind};`;
  const key = `${n}|${world.freewayVersion}|${pieces}|${JSON.stringify(bands())}`;
  const had = cache.get(world);
  if (had && had.key === key) return had;
  const layer = had && had.layer.length === n ? had.layer.fill(0) : new Uint8Array(n);
  const sources = freewaySources(world);
  for (const src of sources) {
    forEachNear(world, src, (i, w) => { const v = Math.round(w * 255); if (v > layer[i]) layer[i] = v; });
  }
  const out = { key, layer, any: sources.length > 0 };
  cache.set(world, out);
  return out;
}
