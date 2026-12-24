// The ✓ and ✗ of "tap to aim, then confirm" (mobile audit A8, docs/MOBILE_AUDIT.md). On a touch screen a tap with a
// building tool, or a finished drag, only aims: the ghost and price show at the spot, and these two buttons sit beside it.
// ✓ places or lays it; ✗ drops it. A mouse never sees them.
// An Auto road's start (the first tap) shows ✗ alone: there is nothing to confirm yet, but it can be dropped (audit A10).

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
   * Show the buttons beside the aim, or hide them with `null`. `plan` is the aimed spot or the dragged plan, as a screen
   * rectangle: they sit clear of it (above, else below, else to a side), inside the window, and clear of the controls
   * they could otherwise cover (the tools, a fly-out, the speed bar, the music box, a pane), taking the first free place.
   * `tag` is the price tag drawn by the aim, which stays readable too.
   * `cancelOnly`: show ✗ alone (an Auto road's start, with no end aimed yet).
   */
  update(plan: Box | null, width: number, height: number, cancelOnly = false, tag: Box | null = null): void {
    if (!plan) { this.root.style.display = 'none'; return; }
    this.root.style.display = 'flex';
    this.yes.style.display = cancelOnly ? 'none' : '';
    const w = cancelOnly ? AIM_BUTTON : 2 * AIM_BUTTON + GAP, h = AIM_BUTTON, m = 10;
    const cx = (plan.x0 + plan.x1) / 2, cy = (plan.y0 + plan.y1) / 2;
    const clampX = (x: number): number => Math.min(Math.max(8, x), width - w - 8);
    const clampY = (y: number): number => Math.min(Math.max(8, y), height - h - 8);
    const candidates: [number, number][] = [
      [clampX(cx - w / 2), plan.y0 - h - m], [clampX(cx - w / 2), plan.y1 + m],
      [plan.x0 - w - m, clampY(cy - h / 2)], [plan.x1 + m, clampY(cy - h / 2)],
      ...(tag ? [[clampX(cx - w / 2), tag.y0 - h - m] as [number, number]] : []),
    ];
    const obstacles = obstacleBoxes();
    if (tag) obstacles.push(tag);
    const free = (x: number, y: number): boolean =>
      x >= 8 && y >= 8 && x + w <= width - 8 && y + h <= height - 8 && !obstacles.some((o) => x < o.x1 && x + w > o.x0 && y < o.y1 && y + h > o.y0);
    const spot = candidates.find(([x, y]) => free(x, y)) ?? [clampX(cx - w / 2), clampY(plan.y0 - h - m)];
    this.root.style.left = Math.round(spot[0]) + 'px';
    this.root.style.top = Math.round(spot[1]) + 'px';
  }
}

/** A screen rectangle. */
export interface Box { x0: number; y0: number; x1: number; y1: number }

/** The controls that sit over the map and must stay uncovered (and tappable) beside a ✓. */
const OBSTACLES = ['#toolbar', '.tb-fly', '#tools-toggle', '#paused-chip', '#speedbar', '#music-panel', '#citystats', '#econ-panel', '#ordinance-panel', '#request-log', '#tile-info', '#toast-container'];
function obstacleBoxes(): Box[] {
  const out: Box[] = [];
  for (const sel of OBSTACLES) {
    for (const el of document.querySelectorAll<HTMLElement>(sel)) {
      if (el.classList.contains('hidden') || el.hidden) continue;
      const r = el.getBoundingClientRect();
      if (r.width > 0 && r.height > 0) out.push({ x0: r.left, y0: r.top, x1: r.right, y1: r.bottom });
    }
  }
  return out;
}
