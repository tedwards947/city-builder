// District names on the map and the Districts view (render/districtMap.ts).

import { describe, it, expect } from 'vitest';
import { nameAlpha, districtTraitLine, placeLabels, NAME_FADE, leanRgb, LEAN_RGB } from '../render/districtMap';

describe('district names', () => {
  it('show fully at district zoom, fade out toward street level, and always show in the Districts view', () => {
    expect(nameAlpha(7, false)).toBe(1);
    expect(nameAlpha(NAME_FADE[0], false)).toBe(1);
    expect(nameAlpha((NAME_FADE[0] + NAME_FADE[1]) / 2, false)).toBeCloseTo(0.5);
    expect(nameAlpha(NAME_FADE[1], false)).toBe(0);
    expect(nameAlpha(80, true)).toBe(1);
  });

  it('list traits in order, then Historic, or Mixed for none', () => {
    expect(districtTraitLine({ traits: ['industrial', 'planned'], historic: true })).toBe('Industrial · Planned · Historic');
    expect(districtTraitLine({ traits: [], historic: false })).toBe('Mixed');
    // The plain map leaves Historic out: a district with nothing else reads Mixed there.
    expect(districtTraitLine({ traits: ['industrial', 'planned'], historic: true }, false)).toBe('Industrial · Planned');
    expect(districtTraitLine({ traits: [], historic: true }, false)).toBe('Mixed');
    expect(districtTraitLine({ traits: [], historic: true }, true)).toBe('Historic');
  });

  it('place the strongest first and leave out one that would overlap', () => {
    const a = { id: 'a', strength: 0.3, box: [0, 0, 100, 30] as [number, number, number, number] };
    const b = { id: 'b', strength: 0.8, box: [50, 10, 100, 30] as [number, number, number, number] };
    const c = { id: 'c', strength: 0.1, box: [300, 0, 80, 30] as [number, number, number, number] };
    expect(placeLabels([a, b, c]).map((l) => l.id)).toEqual(['b', 'c']);
  });

  it('colour each lean, and a district with no lean a neutral grey', () => {
    expect(leanRgb('green')).toBe(LEAN_RGB.green);
    expect(leanRgb(null)).not.toBe(LEAN_RGB.green);
  });
});
