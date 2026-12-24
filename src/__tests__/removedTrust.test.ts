// The neighbourhood trust prototype (?trust=on) is removed. It never saved anything, but a save that carries
// fields from it (or any other removed prototype) must still load, the stray fields unread.

import { describe, it, expect } from 'vitest';
import { BALANCE } from '../data/balance';
import { deserialize, serialize } from '../persistence/Serializer';
import { pcQuote } from '../sim/politics';
import { landWorld, homes } from './pcTestWorld';

describe('removed trust prototype', () => {
  it('has no balance values left', () => {
    expect('localTrust' in BALANCE.politicalCapital).toBe(false);
  });

  it('a save with old trust fields loads, and nothing reads them', () => {
    const w = landWorld();
    homes(w, 2, 2, 5, 5);
    w.budget.politicalCapital = 37;
    const snap = JSON.parse(JSON.stringify(serialize(w)));
    snap.localTrust = { cells: [[0, 12.5]] };
    snap.politics.localTrust = { '0': 12.5 };
    snap.politics.trust = [1, 2, 3];
    const back = deserialize(snap);
    expect(back.budget.politicalCapital).toBe(37);
    expect(back.tick).toBe(w.tick);
    expect('localTrust' in back).toBe(false);
  });

  it('demolition is priced and refused by city-wide PC alone', () => {
    const w = landWorld();
    homes(w, 2, 2, 5, 5);
    w.budget.politicalCapital = 1000;
    const rich = pcQuote(w, { type: 'bulldoze', tx: 3, ty: 3 });
    expect(rich.cost).toBeGreaterThan(0);
    expect(rich.affordable).toBe(true);
    w.budget.politicalCapital = 0;
    expect(pcQuote(w, { type: 'bulldoze', tx: 3, ty: 3 }).affordable).toBe(false);
  });
});
