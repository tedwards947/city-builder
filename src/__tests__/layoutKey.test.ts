// World.layoutKey / growthKey (sim/World.ts): the one key for what is remembered about the city's layout. It moves
// with roads, zones, buildings, track, freeways and water, never with growth or a redraw; and the big events' caches
// that are kept by it (sim/bigEvents.ts, sim/countyFair.ts) still show a change at once.

import { describe, it, expect } from 'vitest';
import { GROWTH_REFRESH_TICKS, type World } from '../sim/World';
import { ROAD_STREET, ROAD_AVENUE, ZONE_R, BUILDING_PARK, BUILDING_FAIRGROUND, RAIL_GROUND } from '../sim/constants';
import { NetworkSystem } from '../sim/systems/NetworkSystem';
import { CommandHistory } from '../commands/CommandHistory';
import { BuildRoadCommand } from '../commands/BuildRoadCommand';
import { BulldozeCommand } from '../commands/BulldozeCommand';
import { EditWaterCommand } from '../commands/EditWaterCommand';
import { BuildFreewayCommand } from '../commands/BuildFreewayCommand';
import { LINK_S } from '../sim/rail';
import { registerBigEvent, bigEventVenue, venueRing } from '../sim/bigEvents';
import { FAIR_DEF, fairSiteOpen, fairReachShare, joinsTheCity } from '../sim/countyFair';
import { routeKey } from '../sim/marathonRoutes';
import { landWorld, home } from './pcTestWorld';

describe('World.layoutKey', () => {
  it('does not move when tiles are redrawn, lots grow or time passes', () => {
    const w = landWorld(48);
    w.setRoad(5, 5, ROAD_STREET); home(w, 5, 6, 1);
    const key = w.layoutKey, edits = w.grid.edits;
    for (let k = 0; k < 30; k++) w.grid.markDirty(k, 3);
    w.grid.markAllDirty();
    w.layers.devLevel[w.grid.idx(5, 6)] = 3;
    w.layers.abandoned[w.grid.idx(5, 6)] = 1;
    w.layers.landValue[w.grid.idx(5, 6)] = 200;
    w.tick += 1000;
    expect(w.grid.edits).toBeGreaterThan(edits);
    expect(w.layoutKey).toBe(key);
  });

  it('moves with every change to roads, zones, buildings, track, freeways and water, and with every undo', () => {
    const w = landWorld(48), h = new CommandHistory(w);
    w.budget.money = 1e9; w.budget.politicalCapital = 1e6; w.politics.peakPopulation = 1_000_000;   // freeways unlocked
    let key = w.layoutKey;
    const moved = (what: string) => { expect(w.layoutKey, what).toBeGreaterThan(key); key = w.layoutKey; };
    w.setRoad(5, 5, ROAD_STREET); moved('a road');
    w.setRoad(5, 5, ROAD_AVENUE); moved('a road widened');
    w.setZone(5, 6, ZONE_R); moved('a zone');
    expect(w.placeBuilding(8, 8, BUILDING_PARK)).toBe(true); moved('a building');
    w.clearTile(8, 8); moved('a building cleared');
    expect(w.layTrack(20, 20, RAIL_GROUND)).toBe(true); moved('track');
    expect(h.run(new BuildRoadCommand(6, 5, ROAD_STREET))).toBe(true); moved('a road by command');
    expect(h.undo()).toBeNull(); moved('its undo');
    h.redo(); moved('its redo');
    expect(h.run(new BulldozeCommand(5, 5))).toBe(true); moved('the bulldozer');
    expect(h.run(new EditWaterCommand([w.grid.idx(30, 30)], true))).toBe(true); moved('water');
    expect(h.undo()).toBeNull(); moved('water undone');
    expect(h.run(new BuildFreewayCommand(20, 40, { kind: 'pair', side: LINK_S }))).toBe(true); moved('a freeway');
    expect(h.undo()).toBeNull(); moved('the freeway undone');
  });

  it('growthKey is layoutKey and again every so many ticks; the marathon\'s routeKey is one', () => {
    const w = landWorld(32);
    w.tick = 800;
    const g = w.growthKey();
    w.tick += GROWTH_REFRESH_TICKS - 1; expect(w.growthKey()).toBe(g);
    w.tick += 1; expect(w.growthKey()).toBe(g + 1);
    const g2 = w.growthKey();
    w.setRoad(3, 3, ROAD_STREET);
    expect(w.growthKey()).toBeGreaterThan(g2);
    expect(w.growthKey(1000)).toBe(w.layoutKey + Math.floor(w.tick / 1000));
    expect(routeKey(w)).toBe(w.growthKey());
  });
});

describe('the big events\' caches kept by it', () => {
  /** A street along y = 30 with homes south of it; a fairground north of it at (40, 24). */
  function town(): { w: World; net: NetworkSystem } {
    registerBigEvent(FAIR_DEF);
    const w = landWorld(96);
    for (let x = 2; x <= 93; x++) w.setRoad(x, 30, ROAD_STREET);
    for (let k = 0; k < 8; k++) home(w, 10 + k, 31, 3);
    const net = new NetworkSystem();
    net.update(w);
    return { w, net };
  }

  it('the venue, its gate roads and the ring round it are kept while lots grow, and follow a road edit at once', () => {
    const { w } = town();
    expect(w.placeBuilding(40, 24, BUILDING_FAIRGROUND)).toBe(true);
    const v = bigEventVenue(w, FAIR_DEF), ring = venueRing(w, FAIR_DEF);
    expect(v.venue).toMatchObject({ tx: 40, ty: 24 });
    expect(v.roads.length).toBeGreaterThan(0);
    for (let k = 0; k < 20; k++) w.grid.markDirty(k, 2);
    w.layers.devLevel[w.grid.idx(10, 31)] = 1;
    expect(bigEventVenue(w, FAIR_DEF)).toBe(v);                              // the same object: nothing worked out again
    expect(venueRing(w, FAIR_DEF)).toBe(ring);
    // A new street up the fairground's west side: more gate roads, a new ring, at once.
    for (let y = 24; y <= 29; y++) w.setRoad(39, y, ROAD_STREET);
    const v2 = bigEventVenue(w, FAIR_DEF);
    expect(v2.roads.length).toBeGreaterThan(v.roads.length);
    expect(venueRing(w, FAIR_DEF)).not.toBe(ring);
    // The fairground gone: no venue, at once.
    w.clearTile(42, 26);
    expect(bigEventVenue(w, FAIR_DEF).venue).toBeNull();
    expect(venueRing(w, FAIR_DEF)).toEqual([]);
  });

  it('"joins the city" follows the road networks the tick they are worked out again', () => {
    const { w, net } = town();
    // A fairground on a street of its own, far from the town's.
    for (let x = 40; x <= 45; x++) w.setRoad(x, 60, ROAD_STREET);
    expect(w.placeBuilding(40, 54, BUILDING_FAIRGROUND)).toBe(true);
    net.update(w);
    expect(joinsTheCity(w, bigEventVenue(w, FAIR_DEF).roads)).toBe(false);
    // Joined to the town's street: true once NetworkSystem has run, with the same gate roads asked about.
    for (let y = 31; y <= 59; y++) w.setRoad(46, y, ROAD_STREET);
    w.setRoad(46, 60, ROAD_STREET);
    net.update(w);
    expect(joinsTheCity(w, bigEventVenue(w, FAIR_DEF).roads)).toBe(true);
    // Cut again.
    w.clearTile(46, 45);
    net.update(w);
    expect(joinsTheCity(w, bigEventVenue(w, FAIR_DEF).roads)).toBe(false);
  });

  it('"an open site" follows roads and buildings at once, and a lot growing on the last spot within the refresh', () => {
    const w = landWorld(24);
    w.tick = 800;
    expect(fairSiteOpen(w)).toBe(false);                                     // open land, but no road beside any 6×6
    w.setRoad(2, 10, ROAD_STREET);
    expect(fairSiteOpen(w)).toBe(true);                                      // at once
    // Buildings over all but nothing: every 6×6 beside the road now has one in it.
    for (let y = 4; y <= 16; y += 3) for (let x = 0; x <= 8; x += 3) if (!(x === 2 && y === 10)) w.placeBuilding(x, y, BUILDING_PARK);
    const open = fairSiteOpen(w);
    w.clearTile(2, 10);
    expect(fairSiteOpen(w)).toBe(false);                                     // the road gone: at once
    w.setRoad(2, 10, ROAD_STREET);
    expect(fairSiteOpen(w)).toBe(open);
    // Growth alone: seen at the next refresh, not before.
    const w2 = landWorld(24);
    w2.tick = 800;
    w2.setRoad(0, 6, ROAD_STREET);
    for (let x = 1; x < 24; x++) w2.setRoad(x, 6, ROAD_STREET);
    for (let y = 7; y < 24; y++) for (let x = 0; x < 24; x++) w2.placeBuilding(x, y, BUILDING_PARK);
    expect(fairSiteOpen(w2)).toBe(true);                                     // rows 0–5 are open
    for (let x = 0; x < 24; x += 6) { w2.layers.devLevel[w2.grid.idx(x + 2, 2)] = 1; }   // a lot in every 6×6 of them (no call of World's)
    expect(fairSiteOpen(w2)).toBe(true);                                     // not yet
    w2.tick += GROWTH_REFRESH_TICKS;
    expect(fairSiteOpen(w2)).toBe(false);
  });

  it('the share within reach follows the fairground at once and the homes within the refresh', () => {
    const { w } = town();
    w.tick = 800;
    expect(fairReachShare(w)).toBe(1);                                       // no fairground
    expect(w.placeBuilding(40, 24, BUILDING_FAIRGROUND)).toBe(true);
    const near = fairReachShare(w);
    expect(near).toBeGreaterThan(0);
    w.clearTile(42, 26);
    expect(fairReachShare(w)).toBe(1);                                       // at once
  });
});
