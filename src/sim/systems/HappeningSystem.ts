// Runs last in a tick: moves the city's happenings on (sim/happenings.ts: a forecast starts, one under way keeps
// its daily counts, one that has run out is scored and ends), and once a game day lets the disasters' scheduler
// roll. With no happening in progress and the disasters setting Off (the default), it does nothing and draws
// nothing from the rng.

import type { World } from '../World';
import { BALANCE } from '../../data/balance';
import { stepHappenings, scheduleDisasters } from '../happenings';
import '../heatwave';   // registers the heatwave
import '../storm';      // and the storm

export class HappeningSystem {
  update(world: World): void {
    stepHappenings(world);
    if (world.tick % BALANCE.ticksPerDay === 0) scheduleDisasters(world);
  }
}
