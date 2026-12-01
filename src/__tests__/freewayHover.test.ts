// The freeway tool's outline before a drag has a direction: a 2×2 block, the smallest real footprint.
// The ramp (2×1) and the freeway end (2×2) outline their real shapes at every turn (the placement they hover is the one placed).

import { describe, it, expect } from 'vitest';
import { landWorld } from './pcTestWorld';
import { freewayHoverTiles } from '../input/freewayHover';
import { placementFor } from '../input/placement';
import { shapeTiles } from '../render/clay/bigBuildings';
import { buildingShape } from '../sim/buildingShapes';
import { BUILDING_FREEWAY_RAMP, BUILDING_FREEWAY_TRUMPET } from '../sim/constants';

describe('freeway hover outline', () => {
  it('is a 2×2 block with the pointer in its north-west corner', () => {
    const w = landWorld(32);
    const t = freewayHoverTiles({ tx: 10, ty: 12 }, w.grid);
    expect(t).toEqual([{ tx: 10, ty: 12 }, { tx: 11, ty: 12 }, { tx: 10, ty: 13 }, { tx: 11, ty: 13 }]);
  });

  it('leaves out tiles off the map at an edge', () => {
    const w = landWorld(32);
    expect(freewayHoverTiles({ tx: 31, ty: 31 }, w.grid)).toEqual([{ tx: 31, ty: 31 }]);
    expect(freewayHoverTiles({ tx: 31, ty: 5 }, w.grid).length).toBe(2);
  });

  it('a ramp outlines 2×1 and a freeway end 2×2, as built, at each turn', () => {
    const w = landWorld(32);
    for (const [kind, n] of [[BUILDING_FREEWAY_RAMP, 2], [BUILDING_FREEWAY_TRUMPET, 4]] as const) for (let rot = 0; rot < 4; rot++) {
      expect(buildingShape(kind, rot).length).toBe(n);
      const a = placementFor(w, kind, 10, 10);
      expect(shapeTiles(kind, a.tx, a.ty, a.rot).length).toBe(n);
    }
  });
});
