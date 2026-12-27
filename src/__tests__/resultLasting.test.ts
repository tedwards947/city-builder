// The result cards' line for the bonus for good (ui/fairResult.ts): a first or better medal names the new bonus
// (a better one says from what to what), the same medal says it is kept and doesn't stack, a worse one keeps the
// best medal's. The numbers come from the events' rewards. With the shipped fair and marathon.

import { describe, it, expect } from 'vitest';
import type { World } from '../sim/World';
import type { BigEventKind, BigEventState, Medal } from '../sim/bigEvents';
import { recordMedal } from '../sim/bigEvents';
import { FAIR_DEF } from '../sim/countyFair';
import { MARATHON_DEF } from '../sim/marathon';
import { lastingCase } from '../ui/fairResult';
import { eventResult as fairResult } from '../ui/events';
import { landWorld } from './pcTestWorld';
import { setLocale, t } from '../i18n';

let w: World;
const pct = (k: number) => Math.round((k - 1) * 100) + '%';
const fairPct = (m: Medal) => pct(FAIR_DEF.rewards[m].lasting!.pc!);
const maraPct = (m: Medal) => pct(MARATHON_DEF.rewards[m].lasting!.shops!);

/** The card for a `kind` event just ended with `medal`, the city's best before it `was` (as the sim emits it). */
function card(kind: BigEventKind, medal: Medal, was: Medal | null) {
  w = landWorld(48);
  w.bigEventLog = {};
  if (was) recordMedal(w, kind, was);
  const n = kind === 'fair' ? 3 : 2;
  w.bigEvent = { kind, phase: 'done', medal, tallies: Array.from({ length: n }, () => ({ medal })), cause: 'coped' } as unknown as BigEventState;
  recordMedal(w, kind, medal);                                         // the sim records the medal before it emits
  return fairResult(w, { kind, medal, wasBest: was, pc: 10, boostDays: 90, tx: 0, ty: 0 })!;
}

describe('the result card\'s bonus for good', () => {
  it('tells first, better, same and worse apart', () => {
    expect(lastingCase('bronze', null)).toBe('first');
    expect(lastingCase('gold', 'silver')).toBe('better');
    expect(lastingCase('silver', 'silver')).toBe('same');
    expect(lastingCase('bronze', 'gold')).toBe('worse');
  });

  for (const [kind, key, of] of [['fair', 'fair', fairPct], ['marathon', 'marathon', maraPct]] as const) {
    describe(kind, () => {
      it('a first medal: its bonus, from the rewards, set apart with its label', () => {
        const c = card(kind, 'silver', null);
        expect(c.lasting).toEqual({ label: t('ui.eventResult.forGood'), text: t(`ui.${key}.lastingWon.first`, { pct: of('silver'), was: '', medal: t('ui.fair.medal.silver') }) });
        expect(c.lasting!.text).toContain(of('silver'));
        expect(c.won.length).toBeGreaterThan(0);                       // the PC and the boom still listed below it
      });

      it('a better medal: from what to what', () => {
        const c = card(kind, 'gold', 'bronze');
        expect(c.lasting!.text).toBe(t(`ui.${key}.lastingWon.better`, { pct: of('gold'), was: of('bronze'), medal: t('ui.fair.medal.gold') }));
        expect(c.lasting!.text).toContain(of('bronze'));
        expect(c.lasting!.text).toContain(of('gold'));
      });

      it('the same medal: kept, and it doesn\'t stack', () => {
        const c = card(kind, 'gold', 'gold');
        expect(c.lasting!.text).toBe(t(`ui.${key}.lastingWon.same`, { pct: of('gold'), was: of('gold'), medal: t('ui.fair.medal.gold') }));
        expect(c.lasting!.text).toContain(of('gold'));
        expect(c.lasting!.text).not.toContain(pct(1 + 2 * (of === fairPct ? FAIR_DEF.rewards.gold.lasting!.pc! - 1 : MARATHON_DEF.rewards.gold.lasting!.shops! - 1)));
      });

      it('a worse medal: the better medal\'s bonus is kept, not the new one\'s', () => {
        const c = card(kind, 'bronze', 'gold');
        expect(c.lasting!.text).toBe(t(`ui.${key}.lastingWon.worse`, { pct: of('gold'), was: of('gold'), medal: t('ui.fair.medal.gold') }));
        expect(c.lasting!.text).toContain(of('gold'));
        expect(c.lasting!.text).not.toContain(of('bronze'));
      });
    });
  }

  it('the fair\'s card never mentions the marathon, in any language', () => {
    for (const lang of ['en', 'zh', 'ja'] as const) {
      setLocale(lang);
      for (const [m, was] of [['gold', null], ['gold', 'bronze'], ['gold', 'gold'], ['bronze', 'gold']] as const) {
        const c = card('fair', m, was);
        const all = [c.lasting!.label, c.lasting!.text, ...c.won].join(' ');
        expect(all).not.toContain(t('ui.marathon.title'));
        expect(all).not.toMatch(/\{\w+\}/);                           // every placeholder filled
      }
    }
    setLocale('en');
  });
});
