// The index's built-up area (sim/WorldIndex.ts) on a game with land to buy: a bare road on land the city does
// not own (the country roads, the edge highway) is listed among the roads but kept out of the area, so the
// systems that loop over area() stay on the city; once its plot is bought it is the city's and counts.

import { describe, it, expect, afterEach } from 'vitest';
import { World } from '../sim/World';
import { BALANCE } from '../data/balance';
import { ROAD_NONE } from '../sim/constants';
import { startAnnex, ownedMask, buyPlot, plots, plotAt } from '../sim/annex';

const shipped = { ...BALANCE.annex };
afterEach(() => { Object.assign(BALANCE.annex, shipped); });

function game(seed: number): World {
  Object.assign(BALANCE.annex, { enabled: true });
  const w = new World(256, 256, seed, { mapType: 'coastal' });
  startAnnex(w);
  return w;
}
const inside = (a: { x0: number; y0: number; x1: number; y1: number }, i: number, W: number) => {
  const x = i % W, y = Math.floor(i / W);
  return x >= a.x0 && x <= a.x1 && y >= a.y0 && y <= a.y1;
};

describe('the built-up area with land to buy', () => {
  it('lists every road but leaves the bare roads on land not owned out of the area, until their plot is bought', () => {
    const w = game(23), W = 256, mask = ownedMask(w)!, rc = w.layers.roadClass;
    const unowned = [...rc.keys()].filter((i) => rc[i] !== ROAD_NONE && mask[i] === 0);
    expect(unowned.length).toBeGreaterThan(10);                           // the edge highway (country roads are scenery now, not road tiles: sim/countryRoads.ts)
    const index = w.index, listed = new Set(Array.from(index.roads.subarray(0, index.roadCount)));
    for (const i of unowned) expect(listed.has(i)).toBe(true);
    // The area is the owned land's (or less): no unowned road tile lies outside every owned tile's box.
    let ox0 = W, oy0 = W, ox1 = -1, oy1 = -1;
    for (let i = 0; i < mask.length; i++) if (mask[i]) { const x = i % W, y = Math.floor(i / W); ox0 = Math.min(ox0, x); oy0 = Math.min(oy0, y); ox1 = Math.max(ox1, x); oy1 = Math.max(oy1, y); }
    const area = index.area(w);
    expect(area.x0 >= ox0 && area.y0 >= oy0 && area.x1 <= ox1 && area.y1 <= oy1 || area.x1 < area.x0).toBe(true);

    // Buy a plot beside the start that has country roads on it: they are in the area from then on.
    w.budget.money = 1e9; w.budget.politicalCapital = 1e6;
    const target = plots(w).find((p) => !p.owned && p.neighbors.some((k) => w.annex!.owned[k]) && unowned.some((i) => plotAt(w, i) === p.id));
    expect(target).toBeDefined();
    expect(buyPlot(w, target!.id)).toBeNull();
    const now = w.index.area(w);
    for (const i of unowned.filter((i) => plotAt(w, i) === target!.id)) expect(inside(now, i, W)).toBe(true);
  });

  it('is as before with the whole map owned', () => {
    Object.assign(BALANCE.annex, { enabled: false });
    const w = new World(64, 64, 3);
    w.setRoad(5, 5, 1); w.setRoad(40, 50, 1);
    expect(w.index.area(w)).toEqual({ x0: 5, y0: 5, x1: 40, y1: 50 });
  });
});
