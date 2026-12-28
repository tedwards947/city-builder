// Runs the stadium's events clock every tick (sim/eventDays.ts tickEvents):
// schedules events, judges the one that is on after each traffic pass, and
// ends it. Does nothing in a city with no venue.

import type { World } from '../World';
import { tickEvents } from '../eventDays';
import { tickBigEvents } from '../bigEvents';
import '../countyFair';   // registers the county fair's rules
import '../marathon';     // registers the marathon's rules, its closure and its holds
import '../games';        // registers the Herculean Games' rules (debug only)

export class EventDaySystem {
  update(world: World): void {
    if (world.bigEvent) tickBigEvents(world);   // a big event: null unless the city bid
    tickEvents(world);
  }
}
