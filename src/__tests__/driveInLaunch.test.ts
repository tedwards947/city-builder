// The drive-in theater and its car cruise are live for everyone (1.2, owner 2026-12-29: "ship it"): no debug gate on
// the tool or the card, save version 15, and the sim refuses a start whenever the card offers none.

import { describe, it, expect } from 'vitest';
import type { World } from '../sim/World';
import { BALANCE } from '../data/balance';
import { VERSION } from '../version';
import { SAVE_VERSION, migrate, type SaveRecord } from '../persistence/SaveFormat';
import { serialize, deserialize } from '../persistence/Serializer';
import { BUILDING_DRIVE_IN, ROAD_STREET, ZONE_C } from '../sim/constants';
import { footprintTiles } from '../sim/buildingShapes';
import { cruiseOffered, cruiseOn, startCruise, tickCruise } from '../sim/cruise';
import { cruiseCardShown, cruiseCardSig, cruiseView } from '../ui/CruiseCard';
import { toolbarItems } from '../ui/Toolbar';
const TOOLBAR_ITEMS = toolbarItems();
import { savedCity } from './heldUndoHelper';
import { landWorld } from './pcTestWorld';

const C = BALANCE.cruise;
/** A drive-in at (11, 21) inside a ring of streets, with shops south of it; `ring` false leaves the ring open. */
function town(ring = true): World {
  const w = landWorld(48);
  w.tick = 1000;
  for (let x = 10; x <= 14; x++) { w.setRoad(x, 20, ROAD_STREET); if (ring || x < 14) w.setRoad(x, 24, ROAD_STREET); }
  for (let y = 20; y <= 24; y++) { w.setRoad(10, y, ROAD_STREET); if (ring || y < 24) w.setRoad(14, y, ROAD_STREET); }
  expect(w.placeBuilding(11, 21, BUILDING_DRIVE_IN)).toBe(true);
  for (let x = 10; x <= 14; x++) { const i = w.grid.idx(x, 25); w.layers.zone[i] = ZONE_C; w.layers.devLevel[i] = 2; }
  w.invalidateIndex();
  return w;
}

describe('the drive-in and its cruise, live', () => {
  it('this is 1.2, and the tool has no gate of its own: it is locked by residents like the other unique buildings', () => {
    expect(VERSION).toBe('1.2.0');
    const item = TOOLBAR_ITEMS.find((i) => i.key === 'driveIn')!;
    expect(item.shown).toBeUndefined();
    expect(item.lockedAt).toBeDefined();
    expect(TOOLBAR_ITEMS.find((i) => i.key === 'museum')!.shown).toBeUndefined();
  });

  it('the card shows for any city with a drive-in, never in the practice town', () => {
    const w = town();
    expect(cruiseCardShown(w)).toBe(true);
    expect(cruiseCardShown(landWorld(48))).toBe(false);
    w.tutorial = { step: 0, v: 2 } as never;
    expect(cruiseCardShown(w)).toBe(false);
    expect(startCruise(w)).toBe(false);
  });

  it('the sim refuses a start in every state where the card offers none, with or without a loop named', () => {
    /** The card has no Start: neither the default loop nor any named one may start, and nothing changes. */
    const refused = (w: World, loop: readonly number[] | null) => {
      expect(cruiseView(w)?.buttons ?? []).not.toContain('start');
      const before = savedCity(w);
      expect(startCruise(w)).toBe(false);
      if (loop) expect(startCruise(w, loop)).toBe(false);
      expect(savedCity(w) === before).toBe(true);
    };
    // No drive-in; no loop (the ring is open).
    refused(landWorld(48), null);
    refused(town(false), null);
    // A big event running.
    let w = town();
    const loop = cruiseOffered(w)!;
    w.bigEvent = { kind: 'fair', phase: 'running', session: 0, tallies: [], medal: null } as never;
    refused(w, loop);
    // The practice town.
    w = town(); w.tutorial = { step: 0, v: 2 } as never;
    refused(w, loop);
    // Cars already out; and the year's wait after them, to its last day.
    w = town();
    expect(cruiseView(w)!.buttons).toContain('start');
    expect(startCruise(w, loop)).toBe(true);
    refused(w, loop);
    for (let k = 0; k < C.ticks; k++) { w.tick++; tickCruise(w); }
    expect(cruiseOn(w)).toBe(false);
    refused(w, loop);
    w.tick = 1000 + C.repeatDays * BALANCE.ticksPerDay - 1;
    refused(w, loop);
    w.tick++;
    expect(cruiseView(w)!.buttons).toContain('start');
    // The drive-in gone: the old loop cannot be started by name.
    w = town();
    for (const i of footprintTiles(48, 48, 11, 21, BUILDING_DRIVE_IN, 0)!) w.layers.building[i] = 0;
    w.buildings = []; w.rebuildBuildingIds(); w.invalidateIndex();
    refused(w, loop);
  });
});

describe("the cruise's card keeps up with the map", () => {
  it('draws again when the roads or the layout change, even for a loop of the same length', () => {
    const w = town();
    const a = cruiseCardSig(w);
    expect(cruiseCardSig(w)).toBe(a);
    w.roadNetVersion++;
    const b = cruiseCardSig(w);
    expect(b).not.toBe(a);
    w.invalidateIndex();   // moves the layout key (what the loops are found from)
    w.layoutVersion++;
    expect(cruiseCardSig(w)).not.toBe(b);
  });

  it('a loop found before a road went offers no Start, and says a loop is needed, until the roads are worked out again', () => {
    const w = town();
    const loop = cruiseOffered(w)!;
    const before = cruiseCardSig(w);
    expect(cruiseView(w)!.buttons).toContain('start');
    w.layers.roadClass[loop[3]] = 0;        // gone from the map; the road network not yet rebuilt, so the loop on offer is the old one
    expect(cruiseOffered(w)).toEqual(loop);
    const v = cruiseView(w)!;
    expect(v.buttons).toEqual([]);
    expect(v.loop).toBeNull();
    expect(v.lines).toContain('The drive-in needs a block to circle. Build streets all the way round it.');
    expect(cruiseCardSig(w)).not.toBe(before);
    expect(startCruise(w, loop)).toBe(false);
  });

  it('one day is "1 day"', () => {
    const w = town();
    expect(startCruise(w)).toBe(true);
    w.tick += C.ticks - 3;
    expect(cruiseView(w)!.lines[0]).toBe('The cars are out: 1 day left. The loop is closed to through traffic.');
    for (let k = 0; k < 3; k++) { w.tick++; tickCruise(w); }
    w.tick = 1000 + (C.repeatDays - 1) * BALANCE.ticksPerDay;
    expect(cruiseView(w)!.lines.at(-1)).toMatch(/^Next cruise in 1 day \(about \d+ min\)\.$/);
    w.tick -= BALANCE.ticksPerDay;
    expect(cruiseView(w)!.lines.at(-1)).toMatch(/^Next cruise in 2 days /);
  });
});

describe('save version 15', () => {
  const record = (w: World, version: number): SaveRecord => JSON.parse(JSON.stringify({ version, userId: 'u', slot: 0, meta: { name: 'c' }, snapshot: serialize(w) })) as SaveRecord;

  it('is the current version', () => { expect(SAVE_VERSION).toBe(15); });

  it('a version 14 save loads unchanged, with or without a drive-in', () => {
    for (const w of [landWorld(48), town()]) {
      const v14 = record(w, 14);
      const up = migrate(JSON.parse(JSON.stringify(v14)));
      expect(up.version).toBe(15);
      expect(up.snapshot).toEqual(v14.snapshot);
      const back = deserialize(up.snapshot);
      expect(back.buildings).toEqual(w.buildings);
      expect(Array.from(back.layers.building)).toEqual(Array.from(w.layers.building));
    }
  });

  it('a save made mid-cruise loads with the cars out and ends on time; one made after keeps the wait and the bonus', () => {
    const w = town();
    expect(startCruise(w)).toBe(true);
    for (let k = 0; k < 100; k++) { w.tick++; tickCruise(w); }
    const back = deserialize(migrate(record(w, 15)).snapshot);
    expect(back.cruise).toEqual(w.cruise);
    expect(cruiseOn(back)).toBe(true);
    for (let k = 0; k < C.ticks - 100; k++) { back.tick++; tickCruise(back); }
    expect(cruiseOn(back)).toBe(false);
    const later = deserialize(migrate(record(back, 15)).snapshot);
    expect(cruiseView(later)!.lines).toEqual(cruiseView(back)!.lines);
    expect(cruiseView(later)!.buttons).toEqual([]);
  });
});
