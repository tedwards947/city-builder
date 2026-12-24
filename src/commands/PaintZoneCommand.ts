import { refuseUnowned } from './owned';
import { Command } from './Command';
import type { TileSnapshot, UndoSeen } from './Command';
import { snapshotTiles, restoreTiles, tilesClearedWith, tileDisruption } from './Command';
import type { PcCharges } from '../sim/politics';
import type { World } from '../sim/World';
import { ZONE_NONE, ZONE_R, ZONE_C, ROAD_NONE } from '../sim/constants';
import { drivewayAt } from '../sim/farmland';
import { BALANCE } from '../data/balance';
import { reservedAgainst } from '../sim/connections';
import { NO_PC_CHARGES, pcQuote, chargeQuote, refundCharges, changePc } from '../sim/politics';

// Paints a zone onto a tile.
//
// Rules:
//   - Cannot paint on water, building or road tiles (bulldoze the road first).
//   - Painting the zone a healthy tile already has is a no-op (no charge).
//   - Painting the same zone over an ABANDONED tile clears the ruin: the tile
//     resets to an empty lot of that zone and the blight reward is paid once.
//   - Painting a different zone over populated residential displaces residents
//     and costs political capital.

export class PaintZoneCommand extends Command {
  private readonly tx: number;
  private readonly ty: number;
  private readonly newZone: number;
  // The tile, and the rest of a merged 2×2 lot it is part of (the whole building comes down).
  private snaps: { i: number; snap: TileSnapshot }[] | null = null;
  private cost = 0;
  // Political capital changes applied at execute.
  private pcCharges: PcCharges = NO_PC_CHARGES;

  constructor(tx: number, ty: number, newZone: number) {
    super();
    this.tx = tx;
    this.ty = ty;
    this.newZone = newZone;
  }

  execute(world: World): boolean {
    if (!world.isBuildable(this.tx, this.ty)) return false;
    const i = world.grid.idx(this.tx, this.ty);
    if (refuseUnowned(this, world, [i])) return false;
    if (world.layers.roadClass[i] !== ROAD_NONE) return false;
    // A farmstead's driveway is skipped like a road (owner, 2026-12-15): zoning across one does not cut it.
    if (drivewayAt(world, i) >= 0) return false;
    if (reservedAgainst(world, i, null)) return false;   // an outside connection's tile (sim/connections.ts)

    const sameZone = world.layers.zone[i] === this.newZone;
    const isAbandoned = world.layers.abandoned[i] !== 0;
    if (sameZone && !isAbandoned) return false; // nothing to do

    const cost = this.newZone === ZONE_R ? BALANCE.costs.zoneR
               : this.newZone === ZONE_C ? BALANCE.costs.zoneC
               : BALANCE.costs.zoneI;
    // Zoning is free, so this only bites in debt: a city in the red cannot zone.
    if (world.budget.money < cost) { this.failReason = 'funds'; return false; }

    const { displacedPopulation, pcCost, pcReward } = tileDisruption(world, this.tx, this.ty);
    const quote = pcQuote(world, { type: 'zone', tx: this.tx, ty: this.ty, zone: this.newZone });
    if (!quote.affordable) { this.failReason = 'politicalCapital'; return false; }

    this.snaps = snapshotTiles(world, tilesClearedWith(world, this.tx, this.ty));
    this.cost = cost;

    world.budget.money -= cost;
    this.pcCharges = chargeQuote(world, quote, this.tx, this.ty);

    // setZone only resets dev/abandoned/distress when the zone changes, so a
    // same-zone repaint of a ruin is cleared to an empty lot first.
    if (sameZone) world.setZone(this.tx, this.ty, ZONE_NONE);
    const ok = world.setZone(this.tx, this.ty, this.newZone);
    if (ok) world.events.emit('zonePainted', {
      tx: this.tx, ty: this.ty,
      zone: this.newZone,
      cost,
      displacedPopulation,
      pcCost,
      pcReward,
    });
    return ok;
  }

  // Homes that grew on the painted tiles since this ran: undoing wipes them, so it costs what a bulldozer would.
  // A merged lot (sim/lots.ts) that formed over a painted tile comes down whole, so all of its homes count.
  undoPcCost(world: World, seen?: UndoSeen): number {
    let cost = 0;
    const { width } = world.grid;
    const count = (i: number, was: number): void => {
      if (seen?.counted.has(i)) return;
      seen?.counted.add(i);
      if (world.layers.zone[i] === ZONE_R && world.layers.devLevel[i] > was) cost += tileDisruption(world, i % width, (i - (i % width)) / width).pcCost;
    };
    for (const { i, snap } of this.snaps ?? []) {
      const lot = world.lotTilesAt(i);
      if (lot.length > 0) {
        // One building: priced as the bulldozer prices it (one action, under the per-action cap), once.
        if (lot.some((t) => seen?.counted.has(t))) continue;
        for (const t of lot) seen?.counted.add(t);
        cost += pcQuote(world, { type: 'bulldoze', tx: i % width, ty: (i - (i % width)) / width }).cost;
      } else count(i, snap.zone === ZONE_R && snap.abandoned === 0 ? snap.dev : 0);
    }
    return cost;
  }

  undo(world: World): void {
    const growth = this.undoPcCost(world);
    if (growth > 0) changePc(world, -growth, 'displacement', { tx: this.tx, ty: this.ty });
    if (this.snaps) restoreTiles(world, this.snaps);   // brings down a merged lot over the tile first
    world.budget.money += this.cost;
    // Reverses both costs and rewards.
    refundCharges(world, this.pcCharges, this.tx, this.ty);
  }
}
