// Everything the Herculean Games' quest log card says (sim/games.ts; rules docs/GAMES_DESIGN.md), worked out as plain
// data. ui/GamesCard.ts only draws it, and the card's signature is this data itself, so nothing shown can go stale.

import type { World } from '../sim/World';
import type { Tool } from '../input/InputController';
import { BALANCE } from '../data/balance';
import { BUILDING_AQUATICS, BUILDING_ARENA, BUILDING_STADIUM, BUILDING_VILLAGE, isStadiumKind } from '../sim/constants';
import { bigEventDef, bigEventDebug, bigSessionOn, bidBlocker, bidPcCost, readyToStart, repeatWaitDays, sessionSeats, tallyStuck, visitorsShown, type Medal, type SessionTally } from '../sim/bigEvents';
import { gamesResult, gamesSessionMedal, gamesSites, gamesVenue, gamesVillageLacks, sessionVenues, venueStats, GAMES_VENUES, type GamesVenue } from '../sim/games';
import { eventOn } from '../sim/eventDays';
import { hasPlatforms, stationPlatform } from '../sim/buildingShapes';
import { pcAmount } from './pcFormat';
import { t } from '../i18n';

const G = BALANCE.games;
const TICKS_PER_SECOND = 2;   // at 1×
const pct = (x: number): string => Math.round(x * 100) + '%';
/** Small shares (residents stuck) to a tenth. */
const pct1 = (x: number): string => +(x * 100).toFixed(1) + '%';
const num = (n: number): string => Math.round(n).toLocaleString('en-US');
const money = (n: number): string => '$' + num(n);
export const medalWord = (m: Medal): string => t('ui.fair.medal.' + m);
const venueName = (v: string): string => t('ui.games.venue.' + v);
export const sessionName = (k: number): string => t(`ui.games.session.s${k + 1}`);

export type GamesAct = { do: 'bid' } | { do: 'start' } | { do: 'pick'; tool: Tool } | { do: 'show'; x: number; y: number };
export interface GamesButton { label: string; act: GamesAct }
export interface GamesText {
  text: string;
  medals?: Medal[];
  /** Stands out: what a glance should catch. */
  lead?: boolean;
  /** The one thing to fix, marked off, with its button. */
  fix?: boolean;
  button?: GamesButton;
}
export interface GamesVenueColumn { name: string; lines: string[]; medal: Medal; trouble: boolean; button?: GamesButton }

export interface GamesView {
  lines: GamesText[];
  /** The things to build, ticked off. */
  checks?: { done: boolean; text: string; button?: GamesButton }[];
  /** The session's venues, side by side. */
  venues?: GamesVenueColumn[];
  /** Under the venues or the list. */
  after?: GamesText[];
  /** The right column: days or seconds left, and the card's main button (or why there is none). */
  time?: string;
  soon?: boolean;
  button?: GamesButton;
  note?: string;
}

/** Whether the card has anything to show: a Games under way, or a big enough city (debug only until the Games ship). */
export function gamesCardShown(world: World): boolean {
  const def = bigEventDef('games');
  if (!def || (def.debugOnly && !bigEventDebug())) return false;
  return world.bigEvent?.kind === 'games' || (!world.tutorial && world.stats.population >= G.minPopulation);
}

/** The middle of a venue's building, for Show. */
function placeOf(world: World, kinds: readonly number[]): { x: number; y: number } | null {
  const b = world.buildings.find((q) => kinds.includes(q.kind));
  if (!b) return null;
  const tiles = world.buildingTilesAt(b.tx, b.ty), W = world.grid.width;
  if (!tiles.length) return { x: b.tx, y: b.ty };
  return { x: Math.round(tiles.reduce((s, i) => s + (i % W), 0) / tiles.length), y: Math.round(tiles.reduce((s, i) => s + Math.floor(i / W), 0) / tiles.length) };
}

const show = (at: { x: number; y: number } | null): GamesButton | undefined => at ? { label: t('ui.games.show'), act: { do: 'show', ...at } } : undefined;

/** "Show the pool": a button that says where it goes. */
const showVenue = (world: World, v: GamesVenue): GamesButton | undefined => {
  const at = placeOf(world, gamesSites().kinds[v]);
  return at ? { label: t('ui.games.showVenue.' + v), act: { do: 'show', ...at } } : undefined;
};

/** What the buildings still to be built cost: the venues and the village, and the stadium's own price if the city has none. */
export function buildingCosts(world: World): { all: number; stadium: number } {
  const has = (test: (kind: number) => boolean) => world.buildings.some((b) => test(b.kind));
  const cost = (kind: number) => BALANCE.buildings[kind]?.cost ?? 0;
  const stadium = has(isStadiumKind) ? 0 : cost(BUILDING_STADIUM);
  // Each Games needs a new village; the pool and the arena stay.
  const rest = [BUILDING_AQUATICS, BUILDING_ARENA].filter((k) => !has((q) => q === k)).reduce((s, k) => s + cost(k), 0) + cost(BUILDING_VILLAGE);
  return { all: stadium + rest, stadium };
}

/** Stadium, pool, arena and village: built and ready, or what is wrong and where to go. */
function checks(world: World): NonNullable<GamesView['checks']> {
  const out: NonNullable<GamesView['checks']> = GAMES_VENUES.map((v) => {
    const done = gamesVenue(world, v) !== null, at = placeOf(world, gamesSites().kinds[v]);
    if (done) return { done, text: venueName(v), button: show(at) };
    if (at) return { done, text: t('ui.games.needs', { name: venueName(v), what: t('ui.games.need.road') }), button: show(at) };
    return { done, text: venueName(v), button: { label: t('ui.games.place'), act: { do: 'pick', tool: v as Tool } } };
  });
  const lacks = gamesVillageLacks(world), name = venueName('village');
  if (lacks === null) out.push({ done: false, text: name, button: { label: t('ui.games.place'), act: { do: 'pick', tool: 'village' } } });
  else out.push({
    done: lacks.length === 0,
    text: lacks.length === 0 ? name : t('ui.games.needs', { name, what: lacks.map((n) => t('ui.games.need.' + n)).join(t('ui.games.and')) }),
    button: show(placeOf(world, [BUILDING_VILLAGE])),
  });
  return out;
}

/** Which of the pool, the arena and the village is the one not ready (the list runs stadium first). */
const lateOne = (list: NonNullable<GamesView['checks']>): string => ['aquatics', 'arena', 'village'][list.slice(1).findIndex((c) => !c.done)];

/** The best result still possible: gold in every session to come, less a medal per missing venue. */
function bestLine(medals: readonly Medal[], sessions: number, missing: number): GamesText {
  const best = gamesResult([...medals, ...Array<Medal>(Math.max(0, sessions - medals.length)).fill('gold')], missing);
  return { text: t('ui.games.best', { medal: medalWord(best) }), medals: [best] };
}

/** The medals won, leaving out session `skip` (one the card already names). */
const soFar = (tallies: readonly SessionTally[], skip = -1): GamesText | null => {
  const done = tallies.map((x, k) => ({ k, m: x.medal })).filter((x): x is { k: number; m: Medal } => x.m !== null && x.k !== skip);
  return done.length ? { text: done.map((x) => t('ui.games.sessionMedal', { name: sessionName(x.k), medal: medalWord(x.m) })).join(' · '), medals: done.map((x) => x.m) } : null;
};

type Why = { key: 'gold' | 'lost' | 'stuck' | 'fill' | 'jam'; venue: GamesVenue | null; text: string };

/** What held a judged session back from the next medal up (rule 4: fill at every venue, residents stuck, the jam). */
export function sessionWhy(tally: SessionTally): Why {
  const medal = tally.medal ?? gamesSessionMedal(tally);
  const next: 'silver' | 'gold' = medal === 'bronze' ? 'silver' : 'gold', need = G.medals[next], word = medalWord(next);
  const stats = Object.entries(venueStats(tally)) as [GamesVenue, { jam: number; fill: number }][];
  if (tally.lost) return { key: 'lost', venue: null, text: t('ui.games.why.lost') };
  if (medal !== 'gold') {
    const stuck = tallyStuck(tally);
    const emptiest = [...stats].sort((a, b) => a[1].fill - b[1].fill)[0];
    const fullest = [...stats].sort((a, b) => b[1].jam - a[1].jam)[0];
    const jam = stats.length ? sessionJamOf(tally) : 0;
    if (stuck > need.stuck) return { key: 'stuck', venue: fullest?.[0] ?? null, text: t('ui.games.why.stuck', { pct: pct1(stuck), medal: word, max: pct1(need.stuck) }) };
    if (emptiest && emptiest[1].fill < need.fill) return { key: 'fill', venue: emptiest[0], text: t('ui.games.why.fill', { pct: pct(emptiest[1].fill), venue: venueName(emptiest[0]), medal: word, min: pct(need.fill) }) };
    if (fullest && jam > need.jam) return { key: 'jam', venue: fullest[0], text: t('ui.games.why.jam', { pct: pct(jam), venue: venueName(fullest[0]), medal: word, max: pct(need.jam) }) };
  }
  return { key: 'gold', venue: null, text: t('ui.games.why.gold') };
}

function sessionJamOf(tally: SessionTally): number {
  const vs = Object.values(tally.venues ?? {}), crowd = vs.reduce((s, v) => s + v.crowd, 0);
  return crowd > 0 ? vs.reduce((s, v) => s + v.jammed, 0) / crowd : 0;
}

/** Track within walking distance of a venue's gates, and no station there yet (the walk as TransitSystem links it). */
function roomForStation(world: World, v: GamesVenue): boolean {
  const gates = gamesVenue(world, v)?.gates ?? [], W = world.grid.width, H = world.grid.height, walk = BALANCE.leisure.event.walk.tiles;
  const near = (tx: number, ty: number) => gates.some((g) => Math.abs(g % W - tx) + Math.abs(Math.floor(g / W) - ty) <= walk);
  if (world.buildings.some((b) => (hasPlatforms(b.kind) || stationPlatform(b.kind, 0).length > 0) && near(b.tx, b.ty))) return false;
  return gates.some((g) => {
    for (let y = Math.max(0, Math.floor(g / W) - walk); y <= Math.min(H - 1, Math.floor(g / W) + walk); y++)
      for (let x = Math.max(0, g % W - walk); x <= Math.min(W - 1, g % W + walk); x++) if (world.layers.rail[y * W + x] && near(x, y)) return true;
    return false;
  });
}

/**
 * One thing worth doing in the break before session `next`: about the latest session that used the same venues, so the
 * hint is about where the crowd is going. Nothing when that went well, or when there has been none yet.
 */
function hint(world: World, tallies: readonly SessionTally[], next: number): GamesText | null {
  const going = sessionVenues(world, next).map((x) => x.v);
  for (let k = next - 1; k >= 0; k--) {
    if (!sessionVenues(world, k).some((x) => going.includes(x.v))) continue;
    const why = sessionWhy(tallies[k]);
    if (why.key === 'gold' || why.key === 'lost' || !why.venue || !going.includes(why.venue)) return null;
    // A jam's fix is a station (wider streets barely help in a break): worth saying only where one can go and none is.
    if (why.key === 'jam' && !roomForStation(world, why.venue)) return null;
    const venue = why.key === 'jam' ? t('ui.games.late.' + why.venue) : venueName(why.venue);
    return { text: t('ui.games.hint.' + why.key, { venue }), fix: true, button: showVenue(world, why.venue) };
  }
  return null;
}

/** Which number marks a venue as in trouble (the worse of the two against gold), or null. */
function troubleLine(v: GamesVenue, tally: SessionTally): GamesText | null {
  const s = venueStats(tally)[v], g = G.medals.gold;
  if (!s) return null;
  if (s.fill < g.fill) return { text: t('ui.games.trouble.fill', { venue: venueName(v) }), lead: true };
  return s.jam > g.jam ? { text: t('ui.games.trouble.jam', { venue: venueName(v) }), lead: true } : null;
}

function column(world: World, v: GamesVenue, tally: SessionTally): GamesVenueColumn {
  const s = venueStats(tally)[v] ?? { jam: 0, fill: 1, rawJam: 0 }, g = G.medals.gold, sv = G.medals.silver;
  const medal: Medal = s.jam <= g.jam && s.fill >= g.fill ? 'gold' : s.jam <= sv.jam && s.fill >= sv.fill ? 'silver' : 'bronze';
  return {
    name: venueName(v),
    // The share of the jam that walkers from a station took off, where it shows as a whole percent.
    lines: [t('ui.games.jam', { pct: pct(s.jam) }), t('ui.games.fill', { pct: pct(s.fill) }), ...(s.rawJam > 0 && 1 - s.jam / s.rawJam >= 0.005 ? [t('ui.games.lifted', { pct: pct(1 - s.jam / s.rawJam) })] : [])],
    medal,
    trouble: medal !== 'gold',
    button: show(placeOf(world, gamesSites().kinds[v])),
  };
}

export function gamesView(world: World): GamesView | null {
  if (!gamesCardShown(world)) return null;
  const def = bigEventDef('games')!;
  const e = world.bigEvent?.kind === 'games' ? world.bigEvent : null;
  const line = (text: string): GamesText => ({ text });

  if (!e) {
    const why = bidBlocker(world, 'games'), costs = buildingCosts(world);
    const v: GamesView = {
      lines: [
        line(t('ui.games.offer')),
        line(t('ui.games.build')),
        ...(costs.stadium ? [line(t('ui.games.alsoStadium', { money: money(costs.stadium) }))] : []),
        line(t('ui.games.buildCost', { money: money(costs.all) })),
        line(t('ui.games.prep', { days: def.prepDays, min: Math.round(def.prepDays * BALANCE.ticksPerDay / TICKS_PER_SECOND / 60) })),
        line(t('ui.fair.price', { money: money(def.bidMoney(world)), pc: pcAmount(bidPcCost(world, def)) })),
      ],
    };
    if (why === null) v.button = { label: t('ui.fair.bid'), act: { do: 'bid' } };
    else v.note = why === 'wait' ? t('ui.fair.wait', { n: repeatWaitDays(world, def) }) : why === 'running' ? t('ui.games.afterOther') : t('ui.fair.blocked.' + why);
    return v;
  }

  if (e.phase === 'preparing') {
    const list = checks(world), stadium = list[0].done;
    const missing = list.slice(1).filter((c) => !c.done).length;
    const days = Math.max(0, Math.ceil((e.deadlineTick - world.tick) / BALANCE.ticksPerDay));
    const best = gamesResult(Array<Medal>(def.sessions.length).fill('gold'), missing);
    return {
      lines: [],
      checks: list,
      after: [
        !stadium ? line('⚠ ' + t('ui.games.noStadium'))
          : missing === 0 ? { text: t('ui.games.best', { medal: medalWord(best) }), medals: [best] }
            : { text: missing === 1 ? t('ui.games.bestLate', { what: t('ui.games.late.' + lateOne(list)), medal: medalWord(best) }) : t('ui.games.bestLateMany', { medal: medalWord(best) }), medals: [best] },
        line(t('ui.games.trains')),
      ],
      time: t('ui.games.daysLeft', { n: days }),
      soon: days < 30,
      button: readyToStart(world) ? { label: t('ui.games.open'), act: { do: 'start' } } : undefined,
    };
  }

  const missing = e.missing?.length ?? 0;
  if (e.phase === 'done') {
    if (e.medal === null) return { lines: [line(t('ui.games.calledOff'))] };
    const medals = soFar(e.tallies);
    return { lines: [{ text: t('ui.games.over', { medal: medalWord(e.medal) }), medals: [e.medal] }, ...(medals ? [medals] : [])] };
  }

  const k = e.session, of = def.sessions.length, tally = e.tallies[k];
  const judged = e.tallies.map((x) => x.medal).filter((m): m is Medal => m !== null);
  const medals = soFar(e.tallies), after: GamesText[] = [...(medals ? [medals] : []), bestLine(judged, of, missing)];

  if (tally && tally.start >= 0 && bigSessionOn(world)) {
    const venues = sessionVenues(world, k).map((x) => column(world, x.v, tally));
    const lines = [line(t('ui.games.now', { n: k + 1, of, name: sessionName(k) })), line(t('ui.games.crowd', { n: num(visitorsShown(world)), seats: num(sessionSeats(world, def)) }))];
    if (Math.round(tally.stuckNow) > 0) lines.push(line(t('ui.fair.stuck', { n: num(tally.stuckNow) })));
    if (tally.judged > 0) { const m = gamesSessionMedal(tally); lines.push({ text: t('ui.fair.onTrack', { medal: medalWord(m) }), medals: [m] }); }
    const trouble = sessionVenues(world, k).map(({ v }) => troubleLine(v, tally)).filter((x): x is GamesText => x !== null);
    const left = Math.max(0, Math.ceil((tally.start + def.sessions[k].ticks - world.tick) / TICKS_PER_SECOND));
    return { lines, venues, after: [...trouble, ...after], time: t('ui.fair.secondsLeft', { n: left }) };
  }

  // A break (or the wait for the opening): what comes next, the one thing to do about it, then how the last one went.
  const wait = Math.max(0, Math.ceil((e.nextStart - world.tick) / TICKS_PER_SECOND));
  const where = sessionVenues(world, k).map((x) => venueName(x.v)).join(t('ui.games.and'));
  const lines: GamesText[] = [{ text: wait === 0 && eventOn(world) ? t('ui.fair.waitingGame') : t('ui.games.next', { name: sessionName(k), s: wait }), lead: true }];
  if (where) lines.push(line(t('ui.games.where', { venues: where, n: num(sessionSeats(world, def, k)) })));
  // PR (b): the ticket split between the next session's two venues goes here (setGamesSplit), the break's main action.
  const h = hint(world, e.tallies, k), at = sessionVenues(world, k)[0];
  if (h) lines.push(h);
  const last = k > 0 ? e.tallies[k - 1] : null;
  if (last?.medal) lines.push({ text: t('ui.games.lastLine', { medal: t('ui.games.sessionMedal', { name: sessionName(k - 1), medal: medalWord(last.medal) }), why: sessionWhy(last).text }), medals: [last.medal] });
  // The last session is named above: the medals line has the ones before it.
  const earlier = soFar(e.tallies, last?.medal ? k - 1 : -1);
  // With nothing to fix, the button goes to where the crowd is headed next.
  return { lines, after: [...(earlier ? [earlier] : []), bestLine(judged, of, missing)], button: !h && at ? showVenue(world, at.v) : undefined };
}
