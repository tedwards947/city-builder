// Seating asked for after ServiceSystem has walked the city reuses that walk (no second walk of every building);
// the answers are exactly what the slow path gives.

import { describe, it, expect, beforeAll } from 'vitest';
import { decodeSaveFile } from '../persistence/SaveFile';
import { deserialize } from '../persistence/Serializer';
import { VibeSystem } from '../sim/systems/VibeSystem';
import { ServiceSystem, publishedReaches } from '../sim/systems/ServiceSystem';
import { buildingSeats, hasCapacity } from '../sim/serviceCapacity';
import { newlyFullBuildings } from '../ui/ToastPanel';

let text = '';
beforeAll(async () => { const name = 'node:fs'; const fs = await import(/* @vite-ignore */ name) as { readFileSync(p: string, enc: string): string }; text = fs.readFileSync('cities/gen-s1-t50000.citysave.json', 'utf8'); });
const load = () => deserialize(decodeSaveFile(text).snapshot, { bootstrapVibes: (w) => new VibeSystem().bootstrapVibes(w) });

describe('seating from the published walk', () => {
  it('matches the slow path for every capacity building and for the full-building toasts', () => {
    const slow = load(), fast = load();
    expect(publishedReaches(slow)).toBeUndefined();
    new ServiceSystem().update(fast);
    expect(publishedReaches(fast)).toBeDefined();
    const seatsOf = (w: typeof slow) => w.buildings.filter((b) => hasCapacity(b.kind)).map((b) => buildingSeats(w, b.tx, b.ty));
    expect(seatsOf(fast).length).toBeGreaterThan(0);
    expect(seatsOf(fast)).toEqual(seatsOf(slow));
    expect(newlyFullBuildings(fast)).toEqual(newlyFullBuildings(slow));
  });
  it('is dropped once the map changes', () => {
    const w = load();
    new ServiceSystem().update(w);
    expect(publishedReaches(w)).toBeDefined();
    w.grid.edits++;
    expect(publishedReaches(w)).toBeUndefined();
  });
});
