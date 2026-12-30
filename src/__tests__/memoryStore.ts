// The save store and localStorage as tests need them: records kept by user and slot, the guard honored as one step.

import { SAVE_VERSION, SaveConflictError, type IStore, type SaveGuard, type SaveMeta, type SaveRecord, type SlotInfo, type WorldSnapshot } from '../persistence/SaveFormat';

export class MemoryStore implements IStore {
  private readonly all = new Map<string, SaveRecord>();
  /** The player's records ('local'), by slot. */
  readonly records = {
    get: (slot: number) => this.all.get(`local/${slot}`),
    has: (slot: number) => this.all.has(`local/${slot}`),
    set: (slot: number, r: SaveRecord) => { this.all.set(`local/${slot}`, r); },
    delete: (slot: number) => this.all.delete(`local/${slot}`),
  };
  async save(userId: string, slot: number, meta: SaveMeta, snapshot: WorldSnapshot, guard?: SaveGuard): Promise<void> {
    const held = this.all.get(`${userId}/${slot}`) ?? null;
    if (guard && !guard(held)) throw held ? new SaveConflictError(held) : new Error('The slot was emptied meanwhile: nothing was written.');
    this.all.set(`${userId}/${slot}`, structuredClone({ version: SAVE_VERSION, userId, slot, meta, snapshot }));
  }
  async load(userId: string, slot: number): Promise<SaveRecord | null> { const r = this.all.get(`${userId}/${slot}`); return r ? structuredClone(r) : null; }
  async copy(userId: string, from: number, to: number): Promise<void> { const r = this.all.get(`${userId}/${from}`); if (r) this.all.set(`${userId}/${to}`, { ...r, slot: to }); }
  async list(userId: string): Promise<SlotInfo[]> { return [...this.all.values()].filter((r) => r.userId === userId).map((r) => ({ slot: r.slot, meta: r.meta })); }
  async delete(userId: string, slot: number): Promise<void> { this.all.delete(`${userId}/${slot}`); }
}

export class MemoryStorage {
  readonly items = new Map<string, string>();
  quota = Infinity;
  get length(): number { return this.items.size; }
  key(i: number): string | null { return [...this.items.keys()][i] ?? null; }
  getItem(k: string): string | null { return this.items.get(k) ?? null; }
  setItem(k: string, v: string): void { if (v.length > this.quota) throw new Error('QuotaExceededError'); this.items.set(k, v); }
  removeItem(k: string): void { this.items.delete(k); }
}
export const asStorage = (s: MemoryStorage): Storage => s as unknown as Storage;
