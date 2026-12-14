// Save files: export a city to text and load it back.

import { DERIVED_LAYERS } from '../persistence/SaveFormat';
import { describe, it, expect } from 'vitest';
import { World } from '../sim/World';
import { SaveManager } from '../persistence/SaveManager';
import { SAVE_VERSION, type IStore } from '../persistence/SaveFormat';
import { SAVE_FILE_FORMAT, decodeSaveFile, saveFileName } from '../persistence/SaveFile';
import { ZONE_R, ROAD_AVENUE, BUILDING_POWER_PLANT } from '../sim/constants';

// Export / import never touch a slot, so the store is never called.
const noStore = {} as IStore;

function sampleWorld(): World {
  const w = new World(24, 16, 7);
  w.tick = 1234;
  w.budget.money = 4321.5;
  w.budget.taxRates.C = 1.7;
  w.character.green = 0.4;
  w.layers.zone[w.grid.idx(3, 4)] = ZONE_R;
  w.layers.devLevel[w.grid.idx(3, 4)] = 2;
  w.layers.roadClass[w.grid.idx(4, 4)] = ROAD_AVENUE;
  w.developedSince[w.grid.idx(3, 4)] = 40000;        // needs 16 bits
  w.layers.visualVariant[w.grid.idx(3, 4)] = 201;
  w.layers.building[w.grid.idx(10, 10)] = BUILDING_POWER_PLANT;
  w.buildings.push({ tx: 10, ty: 10, kind: BUILDING_POWER_PLANT });
  return w;
}

describe('save files', () => {
  it('round-trips a city through text', () => {
    const manager = new SaveManager(noStore);
    const w = sampleWorld();
    const text = manager.exportGame(w, 'Test Town');
    expect(typeof text).toBe('string');

    const back = manager.importGame(text);
    expect(back.grid.width).toBe(24);
    expect(back.grid.height).toBe(16);
    expect(back.tick).toBe(1234);
    expect(back.budget.money).toBe(4321.5);
    expect(back.budget.taxRates.C).toBe(1.7);
    expect(back.character.green).toBeCloseTo(0.4);
    expect(back.buildings).toEqual([{ tx: 10, ty: 10, kind: BUILDING_POWER_PLANT }]);
    // Every saved layer comes back as it was. (The derived layers are worked out on load.)
    for (const name of Object.keys(w.layers) as (keyof typeof w.layers)[]) {
      if ((DERIVED_LAYERS as readonly string[]).includes(name)) continue;
      expect(Array.from(back.layers[name]), `layer ${name}`).toEqual(Array.from(w.layers[name]));
    }
    expect(back.developedSince[back.grid.idx(3, 4)]).toBe(40000);
    expect(back.layers.roadNet).toBeInstanceOf(Uint16Array);
    expect(back.layers.zone).toBeInstanceOf(Uint8Array);
  });

  it('the file is JSON carrying its format, version and name', () => {
    const text = new SaveManager(noStore).exportGame(sampleWorld(), 'Test Town');
    const json = JSON.parse(text);
    expect(json.format).toBe(SAVE_FILE_FORMAT);
    expect(json.version).toBe(SAVE_VERSION);
    expect(json.meta.name).toBe('Test Town');
    // Layers are run-length packed since save version 12, and the derived layers are not in the file.
    expect(json.snapshot.layers.zone.type).toBe('u8z');
    expect(json.snapshot.layers.developedSince.type).toBe('u16z');
    for (const name of DERIVED_LAYERS) expect(json.snapshot.layers[name], name).toBeUndefined();
    expect(decodeSaveFile(text).meta.name).toBe('Test Town');
  });

  it('rejects things that are not save files, with a readable reason', () => {
    const manager = new SaveManager(noStore);
    expect(() => manager.importGame('hello')).toThrow(/not valid JSON/);
    expect(() => manager.importGame('{"some":"json"}')).toThrow(/Not a city-builder save file/);
    expect(() => manager.importGame(JSON.stringify({ format: SAVE_FILE_FORMAT, version: SAVE_VERSION }))).toThrow(/incomplete/);
  });

  it('rejects a file from a newer game version and a damaged layer', () => {
    const manager = new SaveManager(noStore);
    const good = JSON.parse(manager.exportGame(sampleWorld(), 'Test Town'));

    expect(() => manager.importGame(JSON.stringify({ ...good, version: SAVE_VERSION + 1 }))).toThrow(/newer version/);

    const short = structuredClone(good);
    short.snapshot.layers.zone.base64 = short.snapshot.layers.zone.base64.slice(0, 4);   // a packed layer is short: cut it to three bytes
    expect(() => manager.importGame(JSON.stringify(short))).toThrow(/layer "zone"/);

    const mangled = structuredClone(good);
    mangled.snapshot.layers.zone = [1, 2, 3];
    expect(() => manager.importGame(JSON.stringify(mangled))).toThrow(/layer "zone"/);
  });

  it('makes safe file names', () => {
    expect(saveFileName('My City')).toBe('My-City.citysave.json');
    expect(saveFileName('  ../../etc/passwd  ')).toBe('etcpasswd.citysave.json');
    expect(saveFileName('!!!')).toBe('city.citysave.json');
  });

  it('keeps the water amount and the map size through load and save again', () => {
    const manager = new SaveManager(noStore);
    const w = new World(24, 16, 7, { waterAmount: 'high' });
    const once = manager.importGame(manager.exportGame(w, 'Wet'));
    const twice = decodeSaveFile(manager.exportGame(once, 'Wet again'));
    expect(twice.meta.mapSettings).toEqual({ width: 24, height: 16, waterAmount: 'high' });
    // The New City "Countryside" choice too, when one was made.
    const dry = manager.importGame(manager.exportGame(new World(24, 16, 7, { countryside: 'dry' }), 'Dry'));
    expect(decodeSaveFile(manager.exportGame(dry, 'Dry again')).meta.mapSettings).toEqual({ width: 24, height: 16, waterAmount: 'medium', countryside: 'dry' });
    const drier = manager.importGame(manager.exportGame(new World(24, 16, 7, { countryside: 'verydry' }), 'Very dry'));
    expect(drier.terrainOptions.countryside).toBe('verydry');
  });
});
