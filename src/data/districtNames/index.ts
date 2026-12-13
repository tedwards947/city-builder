// District names (sim/districts.ts): one list per language in en.json, zh.json and ja.json beside this file,
// written by the translator (README.md). An entry is { name, tags, geo? }:
//   tags  'leafy' | 'industrial' | 'upscale' | 'neutral' (one, or a list): the character the name suits
//   geo   'water' (only for a district that touches water) or 'center' (only for the city's first district);
//         one, or a list (then every one must hold)
//   flavor 'us' (plain American) | 'es' | 'fr' | 'nl' | 'de' (US heritage styles) | 'en' (English-style): the
//         style of the English name, the same at each index in all three files, so the pick can spread styles out
//         (sim/districts.ts; a missing flavor counts as 'us')
//
// A city saves a district's name as its INDEX in the list, so it keeps its districts when the language changes.
// So the three lists are PARALLEL: the same length, and entry i has the same tags, geo and flavor in each (checked by
// districts.test.ts). New names go at the END; never reorder or delete (that would rename districts in saved
// cities).
//
// Only the language in use is loaded (about 40 KB each; all three were 117 KB in the bundle): call
// loadDistrictNames(locale) at startup. Since the lists are parallel, the pick reads the tags and geo from
// whichever list is loaded. Until one is (or in plain Node without Vite) districts stay unnamed.

export type DistrictTag = 'leafy' | 'industrial' | 'upscale' | 'neutral';
export type DistrictGeo = 'water' | 'center';
export type DistrictFlavor = 'us' | 'es' | 'fr' | 'nl' | 'de' | 'en';
export interface DistrictNameEntry { name: string; tags: DistrictTag | DistrictTag[]; geo?: DistrictGeo | DistrictGeo[]; flavor?: DistrictFlavor }

/** The flavor every name has unless it says otherwise: such names are never rationed. */
export const PLAIN_FLAVOR: DistrictFlavor = 'us';
/** The flavor of the name at `index` ('us' if it has none, or there is no such name). */
export function districtNameFlavor(index: number): string {
  const f = districtNameList()[index]?.flavor;
  return typeof f === 'string' && f ? f : PLAIN_FLAVOR;
}

/** An entry's field as a list (the files write a tag or a geo alone or as a list). */
export const listOf = <T>(v: T | T[] | undefined): T[] => v === undefined ? [] : Array.isArray(v) ? v : [v];

function loaders(): Record<string, () => Promise<unknown>> {
  try {
    return import.meta.glob('./*.json', { import: 'default' }) as Record<string, () => Promise<unknown>>;
  } catch { return {}; }    // no Vite: no names
}

/** The lists loaded so far, by language code. Tests may set them (and clear them after). */
export const DISTRICT_NAMES: Record<string, DistrictNameEntry[]> = {};

/** Load `locale`'s list (once). False if there is none or it could not be read. */
export async function loadDistrictNames(locale: string): Promise<boolean> {
  if (DISTRICT_NAMES[locale]) return true;
  const load = loaders()[`./${locale}.json`];
  if (!load) return false;
  try {
    const list = await load();
    if (!Array.isArray(list)) return false;
    DISTRICT_NAMES[locale] = list as DistrictNameEntry[];
    return true;
  } catch (e) {
    console.warn(`Could not load the district names for ${locale}`, e);
    return false;
  }
}

/** A loaded list to pick from (they are parallel, so any one has the tags and geo); empty if none is loaded. */
export function districtNameList(): readonly DistrictNameEntry[] {
  return DISTRICT_NAMES.en ?? Object.values(DISTRICT_NAMES)[0] ?? [];
}

/** The name at `index` in `locale`'s list (another loaded language's if that one is not loaded), or null. */
export function districtNameText(index: number, locale: string): string | null {
  if (index < 0) return null;
  return DISTRICT_NAMES[locale]?.[index]?.name ?? districtNameList()[index]?.name ?? null;
}
