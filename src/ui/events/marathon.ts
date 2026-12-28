// The marathon's UI (sim/marathon.ts): what it registers in registry.ts.

import type { Medal } from '../../sim/bigEvents';
import { MARATHON, courseOf, tallyCrowdJam, tallyFill } from '../../sim/marathon';
import { t } from '../../i18n';
import { marathonCard, marathonCardShown, marathonCardSig } from '../MarathonCard';
import { marathonResult } from '../fairResult';
import { marathonStats } from '../marathonStats';
import { registerEventUi } from './registry';

registerEventUi({
  kind: 'marathon',

  cardShown: marathonCardShown,
  cardSig: marathonCardSig,
  holdsOthers: () => t('ui.fair.afterMarathon'),
  card: (world, host) => marathonCard(world, {
    draw: () => host.draw(),
    start: () => host.start(),
    show: (x, y) => host.show(x, y),
  }),

  result: marathonResult,

  toasts: {
    bid: (days) => ({ title: t('ui.toast.marathonBidTitle'), message: t('ui.toast.marathonBidMsg', { days }), type: 'info' }),
    start: () => ({ title: t('ui.toast.marathonStartTitle'), message: t('ui.toast.marathonStartMsg'), type: 'info' }),
    waiting: () => ({ title: t('ui.marathon.title'), message: t('ui.marathon.waitGame'), type: 'info' }),
    session: (world, p) => {
      if (p.start || !p.medal || p.session + 1 >= p.of) return null;
      // A wave's medal, and that the finish may move in the break.
      const medal = p.medal as Medal;
      const tal = world?.bigEvent?.tallies[p.session];
      const jam = tal ? Math.round(100 * tallyCrowdJam(tal)) + '%' : '', fill = tal ? Math.round(100 * tallyFill(tal)) + '%' : '';
      return { title: t('ui.toast.marathonWaveTitle', { n: p.session + 1, medal: t('ui.fair.medal.' + medal) }), message: t('ui.toast.marathonWaveMsg', { jam, fill }), type: medal === 'bronze' ? 'warning' : 'info', medals: [medal] };
    },
    off: () => ({ title: t('ui.toast.marathonOffTitle'), message: t('ui.toast.marathonOffMsg'), type: 'warning' }),
  },
  heldKey: 'ui.toast.raceOn',

  stats: marathonStats,
  pin: 'arch',
  // The race's live numbers on any tile of its course (a road).
  inspect: (world, i, building) => ({ live: building === 0 && !!courseOf(world)?.includes(i) }),

  tip: {
    title: () => t('ui.marathon.title'),
    text: () => t('ui.tips.marathon'),
    due: (world) => world.stats.population >= MARATHON.minPopulation && marathonCardShown(world),
    known: (world) => world.bigEvent?.kind === 'marathon' || !!world.bigEventLog.marathon,
    // Not while another event is under way: its offer would be blocked.
    free: (world) => !world.bigEvent || world.bigEvent.phase === 'done',
  },
});
