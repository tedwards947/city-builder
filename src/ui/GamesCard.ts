// The Herculean Games' quest log card: draws what ui/gamesView.ts says.

import type { World } from '../sim/World';
import { gamesView, type GamesAct, type GamesButton, type GamesText } from './gamesView';
import { colorMedals } from './medalText';
import { t } from '../i18n';

function el<K extends keyof HTMLElementTagNameMap>(tag: K, cls: string, text = ''): HTMLElementTagNameMap[K] {
  const e = document.createElement(tag);
  e.className = cls;
  if (text) e.textContent = text;
  return e;
}

export function gamesCardSig(world: World): string {
  const v = gamesView(world);
  return v ? JSON.stringify(v) : '';
}

export function gamesCard(world: World, act: (a: GamesAct) => void): HTMLElement | null {
  const v = gamesView(world);
  if (!v) return null;
  const row = el('div', 'rq-row fair-card games-card');
  const text = el('div', 'rq-text');
  const right = el('div', 'rq-right');
  const button = (b: GamesButton) => {
    const e = el('button', 'rq-show', b.label);
    e.type = 'button';
    e.addEventListener('click', () => act(b.act));
    return e;
  };
  const line = (into: HTMLElement, l: GamesText) => {
    const holder = l.fix ? into.appendChild(el('div', 'games-fix')) : into;
    const e = holder.appendChild(el('small', l.lead ? 'games-lead' : l.warn ? 'games-warn' : '', l.text));
    if (l.medals) colorMedals(e, l.medals);
    if (l.button) holder.appendChild(button(l.button));
  };
  text.append(el('b', '', t('ui.games.title')));
  const split = () => {
    const s = v.split!, box = el('div', 'games-split');
    box.append(el('small', 'games-lead', s.title), el('small', '', s.advice));
    const steps = el('div', 'games-steps');
    for (const step of s.steps) {
      const b = button({ label: step.label, act: { do: 'split', share: step.share } });
      if (step.on) b.classList.add('on');
      b.setAttribute('aria-pressed', String(step.on));
      steps.append(b);
    }
    const cols = el('div', 'games-venues');
    for (const c of s.venues) {
      const col = el('div', 'games-venue');
      col.append(el('b', '', c.name));
      for (const x of c.lines) col.append(el('small', '', x));
      cols.append(col);
    }
    box.append(steps, cols);
    text.append(box);
  };
  let placed = false;
  for (const l of v.lines) {
    if (l.fix && v.split && !placed) { split(); placed = true; }
    line(text, l);
  }
  if (v.split && !placed) split();
  if (v.checks) for (const c of v.checks) {
    const item = el('div', 'games-check' + (c.done ? ' done' : ''));
    item.append(el('small', '', (c.done ? '✓ ' : '○ ') + c.text));
    if (c.button) item.append(button(c.button));
    text.append(item);
  }
  if (v.venues) {
    const cols = el('div', 'games-venues');
    for (const c of v.venues) {
      const col = el('div', 'games-venue' + (c.trouble ? ' trouble' : ''));
      col.append(el('b', `medal-${c.medal}`, (c.trouble ? '⚠ ' : '') + c.name));
      for (const s of c.lines) col.append(el('small', '', s));
      if (c.button) col.append(button(c.button));
      cols.append(col);
    }
    text.append(cols);
  }
  for (const l of v.after ?? []) line(text, l);
  if (v.time) right.append(el('span', 'rq-days' + (v.soon ? ' soon' : ''), v.time));
  if (v.button) right.append(button(v.button));
  for (const b of v.shows ?? []) right.append(button(b));
  if (v.note) right.append(el('small', '', v.note));
  row.append(text, right);
  return row;
}
