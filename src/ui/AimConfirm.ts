// The ✓ and ✗ of "tap to aim, then confirm" (mobile audit A8, docs/MOBILE_AUDIT.md). On a touch screen a tap with a
// building tool, or a finished drag, only aims: the ghost and price show at the spot, and these two buttons sit beside it.
// ✓ places or lays it; ✗ drops it. A mouse never sees them.

import { t } from '../i18n';

/** A touch target, in CSS pixels. */
export const AIM_BUTTON = 52;
const GAP = 8;

export class AimConfirm {
  private readonly root: HTMLDivElement;
  private readonly yes: HTMLButtonElement;
  private readonly no: HTMLButtonElement;

  constructor(parent: HTMLElement, onConfirm: () => void, onCancel: () => void) {
    this.root = document.createElement('div');
    this.root.id = 'aim-confirm';
    this.root.style.display = 'none';
    this.yes = this.button('aim-yes', '✓', t('ui.aim.confirm'), onConfirm);
    this.no = this.button('aim-no', '✗', t('ui.aim.cancel'), onCancel);
    this.root.append(this.no, this.yes);
    parent.append(this.root);
  }

  private button(id: string, glyph: string, label: string, run: () => void): HTMLButtonElement {
    const b = document.createElement('button');
    b.type = 'button';
    b.id = id;
    b.textContent = glyph;
    b.setAttribute('aria-label', label);
    b.addEventListener('click', (e) => { e.stopPropagation(); run(); });
    return b;
  }

  /** Whether the buttons are showing. */
  get shown(): boolean { return this.root.style.display !== 'none'; }

  /**
   * Show the buttons beside the aim at screen (x, y) (the tile's centre, `half` px to its edge), or hide them with `null`.
   * They sit above the tile, or below it near the top of the screen, and stay inside the window.
   */
  update(at: { x: number; y: number; half: number } | null, width: number, height: number): void {
    if (!at) { this.root.style.display = 'none'; return; }
    this.root.style.display = 'flex';
    const w = 2 * AIM_BUTTON + GAP;
    const left = Math.min(Math.max(8, at.x - w / 2), width - w - 8);
    const above = at.y - at.half - AIM_BUTTON - 10;
    const top = above >= 56 ? above : Math.min(at.y + at.half + 10, height - AIM_BUTTON - 8);
    this.root.style.left = Math.round(left) + 'px';
    this.root.style.top = Math.round(top) + 'px';
  }
}
