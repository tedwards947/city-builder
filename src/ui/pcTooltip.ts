// The tooltip on the stats box's political capital figure and arrow: the Ordinances panel's own gain line, then what
// ordinance upkeep takes out of it, and what PC over the cap loses.

import type { World } from '../sim/World';
import { overCapFadePerDay } from '../sim/politics';
import { lastingBonus } from '../sim/bigEvents';
import { t } from '../i18n';
import { pcOutlook } from './ordinanceGain';
import { gainLine, signedGain } from './OrdinancePanel';
import { pcRate } from './pcFormat';

export function pcTooltip(world: World): string {
  if (world.tutorial) return t('ui.hud.pcFull');   // the tutorial holds PC full (tutorial/rules.ts)
  const { now, upkeep } = pcOutlook(world), before = now + upkeep;
  const lines = [gainLine(world).text];
  if (world.budget.politicalCapital < 0) lines.unshift(t('ui.hud.pcDebt'));
  if (upkeep > 0) lines.push(t('ui.hud.pcSplit', { gain: signedGain(before), upkeep: signedGain(-upkeep) }));
  // The county fair's lasting bonus is in the gain (politics.ts regenPerTick): say where it comes from.
  const fair = lastingBonus(world, 'fair');
  if (fair && fair.pc > 1) lines.push(t('ui.hud.pcFair', { pct: Math.round((fair.pc - 1) * 100) + '%', medal: t('ui.fair.medal.' + fair.medal) }));
  // Over the cap nothing is gained: upkeep and the fade come straight off.
  const fade = overCapFadePerDay(world), loss = fade > 0 ? pcRate(Math.min(0, before) - upkeep - fade) : '';
  if (loss) lines.push(t('ui.hud.pcOver', { rate: loss }));
  return lines.join('\n');
}
