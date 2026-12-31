// Neighborhoods, suburbs, and day and night go live (1.3): the switch, the version step and the one message.
import { describe, it, expect } from 'vitest';
import { PLACES } from '../debug';
import { BALANCE } from '../data/balance';
import { SAVE_VERSION, migrate, type SaveRecord } from '../persistence/SaveFormat';
import { beforePlaces, firstPlacesNotice } from '../persistence/placesNotice';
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

  it('says so once in a browser, and never where nothing can be kept', () => {
    const kept = new Map<string, string>();
    const store = { getItem: (k: string) => kept.get(k) ?? null, setItem: (k: string, v: string) => { kept.set(k, v); } };
    expect([firstPlacesNotice(store), firstPlacesNotice(store)]).toEqual([true, false]);
    expect(firstPlacesNotice(null)).toBe(false);
    expect(firstPlacesNotice({ getItem: () => null, setItem: () => { throw new Error('full'); } })).toBe(false);
  });
});
