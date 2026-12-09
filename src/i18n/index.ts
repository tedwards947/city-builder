import { en } from './locales/en';
import type { DeepPartial, TranslationSchema } from './types';

export type LocaleCode = 'en' | 'zh' | 'ja';
export const LOCALES: readonly LocaleCode[] = ['en', 'zh', 'ja'];

let currentLocale: LocaleCode = 'en';
const translations: Partial<Record<LocaleCode, DeepPartial<TranslationSchema>>> = { en };

/** Maps one language tag (en-GB, zh-Hans-CN, ja_JP) to a supported locale, or null. */
export function matchLocale(tag: string | null | undefined): LocaleCode | null {
  if (!tag) return null;
  const base = tag.toLowerCase().replace('_', '-').split('-')[0];
  return (LOCALES as readonly string[]).includes(base) ? base as LocaleCode : null;
}

/** The language the player picked in the title screen's switcher, remembered in this browser. */
export const LOCALE_STORAGE_KEY = 'concretta.lang';

/** The remembered choice, or null (nothing saved, an unknown value, or storage blocked). */
export function savedLocale(): LocaleCode | null {
  try { return matchLocale(localStorage.getItem(LOCALE_STORAGE_KEY)); } catch { return null; }
}

/** Remember a choice; storage that is full or blocked is ignored (the switch then lasts this visit only). */
export function saveLocale(locale: LocaleCode): void {
  try { localStorage.setItem(LOCALE_STORAGE_KEY, locale); } catch { /* private mode, quota */ }
}

/** Each language by its own name, for the switcher. */
export const LOCALE_NAMES: Readonly<Record<LocaleCode, string>> = { en: 'English', zh: '简体中文', ja: '日本語' };

/**
 * Picks the locale: a ?lang= query value wins (for testing), then the player's saved choice, then the first
 * browser language we support. Unknown values never win: ?lang=xx falls through. A browser list with no
 * supported language gives English.
 */
export function detectLocale(search: string, languages: readonly string[], saved: LocaleCode | null = null): LocaleCode {
  const asked = matchLocale(new URLSearchParams(search).get('lang'));
  if (asked) return asked;
  if (saved) return saved;
  for (const tag of languages) {
    const m = matchLocale(tag);
    if (m) return m;
  }
  return 'en';
}

const loaders: Record<Exclude<LocaleCode, 'en'>, () => Promise<{ default?: unknown } & Record<string, unknown>>> = {
  zh: () => import('./locales/zh'),
  ja: () => import('./locales/ja'),
};

/** Loads a locale's strings (English is always bundled) and makes it current. */
export async function loadLocale(locale: LocaleCode): Promise<LocaleCode> {
  if (locale !== 'en' && !translations[locale]) {
    try {
      const mod = await loaders[locale]();
      translations[locale] = (mod[locale] ?? mod.default) as DeepPartial<TranslationSchema>;
    } catch (e) {
      console.warn(`Could not load locale ${locale}, using English`, e);
      locale = 'en';
    }
  }
  setLocale(locale);
  return locale;
}

/** Startup: choose from the URL and browser, load, and set <html lang>. */
export async function initLocale(): Promise<LocaleCode> {
  const nav = typeof navigator === 'undefined' ? [] : (navigator.languages?.length ? navigator.languages : [navigator.language]);
  const search = typeof location === 'undefined' ? '' : location.search;
  return loadLocale(detectLocale(search, nav, savedLocale()));
}

export function getLocale(): LocaleCode { return currentLocale; }

/** BCP 47 tag for Intl and Date formatting. */
export function localeTag(): string {
  return currentLocale === 'zh' ? 'zh-Hans' : currentLocale;
}

function lookup(locale: LocaleCode | undefined, parts: string[]): unknown {
  let current: any = locale ? translations[locale] : undefined;
  for (const part of parts) {
    if (current && typeof current === 'object' && part in current) current = current[part];
    else return undefined;
  }
  return current;
}

/** Current locale first, then English, per key. */
function resolve(key: string): unknown {
  const parts = key.split('.');
  const own = lookup(currentLocale, parts);
  if (own !== undefined) return own;
  return currentLocale === 'en' ? undefined : lookup('en', parts);
}

function isCoarsePointer(): boolean {
  return typeof matchMedia === 'function' && matchMedia('(pointer: coarse)').matches;
}

/**
 * Looks up a translation key and interpolates parameters.
 * Supports nested keys via dot notation (e.g. 'ui.tileInfo.residential').
 * A key missing from the current locale falls back to English.
 */
export function t(key: string, params?: Record<string, string | number>): string {
  // On a touch screen a hint that names a key ("press X") reads from its `<key>Touch` twin, where there is one.
  const touchTwin = isCoarsePointer() ? resolve(`${key}Touch`) : undefined;
  const current = typeof touchTwin === 'string' ? touchTwin : resolve(key);
  if (current === undefined) {
    console.warn(`Translation key not found: ${key}`);
    return key;
  }
  if (typeof current !== 'string') {
    console.warn(`Translation key is not a string: ${key}`);
    return key;
  }

  let result = current;
  if (params) {
    for (const [k, v] of Object.entries(params)) {
      result = result.replace(new RegExp(`\\{${k}\\}`, 'g'), () => String(v));
    }
  }
  return result;
}

/**
 * One/many lookup. Pass the singular and plural keys; n is always interpolated into
 * both, so a language with no plural forms (zh, ja) can give both the same "{n}" string.
 */
export function tPlural(oneKey: string, manyKey: string, n: number, params?: Record<string, string | number>): string {
  return t(n === 1 ? oneKey : manyKey, { ...params, n });
}

/**
 * Looks up a translation key that is expected to be an array of strings.
 */
export function tArray(key: string): string[] {
  const current = resolve(key);
  if (current === undefined) {
    console.warn(`Translation key not found: ${key}`);
    return [];
  }
  if (!Array.isArray(current)) {
    console.warn(`Translation key is not an array: ${key}`);
    return [];
  }
  return current;
}

export function setLocale(locale: string): void {
  if (translations[locale as LocaleCode]) {
    currentLocale = locale as LocaleCode;
    if (typeof document !== 'undefined') document.documentElement.lang = localeTag();
  } else {
    console.error(`Locale not supported: ${locale}`);
  }
}

/**
 * Searches the DOM for elements with data-i18n attribute and populates them.
 * For example: <span data-i18n="ui.hud.money"></span>
 * Also supports data-i18n-placeholder and data-i18n-title.
 */
export function localizeHTML(): void {
  document.querySelectorAll('[data-i18n]').forEach(el => {
    const key = el.getAttribute('data-i18n')!;
    el.textContent = t(key);
  });

  document.querySelectorAll('[data-i18n-placeholder]').forEach(el => {
    const key = el.getAttribute('data-i18n-placeholder')!;
    (el as HTMLInputElement).placeholder = t(key);
  });

  document.querySelectorAll('[data-i18n-title]').forEach(el => {
    const key = el.getAttribute('data-i18n-title')!;
    (el as HTMLElement).title = t(key);
  });

  document.querySelectorAll('[data-i18n-desc]').forEach(el => {
    const key = el.getAttribute('data-i18n-desc')!;
    (el as HTMLElement).setAttribute('data-desc', t(key));
  });
}
