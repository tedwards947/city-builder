// The first real city's checklist (TUTORIAL_DESIGN.md): ticked by the city, saved with it, over for good once done.

import { describe, it, expect } from 'vitest';
import { World } from '../sim/World';
import { serialize, deserialize } from '../persistence/Serializer';
import { giveChecklist, tickChecklist, checklistComplete, markChecklistOver, checklistOver } from '../tutorial/checklist';

const storage = (): Storage => {
  const items = new Map<string, string>();
  return { getItem: (k: string) => items.get(k) ?? null, setItem: (k: string, v: string) => { items.set(k, v); } } as unknown as Storage;
};

describe('the first city checklist', () => {
  it('a new city gets it, a tick stays, a save keeps it, and none is given once it is over', () => {
    const disk = storage(), w = new World(48, 48, 1);
    giveChecklist(w, disk);
    expect(w.checklist).toEqual({ done: [], streets0: 0 });
    // Roads the city started with do not tick the street line; ten added ones do.
    const country = new World(48, 48, 3);
    for (let x = 4; x < 30; x++) country.setRoad(x, 30, 1);
    giveChecklist(country, disk);
    expect(tickChecklist(country)).toBe(false);
    for (let x = 4; x < 14; x++) country.setRoad(x, 31, 1);
    expect(tickChecklist(country)).toBe(true);
    expect(country.checklist!.done).toEqual(['street']);
    expect(deserialize(serialize(country)).checklist).toEqual(country.checklist);
    expect(tickChecklist(w)).toBe(false);
    for (let x = 4; x < 20; x++) w.setZone(x, 10, 1);
    expect(tickChecklist(w)).toBe(true);
    for (let x = 4; x < 20; x++) w.setZone(x, 10, 0);
    tickChecklist(w);
    expect(w.checklist!.done).toEqual(['homes']);
    expect(deserialize(serialize(w)).checklist).toEqual({ done: ['homes'], streets0: 0 });
    expect(checklistComplete(w)).toBe(false);

    markChecklistOver(disk);
    expect(checklistOver(disk)).toBe(true);
    const later = new World(48, 48, 2);
    giveChecklist(later, disk);
    expect(later.checklist).toBeUndefined();
    expect(serialize(later)).not.toHaveProperty('checklist');
  });
});
