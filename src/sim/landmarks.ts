// Landmarks (LATE_GAME_DESIGN.md §1, owner 2026-12-09): unique buildings the player places, unlocked by the
// growth ladder's rungs. Each is residential, commercial or industrial, with a big capacity and a lift to the
// land value around it, and some ask something of the site or the city (water beside it, freeway access,
// a seaport, spare power, prime land, full services).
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
import { isSeaportKind, BUILDING_FREEWAY_RAMP, BUILDING_FREEWAY_END, isFreewayPieceKind } from './constants';
import { footprintTiles } from './buildingShapes';
import { hasReachedRung } from './growthLadder';
import { openFreeways, connectionTiles, connectionLocked } from './connections';

/** What a landmark's site or the city lacks, as a refusal reason (commands/Command.ts FailReason; strings ui.toast.* and ui.hud.*). */
export type LandmarkNeed = 'needsGamesMedal' | 'needsFreewayAccess' | 'needsFreewayJoined' | 'needsFreewayPointOpen' | 'needsHarbor' | 'needsPower' | 'needsPrimeLand' | 'needsServices';

const rows = (): Record<number, LandmarkRow> => BALANCE.landmarks.kinds;

/** The row of a landmark kind, or undefined for any other kind. */
export function landmarkRow(kind: number): LandmarkRow | undefined { return rows()[kind]; }

export function isLandmarkKind(kind: number): boolean { return rows()[kind] !== undefined; }

/** Every landmark kind, stubs too, lowest number first. */
export function landmarkKinds(): number[] { return Object.keys(rows()).map(Number).sort((a, b) => a - b); }

/** Whether landmark `kind` is one the player never places (its row's `given`): in no picker, never unlocked. */
export function landmarkGiven(kind: number): boolean { return rows()[kind]?.given === true; }

/** Whether landmark `kind` is in the game for every player (its row's `released`); the rest are ?debug=true only. UI only: the sim never asks. */
export function landmarkReleased(kind: number): boolean { return rows()[kind]?.released === true; }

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
  return row !== undefined && row.ready && !row.given && hasReachedRung(world, row.rung);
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

/** Residents at which the map's first freeway point opens (for the words of needsFreewayPointOpen). */
export function firstFreewayPointAt(): number { return Math.min(...BALANCE.connections.freeway.unlockAt); }

/**
 * What a refusal's words need: {n} the tiles of `freewayAccessWithin`, {residents} when the first freeway point
 * opens, {power} the spare power `sparePower` asks for.
 */
export function landmarkNeedParams(kind: number): { n: number; residents: string; power: string } {
  const needs = rows()[kind]?.needs;
  return { n: needs?.freewayAccessWithin ?? 0, residents: firstFreewayPointAt().toLocaleString('en-US'), power: (needs?.sparePower ?? 0).toLocaleString('en-US') };
}

/**
 * Freeway access (owner 2026-12-09, for the logistics hub: its trucks must be able to reach the outside on the
 * city's own freeway): `tiles` must be within `within` tiles (the larger of the two axis distances) of a freeway
 * ramp or a freeway end whose freeway leads to an OPEN freeway point at the map's edge. What is lacking, most
 * basic first, or null:
 *   needsFreewayPointOpen  no freeway point is unlocked yet (or the map has none);
 *   needsFreewayAccess     no ramp or end is that near;
 *   needsFreewayJoined     one is, but its freeway does not reach a point that is open and joined.
 * "Leads to" follows the freeway's deck and its pieces tile to tile (two freeways side by side count as one).
 */
export function freewayAccessLack(world: World, tiles: readonly number[], within: number): LandmarkNeed | null {
  if (!world.connections.some((c) => c.kind === 'freeway' && !connectionLocked(world, c))) return 'needsFreewayPointOpen';
  const { width, height } = world.grid;
  let x0 = width, y0 = height, x1 = -1, y1 = -1;
  for (const i of tiles) { const x = i % width, y = (i - x) / width; if (x < x0) x0 = x; if (x > x1) x1 = x; if (y < y0) y0 = y; if (y > y1) y1 = y; }
  const near: number[][] = [];
  for (const b of world.buildings) {
    if (b.kind !== BUILDING_FREEWAY_RAMP && b.kind !== BUILDING_FREEWAY_END) continue;
    const shape = footprintTiles(width, height, b.tx, b.ty, b.kind, b.rot ?? 0);
    if (!shape) continue;
    // Near enough: some tile of the piece within `within` of some tile of the footprint (its bounding box: landmarks are blocks).
    if (shape.some((i) => { const x = i % width, y = (i - x) / width; return Math.max(x < x0 ? x0 - x : x > x1 ? x - x1 : 0, y < y0 ? y0 - y : y > y1 ? y - y1 : 0) <= within; })) near.push(shape);
  }
  if (near.length === 0) return 'needsFreewayAccess';
  // The mouths of the points that are open and joined: where a freeway leaves the city.
  const goals = new Set<number>();
  for (const c of openFreeways(world)) for (const p of connectionTiles(world, c)) goals.add(p);
  if (goals.size === 0) return 'needsFreewayJoined';
  // From the near pieces, along freeway deck and freeway pieces, to a mouth.
  const { freeway, building } = world.layers;
  const on = (i: number): boolean => freeway[i] !== 0 || isFreewayPieceKind(building[i]);
  const seen = new Set<number>();
  const queue: number[] = [];
  for (const shape of near) for (const i of shape) if (!seen.has(i)) { seen.add(i); queue.push(i); }
  for (let q = 0; q < queue.length; q++) {
    const i = queue[q];
    if (goals.has(i)) return null;
    const x = i % width, y = (i - x) / width;
    for (const [dx, dy] of [[1, 0], [-1, 0], [0, 1], [0, -1]] as const) {
      const nx = x + dx, ny = y + dy;
      if (nx < 0 || ny < 0 || nx >= width || ny >= height) continue;
      const j = ny * width + nx;
      if (!seen.has(j) && on(j)) { seen.add(j); queue.push(j); }
    }
  }
  return 'needsFreewayJoined';
}

/**
 * Why the landmark `kind` cannot stand on `tiles` (its footprint) although the land may be free: the city has
 * as many as it may ('alreadyBuilt'), or the first thing the site or the city lacks. Null if nothing is wrong,
 * or for a kind that is not a landmark. (Water beside it is the ordinary needsWaterEdge rule.)
 */
export function landmarkRefusal(world: World, kind: number, tiles: readonly number[]): 'alreadyBuilt' | LandmarkNeed | null {
  const row = rows()[kind];
  if (!row) return null;
  if (row.given) return 'alreadyBuilt';   // never placed (PlaceBuildingCommand says 'locked' first)
  if (landmarkCount(world, kind) >= Math.max(1, row.max)) return 'alreadyBuilt';
  const needs = row.needs;
  if (!needs) return null;
  if (needs.harbor && !world.buildings.some((b) => isSeaportKind(b.kind))) return 'needsHarbor';
  if (needs.sparePower !== undefined && world.stats.powerSupply - world.stats.powerDemand < needs.sparePower) return 'needsPower';
  if (needs.freewayAccessWithin !== undefined) {
    const lacks = freewayAccessLack(world, tiles, needs.freewayAccessWithin);
    if (lacks) return lacks;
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
