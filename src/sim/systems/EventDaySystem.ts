// Runs the stadium's events clock every tick (sim/eventDays.ts tickEvents):
// schedules events, judges the one that is on after each traffic pass, and
// ends it. Does nothing in a city with no venue.

import type { World } from '../World';
import { tickEvents } from '../eventDays';
import { tickBigEvents } from '../bigEvents';
import '../countyFair';   // registers the county fair's rules (debug only for now)

export class EventDaySystem {
  update(world: World): void {
    if (world.bigEvent) tickBigEvents(world);   // a big event (debug only for now): null unless the city bid
    tickEvents(world);
  }
}
