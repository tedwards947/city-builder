// What the Herculean Games' card says (ui/gamesView.ts) in each state.

import { describe, it, expect, afterAll } from 'vitest';
import { gamesView, sessionWhy } from '../ui/gamesView';
import { gamesCardSig } from '../ui/GamesCard';
import { World } from '../sim/World';
import { setBigEventDebug, type BigEventState, type SessionTally } from '../sim/bigEvents';
import '../sim/games';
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

describe('the Games card', () => {
  it('is only for a big city before a bid, and offers the bid', () => {
    expect(gamesView(city(50_000))).toBeNull();
    const v = gamesView(city())!;
    expect(v.lines.map((l) => l.text)).toContain(t('ui.games.build'));
  });

  it('lists the four things to build, each with where to get it, and no Open until ready', () => {
    const w = city();
    w.bigEvent = preparing();
    const v = gamesView(w)!;
    expect(v.checks!.map((c) => [c.done, c.button!.act])).toEqual(['stadium', 'aquatics', 'arena', 'village'].map((tool) => [false, { do: 'pick', tool }]));
    expect(v.button).toBeUndefined();
    expect(v.after!.map((l) => l.text)).toContain('⚠ ' + t('ui.games.noStadium'));
    expect(gamesCardSig(w)).toBe(JSON.stringify(v));   // the signature is what is shown
  });

  it('says why a session missed the next medal', () => {
    expect(sessionWhy(tally({ crowd: 100, jammed: 30, fill: 0.9 }, 'silver')).key).toBe('jam');
    expect(sessionWhy(tally({ crowd: 100, jammed: 5, fill: 0.6 }, 'silver')).key).toBe('fill');
    expect(sessionWhy(tally({ crowd: 100, jammed: 5, fill: 0.9 }, 'gold')).key).toBe('gold');
  });

  it('in a break: the last medal, why, what is next and the best still possible', () => {
    const w = city();
    w.bigEvent = { ...preparing(), phase: 'running', session: 1, nextStart: w.tick + 100, missing: ['village'], tallies: [tally({ crowd: 100, jammed: 30, fill: 0.9 }, 'silver'), tally({ crowd: 0, jammed: 0, fill: 0 }, 'gold')] };
    w.bigEvent.tallies[1] = { ...w.bigEvent.tallies[1], start: -1, medal: null };
    const v = gamesView(w)!;
    // What is next first, standing out; how the last one went after it, medal and why in one line.
    expect(v.lines[0]).toEqual({ text: t('ui.games.next', { name: t('ui.games.session.s2'), s: 50 }), lead: true });
    expect(v.lines.at(-1)!.medals).toEqual(['silver']);
    expect(v.after!.at(-1)).toMatchObject({ medals: ['silver'] });   // one venue missing: silver at best
  });
});
