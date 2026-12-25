// The county fair's result card (ui/ResultCard.ts), from the fair just finished.

import type { World } from '../sim/World';
import type { CityEvents } from '../sim/EventBus';
import { bigEventDef } from '../sim/bigEvents';
import type { ResultCardSpec } from './ResultCard';
import { pcAmount } from './pcFormat';
import { t } from '../i18n';

/** Null for another event, or a fair called off (its toast says why). */
export function fairResult(world: World, p: CityEvents['bigEventEnded']): ResultCardSpec | null {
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
