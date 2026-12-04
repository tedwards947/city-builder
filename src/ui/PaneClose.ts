// A clear close button on every pane, for a touch screen (mobile audit A2, docs/MOBILE_AUDIT.md): Budget,
// Ordinances, Requests and Inspect each get a 44 px × at their top-right corner. A mouse sees none of it.
//
// The panes redraw their own contents, so the buttons are not inside them: one floating button per pane sits over
// the pane's corner and follows it (`update`, every frame), hidden while the pane is.

import { t } from '../i18n';

export interface ClosablePane {
  /** The pane's element (null if it does not exist yet). It counts as open when it is shown. */
  el: () => HTMLElement | null;
  close: () => void;
}

/** The smallest a touch target should be, in CSS pixels. */
export const PANE_CLOSE_SIZE = 44;

export class PaneClose {
  private readonly buttons: HTMLButtonElement[] = [];
  private readonly panes: readonly ClosablePane[];
  private readonly enabled: () => boolean;

  constructor(parent: HTMLElement, panes: readonly ClosablePane[], enabled: () => boolean) {
    this.panes = panes;
    this.enabled = enabled;
    for (const pane of panes) {
      const b = document.createElement('button');
      b.type = 'button';
      b.className = 'pane-close';
      b.textContent = '×';
      b.setAttribute('aria-label', t('ui.pane.close'));
      b.addEventListener('click', (e) => { e.stopPropagation(); pane.close(); this.update(); });
      parent.append(b);
      this.buttons.push(b);
    }
  }

  /** Put each button over its pane's top-right corner, or hide it when the pane is hidden (or this is not a touch screen). */
  update(): void {
    const on = this.enabled();
    this.panes.forEach((pane, k) => {
      const b = this.buttons[k], el = pane.el();
      const r = on && el && !el.classList.contains('hidden') ? el.getBoundingClientRect() : null;
      if (!r || r.width === 0) { b.style.display = 'none'; return; }
      b.style.display = 'grid';
      b.style.left = Math.round(Math.max(0, r.right - PANE_CLOSE_SIZE)) + 'px';
      b.style.top = Math.round(Math.max(0, r.top)) + 'px';
    });
  }
}
