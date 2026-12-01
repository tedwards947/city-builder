// Offer to bulldoze what a capstone replaces (TODO.md cc; owner, 2026-11-30). When a capstone goes up, the
// small buildings of the kind it stands in for are redundant: this finds them, adds up the upkeep they cost,
// and bulldozes them all as one undo step. Logic only; the yes/no is ui/CapstoneClearDialog.ts.

import type { World, BuildingEntity } from '../sim/World';
import type { CommandHistory } from './CommandHistory';
import { BulldozeCommand } from './BulldozeCommand';
import { BALANCE } from '../data/balance';
import { capstoneRow, capstoneWorking, isUtilityNeed, type CapstoneNeed } from '../sim/capstones';
import { buildingUpkeep } from '../sim/serviceValue';
import { pcQuote } from '../sim/politics';
import {
  BUILDING_FIRE, BUILDING_HOSPITAL, BUILDING_LARGE_POWER_PLANT, BUILDING_LARGE_SEWAGE_PLANT, BUILDING_LARGE_WATER_PLANT,
  BUILDING_POLICE, BUILDING_POWER_PLANT, BUILDING_SCHOOL, BUILDING_SEWAGE_PLANT, BUILDING_WATER_TOWER,
} from '../sim/constants';

/** The small kinds each capstone need makes redundant. */
export const REPLACED_KINDS: Record<CapstoneNeed, readonly number[]> = {
  police: [BUILDING_POLICE],
  fire: [BUILDING_FIRE],
  school: [BUILDING_SCHOOL],
  hospital: [BUILDING_HOSPITAL],
  power: [BUILDING_POWER_PLANT, BUILDING_LARGE_POWER_PLANT],
  water: [BUILDING_WATER_TOWER, BUILDING_LARGE_WATER_PLANT],
  sewage: [BUILDING_SEWAGE_PLANT, BUILDING_LARGE_SEWAGE_PLANT],
};

/** The standing small buildings the capstone `kind` replaces (none if `kind` is no capstone). */
export function replacedBuildings(world: World, kind: number): BuildingEntity[] {
  const row = capstoneRow(kind);
  if (!row) return [];
  const kinds = REPLACED_KINDS[row.need];
  return world.buildings.filter((b) => kinds.includes(b.kind));
}

/** What `buildings` cost to keep up, a day (their upkeep only: the capstone's own cost is not netted out). */
export function upkeepPerDay(buildings: readonly BuildingEntity[]): number {
  let perTick = 0;
  for (const b of buildings) perTick += buildingUpkeep(b.kind);
  return Math.round(perTick * BALANCE.ticksPerDay);
}

/**
 * Whether a capstone of `kind` standing in `world` can take over from the small buildings: one is at work
 * (a street reaches it, and the Waterworks has its water), and a utility capstone's output alone covers
 * what the city uses now. Otherwise bulldozing them would leave the city short.
 */
export function canTakeOver(world: World, kind: number): boolean {
  const row = capstoneRow(kind);
  if (!row) return false;
  const mine = world.buildings.filter((b) => b.kind === kind);
  if (mine.length === 0 || !mine.some((b) => capstoneWorking(world, b))) return false;
  if (isUtilityNeed(row.need)) {
    const s = world.stats;
    const demand = row.need === 'power' ? s.powerDemand : row.need === 'water' ? s.waterDemand : s.sewageDemand;
    if ((row.output ?? 0) < demand) return false;
  }
  return true;
}

export interface ClearResult {
  /** How many were bulldozed. */
  removed: number;
  /** How many there were to bulldoze. */
  total: number;
  /** Why the rest were left, if any were. */
  left: 'politicalCapital' | 'refused' | null;
}

/**
 * Bulldoze every building the capstone `kind` replaces, as one undo step on `history` (so one Ctrl+Z
 * brings them back). Each goes through the normal bulldoze, charging political capital by the closing
 * rule; one the city cannot pay for (it would take PC below 0) or that is refused stays standing.
 */
export function bulldozeReplaced(world: World, history: CommandHistory, kind: number): ClearResult {
  const list = canTakeOver(world, kind) ? replacedBuildings(world, kind) : [];
  const result: ClearResult = { removed: 0, total: list.length, left: null };
  if (list.length === 0) return result;
  history.beginBatch();
  for (const b of list) {
    const q = pcQuote(world, { type: 'bulldoze', tx: b.tx, ty: b.ty });
    if (world.budget.politicalCapital + q.reward - q.cost < 0) { result.left = 'politicalCapital'; continue; }
    const cmd = new BulldozeCommand(b.tx, b.ty);
    if (history.run(cmd)) result.removed++;
    else result.left = cmd.failReason === 'politicalCapital' ? 'politicalCapital' : (result.left ?? 'refused');
  }
  history.endBatch();
  return result;
}
