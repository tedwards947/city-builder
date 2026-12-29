import { beforeEach, describe, expect, it, vi } from 'vitest';
import { GamesSounds, nextSplash, SPORT_EVERY, SPORT_GAP } from '../audio/gamesSounds';
import { SPLASH_AT } from '../audio/sfx/games';
import { DIVE, diverAt, raceAt } from '../render/clay/swimming';
import { BOARDS } from '../render/clay/poolArt';
import { BALANCE } from '../data/balance';
import { World } from '../sim/World';
import { FakeEar } from './fakeEar';

const games = vi.hoisted(() => ({ t: 0, full: 1 }));
vi.mock('../sim/games', async (orig) => ({ ...(await orig<typeof import('../sim/games')>()), gamesVenue: () => ({ tiles: [10, 11], gates: [1] }) }));
vi.mock('../render/clay/gamesCrowd', async (orig) => ({
  ...(await orig<typeof import('../render/clay/gamesCrowd')>()),
  venueCrowd: () => ({ stage: 'peak', full: games.full, fill: 1 }),
  stadiumStatus: (w: World) => {
    const key = BALANCE.games.sessions[w.bigEvent!.session].key, on = key === 'opening' || key === 'closing';
    return { games: on ? key : 'athletics', ceremony: on, status: { phase: games.t } };
  },
}));
const session = (key: string): number => BALANCE.games.sessions.findIndex((s) => s.key === key);

describe('the Games\' sounds', () => {
  let world: World, ear: FakeEar, sounds: GamesSounds, sec: number;
  const pace = () => 1 + 0.15 * (ear.speed - 1);
  const run = (s: number, each?: () => void) => { for (let t = 0; t < s; t += 0.25) { ear.now += 250; if (ear.speed > 0) sec += 0.25 * pace(); each?.(); sounds.listen(world, ear, sec); } };
  const show = (key: string) => { world.bigEvent!.session = session(key); };
  beforeEach(() => {
    world = new World(64, 64, 7);
    world.bigEvent = { kind: 'games', phase: 'running', session: 0, tallies: [] } as any;
    games.t = 0; games.full = 1;
    ear = new FakeEar(); sounds = new GamesSounds(); sec = 0;
  });

  it('rings one chime as a session opens, only with a venue of its own on screen', () => {
    for (let k = 0; k < BALANCE.games.sessions.length; k++) sounds.sessionStarts(world, k, ear);
    expect(ear.names()).toEqual(BALANCE.games.sessions.map(() => 'gamesSession'));
    ear.visible = false; ear.played = [];
    sounds.sessionStarts(world, 0, ear);
    expect(ear.names()).toEqual([]);
  });

  it('lights the bowl once at the opening and lets the rockets off once at the closing, at any speed', () => {
    for (const [key, name] of [['opening', 'gamesFire'], ['closing', 'gamesFireworks']]) for (const speed of [1, 3]) {
      sounds.reset(); ear.played = []; ear.speed = speed; show(key); games.t = 0;
      const ticks = BALANCE.games.sessions[session(key)].ticks;
      run(ticks / 2 / speed, () => { games.t += 0.25 * 2 * speed / ticks; });
      expect(ear.names()).toEqual([name]);
    }
  });

  it('does not play a ceremony\'s moment late', () => {
    show('opening'); games.t = 0.5; run(10);
    expect(ear.names()).toEqual([]);
  });

  it('puts the splash on the diver\'s, and on the start of a race', () => {
    for (const key of ['diving', 'swimming']) for (const speed of [1, 3]) {
      sounds.reset(); ear.played = []; ear.speed = speed; sec = 0; show(key);
      const heard: number[] = [];
      run(200, () => {}); expect(ear.played.length).toBeGreaterThan(1);
      const t0 = 1_000_000;
      sounds.reset(); ear.played = []; ear.now = t0; sec = 0; run(200);
      for (const p of ear.played) heard.push((p.at - t0) / 1000 * pace() + (p.delay + SPLASH_AT) * pace());
      for (const s of heard) {
        const wet = (x: number) => (key === 'diving' ? diverAt(x + DIVE / 2, BOARDS).splash >= 0 : raceAt(x)[0].is === 'swim');
        expect(wet(s + 0.1), `${key} ${s}`).toBe(true);
        expect(wet(s - 0.1), `${key} ${s}`).toBe(false);
      }
    }
    expect(nextSplash(0, false, 1)).toBeNull();
  });

  it('takes turns at the arena, and never more often than its limit', () => {
    for (const [key, a, b] of [['athletics', 'gamesTumble', 'gamesHop'], ['volleyball', 'gamesBalloon', 'gamesHuddle']]) for (const speed of [1, 3]) {
      sounds.reset(); ear.played = []; ear.speed = speed; show(key);
      run(300);
      const names = ear.names();
      expect(names.length).toBeGreaterThanOrEqual(6);
      expect(new Set(names)).toEqual(new Set([a, b]));
      for (let k = 1; k < names.length; k++) { expect(names[k]).not.toBe(names[k - 1]); expect(ear.played[k].at - ear.played[k - 1].at).toBeGreaterThanOrEqual(SPORT_EVERY); }
    }
  });

  it('keeps finals night, with every venue busy, from talking over itself', () => {
    show('finals'); run(300);
    const p = ear.played;
    expect(new Set(ear.names()).size).toBeGreaterThan(1);
    for (let k = 1; k < p.length; k++) expect(p[k].at - p[k - 1].at).toBeGreaterThanOrEqual(SPORT_GAP);
  });

  it('is silent paused, zoomed out, off screen, with the seats empty, and once over', () => {
    show('volleyball');
    ear.speed = 0; run(60); ear.speed = 1;
    ear.tile = 12; run(60); ear.tile = 40;
    ear.visible = false; run(60); ear.visible = true;
    games.full = 0; run(60); games.full = 1;
    world.bigEvent!.phase = 'done'; run(60);
    expect(ear.names()).toEqual([]);
    expect(sounds.listen(world, ear, sec)).toEqual({});
    world.bigEvent!.phase = 'running';
    expect(sounds.listen(world, ear, sec)).toEqual({ venueHush: 1 });
  });
});
