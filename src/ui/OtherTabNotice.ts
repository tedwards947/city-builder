// The city was saved by another tab (persistence/SaveManager.ts): one dialog saying so, and while nothing is
// chosen a small sign that autosave is off here, which opens it again.

import { localeTag, t } from '../i18n';
import { SAVE_VERSION } from '../persistence/SaveFormat';
import type { SaveMeta } from '../persistence/SaveFormat';

export interface OtherTabActions {
  load(): void;
  keepCopy(): void;
  refresh(): void;
}

export class OtherTabNotice {
  private readonly actions: OtherTabActions;
  private dialog: HTMLElement | null = null;
  private sign: HTMLButtonElement | null = null;
  private other: { meta: SaveMeta; version: number } | null = null;
  /** A copy of this tab's city has been kept: nothing left to offer but the other city (or a refresh). */
  private copied = false;

  constructor(actions: OtherTabActions) { this.actions = actions; }

  /** Another tab's save was found: say so. `other` is what it saved. */
  show(other: { meta: SaveMeta; version: number }): void {
    this.other = other;
    this.copied = false;
    this.open();
  }

  /** The player has a copy; only the newer game's refresh is left. */
  keptCopy(): void { this.copied = true; this.open(); }

  open(): void {
    const other = this.other;
    if (!other) return;
    this.close();
    const newer = other.version > SAVE_VERSION;
    const time = new Date(other.meta.savedAt).toLocaleString(localeTag(), { month: 'short', day: 'numeric', hour: '2-digit', minute: '2-digit' });
    const root = document.createElement('div');
    root.id = 'other-tab';
    root.className = 'modal';
    root.innerHTML = `<div class="modal-box" role="alertdialog" style="max-width:420px"><h2></h2><p></p><div class="modal-actions" style="flex-wrap:wrap;gap:8px"></div></div>`;
    root.querySelector('h2')!.textContent = t('ui.otherTab.title');
    root.querySelector('p')!.textContent = t(newer ? 'ui.otherTab.newer' : 'ui.otherTab.body', { pop: other.meta.population.toLocaleString('en-US'), time });
    const actions = root.querySelector('.modal-actions')!;
    const button = (id: string, label: string, primary: boolean, act: () => void): void => {
      const b = document.createElement('button');
      b.id = id;
      b.className = primary ? 'btn primary' : 'btn';
      b.textContent = label;
      b.addEventListener('click', act);
      actions.appendChild(b);
    };
    button('other-tab-later', t('ui.otherTab.later'), false, () => this.close());
    if (!this.copied) button('other-tab-copy', t('ui.otherTab.keepCopy'), newer, () => this.actions.keepCopy());
    if (newer) button('other-tab-refresh', t('ui.otherTab.refresh'), this.copied, () => this.actions.refresh());
    else button('other-tab-load', t('ui.otherTab.load'), true, () => this.actions.load());
    document.body.appendChild(root);
    this.dialog = root;
    this._sign();
  }

  private _sign(): void {
    if (this.sign) return;
    const b = document.createElement('button');
    b.id = 'other-tab-sign';
    b.className = 'btn';
    b.textContent = t('ui.otherTab.sign');
    b.addEventListener('click', () => this.open());
    document.body.appendChild(b);
    document.body.classList.add('other-tab-sign-on');   // the phone's messages move up over it (index.html)
    this.sign = b;
  }

  /** Close the dialog; the sign stays. */
  close(): void { this.dialog?.remove(); this.dialog = null; }

  /** The matter is settled: take the dialog and the sign away. */
  clear(): void {
    this.close();
    this.sign?.remove();
    document.body.classList.remove('other-tab-sign-on');
    this.sign = null;
    this.other = null;
  }
}
