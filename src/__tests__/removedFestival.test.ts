// The festival prototype (debug panel) is removed. It never saved anything, but a save that carries a
// festival field must still load, the field unread.

import { describe, it, expect } from 'vitest';
import { deserialize, serialize } from '../persistence/Serializer';
import { landWorld, homes } from './pcTestWorld';

describe('removed festival prototype', () => {
  it('a save with an old festival field loads, and nothing reads it', () => {
    const w = landWorld();
    homes(w, 2, 2, 5, 5);
    w.budget.money = 4321;
    const snap = JSON.parse(JSON.stringify(serialize(w)));
    snap.festival = { phase: 'held', deadlineTick: 100, heldTick: 90, success: true, smooth: 2, tx: 3, ty: 3 };
    const back = deserialize(snap);
    expect(back.budget.money).toBe(4321);
    expect('festival' in back).toBe(false);
    expect('festival' in JSON.parse(JSON.stringify(serialize(back)))).toBe(false);
  });
});
