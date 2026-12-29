import { refuseUnowned } from './owned';
import { ownedMask } from '../sim/annex';
import { pricesSiteClearing } from '../sim/siteClearing';
import { Command } from './Command';
import type { TileSnapshot, FailReason } from './Command';
import { isPuttingBack } from './Command';
import { gamesBuildingAllowed } from '../sim/gamesVenues';
import { snapshotTiles, restoreTiles, withLots, tileDisruption } from './Command';
import { footprintTiles, subwayPlatform, overheadPlatform } from '../sim/buildingShapes';
import { RAIL_SUBWAY, BUILDING_FARMSTEAD, BUILDING_GAMES_MONUMENT } from '../sim/constants';
import { planFarmstead } from '../sim/farmland';
import type { PcCharges } from '../sim/politics';
import type { World } from '../sim/World';
import { buildingUnlocked } from '../sim/leisure';
import { BALANCE } from '../data/balance';
import { NO_PC_CHARGES, pcQuote, chargeQuote, refundCharges } from '../sim/politics';
import { freewayRemovalTiles, replacedDeckRefund } from '../sim/freeway';
import { freewayGapFill, freewayGapFillCost } from '../sim/freewayPieces';

// Places a utility or service building.
// A cloverleaf may go over a freeway or a highway that crosses its middle (sim/freeway.ts cloverleafReplaces):
// it takes those tiles over, the deck's build price comes off its own, and one undo puts the run and the road back exactly.
// The same for a freeway end placed on a run's last two pairs (freewayEndReplaces).
// A cloverleaf or a freeway end placed 1 or 2 tiles short of a run's free end, in line, carries the run up to
// itself (sim/freewayPieces.ts freewayGapFill; owner 2026-12-10): the pairs are laid at the normal deck price,
// added to the building's, and one undo takes them away again. If the money does not stretch to them the piece
// is placed alone.
// Building over populated residential displaces residents and costs political
// capital, exactly like bulldozing it would.

export class PlaceBuildingCommand extends Command {
  private readonly tx: number;
  private readonly ty: number;
  private readonly kind: number;
  private readonly rot: number;
  // Every tile of the building's shape, as it was before.
  private snaps: { i: number; snap: TileSnapshot }[] | null = null;
  // Tiles outside the footprint where placing dug new subway track (a subway station's platform).
  private dug: number[] = [];
  // Freeway tiles OUTSIDE the footprint whose stored links change when a cloverleaf takes over part of a run (the pairs it now ends at).
  private joined: { i: number; word: number }[] = [];
  private cost = 0;
  // Political capital changes applied at execute.
  private pcCharges: PcCharges = NO_PC_CHARGES;
  // A farmstead: what world.farmPlans held for its anchor before (undefined = nothing), to put back on undo.
  private farmBefore: { corner: number; drive: number[] } | undefined | null = null;

  /** `rot`: quarter turns clockwise about the anchor (0–3), for kinds that can be turned (the seaport). */
  /** The building this places. */
  get buildingKind(): number { return this.kind; }
  /** Its anchor tile. */
  get anchor(): { tx: number; ty: number } { return { tx: this.tx, ty: this.ty }; }

  constructor(tx: number, ty: number, kind: number, rot = 0) {
    super();
    this.tx = tx;
    this.ty = ty;
    this.kind = kind;
    this.rot = rot & 3;
  }

  execute(world: World): boolean {
    // A kind the city is not big enough for yet (sim/leisure.ts).
    if (!buildingUnlocked(world, this.kind)) { this.failReason = 'locked'; return false; }
    // A Games building outside its time: before any bid, or a village when no Games is being prepared. (A monument with
    // no medal is refused below with its own reason, needsGamesMedal.) Not when history puts back what an undo took from a
    // Games under way: that is no new placement.
    if (this.kind !== BUILDING_GAMES_MONUMENT && !isPuttingBack() && !gamesBuildingAllowed(world, this.kind)) { this.failReason = 'gamesLocked'; return false; }
    // Every tile it stands on or builds under or over must be the city's.
    const shape = footprintTiles(world.grid.width, world.grid.height, this.tx, this.ty, this.kind, this.rot);
    if (shape && refuseUnowned(this, world, [
      ...shape,
      ...[...subwayPlatform(this.kind, this.rot), ...overheadPlatform(this.kind, this.rot)].filter(([dx, dy]) => world.grid.inBounds(this.tx + dx, this.ty + dy)).map(([dx, dy]) => world.grid.idx(this.tx + dx, this.ty + dy)),
    ])) return false;
    const where = world.checkPlacement(this.tx, this.ty, this.kind, this.rot);
    if (!where.ok) {
      // Free land, but this kind needs water beside it, or open water under its docks: worth saying so.
      const why = world.placeBlocker(this.tx, this.ty, this.kind, this.rot);
      if (why === 'noWater' || why === 'notOpenWater' || why === 'alreadyBuilt' || (why !== null && why.startsWith('needs'))) this.failReason = why as FailReason;
      // A large building on a site something stands on: worth saying that the site must be cleared first (sim/siteClearing.ts).
      else if (why === 'blocked' && pricesSiteClearing(this.kind)) this.failReason = 'siteBlocked';
      return false;
    }
    // The deck a cloverleaf or a freeway end replaces is worth what it cost to lay: that comes off the price (never below 0).
    const cost = Math.max(0, (BALANCE.buildings[this.kind]?.cost ?? 0) - replacedDeckRefund(where.replaces?.freeway.length ?? 0));
    if (world.budget.money < cost) { this.failReason = 'funds'; return false; }

    // Residents displaced and what that costs, over every tile of the building's shape.
    let displacedPopulation = 0, pcCost = 0;
    const { width, height } = world.grid;
    const footprint = footprintTiles(width, height, this.tx, this.ty, this.kind, this.rot)!;
    for (const i of footprint) {
      const d = tileDisruption(world, i % width, (i - (i % width)) / width);
      displacedPopulation += d.displacedPopulation;
      pcCost += d.pcCost;
    }
    const quote = pcQuote(world, { type: 'building', tx: this.tx, ty: this.ty, kind: this.kind, rot: this.rot });
    if (!quote.affordable) { this.failReason = 'politicalCapital'; return false; }

    // An elevated station is all platform, over tiles that are not its own: they are put back whole on undo (its track, and the trees it cleared).
    const over = overheadPlatform(this.kind, this.rot).map(([dx, dy]) => world.grid.idx(this.tx + dx, this.ty + dy));
    this.snaps = snapshotTiles(world, [...withLots(world, footprint), ...over]);
    // The platform of a subway station lies under other tiles: note which of them have no tunnel yet,
    // so undo fills in only what this dug (and never touches what stands on those tiles).
    this.dug = [];
    for (const [dx, dy] of subwayPlatform(this.kind, this.rot)) {
      const i = world.grid.idx(this.tx + dx, this.ty + dy);
      if (!footprint.includes(i) && !(world.layers.rail[i] & RAIL_SUBWAY)) this.dug.push(i);
    }
    this.joined = [];
    for (const t of where.replaces?.freeway ?? []) {
      for (const n of freewayRemovalTiles(world, t)) {
        if (!footprint.includes(n) && !this.joined.some((j) => j.i === n)) this.joined.push({ i: n, word: world.layers.freeway[n] });
      }
    }
    this.cost = cost;
    world.budget.money -= this.cost;
    this.pcCharges = chargeQuote(world, quote, this.tx, this.ty);
    // A farmstead: which corner's fields it takes and the driveway it lays, worked out on the land as it is now (sim/farmland.ts).
    const farm = this.kind === BUILDING_FARMSTEAD ? planFarmstead(world, this.tx, this.ty) : null;
    const ok = world.placeBuilding(this.tx, this.ty, this.kind, this.rot);
    if (ok && farm) {
      const anchor = world.grid.idx(this.tx, this.ty);
      this.farmBefore = world.farmPlans.get(anchor);
      world.farmPlans.set(anchor, { corner: farm.corner, drive: farm.driveway });
      world.fieldVersion++;
    }
    if (ok) this.closeGaps(world);
    if (ok) world.events.emit('buildingPlaced', {
      tx: this.tx, ty: this.ty, kind: this.kind, cost: this.cost,
      displacedPopulation, pcCost,
    });
    return ok;
  }

  /** Carry a run that ends 1 or 2 tiles short of the piece up to it (freewayGapFill), if there is money for the deck. */
  private closeGaps(world: World): void {
    const fill = freewayGapFill(world, this.tx, this.ty, this.kind, this.rot);
    if (fill.pairs.length === 0) return;
    // Deck is laid only on the city's own land (the piece itself stands; the gap stays for the player to see).
    const mask = ownedMask(world);
    if (mask && fill.pairs.some((q) => {
      const ox = q.side === 2 ? 1 : q.side === 8 ? -1 : 0, oy = q.side === 4 ? 1 : q.side === 1 ? -1 : 0;
      return mask[q.ty * world.grid.width + q.tx] === 0 || mask[(q.ty + oy) * world.grid.width + q.tx + ox] === 0;
    })) return;
    const price = freewayGapFillCost(world, fill.pairs);
    if (price === null || world.budget.money < price) return;
    const { width } = world.grid;
    // Every freeway tile this changes is outside the footprint: remember each as it was, for undo.
    const note = (i: number) => { if (!this.joined.some((j) => j.i === i)) this.joined.push({ i, word: world.layers.freeway[i] }); };
    const before = this.joined.length;
    for (const i of fill.touched) note(i);
    for (const p of fill.pairs) {
      const lead = p.ty * width + p.tx;
      const dx = p.side === 2 ? 1 : p.side === 8 ? -1 : 0, dy = p.side === 4 ? 1 : p.side === 1 ? -1 : 0;
      note(lead); note((p.ty + dy) * width + p.tx + dx);
    }
    let laid = true;
    for (const p of fill.pairs) {
      if (!world.layFreeway(p.tx, p.ty, { kind: 'pair', side: p.side }) || !world.linkFreeway(p.ty * width + p.tx, p.back)) { laid = false; break; }
    }
    if (!laid) {
      // Should not happen (the plan checked every tile): put the freeway back as it was and charge nothing.
      for (const { i, word } of this.joined.slice(before)) { world.layers.freeway[i] = word; world.grid.markDirty(i % width, (i - (i % width)) / width); }
      world.freewayVersion++;
      this.joined.length = before;
      return;
    }
    world.budget.money -= price;
    this.cost += price;
  }

  undo(world: World): void {
    // An elevated station has no tile in the building layer for restoreTiles to follow: take its entry down by hand.
    if (overheadPlatform(this.kind, this.rot).length > 0) {
      const st = world.buildings.find((b) => b.kind === this.kind && b.tx === this.tx && b.ty === this.ty);
      if (st) world.removeOverheadStation(st);
    }
    if (this.snaps) restoreTiles(world, this.snaps);
    if (this.farmBefore !== null) {
      const anchor = world.grid.idx(this.tx, this.ty);
      if (this.farmBefore) world.farmPlans.set(anchor, this.farmBefore); else world.farmPlans.delete(anchor);
      this.farmBefore = null;
      world.fieldVersion++;
    }
    // The run a cloverleaf cut: its tiles in the footprint are back (above); join the pairs outside to them again.
    for (const { i, word } of this.joined) {
      world.layers.freeway[i] = word;
      world.freewayVersion++;
      world.grid.markDirty(i % world.grid.width, (i - (i % world.grid.width)) / world.grid.width);
    }
    this.joined = [];
    for (const i of this.dug) {
      world.layers.rail[i] &= ~RAIL_SUBWAY;
      world.railVersion++;
      world.grid.markDirty(i % world.grid.width, (i - (i % world.grid.width)) / world.grid.width);
    }
    this.dug = [];
    world.budget.money += this.cost;
    refundCharges(world, this.pcCharges, this.tx, this.ty);
  }
}
