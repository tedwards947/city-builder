// What can make a lot be abandoned, and which of it is true of a lot now. The same conditions AbandonmentSystem
// counts distress on, for telling the player (the message when a building is abandoned, and Inspect afterwards).
// Nothing is stored: a cause that has passed is not known any more.

import { BALANCE } from '../data/balance';
import { isAccessRoad } from './roadRules';
import type { World } from './World';

export type AbandonCause = 'fire' | 'noRoad' | 'noPower' | 'noWater' | 'crime' | 'fireRisk';

/** The causes true of the lot at tile `i` now, plainest first; [] if none is. A merged lot is judged as one: the worst of its tiles, but a road beside any of them. */
export function abandonCauses(world: World, i: number): AbandonCause[] {
  const { width } = world.grid, L = world.layers, lot = world.lotTilesAt(i);
  let fire = false, road = false, noPower = false, noWater = false, crime = false, risk = false;
  for (const t of lot.length > 0 ? lot : [i]) {
    fire ||= L.fire[t] > 0;
    noPower ||= L.power[t] === 0;
    noWater ||= L.water[t] === 0;
    crime ||= L.crime[t] >= BALANCE.crime.abandonThreshold || L.crime[t] > BALANCE.crime.distressThreshold;
    risk ||= L.fireRisk[t] >= BALANCE.fire.abandonThreshold;
    const x = t % width, y = (t - x) / width;
    for (const [dx, dy] of [[-1, 0], [1, 0], [0, -1], [0, 1]]) {
      if (world.grid.inBounds(x + dx, y + dy) && isAccessRoad(L.roadClass[(y + dy) * width + x + dx])) road = true;
    }
  }
  const out: AbandonCause[] = [];
  if (fire) out.push('fire');
  if (!road) out.push('noRoad');
  if (noPower) out.push('noPower');
  if (noWater) out.push('noWater');
  if (crime) out.push('crime');
  if (risk && !fire) out.push('fireRisk');   // on fire says it already
  return out;
}
