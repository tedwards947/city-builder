// Runs after OrdinanceSystem, once per game day: resolves the open resident
// requests (met → reward, past the deadline → penalty), then opens a new one
// every spawnEveryDays days while fewer than maxOpen are open. Durable kinds
// (traffic) are judged on a few days' readings: see observeRequests. With
// spawnEveryDays at 0 (shipped) nothing opens and world.rng is never drawn
// from, so the simulation is unchanged. See src/sim/requests.ts.

import type { World } from '../World';
import type { Rect } from '../requests';
import { BALANCE } from '../../data/balance';
import { runSteps, type Steps } from '../Scheduler';
import { isMet, isHolding, observeRequestsSteps, neighbourhoods, pickRequestSteps, requestConfig, openRequest, meetRequest, failRequest, openSlotsUsed } from '../requests';

export class RequestSystem {
  update(world: World): void { runSteps(this.steps(world)); }

  /** update() in steps (System.steps): the daily reading and the pick of a new request pause as they go through the neighbourhoods. */
  *steps(world: World): Steps {
    if (world.tick % BALANCE.ticksPerDay !== 0) return;
    const cfg = requestConfig();
    const open = world.politics.requests;

    // The day's neighbourhoods, listed once (2.7 ms at 1M) and only if asked for: the reading and the pick share
    // them. Resolving the open requests between the two changes no home.
    let listed: Rect[] | undefined;
    const areas = () => listed ??= neighbourhoods(world);

    yield* observeRequestsSteps(world, areas);     // today's reading for the durable kinds (traffic)

    for (let k = open.length - 1; k >= 0; k--) {
      const r = open[k];
      if (isMet(world, r)) meetRequest(world, r);
      // A durable request that is passing, part-way through its hold, is not failed by the clock.
      else if (world.tick >= r.deadlineTick && !isHolding(r)) failRequest(world, r);
    }

    const day = world.tick / BALANCE.ticksPerDay;
    // A standing request (the airport) does not take one of the maxOpen slots.
    // Residents of the tutorial city make no requests (tutorial/rules.ts).
    if (world.tutorial) return;
    if (cfg.spawnEveryDays <= 0 || openSlotsUsed(world) >= cfg.maxOpen || day % cfg.spawnEveryDays !== 0) return;
    yield;
    const pick = yield* pickRequestSteps(world, world.rng, areas);
    if (pick) openRequest(world, pick.kind, pick.area, cfg.kinds[pick.kind]?.days ?? 0, pick.need, pick);
  }
}
