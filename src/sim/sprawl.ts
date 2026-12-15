// Sprawl costs money (docs/SPRAWL_COST_DESIGN.md; owner 2026-12-15).
//
// A city's street, avenue and highway upkeep is multiplied by how much road it has for each resident:
//
//   ratio = frontage road tiles ÷ population     (frontage: a road tile the city owns with a zoned tile beside it;
//                                                  counted in WorldIndex, so a country road past fields is left out)
//   raw   = clamp(1 + slope × (ratio / target − 1), 1, cap)
//   mult  = 1 + fade × (raw − 1)                  (fade: 0 up to `fadeFrom` people, a straight line to 1 at `fadeTo`)
//
// So nothing changes for a town under `fadeFrom` people, or for a city at or under the target ratio. Rail track
// and freeways are not multiplied. Knobs: BALANCE.sprawl.

import type { World } from './World';
import { BALANCE } from '../data/balance';

/** The road upkeep multiplier for `frontage` road tiles and `population` residents (1 = no extra). */
export function sprawlMult(frontage: number, population: number): number {
  const S = BALANCE.sprawl;
  if (!S.enabled || !(population > S.fadeFrom) || frontage <= 0) return 1;
  const fade = Math.min(1, (population - S.fadeFrom) / Math.max(1, S.fadeTo - S.fadeFrom));
  const raw = Math.max(1, Math.min(S.cap, 1 + S.slope * (frontage / population / S.target - 1)));
  return 1 + fade * (raw - 1);
}

/** What EconomySystem last charged: the multiplier, and the extra money per tick it added to road upkeep. */
export interface RoadUpkeep { mult: number; extra: number }
const NONE: RoadUpkeep = { mult: 1, extra: 0 };
const last = new WeakMap<World, RoadUpkeep>();

export function noteRoadUpkeep(world: World, mult: number, extra: number): void {
  const r = last.get(world);
  if (r) { r.mult = mult; r.extra = extra; } else last.set(world, { mult, extra });
}

/** For the Budget: the multiplier and extra of the last tick (1 and 0 before the first). */
export function roadUpkeep(world: World): RoadUpkeep { return last.get(world) ?? NONE; }
