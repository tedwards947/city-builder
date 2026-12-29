// The crowds and the scoreboards of the Herculean Games' venues (render/clay/gamesCrowd.ts, fairPin.ts, ui/gamesBoards.ts).

import { afterEach, beforeEach, describe, it, expect } from 'vitest';
import { BALANCE } from '../data/balance';
import { liftOver } from '../render/clay/fairPin';
import { gamesLook } from '../render/clay/gamesArt';
import { SHIRTS, fireworksOn, stadiumStatus, teamAt, venueCrowd } from '../render/clay/gamesCrowd';
import { bidBigEvent, setBigEventDebug, startBigEvent } from '../sim/bigEvents';
import { BUILDING_AQUATICS, BUILDING_ARENA, BUILDING_STADIUM_SMALL, BUILDING_VILLAGE, ROAD_AVENUE } from '../sim/constants';
import '../sim/games';
import type { World } from '../sim/World';
import { gamesBoard } from '../ui/gamesBoards';
import { landWorld } from './pcTestWorld';

const G = BALANCE.games;
let w: World;
/** `into` ticks into session `k`. */
function at(k: number, into = G.sessionTicks / 2): void { const e = w.bigEvent!; e.session = k; e.tallies[k].start = w.tick - into; }
/** What the judge has so far for a venue: its fill and its jam. */
function judged(v: string, fill: number, jam: number): void { (w.bigEvent!.tallies[w.bigEvent!.session].venues ??= {})[v] = { crowd: 100, jammed: 100 * jam, passes: 1, seats: 100, fillMax: fill }; }

beforeEach(() => {
  w = landWorld(64);
  w.tick = 1000; w.budget.money = 1e9; w.budget.politicalCapital = 5000; w.stats.population = 100_000;
  for (let x = 2; x <= 60; x++) w.setRoad(x, 30, ROAD_AVENUE);
  for (const [kind, x, y] of [[BUILDING_AQUATICS, 4, 26], [BUILDING_ARENA, 12, 26], [BUILDING_VILLAGE, 20, 24], [BUILDING_STADIUM_SMALL, 32, 25]]) expect(w.placeBuilding(x, y, kind)).toBe(true);
  // A ready village (the Games open only with everything ready: all or nothing).
  const v = w.buildings.find((b) => b.kind === BUILDING_VILLAGE)!, L = w.layers;
  for (const i of w.buildingTilesAt(v.tx, v.ty)) for (const layer of [L.power, L.water, L.sewage, L.police, L.fireStation, L.school, L.hospital]) layer[i] = 1;
  setBigEventDebug(true);
  expect(bidBigEvent(w, 'games')).toBe(true); expect(startBigEvent(w)).toBe(true);
});
afterEach(() => setBigEventDebug(false));

describe('the crowds', () => {
  it('are at the venues the session uses, arriving, in, then leaving', () => {
    expect(venueCrowd(w, 'arena')).toBeNull();
    // Volleyball: the arena alone.
    const vb = G.sessions.findIndex((x) => x.key === 'volleyball'), len = G.sessions[vb].ticks;
    at(vb, 5); expect(venueCrowd(w, 'arena')).toMatchObject({ stage: 'ramp' });
    at(vb); expect(venueCrowd(w, 'arena')).toEqual({ stage: 'peak', full: 1, fill: 1 }); expect(venueCrowd(w, 'stadium')).toBeNull();
    at(vb, len - 5); expect(venueCrowd(w, 'arena')).toMatchObject({ stage: 'drain' });
    at(vb, len); expect(venueCrowd(w, 'arena')).toBeNull();
    at(0); expect(venueCrowd(w, 'arena')).toBeNull(); expect(venueCrowd(w, 'stadium')).toMatchObject({ full: 1 });
  });

  it('a venue few can reach stands half empty', () => {
    at(G.sessions.findIndex((x) => x.key === 'finals')); judged('arena', 0.4, 0.7); judged('aquatics', 1, 0);
    const arena = w.buildings.find((b) => b.kind === BUILDING_ARENA)!, pool = w.buildings.find((b) => b.kind === BUILDING_AQUATICS)!;
    expect(gamesLook(w, BUILDING_ARENA, w.grid.idx(arena.tx, arena.ty))).toMatchObject({ crowd: 1 });
    expect(gamesLook(w, BUILDING_AQUATICS, w.grid.idx(pool.tx, pool.ty))).toMatchObject({ look: { crowd: 2 } });
  });

  it('the stadium takes the Games\' crowd at the opening, and keeps its own days otherwise', () => {
    at(0); judged('stadium', 0.5, 0);
    const s = stadiumStatus(w);
    expect(s.ceremony).toBe(true);
    expect(s.status).toMatchObject({ eventToday: true, stage: 'peak', intensity: 1 });
    expect(s.status!.fans / s.status!.seats).toBeCloseTo(0.5);
    at(1);
    expect(stadiumStatus(w)).toMatchObject({ ceremony: false, games: null, status: { eventToday: false } });
    // At athletics and on finals night the stadium has the Games' crowd, with a race on the track, no parade.
    at(G.sessions.findIndex((x) => x.key === 'athletics'));
    expect(stadiumStatus(w)).toMatchObject({ ceremony: false, games: 'athletics' });
    at(G.sessions.length - 1);
    expect(stadiumStatus(w)).toMatchObject({ ceremony: true, games: 'closing' });
  });
});

it('the walkers are not all dressed alike', () => {
  expect(new Set(Array.from({ length: 20 }, (_, n) => SHIRTS[(n * 7 + 3) % SHIRTS.length])).size).toBeGreaterThan(5);
});

describe('the fireworks', () => {
  it('go off while every team stands on the field and before the stands empty, at the opening and the closing', () => {
    for (const closing of [false, true]) {
      const on = Array.from({ length: 1001 }, (_, k) => k / 1000).filter((t) => fireworksOn(t, closing));
      expect(on.length).toBeGreaterThan(100);
      const drain = 1 - BALANCE.games.drain / (BALANCE.games.sessions.find((x) => x.key === (closing ? 'closing' : 'opening'))!.ticks);
      for (const t of on) {
        expect(Array.from({ length: 8 }, (_, n) => teamAt(n, t)).every((p) => p && !p.walking)).toBe(true);
        expect(t).toBeLessThan(drain);
      }
    }
  });
});

describe('the parade', () => {
  it('marches in, stands with every team apart, and has left by the end', () => {
    const all = (t: number) => Array.from({ length: 8 }, (_, n) => teamAt(n, t));
    expect(all(0).every((p) => p === null)).toBe(true);
    const mid = all(0.6);
    expect(mid.every((p) => p && !p.walking)).toBe(true);
    expect(all(1).every((p) => p === null)).toBe(true);
    for (let t = 0; t <= 1; t += 0.005) {
      const us = all(t).flatMap((p) => (p ? [p.u] : []));
      for (let k = 1; k < us.length; k++) expect(us[k] - us[k - 1]).toBeGreaterThan(0.05);   // nobody walks through another team
    }
  });
});

describe('the scoreboards', () => {
  it('one over each venue of the session, saying what is wrong there', () => {
    // Diving: the pool alone, then volleyball: the arena alone.
    const dv = G.sessions.findIndex((x) => x.key === 'diving');
    at(dv); judged('aquatics', 0.95, 0.05);
    expect(gamesBoard(w, 'stadium')).toBeNull();
    expect(gamesBoard(w, 'arena')).toBeNull();
    at(G.sessions.findIndex((x) => x.key === 'finals')); judged('aquatics', 0.95, 0.05); judged('arena', 0.9, 0.6);
    expect(gamesBoard(w, 'aquatics')).toMatchObject({ track: { medal: 'gold', text: 'Going well' } });
    expect(gamesBoard(w, 'arena')).toMatchObject({ track: { medal: 'bronze', text: 'Streets jammed' } });
    judged('arena', 0.2, 0.1);
    expect(gamesBoard(w, 'arena')!.track).toEqual({ medal: 'bronze', text: 'Too few getting in' });
    expect(gamesBoard(w, 'arena')!.gauges!.map((g) => g.value)).toEqual(['20%', '10%']);
  });

  it('before the first count, only the name and the time left; none between sessions', () => {
    const fin = G.sessions.findIndex((x) => x.key === 'finals');
    at(fin, 10);
    const b = gamesBoard(w, 'arena')!;
    expect(b.head).toContain('Arena'); expect(b.gauges).toBeUndefined();
    at(fin, G.sessions[fin].ticks);
    expect(gamesBoard(w, 'arena')).toBeNull();
  });

  it('two that would overlap: the second goes above the first', () => {
    const a = { x: 0, y: 100, w: 100, h: 50 };
    expect(liftOver({ x: 200, y: 100, w: 50, h: 50 }, [a], 5)).toBe(0);
    expect(liftOver({ x: 50, y: 120, w: 100, h: 50 }, [a], 5)).toBe(75);
    expect(liftOver({ x: 50, y: 120, w: 100, h: 50 }, [a, { x: 0, y: 40, w: 100, h: 50 }], 5)).toBe(135);
  });
});
