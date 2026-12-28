// The county fair's UI (sim/countyFair.ts): what it registers in registry.ts.

import { BUILDING_FAIRGROUND } from '../../sim/constants';
import { lastingBonus, tallyShare, tallyStuck, type Medal } from '../../sim/bigEvents';
import { COUNTY_FAIR, FAIR_DEF } from '../../sim/countyFair';
import { t } from '../../i18n';
import { fairCard, fairCardShown, fairCardSig } from '../FairCard';
import { fairResult } from '../fairResult';
import { fairStats } from '../fairStats';
import { landValueFair } from '../landValueInfo';
import { registerEventUi } from './registry';

registerEventUi({
  kind: 'fair',

  cardShown: fairCardShown,
  cardSig: fairCardSig,
  holdsOthers: () => t('ui.marathon.afterFair'),
  card: (world, host) => fairCard(world, {
    bid: () => host.bid('fair'),
    place: () => host.place('fairground'),
    start: () => host.start(),
  }),

  result: fairResult,

  toasts: {
    bid: (days) => ({ title: t('ui.toast.fairBidTitle'), message: t('ui.toast.fairBidMsg', { days }), type: 'info' }),
    start: () => ({ title: t('ui.toast.fairStartTitle'), message: t('ui.toast.fairStartMsg'), type: 'info' }),
    waiting: () => ({ title: t('ui.fair.title'), message: t('ui.fair.waitingGame'), type: 'info' }),
    session: (world, p) => {
      if (p.start || !p.medal || p.session + 1 >= p.of) return null;   // the last day's medal comes with the result
      const medal = p.medal as Medal;
      const tal = world?.bigEvent?.tallies[p.session];
      const fill = tal ? Math.round(100 * tallyShare(tal)) + '%' : '';
      const stuck = tal ? (100 * tallyStuck(tal)).toFixed(1) + '%' : '';
      return { title: t('ui.toast.fairDayTitle', { n: p.session + 1, medal: t('ui.fair.medal.' + medal) }), message: t('ui.toast.fairDayMsg', { fill, stuck }), type: medal === 'bronze' ? 'warning' : 'info', medals: [medal] };
    },
    off: () => ({ title: t('ui.toast.fairOffTitle'), message: t('ui.toast.fairOffMsg'), type: 'warning' }),
  },
  heldKey: 'ui.toast.eventOn',

  stats: fairStats,
  pin: 'venue',
  inspect: (world, _i, building) => {
    if (building !== BUILDING_FAIRGROUND) return { live: false };
    // Its lasting lift goes with it if it is demolished; the political capital stays (it belongs to the medal).
    const best = lastingBonus(world, 'fair');
    return {
      live: world.bigEvent?.kind === 'fair',
      note: best && best.lift > 0 ? t('ui.tileInfo.fairKeeps', { lift: best.lift, r: FAIR_DEF.rewards[best.medal].lasting?.radius ?? FAIR_DEF.liftRadius, medal: t('ui.fair.medal.' + best.medal) }) : undefined,
    };
  },
  landValueLine: (world, tx, ty) => {
    const lv = landValueFair(world, tx, ty);
    return lv ? t('ui.tileInfo.landValueFair', { points: lv.points, medal: t('ui.fair.medal.' + lv.medal) }) : null;
  },
  pcLine: (world) => {
    // The lasting bonus is in the political capital gain (politics.ts regenPerTick): say where it comes from.
    const best = lastingBonus(world, 'fair');
    return best && best.pc > 1 ? t('ui.hud.pcFair', { pct: Math.round((best.pc - 1) * 100) + '%', medal: t('ui.fair.medal.' + best.medal) }) : null;
  },

  tip: {
    title: () => t('ui.fair.title'),
    text: () => t('ui.tips.fair'),
    // The city's size, not its peak: a big city saved before the fair came hears of it too.
    due: (world) => world.stats.population >= COUNTY_FAIR.minPopulation,
    known: (world) => !!(world.bigEvent || world.bigEventLog.fair),
    free: () => true,
  },
});
