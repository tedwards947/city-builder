// The coverage highlight while placing (input/reachPreview.ts) shows for every kind with a service reach in the
// sim, the bigger parks and the lido as well as the 1×1 park, centred on the pointer and covering the whole footprint.

import { describe, it, expect } from 'vitest';
import { landWorld } from './pcTestWorld';
import { reachPreviewAnchor, builtReachAt } from '../input/reachPreview';
import { computeServiceCoverage, serviceCoverageTiles } from '../sim/systems/ServiceSystem';
import { buildingShape } from '../sim/buildingShapes';
import {
  BUILDING_PARK, BUILDING_MID_PARK, BUILDING_BIG_PARK, BUILDING_BEACH_PARK, BUILDING_LIDO, BUILDING_PLAZA, BUILDING_MUSEUM,
  BUILDING_POLICE, BUILDING_FIRE_HQ, ROAD_STREET,
} from '../sim/constants';

describe('reach preview while placing', () => {
  it('shows for the parks of every size and the lido, as for the 1×1 park and the services', () => {
    const w = landWorld(64);
    for (const kind of [BUILDING_PARK, BUILDING_MID_PARK, BUILDING_BIG_PARK, BUILDING_BEACH_PARK, BUILDING_LIDO, BUILDING_POLICE]) {
      expect(reachPreviewAnchor(w, kind, 30, 30), `kind ${kind}`).not.toBeNull();
    }
  });

  it('not for a building with no service reach, nor a service capstone (the whole city)', () => {
    const w = landWorld(64);
    for (const kind of [BUILDING_PLAZA, BUILDING_MUSEUM, BUILDING_FIRE_HQ]) expect(reachPreviewAnchor(w, kind, 30, 30), `kind ${kind}`).toBeNull();
    expect(reachPreviewAnchor(w, undefined, 30, 30)).toBeNull();
  });

  it('centres a big park on the pointer and covers its whole footprint and the roads in reach', () => {
    const w = landWorld(64);
    for (let x = 20; x <= 60; x++) expect(w.setRoad(x, 33, ROAD_STREET)).toBe(true);   // a street along the 3×3's south side
    const a = reachPreviewAnchor(w, BUILDING_BIG_PARK, 31, 31)!;
    expect(a).toMatchObject({ tx: 30, ty: 30 });
    const covered = computeServiceCoverage(w, a.tx, a.ty, BUILDING_BIG_PARK);
    for (const [dx, dy] of buildingShape(BUILDING_BIG_PARK)) expect(covered.has(w.grid.idx(a.tx + dx, a.ty + dy))).toBe(true);
    expect(covered.has(w.grid.idx(41, 33))).toBe(true);    // 11 tiles along the street from its edge: in reach (12)
    expect(covered.has(w.grid.idx(55, 33))).toBe(false);   // too far
  });

  it('a turned 3×2 park covers from its turned footprint (2×3), placing ghost and standing building alike', () => {
    const w = landWorld(64);
    const kind = BUILDING_BEACH_PARK;
    const cells = (rot: number) => buildingShape(kind, rot).map(([dx, dy]) => w.grid.idx(30 + dx, 30 + dy)).sort((p, q) => p - q);
    expect(cells(1)).not.toEqual(cells(0));
    const own = (covered: Set<number>) => cells(1).every((i) => covered.has(i));
    expect(own(computeServiceCoverage(w, 30, 30, kind, undefined, undefined, 1))).toBe(true);   // the ghost's turn
    expect(own(computeServiceCoverage(w, 30, 30, kind, undefined, undefined, 0))).toBe(false);
    const a = w.grid.idx(30, 30);
    w.layers.building[a] = kind; w.buildingRot[a] = 1;                                           // a standing, turned one
    expect(own(computeServiceCoverage(w, 30, 30, kind))).toBe(true);
    expect(own(new Set(serviceCoverageTiles(w, 30, 30, kind)))).toBe(true);
  });
});

describe('reach of a building clicked with Inspect', () => {
  it('is found from any of its tiles, for the kinds that show it while placing', () => {
    const w = landWorld(64);
    expect(w.placeBuilding(30, 30, BUILDING_BIG_PARK)).toBeTruthy();
    expect(w.placeBuilding(20, 20, BUILDING_POLICE)).toBeTruthy();
    expect(builtReachAt(w, 32, 31)).toEqual({ kind: BUILDING_BIG_PARK, tx: 30, ty: 30, rot: 0 });
    expect(builtReachAt(w, 20, 20)).toEqual({ kind: BUILDING_POLICE, tx: 20, ty: 20, rot: 0 });
  });

  it('is nothing on open land, off the map, or for a building with no reach or a city-wide one', () => {
    const w = landWorld(64);
    expect(w.placeBuilding(30, 30, BUILDING_FIRE_HQ)).toBeTruthy();
    expect(w.placeBuilding(20, 20, BUILDING_PLAZA)).toBeTruthy();
    for (const [x, y] of [[5, 5], [-1, 3], [30, 30], [20, 20]]) expect(builtReachAt(w, x, y), `${x},${y}`).toBeNull();
  });
});
