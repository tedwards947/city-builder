// Inspect rows for the road hierarchy (sim/roadHierarchy.ts, ROAD_HIERARCHY.md) and waterfront land value
// (sim/waterfront.ts). roadFeelRows and waterfrontRow are the player's (i18n); the *Text ones are the
// ?debug=true detail rows, plain English on purpose, with the raw numbers.

import type { World } from '../sim/World';
import { t } from '../i18n';
import { BALANCE } from '../data/balance';
import { ZONE_R, ZONE_C } from '../sim/constants';
import { busyAt, roadFeelIfAny, roadGrowthMult, roadLandValue } from '../sim/roadHierarchy';
import { waterDistanceIfOn, waterfrontLandValue } from '../sim/waterfront';

const signed = (n: number): string => (n < 0 ? '−' : '+') + Math.abs(Math.round(n));

/**
 * What the roads do to a home's or shop's land value, one line per effect that moves it by at least 1:
 * "Quiet street: +10 land value", "Noise from a busy road: −6 land value" (homes); "Passing trade from a
 * busy road: +12 land value", "No busy road for passing trade: −5 land value" (shops). None when the
 * hierarchy is off or not worked out yet.
 */
export function roadFeelRows(world: World, tx: number, ty: number): string[] {
  const f = roadFeelIfAny(world);
  const i = ty * world.grid.width + tx;
  if (!f || f.quiet.length !== world.layers.zone.length) return [];
  const z = world.layers.zone[i], h = BALANCE.roads.hierarchy;
  const rows: string[] = [];
  const add = (key: string, v: number) => { if (Math.abs(v) >= 0.5) rows.push(t(key, { amount: signed(v) })); };
  if (z === ZONE_R) {
    add('ui.tileInfo.roadQuiet', h.quietBonus * f.quiet[i]);
    add('ui.tileInfo.roadNoise', -h.noisePenalty * f.noise[i]);
  } else if (z === ZONE_C) {
    add('ui.tileInfo.passingTrade', h.shopBonus * f.busy[i]);
    add('ui.tileInfo.noPassingTrade', -h.quietShopPenalty * (1 - f.busy[i]));
  }
  return rows;
}

/** "Waterfront: +12 land value" for a home or shop near water; '' when there is none or waterfront is off. */
export function waterfrontRow(world: World, tx: number, ty: number): string {
  const dist = waterDistanceIfOn(world);
  if (!dist) return '';
  const v = waterfrontLandValue(world, dist, ty * world.grid.width + tx);
  return Math.abs(v) >= 0.5 ? t('ui.tileInfo.waterfront', { amount: signed(v) }) : '';
}

/**
 * "Road feel: quiet street +10, avenue noise −6 → +4 land value; growth ×1.02" for a home or shop.
 * Empty when the hierarchy is off, not worked out yet, or the tile is not a home or shop.
 */
export function roadFeelText(world: World, tx: number, ty: number): string {
  const f = roadFeelIfAny(world);
  const i = ty * world.grid.width + tx;
  if (!f || f.quiet.length !== world.layers.zone.length) return '';
  const z = world.layers.zone[i], h = BALANCE.roads.hierarchy;
  const parts: string[] = [];
  if (z === ZONE_R) {
    if (f.quiet[i] > 0) parts.push(`quiet street ${signed(h.quietBonus * f.quiet[i])}`);
    if (f.noise[i] > 0) parts.push(`busy road noise ${signed(-h.noisePenalty * f.noise[i])}`);
  } else if (z === ZONE_C) {
    if (f.busy[i] > 0) parts.push(`passing trade ${signed(h.shopBonus * f.busy[i])}`);
    if (f.busy[i] < 1) parts.push(`no busy road beside ${signed(-h.quietShopPenalty * (1 - f.busy[i]))}`);
  } else return '';
  const total = roadLandValue(world, f, i);
  const lead = parts.length ? parts.join(', ') + ' ' : '';
  return `Road feel: ${lead}→ ${signed(total)} land value; growth ×${roadGrowthMult(world, i).toFixed(2)}`;
}

/** "Busy: 0.62" for an avenue or highway tile while the hierarchy is on. */
export function roadBusyText(world: World, tx: number, ty: number): string {
  if (!roadFeelIfAny(world)) return '';
  const i = ty * world.grid.width + tx;
  const b = busyAt(world, i);
  return world.layers.roadClass[i] > 1 || b > 0 ? `Road busyness: ${b.toFixed(2)} (1 = full noise)` : '';
}

/** "Waterfront: +12 land value (water 2 tiles away)" for a home or shop near water while waterfront is on (sim/waterfront.ts). */
export function waterfrontText(world: World, tx: number, ty: number): string {
  const dist = waterDistanceIfOn(world);
  if (!dist) return '';
  const i = ty * world.grid.width + tx;
  const v = waterfrontLandValue(world, dist, i);
  if (v === 0) return '';
  const d = dist[i];
  return `Waterfront: ${signed(v)} land value (water ${d} tile${d === 1 ? '' : 's'} away)`;
}
