import { DERIVED_LAYERS } from '../persistence/SaveFormat';
import { rebuildDerivedLayers } from '../persistence/Serializer';
import { describe, it, expect, beforeEach } from 'vitest';
import { World } from '../sim/World';
import { serialize, deserialize } from '../persistence/Serializer';
import { SaveManager, DEFAULT_USER_ID } from '../persistence/SaveManager';
import type { IStore, SaveMeta, SaveRecord, SlotInfo, WorldSnapshot } from '../persistence/SaveFormat';
import { SAVE_VERSION, NewerSaveError } from '../persistence/SaveFormat';
import { ZONE_R, ROAD_STREET, BUILDING_POWER_PLANT } from '../sim/constants';

// ── Helpers ───────────────────────────────────────────────────────────────────

function makeWorld() {
  const w = new World(32, 32, 42);
  // Put some state in so the round-trip is meaningful.
  for (let ty = 0; ty < w.grid.height; ty++) {
    for (let tx = 0; tx < w.grid.width; tx++) {
      if (w.isBuildable(tx, ty)) {
        w.layers.terrain[w.grid.idx(tx, ty)] = 0;
        w.setRoad(tx, ty, ROAD_STREET);
        break;
      }
    }
    break;
  }
  // Find a buildable tile and zone it.
  for (let ty = 1; ty < w.grid.height; ty++) {
    for (let tx = 0; tx < w.grid.width; tx++) {
      if (w.isBuildable(tx, ty)) {
        w.setZone(tx, ty, ZONE_R);
        w.layers.devLevel[w.grid.idx(tx, ty)] = 2;
        break;
      }
    }
    break;
  }
  w.budget.money = 12345;
  w.stats.population = 88;
  w.tick = 500;
  return w;
}

// In-memory IStore — no IDB, no browser, fast to test.
class MemoryStore implements IStore {
  private readonly records = new Map<string, SaveRecord>();

  private key(userId: string, slot: number) { return `${userId}:${slot}`; }

  async save(userId: string, slot: number, meta: SaveMeta, snapshot: WorldSnapshot): Promise<void> {
    this.records.set(this.key(userId, slot), { version: SAVE_VERSION, userId, slot, meta, snapshot });
  }
  async load(userId: string, slot: number): Promise<SaveRecord | null> {
    return this.records.get(this.key(userId, slot)) ?? null;
  }
  async copy(userId: string, from: number, to: number): Promise<void> {
    const r = this.records.get(this.key(userId, from));
    if (r) this.records.set(this.key(userId, to), { ...r, slot: to });
  }
  /** Put a record in as it is, whatever its version (a save from another build). */
  put(record: SaveRecord): void { this.records.set(this.key(record.userId, record.slot), record); }
  async list(userId: string): Promise<SlotInfo[]> {
    return [...this.records.values()]
      .filter(r => r.userId === userId)
      .map(r => ({ slot: r.slot, meta: r.meta }));
  }
  async delete(userId: string, slot: number): Promise<void> {
    this.records.delete(this.key(userId, slot));
  }
}

// ── Serializer ────────────────────────────────────────────────────────────────

describe('Serializer round-trip', () => {
  it('preserves tick, budget, and stats', () => {
    const w = makeWorld();
    const restored = deserialize(serialize(w));
    expect(restored.tick).toBe(w.tick);
    expect(restored.budget.money).toBe(w.budget.money);
    expect(restored.stats.population).toBe(w.stats.population);
  });

  it('preserves all tile layers exactly', () => {
    const w = makeWorld();
    // Set some values in new layers
    const i = w.grid.idx(5, 5);
    w.layers.crime[i] = 123;
    w.layers.sickness[i] = 45;
    w.layers.education[i] = 200;
    w.layers.congestion[i] = 80;
    w.layers.vegetation[i] = 1;

    const restored = deserialize(serialize(w));
    // Every layer that is saved. (The derived ones are not, since save version 12: see below.)
    const layers = [
      'terrain', 'zone', 'roadClass', 'building', 'devLevel', 'pollution',
      'crime', 'sickness', 'education', 'vegetation',
      'abandoned', 'distress', 'fireRisk', 'fire', 'recentDeath',
      'visualVariant'
    ] as const;
    for (const layer of layers) {
      expect(Array.from(restored.layers[layer])).toEqual(Array.from(w.layers[layer]));
    }
  });

  it('does not save the derived layers: a load works them out from the roads and buildings', () => {
    const w = makeWorld();
    const i = w.grid.idx(5, 5);
    w.layers.congestion[i] = 80;                      // whatever the layers held is not kept
    w.layers.power[i] = 1;
    const snap = serialize(w);
    for (const name of DERIVED_LAYERS) expect(name in snap.layers, name).toBe(false);
    const restored = deserialize(snap);
    expect(restored.layers.congestion[i]).toBe(0);    // traffic fills it in on the first pass
    // The rest are what the systems give for this map.
    const fresh = deserialize(snap);
    rebuildDerivedLayers(fresh);
    for (const name of DERIVED_LAYERS) expect(Array.from(restored.layers[name]), name).toEqual(Array.from(fresh.layers[name]));
  });

  it('preserves all stats exactly', () => {
    const w = makeWorld();
    w.stats.avgCongestion = 42;
    w.stats.satisfaction = 0.75;
    const restored = deserialize(serialize(w));
    expect(restored.stats.avgCongestion).toBe(42);
    expect(restored.stats.satisfaction).toBe(0.75);
  });

  it('preserves buildings list', () => {
    const w = new World(16, 16, 1);
    // force a buildable tile and place a plant
    const tx = 0, ty = 0;
    w.layers.terrain[w.grid.idx(tx, ty)] = 0;
    w.layers.building[w.grid.idx(tx, ty)] = 0;
    w.placeBuilding(tx, ty, BUILDING_POWER_PLANT);
    const restored = deserialize(serialize(w));
    expect(restored.buildings).toHaveLength(1);
    expect(restored.buildings[0]).toEqual({ tx, ty, kind: BUILDING_POWER_PLANT });
  });

  it('snapshot is a deep copy — mutating the original does not affect it', () => {
    const w = makeWorld();
    const snapshot = serialize(w);
    const zoneBefore = snapshot.layers.zone[0];
    w.layers.zone[0] = 99;
    expect(snapshot.layers.zone[0]).toBe(zoneBefore);
  });

  it('restores world dimensions and seed', () => {
    const w = new World(48, 64, 777);
    const restored = deserialize(serialize(w));
    expect(restored.grid.width).toBe(48);
    expect(restored.grid.height).toBe(64);
    expect(restored.seed).toBe(777);
  });
});

// ── SaveManager ───────────────────────────────────────────────────────────────

describe('SaveManager', () => {
  let store: MemoryStore;
  let manager: SaveManager;

  beforeEach(() => {
    store = new MemoryStore();
    manager = new SaveManager(store);
  });

  it('uses DEFAULT_USER_ID when no userId provided', () => {
    expect(manager.userId).toBe(DEFAULT_USER_ID);
  });

  it('saveGame + loadGame round-trips the world', async () => {
    const w = makeWorld();
    await manager.saveGame(w, 1);
    const loaded = await manager.loadGame(1);
    expect(loaded).not.toBeNull();
    expect(loaded!.tick).toBe(w.tick);
    expect(loaded!.budget.money).toBe(w.budget.money);
    expect(loaded!.stats.population).toBe(w.stats.population);
  });

  it('loadGame returns null for a slot that was never saved', async () => {
    expect(await manager.loadGame(99)).toBeNull();
  });

  // ── Save compatibility: the autosave is kept before an upgrade can overwrite it ──
  const BACKUP = -1;
  /** The stored record of slot 0 as an older (or newer) build would have left it. */
  const storeAs = async (version: number, change: (r: SaveRecord) => SaveRecord = r => r): Promise<SaveRecord> => {
    await manager.saveGame(makeWorld(), 0);
    const rec = change({ ...(await store.load(DEFAULT_USER_ID, 0))!, version: version as SaveRecord['version'] });
    store.put(rec);
    return rec;
  };

  it('a save of the current version is loaded with no backup made', async () => {
    await manager.saveGame(makeWorld(), 0);
    expect(await manager.loadGame(0, BACKUP)).not.toBeNull();
    expect(await store.load(DEFAULT_USER_ID, BACKUP)).toBeNull();
  });

  it('an older save is copied to the backup slot as it was, before the upgraded city can be saved over it', async () => {
    const old = await storeAs(SAVE_VERSION - 1);
    const loaded = await manager.loadGame(0, BACKUP);
    expect(loaded).not.toBeNull();
    const backup = (await store.load(DEFAULT_USER_ID, BACKUP))!;
    expect(backup.version).toBe(SAVE_VERSION - 1);                 // still the old version: it upgrades again when loaded
    expect(backup.snapshot).toBe(old.snapshot);
    expect(backup.slot).toBe(BACKUP);
    // The autosave then overwrites slot 0; the backup still loads as the city.
    loaded!.budget.money = 1;
    await manager.saveGame(loaded!, 0);
    expect((await manager.loadGame(BACKUP))!.budget.money).toBe(makeWorld().budget.money);
    expect((await manager.listSlots()).map(sl => sl.slot)).toEqual([BACKUP, 0]);
  });

  it('with no backup slot named (a slot the player saves to by hand) nothing is copied', async () => {
    await storeAs(SAVE_VERSION - 1);
    await manager.loadGame(0);
    expect(await store.load(DEFAULT_USER_ID, BACKUP)).toBeNull();
  });

  it('a save from a newer build is refused with a clear message, never half-loaded, and is kept', async () => {
    await storeAs(SAVE_VERSION + 1);
    await expect(manager.loadGame(0, BACKUP)).rejects.toBeInstanceOf(NewerSaveError);
    await expect(manager.loadGame(0)).rejects.toThrow(/newer version of the game.*Reload the page/);
    expect((await store.load(DEFAULT_USER_ID, BACKUP))!.version).toBe(SAVE_VERSION + 1);
  });

  it('the backup of a newer city is not replaced by a later, older autosave', async () => {
    await storeAs(SAVE_VERSION + 1);
    await expect(manager.loadGame(0, BACKUP)).rejects.toBeInstanceOf(NewerSaveError);
    await storeAs(SAVE_VERSION - 1);                               // the player started again on the old build; then an update
    expect(await manager.loadGame(0, BACKUP)).not.toBeNull();
    expect((await store.load(DEFAULT_USER_ID, BACKUP))!.version).toBe(SAVE_VERSION + 1);
  });

  it('a save that cannot be read is kept too', async () => {
    await storeAs(SAVE_VERSION, r => ({ ...r, snapshot: { ...r.snapshot, layers: undefined as never } }));
    await expect(manager.loadGame(0, BACKUP)).rejects.toThrow();
    expect(await store.load(DEFAULT_USER_ID, BACKUP)).not.toBeNull();
  });

  it('a backup that cannot be written does not stop the load', async () => {
    await storeAs(SAVE_VERSION - 1);
    store.copy = async () => { throw new Error('disk full'); };
    expect(await manager.loadGame(0, BACKUP)).not.toBeNull();
  });

  it('listSlots returns saved slots sorted by slot number', async () => {
    const w = makeWorld();
    await manager.saveGame(w, 3, 'Third');
    await manager.saveGame(w, 1, 'First');
    await manager.saveGame(w, 2, 'Second');
    const slots = await manager.listSlots();
    expect(slots.map(s => s.slot)).toEqual([1, 2, 3]);
    expect(slots[0].meta.name).toBe('First');
  });

  it('listSlots returns empty array when no saves exist', async () => {
    expect(await manager.listSlots()).toEqual([]);
  });

  it('deleteSlot removes the save', async () => {
    const w = makeWorld();
    await manager.saveGame(w, 1);
    await manager.deleteSlot(1);
    expect(await manager.loadGame(1)).toBeNull();
    expect(await manager.listSlots()).toHaveLength(0);
  });

  it('saves from different userIds are isolated', async () => {
    const alice = new SaveManager(store, 'alice');
    const bob   = new SaveManager(store, 'bob');
    const w = makeWorld();
    await alice.saveGame(w, 1, "Alice's city");
    expect(await bob.loadGame(1)).toBeNull();
    expect(await alice.listSlots()).toHaveLength(1);
    expect(await bob.listSlots()).toHaveLength(0);
  });

  it('overwrites an existing slot', async () => {
    const w = makeWorld();
    await manager.saveGame(w, 1, 'v1');
    w.tick = 9999;
    await manager.saveGame(w, 1, 'v2');
    const slots = await manager.listSlots();
    expect(slots).toHaveLength(1);
    const loaded = await manager.loadGame(1);
    expect(loaded!.tick).toBe(9999);
  });

  it('meta name defaults to "City <slot>" when not provided', async () => {
    const w = makeWorld();
    await manager.saveGame(w, 2);
    const slots = await manager.listSlots();
    expect(slots[0].meta.name).toBe('City 2');
  });

  it('meta includes tick, population, and money at save time', async () => {
    const w = makeWorld();
    await manager.saveGame(w, 1);
    const slots = await manager.listSlots();
    const meta = slots[0].meta;
    expect(meta.tick).toBe(w.tick);
    expect(meta.population).toBe(w.stats.population);
    expect(meta.money).toBe(w.budget.money);
  });
});

// ── Migration ─────────────────────────────────────────────────────────────────

import { migrate } from '../persistence/SaveFormat';

describe('Migration', () => {
  it('upgrades v5 to v7 adding new layers, stats, and unified buildings list', () => {
    // Construct a partial v5 save record
    const v5: any = {
      version: 5,
      userId: 'test',
      slot: 1,
      meta: { name: 'Test', savedAt: 0, tick: 10, population: 0, money: 0 },
      snapshot: {
        width: 10,
        height: 10,
        seed: 1,
        tick: 10,
        budget: { money: 0, politicalCapital: 100, income: 0, expenses: 0, taxRates: { R: 0.8, C: 1.2, I: 1.5 } },
        stats: { population: 0, powerSupply: 0, powerDemand: 0, waterSupply: 0, waterDemand: 0, sewageSupply: 0, sewageDemand: 0, servicesCoveredZones: 0, rDemand: 1, cDemand: 1, iDemand: 1, avgLandValue: 80 },
        character: { egalitarian: 0, green: 0, planned: 0 },
        powerPlants: [], waterTowers: [], sewagePlants: [], serviceBuildings: [],
        layers: {
          terrain: new Uint8Array(100),
          zone: new Uint8Array(100),
          roadClass: new Uint8Array(100),
          building: new Uint8Array(100),
          devLevel: new Uint8Array(100),
          power: new Uint8Array(100),
          water: new Uint8Array(100),
          sewage: new Uint8Array(100),
          services: new Uint8Array(100),
          landValue: new Uint8Array(100),
          roadNet: new Uint16Array(100),
          pollution: new Uint8Array(100),
          abandoned: new Uint8Array(100),
          distress: new Uint8Array(100),
          fireRisk: new Uint8Array(100),
          fire: new Uint8Array(100),
          fireStation: new Uint8Array(100),
        }
      }
    };

    const migrated = migrate(v5);
    expect(migrated.version).toBe(SAVE_VERSION);
    expect(migrated.snapshot.stats.avgCongestion).toBe(0);
    expect(migrated.snapshot.stats.satisfaction).toBe(1);
    expect(migrated.snapshot.layers.crime).toBeDefined();
    expect(migrated.snapshot.layers.crime.length).toBe(100);
    expect(migrated.snapshot.layers.education).toBeDefined();
    expect(migrated.snapshot.layers.sickness).toBeDefined();
    expect(migrated.snapshot.layers.vegetation).toBeDefined();
    expect(migrated.snapshot.layers.visualVariant).toBeDefined();
    expect(migrated.snapshot.layers.visualVariant.length).toBe(100);
    expect(migrated.snapshot.buildings).toBeDefined();
    expect(Array.isArray(migrated.snapshot.buildings)).toBe(true);
  });

  it('upgrades v7 to v8 adding visualVariant layer', () => {
    const v7: any = {
      version: 7,
      userId: 'test',
      slot: 1,
      meta: { name: 'Test', savedAt: 0, tick: 10, population: 0, money: 0 },
      snapshot: {
        width: 10,
        height: 10,
        seed: 1,
        tick: 10,
        budget: { money: 0, politicalCapital: 100, income: 0, expenses: 0, taxRates: { R: 0.8, C: 1.2, I: 1.5 } },
        stats: { population: 0, powerSupply: 0, powerDemand: 0, waterSupply: 0, waterDemand: 0, sewageSupply: 0, sewageDemand: 0, servicesCoveredZones: 0, rDemand: 1, cDemand: 1, iDemand: 1, avgLandValue: 80, avgCongestion: 0, satisfaction: 1 },
        character: { egalitarian: 0, green: 0, planned: 0 },
        buildings: [],
        layers: {
          terrain: new Uint8Array(100),
          zone: new Uint8Array(100),
          roadClass: new Uint8Array(100),
          building: new Uint8Array(100),
          devLevel: new Uint8Array(100),
          power: new Uint8Array(100),
          water: new Uint8Array(100),
          sewage: new Uint8Array(100),
          services: new Uint8Array(100),
          landValue: new Uint8Array(100),
          roadNet: new Uint16Array(100),
          pollution: new Uint8Array(100),
          crime: new Uint8Array(100),
          police: new Uint8Array(100),
          congestion: new Uint8Array(100),
          accessibility: new Uint8Array(100),
          abandoned: new Uint8Array(100),
          distress: new Uint8Array(100),
          fireRisk: new Uint8Array(100),
          fire: new Uint8Array(100),
          fireStation: new Uint8Array(100),
          school: new Uint8Array(100),
          education: new Uint8Array(100),
          hospital: new Uint8Array(100),
          sickness: new Uint8Array(100),
          recentDeath: new Uint8Array(100),
        }
      }
    };

    const migrated = migrate(v7);
    expect(migrated.version).toBe(SAVE_VERSION);
    expect(migrated.snapshot.layers.visualVariant).toBeDefined();
    expect(migrated.snapshot.layers.visualVariant.length).toBe(100);
    // v8 → v9: politics is added, with no population yet.
    expect(migrated.snapshot.politics).toEqual({ peakPopulation: 0, regen: 0 });
  });

  it('upgrades v8 to v9 crediting the city for the people it already has', () => {
    const w = new World(16, 16, 1);
    w.stats.population = 12_345;
    const { politics: _dropped, ...v8Snapshot } = serialize(w);
    const v8: any = {
      version: 8, userId: 'test', slot: 1,
      meta: { name: 'Test', savedAt: 0, tick: 0, population: 12_345, money: 0 },
      snapshot: v8Snapshot,
    };
    const migrated = migrate(v8);
    expect(migrated.version).toBe(SAVE_VERSION);
    expect(migrated.snapshot.politics).toEqual({ peakPopulation: 12_345, regen: 0 });
    const loaded = deserialize(migrated.snapshot);
    expect(loaded.politics.peakPopulation).toBe(12_345);
  });
});

describe('politics state', () => {
  it('round-trips through a save', () => {
    const w = new World(16, 16, 1);
    w.politics.peakPopulation = 2600;
    w.politics.regen = -0.25;
    w.politics.ordinances.active.push('curfew', 'freeTransit');
    w.politics.ordinances.suspended.push('freeTransit');
    const loaded = deserialize(serialize(w));
    expect(loaded.politics).toEqual({
      peakPopulation: 2600, regen: -0.25,
      ordinances: { active: ['curfew', 'freeTransit'], suspended: ['freeTransit'] },
      requestNotBefore: {}, requestsMuted: [], requests: [], nextRequestId: 1,
    });
    expect(loaded.politics).not.toBe(w.politics);
    expect(loaded.politics.ordinances.active).not.toBe(w.politics.ordinances.active);
  });

  it('a new city starts with nothing credited', () => {
    expect(new World(16, 16, 1).politics).toEqual({ peakPopulation: 0, regen: 0, ordinances: { active: [], suspended: [] }, requestNotBefore: {}, requestsMuted: [], requests: [], nextRequestId: 1 });
  });

  it('a v9 save from before ordinances loads with none', () => {
    const w = new World(16, 16, 1);
    const snap = serialize(w);
    const { ordinances: _o, requests: _r, nextRequestId: _n, ...oldPolitics } = snap.politics;
    const loaded = deserialize({ ...snap, politics: oldPolitics });
    expect(loaded.politics.ordinances).toEqual({ active: [], suspended: [] });
    expect(loaded.politics.requests).toEqual([]);
    expect(loaded.politics.nextRequestId).toBe(1);
  });

  it('round-trips open requests', () => {
    const w = new World(16, 16, 1);
    w.politics.requests.push({ id: 4, kind: 'park', x0: 1, y0: 2, x1: 5, y1: 6, openedTick: 80, deadlineTick: 320, needAtOpen: 1, seed: 34, homes: [33, 34, 37] });
    w.politics.nextRequestId = 5;
    const loaded = deserialize(serialize(w));
    expect(loaded.politics.requests).toEqual(w.politics.requests);
    expect(loaded.politics.requests[0]).not.toBe(w.politics.requests[0]);
    expect(loaded.politics.requests[0].homes).not.toBe(w.politics.requests[0].homes);
    expect(loaded.politics.nextRequestId).toBe(5);
  });
  it('upgrades requests from older saves: split kinds and need at opening', () => {
    const w = new World(16, 16, 1);
    for (let x = 2; x < 6; x++) { const i = 3 * 16 + x; w.layers.zone[i] = 1; w.layers.devLevel[i] = 1; w.layers.fireStation[i] = 1; }
    const snap = serialize(w);
    // An open combined request, saved before needAtOpen existed: police is missing everywhere, fire nowhere.
    snap.politics.requests = [{ id: 1, kind: 'policeOrFire', x0: 2, y0: 3, x1: 5, y1: 3, openedTick: 0, deadlineTick: 80 }];
    const loaded = deserialize(snap);
    expect(loaded.politics.requests[0]).toMatchObject({ kind: 'police', needAtOpen: 1 });
  });

});
