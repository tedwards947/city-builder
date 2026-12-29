// Which look a merged lot shows, as far as the sim needs to know it: the drawing (render/clay/bigLots.ts planBigLot,
// planPair; render/clay/ClaySprites.ts lotVibe) picks it from the anchor tile's visualVariant alone, with these hashes.
// A downtown merge (sim/lots.ts mergeLot) steers that byte to a tall design that doesn't repeat nearby.

import { ZONE_C, ZONE_I, ZONE_R } from './constants';

/** A fixed hash of a look byte `v` for draw `k`, in [0, 1). */
export function lookHash(v: number, k: number): number {
  let h = Math.imul(v + 1, 2654435761) ^ Math.imul(k + 7, 40503);
  h = Math.imul(h ^ (h >>> 15), 2246822519);
  return ((h ^ (h >>> 13)) >>> 0) / 4294967296;
}

/** Share of merged 2×2 lots that grow a tower, by zone. Industry builds low works. */
export const TALL_SHARE: Readonly<Record<number, number>> = { [ZONE_R]: 0.6, [ZONE_C]: 0.6, [ZONE_I]: 0 };
/** How many everyday tower designs each zone has (the length of bigLots' ART[zone].tall). */
export const TALL_DESIGNS: Readonly<Record<number, number>> = { [ZONE_R]: 9, [ZONE_C]: 9, [ZONE_I]: 0 };
/** How many designs each pair shape has (bigLots' PAIR_ART[shape]), and which of them are the taller ones (5 floors or more). */
export const PAIR_DESIGNS = 4;
export const PAIR_TALL: readonly number[] = [0, 1, 3];

/** Whether a 2×2 of `zone` with look byte `v` is a tower. */
export const isTowerLook = (zone: number, v: number): boolean => lookHash(v, 1) < (TALL_SHARE[zone] ?? 0);
/** The everyday tower design (an index into ART[zone].tall) a 2×2 with look byte `v` shows, if it is a tower. */
export const towerDesign = (zone: number, v: number): number => Math.floor(lookHash(v, 3) * (TALL_DESIGNS[zone] ?? 0));
/** The design (an index into PAIR_ART[shape]) a pair with look byte `v` shows. */
export const pairDesign = (v: number): number => Math.floor(lookHash(v, 11) * PAIR_DESIGNS);

/** The most of its lots an area's vibe dresses in that vibe's design (ClaySprites clayVibeShare at full lean). */
export const VIBE_MAX_SHARE = 0.6;

/** A lot's fixed draw in [0, 1) from its tile and design number: it shows the vibe variant while the share is above it, so it never flickers as the vibe eases. */
export function lotDraw(tile: number, lotId: number): number {
  let h = Math.imul(tile ^ 0x9e3779b9, 0x85ebca6b) ^ Math.imul(lotId + 0x632be5ab, 0xc2b2ae35);
  h ^= h >>> 15; h = Math.imul(h, 0x2c1b3c6d); h ^= h >>> 12; h = Math.imul(h, 0x297a2d39); h ^= h >>> 15;
  return (h >>> 0) / 4294967296;
}

/** Whether the lot at `tile` with look byte `v` can ever show its area's vibe design (in an area leaning far enough). */
export const canShowVibe = (tile: number, v: number): boolean => lotDraw(tile, v) < VIBE_MAX_SHARE;
