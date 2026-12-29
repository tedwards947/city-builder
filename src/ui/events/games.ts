// The Herculean Games' UI (sim/games.ts): what it registers in registry.ts.

import { BALANCE } from '../../data/balance';
import { BUILDING_AQUATICS, BUILDING_ARENA, BUILDING_VILLAGE, isStadiumKind } from '../../sim/constants';
import { bigEventDef, type Medal } from '../../sim/bigEvents';
import { setGamesSplit, splitPair } from '../../sim/games';
import { t, localeTag } from '../../i18n';
import { gamesCard, gamesCardSig } from '../GamesCard';
import { broadcastLine, calledOffWords, deadlineWarning, gamesCardShown, medalWord, sessionName } from '../gamesView';
import { lastingCase } from '../fairResult';
import { pcAmount } from '../pcFormat';
import { registerEventUi, type EventHost } from './registry';
import type { World } from '../../sim/World';
import type { GamesAct } from '../gamesView';

const title = (medal: Medal): string => t(`ui.toast.games${medal === 'gold' ? 'Gold' : medal === 'silver' ? 'Silver' : 'Bronze'}Title`);

/** The result's line for the monument: won, grown, or the same as the city already has. */
function lasting(medal: Medal, wasBest: Medal | null): { label: string; text: string } {
  const c = lastingCase(medal, wasBest), best = c === 'worse' ? wasBest! : medal;
  return { label: t('ui.eventResult.forGood'), text: t(`ui.games.lastingWon.${c === 'first' && best === 'gold' ? 'firstGold' : c}`, { medal: medalWord(best), r: BALANCE.games.monumentLift[best].radius }) };
}

/** Who moves into the athletes' village, on the result of the Games. */
function villageLine(v: { residents: number; upTo: number } | undefined): string[] {
  if (!v) return [];
  const n = v.residents.toLocaleString(localeTag()), max = v.upTo.toLocaleString(localeTag());
  return [t(v.residents === 0 ? 'ui.games.village.nobody' : v.residents < v.upTo ? 'ui.games.village.movePart' : 'ui.games.village.move', { n, max })];
}

/** What a press on the Games card does (exported for the tests: they have no DOM to click in). */
export function gamesAct(world: World, host: EventHost, a: GamesAct): void {
  if (a.do === 'bid') host.bid('games');
  else if (a.do === 'start') host.start();
  // The steps are the first venue's share (SPLIT_STEPS), so the tickets go toward the session's first venue.
  else if (a.do === 'split') host.change(() => { const pair = splitPair(world.bigEvent?.session ?? -1); if (pair) setGamesSplit(world, pair[0], a.share); });
  else if (a.do === 'pick') host.place(a.tool);
  else host.show(a.x, a.y);
}

registerEventUi({
  kind: 'games',

  cardShown: gamesCardShown,
  cardSig: gamesCardSig,
  holdsOthers: () => t('ui.games.afterGames'),
  card: (world, host) => gamesCard(world, (a) => gamesAct(world, host, a)),

  // For good (rule 9): the monument, which lifts land value round it by the best medal. The airport part isn't decided.
  result: (world, p) => {
    const e = world.bigEvent, def = bigEventDef('games');
    if (p.kind !== 'games' || !def) return null;
    // Called off costs the whole bid: it gets the window too, which no city alert can hold back.
    if (p.medal === null) {
      const words = calledOffWords(world);
      return { event: t('ui.games.title'), headline: t('ui.toast.gamesOffTitle'), result: words.result, sessions: [], won: [], tip: words.again, button: t('ui.eventResult.button') };
    }
    if (!e) return null;
    const medal = p.medal as Medal, bronze = medal === 'bronze';
    return {
      medal,
      event: t('ui.games.title'),
      headline: title(medal),
      result: t(bronze ? 'ui.eventResult.wonBronze' : 'ui.eventResult.won', { medal: medalWord(medal) }),
      lasting: lasting(medal, p.wasBest as Medal | null),
      sessions: e.tallies.map((x, k) => ({ label: t('ui.games.sessionMedal', { name: sessionName(k, e), medal: medalWord(x.medal ?? 'bronze') }), medal: x.medal ?? 'bronze' })),
      won: [...(e.broadcast ? [broadcastLine(e.broadcast)] : []), ...villageLine(e.village), t('ui.eventResult.pc', { pc: pcAmount(p.pc) }), t(def.rewards[medal].lift > 0 ? 'ui.eventResult.spendingAndLand' : 'ui.eventResult.spending', { days: p.boostDays })],
      tip: medal !== 'gold' && e.cause && e.cause !== 'coped' && e.cause !== 'way' ? t('ui.games.cause.' + e.cause) : undefined,
      cheer: bronze ? t('ui.games.cheer') : undefined,
      button: t('ui.eventResult.button'),
    };
  },

  toasts: {
    bid: (days) => ({ title: t('ui.toast.gamesBidTitle'), message: t('ui.toast.gamesBidMsg', { days }), type: 'info' }),
    start: () => ({ title: t('ui.toast.gamesStartTitle'), message: t('ui.toast.gamesStartMsg'), type: 'info' }),
    waiting: () => ({ title: t('ui.games.title'), message: t('ui.fair.waitingGame'), type: 'info' }),
    session: (_world, p) => {
      if (p.start || !p.medal || p.session + 1 >= p.of) return null;   // the closing's medal comes with the result
      const medal = p.medal as Medal;
      return { title: t('ui.games.sessionMedal', { name: sessionName(p.session), medal: medalWord(medal) }), message: t('ui.toast.gamesSessionMsg'), type: medal === 'bronze' ? 'warning' : 'info', medals: [medal] };
    },
    off: () => ({ title: t('ui.toast.gamesOffTitle'), message: t('ui.toast.gamesOffMsg'), type: 'warning' }),
  },
  heldKey: 'ui.toast.gamesHeld',

  warning: (world) => {
    const e = world.bigEvent, text = deadlineWarning(world);
    return e && text ? { key: String(e.deadlineTick), toast: { title: t('ui.games.title'), message: text, type: 'warning' } } : null;
  },

  // No pin over one venue: the card shows both side by side.
  stats: () => null,
  pin: 'venue',
  inspect: (world, _i, building) => {
    const e = world.bigEvent;
    const venue = isStadiumKind(building) || building === BUILDING_AQUATICS || building === BUILDING_ARENA || building === BUILDING_VILLAGE;
    return { live: false, note: venue && e?.kind === 'games' && e.phase !== 'done' ? t('ui.games.title') : undefined };
  },

  tip: {
    title: () => t('ui.games.title'),
    text: () => t('ui.tips.games'),
    due: (world) => world.stats.population >= BALANCE.games.minPopulation && gamesCardShown(world),
    known: (world) => world.bigEvent?.kind === 'games' || !!world.bigEventLog.games,
    free: (world) => !world.bigEvent || world.bigEvent.phase === 'done',
  },
});
