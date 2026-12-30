// A save made as the page is left must queue its IndexedDB write at once (no await first), or the page is gone before it lands.
import { describe, it, expect } from 'vitest';
import { LocalStore } from '../persistence/LocalStore';

function fakeIndexedDB(held?: unknown) {
  const log: string[] = [];
  const db = {
    objectStoreNames: { contains: () => true },
    onclose: null, onversionchange: null,
    close: () => { log.push('close'); },
    transaction: () => {
      log.push('transaction');
      const tx: Record<string, unknown> = { objectStore: () => ({ get: () => {
        const got: Record<string, unknown> = { result: held ?? undefined };
        queueMicrotask(() => { (got.onsuccess as () => void)(); queueMicrotask(() => (tx.oncomplete as () => void)()); });
        return got;
      }, put: () => { log.push('put'); queueMicrotask(() => (tx.oncomplete as () => void)()); } }) };
      return tx;
    },
  };
  const indexedDB = {
    open: () => { log.push('open'); const req: Record<string, unknown> = { result: db }; queueMicrotask(() => (req.onsuccess as () => void)()); return req; },
  };
  return { indexedDB, log };
}

describe('LocalStore.save while the page is being left', () => {
  it('queues the write before returning once the connection is warm', async () => {
    const { indexedDB, log } = fakeIndexedDB();
    (globalThis as unknown as { indexedDB: unknown }).indexedDB = indexedDB;
    try {
      const store = new LocalStore();
      await store.warm();
      expect(log).toEqual(['open']);
      const p = store.save('u', 0, { name: 'a' } as never, {} as never);
      expect(log).toEqual(['open', 'transaction', 'put']);   // before any await: this is the pagehide moment
      await p;
      await store.save('u', 0, { name: 'b' } as never, {} as never);
      expect(log.filter(l => l === 'open')).toHaveLength(1); // the connection is reused, never closed
      expect(log).not.toContain('close');
    } finally {
      delete (globalThis as unknown as { indexedDB?: unknown }).indexedDB;
    }
  });
});

describe('LocalStore.save with a guard', () => {
  it('rejects, writing nothing, when the guard refuses an emptied slot', async () => {
    const { indexedDB, log } = fakeIndexedDB(null);
    (globalThis as unknown as { indexedDB: unknown }).indexedDB = indexedDB;
    try {
      const store = new LocalStore();
      await expect(store.save('u', 0, { name: 'a' } as never, {} as never, () => false)).rejects.toThrow('emptied');
      expect(log).not.toContain('put');
    } finally {
      delete (globalThis as unknown as { indexedDB?: unknown }).indexedDB;
    }
  });
});
