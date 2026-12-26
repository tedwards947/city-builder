// The county fair's result card (ui/ResultCard.ts), from the fair just finished.

import type { World } from '../sim/World';
import type { CityEvents } from '../sim/EventBus';
import { bigEventDef } from '../sim/bigEvents';
import { cityHasStations } from '../sim/marathon';
import type { ResultCardSpec } from './ResultCard';
import { pcAmount } from './pcFormat';
import { t } from '../i18n';

/** Null for another event, or a fair called off (its toast says why). The marathon's card: marathonResult. */
export function fairResult(world: World, p: CityEvents['bigEventEnded']): ResultCardSpec | null {
  if (p.kind === 'marathon') return marathonResult(world, p);
  const e = world.bigEvent, def = bigEventDef('fair');
  if (p.kind !== 'fair' || p.medal === null || !e || !def) return null;
  const medal = p.medal as keyof typeof def.rewards;
  const word = (m: string) => t('ui.fair.medal.' + m);
  const bronze = medal === 'bronze';
  return {
    medal,
    event: t('ui.fair.title'),
    headline: t(`ui.toast.fair${medal === 'gold' ? 'Gold' : medal === 'silver' ? 'Silver' : 'Bronze'}Title`),
    result: t(bronze ? 'ui.eventResult.wonBronze' : 'ui.eventResult.won', { medal: word(medal) }),
    sessions: e.tallies.map((x, k) => ({ label: t('ui.fair.dayMedal', { n: k + 1, medal: word(x.medal ?? 'bronze') }), medal: x.medal ?? 'bronze' })),
    won: [
      t('ui.eventResult.pc', { pc: pcAmount(p.pc) }),
      t(def.rewards[medal].lift > 0 ? 'ui.eventResult.spendingAndLand' : 'ui.eventResult.spending', { days: p.boostDays }),
    ],
    tip: bronze && e.cause && e.cause !== 'coped' ? t('ui.fair.cause.' + e.cause) : undefined,
    cheer: bronze ? t('ui.eventResult.cheer') : undefined,
    button: t('ui.eventResult.button'),
  };
}

/** The marathon's result card (debug only, as the marathon is): its waves' medals, what it paid, what cost the most. */
export function marathonResult(world: World, p: CityEvents['bigEventEnded']): ResultCardSpec | null {
  const e = world.bigEvent, def = bigEventDef('marathon');
  if (p.kind !== 'marathon' || p.medal === null || !e || !def) return null;
  const medal = p.medal as keyof typeof def.rewards;
  const word = (m: string) => t('ui.fair.medal.' + m);
  const bronze = medal === 'bronze';
  return {
    medal,
    event: t('ui.marathon.title'),
    headline: t(`ui.toast.marathon${medal === 'gold' ? 'Gold' : medal === 'silver' ? 'Silver' : 'Bronze'}Title`),
    result: t(bronze ? 'ui.eventResult.wonBronze' : 'ui.eventResult.won', { medal: word(medal) }),
    sessions: e.tallies.map((x, k) => ({ label: t('ui.marathon.waveMedal', { n: k + 1, medal: word(x.medal ?? 'bronze') }), medal: x.medal ?? 'bronze' })),
    won: [t('ui.eventResult.pc', { pc: pcAmount(p.pc) }), t('ui.eventResult.spending', { days: p.boostDays })],
    tip: medal !== 'gold' && (e.cause === 'reach' || e.cause === 'way') ? t('ui.marathon.cause.' + e.cause) + (cityHasStations(world) ? ' ' + t('ui.marathon.rail') : '') : undefined,   // what to fix next time
    button: t('ui.eventResult.button'),
  };
}
