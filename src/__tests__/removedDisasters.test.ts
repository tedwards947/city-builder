// Disasters were removed (DISASTERS_DESIGN.md). Saves made while they existed still hold their fields,
// some with a heatwave under way: those load, play as any other city, and lose the fields when saved again.

import { describe, it, expect } from 'vitest';
import { Scheduler } from '../sim/Scheduler';
import { createSystems } from '../sim/createSystems';
import { serialize, deserialize } from '../persistence/Serializer';
import { encodeSaveFile, decodeSaveFile } from '../persistence/SaveFile';
import type { WorldSnapshot } from '../persistence/SaveFormat';
import { landWorld, homes } from './pcTestWorld';

const OLD_FIELDS = {
  disasters: 'harsh',
  disasterNotBefore: 4321,
  nextHappeningId: 3,
  happenings: [{ id: 2, kind: 'heatwave', phase: 'active', phaseStart: 0, phaseEnd: 9999, activeTicks: 9999, level: 'harsh', data: { days: 4, shortageDays: 1, coolSum: 2, extraSickness: 9 } }],
  happeningResults: [{ kind: 'heatwave', endedTick: 0, success: false, lines: [{ key: 'cool', value: 10, good: false }], pc: -20 }],
};

describe('a save with a heatwave in progress', () => {
  const city = () => {
    const w = landWorld(32);
    homes(w, 2, 2, 6, 6);
    return w;
  };
  const plain = serialize(city());
  const old = { ...serialize(city()), ...OLD_FIELDS } as WorldSnapshot;

  it('loads and runs exactly as the same city without it', () => {
    const [a, b] = [plain, old].map((s) => deserialize(s));
    for (const w of [a, b]) {
      const sched = new Scheduler(w, createSystems().systems);
      for (let k = 0; k < 40; k++) sched.tick();
    }
    expect(serialize(b)).toEqual(serialize(a));
  });

  it('loads from a save file, and saving again drops the old fields', () => {
    const file = encodeSaveFile({ name: 't', savedAt: 0, tick: 0, population: 0, money: 0 }, old);
    const again = serialize(deserialize(decodeSaveFile(file).snapshot));
    for (const k of Object.keys(OLD_FIELDS)) expect(k in again, k).toBe(false);
  });
});
