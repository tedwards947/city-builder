import { freewayUnit } from '../sim/freeway';
import { refuseUnowned } from './owned';
import { Command } from './Command';
import type { World } from '../sim/World';
import { BALANCE } from '../data/balance';
import { freewayBuildCost, freewayShapeTiles, freewayRemovalTiles, freewayUnlocked, hasFreeway, swapFreewayLines, type FreewayShape } from '../sim/freeway';
import type { PcCharges } from '../sim/politics';
import { NO_PC_CHARGES, pcQuote, chargeQuote, refundCharges } from '../sim/politics';

// Lays one freeway unit (sim/freeway.ts): a straight pair or a 2×2 corner
// block, and joins it to the units next to it in the directions asked for.
// Costs BALANCE.freeway.costPerTile per tile (more over water), and political
// capital for the homes beside it (pcQuote's 'freeway' action, phase 4:
// sim/freewayNuisance.ts), refunded on undo like any charge.

export class BuildFreewayCommand extends Command {
  private readonly tx: number;
  private readonly ty: number;
  private readonly shape: FreewayShape;
  private readonly links: number;
  private readonly tryLinks: number;
  private done = false;
  private cost = 0;
  private trees: { i: number; veg: number }[] = [];
  // Tiles of a run it met with its lead on the other side, whose lead and partner were swapped to join it (sim/freeway.ts).
  private swapped: number[] = [];
  private pcCharges: PcCharges = NO_PC_CHARGES;

  /**
   * `links`: LINK_ bits (sim/rail.ts) of the directions in which the new unit
   * must join the unit already standing next to it. If any of those joins
   * cannot be made, nothing is laid. `tryLinks`: directions to join in if
   * they can be, and to leave alone if not. Refused with 'locked' until the
   * city has unlocked freeways (sim/freeway.ts freewayUnlocked).
   */
  constructor(tx: number, ty: number, shape: FreewayShape, links = 0, tryLinks = 0) {
    super();
    this.tx = tx;
    this.ty = ty;
    this.shape = shape;
    this.links = links;
    this.tryLinks = tryLinks;
  }

  execute(world: World): boolean {
    if (!freewayUnlocked(world)) { this.failReason = 'locked'; return false; }
    if (refuseUnowned(this, world, freewayShapeTiles(world, this.tx, this.ty, this.shape) ?? [])) return false;
    const cost = freewayBuildCost(world, this.tx, this.ty, this.shape);
    if (cost === null) return false;
    if (world.budget.money < cost) { this.failReason = 'funds'; return false; }
    const quote = pcQuote(world, { type: 'freeway', tx: this.tx, ty: this.ty, shape: this.shape });
    if (!quote.affordable) { this.failReason = 'politicalCapital'; return false; }
    const tiles = freewayShapeTiles(world, this.tx, this.ty, this.shape)!;
    this.trees = tiles.map((i) => ({ i, veg: world.layers.vegetation[i] }));
    if (!world.layFreeway(this.tx, this.ty, this.shape)) return false;
    this.swapped = [];
    for (let d = 1; d <= 8; d <<= 1) {
      if ((this.links & d) && !world.linkFreeway(tiles[0], d)) { this.takeBack(world); return false; }
    }
    // Joins that are welcome but not needed: a run that happens to meet another run's free end. It is joined
    // even if its lead is on the other side: that run's lines are swapped.
    for (let d = 1; d <= 8; d <<= 1) if (this.tryLinks & d) world.linkFreeway(tiles[0], d, this.swapped);
    this.done = true;
    this.cost = cost;
    world.budget.money -= cost;
    this.pcCharges = chargeQuote(world, quote, this.tx, this.ty);
    return true;
  }

  undo(world: World): void {
    if (!this.done) return;
    this.takeBack(world);
    world.budget.money += this.cost;
    refundCharges(world, this.pcCharges, this.tx, this.ty);
    this.pcCharges = NO_PC_CHARGES;
    this.done = false;
  }

  /** Remove what execute laid (the joins it made go with it) and put the trees back. */
  private takeBack(world: World): void {
    world.removeFreeway(this.tx, this.ty);
    if (this.swapped.length > 0) { swapFreewayLines(world, this.swapped); this.swapped = []; }
    for (const { i, veg } of this.trees) world.layers.vegetation[i] = veg;
    world.fieldVersion++;   // trees back: sim/farmland.ts
  }
}

/**
 * Takes down the freeway unit over one tile (the whole pair or corner block)
 * and leaves what is under it. Costs BALANCE.costs.bulldoze, with no funds
 * check (like the bulldozer). The plain bulldozer does this too, once nothing
 * is left on the ground under the tile (BulldozeCommand).
 */
export class RemoveFreewayCommand extends Command {
  private readonly tx: number;
  private readonly ty: number;
  private before: { i: number; word: number }[] | null = null;
  private cost = 0;

  constructor(tx: number, ty: number) {
    super();
    this.tx = tx;
    this.ty = ty;
  }

  execute(world: World): boolean {
    if (!world.grid.inBounds(this.tx, this.ty)) return false;
    const i = world.grid.idx(this.tx, this.ty);
    if (!hasFreeway(world, i)) return false;
    if (refuseUnowned(this, world, freewayUnit(world, i))) return false;
    // The unit, and the tiles joined to it, whose stored links change.
    const before = freewayRemovalTiles(world, i).map((t) => ({ i: t, word: world.layers.freeway[t] }));
    if (!world.removeFreeway(this.tx, this.ty)) return false;
    this.before = before;
    this.cost = BALANCE.costs.bulldoze;
    world.budget.money -= this.cost;
    return true;
  }

  undo(world: World): void {
    if (!this.before) return;
    const { width } = world.grid;
    for (const { i, word } of this.before) {
      world.layers.freeway[i] = word;
      world.grid.markDirty(i % width, (i - (i % width)) / width);
    }
    world.freewayVersion++;
    world.budget.money += this.cost;
    this.before = null;
  }
}
