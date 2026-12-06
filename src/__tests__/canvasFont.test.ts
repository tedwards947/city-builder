// Every canvas font in render/ ends with the shared CJK tail (render/canvasFont.ts), so Chinese and Japanese text
// drawn on the canvas finds a font with its characters.

import { describe, it, expect } from 'vitest';

const SOURCES = import.meta.glob('../render/**/*.ts', { query: '?raw', import: 'default', eager: true }) as Record<string, string>;

describe('canvas fonts', () => {
  it('end with the shared CJK fallback, not a bare sans-serif', () => {
    const bare = Object.entries(SOURCES).filter(([f]) => !f.endsWith('canvasFont.ts'))
      .flatMap(([f, src]) => src.split('\n').filter((l) => /sans-serif['`"]/.test(l) && !l.trim().startsWith('//')).map((l) => `${f}: ${l.trim()}`));
    expect(Object.keys(SOURCES).length).toBeGreaterThan(10);
    expect(bare).toEqual([]);
  });
});
