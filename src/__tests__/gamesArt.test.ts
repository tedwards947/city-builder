// What the Herculean Games' buildings show (render/clay/gamesArt.ts), and that their pictures are fetched only when needed.

import { afterEach, describe, it, expect, vi } from 'vitest';
import { drawGamesBuilding, gamesLook } from '../render/clay/gamesArt';
import { heldShow, showAt, SHOW_DAYS } from '../render/clay/arenaShows';
import { BALANCE } from '../data/balance';
import { bidBigEvent, setBigEventDebug, startBigEvent } from '../sim/bigEvents';
import '../sim/games';
import { awardMonument, openVillage } from '../sim/gamesVenues';
import { BUILDING_AQUATICS, BUILDING_ARENA, BUILDING_GAMES_MONUMENT, BUILDING_STADIUM, BUILDING_STADIUM_SMALL, BUILDING_VILLAGE, BUILDING_VILLAGE_HOMES, ROAD_AVENUE } from '../sim/constants';
import type { World } from '../sim/World';
import { landWorld } from './pcTestWorld';

const PLACES: [number, number, number][] = [[BUILDING_AQUATICS, 4, 26], [BUILDING_ARENA, 12, 26], [BUILDING_VILLAGE, 20, 24], [BUILDING_STADIUM_SMALL, 32, 25]];

function city(road = true): World {
  const w = landWorld(64);
  w.budget.money = 1e9;
  if (road) for (let x = 2; x <= 60; x++) w.setRoad(x, 30, ROAD_AVENUE);
  for (const [kind, x, y] of PLACES) expect(w.placeBuilding(x, y, kind)).toBe(true);
  return w;
}
const look = (w: World, kind: number) => { const b = w.buildings.find((v) => v.kind === kind)!; return gamesLook(w, kind, w.grid.idx(b.tx, b.ty)); };
const G = BALANCE.games;
/** The real Games, `into` ticks into session `session` (0 the opening and 3 the closing, at the stadium; 1 and 2 the pool and the arena). */
function running(w: World, session: number, into = G.sessionTicks / 2): void {
  if (!w.bigEvent) {
    // A ready village (the Games open only with everything ready: all or nothing).
    const v = w.buildings.find((b) => b.kind === BUILDING_VILLAGE)!, L = w.layers;
    for (const i of w.buildingTilesAt(v.tx, v.ty)) for (const layer of [L.power, L.water, L.sewage, L.police, L.fireStation, L.school, L.hospital]) layer[i] = 1;
    w.tick = 1000; w.stats.population = 100_000; w.budget.politicalCapital = 5000; setBigEventDebug(true); expect(bidBigEvent(w, 'games')).toBe(true); expect(startBigEvent(w)).toBe(true); }
  const e = w.bigEvent!;
  e.session = session; e.tallies[session].start = w.tick - into;
}
afterEach(() => setBigEventDebug(false));

describe('gamesLook', () => {
  it('day to day: a public pool, the arena\'s own shows, a village with nobody in it', () => {
    const w = city();
    expect(look(w, BUILDING_AQUATICS)).toEqual({ at: 'pool', look: { use: 'public', crowd: 2 } });
    expect(look(w, BUILDING_ARENA)).toEqual({ at: 'arena', crowd: null, open: true });
    expect(look(w, BUILDING_VILLAGE)).toEqual({ at: 'village', look: { use: 'empty', crowd: 0 } });
    expect(gamesLook(w, BUILDING_STADIUM, 0)).toBeNull();
  });

  it('with no road, nobody is at the pool and nothing is on at the arena', () => {
    const w = city(false);
    expect(look(w, BUILDING_AQUATICS)).toMatchObject({ look: { use: 'public', crowd: 0 } });
    expect(look(w, BUILDING_ARENA)).toMatchObject({ crowd: null, open: false });
  });

  it('while the Games run: races, basketball and athletes, the crowd coming and going with the session', () => {
    const w = city();
    const finals = G.sessions.findIndex((x) => x.key === 'finals');   // finals night: the pool and the arena both on
    running(w, finals);
    expect(look(w, BUILDING_AQUATICS)).toMatchObject({ look: { use: 'race', crowd: 2 } });
    expect(look(w, BUILDING_ARENA)).toMatchObject({ crowd: 2 });
    expect(look(w, BUILDING_VILLAGE)).toMatchObject({ look: { use: 'games', crowd: 2 } });
    running(w, finals, Math.round(G.ramp * 0.3));
    expect(look(w, BUILDING_ARENA)).toMatchObject({ crowd: 1 });
    w.bigEvent!.phase = 'done';
    expect(look(w, BUILDING_AQUATICS)).toMatchObject({ look: { use: 'public' } });
  });

  it('at the opening and the closing the crowd is at the stadium: the pool and the arena stand ready, empty', () => {
    const w = city();
    for (const session of [0, G.sessions.length - 1]) {
      running(w, session);
      expect(look(w, BUILDING_AQUATICS)).toMatchObject({ look: { use: 'race', crowd: 0 } });
      expect(look(w, BUILDING_ARENA)).toMatchObject({ crowd: 0 });
    }
  });

  it('each session shows its own sport: swimming and diving at the pool, gymnastics and volleyball at the arena', () => {
    const w = city(), k = (key: string) => G.sessions.findIndex((x) => x.key === key);
    running(w, k('swimming'));
    expect(look(w, BUILDING_AQUATICS)).toMatchObject({ look: { use: 'race' } });
    running(w, k('diving'));
    expect(look(w, BUILDING_AQUATICS)).toMatchObject({ look: { use: 'dive' } });
    running(w, k('athletics'));
    expect(look(w, BUILDING_ARENA)).toMatchObject({ sport: 'gymnastics' });
    running(w, k('volleyball'));
    expect(look(w, BUILDING_ARENA)).toMatchObject({ sport: 'volleyball' });
    running(w, k('finals'));
    expect(look(w, BUILDING_AQUATICS)).toMatchObject({ look: { use: 'race' } });
    expect(look(w, BUILDING_ARENA)).toMatchObject({ sport: 'volleyball' });
  });

  it('the neighborhood the village became is quiet until it has what homes need', () => {
    const w = city();
    openVillage(w);
    expect(look(w, BUILDING_VILLAGE_HOMES)).toMatchObject({ look: { use: 'home', crowd: 0 } });
    const b = w.buildings.find((v) => v.kind === BUILDING_VILLAGE_HOMES)!, L = w.layers;
    for (const i of w.buildingTilesAt(b.tx, b.ty)) for (const layer of [L.power, L.water, L.sewage, L.police, L.fireStation, L.school, L.hospital]) layer[i] = 1;
    expect(look(w, BUILDING_VILLAGE_HOMES)).toMatchObject({ look: { use: 'home', crowd: 2 } });
  });

  it('the monument shows the city\'s best medal', () => {
    const w = city();
    awardMonument(w, 'silver'); awardMonument(w, 'bronze');
    expect(gamesLook(w, BUILDING_GAMES_MONUMENT, 0)).toEqual({ at: 'monument', medal: 'silver' });
  });
});

describe('with Reduce animation', () => {
  it('each show stands still with everyone in, and the floor never fades', () => {
    for (let d = 0; d < SHOW_DAYS * 4; d += 0.25) {
      const s = heldShow(showAt(d, 0));
      expect([s.turn, s.act, s.full]).toEqual([0, 1, s.use === 'quiet' ? 0 : 1]);
    }
  });
});

describe('the pictures', () => {
  afterEach(() => { vi.unstubAllGlobals(); });

  it('are fetched only for a building on the map, and only for what it shows', () => {
    const asked: string[] = [];
    vi.stubGlobal('Image', class { addEventListener(): void {} set src(v: string) { asked.push(v.replace(/.*clay\//, '')); } });
    const ctx = {} as CanvasRenderingContext2D, w = city(), at = (kind: number) => { const b = w.buildings.find((v) => v.kind === kind)!; return drawGamesBuilding(ctx, w, kind, w.grid.idx(b.tx, b.ty), 0, 0, 32, 1000, 1); };
    expect(drawGamesBuilding(ctx, w, BUILDING_STADIUM, 0, 0, 0, 32, 1000, 1)).toBe(false);
    expect(asked).toEqual([]);
    expect(at(BUILDING_AQUATICS)).toBe(false); expect(at(BUILDING_VILLAGE)).toBe(false); at(BUILDING_VILLAGE);
    expect(asked).toEqual(['pool/public.png', 'village/empty.png']);
  });
});
