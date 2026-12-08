// Traffic memory: markets that have never carried trips share one set of arrays, and get their own copy the
// first time they do (TransitSystem._adopt); the flood heap grows as needed; the retry and pass-on routes share
// one field. These tests hold a city run with the sharing to the same run with every market's arrays its own
// from the start, array for array, through a museum opening the leisure market mid-run.

import { describe, it, expect, afterEach } from 'vitest';
import type { World } from '../sim/World';
import { Scheduler } from '../sim/Scheduler';
import { createSystems } from '../sim/createSystems';
import { TransitSystem } from '../sim/systems/TransitSystem';
import { BUILDING_MUSEUM } from '../sim/constants';
import { isAccessRoad } from '../sim/roadRules';
import { buildLivingCity } from './fixtures/testCity';

function run(share: boolean) {
  TransitSystem.shareIdleMarkets = share;
  const { world } = buildLivingCity();
  const sim = createSystems();
  const scheduler = new Scheduler(world, sim.systems);
  return { world, transit: sim.transit, scheduler };
}

/** Place a museum on the first lot where it fits beside a road (it opens the leisure market). */
function openMuseum(w: World): boolean {
  for (let y = 0; y < w.grid.height; y++) for (let x = 0; x < w.grid.width; x++) {
    if (!w.canPlaceBuilding(x, y, BUILDING_MUSEUM)) continue;
    let road = false;
    for (let dy = -1; dy <= 2 && !road; dy++) for (let dx = -1; dx <= 2 && !road; dx++) {
      const tx = x + dx, ty = y + dy;
      if ((dx === -1 || dx === 2) !== (dy === -1 || dy === 2) && w.grid.inBounds(tx, ty) && isAccessRoad(w.layers.roadClass[w.grid.idx(tx, ty)])) road = true;
    }
    if (road) return w.placeBuilding(x, y, BUILDING_MUSEUM);
  }
  return false;
}

/** Everything a market holds, as one list of [name, array] to compare. */
function marketState(w: World): [string, ArrayLike<number> | number][] {
  const d = w.traffic!;
  const out: [string, ArrayLike<number> | number][] = [];
  for (const m of d.markets) {
    const f = m.field, k = m.def.key;
    out.push([`${k}.dist`, f.dist], [`${k}.parent`, f.parent], [`${k}.order`, f.order.subarray(0, f.count)], [`${k}.doorCap`, f.doorCap], [`${k}.doorLoad`, f.doorLoad], [`${k}.volume`, m.volume]);
    out.push([`${k}.count`, f.count], [`${k}.demand`, f.demand], [`${k}.demandRatio`, f.demandRatio], [`${k}.stranded`, f.stranded]);
  }
  out.push(['toShops.dist', d.toShops.dist], ['toJobs.dist', d.toJobs.dist], ['congestion', w.layers.congestion]);
  return out;
}

function sameBytes(a: ArrayLike<number> | number, b: ArrayLike<number> | number): boolean {
  if (typeof a === 'number' || typeof b === 'number') return Object.is(a, b);
  if (a.length !== b.length) return false;
  for (let i = 0; i < a.length; i++) if (!Object.is(a[i], b[i])) return false;
  return true;
}

describe('traffic memory', { timeout: 180_000 }, () => {
  afterEach(() => { TransitSystem.shareIdleMarkets = true; });

  it('a run with idle markets sharing arrays is the same, array for array, as one without', () => {
    const a = run(true), b = run(false);
    let opened = 0;
    for (let t = 0; t < 120; t++) {
      if (t === 40) { opened += openMuseum(a.world) ? 1 : 0; opened += openMuseum(b.world) ? 1 : 0; }
      TransitSystem.shareIdleMarkets = true; a.scheduler.tick();
      TransitSystem.shareIdleMarkets = false; b.scheduler.tick();
      if (t % 10 === 9 || t === 41 || t === 42) {
        const sa = marketState(a.world), sb = marketState(b.world);
        for (let q = 0; q < sa.length; q++) expect(sameBytes(sa[q][1], sb[q][1]), `${sa[q][0]} after tick ${a.world.tick}`).toBe(true);
      }
    }
    expect(opened).toBe(2);
    // The museum opened the leisure market mid-run: it carried trips, so it has its own arrays now.
    const leisure = a.world.traffic!.leisure;
    expect(leisure.volume.some((v) => v > 0)).toBe(true);
    expect(leisure.volume).not.toBe(a.world.traffic!.event.volume);
  });

  it('markets that never carry trips keep sharing one set of arrays', () => {
    const a = run(true);
    for (let t = 0; t < 20; t++) a.scheduler.tick();
    const d = a.world.traffic!;
    const idle = d.markets.filter((m) => !m.volume.some((v) => v !== 0));
    expect(idle.length).toBeGreaterThan(1);
    for (const m of idle.slice(1)) { expect(m.field).toBe(idle[0].field); expect(m.volume).toBe(idle[0].volume); }
    // Markets in use each have their own.
    const busy = d.markets.filter((m) => m.volume.some((v) => v !== 0));
    expect(new Set(busy.map((m) => m.volume)).size).toBe(busy.length);
  });
});
