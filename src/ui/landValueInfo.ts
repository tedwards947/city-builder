// What a tile's land value does for the player: how much tax it multiplies (sim/systems/EconomySystem.ts),
// and, when the value is low, the one thing holding it back most (terms from sim/systems/LandValueSystem.ts).

import type { World } from '../sim/World';
import { BALANCE } from '../data/balance';
import { ZONE_R, ZONE_C, ZONE_I } from '../sim/constants';

/** The land value band's lowest value for "good": below this a tile is held back by something. */
export const GOOD_LAND_VALUE = 110;

/** Tax multiplier for a home or shop at land value `lv` (EconomySystem): lvFloor + (1 − lvFloor) × lv/128. */
export function landValueTaxMult(lv: number): number {
  const floor = BALANCE.tax.landValueFloor;
  return floor + (1 - floor) * (lv / 128);
}

export type LandValueDrag = 'traffic' | 'industry' | 'pollution';

/** Smallest drag worth naming, in land value points. */
const MIN_DRAG = 8;

/**
 * The biggest thing pulling this tile's land value down, by the points each takes off:
 * jams (the busiest road within 2 tiles), industry within its radius, or pollution on the tile.
 * Null when none is big enough to name.
 */
export function landValueDrag(world: World, tx: number, ty: number): LandValueDrag | null {
  const { width, height } = world.grid, L = world.layers, LV = BALANCE.landValue;
  const i = ty * width + tx;
  let cong = 0;
  for (let y = Math.max(0, ty - 2); y <= Math.min(height - 1, ty + 2); y++) {
    for (let x = Math.max(0, tx - 2); x <= Math.min(width - 1, tx + 2); x++) {
      const j = y * width + x;
      if (L.roadClass[j] !== 0 && L.congestion[j] > cong) cong = L.congestion[j];
    }
  }
  const traffic = cong * LV.congestionPenalty;
  let industry = 0;
  const r = LV.industryRadius;
  for (let y = Math.max(0, ty - r); y <= Math.min(height - 1, ty + r); y++) {
    for (let x = Math.max(0, tx - r); x <= Math.min(width - 1, tx + r); x++) {
      const j = y * width + x;
      if (j === i || L.zone[j] !== ZONE_I || L.devLevel[j] === 0 || L.abandoned[j]) continue;
      industry += LV.industryPenalty / (Math.abs(x - tx) + Math.abs(y - ty));
    }
  }
  const pollution = L.pollution[i] * LV.pollutionPenalty;
  const worst = Math.max(traffic, industry, pollution);
  if (worst < MIN_DRAG) return null;
  return worst === traffic ? 'traffic' : worst === industry ? 'industry' : 'pollution';
}

/** The Inspect keys for a tile's land value effect: which line, its tax multiplier, and the drag to name (or null). */
export function landValueEffect(world: World, tx: number, ty: number): { mult: number | null; drag: LandValueDrag | null } | null {
  const i = ty * world.grid.width + tx;
  const zone = world.layers.zone[i], lv = world.layers.landValue[i];
  if (zone !== ZONE_R && zone !== ZONE_C && zone !== ZONE_I) return null;
  return {
    mult: zone === ZONE_I ? null : landValueTaxMult(lv),
    drag: zone !== ZONE_I && lv < GOOD_LAND_VALUE ? landValueDrag(world, tx, ty) : null,
  };
}
