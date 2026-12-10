// The vibe style sets' family per lot (render/clay/styleFamily.ts).

import { describe, it, expect } from 'vitest';
import { familyForLean, ownShare, lotStyleFamily } from '../render/clay/styleFamily';
import { landWorld } from './pcTestWorld';

describe('style families', () => {
  it('follow the district lean, and keep today\'s sprites for any other lean or none', () => {
    expect(familyForLean('green')).toBe('leafy');
    expect(familyForLean('industrial')).toBe('chic');
    expect(familyForLean('upscale')).toBe('upscale');
    expect(familyForLean('planned')).toBeNull();
    expect(familyForLean(null)).toBeNull();
  });

  it('blend from half at a border to all of it a patch in', () => {
    expect(ownShare(0, 4)).toBe(0.5);
    expect(ownShare(2, 4)).toBe(0.75);
    expect(ownShare(4, 4)).toBe(1);
    expect(ownShare(9, 4)).toBe(1);
  });

  it('give today\'s sprites while districts are off', () => {
    const w = landWorld(32);
    expect(lotStyleFamily(w, 10, 10, 0.2)).toBeNull();
  });
});
