// Neighborhoods, suburbs, and day and night go live (1.3): the switch, the version step and the one message.
import { describe, it, expect } from 'vitest';
import { PLACES } from '../debug';
import { BALANCE } from '../data/balance';
import { SAVE_VERSION, migrate, type SaveRecord } from '../persistence/SaveFormat';
import { beforePlaces, placesNoticeDue, placesNoticeRead } from '../persistence/placesNotice';
import { VERSION } from '../version';

describe('neighborhoods, live', () => {
  it('this is 1.3, on for everyone, with the suburb rule', () => {
    expect(VERSION).toBe('1.3.0');
    expect(PLACES).toBe(true);
    expect(BALANCE.suburbs.enabled).toBe(true);
  });

  it('saves are version 16; a version 15 one comes up unchanged', () => {
    expect(SAVE_VERSION).toBe(16);
    const snapshot = { width: 1, height: 1, layers: { building: new Uint8Array(1) }, buildings: [] } as unknown as SaveRecord['snapshot'];
    const up = migrate({ version: 15, userId: 'u', slot: 0, meta: {} as SaveRecord['meta'], snapshot });
    expect(up.version).toBe(16);
    expect(up.snapshot).toBe(snapshot);
  });

  it('knows a city saved before 1.3 by its build label', () => {
    for (const old of [undefined, '1.0.0 (abc)', '1.2.0 (dev)']) expect(beforePlaces(old)).toBe(true);
    for (const now of ['1.3.0 (abc)', '1.10.0 (abc)', '2.0.0 (abc)', VERSION]) expect(beforePlaces(now)).toBe(false);
  });

  const kept = (start: Record<string, string> = {}) => {
    const m = new Map(Object.entries(start));
    return { getItem: (k: string) => m.get(k) ?? null, setItem: (k: string, v: string) => { m.set(k, v); } };
  };

  it('owes it from the first older city until it has been read, whatever city is open by then', () => {
    const store = kept();
    expect(placesNoticeDue(store, false)).toBe(false);   // a city begun since: nothing to tell
    expect(placesNoticeDue(store, true)).toBe(true);
    expect(placesNoticeDue(store, false)).toBe(true);    // closed before it was read, and the city saved since
    placesNoticeRead(store);
    expect([placesNoticeDue(store, false), placesNoticeDue(store, true)]).toEqual([false, false]);
  });

  it('stays quiet in a browser that saw it under 1.3, and where nothing can be kept', () => {
    expect(placesNoticeDue(kept({ 'concretta.placesNoticeSeen': '1' }), true)).toBe(false);
    expect(placesNoticeDue(null, true)).toBe(false);
    expect(placesNoticeDue({ getItem: () => null, setItem: () => { throw new Error('full'); } }, true)).toBe(false);
  });
});
