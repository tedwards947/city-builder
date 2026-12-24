// "Something went wrong": shown when the game loop dies (the game is stopped), or on request from the notice
// about a smaller error. Built by hand on its own overlay, so it does not lean on anything that may be broken.
import { t } from '../i18n';
import { ISSUES_URL } from '../crash/report';
import type { Kept } from '../crash/keepCity';

export class CrashScreen {
  private el: HTMLDivElement | null = null;
  private status: HTMLParagraphElement | null = null;

  /** `fatal`: the game has stopped (Reload, Save to file); else it carries on and the screen can be closed. */
  show(details: string, fatal: boolean, saveToFile: () => Promise<void>): void {
    this.el?.remove();
    const el = document.createElement('div');
    el.id = 'crash-modal';
    el.className = 'modal';
    const box = document.createElement('div');
    box.className = 'modal-box';
    const add = <K extends keyof HTMLElementTagNameMap>(parent: HTMLElement, tag: K, cls: string, text = ''): HTMLElementTagNameMap[K] => {
      const n = document.createElement(tag);
      n.className = cls;
      n.textContent = text;
      parent.appendChild(n);
      return n;
    };
    add(box, 'h2', '', t('ui.crash.title'));
    this.status = add(box, 'p', 'modal-text crash-status', fatal ? t('ui.crash.saving') : '');
    add(box, 'p', 'modal-text', t('ui.crash.report'));
    const link = add(box, 'a', 'crash-link', t('ui.crash.link'));
    link.href = ISSUES_URL;
    link.target = '_blank';
    link.rel = 'noopener noreferrer';
    const text = add(box, 'textarea', 'crash-details');
    text.readOnly = true;
    text.value = details;
    text.rows = 4;
    const actions = add(box, 'div', 'modal-actions');
    const copy = add(actions, 'button', 'btn', t('ui.crash.copy'));
    copy.addEventListener('click', () => {
      const done = (): void => { copy.textContent = t('ui.crash.copied'); };
      const byHand = (): void => { text.focus(); text.select(); };
      if (navigator.clipboard) navigator.clipboard.writeText(details).then(done, byHand);
      else byHand();
    });
    const file = add(actions, 'button', 'btn', t('ui.saveLoad.exportFile'));
    file.addEventListener('click', () => { saveToFile().catch(() => this.say(t('ui.crash.fileFailed'))); });
    const last = add(actions, 'button', 'btn primary', t(fatal ? 'ui.crash.reload' : 'ui.pane.close'));
    if (!fatal) last.id = 'crash-close';
    last.addEventListener('click', () => { if (fatal) location.reload(); else el.remove(); });
    el.appendChild(box);
    document.body.appendChild(el);
    this.el = el;
    last.focus();
  }

  /** What became of the city. */
  kept(kept: Kept): void {
    this.say(kept === 'none' ? '' : t(`ui.crash.${kept}`));
  }

  private say(text: string): void { if (this.status) this.status.textContent = text; }
}
