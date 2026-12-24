// The tutorial's steps (TUTORIAL_DESIGN.md). Each is met by the STATE of the
// city (or of the UI), never by one exact click, so any way of getting there
// counts and a step the player has already met is passed at once. `done` is
// cheap enough to ask a few times a second and changes nothing.
//
// The numbers are in PRACTICE. The spots a step points at come from the map: the
// end of the highway stub, and a Focus marker labelled "power" (placed with
// ?debug=true; a map without it simply shows no spot).
//
// No step ever needs something knocked down: a short new street always makes room.

import { isAccessRoad } from '../sim/roadRules';
import type { World } from '../sim/World';
import {
  ROAD_NONE, ROAD_HIGHWAY, ZONE_R, ZONE_C, ZONE_I, TERRAIN_WATER, BUILDING_NONE,
  BUILDING_FIRE,
  BUILDING_POWER_PLANT, BUILDING_WATER_TOWER, BUILDING_SEWAGE_PLANT,
} from '../sim/constants';
import { coveredBy, shapeTouchesAccessRoad, touchesAccessRoad } from '../sim/serviceValue';
import { footprintTiles } from '../sim/buildingShapes';
import { lightDrillFire, putOutFires } from '../sim/systems/FireSystem';
import type { TutorialProgress, TutorialStep, TutorialTarget, TutorialUi } from './types';

/**
 * Street and avenue tiles that can be reached by road from a highway. On a
 * map with no highway at all, every street and avenue tile counts. (Worked
 * out here, not read from the sim's road networks, so it is right while the
 * game is paused.)
 */
export function roadTilesOffHighway(world: World): number {
  const { width, height } = world.grid;
  const road = world.layers.roadClass;
  const { roads, roadCount } = world.index;
  const queue: number[] = [];
  let streets = 0;
  for (let k = 0; k < roadCount; k++) {
    const i = roads[k];
    // Highways specifically: the tutorial map's highway from its connection.
    if (road[i] === ROAD_HIGHWAY) queue.push(i);
    else if (isAccessRoad(road[i])) streets++;
  }
  if (queue.length === 0) return streets;
  const seen = new Set<number>(queue);
  let reached = 0;
  for (let head = 0; head < queue.length; head++) {
    const i = queue[head];
    const x = i % width, y = (i - x) / width;
    const visit = (j: number): void => {
      if (road[j] === ROAD_NONE || seen.has(j)) return;
      seen.add(j);
      queue.push(j);
      if (road[j] !== ROAD_HIGHWAY) reached++;
    };
    if (x > 0) visit(i - 1);
    if (x < width - 1) visit(i + 1);
    if (y > 0) visit(i - width);
    if (y < height - 1) visit(i + width);
  }
  return reached;
}

/** Tiles of `zone` on the map; with `where`, only those it accepts. */
function countZone(world: World, zone: number, where?: (i: number, x: number, y: number) => boolean): number {
  const z = world.layers.zone;
  const { width } = world.grid;
  const { zoned, zonedCount } = world.index;
  let n = 0;
  for (let k = 0; k < zonedCount; k++) {
    const i = zoned[k];
    if (z[i] !== zone) continue;
    if (!where) { n++; continue; }
    const x = i % width;
    if (where(i, x, (i - x) / width)) n++;
  }
  return n;
}

/** Home tiles zoned beside a street or avenue; with `layers`, only those every one of the layers covers. */
export function homesBesideRoad(world: World, ...layers: Uint8Array[]): number {
  return countZone(world, ZONE_R, (i, x, y) => touchesAccessRoad(world, x, y) && layers.every((l) => l[i] !== 0));
}

/**
 * The first Focus marker labelled `label` (any case), as a one-tile area. If the player has built on that
 * tile (the street they carried on from step 4 often runs right over it), the nearest free tile beside a
 * street, within a few tiles, instead; the marker's own tile if there is none.
 */
function markerArea(world: World, label: string): TutorialTarget | null {
  const m = world.markers.find((k) => k.label?.trim().toLowerCase() === label);
  if (!m) return null;
  const { grid, layers } = world;
  const free = (x: number, y: number): boolean => {
    if (!grid.inBounds(x, y)) return false;
    const i = grid.idx(x, y);
    return layers.terrain[i] !== TERRAIN_WATER && layers.building[i] === BUILDING_NONE && layers.roadClass[i] === ROAD_NONE && layers.zone[i] === 0;
  };
  let at: [number, number] = [m.x, m.y];
  if (!free(m.x, m.y)) {
    let best = Infinity;
    for (let dy = -6; dy <= 6; dy++) for (let dx = -6; dx <= 6; dx++) {
      const x = m.x + dx, y = m.y + dy, d = dx * dx + dy * dy;
      if (d >= best || !free(x, y) || !touchesAccessRoad(world, x, y)) continue;
      best = d; at = [x, y];
    }
  }
  return { area: { x: at[0], y: at[1], w: 1, h: 1 } };
}

/**
 * Where the first street could go: straight on from the end of the highway
 * stub, over open land. Null if the map has no stub end, or no room there.
 */
export function streetPath(world: World): TutorialTarget | null {
  const { width, height } = world.grid;
  const { roadClass: road, terrain, building, zone } = world.layers;
  const { roads, roadCount } = world.index;
  const DIRS = [[1, 0], [-1, 0], [0, 1], [0, -1]] as const;
  const free = (x: number, y: number): boolean => {
    if (x < 0 || y < 0 || x >= width || y >= height) return false;
    const i = y * width + x;
    return terrain[i] !== TERRAIN_WATER && building[i] === BUILDING_NONE && road[i] === ROAD_NONE && zone[i] === 0;
  };
  let best: [number, number][] | null = null;
  for (let k = 0; k < roadCount; k++) {
    const i = roads[k];
    if (road[i] !== ROAD_HIGHWAY) continue;
    const x = i % width, y = (i - x) / width;
    // The end of a stub: exactly one highway neighbour; the street carries straight on, away from it.
    const next = DIRS.filter(([dx, dy]) => {
      const nx = x + dx, ny = y + dy;
      return nx >= 0 && ny >= 0 && nx < width && ny < height && road[ny * width + nx] === ROAD_HIGHWAY;
    });
    if (next.length !== 1) continue;
    const [dx, dy] = [-next[0][0], -next[0][1]];
    const path: [number, number][] = [];
    for (let s = 1; s <= PRACTICE.streetTiles && free(x + dx * s, y + dy * s); s++) path.push([x + dx * s, y + dy * s]);
    if (!best || path.length > best.length) best = path;
  }
  return best && best.length > 0 ? { path: best } : null;
}

/**
 * The small grid the first card asks for: the first street carried on from the highway's end, with three side
 * streets off one side of it joined by a street parallel to it. Two blocks, with road frontage to spare for the
 * lots, plants, shops, industry and fire station of the later cards. Only the tiles still to draw are returned.
 */
export function streetGrid(world: World): TutorialTarget | null {
  const { width, height } = world.grid;
  const { roadClass: road, terrain, building } = world.layers;
  const { roads, roadCount } = world.index;
  const land = (x: number, y: number): boolean => x >= 0 && y >= 0 && x < width && y < height && terrain[y * width + x] !== TERRAIN_WATER;
  for (let k = 0; k < roadCount; k++) {
    const i = roads[k];
    if (road[i] !== ROAD_HIGHWAY) continue;
    const x = i % width, y = (i - x) / width;
    const next = ([[1, 0], [-1, 0], [0, 1], [0, -1]] as const).filter(([ax, ay]) => {
      const nx = x + ax, ny = y + ay;
      return nx >= 0 && ny >= 0 && nx < width && ny < height && road[ny * width + nx] === ROAD_HIGHWAY;
    });
    if (next.length !== 1) continue;
    const dx = -next[0][0], dy = -next[0][1];
    if (!land(x + dx, y + dy)) continue;   // the end at the edge of the map
    const { main, rungs, depth } = PRACTICE.grid;
    const shape = (side: number): [number, number][] => {
      const px = -dy * side, py = dx * side, out: [number, number][] = [];
      const at = (s: number, d: number): void => { out.push([x + dx * s + px * d, y + dy * s + py * d]); };
      for (let s = 1; s <= main; s++) at(s, 0);
      for (const s of rungs) for (let d = 1; d <= depth; d++) at(s, d);
      for (let s = rungs[0] + 1; s < rungs[rungs.length - 1]; s++) if (!rungs.includes(s)) at(s, depth);
      return out;
    };
    // The side with more land to build on.
    const a = shape(1), b = shape(-1);
    const tiles = b.filter(([tx, ty]) => land(tx, ty)).length > a.filter(([tx, ty]) => land(tx, ty)).length ? b : a;
    const todo = tiles.filter(([tx, ty]) => land(tx, ty) && road[ty * width + tx] === ROAD_NONE && building[ty * width + tx] === BUILDING_NONE);
    return todo.length > 0 ? { path: todo } : null;
  }
  return null;
}

/**
 * A step with counted goals: it is done once every count has reached its
 * target, and the card shows the counts (each `n` is capped at its target).
 */
function counted(step: Omit<TutorialStep, 'done' | 'progress'>, goals: (world: World) => TutorialProgress[]): TutorialStep {
  return {
    ...step,
    progress: (w) => goals(w).map((g) => ({ ...g, n: Math.min(g.n, g.of) })),
    done: (w) => goals(w).every((g) => g.n >= g.of),
  };
}

/** A fresh record of what the player has done in the UI: nothing yet. */
export function newTutorialUi(): TutorialUi {
  return { panned: false, zoomed: false, inspectedHome: false, cardClosed: false, acked: new Set(), toolPicked: false, paused: false, budgetOpened: false };
}

/**
 * The step to show from `from` on: the first one not yet met (steps already
 * met are passed straight away). The last step is never passed here: it ends
 * when its card is closed. Returns the list's length once that is done.
 */
export function nextStep(world: World, ui: TutorialUi, from: number): number {
  const steps = stepsOf(world);
  let k = Math.max(0, from);
  while (k < steps.length && steps[k].done(world, ui)) k++;
  return k;
}

// ── The practice town (TUTORIAL_DESIGN.md, 2026-12-24) ───────────────────────
// Ten cards and an ending, built round two failures on purpose: zoned lots
// that stay empty until they have power and water, and one fire that does no
// harm (sim/systems/FireSystem.ts). It is the step list of a city whose
// `tutorial.v` is 2, which the Tutorial button starts (tutorial/rules.ts).

export const PRACTICE = {
  streetTiles: 10,
  /** Residential tiles beside a road; the same number must then have power, water and sewage. */
  lotTiles: 12,
  /** Measured on the practice map: twelve lots alone hold 28 residents by day 8 and 36 by day 10, but 50 only after day 30 (two minutes at 1×). */
  population: 30,
  shopTiles: 8,
  industryTiles: 8,
  /** Industry this near a home (in tiles, city-block distance) brings the pollution line. */
  /** The first card's goal: street tiles joined to the highway, a little short of the whole grid. */
  gridTiles: 30,
  /** The grid the first card shows (streetGrid): the main street's length, where the side streets leave it, and how far they run. */
  grid: { main: 12, rungs: [4, 8, 12], depth: 5 },
  tooClose: 4,
  /** A free tile beside a road within this many tiles of the fire is room for a station. */
  stationRoom: 6,
};

/** Street and avenue tiles on the map, joined to the highway or not. */
function accessRoadTiles(world: World): number {
  const road = world.layers.roadClass;
  const { roads, roadCount } = world.index;
  let n = 0;
  for (let k = 0; k < roadCount; k++) if (isAccessRoad(road[roads[k]])) n++;
  return n;
}

/** The notes for utility buildings that touch no street or avenue: they supply nothing. */
function offRoadNotes(world: World): string[] {
  const kinds: [number, string][] = [[BUILDING_POWER_PLANT, 'offRoadPower'], [BUILDING_WATER_TOWER, 'offRoadWater'], [BUILDING_SEWAGE_PLANT, 'offRoadSewage']];
  return kinds.filter(([kind]) => world.buildings.some((b) => b.kind === kind && !touchesAccessRoad(world, b.tx, b.ty))).map(([, key]) => key);
}

const PLANT_KINDS = [BUILDING_POWER_PLANT, BUILDING_WATER_TOWER, BUILDING_SEWAGE_PLANT];

/**
 * Whether a plant the town still lacks has nowhere to go: no free, unzoned site that touches a street or avenue.
 * (A player who zoned both sides of the whole street has left none, and must draw more street first.)
 */
export function noRoomForPlants(world: World): boolean {
  const { grid, layers } = world;
  return PLANT_KINDS.some((kind) => {
    if (world.buildings.some((b) => b.kind === kind)) return false;
    for (let y = 0; y < grid.height; y++) for (let x = 0; x < grid.width; x++) {
      if (!world.canPlaceBuilding(x, y, kind)) continue;
      const tiles = footprintTiles(grid.width, grid.height, x, y, kind) ?? [];
      if (tiles.length > 0 && tiles.every((i) => layers.zone[i] === 0 && layers.roadClass[i] === ROAD_NONE) && shapeTouchesAccessRoad(world, tiles)) return false;
    }
    return true;
  });
}

/** Whether some Industrial tile is within PRACTICE.tooClose tiles of a Residential one. */
export function industryNearHomes(world: World): boolean {
  const z = world.layers.zone;
  const { width, height } = world.grid;
  const { zoned, zonedCount } = world.index;
  const r = PRACTICE.tooClose;
  for (let k = 0; k < zonedCount; k++) {
    const i = zoned[k];
    if (z[i] !== ZONE_I) continue;
    const x = i % width, y = (i - x) / width;
    for (let dy = -r; dy <= r; dy++) for (let dx = Math.abs(dy) - r; dx <= r - Math.abs(dy); dx++) {
      const nx = x + dx, ny = y + dy;
      if (nx >= 0 && ny >= 0 && nx < width && ny < height && z[ny * width + nx] === ZONE_R) return true;
    }
  }
  return false;
}

/** The grown lot the drill sets alight: industry if any has grown, else a shop, else a home; the first on the map. -1 if nothing has grown. */
export function drillTile(world: World): number {
  const { zone, devLevel } = world.layers;
  const { zoned, zonedCount } = world.index;
  let best = -1, rank = 0;
  for (let k = 0; k < zonedCount; k++) {
    const i = zoned[k];
    if (devLevel[i] === 0) continue;
    const r = zone[i] === ZONE_I ? 3 : zone[i] === ZONE_C ? 2 : zone[i] === ZONE_R ? 1 : 0;
    if (r > rank || (r === rank && r > 0 && i < best)) { rank = r; best = i; }
  }
  return best;
}

/** Whether a fire station reaches some grown lot. Read from the buildings, so it is right while the game is paused. */
function stationCoversTown(world: World): boolean {
  const covered = coveredBy(world, BUILDING_FIRE);
  if (covered.size === 0) return false;
  const { zone, devLevel } = world.layers;
  for (const i of covered.keys()) if (zone[i] !== 0 && devLevel[i] > 0) return true;
  return false;
}

/** The fire step: a station covers the burning building; with no drill fire, any station touching a road. */
function fireDone(world: World): boolean {
  const at = world.tutorial?.fire;
  if (at !== undefined) return coveredBy(world, BUILDING_FIRE).has(at);
  return world.buildings.some((b) => b.kind === BUILDING_FIRE && touchesAccessRoad(world, b.tx, b.ty));
}

/** Start the drill, or after a load take it up again: one grown lot burns. Nothing if the town has nothing grown. */
function startDrill(world: World): void {
  const state = world.tutorial;
  if (!state || (state.fire !== undefined ? fireDone(world) : stationCoversTown(world))) return;
  let at = state.fire ?? -1;
  if (at < 0 || world.layers.devLevel[at] === 0) at = drillTile(world);
  if (at < 0) { delete state.fire; return; }
  state.fire = at;
  state.drilled = true;
  if (world.layers.fire[at] === 0) lightDrillFire(world, at);
}

/** The drill is over (a station covers the fire, or the step was skipped): every fire is out. */
export function endDrill(world: World): void {
  if (world.tutorial) delete world.tutorial.fire;
  putOutFires(world);
}

/** Whether a free tile beside a street or avenue lies near the fire: room for a station without a new street. */
function roomForStation(world: World, at: number): boolean {
  const { grid, layers } = world;
  const x0 = at % grid.width, y0 = (at - x0) / grid.width, r = PRACTICE.stationRoom;
  for (let dy = -r; dy <= r; dy++) for (let dx = -r; dx <= r; dx++) {
    const x = x0 + dx, y = y0 + dy;
    if (!grid.inBounds(x, y)) continue;
    const i = grid.idx(x, y);
    if (layers.terrain[i] !== TERRAIN_WATER && layers.building[i] === BUILDING_NONE && layers.roadClass[i] === ROAD_NONE && layers.zone[i] === 0 && touchesAccessRoad(world, x, y)) return true;
  }
  return false;
}

export const PRACTICE_STEPS: readonly TutorialStep[] = [
  { id: 'look', bright: ['view'], done: (_w, ui) => ui.panned || ui.zoomed || ui.toolPicked },
  {
    ...counted({ id: 'start', bright: ['street'], target: streetGrid,
      // Undo pulses too once there is something to take back.
      point: (w) => (accessRoadTiles(w) > 0 ? ['street', 'undo'] : ['street']) },
      (w) => [{ key: 'streets', n: roadTilesOffHighway(w), of: PRACTICE.gridTiles }]),
    notes: (w) => (accessRoadTiles(w) > 0 && roadTilesOffHighway(w) === 0 ? ['joinHighway', 'undo'] : ['undo']),
  },
  {
    ...counted({ id: 'zone', point: ['res'], bright: ['res'] },
      (w) => [{ key: 'lots', n: homesBesideRoad(w), of: PRACTICE.lotTiles }]),
    notes: (w) => (countZone(w, ZONE_R) > homesBesideRoad(w) ? ['besideRoad'] : []),
  },
  {
    // The first failure, on purpose: nothing is built. Passed at once for a player who built the plants first.
    id: 'why', point: ['inspect'], bright: ['inspect'],
    done: (w, ui) => ui.inspectedHome || homesBesideRoad(w, w.layers.power, w.layers.water) > 0,
  },
  {
    // A street with lots along all of it has no room for a plant: say so, and point at Street as well.
    ...counted({ id: 'utilities', point: (w) => (noRoomForPlants(w) ? ['street', 'plant', 'water', 'sewage'] : ['plant', 'water', 'sewage']), bright: ['plant', 'water', 'sewage'], target: (w) => markerArea(w, 'power') }, (w) => [
      { key: 'powered', n: homesBesideRoad(w, w.layers.power), of: PRACTICE.lotTiles },
      { key: 'watered', n: homesBesideRoad(w, w.layers.water), of: PRACTICE.lotTiles },
      { key: 'sewered', n: homesBesideRoad(w, w.layers.sewage), of: PRACTICE.lotTiles },
    ]),
    notes: (w) => (noRoomForPlants(w) ? ['roomForPlants', ...offRoadNotes(w)] : offRoadNotes(w)),
  },
  {
    ...counted({ id: 'move', point: ['speed'] },
      (w) => [{ key: 'residents', n: w.stats.population, of: PRACTICE.population }]),
    notes: (_w, ui) => (ui?.paused ? ['pressPlay'] : []),
  },
  {
    ...counted({ id: 'work', point: ['demand', 'com', 'ind'], bright: ['com', 'ind'] }, (w) => [
      { key: 'shops', n: countZone(w, ZONE_C), of: PRACTICE.shopTiles },
      { key: 'industry', n: countZone(w, ZONE_I), of: PRACTICE.industryTiles },
    ]),
    notes: (w) => (industryNearHomes(w) ? ['tooClose'] : []),
  },
  {
    // The second failure, on purpose. A station built earlier passes it at once and no fire is started.
    id: 'fire', point: ['fireStation'], bright: ['fireStation'],
    enter: startDrill,
    copy: (w) => (w.tutorial?.fire !== undefined ? 'fire' : 'fireNone'),
    target: (w) => {
      const at = w.tutorial?.fire;
      return at === undefined ? null : { area: { x: at % w.grid.width, y: (at / w.grid.width) | 0, w: 1, h: 1 } };
    },
    notes: (w) => (w.tutorial?.fire !== undefined && !roomForStation(w, w.tutorial.fire) ? ['roomForStation'] : []),
    done: fireDone,
  },
  {
    id: 'cover', next: true, bright: ['fireMap'], enter: endDrill,
    // No fire was lit (the step was skipped with nothing grown, or a station stood already): nothing went out.
    copy: (w) => (w.tutorial?.drilled ? 'cover' : 'coverNone'),
    done: (_w, ui) => ui.acked.has('cover'),
  },
  { id: 'money', next: true, point: ['money'], done: (_w, ui) => ui.acked.has('money') },
  // Where the money comes from and goes: the player opens the Budget pane (owner 2026-12-24).
  { id: 'budget', point: ['econ'], bright: ['econ'], done: (_w, ui) => ui.budgetOpened },
  { id: 'end', end: true, done: (_w, ui) => ui.cardClosed },
];

/** The step list `world` uses: there is one, the practice town's. */
export function stepsOf(_world: World): readonly TutorialStep[] {
  return PRACTICE_STEPS;
}

/** The index of the last card ("Skip tutorial" goes there). */
export function endIndex(world: World): number {
  return stepsOf(world).length - 1;
}

/**
 * The toolbar items to show bright in the practice town: those the cards so far have introduced. Every other
 * toolbar item is dimmed (and still works). Null = no dimming: a real city, and the practice
 * town once its last card is closed.
 */
export function brightKeys(world: World): Set<string> | null {
  const state = world.tutorial;
  if (state?.v !== 2 || state.step >= PRACTICE_STEPS.length) return null;
  const keys = new Set<string>();
  for (let k = 0; k <= state.step; k++) for (const key of PRACTICE_STEPS[k].bright ?? []) keys.add(key);
  return keys;
}

/**
 * The first real city's checklist (TUTORIAL_DESIGN.md): the same shape, shown all at once, each line ticked by
 * the state of the city in any order. Copy: ui.tutorial.check.<id>.
 */
export const FIRST_CITY_STEPS: readonly TutorialStep[] = [
  { id: 'street', point: ['street'], done: (w) => roadTilesOffHighway(w) >= PRACTICE.streetTiles },
  { id: 'homes', point: ['res'], done: (w) => homesBesideRoad(w) >= PRACTICE.lotTiles },
  { id: 'utilities', point: ['plant', 'water', 'sewage'], done: (w) => homesBesideRoad(w, w.layers.power, w.layers.water, w.layers.sewage) >= PRACTICE.lotTiles },
  { id: 'jobs', point: ['com', 'ind'], done: (w) => countZone(w, ZONE_C) >= PRACTICE.shopTiles && countZone(w, ZONE_I) >= PRACTICE.industryTiles },
  { id: 'fire', point: ['fireStation'], done: stationCoversTown },
];
