// Balance Lab: what happened during a run, from the sim's own events.

import type { World } from '../sim/World';
import type { Command } from '../commands/Command';
import type { CommandHistory } from '../commands/CommandHistory';
import { BALANCE } from '../data/balance';
import { pcCap } from '../sim/politics';

/**
 * One game day. `regen` is the regeneration the city got, which stops at the cap; `freeRegen` / `freeTicks` count only the
 * ticks the cap (or 0) did not stop it, ticks that started and ended below the cap, so `freeRegen ÷ freeTicks` is the
 * regeneration rate (it does not depend on how full PC is).
 */
export interface DaySample { day: number; pc: number; cap: number; pop: number; sat: number; money: number; regen: number; freeRegen: number; freeTicks: number; inc: number; exp: number }

export class Recorder {
  /** PC gained or lost per reason (pcChanged), plus passive regeneration as 'regen'. */
  readonly pcByReason: Record<string, number> = {};
  /** Player actions tried, and refused, per tag; refusals also per fail reason. */
  readonly tried: Record<string, number> = {};
  readonly refused: Record<string, Record<string, number>> = {};
  readonly requests = { opened: {} as Record<string, number>, met: {} as Record<string, number>, failed: {} as Record<string, number> };
  readonly days: DaySample[] = [];
  /** Each milestone payout ÷ the cap when it was paid. */
  readonly milestoneRatios: number[] = [];
  /** Requests the player answered with a building, and those of them later met. */
  readonly answered = new Set<number>();
  answeredMet = 0;
  /** utilities / trafficJam requests the player answered (plants, avenues): not part of answered, which pc.request.one grades. */
  readonly answeredOther = new Set<number>();
  /** Coverage requests the player skipped as clearly unmeetable (no free lot could serve half the asking homes), and how many of them then failed. */
  readonly skipped = new Set<number>();
  skippedFailed = 0;
  /** First day the city has at least one police, fire, school and hospital (null = not yet). */
  allServicesDay: number | null = null;
  /** Day the city hit game over for debt (engine's debt rule, #187; off while debtGraceDays is 0), or null. */
  gameOverDay: number | null = null;
  private regenToday = 0;
  private freeRegenToday = 0;
  private freeTicksToday = 0;
  /** PC and cap at the end of the last tick (null before the first). */
  private lastPc: number | null = null;
  private lastCap = 0;
  private readonly world: World;

  constructor(world: World) {
    this.world = world;
    world.events.on('pcChanged', p => {
      this.add(p.reason as string, p.delta as number);
      if (p.reason === 'milestone') this.milestoneRatios.push((p.delta as number) / pcCap(world));
    });
    world.events.on('requestMet', p => { if (this.answered.has(p.id as number)) this.answeredMet++; });
    world.events.on('gameOver', () => { this.gameOverDay ??= this.days.length; });
    world.events.on('requestFailed', p => { if (this.skipped.has(p.id as number)) this.skippedFailed++; });
    for (const ev of ['requestOpened', 'requestMet', 'requestFailed'] as const) {
      const into = ev === 'requestOpened' ? this.requests.opened : ev === 'requestMet' ? this.requests.met : this.requests.failed;
      world.events.on(ev, p => { const k = p.kind as string; into[k] = (into[k] ?? 0) + 1; });
    }
  }

  private add(reason: string, delta: number) { this.pcByReason[reason] = (this.pcByReason[reason] ?? 0) + delta; }

  /** Call after every tick: adds the tick's regeneration. */
  afterTick() {
    const regen = this.world.politics.regen;
    if (regen) { this.add('regen', regen); this.regenToday += regen; }
    // A free tick: PC below the cap before and after it, so a gain was not cut at the cap, and not drained to 0.
    const pc = this.world.budget.politicalCapital, cap = pcCap(this.world);
    if (this.lastPc !== null && this.lastPc < this.lastCap && pc < cap && (pc > 0 || regen > 0)) { this.freeRegenToday += regen; this.freeTicksToday++; }
    this.lastPc = pc; this.lastCap = cap;
    if (this.world.tick % BALANCE.ticksPerDay === 0) {
      const w = this.world;
      this.days.push({ day: w.tick / BALANCE.ticksPerDay, pc: w.budget.politicalCapital, cap: pcCap(w), pop: w.stats.population, sat: w.stats.satisfaction, money: w.budget.money, regen: this.regenToday, freeRegen: this.freeRegenToday, freeTicks: this.freeTicksToday, inc: w.budget.income * BALANCE.ticksPerDay, exp: w.budget.expenses * BALANCE.ticksPerDay });
      this.freeRegenToday = 0; this.freeTicksToday = 0;
      if (this.allServicesDay === null && [4, 5, 6, 7].every(k => w.buildings.some(b => b.kind === k))) this.allServicesDay = this.days.length;
      this.regenToday = 0;
    }
  }

  /** Run a command through the history, counting tries and refusals under `tag`. */
  run(history: CommandHistory, cmd: Command, tag: string): boolean {
    this.tried[tag] = (this.tried[tag] ?? 0) + 1;
    const ok = history.run(cmd);
    if (!ok) {
      const why = cmd.failReason ?? 'invalid';
      (this.refused[tag] ??= {})[why] = (this.refused[tag][why] ?? 0) + 1;
    }
    return ok;
  }

  refusedFor(reason: string, tags?: string[]): number {
    return Object.entries(this.refused).filter(([t]) => !tags || tags.includes(t)).reduce((n, [, r]) => n + (r[reason] ?? 0), 0);
  }
  triedTotal(tags?: string[]): number {
    return Object.entries(this.tried).filter(([t]) => !tags || tags.includes(t)).reduce((n, [, v]) => n + v, 0);
  }
}
