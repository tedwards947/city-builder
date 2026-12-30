// The drive-in's classic car cruise (sim/cruise.ts): the loop's rules, the suggested loop, a cruise from start to end
// (the soft closure, the held tiles through bulldoze, undo and redo, the shop bonus), the yearly wait, big events, saves.

import { describe, it, expect, beforeEach } from 'vitest';
import type { World } from '../sim/World';
import { BALANCE } from '../data/balance';
import { BUILDING_DRIVE_IN, ROAD_AVENUE, ROAD_HIGHWAY, ROAD_NONE, ROAD_STREET, ZONE_C } from '../sim/constants';
import {
  cruiseBlocker, cruiseBonusDays, cruiseCrowd, cruiseDefaultLoop, cruiseOn, cruiseShopTiles, cruiseShow, cruiseWaitDays,
  driveIn, driveInRoads, loopRefusal, loopShops, startCruise, suggestCruiseLoop, tickCruise,
  cruiseOffered, cruiseOffers, cruisePick, loopBusy, nextCruiseOffer, suggestCruiseLoops,
} from '../sim/cruise';
import { cruiseView, cruiseCardSig } from '../ui/CruiseCard';
import { t } from '../i18n';
import { heldForEvent, heldTiles, tickBigEvents, bidBigEvent, startBigEvent, registerBigEvent } from '../sim/bigEvents';
import { roadClosure } from '../sim/TrafficData';
import { EconomySystem } from '../sim/systems/EconomySystem';
import { CommandHistory } from '../commands/CommandHistory';
import { BulldozeCommand } from '../commands/BulldozeCommand';
import { BuildRoadCommand } from '../commands/BuildRoadCommand';
import { serialize, deserialize } from '../persistence/Serializer';
import { FAIR_DEF, COUNTY_FAIR } from '../sim/countyFair';
import { landWorld } from './pcTestWorld';
import { expectUndoRefusedExactly, expectLikeTwin } from './heldUndoHelper';

const C = BALANCE.cruise, DAY = BALANCE.ticksPerDay, SIZE = 48;
let w: World, h: CommandHistory;
const at = (x: number, y: number) => w.grid.idx(x, y);
const xy = (i: number) => [i % SIZE, Math.floor(i / SIZE)];
const shop = (x: number, y: number) => { w.layers.zone[at(x, y)] = ZONE_C; w.layers.devLevel[at(x, y)] = 2; };
/** The ring of streets round the block x 10–14, y 20–24: 16 tiles. */
function ring(): void {
  for (let x = 10; x <= 14; x++) { w.setRoad(x, 20, ROAD_STREET); w.setRoad(x, 24, ROAD_STREET); }
  for (let y = 20; y <= 24; y++) { w.setRoad(10, y, ROAD_STREET); w.setRoad(14, y, ROAD_STREET); }
}
/** A town: the drive-in filling the block inside the ring, five shops south of it, one far away, a street leading off east. */
function town(): void {
  w = landWorld(SIZE);
  w.budget.money = 1_000_000; w.budget.politicalCapital = 500;
  w.tick = 1000;
  ring();
  for (let x = 15; x <= 30; x++) w.setRoad(x, 22, ROAD_STREET);
  expect(w.placeBuilding(11, 21, BUILDING_DRIVE_IN)).toBe(true);
  for (let x = 10; x <= 14; x++) shop(x, 25);
  shop(40, 40);
  w.invalidateIndex();
  h = new CommandHistory(w);
}
const run = (n: number) => { for (let k = 0; k < n; k++) { w.tick++; tickCruise(w); } };

beforeEach(town);

describe('a city with no cruise', () => {
  it('has nothing held, closed or paid, with or without a drive-in', () => {
    expect(w.cruise).toBeNull();
    expect(cruiseOn(w)).toBe(false);
    expect(heldTiles(w)).toEqual([]);
    expect(roadClosure(w)).toBeNull();
    expect(cruiseShopTiles(w)).toBeNull();
    expect(cruiseShow(w)).toBeNull();
    expect(cruiseCrowd(w)).toBe(0);
    expect(serialize(w)).not.toHaveProperty('cruise');
    const bare = landWorld(SIZE);
    expect(driveIn(bare)).toBeNull();
    expect(cruiseBlocker(bare)).toBe('noDriveIn');
    expect(startCruise(bare)).toBe(false);
    expect(bare.cruise).toBeNull();
  });
});

describe('the loop', () => {
  it('is suggested round the block, from the road by the entrance (south)', () => {
    const loop = suggestCruiseLoop(w)!;
    expect(loop.length).toBe(16);
    expect(loopRefusal(w, loop)).toBeNull();
    expect(xy(loop[0])[1]).toBe(24);                       // the south side
    expect(driveInRoads(w)).toContain(loop[0]);
    expect(new Set(loop).size).toBe(16);
    for (let k = 0; k < 16; k++) { const [ax, ay] = xy(loop[k]), [bx, by] = xy(loop[(k + 1) % 16]); expect(Math.abs(ax - bx) + Math.abs(ay - by)).toBe(1); }
    expect(suggestCruiseLoop(w)).toBe(loop);               // cached until the map changes
  });

  it('goes further when the block is too small, and prefers the loop with more shops', () => {
    // A bigger ring beside the first, sharing its east side: the loop round both has more shops on it.
    for (let x = 14; x <= 22; x++) { w.setRoad(x, 16, ROAD_STREET); w.setRoad(x, 28, ROAD_STREET); }
    for (let y = 16; y <= 28; y++) w.setRoad(22, y, ROAD_STREET);
    for (let y = 16; y <= 20; y++) w.setRoad(14, y, ROAD_STREET);
    for (let y = 24; y <= 28; y++) w.setRoad(14, y, ROAD_STREET);
    for (let y = 17; y <= 27; y++) if (y !== 22) shop(23, y);
    w.invalidateIndex();
    const loop = suggestCruiseLoop(w)!;
    expect(loopRefusal(w, loop)).toBeNull();
    expect(loop.length).toBeGreaterThan(16);
    expect(loop.length).toBeLessThanOrEqual(C.lengthMax);
    expect(loop.some((i) => xy(i)[0] === 22)).toBe(true);
    expect(loopShops(w, loop).length).toBeGreaterThan(5);
  });

  it('there is none on a dead-end street: the drive-in needs a block to circle', () => {
    w = landWorld(SIZE);
    for (let x = 5; x <= 30; x++) w.setRoad(x, 24, ROAD_STREET);
    expect(w.placeBuilding(11, 21, BUILDING_DRIVE_IN)).toBe(true);
    expect(driveInRoads(w).length).toBe(3);
    expect(suggestCruiseLoop(w)).toBeNull();
    expect(cruiseBlocker(w)).toBe('noLoop');
    expect(startCruise(w)).toBe(false);
    expect(w.cruise).toBeNull();
  });

  it('a ring of streets round the drive-in alone always does: anywhere on the map, edge included, from any side', () => {
    // The drive-in's top-left tile; its ring is the 16 tiles one out. (1, 1) puts the ring on the map's edge.
    for (const [x, y] of [[1, 1], [SIZE - 4, 1], [1, SIZE - 4], [SIZE - 4, SIZE - 4], [20, 30]]) {
      w = landWorld(SIZE);
      expect(w.placeBuilding(x, y, BUILDING_DRIVE_IN)).toBe(true);
      // Built side by side, the last side closing it: no loop until then, and one as soon as it closes.
      for (let k = -1; k <= 3; k++) { w.setRoad(x + k, y - 1, ROAD_STREET); w.setRoad(x - 1, y + k, ROAD_STREET); }
      for (let k = -1; k <= 2; k++) { w.setRoad(x + k, y + 3, ROAD_STREET); w.setRoad(x + 3, y + k, ROAD_STREET); }
      w.invalidateIndex();
      expect(suggestCruiseLoop(w), `${x},${y} open`).toBeNull();
      expect(cruiseBlocker(w)).toBe('noLoop');
      w.setRoad(x + 3, y + 3, ROAD_STREET);
      w.invalidateIndex();
      const loop = suggestCruiseLoop(w)!;
      expect(loop, `${x},${y}`).not.toBeNull();
      expect(loop.length).toBe(16);
      expect(loopRefusal(w, loop)).toBeNull();
      expect(startCruise(w)).toBe(true);
    }
    // With a street off each side too, the ring is still found.
    for (const [dx, dy] of [[1, 0], [-1, 0], [0, 1], [0, -1]]) {
      w = landWorld(SIZE);
      expect(w.placeBuilding(20, 20, BUILDING_DRIVE_IN)).toBe(true);
      for (let k = -1; k <= 3; k++) { w.setRoad(20 + k, 19, ROAD_STREET); w.setRoad(20 + k, 23, ROAD_STREET); w.setRoad(19, 20 + k, ROAD_STREET); w.setRoad(23, 20 + k, ROAD_STREET); }
      for (let k = 3; k <= 12; k++) w.setRoad(21 + dx * k, 21 + dy * k, ROAD_STREET);
      w.invalidateIndex();
      expect(suggestCruiseLoop(w)?.length, `${dx},${dy}`).toBe(16);
    }
  });

  it('is refused when short, long, open, doubled, on a highway, or away from the drive-in', () => {
    const loop = suggestCruiseLoop(w)!;
    expect(loopRefusal(w, loop.slice(0, 15))).toBe('short');
    expect(loopRefusal(w, [...loop.slice(0, 15), loop[3]])).toBe('twice');
    // Open: the ring with its last tile swapped for one that does not touch the first.
    w.setRoad(30, 23, ROAD_STREET);
    expect(loopRefusal(w, [...loop.slice(0, 15), at(30, 23)])).toBe('open');
    w.layers.roadClass[loop[5]] = ROAD_HIGHWAY;
    expect(loopRefusal(w, loop)).toBe('road');
    w.layers.roadClass[loop[5]] = ROAD_STREET;
    // A ring of its own far from the drive-in.
    const far: number[] = [];
    for (let x = 30; x <= 34; x++) { w.setRoad(x, 30, ROAD_STREET); far.push(at(x, 30)); }
    for (let y = 31; y <= 34; y++) { w.setRoad(34, y, ROAD_STREET); far.push(at(34, y)); }
    for (let x = 33; x >= 30; x--) { w.setRoad(x, 34, ROAD_STREET); far.push(at(x, 34)); }
    for (let y = 33; y >= 31; y--) { w.setRoad(30, y, ROAD_STREET); far.push(at(30, y)); }
    expect(far.length).toBe(16);
    expect(loopRefusal(w, far)).toBe('away');
    // Long: a ring of 44 round the first.
    const big: number[] = [];
    for (let x = 6; x <= 18; x++) { w.setRoad(x, 18, ROAD_STREET); big.push(at(x, 18)); }
    for (let y = 19; y <= 28; y++) { w.setRoad(18, y, ROAD_STREET); big.push(at(18, y)); }
    for (let x = 17; x >= 6; x--) { w.setRoad(x, 28, ROAD_STREET); big.push(at(x, 28)); }
    for (let y = 27; y >= 19; y--) { w.setRoad(6, y, ROAD_STREET); big.push(at(6, y)); }
    expect(big.length).toBe(44);
    expect(loopRefusal(w, big)).toBe('long');
  });
});

describe('a cruise', () => {
  it('starts on the suggested loop, closes it softly, and holds the loop and the drive-in against the bulldozer', () => {
    const loop = suggestCruiseLoop(w)!;
    const money = w.budget.money, pc = w.budget.politicalCapital;
    expect(cruiseBlocker(w)).toBeNull();
    expect(startCruise(w)).toBe(true);
    expect([w.budget.money, w.budget.politicalCapital]).toEqual([money, pc]);   // no bid
    expect(w.cruise).toEqual({ tiles: loop, start: 1000, on: true });
    expect(cruiseBlocker(w)).toBe('on');
    expect(roadClosure(w)).toEqual({ tiles: loop, cost: C.closureCost });
    const show = cruiseShow(w)!;
    expect(show).toEqual({ tiles: loop, anchor: at(11, 21), crowd: 5 / C.crowdShops, start: 1000 });
    expect(cruiseShow(w)).toBe(show);                       // the same object for the whole cruise
    for (const i of loop) expect(heldForEvent(w, i)).toBe(true);
    expect(heldForEvent(w, at(12, 22))).toBe(true);         // the drive-in
    expect(heldForEvent(w, at(20, 22))).toBe(false);        // the street off east
    for (const [x, y] of [xy(loop[3]), [12, 22]]) {
      const cmd = new BulldozeCommand(x, y);
      expect([h.run(cmd), cmd.failReason]).toEqual([false, 'eventOn']);
    }
    expect(h.run(new BulldozeCommand(20, 22))).toBe(true);
    expect(loop.every((i) => w.layers.roadClass[i] === ROAD_STREET)).toBe(true);
    expect(driveIn(w)).not.toBeNull();
  });

  it('undo cannot take a loop road away while cars are out, nor redo; both work again after', () => {
    // The ring's north-west corner is rebuilt by a command (the newest step), and a bulldoze of its south-east corner is undone (waiting to be redone).
    w.setRoad(10, 20, ROAD_NONE);
    expect(h.run(new BuildRoadCommand(10, 20, ROAD_STREET))).toBe(true);
    expect(h.run(new BulldozeCommand(14, 24))).toBe(true);
    expect(h.undo()).toBeNull();
    expect(h.canRedo).toBe(true);
    const roads = () => Array.from(w.layers.roadClass);
    expect(startCruise(w)).toBe(true);
    const before = roads(), purse = [w.budget.money, w.budget.politicalCapital];
    expect(h.redo()).toBe('eventOn');
    expect(h.canRedo).toBe(true);
    expect(h.undo()).toBe('eventOn');
    expect(h.undo()).toBe('eventOn');
    expect(h.canUndo).toBe(true);
    expect(roads()).toEqual(before);
    expect([w.budget.money, w.budget.politicalCapital]).toEqual(purse);
    run(C.ticks);
    expect(cruiseOn(w)).toBe(false);
    expect(h.redo()).toBeNull();
    expect(w.layers.roadClass[at(14, 24)]).toBe(ROAD_NONE);
    expect(h.undo()).toBeNull();
    expect(h.undo()).toBeNull();
    expect(w.layers.roadClass[at(10, 20)]).toBe(ROAD_NONE);
  });

  it('a refused undo leaves no trace: in debt, with a home that grew, the city runs on like a twin that never pressed undo', () => {
    const outcome = (money: number) => (press: boolean) => {
      town();
      w.setRoad(10, 20, ROAD_NONE);
      expect(h.run(new BuildRoadCommand(10, 20, ROAD_STREET))).toBe(true);
      expect(startCruise(w)).toBe(true);
      const home = at(9, 20); w.layers.zone[home] = 1; w.layers.devLevel[home] = 3;   // a home that grew beside the loop's corner
      w.budget.money = money;
      if (press) expectUndoRefusedExactly(w, h);
      run(C.ticks);
      expect(cruiseOn(w)).toBe(false);
      expect(h.undo()).toBeNull();
      expect(w.layers.roadClass[at(10, 20)]).toBe(ROAD_NONE);
      return { w, h };
    };
    for (const money of [-500, 0, 100_000]) expectLikeTwin(outcome(money));
  });

  it('is over after its two minutes: nothing held or closed, and the next is a year after the start', () => {
    const over: unknown[] = [];
    w.events.on('cruiseOver', (p) => over.push(p));
    expect(startCruise(w)).toBe(true);
    const loop = [...w.cruise!.tiles];
    run(C.ticks - 1);
    expect(cruiseOn(w)).toBe(true);
    expect(over).toEqual([]);
    run(1);
    expect(cruiseOn(w)).toBe(false);
    expect(over).toEqual([{ shops: 5, days: C.bonusDays }]);
    expect(heldTiles(w)).toEqual([]);
    expect(roadClosure(w)).toBeNull();
    expect(cruiseShow(w)).toBeNull();
    expect(cruiseBlocker(w)).toBe('wait');
    expect(cruiseWaitDays(w)).toBe(C.repeatDays - C.ticks / DAY);
    expect(startCruise(w)).toBe(false);
    w.tick = 1000 + C.repeatDays * DAY - 1;
    expect(cruiseBlocker(w)).toBe('wait');
    w.tick++;
    expect(cruiseBlocker(w)).toBeNull();
    // Last year's loop is the default; a loop that no longer holds gives way to the suggested one.
    expect(cruiseDefaultLoop(w)).toEqual(loop);
    expect(startCruise(w)).toBe(true);
    expect(w.cruise).toEqual({ tiles: loop, start: w.tick, on: true });
  });

  it('takes a drawn loop, turned to start by the drive-in, and refuses one that is not allowed', () => {
    const loop = suggestCruiseLoop(w)!;
    const turned = [...loop.slice(6), ...loop.slice(0, 6)].reverse();
    expect(startCruise(w, loop.slice(0, 12))).toBe(false);
    expect(w.cruise).toBeNull();
    expect(startCruise(w, turned)).toBe(true);
    expect(driveInRoads(w)).toContain(w.cruise!.tiles[0]);
    expect([...w.cruise!.tiles].sort()).toEqual([...loop].sort());
    expect(loopRefusal(w, w.cruise!.tiles)).toBeNull();
  });

  it('pays shops within two tiles of the loop a tenth more for 90 days, and no other shop', () => {
    const tax = () => { w.invalidateIndex(); w.pinIndex(); try { new EconomySystem().update(w); } finally { w.unpinIndex(); } return w.budget.income; };
    const base = tax();
    expect(base).toBeGreaterThan(0);
    expect(startCruise(w)).toBe(true);
    const mask = cruiseShopTiles(w)!;
    for (let x = 10; x <= 14; x++) expect(mask[at(x, 25)]).toBe(1);
    expect(mask[at(40, 40)]).toBe(0);
    expect(mask.reduce((s, v) => s + v, 0)).toBe(5);
    // Six shops alike: five of them a tenth more.
    expect(tax()).toBeCloseTo(base * (1 + C.shopBonus * 5 / 6), 6);
    expect(cruiseBonusDays(w)).toBe(C.bonusDays);
    // The 90 days run from the END of the cruise: all of them are left the moment the cars are back.
    run(C.ticks);
    expect(cruiseOn(w)).toBe(false);
    expect(cruiseBonusDays(w)).toBe(C.bonusDays);
    expect(tax()).toBeCloseTo(base * (1 + C.shopBonus * 5 / 6), 6);
    w.tick = 1000 + C.ticks + C.bonusDays * DAY - 1;
    expect(cruiseShopTiles(w)).not.toBeNull();
    w.tick++;
    expect(cruiseBonusDays(w)).toBe(0);
    expect(cruiseShopTiles(w)).toBeNull();
    expect(tax()).toBeCloseTo(base, 6);
  });

  it('a loop road cannot be made a highway while cars are out (it can be widened to an avenue), and can after', () => {
    expect(startCruise(w)).toBe(true);
    const [x, y] = xy(w.cruise!.tiles[5]), i = w.cruise!.tiles[5];
    const money = w.budget.money;
    const hw = new BuildRoadCommand(x, y, ROAD_HIGHWAY);
    expect([h.run(hw), hw.failReason]).toEqual([false, 'eventOn']);
    expect(w.layers.roadClass[i]).toBe(ROAD_STREET);
    expect(w.budget.money).toBe(money);
    expect(h.run(new BuildRoadCommand(x, y, ROAD_AVENUE))).toBe(true);
    run(5);
    expect(cruiseOn(w)).toBe(true);
    run(C.ticks);
    expect(h.run(new BuildRoadCommand(x, y, ROAD_HIGHWAY))).toBe(true);
  });

  it('a save edited by hand cannot throw or hold the city: tiles that are no list, a start in the future', () => {
    expect(startCruise(w)).toBe(true);
    for (const tiles of [5, {}, null, 'x']) {
      const snap = JSON.parse(JSON.stringify(serialize(w)));
      snap.cruise.tiles = tiles;
      const back = deserialize(snap);
      expect(cruiseOn(back)).toBe(false);
      expect(heldTiles(back)).toEqual([]);
    }
    const snap = JSON.parse(JSON.stringify(serialize(w)));
    snap.cruise.start = w.tick + 1_000_000;
    const back = deserialize(snap);
    expect(back.cruise!.start).toBe(back.tick);
    for (let k = 0; k < C.ticks; k++) { back.tick++; tickCruise(back); }
    expect(cruiseOn(back)).toBe(false);
  });

  it('saves and loads, on or over; a loop off the map is dropped', () => {
    expect(startCruise(w)).toBe(true);
    run(10);
    const back = deserialize(JSON.parse(JSON.stringify(serialize(w))));
    expect(back.cruise).toEqual(w.cruise);
    expect(back.cruise).not.toBe(w.cruise);
    expect(cruiseOn(back)).toBe(true);
    expect(heldTiles(back).length).toBe(16 + 9);
    const snap = JSON.parse(JSON.stringify(serialize(w)));
    snap.cruise.tiles[2] = SIZE * SIZE + 5;
    expect(deserialize(snap).cruise).toBeNull();
    delete snap.cruise;
    expect(deserialize(snap).cruise).toBeNull();
  });
});

describe('a cruise and the big events', () => {
  function fairReady(): void {
    registerBigEvent(FAIR_DEF);
    w.stats.population = COUNTY_FAIR.minPopulation; w.politics.peakPopulation = w.stats.population;
    w.budget.money = 50_000_000; w.budget.politicalCapital = 5000;
  }

  it('does not start while a big event runs', () => {
    w.bigEvent = { kind: 'fair', phase: 'running' } as never;
    expect(cruiseBlocker(w)).toBe('eventOn');
    expect(startCruise(w)).toBe(false);
    w.bigEvent = { kind: 'fair', phase: 'preparing' } as never;
    expect(cruiseBlocker(w)).toBeNull();
  });

  it('a big event\'s session waits for the cruise to end', () => {
    fairReady();
    expect(bidBigEvent(w, 'fair')).toBe(true);
    expect(w.placeBuilding(30, 26, 104)).toBe(true);        // the fairground, by the street going east
    for (let y = 23; y <= 25; y++) w.setRoad(30, y, ROAD_STREET);
    expect(startCruise(w)).toBe(true);
    expect(startBigEvent(w)).toBe(true);
    const e = w.bigEvent!;
    w.tick = Math.max(w.tick, e.nextStart);
    tickBigEvents(w);
    expect(e.tallies[0].start).toBe(-1);                    // the cruise is on: the fair's first day waits
    w.cruise!.on = false;
    tickBigEvents(w);
    expect(e.tallies[0].start).toBe(w.tick);
  });
});

describe('the card', () => {
  /** A second and third block east and south of the drive-in's, so there are loops that are clearly different. */
  function blocks(): void {
    for (let x = 14; x <= 22; x++) { w.setRoad(x, 16, ROAD_STREET); w.setRoad(x, 28, ROAD_STREET); }
    for (let y = 16; y <= 28; y++) { w.setRoad(22, y, ROAD_STREET); w.setRoad(14, y, ROAD_STREET); }
    for (let y = 17; y <= 27; y++) if (y !== 22) shop(23, y);
    w.invalidateIndex();
  }

  it('with no loop names the fix, and offers nothing', () => {
    w = landWorld(SIZE);
    expect(cruiseView(w)).toBeNull();                       // no drive-in: no card
    for (let x = 5; x <= 30; x++) w.setRoad(x, 24, ROAD_STREET);
    expect(w.placeBuilding(11, 21, BUILDING_DRIVE_IN)).toBe(true);
    const v = cruiseView(w)!;
    expect(v.lines).toContain(t('ui.cruise.noLoop'));
    expect(v.buttons).toEqual([]);
  });

  it('with one loop offers Show and Start, and no other loop', () => {
    expect(cruiseOffers(w).length).toBe(1);
    const v = cruiseView(w)!;
    expect(v.buttons).toEqual(['show', 'start']);
    expect(v.lines).toContain(t('ui.cruise.loop', { tiles: 16, shops: 5 }));
    expect(v.lines).not.toContain(t('ui.cruise.busy'));
    for (const i of v.loop!.slice(0, 3)) w.layers.congestion[i] = 200;
    expect(loopBusy(w, v.loop!)).toBe(true);
    expect(cruiseView(w)!.lines).toContain(t('ui.cruise.busy'));
  });

  it('steps through loops that are clearly different and comes round to the first', () => {
    blocks();
    const offers = cruiseOffers(w);
    expect(offers).toBe(suggestCruiseLoops(w));
    expect(offers.length).toBeGreaterThan(1);
    expect(offers.length).toBeLessThanOrEqual(C.offers);
    for (let a = 0; a < offers.length; a++) {
      expect(loopRefusal(w, offers[a])).toBeNull();
      for (let b = 0; b < a; b++) {
        const shared = offers[a].filter((i) => offers[b].includes(i)).length;
        expect(shared).toBeLessThanOrEqual(C.differShare * Math.max(offers[a].length, offers[b].length));
      }
    }
    // A loop with no shops comes only after every loop with some.
    const shops = offers.map((o) => loopShops(w, o).length);
    for (let k = 1; k < shops.length; k++) if (shops[k] > 0) expect(shops[k - 1]).toBeGreaterThan(0);
    expect(cruiseView(w)!.buttons).toEqual(['show', 'another', 'start']);
    const sigs = new Set<string>();
    for (let k = 0; k < offers.length; k++) {
      expect(cruisePick(w)).toBe(k);
      expect(cruiseOffered(w)).toBe(offers[k]);
      expect(cruiseView(w)!.lines.some((l) => l.startsWith(t('ui.cruise.loopOf', { k: k + 1, n: offers.length })))).toBe(true);
      sigs.add(cruiseCardSig(w));
      nextCruiseOffer(w);
    }
    expect(sigs.size).toBe(offers.length);
    expect(cruisePick(w)).toBe(0);
    // The loop picked is the one that runs, and next year it is the first on offer.
    nextCruiseOffer(w);
    const picked = cruiseOffered(w)!;
    expect(startCruise(w, picked)).toBe(true);
    expect(w.cruise!.tiles).toEqual(picked);
    expect(cruiseView(w)!.buttons).toEqual(['show']);
    run(C.ticks);
    expect(cruiseView(w)!.buttons).toEqual([]);            // waiting for next year
    expect(cruiseView(w)!.lines.length).toBe(2);           // the bonus and the wait
    w.tick = w.cruise!.start + C.repeatDays * DAY;
    expect(cruisePick(w)).toBe(0);
    expect(cruiseOffered(w)).toEqual(picked);
  });

  it('offers no start while a big event runs', () => {
    w.bigEvent = { kind: 'fair', phase: 'running' } as never;
    const v = cruiseView(w)!;
    expect(v.buttons).toEqual(['show']);
    expect(v.lines).toContain(t('ui.cruise.eventOn'));
  });
});

describe('a road laid while the card is up', () => {
  it('far from the drive-in, keeps the loops found (the search is the costly part)', () => {
    w = landWorld(128);
    w.budget.money = 1_000_000; w.budget.politicalCapital = 500;
    ring();
    expect(w.placeBuilding(11, 21, BUILDING_DRIVE_IN)).toBe(true);
    const loops = suggestCruiseLoops(w);
    expect(loops.length).toBeGreaterThan(0);
    w.setRoad(100, 100, ROAD_STREET);
    expect(suggestCruiseLoops(w)).toBe(loops);
    w.setRoad(15, 22, ROAD_STREET);
    expect(suggestCruiseLoops(w)).not.toBe(loops);
  });
});
