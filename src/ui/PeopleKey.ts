// The key of the places view (render/peopleView.ts, ?debug=true); with ?people=1 also the switch to the people map. It
// stands where the other views' keys are drawn, bottom left, above the music bar on a phone.

import type { World } from '../sim/World';
import { FEELS, RESIDENTS, feelClusters } from '../sim/people';
import { FEEL_COLOR, PEOPLE_MIX_ON, PEOPLE_VIEW, RESIDENT_COLOR, peopleViewOn, type PeopleMode } from '../render/peopleView';
import { legendPlace } from '../render/legendPlace';
import { t } from '../i18n';

const cap = (s: string): string => s.charAt(0).toLocaleUpperCase() + s.slice(1);

/** On a touch screen Inspect's pane reaches down over the key's place, unless it sits at the top. It names the feel itself, so the key steps aside. */
export function underInspect(): boolean {
  const pane = document.body.classList.contains('hud-touch') ? document.getElementById('tile-info') : null;
  return pane !== null && !pane.classList.contains('hidden') && pane.dataset.anchor !== 'top';
}

export class PeopleKey {
  private readonly el = document.createElement('div');
  private shown = '';
  private readonly changed: () => void;

  constructor(parent: HTMLElement, changed: () => void) {
    this.changed = changed;
    this.el.id = 'people-key';
    this.el.style.cssText = 'position:absolute;left:10px;display:none;z-index:20;box-sizing:border-box;padding:7px 9px;background:rgba(13,27,42,0.86);color:#ccc;font-size:12px;line-height:1.5;border-radius:4px;pointer-events:auto;user-select:none;-webkit-user-select:none';
    parent.appendChild(this.el);
  }

  update(world: World, open: boolean): void {
    const on = open && peopleViewOn(world) && !underInspect(), mode = PEOPLE_VIEW.mode, empty = on && mode === 'feel' && feelClusters(world).length === 0;
    const key = on ? `${mode}|${empty}|${t('ui.people.modeFeel')}|${legendPlace.lift}|${legendPlace.clear}` : '';
    if (key === this.shown) return;
    this.shown = key;
    this.el.style.display = on ? 'block' : 'none';
    if (!on) return;
    this.el.style.bottom = legendPlace.lift + 10 + 'px';
    this.el.style.maxWidth = `min(430px, calc(100vw - ${legendPlace.clear + 20}px))`;
    const button = (m: PeopleMode, label: string): string => `<button data-mode="${m}" aria-pressed="${m === mode}" style="font:inherit;font-weight:700;min-height:32px;padding:4px 14px;margin-right:6px;border:1px solid #5a6b7c;border-radius:4px;cursor:pointer;background:${m === mode ? '#e8e4d8' : 'transparent'};color:${m === mode ? '#111' : '#ddd'}">${label}</button>`;
    const rows = mode === 'feel'
      ? FEELS.filter((f) => f !== 'everyday').map((f) => [FEEL_COLOR[f], t(`ui.people.feel.${f}`)])
      : RESIDENTS.map((g) => [RESIDENT_COLOR[g], cap(t(`ui.people.group.${g}`))]);
    this.el.innerHTML = (PEOPLE_MIX_ON ? `<div style="margin-bottom:5px">${button('feel', t('ui.people.modeFeel'))}${button('people', t('ui.people.modePeople'))}</div>` : '')
      + `<div style="display:flex;flex-wrap:wrap;gap:1px 13px">${rows.map(([c, s]) => `<span style="white-space:nowrap"><i style="display:inline-block;width:10px;height:10px;margin-right:5px;background:${c}"></i>${s}</span>`).join('')}</div>`
      + (empty ? `<div style="color:#999;margin-top:3px">${t('ui.people.none')}</div>` : '');
    for (const b of this.el.querySelectorAll('button')) b.addEventListener('click', () => {
      PEOPLE_VIEW.mode = b.dataset.mode as PeopleMode;
      this.update(world, true);
      this.changed();
    });
  }
}
