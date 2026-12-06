// The yes/no after a capstone is placed: bulldoze the small buildings it replaces? The decision and the
// bulldozing are commands/capstoneClear.ts; this only asks, and says how it went.

import type { World } from '../sim/World';
import type { CommandHistory } from '../commands/CommandHistory';
import { bulldozeReplaced, canTakeOver, replacedBuildings, upkeepPerDay, type ClearResult } from '../commands/capstoneClear';
import { capstoneRow } from '../sim/capstones';
import { BUILDING_NAME } from './TileInfoPanel';
import { t } from '../i18n';

/** Words for `n` of the buildings a capstone of `kind` replaces ("14 police stations"). */
function whatKey(kind: number, n: number): string {
  return `ui.capstoneClear.what.${capstoneRow(kind)!.need}.${n === 1 ? 'one' : 'many'}`;
}

/** The toast text for how a clear went: title and message. */
export function clearToast(kind: number, r: ClearResult): { title: string; text: string; type: 'info' | 'warning' } {
  const title = t('ui.capstoneClear.title');
  const what = t(whatKey(kind, r.total));
  if (r.left === null) return { title, text: t('ui.capstoneClear.done', { count: r.removed, what }), type: 'info' };
  if (r.removed === 0 && r.left === 'politicalCapital') return { title, text: t('ui.capstoneClear.none'), type: 'warning' };
  const key = r.left === 'politicalCapital' ? 'ui.capstoneClear.partial' : 'ui.capstoneClear.refused';
  return { title, text: t(key, { removed: r.removed, count: r.total, what }), type: 'warning' };
}

export class CapstoneClearDialog {
  private readonly el = document.getElementById('capstone-clear-modal')!;
  private readonly text = document.getElementById('capstone-clear-text')!;
  private kind = 0;
  private world: World | null = null;

  private readonly getHistory: () => CommandHistory;
  private readonly notify: (title: string, text: string, type: 'info' | 'warning') => void;

  constructor(getHistory: () => CommandHistory, notify: (title: string, text: string, type: 'info' | 'warning') => void) {
    this.getHistory = getHistory;
    this.notify = notify;
    document.getElementById('capstone-clear-no')!.addEventListener('click', () => this.hide());
    document.getElementById('capstone-clear-yes')!.addEventListener('click', () => this.yes());
    window.addEventListener('keydown', (e) => { if (e.key === 'Escape' && this.open) { e.preventDefault(); e.stopPropagation(); this.hide(); } }, true);
    this.el.addEventListener('click', (e) => { if (e.target === this.el) this.hide(); });
  }

  get open(): boolean { return !this.el.classList.contains('hidden'); }

  /** Ask about the capstone of `kind` just placed in `world`. Nothing to replace: no prompt. */
  offer(world: World, kind: number): void {
    const list = replacedBuildings(world, kind);
    if (list.length === 0 || !canTakeOver(world, kind)) return;
    this.world = world;
    this.kind = kind;
    this.text.textContent = t('ui.capstoneClear.ask', {
      count: list.length,
      what: t(whatKey(kind, list.length)),
      capstone: t(BUILDING_NAME[kind]),
      amount: '$' + upkeepPerDay(list).toLocaleString('en-US'),
    });
    this.el.classList.remove('hidden');
    (document.getElementById('capstone-clear-yes') as HTMLButtonElement).focus();
  }

  hide(): void { this.el.classList.add('hidden'); this.world = null; }

  private yes(): void {
    const world = this.world;
    this.hide();
    if (!world) return;
    const r = bulldozeReplaced(world, this.getHistory(), this.kind);
    const m = clearToast(this.kind, r);
    this.notify(m.title, m.text, m.type);
  }
}
