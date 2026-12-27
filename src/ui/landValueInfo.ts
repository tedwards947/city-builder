// What a tile's land value does for the player: how much tax it multiplies (sim/systems/EconomySystem.ts),
// and, when the value is low, the one thing holding it back most (terms from sim/systems/LandValueSystem.ts).

import type { World } from '../sim/World';
import { BALANCE } from '../data/balance';
import { ZONE_R, ZONE_C, ZONE_I } from '../sim/constants';
import { lastingLiftAt } from '../sim/bigEvents';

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

/** A home or shop's land value points from the county fair's lasting lift (its best medal, while the fairground stands), or null. */
export function landValueFair(world: World, tx: number, ty: number): { points: number; medal: string } | null {
  const i = ty * world.grid.width + tx, L = world.layers;
  if (L.zone[i] !== ZONE_R && L.zone[i] !== ZONE_C) return null;
  const l = lastingLiftAt(world, tx, ty);
  return l && l.kind === 'fair' && l.points >= 1 ? { points: Math.round(l.points), medal: l.medal } : null;
}

/**
 * The service kinds (police, fire, school, hospital) covering a home or shop, and the land value points they add
 * (BALANCE.landValue.policeBonus and the like, LandValueSystem; 0 while the reward is off). Null on any other tile or
 * with no kind covering it.
 */
export function landValueServices(world: World, tx: number, ty: number): { n: number; points: number } | null {
  const i = ty * world.grid.width + tx, L = world.layers, LV = BALANCE.landValue;
  if (L.zone[i] !== ZONE_R && L.zone[i] !== ZONE_C) return null;
  const on = [L.police[i] ? LV.policeBonus : -1, L.fireStation[i] ? LV.fireBonus : -1, L.school[i] ? LV.schoolBonus : -1, L.hospital[i] ? LV.hospitalBonus : -1].filter((v) => v >= 0);
  const points = on.reduce((a, b) => a + b, 0);
  return on.length > 0 ? { n: on.length, points } : null;
}
