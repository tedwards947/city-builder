const TICKS_PER_SECOND = 2;
import { BALANCE } from '../data/balance';
// What the Herculean Games' card says (ui/gamesView.ts) in each state.

import { describe, it, expect, afterAll } from 'vitest';
import { deadlineWarning, gamesView, sessionWhy } from '../ui/gamesView';
import { gamesCardSig } from '../ui/GamesCard';
import { World } from '../sim/World';
import { setBigEventDebug, type BigEventState, type SessionTally } from '../sim/bigEvents';
import { gamesSplit, setGamesSplit } from '../sim/games';
import { BUILDING_GAMES_MONUMENT, BUILDING_ARENA, BUILDING_STADIUM, BUILDING_STATION, BUILDING_VILLAGE, ROAD_STREET, BUILDING_AQUATICS } from '../sim/constants';
import { landWorld } from './pcTestWorld';
import { t } from '../i18n';

setBigEventDebug(true);
afterAll(() => setBigEventDebug(false));

function city(pop = 120_000): World {
  const w = new World(64, 64, 1);
  w.stats.population = pop;
  return w;
}
const tally = (stadium: { crowd: number; jammed: number; fill: number }, medal: 'gold' | 'silver' | 'bronze'): SessionTally => ({
  start: 0, judged: 1, wanted: 100, arrived: 100, seats: 100, stuckNow: 0, stuckSum: 0, pop: 1000, jamSum: 0, nearSum: 0, medal,
  venues: { stadium: { crowd: stadium.crowd, jammed: stadium.jammed, passes: 1, seats: 100, fillMax: stadium.fill } },
});
const preparing = (): BigEventState => ({ kind: 'games', phase: 'preparing', deadlineTick: 10_000, session: 0, tallies: [], medal: null }) as unknown as BigEventState;

import { eventUi, eventWarning, type EventHost } from '../ui/events';
import { gamesAct } from '../ui/events/games';
import { serialize, deserialize } from '../persistence/Serializer';

import { setGameSpeed } from '../gameSpeed';

describe('the Games card', () => {
  it('is only for a big city before a bid, and offers the bid', () => {
    expect(gamesView(city(50_000))).toBeNull();
    const v = gamesView(city())!;
    expect(v.lines.map((l) => l.text)).toContain(t('ui.games.allFour'));
  });

  it('lists the four things to build, each with where to get it, and no Open until ready', () => {
    const w = city();
    w.bigEvent = preparing();
    const v = gamesView(w)!;
    expect(v.checks!.map((c) => [c.done, c.button!.act])).toEqual(['stadium', 'aquatics', 'arena', 'village'].map((tool) => [false, { do: 'pick', tool }]));
    expect(v.button).toBeUndefined();
    expect(v.after!.map((l) => l.text)).toContain(t('ui.games.allFour'));
    expect(gamesCardSig(w)).toBe(JSON.stringify(v));   // the signature is what is shown
  });

  it('says why a session missed the next medal', () => {
    expect(sessionWhy(tally({ crowd: 100, jammed: 30, fill: 0.9 }, 'silver')).key).toBe('jam');
    expect(sessionWhy(tally({ crowd: 100, jammed: 5, fill: 0.6 }, 'silver')).key).toBe('fill');
    expect(sessionWhy(tally({ crowd: 100, jammed: 5, fill: 0.9 }, 'gold')).key).toBe('gold');
  });

  it('says what a jam was made of, once it has happened: the crowd\'s cars, everyone by car, or the city\'s own traffic', () => {
    const jammed = (walk: number, city: number | undefined) => {
      const x = tally({ crowd: 100, jammed: 44, fill: 1 }, 'silver');
      const v = x.venues!.stadium;
      v.rawJammed = 60; v.walkSum = walk; v.passes = 1;
      if (city !== undefined) v.cityJammed = city;
      return sessionWhy(x).text;
    };
    const args = { pct: '44%', venue: t('ui.games.venue.stadium'), medal: t('ui.fair.medal.gold'), max: '20%' };
    expect(jammed(0.6, 3)).toBe(t('ui.games.why.jamCars', { ...args, n: '4' }));   // 4 in 10 by car
    expect(jammed(0, 0)).toBe(t('ui.games.why.jamAllCars', args));
    expect(jammed(0.6, 40)).toBe(t('ui.games.why.jamCity', args));   // two thirds of it the city's own traffic
    expect(jammed(0.6, undefined)).toBe(t('ui.games.why.jam', args));   // a session saved before this was kept
  });

  it('names full trains when the lines by the venue were full for most of the session, not homes with no station near', () => {
    const jammed = (full: number, passes: number, walk = 0.1) => {
      const x = tally({ crowd: 100, jammed: 44, fill: 1 }, 'silver');
      const v = x.venues!.stadium;
      v.rawJammed = 60; v.walkSum = walk; v.passes = 1; v.cityJammed = 3;
      if (passes > 0) { v.linePasses = passes; v.lineFull = full; }
      return sessionWhy(x).text;
    };
    const args = { pct: '44%', venue: t('ui.games.venue.stadium'), medal: t('ui.fair.medal.gold'), max: '20%', n: '9' };
    expect(jammed(3, 4)).toBe(t('ui.games.why.jamTrains', args));   // full on 3 passes of 4
    expect(jammed(1, 4)).toBe(t('ui.games.why.jamCars', args));     // full now and then: the homes far from a station
    expect(jammed(0, 0)).toBe(t('ui.games.why.jamCars', args));     // no station by the venue
    // Half walked in already, all rule 2 counts: fuller trains wouldn't lift more, so they aren't named.
    expect(jammed(4, 4, 0.6)).toBe(t('ui.games.why.jamCars', { ...args, n: '4' }));
  });

  it('in a break: the last medal, why, what is next and the best still possible', () => {
    const w = city();
    w.bigEvent = { ...preparing(), phase: 'running', session: 1, nextStart: w.tick + 100, missing: ['village'], tallies: [tally({ crowd: 100, jammed: 30, fill: 0.9 }, 'silver'), tally({ crowd: 0, jammed: 0, fill: 0 }, 'gold')] };
    w.bigEvent.tallies[1] = { ...w.bigEvent.tallies[1], start: -1, medal: null };
    const v = gamesView(w)!;
    // What is next first, standing out; then each judged session in a line, its jam against the next medal's.
    expect(v.lines[0]).toEqual({ text: t('ui.games.next', { name: t('ui.games.session.swimming'), s: 50 }), lead: true });
    expect(v.after![0]).toEqual({ text: t('ui.games.rowNeeds', { medal: t('ui.games.sessionMedal', { name: t('ui.games.session.opening'), medal: t('ui.fair.medal.silver') }), pct: '30%', next: t('ui.fair.medal.gold'), max: '20%' }), medals: ['silver'] });
    expect(v.after!.at(-1)).toMatchObject({ medals: ['gold'] });   // gold in every session to come
  });

  it('gives no hint of what to fix in a break (the owner: hard, and people may fail and try again), rail or not', () => {
    const w = landWorld(64);
    w.stats.population = 120_000;
    for (let x = 20; x <= 30; x++) w.setRoad(x, 27, 1);
    expect(w.placeBuilding(22, 20, BUILDING_STADIUM)).toBe(true);
    const jammed = tally({ crowd: 100, jammed: 30, fill: 0.9 }, 'silver');
    const closing = BALANCE.games.sessions.length - 1;
    w.bigEvent = { ...preparing(), phase: 'running', session: closing, nextStart: w.tick + 100, missing: [], tallies: [...Array(closing).fill(jammed), { ...jammed, start: -1, medal: null }] };
    const fix = () => gamesView(w)!.lines.find((l) => l.fix)?.text;
    expect(fix()).toBeUndefined();
    for (let x = 40; x <= 50; x++) expect(w.layTrack(x, 55)).toBe(true);
    expect(w.placeBuilding(44, 55, BUILDING_STATION, 0)).toBe(true);
    expect(fix()).toBeUndefined();
  });

  it('after finals night, sends the player to the closing at the stadium, not back to the pool', () => {
    const w = landWorld(64);
    w.stats.population = 120_000;
    for (let x = 20; x <= 30; x++) w.setRoad(x, 27, 1);
    expect(w.placeBuilding(22, 20, BUILDING_STADIUM)).toBe(true);
    const fine = tally({ crowd: 100, jammed: 0, fill: 1 }, 'gold');
    const badPool: SessionTally = { ...fine, medal: 'bronze', venues: { aquatics: { crowd: 100, jammed: 60, passes: 1, seats: 100, fillMax: 1 } } };
    const closing = BALANCE.games.sessions.length - 1;
    w.bigEvent = { ...preparing(), phase: 'running', session: closing, nextStart: w.tick + 100, missing: [], tallies: [fine, badPool, fine, badPool, fine, badPool, { ...fine, start: -1, medal: null }] };
    const v = gamesView(w)!;
    expect(v.lines.some((l) => l.fix)).toBe(false);
    expect(v.shows!.map((b) => b.label)).toEqual([t('ui.games.showVenue.stadium')]);
  });

  it('says what the trains lifted at a venue, only where they did', () => {
    const w = landWorld(64);
    w.stats.population = 120_000;
    for (let x = 20; x <= 30; x++) w.setRoad(x, 27, 1);
    expect(w.placeBuilding(22, 20, BUILDING_STADIUM)).toBe(true);
    const lines = (rawJammed?: number) => {
      const on = tally({ crowd: 100, jammed: 30, fill: 1 }, 'silver');
      on.venues!.stadium.rawJammed = rawJammed;
      w.bigEvent = { ...preparing(), phase: 'running', session: 0, missing: [], tallies: [{ ...on, medal: null }] };
      w.tick = 10;
      return gamesView(w)!.venues?.[0].lines;
    };
    expect(lines(40)).toContain(t('ui.games.lifted', { pct: '25%' }));
    expect(lines()).toHaveLength(2);
  });

  it('offers the ticket split in the break before athletics and gymnastics (the stadium and the arena), with each one\'s visitors', () => {
    const w = landWorld(64);
    w.stats.population = 120_000;
    const done = tally({ crowd: 100, jammed: 0, fill: 1 }, 'gold');
    const athletics = BALANCE.games.sessions.findIndex((x) => x.key === 'athletics');
    w.bigEvent = { ...preparing(), phase: 'running', session: athletics, nextStart: w.tick + 100, missing: [], tallies: [done, done, { ...done, start: -1, medal: null }] };
    for (let x = 20; x <= 30; x++) w.setRoad(x, 27, 1);
    for (let x = 20; x <= 50; x++) w.setRoad(x, 47, 1);
    // Each against the road on its south side, whatever its footprint.
    const put = (x: number, road: number, kind: number) => [3, 4, 5, 6, 7].some((d) => w.placeBuilding(x, road - d, kind));
    expect(put(20, 27, BUILDING_STADIUM)).toBe(true);
    expect(put(44, 47, BUILDING_ARENA)).toBe(true);
    const split = () => gamesView(w)!.split!;
    expect(gamesView(w)!.split).toBeUndefined();   // neither has a station: nothing won by moving tickets
    for (let x = 20; x <= 30; x++) expect(w.layTrack(x, 30)).toBe(true);
    expect(w.placeBuilding(22, 30, BUILDING_STATION, 0)).toBe(true);
    expect(split().steps.map((s) => s.label)).toEqual(['80/20', '60/40', '50/50', '35/65', '20/80']);
    expect(split().steps.find((s) => s.on)!.label).toBe('60/40');   // the programme's
    expect(split().venues.map((v) => v.name)).toEqual([t('ui.games.venue.stadium'), t('ui.games.venue.arena')]);
    const before = split().venues[0].lines[0];
    // Through the card's own handler, as a click on the phone or the desktop does.
    const host = { change: (f: () => void) => f() } as unknown as EventHost;
    const press = (label: string) => gamesAct(w, host, { do: 'split', share: split().steps.find((s) => s.label === label)!.share });
    press('80/20');
    expect(gamesSplit(w)).toEqual({ stadium: 0.8, arena: expect.closeTo(0.2, 9) });
    expect(split().venues[0].lines[0]).not.toBe(before);
    press('35/65');
    expect(gamesSplit(w).stadium).toBe(0.35);
    expect(split().steps.find((s) => s.on)!.label).toBe('35/65');
    expect(setGamesSplit(w, 'stadium', 0.8)).toBe(true);
    w.bigEvent.session = BALANCE.games.sessions.length - 1;
    expect(gamesView(w)!.split).toBeUndefined();   // the closing is at the stadium alone
  });

  it('in a break, says where the crowd goes after the next session too', () => {
    const w = city();
    const done = tally({ crowd: 100, jammed: 0, fill: 1 }, 'gold');
    w.bigEvent = { ...preparing(), phase: 'running', session: 1, nextStart: w.tick + 100, missing: [], tallies: [done, { ...done, start: -1, medal: null }] };
    // Swimming next; after it, athletics and gymnastics at the stadium and the arena.
    const venues = t('ui.games.venue.stadium') + t('ui.games.and') + t('ui.games.venue.arena');
    expect(gamesView(w)!.lines.map((l) => l.text)).toContain(t('ui.games.then', { name: t('ui.games.session.athletics'), venues }));
  });

  it('warns in a break when most of those stuck were cut off by a removed road', () => {
    const w = landWorld(64);
    w.stats.population = 120_000;
    const warned = (cutSum: number) => {
      const t0: SessionTally = { ...tally({ crowd: 100, jammed: 0, fill: 1 }, 'bronze'), judged: 10, pop: 1000, stuckSum: 500, gamesPasses: 10, cutSum };
      w.bigEvent = { ...preparing(), phase: 'running', session: 1, nextStart: w.tick + 100, missing: [], tallies: [t0, { ...t0, start: -1, medal: null }] };
      return gamesView(w)!.lines.some((l) => l.text.includes(t('ui.games.warn.cutOff')));
    };
    expect(warned(0.4)).toBe(true);    // 4% of 5% stuck
    expect(warned(0.1)).toBe(false);   // 1% of 5%
  });

  it('says during a session when the residents stuck are what hold the medal back', () => {
    const w = landWorld(64);
    w.stats.population = 120_000;
    for (let x = 20; x <= 30; x++) w.setRoad(x, 27, 1);
    expect(w.placeBuilding(22, 20, BUILDING_STADIUM)).toBe(true);
    const warned = (stuckSum: number) => {
      const on: SessionTally = { ...tally({ crowd: 100, jammed: 0, fill: 1 }, 'gold'), medal: null, judged: 10, pop: 1000, stuckSum };
      w.bigEvent = { ...preparing(), phase: 'running', session: 0, missing: [], tallies: [on] };
      w.tick = 10;
      return gamesView(w)!.lines.some((l) => l.warn);
    };
    expect(warned(500)).toBe(true);    // 5%
    expect(warned(10)).toBe(false);    // 0.1%
  });

  it('warns near the deadline naming what is missing, later for a fast player by the same real time', () => {
    const w = city();
    w.bigEvent = preparing();
    const at = (days: number) => { w.bigEvent!.deadlineTick = w.tick + days * BALANCE.ticksPerDay; return deadlineWarning(w); };
    expect(at(76)).toBeNull();
    expect(at(75)).toContain(t('ui.games.venue.arena'));
    setGameSpeed(() => 3);
    expect(at(200)).not.toBeNull();
    expect(at(230)).toBeNull();
    setGameSpeed(() => 1);
  });

  it('called off: what was not ready, and when the city can bid again', () => {
    const w = city();
    w.bigEvent = null;   // cleared at once: the card goes by the log
    w.bigEventLog.games = { tick: w.tick, medal: null, held: 0, lacked: ['arena', 'village'] };
    expect(gamesView(w)!.lines.map((l) => l.text)).toEqual([
      t('ui.games.calledOff', { what: t('ui.games.venue.arena') + t('ui.games.listSep') + t('ui.games.venue.village') }),
      t('ui.games.bidAgain', { n: BALANCE.games.calledOffDays.toLocaleString('en-US'), min: Math.round(BALANCE.games.calledOffDays * BALANCE.ticksPerDay / TICKS_PER_SECOND / 60) }),
    ]);
  });

  it('names a stadium that stands with no road as that, not as missing', () => {
    const w = landWorld(64);
    w.stats.population = 120_000;
    expect(w.placeBuilding(22, 20, BUILDING_STADIUM)).toBe(true);
    w.bigEvent = null;
    w.bigEventLog.games = { tick: w.tick, medal: null, held: 0, lacked: ['stadium', 'arena'] };
    expect(gamesView(w)!.lines[0].text).toBe(t('ui.games.calledOff', {
      what: t('ui.games.hasNoRoad', { venue: t('ui.games.late.stadium') }) + t('ui.games.listSep') + t('ui.games.venue.arena'),
    }));
  });

  it('rounds a share away from its limit, so a miss never reads as a pass', () => {
    const t0: SessionTally = { ...tally({ crowd: 1000, jammed: 401, fill: 1 }, 'bronze'), judged: 10, pop: 100_000, stuckSum: 20_040 };
    expect(sessionWhy(t0).text).toContain('2.1%');
    const jammed = tally({ crowd: 1000, jammed: 401, fill: 1 }, 'bronze');
    expect(sessionWhy(jammed).text).toContain('41%');
  });

  it('names the monument as the prize for good on the result, by the best medal', () => {
    const w = landWorld(64);
    w.bigEvent = { ...preparing(), phase: 'done', medal: 'silver' };
    const spec = (medal: 'bronze' | 'silver', wasBest: 'gold' | null) => eventUi('games')!.result(w, { kind: 'games', medal, wasBest, pc: 10, boostDays: 360, tx: 0, ty: 0 })!.lasting!.text;
    expect(spec('silver', null)).toBe(t('ui.games.lastingWon.first', { medal: t('ui.fair.medal.silver'), r: 12 }));
    w.bigEvent!.village = { residents: 3333, upTo: 5000 };
    const won = eventUi('games')!.result(w, { kind: 'games', medal: 'silver', wasBest: null, pc: 10, boostDays: 360, tx: 0, ty: 0 })!.won;
    expect(won[0]).toBe(t('ui.games.village.movePart', { n: (3333).toLocaleString('en'), max: (5000).toLocaleString('en') }));
    const gold = eventUi('games')!.result(w, { kind: 'games', medal: 'gold', wasBest: null, pc: 10, boostDays: 360, tx: 0, ty: 0 })!.lasting!.text;
    expect(gold).toBe(t('ui.games.lastingWon.firstGold', { r: 16 }));   // nothing beats gold
    expect(spec('bronze', 'gold')).toBe(t('ui.games.lastingWon.worse', { medal: t('ui.fair.medal.gold'), r: 16 }));
  });

  it('after a medal, offers the monument until one stands, and says what held each session back', () => {
    const w = landWorld(64);
    w.stats.population = 120_000;
    const stuck: SessionTally = { ...tally({ crowd: 100, jammed: 31, fill: 1 }, 'bronze'), judged: 10, pop: 1000, stuckSum: 300 };
    w.bigEvent = { ...preparing(), phase: 'done', medal: 'bronze', tallies: [stuck, stuck] };
    w.bigEventLog.games = { tick: w.tick, medal: 'bronze', held: 1, best: 'bronze' };
    const v = gamesView(w)!;
    for (const l of v.lines.slice(1)) expect(l.text).toContain('3%');   // the stuck share, on every session
    expect(v.checks?.[0].button?.act).toEqual({ do: 'pick', tool: 'gamesMonument' });
    expect(w.placeBuilding(20, 20, BUILDING_GAMES_MONUMENT)).toBe(true);
    expect(gamesView(w)!.checks).toBeUndefined();
  });

  it('warns of a village that will not fill, and in the last break of what it will need', () => {
    const w = landWorld(64);
    w.stats.population = 120_000;
    for (let x = 0; x < 64; x++) w.setRoad(x, 30, ROAD_STREET);
    expect(w.placeBuilding(10, 31, BUILDING_VILLAGE)).toBe(true);
    for (const i of w.buildingTilesAt(10, 31)) for (const l of [w.layers.power, w.layers.water, w.layers.sewage, w.layers.police, w.layers.fireStation, w.layers.school, w.layers.hospital]) l[i] = 1;
    const texts = () => { const v = gamesView(w)!; return [...v.lines, ...(v.checks ?? [])].map((l) => l.text).join('\n'); };
    w.bigEvent = preparing();
    expect(texts()).toContain('won\'t fill up');
    const session = tally({ crowd: 100, jammed: 0, fill: 1 }, 'gold');
    const closing = BALANCE.games.sessions.length - 1;
    w.bigEvent = { ...preparing(), phase: 'running', session: closing, nextStart: w.tick + 100, tallies: [...Array(closing).fill(session), { ...session, start: -1, medal: null }] };
    // "power, water and sewage"
    const [p, wa, se] = ['power', 'water', 'sewage'].map((n) => t('ui.games.need.' + n));
    expect(texts()).toContain(t('ui.games.village.willNeed', { what: p + t('ui.games.listSep') + wa + t('ui.games.and') + se }));
  });

  it('keeps offering a monument won before while later Games are prepared, run or called off', () => {
    const w = landWorld(64);
    w.stats.population = 120_000;
    w.bigEventLog.games = { tick: w.tick, medal: null, held: 2, best: 'gold', lacked: [] };
    const free = () => gamesView(w)!.checks?.some((c) => c.text === t('ui.games.monumentFree'));
    w.bigEvent = { ...preparing(), phase: 'done', medal: null };
    expect(free()).toBe(true);
    w.bigEvent = preparing();
    expect(free()).toBe(true);
    w.bigEvent = { ...preparing(), phase: 'running', nextStart: w.tick + 100 };
    expect(free()).toBe(true);
  });

  it('gives the deadline warning once, also after a save and load', () => {
    const w = landWorld(64);
    w.stats.population = 120_000;
    w.bigEvent = { ...preparing(), deadlineTick: w.tick + BALANCE.ticksPerDay, moneyPaid: 0, pcPaid: 0, bidTick: 0, repeat: false, nextStart: 0, tx: -1, ty: -1 };
    expect(eventWarning(w)).not.toBeNull();
    expect(eventWarning(w)).toBeNull();
    expect(eventWarning(deserialize(JSON.parse(JSON.stringify(serialize(w)))))).toBeNull();
  });

  it('has a Show button for every venue of the session, in a break and while it runs', () => {
    const w = landWorld(64);
    w.stats.population = 120_000;
    for (let x = 4; x <= 60; x++) w.setRoad(x, 27, 1);
    expect(w.placeBuilding(4, 20, BUILDING_STADIUM)).toBe(true);
    expect(w.placeBuilding(22, 23, BUILDING_AQUATICS)).toBe(true);
    expect(w.placeBuilding(40, 23, BUILDING_ARENA)).toBe(true);
    const labels = (venues: string[]) => venues.map((v) => t('ui.games.showVenue.' + v));
    const done = tally({ crowd: 100, jammed: 0, fill: 1 }, 'gold');
    for (const key of ['athletics', 'finals']) {
      const k = BALANCE.games.sessions.findIndex((x) => x.key === key), venues = BALANCE.games.sessions[k].venues;
      const next = { ...done, start: -1, medal: null, venues: {} };
      w.bigEvent = { ...preparing(), phase: 'running', session: k, nextStart: w.tick + 100, missing: [], tallies: [...Array(k).fill(done), next] };
      expect(gamesView(w)!.shows!.map((b) => b.label)).toEqual(labels(venues));
      w.bigEvent.tallies[k] = { ...next, start: w.tick };
      const running = gamesView(w)!;
      // While it runs each venue's column, named at its head, has its own Show.
      expect(running.venues!.map((c) => c.button?.act.do)).toEqual(venues.map(() => 'show'));
      expect(running.shows).toBeUndefined();
    }
  });
});

describe('the Games card: where the crowd goes', () => {
  it('lists three venues with a comma and one "and"', () => {
    const w = landWorld(64);
    w.stats.population = 120_000;
    const k = BALANCE.games.sessions.findIndex((x) => x.key === 'finals');
    const done = tally({ crowd: 100, jammed: 0, fill: 1 }, 'gold');
    w.bigEvent = { ...preparing(), phase: 'running', session: k, nextStart: w.tick + 100, missing: [], tallies: [...Array(k).fill(done), { ...done, start: -1, medal: null }] };
    expect(gamesView(w)!.lines.map((l) => l.text).join('\n')).toContain('At the Stadium, Aquatics center and Arena:');
  });
});
