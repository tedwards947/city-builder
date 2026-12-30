// Inspect's line about a place (sim/people.ts, ?debug=true): its name and why (sim/placeReasons.ts), never who lives
// there. An everyday place has no line. With ?people=1, the mix itself follows in small print, for tuning.

import type { World } from '../sim/World';
import { RESIDENTS, feelAt, peopleAt, touristsAt, type Feel } from '../sim/people';
import { placeReasons } from '../sim/placeReasons';
import { FEEL_COLOR, PEOPLE_MIX_ON } from '../render/peopleView';
import { getLocale, t } from '../i18n';

/** By world, so that a city left behind is not held on to. */
const kept = new WeakMap<World, { key: string; html: string }>();

export function peopleLine(world: World, tx: number, ty: number): string {
  const feel = feelAt(world, tx, ty)?.feel;
  const named = !feel || feel === 'everyday' ? '' : nameLine(world, tx, ty, feel);
  return named + (PEOPLE_MIX_ON ? mixLine(world, tx, ty) : '');
}

/** The pane redraws while the game runs, and the reasons look round the tile: kept until the city or the day moves on. */
function nameLine(world: World, tx: number, ty: number, feel: Feel): string {
  const key = `${tx},${ty},${feel},${world.growthKey(20)},${getLocale()}`;
  const had = kept.get(world);
  if (had?.key === key) return had.html;
  const colour = feel === 'suburb' ? '#4fc48e' : feel === 'industrial' ? '#c9ab88' : FEEL_COLOR[feel];
  const name = `<b style="color:${colour}">${t(`ui.people.feel.${feel}`)}</b>`;
  const [a, b] = placeReasons(world, tx, ty, feel).map((r) => t(`ui.people.why.${r}`));
  const why = b ? t('ui.people.why.both', { a, b }) : a;
  const html = `<div class="ti-detail" style="margin:4px 0">${why ? t('ui.people.why.line', { feel: name, why }) : name}</div>`;
  kept.set(world, { key, html });
  return html;
}

function mixLine(world: World, tx: number, ty: number): string {
  const mix = peopleAt(world, tx, ty);
  if (!mix) return '';
  const small = RESIDENTS.map((g) => [g, mix[g]] as const).sort((a, b) => b[1] - a[1])
    .filter(([, v]) => v >= 0.05).slice(0, 5).map(([g, v]) => `${t(`ui.people.group.${g}`)} ${Math.round(100 * v)}%`);
  const tourists = touristsAt(world, tx, ty);
  if (tourists >= 0.2) small.push(`<span style="white-space:nowrap">+ ${t('ui.people.tourists')} ${Math.round(100 * tourists)}</span>`);
  return `<div class="ti-detail" style="margin:4px 0;color:#999;font-size:11px">${small.join(' · ')}</div>`;
}
