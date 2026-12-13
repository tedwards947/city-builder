// IndexedDB-backed save store.
// DB: "city-builder", object store: "saves", compound key: [userId, slot].

import type { IStore, SaveMeta, SaveRecord, SlotInfo, WorldSnapshot } from './SaveFormat';
import { SAVE_VERSION } from './SaveFormat';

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

  async save(userId: string, slot: number, meta: SaveMeta, snapshot: WorldSnapshot): Promise<void> {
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
      tx.objectStore(STORE_NAME).put(record);
      await done;
    } catch (err) {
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
