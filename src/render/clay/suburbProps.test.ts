import { afterEach, describe, expect, it, vi } from 'vitest';
import { World } from '../../sim/World';
import { ZONE_C, ZONE_R } from '../../sim/constants';
import type { ClaySprite } from './ClaySprites';

let look: string | null = 'suburb';
vi.mock('./feelLook', () => ({ feelLookAt: () => look }));
import { gardenPeople, gardenStep, withGarden } from './suburbProps';

describe('suburb gardens', () => {
  const w = new World(32, 32, 3), i = w.grid.idx(10, 10), L = w.layers;
  const set = (zone: number, dev: number, house = 0) => { L.zone[i] = zone; L.devLevel[i] = dev; w.house[i] = house; L.abandoned[i] = 0; };
  afterEach(() => { look = 'suburb'; });

  it('goes up with the house: plain, garden, nicer', () => {
    set(ZONE_R, 1); expect(gardenStep(w, i)).toBe(1);
    set(ZONE_R, 2); expect(gardenStep(w, i)).toBe(2);
    set(ZONE_R, 2, 1); expect(gardenStep(w, i)).toBe(3);
  });
  it('is only for standing single-lot houses in a suburb', () => {
    set(ZONE_R, 3); expect(gardenStep(w, i)).toBe(0);
    set(ZONE_C, 1); expect(gardenStep(w, i)).toBe(0);
    set(ZONE_R, 2); L.abandoned[i] = 1; expect(gardenStep(w, i)).toBe(0);
    set(ZONE_R, 2); look = null; expect(gardenStep(w, i)).toBe(0);
    expect(gardenPeople(w, i)).toHaveLength(0);
  });
  it('leaves every other design as it is', () => {
    set(ZONE_R, 2);
    const s = { id: 'res-2-b' } as ClaySprite;
    expect(withGarden(w, i, s)).toBe(s);
    expect(withGarden(w, i, undefined)).toBeUndefined();
  });
});
