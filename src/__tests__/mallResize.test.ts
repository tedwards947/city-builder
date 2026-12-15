// The Mega Mall shrank from 6×5 to 5×4 (owner 2026-12-15). A mall saved at the old size is cut down inside its
// old plot on load (persistence/mallResize.ts). Today's code cannot build a 6×5 mall, so the saves here have one
// written in by hand.

import { describe, it, expect } from 'vitest';
import { SAVE_VERSION, migrate, type SaveRecord, type WorldSnapshot } from '../persistence/SaveFormat';
import { deserialize, serialize } from '../persistence/Serializer';
import { shrinkMegaMalls } from '../persistence/mallResize';
import { buildingShape } from '../sim/buildingShapes';
import { BALANCE } from '../data/balance';
import { BUILDING_PARK, ROAD_STREET, ROAD_HIGHWAY } from '../sim/constants';
import { landWorld } from './pcTestWorld';

const MALL = 45, SIZE = 40, AX = 10, AY = 10;
const at = (x: number, y: number) => y * SIZE + x;

/** A saved city with a 6×5 mall at (10, 10)–(15, 14), a park hard against its south-east corner, and `roads`. */
function oldSave(roads: [number, number, number?][] = []): WorldSnapshot {
  const w = landWorld(SIZE);
  expect(w.placeBuilding(16, 15, BUILDING_PARK)).toBe(true);
  for (const [x, y, cls] of roads) expect(w.setRoad(x, y, cls ?? ROAD_STREET)).toBe(true);
  const snap = serialize(w);
  for (let dy = 0; dy < 5; dy++) for (let dx = 0; dx < 6; dx++) snap.layers.building[at(AX + dx, AY + dy)] = MALL;
  snap.layers.visualVariant[at(AX, AY)] = 77;
  snap.buildings.push({ tx: AX, ty: AY, kind: MALL });
  return snap;
}
const column = (x: number): [number, number][] => [10, 11, 12, 13, 14].map((y) => [x, y]);
const row = (y: number): [number, number][] => [10, 11, 12, 13, 14, 15].map((x) => [x, y]);
/** The mall tiles of a snapshot, as "x,y" from the old top-left corner. */
const mallTiles = (s: WorldSnapshot): string[] => {
  const out: string[] = [];
  for (let i = 0; i < s.layers.building.length; i++) if (s.layers.building[i] === MALL) out.push(`${i % SIZE - AX},${Math.floor(i / SIZE) - AY}`);
  return out;
};
const block = (ox: number, oy: number): string[] => {
  const out: string[] = [];
  for (let dy = 0; dy < 4; dy++) for (let dx = 0; dx < 5; dx++) out.push(`${ox + dx},${oy + dy}`);
  return out;
};

describe('the Mega Mall is 5×4', () => {
  it('ships at 5×4 with the same shoppers and visitors', () => {
    expect(BALANCE.landmarks.kinds[MALL]).toMatchObject({ id: 'megaMall', size: [5, 4], capacity: { shoppers: 8000, visitors: 3000 } });
    expect(buildingShape(MALL).length).toBe(20);
  });
});

describe('a mall saved at 6×5', () => {
  it('with no road beside it keeps its top-left corner; the last column and bottom row become empty land', () => {
    const before = oldSave(), after = shrinkMegaMalls(before);
    expect(mallTiles(after).sort()).toEqual(block(0, 0).sort());
    expect(after.buildings.find((b) => b.kind === MALL)).toMatchObject({ tx: AX, ty: AY });
    expect(after.layers.visualVariant[at(AX, AY)]).toBe(77);
    expect(mallTiles(before).length).toBe(30);                    // the input is not changed
    const w = deserialize(after);
    expect(w.buildingTilesAt(AX, AY).length).toBe(20);
    for (const [x, y] of [...column(15), ...row(14)]) {
      expect(w.buildingAt(x, y)).toBeNull();
      expect(w.layers.zone[at(x, y)]).toBe(0);
      expect(w.layers.roadClass[at(x, y)]).toBe(0);
    }
    expect(w.buildingAt(16, 15)?.kind).toBe(BUILDING_PARK);       // its neighbour is untouched
    expect(w.canPlaceBuilding(15, 14, BUILDING_PARK)).toBe(true); // and the land it gave up can be built on
  });

  it('keeps the side its road is on, so it stays reached', () => {
    const cases: { name: string; roads: [number, number, number?][]; ox: number; oy: number }[] = [
      { name: 'east', roads: column(16), ox: 1, oy: 0 },
      { name: 'south', roads: row(15), ox: 0, oy: 1 },
      { name: 'west', roads: column(9), ox: 0, oy: 0 },
      { name: 'north', roads: row(9), ox: 0, oy: 0 },
      { name: 'east and south', roads: [...column(16), ...row(15)], ox: 1, oy: 1 },
    ];
    for (const c of cases) {
      const after = shrinkMegaMalls(oldSave(c.roads));
      expect(mallTiles(after).sort(), c.name).toEqual(block(c.ox, c.oy).sort());
      const w = deserialize(after);
      expect(w.buildingAccessRoads(AX + c.ox, AY + c.oy).length, c.name).toBeGreaterThan(0);
    }
  });

  it('a highway is no way in, so it does not pull the mall over', () => {
    const after = shrinkMegaMalls(oldSave(column(16).map(([x, y]) => [x, y, ROAD_HIGHWAY])));
    expect(mallTiles(after).sort()).toEqual(block(0, 0).sort());
  });

  it('is cut down by the load itself, once: a second pass and a city with no old mall come back as they are', () => {
    const record = { version: SAVE_VERSION, snapshot: oldSave(column(16)) } as unknown as SaveRecord;
    const loaded = migrate(record).snapshot;
    expect(mallTiles(loaded).length).toBe(20);
    expect(shrinkMegaMalls(loaded)).toBe(loaded);
    expect(migrate({ ...record, snapshot: loaded } as unknown as SaveRecord).snapshot).toBe(loaded);
    const none = serialize(landWorld(SIZE));
    expect(shrinkMegaMalls(none)).toBe(none);
    // Saved again and loaded again, it is the same city.
    const again = serialize(deserialize(loaded));
    expect(mallTiles(again).sort()).toEqual(mallTiles(loaded).sort());
    expect(shrinkMegaMalls(again)).toBe(again);
  });
});
