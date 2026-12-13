// A residential landmark's seats (sim/landmarkSeats.ts): its residents take places at schools (and hospitals,
// police and fire stations) split over the buildings around it, competing with the homes nearby; its needs are
// met when all of them have a place; the per-resident running cost counts the share that has one.

import './pcOffBaseline';
import { describe, it, expect, afterEach } from 'vitest';
import type { World } from '../sim/World';
import { BALANCE } from '../data/balance';
import { landmarkKinds, landmarkRow } from '../sim/landmarks';
import { landmarkNeeds, landmarkSeatGroups } from '../sim/landmarkCapacity';
import { landmarkSeats } from '../sim/landmarkSeats';
import { assignSeats, buildingReach, buildingSeats } from '../sim/serviceCapacity';
import { headcountCost } from '../sim/runningCost';
import { ServiceSystem } from '../sim/systems/ServiceSystem';
import { PlaceBuildingCommand } from '../commands/PlaceBuildingCommand';
import { tileInfoHtml } from '../ui/TileInfoPanel';
import { BUILDING_SCHOOL, ZONE_R } from '../sim/constants';
import { landWorld } from './pcTestWorld';

const GARDEN = landmarkKinds().find((k) => landmarkRow(k)!.id === 'gardenTower')!;

const savedRow = JSON.stringify(BALANCE.landmarks.kinds[GARDEN]);
const savedCap = { ...BALANCE.service.capacity };
afterEach(() => {
  BALANCE.landmarks.kinds[GARDEN] = JSON.parse(savedRow);
  for (const k of Object.keys(BALANCE.service.capacity)) delete (BALANCE.service.capacity as Record<number, number>)[+k];
  Object.assign(BALANCE.service.capacity, savedCap);
});

/**
 * A street along y = 9; a garden tower of 150 residents at (10, 10); schools of 100 seats at (16, 10) and, with
 * `two`, (20, 10); with `homes`, three level-3 homes (20 residents each) at (17..19, 10), nearer both schools
 * than the tower. Power and water everywhere (its basic needs).
 */
function town(opts: { two?: boolean; homes?: boolean } = {}): World {
  const w = landWorld(48);
  w.politics.peakPopulation = 60_000;
  w.budget.money = 1e9;
  w.budget.politicalCapital = 1000;
  Object.assign(BALANCE.landmarks.kinds[GARDEN], { needs: undefined, capacity: { residents: 150 } });
  (BALANCE.service.capacity as Record<number, number>)[BUILDING_SCHOOL] = 100;
  for (let x = 4; x <= 30; x++) w.setRoad(x, 9, 1);
  w.layers.power.fill(1); w.layers.water.fill(1);
  if (!new PlaceBuildingCommand(10, 10, GARDEN).execute(w)) throw new Error('tower: ' + w.placeBlocker(10, 10, GARDEN));
  for (const x of opts.two ? [16, 20] : [16]) if (!new PlaceBuildingCommand(x, 10, BUILDING_SCHOOL).execute(w)) throw new Error('school');
  if (opts.homes) for (const x of [17, 18, 19]) { w.setZone(x, 10, ZONE_R); w.layers.devLevel[w.grid.idx(x, 10)] = 3; }
  return w;
}
const tower = (w: World) => w.buildings.find((b) => b.kind === GARDEN)!;
const anchor = (w: World) => w.grid.idx(10, 10);
function seat(w: World): void { w.tick = 0; new ServiceSystem().update(w); }

describe("a landmark's seats", () => {
  it('a landmark with a road, power and water is a seating group for its whole capacity', () => {
    const w = town();
    expect(landmarkSeatGroups(w)).toEqual([{ anchor: anchor(w), tiles: expect.any(Array), residents: 150 }]);
    w.layers.power.fill(0);
    expect(landmarkSeatGroups(w)).toEqual([]);
  });

  it('takes what one school has, and is split over two', () => {
    const one = town();
    seat(one);
    expect(landmarkSeats(one, anchor(one), BUILDING_SCHOOL)).toEqual({ seated: 100, residents: 150 });
    expect(landmarkNeeds(one, tower(one)).needs.find((n) => n.key === 'school')!.met).toBe(false);
    const two = town({ two: true });
    seat(two);
    expect(landmarkSeats(two, anchor(two), BUILDING_SCHOOL)).toEqual({ seated: 150, residents: 150 });
    expect(landmarkNeeds(two, tower(two)).needs.find((n) => n.key === 'school')!.met).toBe(true);
    // Both schools hold some of them: the nearer full, the farther the rest.
    expect(buildingSeats(two, 16, 10)!.seated).toBe(100);
    expect(buildingSeats(two, 20, 10)!.seated).toBe(50);
  });

  it('competes with the homes nearby: a nearer home is seated first, whole', () => {
    const w = town({ two: true, homes: true });
    seat(w);
    expect(landmarkSeats(w, anchor(w), BUILDING_SCHOOL)).toEqual({ seated: 140, residents: 150 });
    for (const x of [17, 18, 19]) expect(w.layers.school[w.grid.idx(x, 10)]).toBe(1);   // every home has its seat
    // The same split from the UI's seating (assignSeats), which every query uses.
    const reaches = w.buildings.filter((b) => b.kind === BUILDING_SCHOOL).map((b) => buildingReach(w, b.tx, b.ty, b.kind));
    const s = assignSeats(w, reaches, 100);
    expect(s.groupSeated[0]).toBe(140);
    expect(s.seated[0] + s.seated[1]).toBe(200);
  });

  it('with no landmark the seating is as before', () => {
    const w = town({ two: true, homes: true });
    w.buildings.splice(w.buildings.findIndex((b) => b.kind === GARDEN), 1);   // as if it were not there (no bulldoze PC)
    const reaches = w.buildings.filter((b) => b.kind === BUILDING_SCHOOL).map((b) => buildingReach(w, b.tx, b.ty, b.kind));
    const s = assignSeats(w, reaches, 100);
    expect(s.groupSeated.length).toBe(0);
    expect(s.seated[0] + s.seated[1]).toBe(60);
  });

  it('the running cost counts the share with a place', () => {
    const w = town();
    seat(w);
    const h = headcountCost(w);
    const n = landmarkNeeds(w, tower(w));
    const residents = Math.round(150 * n.occupancy);
    expect(h.residents[BUILDING_SCHOOL]).toBeCloseTo(residents * 100 / 150, 6);
  });

  it('Inspect shows how many have a place', () => {
    const w = town();
    seat(w);
    expect(tileInfoHtml(w, 11, 11)).toContain('100 of 150 residents have a place');
  });
});
