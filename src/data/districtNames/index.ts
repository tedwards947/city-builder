// District names (sim/districts.ts): one list per language in en.json, zh.json and ja.json beside this file,
// written by the translator. An entry is { name, tags, geo? }:
//   tags  'leafy' | 'industrial' | 'upscale' | 'neutral' (one, or a list): the character the name suits
//   geo   'water' (only for a district that touches water) or 'center' (only for the city's first district);
//         one, or a list (then every one must hold)
//
// A city saves a district's name as its INDEX in the list, so it keeps its districts when the language changes.
// So the three lists are PARALLEL: the same length, and entry i has the same tags and geo in each (checked by
// districtNames.test.ts). New names go at the END; never reorder or delete (that would rename districts in
// saved cities). The tags and geo are read from en.json.
//
// With no list (the files are not there yet, or plain Node without Vite) districts stay unnamed.

export type DistrictTag = 'leafy' | 'industrial' | 'upscale' | 'neutral';
export type DistrictGeo = 'water' | 'center';
export interface DistrictNameEntry { name: string; tags: DistrictTag | DistrictTag[]; geo?: DistrictGeo | DistrictGeo[] }

/** An entry's field as a list (the files write a tag or a geo alone or as a list). */
export const listOf = <T>(v: T | T[] | undefined): T[] => v === undefined ? [] : Array.isArray(v) ? v : [v];

function load(): Record<string, DistrictNameEntry[]> {
  const out: Record<string, DistrictNameEntry[]> = {};
  try {
    const files = import.meta.glob('./*.json', { eager: true, import: 'default' }) as Record<string, unknown>;
    for (const [path, list] of Object.entries(files)) {
      const locale = /([a-z-]+)\.json$/i.exec(path)?.[1];
      if (locale && Array.isArray(list)) out[locale] = list as DistrictNameEntry[];
    }
  } catch { /* no Vite: no names */ }
  return out;
}

/** The lists by language code. Tests may replace them (and put them back). */
export const DISTRICT_NAMES: Record<string, DistrictNameEntry[]> = load();

/** The list whose tags and geo decide the pick: en's. */
export function districtNameList(): readonly DistrictNameEntry[] {
  return DISTRICT_NAMES.en ?? [];
}

/** The name at `index` in `locale`'s list (en's if that language has none there), or null. */
export function districtNameText(index: number, locale: string): string | null {
  if (index < 0) return null;
  return DISTRICT_NAMES[locale]?.[index]?.name ?? DISTRICT_NAMES.en?.[index]?.name ?? null;
}
