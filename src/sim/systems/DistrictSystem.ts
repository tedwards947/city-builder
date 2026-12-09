// Once a game day: built-up blocks form districts and unnamed districts are named (sim/districts.ts). Reads
// the city, writes only world.districts, and draws nothing from world.rng: the simulation is unchanged.

import type { World } from '../World';
import { BALANCE } from '../../data/balance';
import { updateDistricts } from '../districts';

export class DistrictSystem {
  update(world: World): void {
    if (world.tick % BALANCE.ticksPerDay !== 0) return;
    updateDistricts(world);
  }
}
