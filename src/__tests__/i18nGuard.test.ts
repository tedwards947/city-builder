// CI guard: new or changed English must ship translated (owner 2026-12-06).
//  1. Every key in en.ts exists in zh.ts and ja.ts (the runtime still falls back to English; tests do not).
//  2. src/i18n/en.snapshot.json holds the English text each translation was last checked against. If an English
//     string changes, is added or is removed and the snapshot is not updated, this fails. Update zh/ja first
//     (ask HAIKU1, city-builder-06), then run `npm run i18n:snapshot`, which rewrites the snapshot (and refuses
//     while any key is still untranslated).
import { describe, it, expect } from 'vitest';
import { en } from '../i18n/locales/en';
import { zh } from '../i18n/locales/zh';
import { ja } from '../i18n/locales/ja';

type Flat = Record<string, string | string[]>;

function flatten(o: unknown, prefix: string, out: Flat): Flat {
  if (typeof o === 'string' || Array.isArray(o)) out[prefix] = o as string | string[];
  else if (o && typeof o === 'object') for (const [k, v] of Object.entries(o)) flatten(v, prefix ? `${prefix}.${k}` : k, out);
  return out;
}

// fs through a variable specifier: the project has no node typings, and this test is the only thing here that needs files.
const fsName = 'node:fs';
const { readFileSync, writeFileSync } = await import(/* @vite-ignore */ fsName);
const SNAPSHOT = new URL('../i18n/en.snapshot.json', import.meta.url);
const english = flatten(en, '', {});
const locales: Record<string, Flat> = { zh: flatten(zh, '', {}), ja: flatten(ja, '', {}) };

const missingIn = (code: string): string[] => Object.keys(english).filter(k => !(k in locales[code]));
const writing = (globalThis as { process?: { env: Record<string, string | undefined> } }).process?.env.I18N_SNAPSHOT === 'write';

describe('translations ship with the English', () => {
  for (const code of ['zh', 'ja']) {
    it(`${code} has every key in en.ts`, () => {
      const missing = missingIn(code);
      expect(missing, `${code} is missing ${missing.length} key(s). Add them to src/i18n/locales/${code}.ts (ask HAIKU1, city-builder-06):\n  ${missing.join('\n  ')}\n`).toEqual([]);
    });
  }

  it('the English snapshot is up to date', () => {
    if (writing) {
      const gaps = ['zh', 'ja'].flatMap(c => missingIn(c).map(k => `${c}: ${k}`));
      if (gaps.length) throw new Error(`Translate these first, then run the snapshot again:\n  ${gaps.join('\n  ')}`);
      writeFileSync(SNAPSHOT, JSON.stringify(english, null, 1) + '\n');
      return;
    }
    const snap: Flat = JSON.parse(readFileSync(SNAPSHOT, 'utf8'));
    const problems: string[] = [];
    for (const [k, v] of Object.entries(english)) {
      if (!(k in snap)) problems.push(`English added ${k}: add it to zh/ja, then run \`npm run i18n:snapshot\``);
      else if (JSON.stringify(snap[k]) !== JSON.stringify(v)) problems.push(`English changed for ${k}: update zh/ja (ask HAIKU1, city-builder-06), then run \`npm run i18n:snapshot\``);
    }
    for (const k of Object.keys(snap)) if (!(k in english)) problems.push(`English removed ${k}: drop it from zh/ja, then run \`npm run i18n:snapshot\``);
    expect(problems, '\n' + problems.join('\n') + '\n').toEqual([]);
  });
});
