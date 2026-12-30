// Inspect's line by a polluted tile (sim/pollutionOutlook.ts): the haze does clear, or what is keeping it.

import { BALANCE } from '../data/balance';
import { ZONE_I, TERRAIN_WATER } from '../sim/constants';
import { pollutionOutlook } from '../sim/pollutionOutlook';
import type { World } from '../sim/World';
import { getLocale, t } from '../i18n';

/** By world, so that a city left behind is not held on to. */
const kept = new WeakMap<World, { key: string; html: string }>();

/** In days, a day over what the rule says: better early than promised too soon. */
export const clearingDays = (ticks: number): number => Math.ceil(ticks / BALANCE.ticksPerDay) + 1;

/** Only on ground homes or shops could stand on: empty, or zoned for them. */
export function pollutionLine(world: World, tx: number, ty: number): string {
  const i = world.grid.idx(tx, ty), L = world.layers;
  if (L.pollution[i] <= BALANCE.pollution.growthThreshold) return '';
  if (L.zone[i] === ZONE_I || L.building[i] !== 0 || L.roadClass[i] !== 0 || L.freeway[i] !== 0 || L.terrain[i] === TERRAIN_WATER) return '';
  // The pane redraws while the game runs: looked at again when the layout changes or a day passes.
  const key = `${i},${world.layoutKey},${Math.floor(world.tick / BALANCE.ticksPerDay)},${getLocale()}`;
  const had = kept.get(world);
  if (had?.key === key) return had.html;
  const look = pollutionOutlook(world, tx, ty)!;
  // A full-grown lot has no more growing to promise.
  if ('clearsInTicks' in look && L.devLevel[i] >= BALANCE.growth.maxLevel) return '';
  const words = 'clearsInTicks' in look ? t('ui.tileInfo.pollutionClearing', { n: clearingDays(look.clearsInTicks) }) : t(`ui.tileInfo.pollutionKept.${look.keptBy}`);
  const html = `<div class="ti-detail ti-poll">${words}</div>`;
  kept.set(world, { key, html });
  return html;
}
