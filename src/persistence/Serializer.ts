// Converts a live World to a point-in-time WorldSnapshot and back.
// All typed arrays are copied (not referenced) so the snapshot is immutable.

import { savePeopleChange, loadPeopleChange, type PeopleChangeSnapshot } from '../sim/peopleChange';
import { BALANCE } from '../data/balance';
import { PRACTICE_OVER, TUTORIAL } from '../tutorial/rules';
import { adoptCountryRoads } from '../sim/countryRoads';
import { packAnnex, unpackAnnex } from '../sim/annex';
import { packFarmPlans, unpackFarmPlans } from '../sim/farmland';
import { cleanDistricts, packDistrictPatches, unpackDistrictPatches } from '../sim/districts';
import { cleanLots, loadRecentTowers } from '../sim/lots';
import { World, type TerrainOptions } from '../sim/World';
import { upgradeLoadedRequests } from '../sim/requests';
import { startCountingFromNow } from '../sim/established';
import { cleanMarkers } from '../sim/markers';
import { cleanConnections, generateConnections } from '../sim/connections';
import { DERIVED_LAYERS, type WorldSnapshot } from './SaveFormat';
import type { BigEventState } from '../sim/bigEvents';
import { cleanLoadedCruise } from '../sim/cruise';

/** A big event's own copy: its tallies, the Games' per-venue tallies and missing venues aren't shared with the save. */
function copyBigEvent(e: BigEventState): BigEventState {
  return {
    ...e,
    ...(e.missing ? { missing: [...e.missing] } : {}),
    ...(e.split ? { split: { ...e.split } } : {}),
    ...(e.lifts ? { lifts: e.lifts.map((p) => ({ ...p })) } : {}),
    tallies: e.tallies.map((t) => ({ ...t, ...(t.venues ? { venues: JSON.parse(JSON.stringify(t.venues)) } : {}) })),
  };
}
import { NetworkSystem } from '../sim/systems/NetworkSystem';
import { PowerSystem } from '../sim/systems/PowerSystem';
import { WaterSystem } from '../sim/systems/WaterSystem';
import { SewageSystem } from '../sim/systems/SewageSystem';
import { ServiceSystem } from '../sim/systems/ServiceSystem';

/**
 * Interface for a system that can bootstrap vibes during deserialization.
 * Used to avoid a circular dependency on main.ts.
 */
export interface VibeBootstrapper {
  bootstrapVibes(world: World): void;
}

/** World.politics without its muted request kinds (written only when there are any, so a city with none saves as before). */
function withoutMuted(p: World['politics']): Omit<World['politics'], 'requestsMuted'> {
  const { requestsMuted: _muted, ...rest } = p;
  return rest;
}

/** How neighbourhoods change (sim/peopleChange.ts): written only while it is on, so a city saves as before without it. */
function peopleChangeField(world: World): { peopleChange?: PeopleChangeSnapshot } {
  const p = savePeopleChange(world);
  return p ? { peopleChange: p } : {};
}

export function serialize(world: World): WorldSnapshot {
  const l = world.layers;
  const annex = packAnnex(world);
  return {
    width:  world.grid.width,
    height: world.grid.height,
    seed:   world.seed,
    tick:   world.tick,
    budget: { ...world.budget },
    stats:  { ...world.stats },
    character: { ...world.character },
    ...peopleChangeField(world),
    politics: {
      ...withoutMuted(world.politics),
      ordinances: {
        active: [...world.politics.ordinances.active],
        suspended: [...world.politics.ordinances.suspended],
      },
      requestNotBefore: { ...world.politics.requestNotBefore },
      ...(world.politics.requestsMuted.length > 0 ? { requestsMuted: [...world.politics.requestsMuted] } : {}),
      requests: world.politics.requests.map(r => ({ ...r, ...(r.homes ? { homes: [...r.homes] } : {}), ...(r.samples ? { samples: [...r.samples] } : {}), ...(r.builtAtOpen ? { builtAtOpen: [...r.builtAtOpen] } : {}) })),
    },
    buildings: world.buildings.map(b => ({ ...b })),
    ...(world.markers.length > 0 ? { markers: world.markers.map(m => ({ ...m })) } : {}),
    ...(world.tutorial ? { tutorial: { ...world.tutorial } } : {}),
    ...(world.checklist ? { checklist: { ...world.checklist, done: [...world.checklist.done] } } : {}),
    connections: world.connections.map((c) => ({ kind: c.kind, tile: c.tile, ...(c.unlockAt ? { unlockAt: c.unlockAt } : {}) })),
    ...(world.eventClock ? { eventClock: { ...world.eventClock } } : {}),
    ...(world.lastEvent ? { lastEvent: { ...world.lastEvent } } : {}),
    ...(world.landmarkHead ? { landmarkHead: world.landmarkHead } : {}),
    ...(world.recentTowers.length > 0 ? { recentTowers: world.recentTowers.flatMap((m) => [m.tick, m.x, m.y]) } : {}),
    ...(world.bigEvent ? { bigEvent: copyBigEvent(world.bigEvent) } : {}),
    ...(world.cruise ? { cruise: { tiles: [...world.cruise.tiles], start: world.cruise.start, on: world.cruise.on } } : {}),
    ...(Object.keys(world.bigEventLog).length > 0 ? { bigEventLog: JSON.parse(JSON.stringify(world.bigEventLog)) } : {}),
    ...(world.cutOff.size > 0 ? { cutOff: [...world.cutOff] } : {}),
    ...(world.districts.length > 0 ? { namedDistricts: world.districts.map((d) => ({ ...d })) } : {}),
    ...(packDistrictPatches(world) ? { districtPatches: packDistrictPatches(world)! } : {}),
    ...(annex ? { annex } : {}),
    ...(packFarmPlans(world).length > 0 ? { farms: packFarmPlans(world) } : {}),
    ...(world.startDay !== 0 ? { startDay: world.startDay } : {}),
    // The derived layers (SaveFormat.DERIVED_LAYERS: coverage, road networks, congestion, accessibility) are
    // not saved: deserialize works them out again.
    layers: {
      terrain:   new Uint8Array(l.terrain),
      zone:      new Uint8Array(l.zone),
      roadClass: new Uint8Array(l.roadClass),
      rail:      new Uint8Array(l.rail),
      freeway:   new Uint16Array(l.freeway),
      building:  new Uint8Array(l.building),
      vegetation: new Uint8Array(l.vegetation),
      devLevel:  new Uint8Array(l.devLevel),
      lot:       new Uint8Array(l.lot),
      landValue: new Uint8Array(l.landValue),
      pollution: new Uint8Array(l.pollution),
      crime:      new Uint8Array(l.crime),
      abandoned:  new Uint8Array(l.abandoned),
      distress:   new Uint8Array(l.distress),
      fireRisk:   new Uint8Array(l.fireRisk),
      fire:       new Uint8Array(l.fire),
      education:  new Uint8Array(l.education),
      sickness:   new Uint8Array(l.sickness),
      recentDeath: new Uint8Array(l.recentDeath),
      visualVariant: new Uint8Array(l.visualVariant),
      vibeEgalitarian: new Uint8Array(l.vibeEgalitarian),
      vibeGreen:       new Uint8Array(l.vibeGreen),
      vibePlanned:     new Uint8Array(l.vibePlanned),
      developedSince:  new Uint16Array(world.developedSince),
      lotStreak:       new Uint8Array(world.lotStreak),
      ...(world.house.some((v) => v !== 0) ? { house: new Uint8Array(world.house) } : {}),
      eventStrain:     new Uint8Array(world.eventStrain),
      eventStuck:      new Uint8Array(world.eventStuck),
    },
  };
}

export function deserialize(snapshot: WorldSnapshot, bootstrapper?: VibeBootstrapper, terrainOptions: TerrainOptions = {}): World {
  // A world with no map: every layer, and the outside connection points, come from the snapshot below.
  // (It used to generate the seed's map first, only to overwrite it.)
  const world = new World(snapshot.width, snapshot.height, snapshot.seed, terrainOptions, false);

  world.tick = snapshot.tick;

  Object.assign(world.budget, snapshot.budget);
  Object.assign(world.stats,  snapshot.stats);
  Object.assign(world.character, snapshot.character);
  const { ordinances, requests, nextRequestId, ...politics } = snapshot.politics;
  Object.assign(world.politics, politics);
  world.politics.ordinances = {
    active: [...(ordinances?.active ?? [])],
    suspended: [...(ordinances?.suspended ?? [])],
  };
  // needAtOpen and the split kinds are filled in by upgradeLoadedRequests once the layers are loaded.
  world.politics.requests = (requests ?? []).map(r => ({ ...r, needAtOpen: r.needAtOpen ?? NaN, ...(r.homes ? { homes: [...r.homes] } : {}), ...(r.samples ? { samples: [...r.samples] } : {}), ...(r.builtAtOpen ? { builtAtOpen: [...r.builtAtOpen] } : {}) }));
  world.politics.nextRequestId = nextRequestId ?? 1;
  world.politics.requestNotBefore = { ...(snapshot.politics.requestNotBefore ?? {}) };
  loadPeopleChange(world, snapshot.peopleChange);
  world.politics.requestsMuted = Array.isArray(snapshot.politics.requestsMuted) ? snapshot.politics.requestsMuted.filter((k) => typeof k === 'string') : [];

  world.buildings = snapshot.buildings.map(b => ({ ...b }));
  world.markers = cleanMarkers(snapshot.markers, snapshot.width, snapshot.height);
  if (Array.isArray(snapshot.checklist?.done)) {
    const { done, streets0 } = snapshot.checklist;
    world.checklist = { done: done.filter((id) => typeof id === 'string'), ...(Number.isInteger(streets0) ? { streets0 } : {}) };
  }
  const tut = snapshot.tutorial;
  if (tut && Number.isInteger(tut.step) && tut.step >= 0) {
    // An old save of the first tutorial (no v): an ordinary city now, its safe rules on a little longer so
    // nothing its steps had the player build fails at once.
    world.tutorial = tut.v === 2
      ? { step: tut.step, v: 2, ...(Number.isInteger(tut.fire) ? { fire: tut.fire } : {}), ...(tut.drilled === true ? { drilled: true } : {}) }
      : { step: PRACTICE_OVER, graceUntil: Number.isInteger(tut.graceUntil) ? tut.graceUntil! : world.tick + TUTORIAL.graceDays * BALANCE.ticksPerDay };
  }
  world.loadNotes = { ...snapshot.upgradeNotes };

  // Overwrite every layer in-place so array references inside world stay valid.
  const l = world.layers;
  l.terrain.set(snapshot.layers.terrain);
  l.zone.set(snapshot.layers.zone);
  l.roadClass.set(snapshot.layers.roadClass);
  if (snapshot.layers.rail) l.rail.set(snapshot.layers.rail);
  world.railVersion++;
  if (snapshot.layers.freeway) l.freeway.set(snapshot.layers.freeway);
  world.freewayVersion++;
  l.building.set(snapshot.layers.building);
  world.rebuildBuildingIds();
  l.vegetation.set(snapshot.layers.vegetation);
  l.devLevel.set(snapshot.layers.devLevel);
  if (snapshot.layers.lot) l.lot.set(snapshot.layers.lot);
  if (snapshot.layers.lotStreak) world.lotStreak.set(snapshot.layers.lotStreak);
  if (snapshot.layers.house) world.house.set(snapshot.layers.house);
  if (snapshot.layers.eventStrain) world.eventStrain.set(snapshot.layers.eventStrain);
  if (snapshot.layers.eventStuck) world.eventStuck.set(snapshot.layers.eventStuck);
  // Outside connections: as saved, or (a save from before them) worked out from the loaded map.
  world.connections = snapshot.connections ? cleanConnections(snapshot.connections, snapshot.width, snapshot.height) : generateConnections(world);
  world.eventClock = snapshot.eventClock ? { ...snapshot.eventClock } : null;
  world.cutOff = new Set(Array.isArray(snapshot.cutOff) ? snapshot.cutOff.filter((i) => Number.isInteger(i) && i >= 0 && i < snapshot.width * snapshot.height) : []);
  world.districts = cleanDistricts(snapshot.namedDistricts, snapshot.width * snapshot.height);
  world.districtOwn = unpackDistrictPatches(world, snapshot.districtPatches);
  world.annex = unpackAnnex(world, snapshot.annex);
  world.farmPlans = unpackFarmPlans(world, snapshot.farms);
  adoptCountryRoads(world);   // a save from when country roads were real street tiles (sim/countryRoads.ts)
  world.startDay = Number.isInteger(snapshot.startDay) && snapshot.startDay! >= 0 && snapshot.startDay! < 360 ? snapshot.startDay! : 0;
  world.landmarkHead = snapshot.landmarkHead ?? null;
  loadRecentTowers(world, snapshot.recentTowers);
  world.lastEvent = snapshot.lastEvent ? { smooth: false, reward: 0, ...snapshot.lastEvent } : null;   // saves before 2026-11-20 have no smooth / reward
  world.bigEvent = snapshot.bigEvent ? copyBigEvent({ ...snapshot.bigEvent, tallies: snapshot.bigEvent.tallies ?? [] }) : null;
  world.bigEventLog = snapshot.bigEventLog ? JSON.parse(JSON.stringify(snapshot.bigEventLog)) : {};
  world.cruise = snapshot.cruise ? { tiles: Array.isArray(snapshot.cruise.tiles) ? [...snapshot.cruise.tiles] : [], start: snapshot.cruise.start, on: snapshot.cruise.on === true && Array.isArray(snapshot.cruise.tiles) } : null;
  cleanLoadedCruise(world);
  cleanLots(world);
  if (snapshot.layers.power) l.power.set(snapshot.layers.power);
  if (snapshot.layers.water) l.water.set(snapshot.layers.water);
  if (snapshot.layers.sewage) l.sewage.set(snapshot.layers.sewage);
  if (snapshot.layers.services) l.services.set(snapshot.layers.services);
  l.landValue.set(snapshot.layers.landValue);
  if (snapshot.layers.roadNet) l.roadNet.set(snapshot.layers.roadNet);
  l.pollution.set(snapshot.layers.pollution);
  l.crime.set(snapshot.layers.crime);
  if (snapshot.layers.police) l.police.set(snapshot.layers.police);
  if (snapshot.layers.congestion) l.congestion.set(snapshot.layers.congestion);
  if (snapshot.layers.accessibility) l.accessibility.set(snapshot.layers.accessibility);
  l.abandoned.set(snapshot.layers.abandoned);
  l.distress.set(snapshot.layers.distress);
  l.fireRisk.set(snapshot.layers.fireRisk);
  l.fire.set(snapshot.layers.fire);
  if (snapshot.layers.fireStation) l.fireStation.set(snapshot.layers.fireStation);
  if (snapshot.layers.school) l.school.set(snapshot.layers.school);
  l.education.set(snapshot.layers.education);
  if (snapshot.layers.hospital) l.hospital.set(snapshot.layers.hospital);
  l.sickness.set(snapshot.layers.sickness);
  l.recentDeath.set(snapshot.layers.recentDeath);
  l.visualVariant.set(snapshot.layers.visualVariant);
  
  // Defensive checks for vibe layers (older saves won't have them)
  let needsBootstrap = false;
  if (snapshot.layers.vibeEgalitarian) {
    l.vibeEgalitarian.set(snapshot.layers.vibeEgalitarian);
  } else {
    needsBootstrap = true;
  }
  
  if (snapshot.layers.vibeGreen) l.vibeGreen.set(snapshot.layers.vibeGreen);
  if (snapshot.layers.vibePlanned) l.vibePlanned.set(snapshot.layers.vibePlanned);

  if (needsBootstrap && bootstrapper) {
    bootstrapper.bootstrapVibes(world);
  }

  // How long each lot has been developed; a save from before that was kept
  // starts every developed lot's clock now.
  if (snapshot.layers.developedSince) world.developedSince.set(snapshot.layers.developedSince);
  else startCountingFromNow(world);

  // Sync fire counter after bulk load
  world.recomputeFireCount();

  // Force a full network + render rebuild on next tick.
  world.roadNetDirty = true;
  world.grid.markAllDirty();

  // A building kind's shape may have changed since the city was saved (the airport's runway grew).
  world.fitBuildingsToShapes();
  // A save from version 12 on has no derived layers: work them out before anything reads them.
  if (DERIVED_LAYERS.some((name) => !snapshot.layers[name])) rebuildDerivedLayers(world);
  upgradeLoadedRequests(world);
  return world;
}

/**
 * Work out the layers a save no longer holds (SaveFormat.DERIVED_LAYERS) from the loaded roads and
 * buildings: the road networks, then power, water, sewage and service coverage, each by the system
 * that keeps it up to date in play. Congestion and accessibility are left at 0: they come from
 * traffic, and the game runs a traffic pass before the first frame of a loaded city (main.ts).
 */
export function rebuildDerivedLayers(world: World): void {
  new NetworkSystem().update(world);
  new PowerSystem().update(world);
  new WaterSystem().update(world);
  new SewageSystem().update(world);
  new ServiceSystem().update(world);
}
