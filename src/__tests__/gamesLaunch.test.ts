// The Herculean Games live for every player (owner, 2026-12-29: "let's call this 1.1"): no ?debug=true anywhere.
// The card from 100k, never in the practice town; the buildings refused by the place command outside their time
// (not only hidden by the toolbar); save version 14, with a version 13 save loading unchanged, Games and all.

import { describe, it, expect, beforeEach } from 'vitest';
import { World } from '../sim/World';
import { bigEventDebug, bidBigEvent, bidBlocker, cleanLoadedBigEvent, setBigEventDebug, type BigEventState } from '../sim/bigEvents';
import { GAMES_DEF } from '../sim/games';
import { gamesBuildingAllowed } from '../sim/gamesVenues';
import { gamesCardShown } from '../ui/gamesView';
import { BALANCE } from '../data/balance';
import { BUILDING_AQUATICS, BUILDING_ARENA, BUILDING_VILLAGE, BUILDING_GAMES_MONUMENT, BUILDING_PARK, ROAD_AVENUE, ROAD_STREET, ZONE_R } from '../sim/constants';
import { CommandHistory } from '../commands/CommandHistory';
import { PlaceBuildingCommand } from '../commands/PlaceBuildingCommand';
import { BuildRoadCommand } from '../commands/BuildRoadCommand';
import { serialize, deserialize } from '../persistence/Serializer';
import { SAVE_VERSION, migrate, NewerSaveError, type SaveRecord } from '../persistence/SaveFormat';
import { VERSION } from '../version';
import { landWorld } from './pcTestWorld';
import { expectUndoRefusedExactly, expectLikeTwin } from './heldUndoHelper';

const MIN = BALANCE.games.minPopulation;
beforeEach(() => setBigEventDebug(false));

function city(): { w: World; h: CommandHistory } {
  const w = landWorld(64);
  w.budget.money = 1e9; w.budget.politicalCapital = 1e6;
  w.stats.population = MIN;
  for (let x = 2; x <= 60; x++) w.setRoad(x, 30, ROAD_AVENUE);
  return { w, h: new CommandHistory(w) };
}
const place = (h: CommandHistory, kind: number, x = 4, y = 31) => { const c = new PlaceBuildingCommand(x, y, kind); return { ok: h.run(c), why: c.failReason }; };

describe('the Herculean Games, live', () => {
  it('need no debug, and this is 1.1', () => {
    expect(bigEventDebug()).toBe(false);
    expect(GAMES_DEF.debugOnly).toBeFalsy();
    expect(VERSION >= '1.1').toBe(true);
  });

  it('show their card from 100k, never below and never in the practice town', () => {
    const w = new World(32, 32, 1);
    w.stats.population = MIN - 1;
    expect(gamesCardShown(w)).toBe(false);
    expect(bidBlocker(w, 'games')).toBe('population');
    w.stats.population = MIN;
    expect(gamesCardShown(w)).toBe(true);
    w.tutorial = { step: 0, v: 2 } as never;
    expect(gamesCardShown(w)).toBe(false);
  });

  it('the place command refuses every Games building before a bid, whatever tool asked', () => {
    const { w, h } = city();
    for (const kind of [BUILDING_AQUATICS, BUILDING_ARENA, BUILDING_VILLAGE]) {
      expect(gamesBuildingAllowed(w, kind)).toBe(false);
      expect(place(h, kind)).toEqual({ ok: false, why: 'gamesLocked' });
    }
    expect(place(h, BUILDING_GAMES_MONUMENT)).toEqual({ ok: false, why: 'needsGamesMedal' });
    expect(w.buildings.length).toBe(0);
    expect(w.budget.money).toBe(1e9);
    expect(place(h, BUILDING_PARK).ok).toBe(true);   // any other building as before
  });

  it('after the bid they are placed; undone and redone; and a placing undone is not redone once its time has passed', () => {
    const { w, h } = city();
    expect(bidBigEvent(w, 'games')).toBe(true);
    expect(place(h, BUILDING_AQUATICS, 4).ok).toBe(true);
    expect(place(h, BUILDING_VILLAGE, 20).ok).toBe(true);
    h.undo();
    expect(w.buildings.some((b) => b.kind === BUILDING_VILLAGE)).toBe(false);
    h.redo();
    expect(w.buildings.some((b) => b.kind === BUILDING_VILLAGE)).toBe(true);
    h.undo();
    // The Games begin: no village may be placed now, by redo either.
    w.bigEvent!.phase = 'running';
    h.redo();
    expect(w.buildings.some((b) => b.kind === BUILDING_VILLAGE)).toBe(false);
    expect(place(h, BUILDING_VILLAGE, 20)).toEqual({ ok: false, why: 'gamesLocked' });
    // The pool and the arena stay public buildings for good.
    w.bigEvent = null;
    w.bigEventLog.games = { tick: w.tick, medal: null, held: 1 };
    expect(place(h, BUILDING_ARENA, 40).ok).toBe(true);
  });
});

// CITY-ONCALL on #1172: an undo that a Games under way refuses puts the step back by executing it again; the gate
// above must not refuse that, or the undo stands, the village goes and its price comes back.
describe('undo while the Games run', () => {
  const has = (w: World, kind: number) => w.buildings.some((b) => b.kind === kind);
  const purse = (w: World) => [w.budget.money, w.budget.politicalCapital];
  /** A Games running, with `build` as the newest step(s) of the history. */
  function running(build: (h: CommandHistory, w: World) => void): { w: World; h: CommandHistory } {
    const { w, h } = city();
    expect(bidBigEvent(w, 'games')).toBe(true);
    build(h, w);
    w.bigEvent!.phase = 'running';
    return { w, h };
  }
  /** Undo is refused, twice over: the building stands, nothing is paid or refunded, and there is nothing to redo. */
  function refused(w: World, h: CommandHistory, kinds: number[]): void {
    const before = purse(w), buildings = w.buildings.length, layer = Array.from(w.layers.building), roads = Array.from(w.layers.roadClass);
    for (let k = 0; k < 2; k++) {
      expect(h.undo()).toBe('eventOn');
      for (const kind of kinds) expect(has(w, kind)).toBe(true);
      expect(purse(w)).toEqual(before);
      expect(w.buildings.length).toBe(buildings);
      expect(Array.from(w.layers.building)).toEqual(layer);
      expect(Array.from(w.layers.roadClass)).toEqual(roads);
      expect(h.canUndo).toBe(true);
      expect(h.canRedo).toBe(false);
    }
  }

  it('the village as the newest step stays, with no refund', () => {
    const { w, h } = running((h) => { expect(place(h, BUILDING_VILLAGE, 20).ok).toBe(true); });
    refused(w, h, [BUILDING_VILLAGE]);
  });

  it('the village and a road laid in the same stroke stay', () => {
    const { w, h } = running((h) => {
      h.beginBatch();
      expect(h.run(new BuildRoadCommand(20, 38, ROAD_STREET))).toBe(true);
      expect(place(h, BUILDING_VILLAGE, 20).ok).toBe(true);
      h.endBatch();
    });
    refused(w, h, [BUILDING_VILLAGE]);
    expect(w.layers.roadClass[w.grid.idx(20, 38)]).toBe(ROAD_STREET);
  });

  it('the pool and the arena likewise, alone or in a stroke with a road', () => {
    for (const kind of [BUILDING_AQUATICS, BUILDING_ARENA]) for (const stroke of [false, true]) {
      const { w, h } = running((h) => {
        if (stroke) { h.beginBatch(); expect(h.run(new BuildRoadCommand(20, 38, ROAD_STREET))).toBe(true); }
        expect(place(h, kind, 20).ok).toBe(true);
        if (stroke) h.endBatch();
      });
      refused(w, h, [kind]);
    }
  });

  it('a real redo of a village once the Games run is still refused, and a new one too', () => {
    const { w, h } = city();
    expect(bidBigEvent(w, 'games')).toBe(true);
    expect(place(h, BUILDING_VILLAGE, 20).ok).toBe(true);
    expect(h.undo()).toBeNull();
    w.bigEvent!.phase = 'running';
    const before = purse(w);
    expect(h.redo()).toBeNull();
    expect(has(w, BUILDING_VILLAGE)).toBe(false);
    expect(purse(w)).toEqual(before);
    expect(place(h, BUILDING_VILLAGE, 20)).toEqual({ ok: false, why: 'gamesLocked' });
  });
});

describe('save version 14 (and on)', () => {
  const record = (w: World, version: number): SaveRecord => JSON.parse(JSON.stringify({ version, userId: 'u', slot: 0, meta: { name: 'c' }, snapshot: serialize(w) })) as SaveRecord;

  it('is no newer than the current version', () => { expect(SAVE_VERSION).toBeGreaterThanOrEqual(14); });

  it('a version 13 save loads unchanged: with no Games, and with one preparing, running or done, saved in debug', () => {
    for (const phase of [null, 'preparing', 'running', 'done'] as const) {
      setBigEventDebug(true);
      const { w } = city();
      if (phase) { expect(bidBigEvent(w, 'games')).toBe(true); w.bigEvent!.phase = phase; }
      if (phase === 'done') w.bigEventLog.games = { tick: w.tick, medal: 'silver', held: 1, best: 'silver' };
      const v13 = record(w, 13);
      setBigEventDebug(false);
      const up = migrate(JSON.parse(JSON.stringify(v13)));
      expect(up.version).toBe(SAVE_VERSION);
      expect(up.snapshot).toEqual(v13.snapshot);
      const back = deserialize(up.snapshot);
      const before = JSON.stringify(back.bigEvent);
      cleanLoadedBigEvent(back);
      if (phase !== 'running') expect(JSON.stringify(back.bigEvent)).toBe(before);   // one running is checked against its venues (keepLoaded), as on main
      if (phase) expect((back.bigEvent as BigEventState | null)?.kind ?? (phase === 'running' ? 'games' : null)).toBe('games');
      expect(back.bigEventLog).toEqual(w.bigEventLog);
    }
  });

  it('a save from a newer build is refused with the reload message', () => {
    const { w } = city();
    expect(() => migrate(record(w, SAVE_VERSION + 1))).toThrow(NewerSaveError);
  });
});

// CITY-ONCALL on #1177 (live in 1.1): the put-back of a refused undo could itself be refused in debt, half work in a
// stroke, and kept the political capital charged for stranded homes.
describe('an undo the Games refuse leaves the city exactly as it was', () => {
  /** The Games running, with `build` as the newest step(s). */
  function gamesOn(build: (h: CommandHistory, w: World) => void): { w: World; h: CommandHistory } {
    const { w, h } = city();
    expect(bidBigEvent(w, 'games')).toBe(true);
    build(h, w);
    w.bigEvent!.phase = 'running';
    return { w, h };
  }
  const road = (h: CommandHistory, x = 20, y = 38) => { expect(h.run(new BuildRoadCommand(x, y, ROAD_STREET))).toBe(true); };

  it('in debt, however deep: the village, the pool and the arena', () => {
    for (const kind of [BUILDING_VILLAGE, BUILDING_AQUATICS, BUILDING_ARENA]) for (const money of [-1e12, -500, 0]) {
      const { w, h } = gamesOn((h) => { expect(place(h, kind, 20).ok).toBe(true); });
      w.budget.money = money;
      expectUndoRefusedExactly(w, h);
      expect(w.buildings.some((b) => b.kind === kind)).toBe(true);
    }
  });

  it('in a stroke with a road, in debt, whichever was laid first', () => {
    for (const first of [true, false]) for (const money of [-5, -1e12, 1000]) {
      const { w, h } = gamesOn((h) => {
        h.beginBatch();
        if (first) road(h);
        expect(place(h, BUILDING_VILLAGE, 20).ok).toBe(true);
        if (!first) road(h);
        h.endBatch();
      });
      w.budget.money = money;
      expectUndoRefusedExactly(w, h);
      expect(w.buildings.some((b) => b.kind === BUILDING_VILLAGE)).toBe(true);
      expect(w.layers.roadClass[w.grid.idx(20, 38)]).toBe(ROAD_STREET);
    }
  });

  // The twin that never pressed undo (CITY-ONCALL on #1179): after the Games, the real undo pays out the same.
  function after(build: (h: CommandHistory, w: World) => void, during: (w: World) => void = () => {}): (press: boolean) => { w: World; h: CommandHistory } {
    return (press) => {
      const { w, h } = gamesOn(build);
      during(w);
      if (press) for (let k = 0; k < 3; k++) expect(h.undo()).toBe('eventOn');
      w.tick += 200;
      w.budget.politicalCapital += 1;
      w.bigEvent = null;
      w.bigEventLog.games = { tick: w.tick, medal: null, held: 1 };
      expect(h.undo()).toBeNull();
      return { w, h };
    };
  }

  it('runs on like a twin that never pressed undo: a venue, a half-redone stroke, a street beside a home that grew, a venue over homes', () => {
    for (const kind of [BUILDING_VILLAGE, BUILDING_AQUATICS, BUILDING_ARENA]) expectLikeTwin(after((h) => { expect(place(h, kind, 20).ok).toBe(true); }));
    // MF1: the stroke redone with money for the village but not the street after it.
    expectLikeTwin(after((h, w) => {
      h.beginBatch(); expect(place(h, BUILDING_VILLAGE, 20).ok).toBe(true); road(h, 50, 31); h.endBatch();
      expect(h.undo()).toBeNull();
      const money = w.budget.money;
      w.budget.money = BALANCE.buildings[BUILDING_VILLAGE].cost + 5;
      expect(h.redo()).toBeNull();
      expect(w.buildings.some((b) => b.kind === BUILDING_VILLAGE)).toBe(true);
      expect(w.layers.roadClass[w.grid.idx(50, 31)]).toBe(0);
      w.budget.money = money;
    }));
    // MF2: a home beside the stroke's street grew since.
    expectLikeTwin(after((h) => { h.beginBatch(); road(h, 50, 31); expect(place(h, BUILDING_VILLAGE, 20).ok).toBe(true); h.endBatch(); },
      (w) => { const home = w.grid.idx(50, 32); w.layers.zone[home] = ZONE_R; w.layers.devLevel[home] = 3; }));
    // MF3: the stroke's street paved over a home.
    expectLikeTwin(after((h, w) => {
      const home = w.grid.idx(50, 31); w.layers.zone[home] = ZONE_R; w.layers.devLevel[home] = 2;
      h.beginBatch(); road(h, 50, 31); expect(place(h, BUILDING_VILLAGE, 20).ok).toBe(true); h.endBatch();
    }));
  });

  it('with homes it would strand: no political capital is charged', () => {
    const { w, h } = gamesOn((h) => {
      h.beginBatch();
      road(h, 50, 31);
      expect(place(h, BUILDING_VILLAGE, 20).ok).toBe(true);
      h.endBatch();
    });
    // A tall home that grew since the stroke, whose only road is the stroke's street.
    const home = w.grid.idx(50, 32);
    w.layers.zone[home] = ZONE_R; w.layers.devLevel[home] = 3;
    w.budget.politicalCapital = 500;
    expectUndoRefusedExactly(w, h);
    expect(w.budget.politicalCapital).toBe(500);
  });
});
