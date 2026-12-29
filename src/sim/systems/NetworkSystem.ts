// Maintains road connected components via BFS flood fill.
// Every road tile gets a network ID. Zones can query whether their adjacent
// road is connected to a power plant.
// Currently rebuilds the whole network when any road changes (roadNetDirty).
// For 256×256 this is a few ms. Incremental updates are a future optimization.
//
// FREEWAYS CARRY THE NETWORK (owner 2026-12-10: "freeways need to carry power and water"). `roadNet` is read
// only by the utilities (power, water, sewage: utilityCoverage.ts) and Inspect, so a network here means "what
// one plant can serve". A freeway run (its decks, joined by their stored links) is a conductor, and so is an
// interchange piece (ramp, freeway end, diamond, cloverleaf). Road networks are made ONE network when:
//   - a road passes under a run's deck or ends beside one (any road tile under or next to a deck tile);
//   - a piece joins them (the roads and the runs it joins, sim/freewayPieces.ts).
// So two towns joined only by a freeway share a plant, and a freeway across a city does not split its grid.
// The deck itself feeds no lot: coverage still spreads from ROAD tiles only (a deck is 9 m up, and nothing
// can be built under it), so land beside a freeway with no road gets nothing, unlike land beside a highway.
// With no freeway and no piece the result is exactly as before.

import { World } from '../World';
import { isFreewayPieceKind } from '../constants';
import { fillRoadNetworks } from '../roadNets';

export class NetworkSystem {
  /** world.freewayVersion and the pieces standing, as of the last rebuild: a freeway change rebuilds the networks too. */
  private _freewayKey: number | null = null;

  private _key(world: World): number {
    let key = Math.imul(world.freewayVersion + 1, 0x9e3779b1) | 0;
    for (const b of world.buildings) {
      if (!isFreewayPieceKind(b.kind)) continue;
      key = Math.imul(key ^ (b.ty * world.grid.width + b.tx), 0x85ebca6b);
      key = Math.imul(key ^ (b.kind * 4 + (b.rot ?? 0)), 0x9e3779b1);
      key ^= key >>> 15;
    }
    return key;
  }

  update(world: World): void {
    const freewayKey = this._key(world);
    // (The first time, with the roads not dirty, the networks as they stand are taken as right: a load marks them dirty.)
    if (!world.roadNetDirty && (this._freewayKey === null || freewayKey === this._freewayKey)) { this._freewayKey = freewayKey; return; }
    world.roadNetDirty = false;
    world.roadNetVersion++;
    this._freewayKey = freewayKey;
    const roadNet = world.layers.roadNet;
    roadNet.fill(0);
    // The flood fill and the freeway's joins: sim/roadNets.ts (shared with the Games, which leave the decks out).
    fillRoadNetworks(world, roadNet, true);
  }
}
