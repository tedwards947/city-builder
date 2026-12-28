// What it would take to clear the site of a large building that does not fit: the buildings, roads and track to
// bulldoze, the water to fill in, and the homes that go, with what all of that costs in money and political
// capital. Reads the world and changes nothing: the tag by the building's ghost shows it (ui/pcPreview.ts).
//
// The order it prices is the one a careful player uses: the buildings, roads and track that block the site go
// first (each as the bulldozer would charge it), the water is filled in, and the building is then placed over
// the homes that are left (the engine's own quote for that, capped as one action). Another order can pay a
// little more or less (bulldozing the homes one by one is not capped together), so the tag says "about".

import type { World } from './World';
import { BALANCE } from '../data/balance';
import { BUILDING_NONE, RAIL_SURFACE, ROAD_NONE, TERRAIN_WATER, ZONE_R } from './constants';
import { buildingShape, footprintTiles, hasDocks } from './buildingShapes';
import { isAccessRoad } from './roadRules';
import { pcCap, pcQuote, tileDisruption, zonesCutOffByRoadLoss } from './politics';
import { reservedAgainst } from './connections';
import { heldForEvent } from './bigEvents';
import { ownedMask } from './annex';

const NONE: ReadonlySet<number> = new Set();

export interface SiteClearing {
  /** Bulldozing and filling in, in money (the building's own price is not in it). */
  money: number;
  /** Political capital for the removals and for the homes the building would stand on. */
  pc: number;
  /** Residents who lose their home: under the building, or cut off from their last road. */
  residents: number;
  /** Those homes, for marking. */
  homes: { tx: number; ty: number }[];
  /** Of the residents, those outside the site who lose their last road. */
  roadLost: number;
  /** Bulldozer actions needed. */
  removals: number;
  /** Water tiles to fill in. */
  water: number;
  /** Something on the site that cannot be removed: an outside connection's point, or a tile held for an event under way. */
  cannot: 'connection' | 'eventOn' | null;
  /** Political capital the city must hold to do all of it: every cost, with no reward taken off. */
  pcNeed: number;
  /** Whether the city has the political capital for the removals and then the building (see sitePcOk). */
  pcOk: boolean;
}

/** Whether a blocked site for `kind` is priced for clearing, and its refusal says to clear it first: buildings of 4×4 (16 tiles) and larger, without docks. */
export function pricesSiteClearing(kind: number): boolean {
  return buildingShape(kind).length >= 16 && !hasDocks(kind);
}

/**
 * The clearing a `kind` building needs before it can stand with its anchor at (tx, ty), or null when nothing on
 * its tiles needs removing (the site is free, off the map or the city's land ends inside it, or what stops the
 * building is something else). Not for buildings with docks.
 */
export function siteClearing(world: World, kind: number, tx: number, ty: number, rot = 0): SiteClearing | null {
  const { grid, layers: L } = world, W = grid.width;
  if (hasDocks(kind)) return null;
  const tiles = footprintTiles(W, grid.height, tx, ty, kind, rot);
  if (!tiles) return null;
  const owned = ownedMask(world);
  const site = new Set(tiles);
  const out: SiteClearing = { money: 0, pc: 0, residents: 0, homes: [], roadLost: 0, removals: 0, water: 0, cannot: null, pcNeed: 0, pcOk: true };
  const anchors = new Set<number>(), roads: number[] = [], stations = new Set<unknown>();
  let freeway = 0;
  for (const i of tiles) {
    if (owned && owned[i] === 0) return null;
    if (reservedAgainst(world, i, null)) out.cannot ??= 'connection';
    else if (world.bigEvent && heldForEvent(world, i)) out.cannot ??= 'eventOn';
    const station = world.overheadStationAt(i);
    if (station) stations.add(station);
    // A station's platform stays as plain track when the station goes: one more pass for that tile.
    if (L.building[i] !== BUILDING_NONE) { anchors.add(world.buildingAnchorAt(i)); if ((L.rail[i] & RAIL_SURFACE) !== 0) out.removals++; }
    else if (L.roadClass[i] !== ROAD_NONE || (L.rail[i] & RAIL_SURFACE) !== 0) { roads.push(i); out.removals++; }
    if (L.freeway[i] !== 0) freeway++;
    if (L.terrain[i] === TERRAIN_WATER) out.water++;
  }
  // A freeway comes off a pair of tiles at a time, an elevated station before the track it stands on.
  out.removals += anchors.size + stations.size + Math.ceil(freeway / 2);
  if (out.removals === 0 && out.water === 0 && out.cannot === null) return null;
  out.money = out.removals * BALANCE.costs.bulldoze + out.water * BALANCE.costs.water;

  // The buildings: each as the bulldozer quotes it (closing a service is what costs).
  let need = 0;
  for (const a of anchors) {
    const q = pcQuote(world, { type: 'bulldoze', tx: a % W, ty: (a - (a % W)) / W });
    out.pc += q.cost - q.reward; need += q.cost;
  }
  // The roads, in the order of the site's tiles: a home is cut off by the tile that takes the last street or avenue
  // beside it, and no one bulldoze costs more than the cap on a single action (politics.ts capActionCost).
  const access = roads.filter((i) => isAccessRoad(L.roadClass[i]));
  const most = BALANCE.politicalCapital.maxActionShare > 0 ? BALANCE.politicalCapital.maxActionShare * pcCap(world) : Infinity;
  const gone = new Set<number>(), lost = new Set<number>();
  for (const i of access) {
    let cost = 0;
    for (const z of zonesCutOffByRoadLoss(world, i % W, (i - (i % W)) / W, gone)) {
      const zi = grid.idx(z.tx, z.ty);
      if (lost.has(zi) || L.zone[zi] !== ZONE_R) continue;
      lost.add(zi);
      const d = tileDisruption(world, z.tx, z.ty);
      if (d.displacedPopulation <= 0) continue;
      cost += d.pcCost; out.residents += d.displacedPopulation;
      if (!site.has(zi)) out.roadLost += d.displacedPopulation;
      out.homes.push(z);
    }
    gone.add(i);
    out.pc += Math.min(cost, most); need += Math.min(cost, most);
  }
  // The homes on the site: displaced when the building is placed, as the engine would quote it on the cleared site.
  // A home on the site that lost its road above is charged here a second time, as the game does while it still
  // stands (it empties some days after the road goes): the price of clearing and building straight away.
  const placed = pcQuote(world, { type: 'building', tx, ty, kind, rot, whenCleared: NONE });
  for (const p of placed.parts) {
    if (p.reason !== 'displacement' || !(p.amount < 0)) continue;
    out.pc -= p.amount;
    if (lost.has(grid.idx(p.tx, p.ty))) continue;
    out.residents += tileDisruption(world, p.tx, p.ty).displacedPopulation;
    out.homes.push({ tx: p.tx, ty: p.ty });
  }
  out.pcNeed = need + placed.cost;
  out.pcOk = sitePcOk(world, out);
  return out;
}

/** Whether the city has the political capital for a quoted clearing now: the quote may be a little old, the balance is read fresh. */
export function sitePcOk(world: World, q: SiteClearing): boolean {
  const have = world.budget.politicalCapital;
  return q.pcNeed <= 0 || (have >= 0 && have >= q.pcNeed);
}
