// A group of commands that undo/redo as one step (e.g. one drag-paint stroke).

import { Command, type UndoSeen } from './Command';
import type { World } from '../sim/World';

export class BatchCommand extends Command {
  private readonly commands: Command[];
  /** Which members succeeded in the latest execute(); null = all (a stroke holds only commands that ran). */
  private done: boolean[] | null = null;

  constructor(commands: Command[]) {
    super();
    this.commands = commands;
  }

  get size(): number { return this.commands.length; }
  get members(): readonly Command[] { return this.commands; }

  /**
   * Re-runs every member in order (used for redo). True if any succeeded. A member can fail this time (money
   * or political capital spent since the undo); `done` remembers which ran, so undo reverses only those.
   */
  execute(world: World): boolean {
    this.done = this.commands.map((cmd) => cmd.execute(world));
    return this.done.includes(true);
  }

  /** Asked in undo order with one shared `seen`, so the sum is what undoing the members one after another charges. */
  undoPcCost(world: World, seen: UndoSeen = { counted: new Set(), roadsGone: new Set() }): number {
    let sum = 0;
    for (let i = this.commands.length - 1; i >= 0; i--) if (this.ran(i)) sum += this.commands[i].undoPcCost(world, seen);
    return sum;
  }

  /** Undoes, in reverse order, the members that ran in the latest execute (a member that failed spent nothing: a refund would be free money). */
  undo(world: World): void {
    for (let i = this.commands.length - 1; i >= 0; i--) {
      if (this.ran(i)) this.commands[i].undo(world);
    }
  }

  private ran(i: number): boolean { return this.done === null || this.done[i]; }
}
