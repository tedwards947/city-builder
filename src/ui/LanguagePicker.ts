// The language switcher on the title screen: English / 简体中文 / 日本語 by their own names. The choice is remembered
// in this browser (i18n saveLocale) and beats the browser's language; ?lang= in the address still beats it, for
// testing, so the switch drops that from the address before it reloads. Strings are bound when the page builds, so
// a switch reloads the page. A city being played is saved first and the save awaited: a write started while the
// page unloads never lands (ENG3, #705/#709). `switchLanguage` is the one function an in-game menu entry calls too.

import { LOCALES, LOCALE_NAMES, getLocale, saveLocale, t, type LocaleCode } from '../i18n';

/** What a switch needs from the outside; the defaults are the real page. */
export interface SwitchDeps {
  /** Save the city being played now; true if a save was written, false if it was skipped (one already running). Null: no city is live. */
  saveCity: (() => Promise<boolean>) | null;
  reload: (url: string) => void;
  remember: (locale: LocaleCode) => void;
  /** The address now, which gets ?lang= removed. */
  href: string;
  /** How long to wait between tries when a save is already running (ms), and how many tries. */
  retryMs: number;
  tries: number;
}

let liveSave: (() => Promise<boolean>) | null = null;
/** main.ts: how to save the city in play (null while the title screen is up). */
export function setLiveCitySave(save: (() => Promise<boolean>) | null): void { liveSave = save; }

const realDeps = (): SwitchDeps => ({
  saveCity: liveSave, reload: (url) => location.replace(url), remember: saveLocale, href: location.href, retryMs: 200, tries: 15,
});

/** Switch the language: save a live city (waiting for it), remember the choice, reload without ?lang=. */
export async function switchLanguage(locale: LocaleCode, deps: SwitchDeps = realDeps()): Promise<void> {
  if (deps.saveCity) {
    for (let k = 0; k < deps.tries; k++) {
      let wrote = false;
      try { wrote = await deps.saveCity(); } catch { wrote = false; }
      if (wrote) break;
      await new Promise((r) => setTimeout(r, deps.retryMs));   // a save already running: let it finish, then ours
    }
  }
  deps.remember(locale);
  const url = new URL(deps.href);
  url.searchParams.delete('lang');
  deps.reload(url.toString());
}

export function setupLanguagePicker(select: HTMLSelectElement): void {
  select.textContent = '';
  for (const code of LOCALES) {
    const o = document.createElement('option');
    o.value = code; o.textContent = LOCALE_NAMES[code];
    select.appendChild(o);
  }
  select.value = getLocale();
  select.setAttribute('aria-label', t('ui.language.label'));
  select.title = t('ui.language.label');
  select.addEventListener('change', () => { void switchLanguage(select.value as LocaleCode); });
}
