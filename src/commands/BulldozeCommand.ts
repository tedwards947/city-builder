import { refuseUnowned } from './owned';
import { heldForEvent } from '../sim/bigEvents';
import { Command } from './Command';
import type { TileSnapshot } from './Command';
import { snapshotTiles, restoreTiles, tilesClearedWith, tileDisruption } from './Command';
import type { PcCharges } from '../sim/politics';
import type { World, BuildingEntity } from '../sim/World';
import { ZONE_NONE, ROAD_NONE, RAIL_SURFACE, BUILDING_NONE } from '../sim/constants';
import type { PcQuote } from '../sim/politics';
import { BALANCE } from '../data/balance';
import { RemoveFreewayCommand } from './BuildFreewayCommand';
import { NO_PC_CHARGES, pcQuote, chargeQuote, refundCharges, zonesCutOffByRoadLoss, markCutOff, unmarkCutOff } from '../sim/politics';
import { drivewayAt } from '../sim/farmland';

export class BulldozeCommand extends Command {
  private readonly tx: number;
  private readonly ty: number;
  // Every tile this clears: the tile, or the whole building it is part of.
  private snaps: { i: number; snap: TileSnapshot }[] | null = null;
  // Shops and industry this left with no road (politics.ts markCutOff).
  private marked: number[] = [];
  private cost = 0;
  /** What the bulldoze was quoted in political capital when it ran (null if it never got that far): the stroke's tally reads it. */
  pcQuoted: PcQuote | null = null;
  // Political capital changes applied at execute.
  private pcCharges: PcCharges = NO_PC_CHARGES;
  // The elevated station this took down, if that is all it did.
  private station: BuildingEntity | null = null;
  // The freeway removal this did, if the tile had only a freeway over it.
  private freeway: RemoveFreewayCommand | null = null;
  // The farmstead driveway this took away, if that is all it did: the farmstead's anchor and the tiles it had.
  private driveway: { anchor: number; drive: number[] } | null = null;

  constructor(tx: number, ty: number) {
    super();
    this.tx = tx;
    this.ty = ty;
  }

  execute(world: World): boolean {
    if (!world.grid.inBounds(this.tx, this.ty)) return false;
    const i = world.grid.idx(this.tx, this.ty);
    // Land the city does not own is not its to clear: so the highway laid for it from the edge stays until its plot is bought.
    if (refuseUnowned(this, world, [i, ...tilesClearedWith(world, this.tx, this.ty)])) return false;
    // A big event under way holds its venue and the roads at its gates (sim/bigEvents.ts; the county fair).
    if (world.bigEvent && heldForEvent(world, i)) { this.failReason = 'eventOn'; return false; }
    // Under an elevated station's platform the station goes first, and only the station: its platform stays
    // as plain elevated track and the road under it is not touched. Bulldoze again for those.
    const station = world.overheadStationAt(i);
    if (station) {
      this.station = { ...station };
      this.snaps = null;
      this.pcCharges = NO_PC_CHARGES;
      this.cost = BALANCE.costs.bulldoze;
      world.budget.money -= this.cost;
      world.removeOverheadStation(station);
      world.events.emit('tileCleared', { tx: this.tx, ty: this.ty, displacedPopulation: 0, pcCost: 0, pcReward: 0, hadBuilding: station.kind, hadZone: ZONE_NONE, devLevel: 0 });
      return true;
    }
    this.station = null;
    this.freeway = null;
    this.driveway = null;
    if (world.layers.zone[i] === ZONE_NONE &&
        world.layers.roadClass[i] === ROAD_NONE &&
        (world.layers.rail[i] & RAIL_SURFACE) === 0 &&   // a subway underneath is not the bulldozer's (RemoveSubwayCommand)
        world.layers.building[i] === BUILDING_NONE) {
      // Nothing on the ground but a farmstead's driveway (sim/farmland.ts): the whole driveway goes, and the
      // farmstead is cut off unless a road is beside it.
      const farm = world.layers.freeway[i] === 0 ? drivewayAt(world, i) : -1;
      if (farm >= 0) {
        const plan = world.farmPlans.get(farm)!;
        this.driveway = { anchor: farm, drive: plan.drive };
        world.farmPlans.set(farm, { corner: plan.corner, drive: [] });
        world.fieldVersion++;
        this.snaps = null;
        this.pcCharges = NO_PC_CHARGES;
        this.cost = BALANCE.costs.bulldoze;
        world.budget.money -= this.cost;
        world.events.emit('tileCleared', { tx: this.tx, ty: this.ty, displacedPopulation: 0, pcCost: 0, pcReward: 0, hadBuilding: BUILDING_NONE, hadZone: ZONE_NONE, devLevel: 0 });
        return true;
      }
      // Nothing on the ground. A freeway overhead goes now (its whole pair or corner); while a road or
      // track is under it, the bulldozer takes that first and the freeway stays.
      const freeway = new RemoveFreewayCommand(this.tx, this.ty);
      if (!freeway.execute(world)) return false;
      this.freeway = freeway;
      this.snaps = null;
      this.pcCharges = NO_PC_CHARGES;
      this.cost = 0;   // the freeway command charged the bulldoze price itself
      world.events.emit('tileCleared', { tx: this.tx, ty: this.ty, displacedPopulation: 0, pcCost: 0, pcReward: 0, hadBuilding: BUILDING_NONE, hadZone: ZONE_NONE, devLevel: 0 });
      return true;
    }
    // No funds check: demolition is allowed in debt (it is how a broke city
    // cuts upkeep). It still charges BALANCE.costs.bulldoze.

    // Displacing residents from an active zone costs PC; clearing an abandoned
    // building rewards it (clearing blight is popular).
    const { displacedPopulation, pcCost, pcReward } = tileDisruption(world, this.tx, this.ty);

    // Check if we can afford the PC cost (if any).
    const quote = pcQuote(world, { type: 'bulldoze', tx: this.tx, ty: this.ty });
    if (!quote.affordable) { this.failReason = 'politicalCapital'; return false; }
    this.pcQuoted = quote;

    this.snaps = snapshotTiles(world, tilesClearedWith(world, this.tx, this.ty));
    const here = this.snaps.find(s => s.i === i)!.snap;
    this.cost = BALANCE.costs.bulldoze;

    world.budget.money -= this.cost;
    // The cap is enforced by PoliticsSystem on its next tick.
    this.pcCharges = chargeQuote(world, quote, this.tx, this.ty);

    const cut = zonesCutOffByRoadLoss(world, this.tx, this.ty);
    const ok = world.clearTile(this.tx, this.ty);
    this.marked = ok ? markCutOff(world, cut) : [];
    if (ok) world.events.emit('tileCleared', {
      tx: this.tx, ty: this.ty,
      displacedPopulation,
      pcCost,
      pcReward,
      hadBuilding: here.building,
      hadZone: here.zone,
      devLevel: here.dev,
    });
    return ok;
  }

  undo(world: World): void {
    if (this.station) world.restoreOverheadStation(this.station);
    if (this.freeway) { this.freeway.undo(world); this.freeway = null; }
    if (this.driveway) {
      const plan = world.farmPlans.get(this.driveway.anchor);
      if (plan) { world.farmPlans.set(this.driveway.anchor, { corner: plan.corner, drive: this.driveway.drive }); world.fieldVersion++; }
      this.driveway = null;
    }
    if (this.snaps) restoreTiles(world, this.snaps);
    unmarkCutOff(world, this.marked); this.marked = [];
    world.budget.money += this.cost;
    // Reverses both costs and rewards.
    refundCharges(world, this.pcCharges, this.tx, this.ty);
  }
}
