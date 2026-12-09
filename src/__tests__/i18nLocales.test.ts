import { describe, it, expect, afterEach, vi } from 'vitest';
import { detectLocale, savedLocale, saveLocale, LOCALE_STORAGE_KEY, matchLocale, loadLocale, setLocale, t, tArray, tPlural, getLocale } from '../i18n';
import { en } from '../i18n/locales/en';

afterEach(() => setLocale('en'));

describe('locale detection', () => {
  it('maps language tags', () => {
    expect(matchLocale('zh-CN')).toBe('zh');
    expect(matchLocale('zh-Hant-TW')).toBe('zh');
    expect(matchLocale('ja-JP')).toBe('ja');
    expect(matchLocale('ja_JP')).toBe('ja');
    expect(matchLocale('en-GB')).toBe('en');
    expect(matchLocale('fr-FR')).toBeNull();
  });
  it('?lang= wins over the browser list', () => {
    expect(detectLocale('?lang=ja', ['zh-CN', 'en'])).toBe('ja');
    expect(detectLocale('?lang=en', ['zh-CN'])).toBe('en');
  });
  it('uses the first supported browser language', () => {
    expect(detectLocale('', ['fr-FR', 'zh-CN', 'ja'])).toBe('zh');
    expect(detectLocale('', ['de', 'ja-JP'])).toBe('ja');
  });
  it('falls back to English', () => {
    expect(detectLocale('', ['fr', 'de'])).toBe('en');
    expect(detectLocale('', [])).toBe('en');
    expect(detectLocale('?lang=xx', ['fr'])).toBe('en');
    expect(detectLocale('?lang=xx', ['ja'])).toBe('ja');
  });

  it('a saved choice beats the browser language, and ?lang= beats the saved choice', () => {
    expect(detectLocale('', ['ja'], 'zh')).toBe('zh');
    expect(detectLocale('', ['zh-CN'], 'en')).toBe('en');
    expect(detectLocale('?lang=ja', ['en'], 'zh')).toBe('ja');
    expect(detectLocale('', ['ja'], null)).toBe('ja');
  });

  it('remembers the choice in localStorage, and shrugs when storage is blocked', () => {
    const store = new Map<string, string>();
    vi.stubGlobal('localStorage', { getItem: (k: string) => store.get(k) ?? null, setItem: (k: string, v: string) => { store.set(k, v); } });
    expect(savedLocale()).toBeNull();
    saveLocale('ja');
    expect(store.get(LOCALE_STORAGE_KEY)).toBe('ja');
    expect(savedLocale()).toBe('ja');
    store.set(LOCALE_STORAGE_KEY, 'fr');
    expect(savedLocale()).toBeNull();
    vi.stubGlobal('localStorage', { getItem: () => { throw new Error('blocked'); }, setItem: () => { throw new Error('blocked'); } });
    expect(savedLocale()).toBeNull();
    expect(() => saveLocale('zh')).not.toThrow();
    vi.unstubAllGlobals();
  });
});

describe('fallback and plurals', () => {
  it('a key a locale lacks falls back to English, never the raw key', async () => {
    await loadLocale('zh');
    expect(getLocale()).toBe('zh');
    expect(t('common.cancel')).not.toBe('common.cancel');
    expect(tArray('common.weekdays').length).toBe(en.common.weekdays.length);
  });
  it('tPlural interpolates n into both forms', () => {
    expect(tPlural('ui.toast.fireDamagedOne', 'ui.toast.fireDamagedMany', 1)).toBe('1 building damaged');
    expect(tPlural('ui.toast.fireDamagedOne', 'ui.toast.fireDamagedMany', 3)).toBe('3 buildings damaged');
  });
  it('unknown keys still return the key', () => {
    expect(t('no.such.key')).toBe('no.such.key');
  });
});

// Every key a translation file gives must exist in English, with the same
// shape, array length and {placeholders}. Keys it leaves out fall back.
function walk(a: any, b: any, path: string, errs: string[]): void {
  if (typeof b === 'string') {
    if (typeof a !== 'string') { errs.push(`${path}: not a string`); return; }
    const ph = (s: string) => (s.match(/\{\w+\}/g) ?? []).sort().join(',');
    const ex = ph(b), got = ph(a);
    // A plural "one" form may drop {n}; everything else must keep its placeholders.
    if (ex !== got && !(got === '' && /One$/.test(path))) errs.push(`${path}: placeholders ${got} vs ${ex}`);
  } else if (Array.isArray(b)) {
    if (!Array.isArray(a) || a.length !== b.length) errs.push(`${path}: array length`);
  } else if (b && typeof b === 'object') {
    if (!a || typeof a !== 'object') { errs.push(`${path}: not an object`); return; }
    for (const k of Object.keys(a)) {
      if (!(k in b)) errs.push(`${path}.${k}: not in English`);
      else walk(a[k], b[k], `${path}.${k}`, errs);
    }
  }
}

describe.each(['zh', 'ja'] as const)('%s translation file', (code) => {
  it('matches the English structure', async () => {
    const mod: any = await import(`../i18n/locales/${code}`);
    const errs: string[] = [];
    walk(mod[code], en, code, errs);
    expect(errs).toEqual([]);
  });
});
