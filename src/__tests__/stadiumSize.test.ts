// The stadium grew to a 6×6 bowl (owner 2026-12-15). New ones are BUILDING_STADIUM (101); a city saved with the
// 4×4 one keeps it as BUILDING_STADIUM_SMALL (23), which still works. One stadium a city, of either size.

import { describe, it, expect } from 'vitest';
import { World } from '../sim/World';
import { BALANCE } from '../data/balance';
import { BUILDING_STADIUM, BUILDING_STADIUM_SMALL, BUILDING_PLAZA, isStadiumKind, ROAD_STREET, ZONE_R } from '../sim/constants';
import { buildingShape, footprintTiles, placementRules, alreadyHasOne } from '../sim/buildingShapes';
import { eventVenue, eventOn, newEventClock } from '../sim/eventDays';
import { TransitSystem } from '../sim/systems/TransitSystem';
import { serialize, deserialize } from '../persistence/Serializer';
import { unlockPopulation, isLeisureKind } from '../sim/leisure';
import { builtOnce } from '../ui/Toolbar';
import { landWorld } from './pcTestWorld';

const key = (s: readonly (readonly [number, number])[]) => s.map(([x, y]) => `${x},${y}`).sort();

describe('the stadium, 6×6', () => {
  it('is a 6×6 bowl with a two-tile plaza below the middle of its south side; the small one keeps its 4×4', () => {
    const big = key(buildingShape(BUILDING_STADIUM)), small = key(buildingShape(BUILDING_STADIUM_SMALL));
    const want: string[] = [];
    for (let y = 0; y < 6; y++) for (let x = 0; x < 6; x++) want.push(`${x},${y}`);
    expect(big).toEqual([...want, '2,6', '3,6'].sort());
    expect(small.length).toBe(18);
    expect(small).toContain('1,4');
    expect(small).toContain('2,4');
    for (const k of [BUILDING_STADIUM, BUILDING_STADIUM_SMALL]) {
      expect(isStadiumKind(k)).toBe(true);
      expect(isLeisureKind(k)).toBe(true);
      expect(placementRules(k)).toMatchObject({ onePerCity: true, noRotation: true });
    }
  });

  it('looks only: the price, upkeep, unlock, capital cost and land value are the small one\'s', () => {
    expect(BALANCE.buildings[BUILDING_STADIUM]).toEqual(BALANCE.buildings[BUILDING_STADIUM_SMALL]);
    expect(BALANCE.leisure.kinds[BUILDING_STADIUM]).toEqual(BALANCE.leisure.kinds[BUILDING_STADIUM_SMALL]);
    expect(unlockPopulation(BUILDING_STADIUM)).toBe(unlockPopulation(BUILDING_STADIUM_SMALL));
    expect(BALANCE.leisure.event.kind).toBe(BUILDING_STADIUM);
  });

  it('needs all 38 tiles free, and a city has one stadium of either size', () => {
    const w = landWorld(48);
    expect(w.placeBuilding(4, 4, BUILDING_PLAZA)).toBe(true);        // 4–5, 4–5
    expect(w.canPlaceBuilding(0, 0, BUILDING_STADIUM)).toBe(false);   // would cover the plaza
    expect(w.canPlaceBuilding(6, 0, BUILDING_STADIUM)).toBe(true);    // beside it
    expect(w.canPlaceBuilding(42, 42, BUILDING_STADIUM)).toBe(false); // the plaza row would be off the map
    expect(w.canPlaceBuilding(42, 41, BUILDING_STADIUM)).toBe(true);
    expect(builtOnce(w, 'stadium')).toBe(false);
    expect(w.placeBuilding(20, 20, BUILDING_STADIUM)).toBe(true);
    for (const i of footprintTiles(48, 48, 20, 20, BUILDING_STADIUM)!) expect(w.buildingAt(i % 48, Math.floor(i / 48))?.kind).toBe(BUILDING_STADIUM);
    expect(w.buildingAt(26, 20)).toBeFalsy();
    expect(w.buildingAt(21, 26)).toBeFalsy();
    expect(w.buildingAt(22, 26)?.kind).toBe(BUILDING_STADIUM);
    expect(builtOnce(w, 'stadium')).toBe(true);
    expect(w.checkPlacement(34, 34, BUILDING_STADIUM, 0)).toMatchObject({ ok: false, alreadyBuilt: true });
    expect(w.checkPlacement(34, 34, BUILDING_STADIUM_SMALL, 0)).toMatchObject({ ok: false, alreadyBuilt: true });
  });

  it('the crowd comes in by any street beside it: the plaza, or any side of the bowl', () => {
    for (const road of [{ x: 22, y: 27 }, { x: 19, y: 22 }, { x: 26, y: 25 }, { x: 24, y: 19 }]) {
      const w = landWorld(48);
      expect(w.placeBuilding(20, 20, BUILDING_STADIUM)).toBe(true);
      expect(eventVenue(w).roads).toEqual([]);
      w.setRoad(road.x, road.y, ROAD_STREET);
      const v = eventVenue(w);
      expect(v.venue?.kind).toBe(BUILDING_STADIUM);
      expect(v.roads).toEqual([w.grid.idx(road.x, road.y)]);
    }
  });

  it('holds its events: fans set out for it along the street at its plaza', () => {
    const w = landWorld(96), EV = BALANCE.leisure.event;
    for (let x = 2; x <= 93; x++) w.setRoad(x, 32, ROAD_STREET);
    for (let k = 0; k < 30; k++) { const i = w.grid.idx(10 + k, 33); w.layers.zone[i] = ZONE_R; w.layers.devLevel[i] = 3; }
    expect(w.placeBuilding(60, 25, BUILDING_STADIUM)).toBe(true);     // bowl 60–65, 25–30; plaza (62, 31), (63, 31)
    w.eventClock = newEventClock(800);
    const transit = new TransitSystem();
    w.tick = 800 + EV.ramp + BALANCE.transit.flowInterval;
    transit.update(w);
    expect(eventOn(w)).toBe(true);
    expect(w.traffic!.event.volume.reduce((s, v) => s + v, 0)).toBeGreaterThan(0);
  });
});

describe('a city saved with the 4×4 stadium', () => {
  /** The old stadium at (20, 20) with a plaza hard against its east side and a street at its entrance. */
  function old(): World {
    const w = landWorld(48);
    expect(w.placeBuilding(20, 20, BUILDING_STADIUM_SMALL)).toBe(true);   // bowl 20–23, 20–23; plaza (21, 24), (22, 24)
    expect(w.placeBuilding(24, 20, BUILDING_PLAZA)).toBe(true);           // where a 6×6 bowl would reach
    for (let x = 18; x <= 26; x++) w.setRoad(x, 25, ROAD_STREET);
    return w;
  }

  it('loads as it stood: the same 18 tiles, its neighbours untouched, and nothing bulldozed', () => {
    const w = old(), back = deserialize(serialize(w));
    expect(back.buildings).toEqual(w.buildings);
    expect(Array.from(back.layers.building)).toEqual(Array.from(w.layers.building));
    expect(back.buildings.find((b) => isStadiumKind(b.kind))?.kind).toBe(BUILDING_STADIUM_SMALL);
    const tiles = footprintTiles(48, 48, 20, 20, BUILDING_STADIUM_SMALL)!;
    expect(tiles.length).toBe(18);
    for (const i of tiles) expect(back.buildingAt(i % 48, Math.floor(i / 48))?.kind).toBe(BUILDING_STADIUM_SMALL);
    expect(back.buildingAt(24, 20)?.kind).toBe(BUILDING_PLAZA);
    expect(back.buildingAt(25, 21)?.kind).toBe(BUILDING_PLAZA);
  });

  it('still holds events, and is the city\'s one stadium until it is bulldozed', () => {
    const w = old();
    const v = eventVenue(w);
    expect(v.venue?.kind).toBe(BUILDING_STADIUM_SMALL);
    expect(v.roads.sort()).toEqual([w.grid.idx(21, 25), w.grid.idx(22, 25)]);
    expect(alreadyHasOne(w.buildings, BUILDING_STADIUM)).toBe(true);
    expect(builtOnce(w, 'stadium')).toBe(true);
    expect(w.checkPlacement(34, 34, BUILDING_STADIUM, 0)).toMatchObject({ ok: false, alreadyBuilt: true });
    w.clearTile(20, 20);
    expect(w.buildings.some((b) => isStadiumKind(b.kind))).toBe(false);
    expect(builtOnce(w, 'stadium')).toBe(false);
    expect(w.placeBuilding(34, 34, BUILDING_STADIUM)).toBe(true);
    expect(eventVenue(w).venue?.kind).toBe(BUILDING_STADIUM);
  });
});
