// The drag / fill setting (ui/zoneMode.ts).

import { describe, it, expect, afterEach, vi } from 'vitest';
import { loadZoneMode, saveZoneMode, zoneModeFor } from '../ui/zoneMode';

describe('the zone mode a city begins on', () => {
  afterEach(() => vi.unstubAllGlobals());

  it('is the saved choice in a real city and drag in the practice town, which leaves the choice alone', () => {
    const items = new Map<string, string>();
    vi.stubGlobal('localStorage', { getItem: (k: string) => items.get(k) ?? null, setItem: (k: string, v: string) => { items.set(k, v); } });
    expect(zoneModeFor(false)).toBe('drag');
    saveZoneMode('fill');
    expect(zoneModeFor(true)).toBe('drag');
    expect(zoneModeFor(false)).toBe('fill');
    expect(loadZoneMode()).toBe('fill');
  });
});
