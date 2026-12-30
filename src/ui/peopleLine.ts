// Inspect's lines about a place's people (sim/people.ts, ?debug=true): what it feels like and who mostly lives there, then
// the mix itself in small print, for tuning. Empty while that is not running, and where hardly anything stands.

import type { World } from '../sim/World';
import { RESIDENTS, feelAt, peopleAt, touristsAt } from '../sim/people';
import { FEEL_COLOR } from '../render/peopleView';
import { t } from '../i18n';

export function peopleLine(world: World, tx: number, ty: number): string {
  const feel = feelAt(world, tx, ty), mix = peopleAt(world, tx, ty);
  if (!feel && !mix) return '';
  const everyday = !feel || feel.feel === 'everyday';
  const name = everyday ? '' : `<b style="color:${feel.feel === 'suburb' ? '#4fc48e' : feel.feel === 'industrial' ? '#c9ab88' : FEEL_COLOR[feel.feel]}">${t(`ui.people.feel.${feel.feel}`)}</b>`;
  const div = (s: string, style = ''): string => `<div class="ti-detail" style="margin:4px 0;${style}">${s}</div>`;
  if (!mix) return div(t('ui.people.lineShops', { feel: everyday ? t('ui.people.feel.everyday') : name }));
  const order = RESIDENTS.map((g) => [g, mix[g]] as const).sort((a, b) => b[1] - a[1]);
  const group = (k: number): string => t(`ui.people.group.${order[k][0]}`);
  const who = order[1][1] > 0.6 * order[0][1] ? t('ui.people.two', { a: group(0), b: group(1) }) : t('ui.people.one', { a: group(0) });
  const tourists = touristsAt(world, tx, ty);
  const small = order.filter(([, v]) => v >= 0.05).slice(0, 5).map(([g, v]) => `${t(`ui.people.group.${g}`)} ${Math.round(100 * v)}%`);
  if (tourists >= 0.2) small.push(`<span style="white-space:nowrap">+ ${t('ui.people.tourists')} ${Math.round(100 * tourists)}</span>`);
  return div(everyday ? t('ui.people.lineEveryday', { who }) : t('ui.people.line', { feel: name, who })) + div(small.join(' · '), 'color:#999;font-size:11px');
}
