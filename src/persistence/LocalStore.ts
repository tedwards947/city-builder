// IndexedDB-backed save store.
// DB: "city-builder", object store: "saves", compound key: [userId, slot].

import type { IStore, SaveGuard, SaveMeta, SaveRecord, SlotInfo, WorldSnapshot } from './SaveFormat';
import { SAVE_VERSION, SaveConflictError } from './SaveFormat';

const DB_NAME    = 'city-builder';
const DB_VERSION = 1;
const STORE_NAME = 'saves';

function openDB(): Promise<IDBDatabase> {
  return new Promise((resolve, reject) => {
    const req = indexedDB.open(DB_NAME, DB_VERSION);
    req.onupgradeneeded = () => {
      const db = req.result;
      if (!db.objectStoreNames.contains(STORE_NAME)) {
        const store = db.createObjectStore(STORE_NAME, { keyPath: ['userId', 'slot'] });
        // Index lets us list all saves for a user efficiently.
        store.createIndex('byUser', 'userId', { unique: false });
      }
    };
    req.onsuccess = () => resolve(req.result);
    req.onerror   = () => reject(req.error);
  });
}

function request<T>(req: IDBRequest<T>): Promise<T> {
  return new Promise((resolve, reject) => {
    req.onsuccess = () => resolve(req.result);
    req.onerror   = () => reject(req.error);
  });
}

export class LocalStore implements IStore {
  // The connection saves use, kept open. Opening one is asynchronous, and a save made as the page is being left
  // (a refresh, a closed tab) must queue its write in that same breath or the page is gone first (main.ts saveOnLeave).
  private shared: IDBDatabase | null = null;

  /** Open the connection saves use ahead of time, so a save made while the page is being left is queued at once. Never rejects. */
  async warm(): Promise<void> {
    try { await this.connection(); } catch { /* the first save will try again and report */ }
  }

  private async connection(): Promise<IDBDatabase> {
    if (this.shared) return this.shared;
    const db = await openDB();
    db.onclose = () => { if (this.shared === db) this.shared = null; };
    db.onversionchange = () => { db.close(); if (this.shared === db) this.shared = null; };
    this.shared = db;
    return db;
  }

  async save(userId: string, slot: number, meta: SaveMeta, snapshot: WorldSnapshot, guard?: SaveGuard): Promise<void> {
    // No await when the connection is already open: the write is queued before this returns to the caller.
    const db = this.shared ?? await this.connection();
    const record: SaveRecord = { version: SAVE_VERSION, userId, slot, meta, snapshot };
    try {
      const tx = db.transaction(STORE_NAME, 'readwrite');
      // The request succeeding only means the write was queued: quota and disk
      // errors surface when the transaction commits, so wait for that.
      const done = new Promise<void>((resolve, reject) => {
        tx.oncomplete = () => resolve();
        tx.onerror    = () => reject(tx.error);
        tx.onabort    = () => reject(tx.error ?? new Error('Save was aborted.'));
      });
      const objects = tx.objectStore(STORE_NAME);
      // `held` may be null (the slot was emptied), so the refusal is kept apart from it.
      let refused: { held: SaveRecord | null } | null = null;
      if (guard) {
        // Read and write in this one transaction: the browser runs read-write transactions on a store one at a time,
        // across tabs, so no other write can come between them.
        const get = objects.get([userId, slot]);
        get.onsuccess = () => {
          const held = (get.result as SaveRecord | undefined) ?? null;
          if (guard(held)) objects.put(record);
          else refused = { held };
        };
      } else {
        objects.put(record);
        // Commit now: left to itself, a transaction commits only once the page has handled the put's success, and a
        // page being refreshed or closed never does, so the write is lost.
        tx.commit?.();
      }
      await done;
      const no = refused as { held: SaveRecord | null } | null;
      if (no) throw no.held ? new SaveConflictError(no.held) : new Error('The slot was emptied meanwhile: nothing was written.');
    } catch (err) {
      if (err instanceof SaveConflictError) throw err;   // the connection is fine
      // A connection that has gone bad is dropped; the next save opens a new one.
      if (this.shared === db) { this.shared = null; try { db.close(); } catch { /* already closed */ } }
      throw err;
    }
  }

  async copy(userId: string, from: number, to: number): Promise<void> {
    const db = await openDB();
    try {
      const tx = db.transaction(STORE_NAME, 'readwrite');
      const done = new Promise<void>((resolve, reject) => {
        tx.oncomplete = () => resolve();
        tx.onerror    = () => reject(tx.error);
        tx.onabort    = () => reject(tx.error ?? new Error('Copy was aborted.'));
      });
      const store = tx.objectStore(STORE_NAME);
      const get = store.get([userId, from]);
      get.onsuccess = () => { if (get.result) store.put({ ...(get.result as SaveRecord), userId, slot: to }); };
      await done;
    } finally {
      db.close();
    }
  }

  async load(userId: string, slot: number): Promise<SaveRecord | null> {
    const db = await openDB();
    const tx = db.transaction(STORE_NAME, 'readonly');
    const raw = await request<unknown>(tx.objectStore(STORE_NAME).get([userId, slot]));
    return raw ? (raw as SaveRecord) : null;
  }

  async list(userId: string): Promise<SlotInfo[]> {
    const db = await openDB();
    const tx = db.transaction(STORE_NAME, 'readonly');
    const index = tx.objectStore(STORE_NAME).index('byUser');
    const records = await request<SaveRecord[]>(index.getAll(userId));
    return records.map(r => ({ slot: r.slot, meta: r.meta }));
  }

  async delete(userId: string, slot: number): Promise<void> {
    const db = await openDB();
    const tx = db.transaction(STORE_NAME, 'readwrite');
    await request(tx.objectStore(STORE_NAME).delete([userId, slot]));
  }
}
