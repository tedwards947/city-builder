// Zone one tile as farmland (sim/farmland.ts; owner 2026-12-12: "players can zone farmland"). Free. The tile must
// be the city's, dry, clear and empty; it earns once its blob has a tile beside a road. Building over farmland
// later costs a little political capital (sim/politics.ts pcQuote, reason 'farmland').

import { Command } from './Command';
import type { World } from '../sim/World';
import { farmable } from '../sim/farmland';
import { reservedAgainst } from '../sim/connections';
import { refuseUnowned } from './owned';

export class ZoneFarmlandCommand extends Command {
  private readonly tx: number;
  private readonly ty: number;
  private done = false;

  constructor(tx: number, ty: number) {
    super();
    this.tx = tx;
    this.ty = ty;
  }

  execute(world: World): boolean {
    this.done = false;
    if (!world.grid.inBounds(this.tx, this.ty)) return false;
    const i = world.grid.idx(this.tx, this.ty);
    if (refuseUnowned(this, world, [i])) return false;
    if (world.farm?.[i] === 1 && farmable(world, i)) return false;   // already farmland
    if (!farmable(world, i) || reservedAgainst(world, i, null)) return false;
    (world.farm ??= new Uint8Array(world.grid.width * world.grid.height))[i] = 1;
    world.farmVersion++;
    world.grid.markDirty(this.tx, this.ty);
    this.done = true;
    return true;
  }

  undo(world: World): void {
    if (!this.done || !world.farm) return;
    world.farm[world.grid.idx(this.tx, this.ty)] = 0;
    world.farmVersion++;
    world.grid.markDirty(this.tx, this.ty);
    this.done = false;
  }
}
