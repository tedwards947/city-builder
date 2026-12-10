// The subway cross station (RAIL_DESIGN.md "Cross station"): two subway lines cross under one entrance. Straight
// through on either line: no junction delay, full capacity. Changing lines: BALANCE.rail.crossStation.transferTime.

import { describe, it, expect, afterEach } from 'vitest';
import { World } from '../sim/World';
import { TransitSystem } from '../sim/systems/TransitSystem';
import { railCapacity, railVolume } from '../sim/TrafficData';
import { railLinks, trackBlocker, stationPeak } from '../sim/rail';
import { stationPlatform, platformSides, platformLevel, placementRules, isSubwayStation } from '../sim/buildingShapes';
import { BUILDING_SUBWAY_CROSS, BUILDING_SUBWAY_STATION, RAIL_SUBWAY, ROAD_STREET, ZONE_I, ZONE_R } from '../sim/constants';
import { BALANCE } from '../data/balance';
import { CommandHistory } from '../commands/CommandHistory';
import { PlaceBuildingCommand } from '../commands/PlaceBuildingCommand';
import { BulldozeCommand } from '../commands/BulldozeCommand';
import { landWorld } from './pcTestWorld';
import { tileInfoHtml } from '../ui/TileInfoPanel';
import { loadParams } from '../ui/loadLine';
import { t as t0 } from '../i18n';
import { buildRuns } from '../render/clay/trainRuns';
import { buildNet } from '../render/clay/trainNet';

const T = BALANCE.transit as unknown as { flowInterval: number; buildings: Record<number, unknown> };
const RL = BALANCE.rail as unknown as { capacity: number; boardTime: number; junction4: { delay: number; capacityMult: number }; crossStation: { transferTime: number } };
const shippedTransfer = RL.crossStation.transferTime, shippedRows = T.buildings;
afterEach(() => { RL.crossStation.transferTime = shippedTransfer; T.buildings = shippedRows; });

const X = 30, Y = 30;   // where the two lines cross
const TILE = 1 / BALANCE.rail.speedMult;   // the time of one tile of track
let w: World;
const idx = (x: number, y: number) => w.grid.idx(x, y);
const zone = (x: number, y: number, z: number, level: number) => { w.layers.zone[idx(x, y)] = z; w.layers.devLevel[idx(x, y)] = level; w.layers.landValue[idx(x, y)] = 128; };
const subway = (x0: number, y0: number, x1: number, y1: number) => {
  for (let y = y0; y <= y1; y++) for (let x = x0; x <= x1; x++) if (!(w.layers.rail[idx(x, y)] & RAIL_SUBWAY)) expect(w.layTrack(x, y, RAIL_SUBWAY)).toBe(true);
};
const street = (x0: number, y: number, x1: number) => { for (let x = x0; x <= x1; x++) expect(w.setRoad(x, y, ROAD_STREET)).toBe(true); };
const traffic = () => {
  const transit = new TransitSystem();
  for (let k = 1; k <= 14; k++) { w.tick = k * T.flowInterval; transit.update(w); }
  return w.traffic!;
};
const HOME_ROAD = () => idx(5, 29);

/** Homes in the WEST: a subway station at (6, 30), platform x 5–7, a street along y = 29 and six level-2 homes north of it. */
function west(): void {
  expect(w.placeBuilding(6, Y, BUILDING_SUBWAY_STATION, 0)).toBe(true);
  street(2, 29, 10);
  for (let x = 3; x <= 8; x++) zone(x, 28, ZONE_R, 2);
}
/** Industry in the EAST: a subway station at (54, 30), a street along y = 29. */
function east(): void {
  expect(w.placeBuilding(54, Y, BUILDING_SUBWAY_STATION, 0)).toBe(true);
  street(50, 29, 58);
  for (let x = 52; x <= 56; x++) zone(x, 28, ZONE_I, 3);
}
/** Industry in the SOUTH: a subway station at (30, 54) turned north–south, a street east of its entrance. */
function south(): void {
  expect(w.placeBuilding(X, 54, BUILDING_SUBWAY_STATION, 1)).toBe(true);
  street(31, 54, 37);
  for (let x = 33; x <= 36; x++) zone(x, 53, ZONE_I, 3);
}
const lineWE = () => subway(8, Y, 52, Y);
const lineNS = () => subway(X, 8, X, 52);
const cross = () => expect(w.placeBuilding(X, Y, BUILDING_SUBWAY_CROSS)).toBe(true);
const fresh = () => { T.buildings = {}; w = landWorld(64); };

describe('the cross station: shape and placement', () => {
  it('is a subway station with a plus of five platform tiles, the same every way round', () => {
    expect(isSubwayStation(BUILDING_SUBWAY_CROSS)).toBe(true);
    expect(platformLevel(BUILDING_SUBWAY_CROSS)).toBe(RAIL_SUBWAY);
    expect(placementRules(BUILDING_SUBWAY_CROSS).noRotation).toBe(true);
    expect(stationPlatform(BUILDING_SUBWAY_CROSS).map((p) => p.join())).toEqual(['-1,0', '0,0', '1,0', '0,-1', '0,1']);
    // Beside its platforms: the four corners. Straight on from the four ends is free.
    expect(platformSides(BUILDING_SUBWAY_CROSS).map((p) => p.join()).sort()).toEqual(['-1,-1', '-1,1', '1,-1', '1,1']);
    // The plain station's sides are as they were.
    expect(platformSides(BUILDING_SUBWAY_STATION, 0).map((p) => p.join()).sort()).toEqual(['-1,-1', '-1,1', '0,-1', '0,1', '1,-1', '1,1']);
    expect(BALANCE.buildings[BUILDING_SUBWAY_CROSS]).toEqual({ cost: 120000, maintenance: 60 });
  });

  it('digs its five tiles, holds them, and keeps subway track out of its corners', () => {
    fresh();
    cross();
    for (const [dx, dy] of [[0, 0], [-1, 0], [1, 0], [0, -1], [0, 1]]) expect(w.layers.rail[idx(X + dx, Y + dy)] & RAIL_SUBWAY).toBe(RAIL_SUBWAY);
    expect(railLinks(w, idx(X, Y), RAIL_SUBWAY)).toBe(15);
    expect(w.removeSubway(X, Y - 1)).toBe(false);
    expect(trackBlocker(w, X + 1, Y + 1, RAIL_SUBWAY)).toBe('blocked');
    expect(trackBlocker(w, X + 2, Y, RAIL_SUBWAY)).toBeNull();
    expect(trackBlocker(w, X, Y - 2, RAIL_SUBWAY)).toBeNull();
  });

  it('goes on a crossing that is already there, and not where track runs through a corner', () => {
    fresh();
    lineWE(); lineNS();
    expect(w.checkPlacement(X, Y, BUILDING_SUBWAY_CROSS).ok).toBe(true);
    subway(X + 1, Y + 1, X + 1, Y + 1);
    expect(w.checkPlacement(X, Y, BUILDING_SUBWAY_CROSS).ok).toBe(false);
  });

  it('undo fills in only what it dug; the bulldozer takes the entrance and leaves the tunnels', () => {
    fresh();
    subway(X - 3, Y, X + 3, Y);
    const before = Array.from(w.layers.rail);
    const history = new CommandHistory(w);
    w.budget.money = 1_000_000;
    expect(history.run(new PlaceBuildingCommand(X, Y, BUILDING_SUBWAY_CROSS, 0))).toBe(true);
    expect(w.budget.money).toBe(1_000_000 - 120000);
    expect(w.layers.rail[idx(X, Y + 1)] & RAIL_SUBWAY).toBe(RAIL_SUBWAY);
    history.undo();
    expect(Array.from(w.layers.rail)).toEqual(before);
    expect(w.buildings.length).toBe(0);
    history.redo();
    expect(history.run(new BulldozeCommand(X, Y))).toBe(true);
    expect(w.buildings.length).toBe(0);
    expect(w.layers.rail[idx(X, Y + 1)] & RAIL_SUBWAY).toBe(RAIL_SUBWAY);
    expect(w.removeSubway(X, Y + 1)).toBe(true);                             // no longer held
  });
});

describe('the cross station: riders', () => {
  /** Travel time from the western homes to work, with the crossing built by `at`. */
  const time = (build: () => void, at: () => void): number => {
    fresh();
    build(); at();
    const t = traffic();
    expect(t.jobs.field.stranded).toBe(0);
    return t.jobs.field.dist[HOME_ROAD()];
  };

  it('straight through costs no junction delay, and each line keeps its full capacity', () => {
    const through = () => { west(); east(); lineWE(); };
    const plain = time(through, () => {});                                    // one line, nothing crossing it
    const junction = time(through, lineNS);                                   // a 4-way junction
    const d = w.traffic!;
    expect(railCapacity(d, idx(X, Y), RAIL_SUBWAY)).toBeCloseTo(RL.capacity * RL.junction4.capacityMult, 3);
    expect(junction).toBeCloseTo(plain + RL.junction4.delay, 1);
    const station = time(through, () => { lineNS(); cross(); });
    expect(station).toBeCloseTo(plain, 1);
    const t = w.traffic!;
    for (const [dx, dy] of [[0, 0], [-1, 0], [1, 0], [0, -1], [0, 1]]) expect(railCapacity(t, idx(X + dx, Y + dy), RAIL_SUBWAY)).toBe(RL.capacity);
    expect(railVolume(t, idx(X, Y), RAIL_SUBWAY)).toBeGreaterThan(1);
    expect(railVolume(t, idx(X, Y - 1), RAIL_SUBWAY)).toBeLessThan(0.01);     // nobody on the other line
  });

  it('the north–south line also runs straight through', () => {
    // Homes in the west ride to the crossing, where the only way on is south: so compare two southern trips.
    const build = () => { west(); south(); subway(8, Y, X - 2, Y); subway(X, Y + 2, X, 52); };
    const bend = time(build, () => { subway(X - 1, Y, X, Y); subway(X, Y + 1, X, Y + 1); });   // a plain bend, no station
    const station = time(build, cross);
    expect(station - bend).toBeCloseTo(RL.crossStation.transferTime + TILE, 1);   // the change, and the other line's tile under the entrance
    // North to south through the station: a second world, homes moved to a station in the north.
    const ns = (at: () => void) => {
      fresh();
      expect(w.placeBuilding(X, 6, BUILDING_SUBWAY_STATION, 1)).toBe(true);
      street(31, 6, 37);
      for (let x = 32; x <= 36; x++) zone(x, 5, ZONE_R, 2);
      south(); subway(X, 8, X, 52); at();
      const t = traffic();
      expect(t.jobs.field.stranded).toBe(0);
      return t.jobs.field.dist[idx(33, 6)];
    };
    const plain = ns(() => {});
    const crossed = ns(() => { subway(X - 6, Y, X + 6, Y); cross(); });
    expect(crossed).toBeCloseTo(plain, 1);
    const t = w.traffic!;
    expect(railVolume(t, idx(X, Y - 1), RAIL_SUBWAY)).toBeGreaterThan(1);
    expect(railVolume(t, idx(X, Y + 1), RAIL_SUBWAY)).toBeGreaterThan(1);
    expect(railVolume(t, idx(X - 1, Y), RAIL_SUBWAY)).toBeLessThan(0.01);
    expect(stationPeak(w, X, Y)!.riders).toBeGreaterThan(1);                  // Inspect shows the busier line
  });

  it('changing lines takes the transfer time, less than a 4-way junction, and follows the tuning', () => {
    const build = () => { west(); south(); lineWE(); lineNS(); };
    const junction = time(build, () => {});
    const station = time(build, cross);
    expect(RL.crossStation.transferTime).toBe(2);
    expect(junction - station).toBeCloseTo(RL.junction4.delay - RL.crossStation.transferTime - TILE, 1);
    const t = w.traffic!;
    expect(railVolume(t, idx(X - 1, Y), RAIL_SUBWAY)).toBeGreaterThan(1);
    expect(railVolume(t, idx(X, Y + 1), RAIL_SUBWAY)).toBeGreaterThan(1);
    expect(railVolume(t, idx(X + 1, Y), RAIL_SUBWAY)).toBeLessThan(0.01);
    expect(railVolume(t, idx(X, Y - 1), RAIL_SUBWAY)).toBeLessThan(0.01);
    RL.crossStation.transferTime = 5;
    expect(time(build, cross)).toBeCloseTo(station + 3, 1);
  });

  it('Inspect shows both lines together, against both lines\' capacity', () => {
    const build = () => { west(); south(); lineWE(); lineNS(); };
    time(build, cross);
    const t = w.traffic!, peak = (a: number, b: number) => (railVolume(t, a, RAIL_SUBWAY) >= railVolume(t, b, RAIL_SUBWAY) ? a : b);
    const we = peak(idx(X - 1, Y), idx(X + 1, Y)), ns = peak(idx(X, Y - 1), idx(X, Y + 1));
    const riders = railVolume(t, we, RAIL_SUBWAY) + railVolume(t, ns, RAIL_SUBWAY), capacity = railCapacity(t, we, RAIL_SUBWAY) + railCapacity(t, ns, RAIL_SUBWAY);
    expect(railVolume(t, we, RAIL_SUBWAY)).toBeGreaterThan(1);
    expect(railVolume(t, ns, RAIL_SUBWAY)).toBeGreaterThan(1);
    const html = tileInfoHtml(w, X, Y);
    expect(html).toContain(t0('ui.tileInfo.railRiders', loadParams(riders, capacity)));
    expect(html).toContain(' of ' + Math.round(capacity).toLocaleString('en-US') + ' riders');
  });

  it('riders board either line at its entrance for the boarding time alone', () => {
    // Homes at the crossing; work in the south, then in the east. Against a plain station on that line.
    const homes = () => { street(X + 1, Y - 1, X + 6); expect(w.setRoad(X + 1, Y, ROAD_STREET)).toBe(true); for (let x = X + 2; x <= X + 6; x++) zone(x, Y - 2, ZONE_R, 2); };
    const from = (dest: () => void, line: () => void, at: () => void): number => {
      fresh();
      homes(); dest(); line(); at();
      const t = traffic();
      expect(t.jobs.field.stranded).toBe(0);
      return t.jobs.field.dist[idx(X + 1, Y)];
    };
    const southPlain = from(south, () => subway(X, Y, X, 52), () => expect(w.placeBuilding(X, Y, BUILDING_SUBWAY_STATION, 1)).toBe(true));
    const southCross = from(south, () => subway(X, Y, X, 52), cross);
    expect(southCross).toBeCloseTo(southPlain, 1);
    expect(w.traffic!.rail.stations.find((s) => s.anchor === idx(X, Y))!.boardings).toBeGreaterThan(1);
    const eastPlain = from(east, () => subway(X, Y, 52, Y), () => expect(w.placeBuilding(X, Y, BUILDING_SUBWAY_STATION, 0)).toBe(true));
    const eastCross = from(east, () => subway(X, Y, 52, Y), cross);
    expect(eastCross).toBeCloseTo(eastPlain, 1);
  });
});

describe('the cross station: trains drawn (render/clay/trainRuns.ts)', () => {
  it('runs each line straight through the middle, stopping there, with no junction to wait at', () => {
    fresh(); lineWE(); lineNS(); cross();
    const runs = buildRuns(w, RAIL_SUBWAY), mid = idx(X, Y);
    expect(runs.length).toBe(2);
    for (const r of runs) {
      expect(r.tiles).toContain(mid);
      expect(r.tiles.length).toBe(45);   // end to end, 8..52
      const k = r.tiles.indexOf(mid);
      expect(r.stop).toBeCloseTo(k, 5);  // the station's middle
    }
    expect(buildNet(w).some((e) => e.junction === mid)).toBe(false);
  });

  it('a plain four-way subway junction is still a junction', () => {
    fresh(); lineWE(); lineNS();
    expect(buildRuns(w, RAIL_SUBWAY).length).toBe(4);
  });
});
