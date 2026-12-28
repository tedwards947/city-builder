// Everything the Herculean Games' quest log card says (sim/games.ts; rules docs/GAMES_DESIGN.md), worked out as plain
// data. ui/GamesCard.ts only draws it, and the card's signature is this data itself, so nothing shown can go stale.

import type { World } from '../sim/World';
import type { Tool } from '../input/InputController';
import { BALANCE } from '../data/balance';
import { BUILDING_AQUATICS, BUILDING_GAMES_MONUMENT, BUILDING_ARENA, BUILDING_STADIUM, BUILDING_VILLAGE, isStadiumKind } from '../sim/constants';
import { bigEventDef, bigEventDebug, bigSessionOn, bidBlocker, bidPcCost, readyToStart, repeatWaitDays, sessionSeats, tallyStuck, visitorsShown, type Medal, type SessionTally } from '../sim/bigEvents';
import { canSplit, splitToward, cutOffMean, gamesReadiness, gamesResult, gamesSessionMedal, gamesSplit, stationHint, stationNear, streetsJammed, venueJoinsCity, gamesSites, gamesVenue, gamesVillageLacks, sessionVenues, venueStats, GAMES_VENUES, type GamesVenue } from '../sim/games';
import { monumentMedal, villageNeeds } from '../sim/gamesVenues';
import { gamePaused, realSeconds } from '../gameSpeed';
import { eventOn } from '../sim/eventDays';
import { pcAmount } from './pcFormat';
import { t } from '../i18n';

const G = BALANCE.games;
const pct = (x: number): string => Math.round(x * 100) + '%';
// A share held against a limit is rounded away from it, so a miss never reads as a pass ("2% stuck, needs 2% or less"):
// jam and residents stuck up, fill down.
const pctUp = (x: number): string => Math.ceil(x * 100 - 1e-9) + '%';
const pctDown = (x: number): string => Math.floor(x * 100 + 1e-9) + '%';
/** Small shares (residents stuck) to a tenth. */
const pct1Up = (x: number): string => Math.ceil(x * 1000 - 1e-9) / 10 + '%';
const pct1 = (x: number): string => +(x * 100).toFixed(1) + '%';
const num = (n: number): string => Math.round(n).toLocaleString('en-US');
const money = (n: number): string => '$' + num(n);
export const medalWord = (m: Medal): string => t('ui.fair.medal.' + m);
const venueName = (v: string): string => t('ui.games.venue.' + v);
export const sessionName = (k: number): string => t(`ui.games.session.s${k + 1}`);

export type GamesAct = { do: 'bid' } | { do: 'split'; share: number } | { do: 'start' } | { do: 'pick'; tool: Tool } | { do: 'show'; x: number; y: number };
export interface GamesButton { label: string; act: GamesAct }
export interface GamesText {
  text: string;
  medals?: Medal[];
  /** Stands out: what a glance should catch. */
  lead?: boolean;
  /** The one thing to fix, marked off, with its button. */
  fix?: boolean;
  /** Something wrong that the player can see to before it costs. */
  warn?: boolean;
  button?: GamesButton;
}
export interface GamesVenueColumn { name: string; lines: string[]; medal: Medal; trouble: boolean; button?: GamesButton }

/** The ticket split between the next session's two venues: the steps to pick from, and what each venue gets. */
export interface GamesSplitView {
  title: string;
  advice: string;
  steps: { label: string; share: number; on: boolean }[];
  venues: { name: string; lines: string[] }[];
}

export interface GamesView {
  lines: GamesText[];
  split?: GamesSplitView;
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

/** Real minutes `days` of game time take at the current speed. */
const minutes = (days: number): number => Math.max(1, Math.round(realSeconds(days * BALANCE.ticksPerDay) / 60));

/** When the warning starts: this many days before the deadline, or this much real time, whichever comes first. */
const WARN_DAYS = 75, WARN_SECONDS = 300;

/** Close to the deadline with something not ready: the words that say what, and what it costs. Null otherwise. */
export function deadlineWarning(world: World): string | null {
  const r = gamesReadiness(world);
  if (!r || (r.daysLeft > WARN_DAYS && realSeconds(r.daysLeft * BALANCE.ticksPerDay) > WARN_SECONDS)) return null;
  const missing = [...GAMES_VENUES, 'village' as const].filter((v) => r.lacks[v].length > 0);
  if (!missing.length) return null;
  return t(missing.length === 1 ? 'ui.games.warn.lateOne' : 'ui.games.warn.lateMany', { min: minutes(r.daysLeft), what: list(world, missing) });
}

/** The venues named, saying so where one stands but has no road: it is not "no stadium". */
const list = (world: World, venues: readonly string[]): string => venues.map((v) => {
  const venue = v as GamesVenue;
  const roadless = v !== 'village' && gamesVenue(world, venue) === null && placeOf(world, gamesSites().kinds[venue]) !== null;
  return roadless ? t('ui.games.hasNoRoad', { venue: t('ui.games.late.' + venue) }) : venueName(v);
}).join(t('ui.games.listSep'));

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

/** A village ready for the Games that would not fill up afterwards says so (too few school, hospital or police places, or dirty air). */
function villageReady(world: World, name: string): string {
  const n = villageNeeds(world);
  return n && n.residents < n.upTo ? t('ui.games.village.notFull', { name, n: num(n.residents), max: num(n.upTo) }) : name;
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
    text: lacks.length === 0 ? villageReady(world, name) : t('ui.games.needs', { name, what: lacks.map((n) => t('ui.games.need.' + n)).join(t('ui.games.and')) }),
    button: show(placeOf(world, [BUILDING_VILLAGE])),
  });
  return out;
}

/** The best result still possible: gold in every session to come. */
function bestLine(medals: readonly Medal[], sessions: number): GamesText {
  const best = gamesResult([...medals, ...Array<Medal>(Math.max(0, sessions - medals.length)).fill('gold')], 0);
  return { text: t('ui.games.best', { medal: medalWord(best) }), medals: [best] };
}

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
    if (stuck > need.stuck) return { key: 'stuck', venue: fullest?.[0] ?? null, text: t('ui.games.why.stuck', { pct: pct1Up(stuck), medal: word, max: pct1(need.stuck) }) };
    if (emptiest && emptiest[1].fill < need.fill) return { key: 'fill', venue: emptiest[0], text: t('ui.games.why.fill', { pct: pctDown(emptiest[1].fill), venue: venueName(emptiest[0]), medal: word, min: pct(need.fill) }) };
    if (fullest && jam > need.jam) return { key: 'jam', venue: fullest[0], text: t('ui.games.why.jam', { pct: pctUp(jam), venue: venueName(fullest[0]), medal: word, max: pct(need.jam) }) };
  }
  return { key: 'gold', venue: null, text: t('ui.games.why.gold') };
}

function sessionJamOf(tally: SessionTally): number {
  const vs = Object.values(tally.venues ?? {}), crowd = vs.reduce((s, v) => s + v.crowd, 0);
  return crowd > 0 ? vs.reduce((s, v) => s + v.jammed, 0) / crowd : 0;
}

/**
 * One thing worth doing in the break before session `next`, about a venue that session uses: a station by it where
 * sim/games.ts says one would help (wider streets barely do in a break), else what the latest session there lacked
 * besides room on the streets. Nothing when that went well, or when there has been none yet.
 */
function hint(world: World, tallies: readonly SessionTally[], next: number): GamesText | null {
  const station = stationHint(world);
  if (station) return { text: t('ui.games.hint.jam', { venue: t('ui.games.late.' + station) }), fix: true, button: showVenue(world, station) };
  const going = sessionVenues(world, next).map((x) => x.v);
  for (let k = next - 1; k >= 0; k--) {
    if (!sessionVenues(world, k).some((x) => going.includes(x.v))) continue;
    const why = sessionWhy(tallies[k]);
    if (why.key === 'gold' || why.key === 'lost' || why.key === 'jam' || !why.venue || !going.includes(why.venue)) return null;
    return { text: t('ui.games.hint.' + why.key, { venue: venueName(why.venue) }), fix: true, button: showVenue(world, why.venue) };
  }
  return null;
}

/** A judged session in one line: its medal, its jam, and the line the next medal up draws where the jam is over it. */
function sessionRow(tally: SessionTally, k: number): GamesText {
  const medal = tally.medal!, next: 'silver' | 'gold' = medal === 'bronze' ? 'silver' : 'gold';
  const jam = sessionJamOf(tally), max = G.medals[next].jam;
  const head = t('ui.games.sessionMedal', { name: sessionName(k), medal: medalWord(medal) });
  const over = medal !== 'gold' && jam > max;
  let text = t(over ? 'ui.games.rowNeeds' : 'ui.games.row', { medal: head, pct: pctUp(jam), next: medalWord(next), max: pct(max) });
  // Held back by something other than the jam: say what.
  const reason = medal !== 'gold' && !over ? sessionWhy(tally) : null;
  if (reason && reason.key !== 'jam') text = t('ui.games.lastLine', { medal: text, why: reason.text });
  return { text, medals: [medal] };
}

/** Every judged session, a line each. */
const rows = (tallies: readonly SessionTally[]): GamesText[] => tallies.flatMap((x, k) => (x.medal ? [sessionRow(x, k)] : []));

/** The steps offered, as the pool's share: from 80/20 to 20/80 with the shipped 55/45 among them. */
const SPLIT_STEPS = [0.8, 0.65, 0.55, 0.35, 0.2];

/** The split for the next session: the steps, and each venue's visitors at the split in force and its jam last time. */
function splitView(world: World, tallies: readonly SessionTally[], k: number): GamesSplitView | undefined {
  // Offered only where moving tickets has won better medals (sim/games.ts splitBlocker), toward the venue with the station.
  const toward = canSplit(world) ? splitToward(world) : null;
  if (!toward) return undefined;
  const there = t('ui.games.late.' + toward);
  const now = gamesSplit(world, k), seats = sessionSeats(world, bigEventDef('games')!, k);
  return {
    title: t('ui.games.split.title'),
    advice: t('ui.games.split.move', { venue: there.charAt(0).toUpperCase() + there.slice(1) }),
    steps: SPLIT_STEPS.map((share) => ({ label: `${Math.round(share * 100)}/${Math.round((1 - share) * 100)}`, share, on: Math.abs(share - now.aquatics) < 0.001 })),
    venues: (['aquatics', 'arena'] as const).map((v) => {
      let jam: number | null = null;
      for (let i = k - 1; i >= 0 && jam === null; i--) jam = venueStats(tallies[i])[v]?.jam ?? null;
      return { name: venueName(v), lines: [t('ui.games.split.visitors', { n: num(seats * now[v]) }), jam === null ? t(stationNear(world, v) ? 'ui.games.split.station' : 'ui.games.split.unused') : t('ui.games.split.lastJam', { pct: pctUp(jam) })] };
    }),
  };
}

/** Venues whose streets everyday traffic already jams, and venues no road from the city reaches. */
function warnings(world: World): GamesText[] {
  const late = (v: GamesVenue) => ({ venue: t('ui.games.late.' + v) });
  return [
    ...streetsJammed(world).map((v) => ({ text: '⚠ ' + t('ui.games.warn.jammed', late(v)), warn: true })),
    ...GAMES_VENUES.filter((v) => !venueJoinsCity(world, v)).map((v) => ({ text: '⚠ ' + t('ui.games.warn.noRoad', late(v)), warn: true })),
  ];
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
    lines: [t('ui.games.jam', { pct: pctUp(s.jam) }), t('ui.games.fill', { pct: pctDown(s.fill) }), ...(s.rawJam > 0 && 1 - s.jam / s.rawJam >= 0.005 ? [t('ui.games.lifted', { pct: pct(1 - s.jam / s.rawJam) })] : [])],
    medal,
    trouble: medal !== 'gold',
    button: show(placeOf(world, gamesSites().kinds[v])),
  };
}

const bidAgain = (days: number): string => t('ui.games.bidAgain', { n: num(days), min: minutes(days) });

/** The words for the result window of Games called off: what was not ready, and when to bid again. */
export function calledOffWords(world: World): { result: string; again?: string } {
  const lacked = world.bigEventLog.games?.lacked ?? [];
  // The window's title already says the Games are called off.
  return { result: lacked.length ? t('ui.games.notReady', { what: list(world, lacked) }) : t('ui.games.bidLost'), again: calledOff(world)[1]?.text };
}

/** The last Games were called off: what was not ready, and the wait before the next bid. */
function calledOff(world: World): GamesText[] {
  const lacked = world.bigEventLog.games?.lacked ?? [], wait = repeatWaitDays(world, bigEventDef('games')!);
  return [
    { text: lacked.length ? t('ui.games.calledOff', { what: list(world, lacked) }) : t('ui.games.calledOffPlain') },
    ...(wait > 0 ? [{ text: bidAgain(wait) }] : []),
  ];
}

/** The monument a medal has won, while none stands: free to place. */
function monumentRow(world: World): GamesView['checks'] {
  if (monumentMedal(world) === null || world.buildings.some((b) => b.kind === BUILDING_GAMES_MONUMENT)) return undefined;
  return [{ done: false, text: t('ui.games.monumentFree'), button: { label: t('ui.games.place'), act: { do: 'pick', tool: 'gamesMonument' } } }];
}

export function gamesView(world: World): GamesView | null {
  if (!gamesCardShown(world)) return null;
  const def = bigEventDef('games')!;
  const e = world.bigEvent?.kind === 'games' ? world.bigEvent : null;
  const line = (text: string): GamesText => ({ text });

  if (!e) {
    const why = bidBlocker(world, 'games'), costs = buildingCosts(world);
    // Called off, the event is gone at once: the card says why until the city can bid again.
    if (why === 'wait' && world.bigEventLog.games?.medal === null) return { lines: calledOff(world), checks: monumentRow(world) };
    const v: GamesView = {
      lines: [
        line(t('ui.games.offer')),
        line(t('ui.games.allFour')),
        line(t('ui.games.room')),
        ...(costs.stadium ? [line(t('ui.games.alsoStadium', { money: money(costs.stadium) }))] : []),
        line(t('ui.games.buildCost', { money: money(costs.all) })),
        line(t('ui.games.prep', { days: def.prepDays, min: minutes(def.prepDays) })),
        line(t('ui.fair.price', { money: money(def.bidMoney(world)), pc: pcAmount(bidPcCost(world, def)) })),
        ...warnings(world),
      ],
    };
    v.checks = monumentRow(world);
    if (why === null) v.button = { label: t('ui.fair.bid'), act: { do: 'bid' } };
    else v.note = why === 'wait' ? t('ui.fair.wait', { n: repeatWaitDays(world, def) }) : why === 'running' ? t('ui.games.afterOther') : t('ui.fair.blocked.' + why);
    return v;
  }

  if (e.phase === 'preparing') {
    const list = checks(world), ready = list.every((c) => c.done);
    const days = Math.max(0, Math.ceil((e.deadlineTick - world.tick) / BALANCE.ticksPerDay));
    const late = deadlineWarning(world);
    return {
      lines: [],
      checks: [...list, ...(monumentRow(world) ?? [])],   // (a monument from an earlier Games: not one of the targets)
      after: [
        ...(late ? [{ text: '⚠ ' + late, warn: true }] : []),
        ...(late ? [] : [line(ready ? t('ui.games.startsAlone', { days }) : t('ui.games.allFour'))]),
        ...warnings(world),
        ...(late ? [] : [line(t('ui.games.trains'))]),
      ],
      time: t('ui.games.daysLeft', { n: days, min: minutes(days) }),
      soon: late !== null,
      button: readyToStart(world) ? { label: t('ui.games.open'), act: { do: 'start' } } : undefined,
    };
  }

  if (e.phase === 'done') {
    if (e.medal === null) return { lines: calledOff(world), checks: monumentRow(world) };
    return { lines: [{ text: t('ui.games.over', { medal: medalWord(e.medal) }), medals: [e.medal] }, ...rows(e.tallies)], checks: monumentRow(world) };
  }

  const k = e.session, of = def.sessions.length, tally = e.tallies[k];
  const judged = e.tallies.map((x) => x.medal).filter((m): m is Medal => m !== null);
  const after: GamesText[] = [...rows(e.tallies), bestLine(judged, of)];

  if (tally && tally.start >= 0 && bigSessionOn(world)) {
    const venues = sessionVenues(world, k).map((x) => column(world, x.v, tally));
    const lines = [line(t('ui.games.now', { n: k + 1, of, name: sessionName(k) })), line(t('ui.games.crowd', { n: num(visitorsShown(world)), seats: num(sessionSeats(world, def)) }))];
    if (Math.round(tally.stuckNow) > 0) lines.push(line(t('ui.fair.stuck', { n: num(tally.stuckNow) })));
    if (tally.judged > 0) { const m = gamesSessionMedal(tally); lines.push({ text: t('ui.fair.onTrack', { medal: medalWord(m) }), medals: [m] });
      // Residents stuck across the city hold the medal down however well each venue is doing: say so while it counts.
      const next = m === 'bronze' ? 'silver' : 'gold', stuck = tallyStuck(tally), max = G.medals[next].stuck;
      if (m !== 'gold' && stuck > max) lines.push({ text: '⚠ ' + t('ui.games.stuckNow', { pct: pct1Up(stuck), medal: medalWord(next), max: pct1(max) }), warn: true });
    }
    const trouble = sessionVenues(world, k).map(({ v }) => troubleLine(v, tally)).filter((x): x is GamesText => x !== null);
    const left = realSeconds(tally.start + def.sessions[k].ticks - world.tick);
    return { lines, venues, checks: monumentRow(world), after: [...trouble, ...after], time: t('ui.fair.secondsLeft', { n: left }) };
  }

  // A break (or the wait for the opening): what comes next, the one thing to do about it, then how the last one went.
  const wait = realSeconds(e.nextStart - world.tick);
  const where = sessionVenues(world, k).map((x) => venueName(x.v)).join(t('ui.games.and'));
  const next = wait === 0 && eventOn(world) ? t('ui.fair.waitingGame') : wait === 0 && gamePaused() ? t('ui.games.unpause', { name: sessionName(k) }) : t('ui.games.next', { name: sessionName(k), s: wait });
  const lines: GamesText[] = [{ text: next, lead: true }];
  if (where) lines.push(line(t('ui.games.where', { venues: where, n: num(sessionSeats(world, def, k)) })));
  // Homes cut off by a removed road, where that was most of who was stuck: still to be put right before the next one.
  const cut = e.tallies[k - 1];
  if (cut && tallyStuck(cut) > G.medals.gold.stuck && cutOffMean(cut) >= 0.5 * tallyStuck(cut)) lines.push({ text: '⚠ ' + t('ui.games.warn.cutOff'), warn: true });
  const h = hint(world, e.tallies, k), at = sessionVenues(world, k)[0];
  if (h) lines.push(h);
  // The last break: what the village will be short of once it is homes.
  const short = k === of - 1 ? villageNeeds(world)?.short ?? [] : [];
  if (short.length) lines.push(line(t('ui.games.village.willNeed', { what: short.map((n) => t('ui.games.need.' + n)).join(t('ui.games.and')) })));
  // With nothing to fix, the button goes to where the crowd is headed next.
  return { lines, checks: monumentRow(world), split: splitView(world, e.tallies, k), after: [...rows(e.tallies), bestLine(judged, of)], button: !h && at ? showVenue(world, at.v) : undefined };
}
