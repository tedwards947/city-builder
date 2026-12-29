// Inspect's downtown line (ui/TileInfoPanel.ts), from the merge rule's own numbers (sim/lots.ts downtownStatus).

import { describe, it, expect } from 'vitest';
import type { World } from '../sim/World';
import { BALANCE } from '../data/balance';
import { BUILDING_STATION, ZONE_R } from '../sim/constants';
import { downtownAt, downtownStatus, jobsNearby } from '../sim/lots';
import { tileInfoHtml } from '../ui/TileInfoPanel';
import { landWorld } from './pcTestWorld';
import { TransitSystem } from '../sim/systems/TransitSystem';
import { t } from '../i18n';

/** Level-3 homes with stations at `xs` along y = 20 carrying riders, and a home at (15, 24) of land value `land`. */
function city(xs: number[], land: number): { w: World; i: number } {
  const w = landWorld(64);
  const anchors = xs.map((x) => {
    for (let k = -2; k <= 4; k++) w.layTrack(x + k, 20);
    expect(w.placeBuilding(x, 20, BUILDING_STATION, 0)).toBe(true);
    return w.grid.idx(x, 20);
  });
  // Homes far off set the city's land value bar at 100.
  for (let x = 40; x < 50; x++) { const k = w.grid.idx(x, 50); w.layers.zone[k] = ZONE_R; w.layers.devLevel[k] = BALANCE.growth.maxLevel; w.layers.landValue[k] = 100; }
  const i = w.grid.idx(15, 24);
  w.layers.zone[i] = ZONE_R; w.layers.devLevel[i] = 1; w.layers.landValue[i] = land;
  w.invalidateIndex();
  new TransitSystem().recompute(w);
  // What a traffic pass says of busy stations: riders, and a road.
  w.traffic!.rail.stations = anchors.map((anchor) => ({ ...w.traffic!.rail.stations[0], anchor, boardings: 5, roads: [anchor] }));
  w.traffic!.version++;
  return { w, i };
}
/** The line shown for the lot, of the four; null with none. */
function shown(w: World): string | null {
  const html = tileInfoHtml(w, 15, 24);
  for (const k of ['downtown', 'downtownOne', 'downtownLowLand', 'downtownOneLowLand']) for (const n of [1, 2]) if (html.includes(t('ui.tileInfo.' + k, { n }))) return k;
  return null;
}

describe('Inspect: why towers come here', () => {
  it('says downtown, with the stations, where the merge rule says so', () => {
    const { w, i } = city([10, 18], 200);
    expect(downtownAt(w, i, jobsNearby(w))).toBe(2);
    expect(downtownStatus(w, i)).toEqual({ stations: 2, landOk: true, downtown: true });
    expect(tileInfoHtml(w, 15, 24)).toContain(t('ui.tileInfo.downtown', { n: 2 }));
  });

  it('says one more station would do it where only one counts', () => {
    const { w, i } = city([10], 200);
    expect(downtownAt(w, i, jobsNearby(w))).toBe(0);
    expect(shown(w)).toBe('downtownOne');
  });

  it('says the land is too low where the stations are enough', () => {
    const { w, i } = city([10, 18], 10);
    expect(downtownAt(w, i, jobsNearby(w))).toBe(0);
    expect(shown(w)).toBe('downtownLowLand');
  });

  it('does not promise downtown for one more station where the land is low too', () => {
    expect(shown(city([10], 10).w)).toBe('downtownOneLowLand');
  });

  it('says nothing with no station near', () => {
    expect(shown(city([], 200).w)).toBeNull();
    const { w } = city([50], 200);
    expect(shown(w)).toBeNull();
  });
});
