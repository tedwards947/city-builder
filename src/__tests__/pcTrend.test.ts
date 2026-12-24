// The PC trend arrow (ui/pcTrend.ts): up while filling, down while draining, nothing when still or at the cap,
// and steady: a change only shows once it has held a moment, so it does not blink tick to tick.

import { describe, it, expect } from 'vitest';
import { pcTrend, SteadyTrend, PC_TREND_HOLD_MS, PC_TREND_GLYPH } from '../ui/pcTrend';

describe('PC trend arrow', () => {
  it('up below the cap while gaining, nothing at the cap, down while draining', () => {
    expect(pcTrend(2.7, 80, 150)).toBe('up');
    expect(pcTrend(2.7, 149.6, 150)).toBe('up');     // the figure reads 149 / 150
    expect(pcTrend(2.7, 150, 150)).toBe('flat');
    expect(pcTrend(2.7, 160, 150)).toBe('flat');     // over the cap (a bonus): no regeneration
    expect(pcTrend(-1.2, 60, 150)).toBe('down');
    expect(pcTrend(-1.2, 0, 150)).toBe('flat');      // drained to 0 and no further
    expect(pcTrend(0.01, 60, 150)).toBe('flat');
    expect(pcTrend(2.7, -20, 150)).toBe('up');       // paying off a debt
    expect(pcTrend(0.5, 60, 150, true)).toBe('flat');   // ordinances leave almost nothing
    expect(pcTrend(-1.2, 60, 150, true)).toBe('down');
    expect(PC_TREND_GLYPH.flat).toBe('');
  });

  it('holds the shown arrow until a new one has lasted, so a dip below the cap does not blink it', () => {
    const s = new SteadyTrend();
    expect(s.update('flat', 0)).toBe('flat');
    expect(s.update('up', 500)).toBe('flat');        // one tick under the cap
    expect(s.update('flat', 1000)).toBe('flat');     // refilled at once: no blink
    expect(s.update('up', 1500)).toBe('flat');
    expect(s.update('up', 1500 + PC_TREND_HOLD_MS - 1)).toBe('flat');
    expect(s.update('up', 1500 + PC_TREND_HOLD_MS)).toBe('up');   // it has held: show it
    expect(s.update('down', 4000)).toBe('up');
  });
});
