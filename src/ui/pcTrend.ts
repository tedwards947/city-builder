// Political capital trend arrow beside the HUD's PC figure (owner, 2026-12-07), in place of the exact rate:
// green ▲ while it fills, red ▼ while it drains, nothing when it is still or at the cap. Styled as money's
// (moneyTrend.ts). It reads the city's daily gain after ordinance upkeep (ordinanceGain.ts), not the
// PC gained this tick, which is clamped to 0 at the cap, so the arrow does not blink each time a spend
// dips the bar below the cap and regeneration fills it again. A change only shows once it has held a moment.

export type PcTrend = 'up' | 'flat' | 'down';

/** Below this many PC a game day either way, PC counts as still. */
export const PC_TREND_FLAT_PER_DAY = 0.05;
/** How long (real ms) a new trend must hold before the arrow changes. */
export const PC_TREND_HOLD_MS = 1000;

/** The trend for a gain of `perDay` PC a game day, with `pc` of `cap` banked. `low`: a gain too close to zero to count as growing (ordinanceGain.ts gainLevel). */
export function pcTrend(perDay: number, pc: number, cap: number, low = false): PcTrend {
  if (perDay < -PC_TREND_FLAT_PER_DAY && pc > 0) return 'down';
  if (!low && perDay > PC_TREND_FLAT_PER_DAY && Math.floor(pc) < cap) return 'up';
  return 'flat';
}

/** The glyph shown for a trend (empty when still), the same as money's single arrows. */
export const PC_TREND_GLYPH: Record<PcTrend, string> = { up: '▲︎', flat: '', down: '▼︎' };

/** Holds the shown trend steady: a new one replaces it only after it has held PC_TREND_HOLD_MS. */
export class SteadyTrend {
  private shown: PcTrend | null = null;
  private next: PcTrend | null = null;
  private since = 0;

  update(raw: PcTrend, now: number): PcTrend {
    if (this.shown === null || raw === this.shown) { this.shown = raw; this.next = null; return raw; }
    if (raw !== this.next) { this.next = raw; this.since = now; }
    else if (now - this.since >= PC_TREND_HOLD_MS) { this.shown = raw; this.next = null; }
    return this.shown;
  }
}
