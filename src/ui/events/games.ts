// The Herculean Games' UI (sim/games.ts): what it registers in registry.ts.

import { BALANCE } from '../../data/balance';
import { BUILDING_AQUATICS, BUILDING_ARENA, BUILDING_VILLAGE, isStadiumKind } from '../../sim/constants';
import { bigEventDef, type Medal } from '../../sim/bigEvents';
import { gamesResult, setGamesSplit } from '../../sim/games';
import { t } from '../../i18n';
import { gamesCard, gamesCardSig } from '../GamesCard';
import { gamesCardShown, medalWord, sessionName } from '../gamesView';
import { pcAmount } from '../pcFormat';
import { registerEventUi } from './registry';

const title = (medal: Medal): string => t(`ui.toast.games${medal === 'gold' ? 'Gold' : medal === 'silver' ? 'Silver' : 'Bronze'}Title`);

registerEventUi({
  kind: 'games',

  cardShown: gamesCardShown,
  cardSig: gamesCardSig,
  holdsOthers: () => t('ui.games.afterGames'),
  card: (world, host) => gamesCard(world, (a) => {
    if (a.do === 'bid') host.bid('games');
    else if (a.do === 'start') host.start();
    else if (a.do === 'split') host.change(() => setGamesSplit(world, 'aquatics', a.share));
    else if (a.do === 'pick') host.place(a.tool);
    else host.show(a.x, a.y);
  }),

  // The lasting prize is not picked yet (docs/GAMES_DESIGN.md rule 9): no line for it.
  result: (world, p) => {
    const e = world.bigEvent, def = bigEventDef('games');
    if (p.kind !== 'games' || p.medal === null || !e || !def) return null;
    const medal = p.medal as Medal, bronze = medal === 'bronze', missing = e.missing?.length ?? 0;
    // Held back by what was missing: the sessions alone would have done better.
    const capped = missing > 0 && gamesResult(e.tallies.map((x) => x.medal ?? 'bronze'), 0) !== medal;
    return {
      medal,
      event: t('ui.games.title'),
      headline: title(medal),
      result: t(bronze ? 'ui.eventResult.wonBronze' : 'ui.eventResult.won', { medal: medalWord(medal) }),
      sessions: e.tallies.map((x, k) => ({ label: t('ui.games.sessionMedal', { name: sessionName(k), medal: medalWord(x.medal ?? 'bronze') }), medal: x.medal ?? 'bronze' })),
      won: [t('ui.eventResult.pc', { pc: pcAmount(p.pc) }), t(def.rewards[medal].lift > 0 ? 'ui.eventResult.spendingAndLand' : 'ui.eventResult.spending', { days: p.boostDays })],
      tip: capped ? t('ui.games.cause.missing') : medal !== 'gold' && e.cause && e.cause !== 'coped' && e.cause !== 'way' ? t('ui.games.cause.' + e.cause) : undefined,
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
