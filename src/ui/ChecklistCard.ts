// The checklist card of the first real city (TUTORIAL_DESIGN.md): five lines, ticked by the city itself; a line
// opens to the sentence the practice town would have taught. One line on a phone until tapped. Closing it, or
// ticking all five, ends it for good.

import type { World } from '../sim/World';
import { FIRST_CITY_STEPS } from '../tutorial/steps';
import { checklistComplete, markChecklistOver, tickChecklist } from '../tutorial/checklist';
import { placeCard } from './cardPlacement';
import { t } from '../i18n';

const CHECK_MS = 1000;
/** How long the last line stays before the card goes for good. */
const DONE_MS = 15_000;
/** The practice town's card that teaches each line (its copy is reused); the fire line has words of its own. */
const TAUGHT: Record<string, string> = { street: 'start', homes: 'zone', utilities: 'utilities', jobs: 'work' };

function node<K extends keyof HTMLElementTagNameMap>(tag: K, cls: string, text = ''): HTMLElementTagNameMap[K] {
  const e = document.createElement(tag);
  e.className = cls;
  if (text) e.textContent = text;
  return e;
}

export class ChecklistCard {
  private readonly card: HTMLElement;
  private readonly storage: Storage | null;
  private world: World | null = null;
  /** The line whose sentence shows. */
  private open: string | null = null;
  /** On a phone: the whole list is out, not just the next line. */
  private unfolded = false;
  private lastCheck = -Infinity;
  private drawn = '';
  /** When all five were first seen ticked. */
  private completeAt: number | null = null;

  constructor(storage: Storage | null) {
    this.storage = storage;
    this.card = node('div', 'tut-card tut-check');
    this.card.id = 'checklist-card';
    this.card.hidden = true;
    document.body.append(this.card);
  }

  /** Call every frame with the city in play (null: none to show it for, e.g. the title screen is up). */
  update(world: World | null, now: number): void {
    const next = world?.checklist ? world : null;
    if (next !== this.world) {
      this.world = next;
      this.open = null;
      this.unfolded = false;
      this.lastCheck = -Infinity;
      this.drawn = '';
      this.completeAt = null;
    }
    if (!next) { if (!this.card.hidden) { this.card.hidden = true; placeCard(this.card); } return; }
    if (now - this.lastCheck < CHECK_MS) return;
    this.lastCheck = now;
    tickChecklist(next);
    if (checklistComplete(next)) this.completeAt ??= now;
    if (this.completeAt !== null && now - this.completeAt >= DONE_MS) { this.close(); return; }
    this.draw();
  }

  private close(): void {
    markChecklistOver(this.storage);
    if (this.world) delete this.world.checklist;
    this.world = null;
    this.card.hidden = true;
    placeCard(this.card);
  }

  private draw(): void {
    const world = this.world!, done = world.checklist!.done;
    const touch = document.body.classList.contains('hud-touch');
    const small = touch && window.matchMedia('(max-width: 600px), (max-height: 500px)').matches;
    const complete = checklistComplete(world);
    const sig = [done.join(), this.open, this.unfolded, small, touch, t('ui.tutorial.check.title')].join('|');
    if (sig !== this.drawn) {
      this.drawn = sig;
      this.card.textContent = '';
      // Folded (a phone): the next line and the close button share one row, with no heading.
      const folded = small && !this.unfolded && !complete;
      this.card.classList.toggle('folded', folded);
      const top = this.card.appendChild(node('div', 'tut-top'));
      if (folded) {
        const step = FIRST_CITY_STEPS.find((s) => !done.includes(s.id))!;
        const next = top.appendChild(this.line(false, t('ui.tutorial.check.next', { what: t('ui.tutorial.check.' + step.id) }), () => { this.unfolded = true; this.open = step.id; this.redraw(); }));
        next.setAttribute('aria-expanded', 'false');
      } else if (small && !complete) {
        // The heading folds the list away again.
        const fold = top.appendChild(this.button('tut-label tut-fold', t('ui.tutorial.check.title'), () => { this.unfolded = false; this.open = null; this.redraw(); }));
        fold.setAttribute('aria-expanded', 'true');
      } else {
        top.appendChild(node('span', 'tut-label', t('ui.tutorial.check.title')));
      }
      top.appendChild(node('span', 'tut-count', `${done.length} / ${FIRST_CITY_STEPS.length}`));
      const x = top.appendChild(this.button('tut-x', '×', () => this.close()));
      x.setAttribute('aria-label', t('ui.tutorial.check.close'));
      if (complete) {
        this.card.appendChild(node('div', 'tut-text', t('ui.tutorial.check.done')));
      } else if (!folded) {
        for (const step of FIRST_CITY_STEPS) {
          const ticked = done.includes(step.id);
          const line = this.card.appendChild(this.line(ticked, t('ui.tutorial.check.' + step.id),
            () => { this.open = this.open === step.id ? null : step.id; this.redraw(); }));
          line.setAttribute('aria-expanded', String(this.open === step.id));
          if (this.open === step.id) {
            const id = TAUGHT[step.id];
            this.card.appendChild(node('div', 'tut-note', id ? t('ui.tutorial.' + (touch ? 'stepTouch.' : 'step.') + id) : t('ui.tutorial.check.fireHint')));
          }
        }
      }
    }
    this.card.hidden = false;
    placeCard(this.card);
    // All five ticked: nothing is left to come back to, so a later city does not get the list.
    if (complete) markChecklistOver(this.storage);
  }

  private redraw(): void { this.drawn = ''; this.draw(); }

  /** A line of the list: its box (ticked or not), its words, and the arrow index.html draws from aria-expanded. */
  private line(ticked: boolean, what: string, act: () => void): HTMLButtonElement {
    const b = this.button('tut-line' + (ticked ? ' ticked' : ''), '', act);
    b.append(node('span', 'tut-box', ticked ? '✓' : ''), node('span', 'tut-what', what));
    return b;
  }

  private button(cls: string, label: string, act: () => void): HTMLButtonElement {
    const b = node('button', cls, label);
    b.type = 'button';
    b.addEventListener('click', act);
    return b;
  }
}
