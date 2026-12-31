import { describe, it, expect } from 'vitest';
import { World } from '../sim/World';
import { ZONE_R, ZONE_C, ZONE_I, ROAD_STREET } from '../sim/constants';
import { BALANCE } from '../data/balance';
import { tileInfoHtml, tileVerdict } from '../ui/TileInfoPanel';

const LIMIT = BALANCE.pollution.growthThreshold;

/** An empty lot beside a street with power and water, as polluted as asked. */
function lot(zone: number, pollution: number): World {
  const w = new World(40, 40), i = w.grid.idx(10, 10), L = w.layers;
  L.roadClass[w.grid.idx(10, 11)] = ROAD_STREET;
  L.zone[i] = zone;
  L.power[i] = L.water[i] = 1;
  L.pollution[i] = pollution;
  return w;
}

describe('the pollution limit, in words', () => {
  it('is the headline on a lot that only pollution stops, once', () => {
    for (const [zone, key, who] of [[ZONE_R, 'tooPollutedHomes', 'Homes'], [ZONE_C, 'tooPollutedShops', 'Shops']] as const) {
      const w = lot(zone, 96);
      expect(tileVerdict(w, 10, 10)).toMatchObject({ key, params: { threshold: LIMIT } });
      const html = tileInfoHtml(w, 10, 10);
      expect(html).toContain(`The land is too polluted. ${who} won't grow until pollution is ${LIMIT} or less`);
      expect(html).toContain('Pollution: 96');   // the number, in Details
      expect(html).not.toContain('missing for level');
    }
  });

  it('allows growth at the limit itself, and not one over', () => {
    expect(tileVerdict(lot(ZONE_R, LIMIT), 10, 10)!.key).toBe('growing');
    expect(tileVerdict(lot(ZONE_R, LIMIT + 1), 10, 10)!.key).toBe('tooPollutedHomes');
  });

  it('is in the list when something else is missing first, and never stops industry', () => {
    const w = lot(ZONE_R, 96);
    w.layers.water[w.grid.idx(10, 10)] = 0;
    expect(tileInfoHtml(w, 10, 10)).toContain(`pollution of ${LIMIT} or less`);
    expect(tileVerdict(lot(ZONE_I, 96), 10, 10)!.key).toBe('growing');
  });

  it('is said on empty ground before it is zoned', () => {
    const w = lot(ZONE_R, 0);
    w.layers.pollution[w.grid.idx(20, 20)] = 96;
    expect(tileInfoHtml(w, 20, 20)).toContain(`The land is too polluted. Homes and shops won't grow until pollution is ${LIMIT} or less`);
    w.layers.pollution[w.grid.idx(20, 20)] = LIMIT;
    expect(tileInfoHtml(w, 20, 20)).not.toContain('too polluted');
  });
});
