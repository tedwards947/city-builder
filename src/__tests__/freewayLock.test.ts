import { describe, it, expect } from 'vitest';
import { World } from '../sim/World';
import { freewayLockAt } from '../sim/connections';

describe('the population a locked freeway point opens at (for the refusal)', () => {
  it('names the point on the tile, the soonest locked one elsewhere, and nothing once reached', () => {
    const w = new World(128, 128, 5);
    w.connections = [{ kind: 'freeway', tile: 10, edge: 0, unlockAt: 40000 }, { kind: 'freeway', tile: 40, edge: 0, unlockAt: 20000 }];
    expect(freewayLockAt(w, 10)).toBe(40000);
    expect(freewayLockAt(w, 11)).toBe(40000);   // the mouth's second tile
    expect(freewayLockAt(w, null)).toBe(20000);
    w.stats.population = 25000;
    expect(freewayLockAt(w, 40)).toBe(0);
    expect(freewayLockAt(w, null)).toBe(40000);
  });
});
