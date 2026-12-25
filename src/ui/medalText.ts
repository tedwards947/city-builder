// The medal word in its own colour (gold, silver, bronze), wherever an event tells it. The sentence stays one
// translated string: the word is found in it afterwards, so each language keeps its own order.

import type { Medal } from '../sim/bigEvents';
import { t } from '../i18n';

export interface MedalPart { text: string; medal?: Medal }

/**
 * `text` in parts, with each of `medals` marked in turn (the first match after the one before). `word` is the medal's
 * word in the reader's language; case is ignored ("Gold for the county fair"), and a following 奖 or 賞 goes with it.
 */
export function medalParts(text: string, medals: readonly Medal[], word: (m: Medal) => string): MedalPart[] {
  const parts: MedalPart[] = [];
  const low = text.toLowerCase();
  let from = 0;
  for (const medal of medals) {
    const w = word(medal).toLowerCase(), at = w ? low.indexOf(w, from) : -1;
    if (at < 0) continue;
    let end = at + w.length;
    if (text[end] === '奖' || text[end] === '賞') end++;
    if (at > from) parts.push({ text: text.slice(from, at) });
    parts.push({ text: text.slice(at, end), medal });
    from = end;
  }
  if (from < text.length) parts.push({ text: text.slice(from) });
  return parts;
}

/** Colour the medal words in an element that holds plain text. */
export function colorMedals(el: HTMLElement, medals: readonly Medal[]): void {
  const parts = medalParts(el.textContent ?? '', medals, (m) => t('ui.fair.medal.' + m));
  el.textContent = '';
  for (const p of parts) {
    if (!p.medal) { el.append(p.text); continue; }
    const span = document.createElement('span');
    span.className = 'medal-word medal-' + p.medal;
    span.textContent = p.text;
    el.append(span);
  }
}
