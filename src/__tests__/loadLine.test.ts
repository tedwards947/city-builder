import { describe, it, expect } from 'vitest';
import { loadWordKey, loadParams } from '../ui/loadLine';
import { t } from '../i18n';

describe('Inspect load lines', () => {
  it('uses the traffic legend bands', () => {
    expect([0, 0.49, 0.5, 0.99, 1, 1.04, 1.99, 2, 3.99, 4, 9].map(loadWordKey))
      .toEqual(['free', 'free', 'busy', 'busy', 'full', 'full', 'full', 'over2', 'over2', 'over4', 'over4']);
  });
  it('word and rounded percent first, then the count', () => {
    expect(t('ui.tileInfo.congestion', loadParams(160, 200))).toBe('Traffic: Busy (80%) · 160 of 200 cars');
    expect(t('ui.tileInfo.railRiders', loadParams(260, 250))).toBe('Track load: Full (104%) · 260 of 250 riders');
  });
  it('a zero capacity does not divide by zero', () => {
    expect(loadParams(3, 0).pct).toBe(0);
  });
});
