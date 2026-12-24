// Where crime or fire risk is bad, on top of the police and fire views (owner, 2026-12-24, review/risk-views: B): a
// pink square in the middle of each lot in trouble, bigger where it is high. The tile's own colour goes on saying
// whether a station reaches it (render/coverageView.ts). Shops and industry are marked as well as homes.

import type { World } from '../sim/World';
import type { CoverageOverlay } from './coverageView';
import type { TileBounds } from './Camera';
import { ZONE_NONE } from '../sim/constants';
import { BALANCE } from '../data/balance';

export type Risk = 'crime' | 'fireRisk';
/** The risk each view shows, if any. */
export const VIEW_RISK: Partial<Record<CoverageOverlay, Risk>> = { police: 'crime', fireCover: 'fireRisk' };

/**
 * Raised from / high from (0–255). Lots a station reaches stay under `raised` (fire risk 10 at most in six measured
 * cities; crime 28, or 43 with Fast-Track Permits, which is no trouble: owner, 2026-12-24). Crime is high where shops and homes stop growing; fire risk just short of where it empties buildings.
 */
export const RISK_BANDS: Record<Risk, { raised: number; high: number }> = {
  crime: { raised: 60, high: BALANCE.crime.growthThreshold },
  fireRisk: { raised: 40, high: BALANCE.fire.abandonThreshold - 20 },
};
export const RISK_COLOUR = '#d61f8c';

/** 0 = fine (or nothing built), 1 = raised, 2 = high. A building already on fire has no fire-risk mark: it would hide the flames. */
export function riskLevel(world: World, risk: Risk, i: number): 0 | 1 | 2 {
  if (world.layers.zone[i] === ZONE_NONE || world.layers.devLevel[i] === 0) return 0;
  if (risk === 'fireRisk' && world.layers.fire[i] > 0) return 0;
  const v = world.layers[risk][i], { raised, high } = RISK_BANDS[risk];
  return v >= high ? 2 : v >= raised ? 1 : 0;
}

/** Draw the squares on the tiles in view: (ox, oy) is tile (0, 0)'s top-left on screen, `ts` px a tile. */
export function drawRiskSpots(ctx: CanvasRenderingContext2D, world: World, risk: Risk, ox: number, oy: number, ts: number, b: TileBounds): void {
  const W = world.grid.width, edge = ts >= 10 ? 2 : 1;
  const spots: number[] = [];   // x, y, size
  for (let y = b.y0; y <= b.y1; y++) for (let x = b.x0; x <= b.x1; x++) {
    const level = riskLevel(world, risk, y * W + x);
    if (level === 0) continue;
    const s = Math.max(3, Math.round(ts * (level === 2 ? 0.56 : 0.32)));
    spots.push(Math.round(ox + (x + 0.5) * ts - s / 2), Math.round(oy + (y + 0.5) * ts - s / 2), s);
  }
  ctx.fillStyle = '#fff';
  for (let k = 0; k < spots.length; k += 3) ctx.fillRect(spots[k] - edge, spots[k + 1] - edge, spots[k + 2] + 2 * edge, spots[k + 2] + 2 * edge);
  ctx.fillStyle = RISK_COLOUR;
  for (let k = 0; k < spots.length; k += 3) ctx.fillRect(spots[k], spots[k + 1], spots[k + 2], spots[k + 2]);
}
