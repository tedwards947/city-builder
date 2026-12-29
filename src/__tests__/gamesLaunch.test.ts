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
import { BUILDING_AQUATICS, BUILDING_ARENA, BUILDING_VILLAGE, BUILDING_GAMES_MONUMENT, BUILDING_PARK, ROAD_AVENUE } from '../sim/constants';
import { CommandHistory } from '../commands/CommandHistory';
import { PlaceBuildingCommand } from '../commands/PlaceBuildingCommand';
import { serialize, deserialize } from '../persistence/Serializer';
import { SAVE_VERSION, migrate, NewerSaveError, type SaveRecord } from '../persistence/SaveFormat';
import { VERSION } from '../version';
import { landWorld } from './pcTestWorld';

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
    expect(VERSION).toBe('1.1.0');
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

describe('save version 14', () => {
  const record = (w: World, version: number): SaveRecord => JSON.parse(JSON.stringify({ version, userId: 'u', slot: 0, meta: { name: 'c' }, snapshot: serialize(w) })) as SaveRecord;

  it('is the current version', () => { expect(SAVE_VERSION).toBe(14); });

  it('a version 13 save loads unchanged: with no Games, and with one preparing, running or done, saved in debug', () => {
    for (const phase of [null, 'preparing', 'running', 'done'] as const) {
      setBigEventDebug(true);
      const { w } = city();
      if (phase) { expect(bidBigEvent(w, 'games')).toBe(true); w.bigEvent!.phase = phase; }
      if (phase === 'done') w.bigEventLog.games = { tick: w.tick, medal: 'silver', held: 1, best: 'silver' };
      const v13 = record(w, 13);
      setBigEventDebug(false);
      const up = migrate(JSON.parse(JSON.stringify(v13)));
      expect(up.version).toBe(14);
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
