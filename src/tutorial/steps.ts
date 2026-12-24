// The tutorial's steps (TUTORIAL_DESIGN.md). Each is met by the STATE of the
// city (or of the UI), never by one exact click, so any way of getting there
// counts and a step the player has already met is passed at once. `done` is
// cheap enough to ask a few times a second and changes nothing.
//
// The numbers are in GOALS. The spots a step points at come from the map: the
// end of the highway stub, and a Focus marker labelled "power" (placed with
// ?debug=true; a map without it simply shows no spot).
//
// No step ever needs something knocked down: the services step asks for a
// building "beside a road" anywhere, and a short new street always makes room.

import { isAccessRoad } from '../sim/roadRules';
import type { World } from '../sim/World';
import {
  ROAD_NONE, ROAD_HIGHWAY, ZONE_R, ZONE_C, ZONE_I, TERRAIN_WATER, BUILDING_NONE,
  BUILDING_POLICE, BUILDING_FIRE, BUILDING_SCHOOL, BUILDING_HOSPITAL, BUILDING_PARK,
  BUILDING_POWER_PLANT, BUILDING_WATER_TOWER, BUILDING_SEWAGE_PLANT,
} from '../sim/constants';
import { coveredBy, touchesAccessRoad } from '../sim/serviceValue';
import { lightDrillFire, putOutFires } from '../sim/systems/FireSystem';
import { t } from '../i18n';
import type { TutorialProgress, TutorialStep, TutorialTarget, TutorialUi } from './types';

export const GOALS = {
  /** Street tiles joined to the highway. */
  streetTiles: 10,
  /** The "more roads" step: the street network joined to the highway has grown to this many tiles. */
  moreStreetTiles: 20,
  /** Home tiles zoned beside a street; the same number must then have power, water and sewage. */
  homeTiles: 12,
  population: 40,
  shopTiles: 8,
  industryTiles: 8,
};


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
    for (let s = 1; s <= GOALS.streetTiles && free(x + dx * s, y + dy * s); s++) path.push([x + dx * s, y + dy * s]);
    if (!best || path.length > best.length) best = path;
  }
  return best && best.length > 0 ? { path: best } : null;
}

/**
 * The services the services step can ask for, in the order it prefers them
 * when several are equally missing. `id` names the building in the card's
 * copy (ui.tutorial.service.<id>); `key` is its toolbar item.
 */
export const SERVICES = [
  { id: 'police', kind: BUILDING_POLICE, key: 'police' },
  { id: 'fire', kind: BUILDING_FIRE, key: 'fireStation' },
  { id: 'school', kind: BUILDING_SCHOOL, key: 'school' },
  { id: 'hospital', kind: BUILDING_HOSPITAL, key: 'hospital' },
  { id: 'park', kind: BUILDING_PARK, key: 'park' },
] as const;
type Service = typeof SERVICES[number];

/** Home tiles (zoned, lived in or not) that a building of `kind` reaches. */
function homesReached(world: World, kind: number): number {
  const covered = coveredBy(world, kind);
  if (covered.size === 0) return 0;
  return countZone(world, ZONE_R, (i) => covered.has(i));
}

/**
 * The service to ask for. If the player has just inspected a home that lacks
 * something, it is one of the services THAT home lacks (`forHome`); otherwise
 * one the town's homes lack. Among those, the one the most homes are without,
 * the earlier in SERVICES on a tie. With nothing missing anywhere: police.
 */
export function chooseService(world: World, inspectedTile: number): { service: Service; forHome: boolean } {
  const homes = countZone(world, ZONE_R);
  const missing = (s: Service): number => homes - homesReached(world, s.kind);
  const pick = (from: readonly Service[]): Service | null => {
    let best: Service | null = null, most = 0;
    for (const s of from) { const n = missing(s); if (n > most) { most = n; best = s; } }
    return best;
  };
  if (inspectedTile >= 0 && world.layers.zone[inspectedTile] === ZONE_R) {
    const lacked = SERVICES.filter((s) => !coveredBy(world, s.kind).has(inspectedTile));
    if (lacked.length > 0) return { service: pick(lacked) ?? lacked[0], forHome: true };
  }
  return { service: pick(SERVICES) ?? SERVICES[0], forHome: false };
}

/** The service the services step asks for: the one fixed when the step was reached, else what it would be now. */
function askedService(world: World): { service: Service; forHome: boolean } {
  const state = world.tutorial;
  const fixed = SERVICES.find((s) => s.id === state?.service);
  return fixed ? { service: fixed, forHome: state?.forHome === true } : chooseService(world, -1);
}

/** Whether the city spends more than it earns (the budget panel's daily total is negative). */
export function budgetInTheRed(world: World): boolean {
  return world.budget.income - world.budget.expenses < 0;
}

/** The services step: some police station, fire station, school, hospital or park reaches at least one home. Any of the five counts. */
function servicesDone(world: World): boolean {
  return SERVICES.some((s) => homesReached(world, s.kind) > 0);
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

export const TUTORIAL_STEPS: readonly TutorialStep[] = [
  { id: 'camera', done: (_w, ui) => ui.panned && ui.zoomed },
  counted({ id: 'street', point: ['street'], target: streetPath },
    (w) => [{ key: 'streets', n: roadTilesOffHighway(w), of: GOALS.streetTiles }]),
  counted({ id: 'homes', point: ['res'] },
    (w) => [{ key: 'homes', n: homesBesideRoad(w), of: GOALS.homeTiles }]),
  // Nothing else says the town needs more road than its first street: ten more tiles of it.
  counted({ id: 'roads', point: ['street'] },
    (w) => [{ key: 'streets', n: roadTilesOffHighway(w), of: GOALS.moreStreetTiles }]),
  counted({ id: 'power', point: ['plant'], target: (w) => markerArea(w, 'power') },
    (w) => [{ key: 'powered', n: homesBesideRoad(w, w.layers.power), of: GOALS.homeTiles }]),
  counted({ id: 'water', point: ['water', 'sewage'] }, (w) => [
    { key: 'watered', n: homesBesideRoad(w, w.layers.water), of: GOALS.homeTiles },
    { key: 'sewered', n: homesBesideRoad(w, w.layers.sewage), of: GOALS.homeTiles },
  ]),
  counted({ id: 'grow', point: ['speed', 'demand'] },
    (w) => [{ key: 'residents', n: w.stats.population, of: GOALS.population }]),
  counted({ id: 'jobs', point: ['com', 'ind'] }, (w) => [
    { key: 'shops', n: countZone(w, ZONE_C), of: GOALS.shopTiles },
    { key: 'industry', n: countZone(w, ZONE_I), of: GOALS.industryTiles },
  ]),
  { id: 'inspect', point: ['inspect'], done: (_w, ui) => ui.inspectedHome },
  {
    // Follows on from Inspect: the card names a service the inspected home is without.
    id: 'services',
    enter: (w, ui) => {
      const state = w.tutorial;
      if (!state || state.service !== undefined) return;
      const { service, forHome } = chooseService(w, ui.inspectedTile);
      state.service = service.id;
      if (forHome) state.forHome = true;
    },
    copy: (w) => (askedService(w).forHome ? 'servicesHome' : 'services'),
    vars: (w) => ({ service: t('ui.tutorial.service.' + askedService(w).service.id) }),
    point: (w) => [askedService(w).service.key],
    // Level-3 industry abandons without a fire station, and nothing else in the tutorial says so.
    notes: (w) => (askedService(w).service.id === 'fire' ? [] : ['fireTip']),
    done: servicesDone,
  },
  {
    // A young town spends more than it earns, which looks alarming: the card says so, either way.
    id: 'budget', point: ['econ'],
    notes: (w) => [budgetInTheRed(w) ? 'budgetRed' : 'budgetBlack', 'budgetDebt'],
    done: (_w, ui) => ui.budgetOpened,
  },
  { id: 'views', point: ['traffic'], done: (_w, ui) => ui.overlayOn },
  { id: 'done', done: (_w, ui) => ui.cardClosed },
];

/** A fresh record of what the player has done in the UI: nothing yet. */
export function newTutorialUi(): TutorialUi {
  return { panned: false, zoomed: false, inspectedHome: false, inspectedTile: -1, budgetOpened: false, overlayOn: false, cardClosed: false, acked: new Set(), toolPicked: false, paused: false };
}

/**
 * The step to show from `from` on: the first one not yet met (steps already
 * met are passed straight away). The last step is never passed here: it ends
 * when its card is closed. Returns TUTORIAL_STEPS.length once that is done.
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
// `tutorial.v` is 2, which `?tutorial=new` starts while it is being built
// (tutorial/rules.ts). Its copy uses ids of its own, so the two lists share
// the card's keys (ui.tutorial.step.<id>, .note.<key>, .progress.<key>).

export const PRACTICE = {
  streetTiles: 10,
  /** Residential tiles beside a road; the same number must then have power, water and sewage. */
  lotTiles: 12,
  /** Measured on the practice map: twelve lots alone hold 28 residents by day 8 and 36 by day 10, but 50 only after day 30 (two minutes at 1×). */
  population: 30,
  shopTiles: 8,
  industryTiles: 8,
  /** Industry this near a home (in tiles, city-block distance) brings the pollution line. */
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

/** The fire step: a station covers the burning building; with no drill fire, a station that covers any grown lot. */
function fireDone(world: World): boolean {
  const at = world.tutorial?.fire;
  return at !== undefined ? coveredBy(world, BUILDING_FIRE).has(at) : stationCoversTown(world);
}

/** Start the drill, or after a load take it up again: one grown lot burns. Nothing if the town has nothing grown. */
function startDrill(world: World): void {
  const state = world.tutorial;
  if (!state || fireDone(world)) return;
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
    ...counted({ id: 'start', bright: ['street'], target: streetPath,
      // Undo pulses too once there is something to take back.
      point: (w) => (accessRoadTiles(w) > 0 ? ['street', 'undo'] : ['street']) },
      (w) => [{ key: 'streets', n: roadTilesOffHighway(w), of: PRACTICE.streetTiles }]),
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
    ...counted({ id: 'utilities', point: ['plant', 'water', 'sewage'], bright: ['plant', 'water', 'sewage'], target: (w) => markerArea(w, 'power') }, (w) => [
      { key: 'powered', n: homesBesideRoad(w, w.layers.power), of: PRACTICE.lotTiles },
      { key: 'watered', n: homesBesideRoad(w, w.layers.water), of: PRACTICE.lotTiles },
      { key: 'sewered', n: homesBesideRoad(w, w.layers.sewage), of: PRACTICE.lotTiles },
    ]),
    notes: offRoadNotes,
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
  { id: 'end', end: true, done: (_w, ui) => ui.cardClosed },
];

/** The step list `world` uses: the practice town's if it is one (tutorial.v 2), else the first tutorial's. */
export function stepsOf(world: World): readonly TutorialStep[] {
  return world.tutorial?.v === 2 ? PRACTICE_STEPS : TUTORIAL_STEPS;
}

/** The index of the last card ("Skip tutorial" goes there). */
export function endIndex(world: World): number {
  return stepsOf(world).length - 1;
}

/**
 * The toolbar items to show bright in the practice town: those the cards so far have introduced. Every other
 * toolbar item is dimmed (and still works). Null = no dimming: the first tutorial, a real city, and the practice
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
  { id: 'homes', point: ['res'], done: (w) => countZone(w, ZONE_R) >= PRACTICE.lotTiles },
  { id: 'utilities', point: ['plant', 'water', 'sewage'], done: (w) => homesBesideRoad(w, w.layers.power, w.layers.water, w.layers.sewage) >= PRACTICE.lotTiles },
  { id: 'jobs', point: ['com', 'ind'], done: (w) => countZone(w, ZONE_C) >= PRACTICE.shopTiles && countZone(w, ZONE_I) >= PRACTICE.industryTiles },
  { id: 'fire', point: ['fireStation'], done: stationCoversTown },
];
