// The language switcher on the title screen: English / 简体中文 / 日本語 by their own names. The choice is remembered
// in this browser (i18n saveLocale) and beats the browser's language; ?lang= in the address still beats it, for
// testing, so the picker drops that from the address before it reloads. Strings are bound when the page builds, so
// a switch reloads the page; the city is kept by the save made as the page is left (main.ts saveOnLeave).

import { LOCALES, LOCALE_NAMES, getLocale, saveLocale, t, type LocaleCode } from '../i18n';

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
  select.addEventListener('change', () => {
    saveLocale(select.value as LocaleCode);
    const url = new URL(location.href);
    url.searchParams.delete('lang');
    location.replace(url.toString());
  });
}
