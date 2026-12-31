// The one message that tells a player neighborhoods and the night have come (1.3): once in this browser, and only on
// opening a city last saved by an older version. A city begun since then needs none.

const KEY = 'concretta.placesNoticeSeen';

/** Whether a save's build label ("1.2.0 (abc1234)"; missing = older still) is from before 1.3. */
export function beforePlaces(build: string | undefined): boolean {
  const [major, minor] = (build ?? '0.0').split('.').map((s) => Number.parseInt(s, 10) || 0);
  return major < 1 || (major === 1 && (minor ?? 0) < 3);
}

/** True the first time it is asked, and never again in this browser. */
export function firstPlacesNotice(store: Pick<Storage, 'getItem' | 'setItem'> | null): boolean {
  try {
    if (!store || store.getItem(KEY) === '1') return false;
    store.setItem(KEY, '1');
    return true;
  } catch { return false; }   // storage refused: better no message than one on every load
}
