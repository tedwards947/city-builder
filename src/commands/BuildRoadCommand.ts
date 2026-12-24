import { refuseUnowned } from './owned';
import { isLimitedAccess, isAccessRoad } from '../sim/roadRules';
import { Command } from './Command';
import type { TileSnapshot, UndoSeen } from './Command';
import { snapshotTile, snapshotTiles, restoreTile, restoreTiles, tilesClearedWith, tileDisruption } from './Command';
import type { PcCharges } from '../sim/politics';
import type { World } from '../sim/World';
import { ROAD_NONE, ROAD_STREET, ROAD_HIGHWAY, TERRAIN_WATER, ZONE_R } from '../sim/constants';
import { BALANCE } from '../data/balance';
import { trackBlocksRoad } from '../sim/rail';
import { reservedAgainst } from '../sim/connections';
import { NO_PC_CHARGES, pcQuote, chargeQuote, refundCharges, zonesCutOffByHighway, zonesCutOffByRoadLoss, changePc, markCutOff, unmarkCutOff } from '../sim/politics';

// Builds a new road OR upgrades an existing road to a higher class.
//
// Rules:
//   - Cannot build on building tiles. Building on water makes a bridge (cost × bridgeMultiplier).
//   - Paving over populated residential displaces residents and costs political
//     capital, exactly like bulldozing it would.
//   - Over rail track only as a straight level crossing (street or avenue; sim/rail.ts).
//   - Cannot downgrade (current >= target → no-op).
//   - New road: costs roadClasses[target].cost in full.
//   - Upgrade: costs roadClasses[target].cost − roadClasses[current].cost (delta only).
//   - Upgrading to HIGHWAY: if it causes a residential zone to lose all street/avenue access,
//     the zone abandons immediately and the player takes a political capital hit.
//
// targetClass defaults to ROAD_STREET for backward compatibility.

/**
 * Money needed to make this tile a road of `targetClass`: the full price for a
 * new road, the difference for an upgrade, times the bridge multiplier on
 * water. 0 if the tile already has that class or better; null if a road cannot
 * go here at all (a building, or off the map).
 */
export function roadBuildCost(world: World, tx: number, ty: number, targetClass: number): number | null {
  if (!world.isBuildable(tx, ty, true)) return null;
  const current = world.layers.roadClass[world.grid.idx(tx, ty)];
  if (current >= targetClass) return 0;
  if (trackBlocksRoad(world, world.grid.idx(tx, ty), targetClass)) return null;
  // An outside connection's tile (sim/connections.ts): a highway on a highway point, no road on a rail point.
  // A highway specifically: the reservation is for the highway connection tile.
  if (reservedAgainst(world, world.grid.idx(tx, ty), targetClass === ROAD_HIGHWAY ? 'highway' : null)) return null;
  const mult = world.getTerrain(tx, ty) === TERRAIN_WATER ? BALANCE.costs.bridgeMultiplier : 1;
  const currentCost = current !== ROAD_NONE ? BALANCE.roadClasses[current].cost : 0;
  return (BALANCE.roadClasses[targetClass].cost - currentCost) * mult;
}

export class BuildRoadCommand extends Command {
  private readonly tx: number;
  private readonly ty: number;
  private readonly targetClass: number;
  // The tile, and the rest of a merged 2×2 lot it is part of (the whole building comes down).
  private snaps: { i: number; snap: TileSnapshot }[] | null = null;
  private cost = 0;
  // Political capital changes applied at execute.
  private pcCharges: PcCharges = NO_PC_CHARGES;
  private affectedZones: Array<{ tx: number; ty: number; snap: TileSnapshot }> = [];
  // The homes beside the tile when the road was built (tile -> level): undoing strands only those that came since.
  private homesBefore = new Map<number, number>();
  // Shops and industry a highway here left with no road (politics.ts markCutOff).
  private marked: number[] = [];

  constructor(tx: number, ty: number, targetClass = ROAD_STREET) {
    super();
    this.tx = tx;
    this.ty = ty;
    this.targetClass = targetClass;
  }

  execute(world: World): boolean {
    if (!world.isBuildable(this.tx, this.ty, true)) return false;

    const i = world.grid.idx(this.tx, this.ty);
    if (refuseUnowned(this, world, [i])) return false;
    const current = world.layers.roadClass[i];
    if (current >= this.targetClass) return false; // already same or better class

    const cost = roadBuildCost(world, this.tx, this.ty, this.targetClass);
    if (cost === null) return false;                // rail track in the way (sim/rail.ts)

    if (world.budget.money < cost) { this.failReason = 'funds'; return false; }

    // Paving over a populated residential tile displaces its residents, and a
    // highway cuts off the zones beside it that have no other road: both are
    // priced by the quote.
    const quote = pcQuote(world, { type: 'road', tx: this.tx, ty: this.ty, roadClass: this.targetClass });
    if (!quote.affordable) { this.failReason = 'politicalCapital'; return false; }
    const { displacedPopulation, pcCost: displacementCost } = tileDisruption(world, this.tx, this.ty);

    // Snapshot for undo
    this.snaps = snapshotTiles(world, tilesClearedWith(world, this.tx, this.ty));
    this.cost = cost;
    // Zones a highway leaves with no street or avenue abandon at once.
    this.affectedZones = isLimitedAccess(this.targetClass)
      ? zonesCutOffByHighway(world, this.tx, this.ty).map(z => ({ ...z, snap: snapshotTile(world, z.tx, z.ty) }))
      : [];

    this.homesBefore = new Map();
    for (const [dx, dy] of [[-1, 0], [1, 0], [0, -1], [0, 1]]) {
      if (!world.grid.inBounds(this.tx + dx, this.ty + dy)) continue;
      const ni = world.grid.idx(this.tx + dx, this.ty + dy), lot = world.lotTilesAt(ni);
      for (const t of lot.length > 0 ? lot : [ni]) {
        if (world.layers.zone[t] === ZONE_R && world.layers.abandoned[t] === 0 && world.layers.devLevel[t] > 0) this.homesBefore.set(t, world.layers.devLevel[t]);
      }
    }

    world.budget.money -= cost;
    this.pcCharges = chargeQuote(world, quote, this.tx, this.ty);

    const ok = world.setRoad(this.tx, this.ty, this.targetClass);

    this.marked = ok ? markCutOff(world, this.affectedZones) : [];
    if (ok) {
      // Apply abandonment to affected zones
      for (const az of this.affectedZones) {
        const azi = world.grid.idx(az.tx, az.ty);
        world.layers.abandoned[azi] = 1;
        world.grid.markDirty(az.tx, az.ty);
        world.events.emit('tileAbandoned', {
          tx: az.tx, ty: az.ty,
          zone: world.layers.zone[azi],
          level: world.layers.devLevel[azi],
          causes: ['noRoad'],
        });
      }
      world.events.emit('roadBuilt', { tx: this.tx, ty: this.ty, cost, displacedPopulation, pcCost: displacementCost });
    }
    
    return ok;
  }

  /**
   * Undoing a street or avenue takes the road from the homes that have come to depend on it: they are charged as a
   * bulldozer on this tile would charge them (politics.ts chargeCutOff). Homes that stood here before the road, or
   * have not grown since, cost nothing, so taking back a road just laid is free.
   */
  undoPcCost(world: World, seen?: UndoSeen): number {
    const i = world.grid.idx(this.tx, this.ty);
    const was = this.snaps?.find((s) => s.i === i)?.snap.road ?? ROAD_NONE;
    if (!isAccessRoad(world.layers.roadClass[i]) || isAccessRoad(was)) return 0;
    let cost = 0;
    for (const z of zonesCutOffByRoadLoss(world, this.tx, this.ty, seen?.roadsGone)) {
      const zi = world.grid.idx(z.tx, z.ty);
      if (world.layers.zone[zi] !== ZONE_R || world.layers.devLevel[zi] <= (this.homesBefore.get(zi) ?? 0) || seen?.counted.has(zi)) continue;
      seen?.counted.add(zi);
      cost += tileDisruption(world, z.tx, z.ty).pcCost;
    }
    seen?.roadsGone.add(i);
    return cost;
  }

  undo(world: World): void {
    const stranded = this.undoPcCost(world);
    if (stranded > 0) changePc(world, -stranded, 'displacement', { tx: this.tx, ty: this.ty });
    // Taking a street back strands shops and industry as a bulldozer would: no blight reward for those ruins either.
    const i = world.grid.idx(this.tx, this.ty);
    const was = this.snaps?.find((s) => s.i === i)?.snap.road ?? ROAD_NONE;
    if (isAccessRoad(world.layers.roadClass[i]) && !isAccessRoad(was)) markCutOff(world, zonesCutOffByRoadLoss(world, this.tx, this.ty));
    unmarkCutOff(world, this.marked); this.marked = [];
    if (this.snaps) restoreTiles(world, this.snaps);
    for (const az of this.affectedZones) {
      restoreTile(world, az.tx, az.ty, az.snap);
    }
    world.budget.money += this.cost;
    refundCharges(world, this.pcCharges, this.tx, this.ty);
  }
}
