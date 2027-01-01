// The one message that tells a player neighborhoods and the night have come (1.3): read once in this browser, and owed
// only from opening a city last saved by an older version. A city begun since then needs none.

const KEY = 'concretta.placesNoticeSeen';

/** Whether a save's build label ("1.2.0 (abc1234)"; missing = older still) is from before 1.3. */
export function beforePlaces(build: string | undefined): boolean {
  const [major, minor] = (build ?? '0.0').split('.').map((s) => Number.parseInt(s, 10) || 0);
  return major < 1 || (major === 1 && (minor ?? 0) < 3);
}

/**
 * Whether to show it: from opening an older city until it has been read (`placesNoticeRead`), so one pushed off the
 * screen or closed with the page comes again, even after that city has been saved by this version.
 */
export function placesNoticeDue(store: Pick<Storage, 'getItem' | 'setItem'> | null, oldCity: boolean): boolean {
  try {
    const had = store?.getItem(KEY);
    if (!store || had === '1') return false;   // read already, in this browser
    if (had === 'due') return true;
    if (!oldCity) return false;
    store.setItem(KEY, 'due');
    return true;
  } catch { return false; }   // storage refused: better no message than one on every load
}

export function placesNoticeRead(store: Pick<Storage, 'setItem'> | null): void {
  try { store?.setItem(KEY, '1'); } catch { /* it will be shown again */ }
}
