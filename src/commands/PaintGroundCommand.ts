// The Ground brush (owner, 2026-12-15): paint the ground of the city's own land Grass, Scrub or Desert. Looks
// only: nothing in the simulation reads the ground (sim/countryside.ts), and farms work on any of it. It paints
// whole patches of the ground's grid (4 × 4 tiles), so the result is square to the map. One command a stroke:
// one undo puts it all back and gives the money back.

import { ownedTilesOf } from './owned';
import { Command } from './Command';
import type { World } from '../sim/World';
import { groundQuote, type PaintGround } from '../sim/countryside';

export class PaintGroundCommand extends Command {
  private readonly tiles: number[];
  private readonly ground: PaintGround;
  private before: { q: number; ground: number }[] = [];
  private cost = 0;

  constructor(tiles: readonly number[], ground: PaintGround) {
    super();
    this.tiles = [...tiles];
    this.ground = ground;
  }

  execute(world: World): boolean {
    const a = world.annex;
    if (!a) return false;                                   // no ground in a game with no land to buy
    const quote = groundQuote(world, ownedTilesOf(this, world, this.tiles), this.ground);
    if (quote.patches.length === 0) return false;
    if (!quote.affordable) { this.failReason = 'funds'; return false; }
    this.cost = quote.cost;
    world.budget.money -= this.cost;
    this.before = quote.patches.map((q) => ({ q, ground: a.ground[q] }));
    for (const q of quote.patches) a.ground[q] = this.ground;
    this.touch(world, quote.patches);
    return true;
  }

  undo(world: World): void {
    const a = world.annex;
    if (!a) return;
    for (const { q, ground } of this.before) a.ground[q] = ground;
    this.touch(world, this.before.map((b) => b.q));
    world.budget.money += this.cost;
    this.before = [];
    this.cost = 0;
  }

  /** The ground changed: what is drawn from it is keyed on annex.version; the chunks over those patches are drawn again. */
  private touch(world: World, patches: readonly number[]): void {
    const a = world.annex!;
    a.version++;
    for (const q of patches) {
      const x0 = (q % a.cols) * a.size, y0 = Math.floor(q / a.cols) * a.size;
      for (let y = y0; y < Math.min(world.grid.height, y0 + a.size); y++) for (let x = x0; x < Math.min(world.grid.width, x0 + a.size); x++) world.grid.markDirty(x, y);
    }
  }
}
