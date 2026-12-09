// Landmarks (LATE_GAME_DESIGN.md §1, owner 2026-12-09): unique buildings the player places, unlocked by the
// growth ladder's rungs. Each is residential, commercial or industrial, with a big capacity and a lift to the
// land value around it, and some ask something of the site or the city (water beside it, an open freeway
// point nearby, a seaport, spare power, prime land, full services).
//
// They are DATA: one row a kind in BALANCE.landmarks.kinds (the row's fields are explained there), with the
// price and upkeep in BALANCE.buildings like every building. To add one: a row, a BALANCE.buildings entry, a
// `buildings.<id>` string, and (when it has art) its picture; nothing here changes. A row with `ready: false`
// is a stub: listed, never unlocked.
//
// What is here: the lookups, the unlock (hasReachedRung), and what a site or the city lacks (landmarkRefusal,
// read by World.checkPlacement). The shapes and placement rules are registered in sim/buildingShapes.ts, the
// land value lift is added with the leisure buildings' (sim/leisure.ts), and what a landmark's capacity does
// (residents, jobs, shoppers) is in sim/landmarkCapacity.ts.

import type { World } from './World';
import { BALANCE, type LandmarkRow } from '../data/balance';
import { BUILDING_SEAPORT } from './constants';
import { hasReachedRung } from './growthLadder';
import { openFreeways, connectionTiles } from './connections';

/** What a landmark's site or the city lacks, as a refusal reason (commands/Command.ts FailReason; strings ui.toast.* and ui.hud.*). */
export type LandmarkNeed = 'needsFreewayPoint' | 'needsHarbor' | 'needsPower' | 'needsPrimeLand' | 'needsServices';

const rows = (): Record<number, LandmarkRow> => BALANCE.landmarks.kinds;

/** The row of a landmark kind, or undefined for any other kind. */
export function landmarkRow(kind: number): LandmarkRow | undefined { return rows()[kind]; }

export function isLandmarkKind(kind: number): boolean { return rows()[kind] !== undefined; }

/** Every landmark kind, stubs too, lowest number first. */
export function landmarkKinds(): number[] { return Object.keys(rows()).map(Number).sort((a, b) => a - b); }

/** The tool that places landmark `kind` (input/InputController.ts Tool): 'landmark39'. The Landmarks picker selects it. */
export function landmarkTool(kind: number): `landmark${number}` { return `landmark${kind}`; }

/** The landmark kind a tool places, or undefined for any other tool. */
export function landmarkToolKind(tool: string): number | undefined {
  const m = /^landmark(\d+)$/.exec(tool);
  if (!m) return undefined;
  const kind = Number(m[1]);
  return isLandmarkKind(kind) ? kind : undefined;
}

/** Residents the city must have had before the landmark `kind` unlocks: its rung's population (0 for an unknown rung or kind). */
export function landmarkUnlockPopulation(kind: number): number {
  const row = rows()[kind];
  return row ? BALANCE.growthLadder.rungs.find((r) => r.id === row.rung)?.population ?? 0 : 0;
}

/** Whether the city may build the landmark `kind`: it is ready (not a stub) and the city has reached its rung. */
export function landmarkUnlocked(world: World, kind: number): boolean {
  const row = rows()[kind];
  return row !== undefined && row.ready && hasReachedRung(world, row.rung);
}

/** How many of landmark `kind` stand in the city. */
export function landmarkCount(world: World, kind: number): number {
  let n = 0;
  for (const b of world.buildings) if (b.kind === kind) n++;
  return n;
}

/** The lift a landmark gives the land value around it, or undefined for any other kind (read with the leisure buildings': sim/leisure.ts). */
export function landmarkLandValue(kind: number): { bonus: number; radius: number } | undefined { return rows()[kind]?.landValue; }

/** The furthest any landmark's land value lift reaches, in tiles. */
export function landmarkLandValueReach(): number {
  let reach = 0;
  for (const k in rows()) { const lv = rows()[k].landValue; if (lv.bonus !== 0 && lv.radius > reach) reach = lv.radius; }
  return Math.ceil(reach);
}

/** Political capital it costs to build the landmark `kind` (0 for any other kind). */
export function landmarkPcCost(kind: number): number { return Math.max(0, rows()[kind]?.pcCost ?? 0); }

/**
 * Why the landmark `kind` cannot stand on `tiles` (its footprint) although the land may be free: the city has
 * as many as it may ('alreadyBuilt'), or the first thing the site or the city lacks. Null if nothing is wrong,
 * or for a kind that is not a landmark. (Water beside it is the ordinary needsWaterEdge rule.)
 */
export function landmarkRefusal(world: World, kind: number, tiles: readonly number[]): 'alreadyBuilt' | LandmarkNeed | null {
  const row = rows()[kind];
  if (!row) return null;
  if (landmarkCount(world, kind) >= Math.max(1, row.max)) return 'alreadyBuilt';
  const needs = row.needs;
  if (!needs) return null;
  const { width } = world.grid;
  if (needs.harbor && !world.buildings.some((b) => b.kind === BUILDING_SEAPORT)) return 'needsHarbor';
  if (needs.sparePower !== undefined && world.stats.powerSupply - world.stats.powerDemand < needs.sparePower) return 'needsPower';
  if (needs.freewayPointWithin !== undefined) {
    let near = false;
    for (const c of openFreeways(world)) {
      for (const p of connectionTiles(world, c)) {
        const px = p % width, py = (p - px) / width;
        for (const i of tiles) {
          const x = i % width, y = (i - x) / width;
          if (Math.max(Math.abs(x - px), Math.abs(y - py)) <= needs.freewayPointWithin) { near = true; break; }
        }
        if (near) break;
      }
      if (near) break;
    }
    if (!near) return 'needsFreewayPoint';
  }
  if (needs.landValue !== undefined) {
    let sum = 0;
    for (const i of tiles) sum += world.layers.landValue[i];
    if (tiles.length === 0 || sum / tiles.length < needs.landValue) return 'needsPrimeLand';
  }
  if (needs.services) {
    const L = world.layers;
    for (const layer of [L.power, L.water, L.sewage, L.police, L.fireStation, L.school, L.hospital]) {
      if (!tiles.some((i) => layer[i] !== 0)) return 'needsServices';
    }
  }
  return null;
}
