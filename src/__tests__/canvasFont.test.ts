// Every canvas font in render/ ends with the shared CJK tail (render/canvasFont.ts), so Chinese and Japanese text
// drawn on the canvas finds a font with its characters.

import { describe, it, expect } from 'vitest';
import { readdirSync, readFileSync, statSync } from 'node:fs';
import { join } from 'node:path';

const files = (dir: string): string[] => readdirSync(dir).flatMap((f) => {
  const p = join(dir, f);
  return statSync(p).isDirectory() ? files(p) : p.endsWith('.ts') ? [p] : [];
});

describe('canvas fonts', () => {
  it('end with the shared CJK fallback, not a bare sans-serif', () => {
    const bare = files('src/render').filter((f) => !f.endsWith('canvasFont.ts'))
      .flatMap((f) => readFileSync(f, 'utf8').split('\n').filter((l) => /sans-serif['`"]/.test(l) && !l.trim().startsWith('//')).map((l) => `${f}: ${l.trim()}`));
    expect(bare).toEqual([]);
  });
});
