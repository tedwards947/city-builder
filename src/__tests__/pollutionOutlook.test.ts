// Inspect's line about a polluted tile (sim/pollutionOutlook.ts): the days it promises, against the real rule.
import { describe, it, expect } from 'vitest';
import { World } from '../sim/World';
import { PollutionSystem } from '../sim/systems/PollutionSystem';
import { pollutionOutlook } from '../sim/pollutionOutlook';
import { clearingDays, pollutionLine } from '../ui/pollutionLine';
import { BALANCE } from '../data/balance';
import { tileInfoHtml } from '../ui/TileInfoPanel';
import { BUILDING_POWER_PLANT, TERRAIN_GRASS, ZONE_C, ZONE_I, ZONE_R } from '../sim/constants';

const UNTIL = BALANCE.pollution.growthThreshold;
function grass(): World {
  const w = new World(64, 64, 3);
  w.layers.terrain.fill(TERRAIN_GRASS); w.layers.vegetation.fill(0); w.layers.building.fill(0);
  return w;
}
function lots(w: World, x0: number, y0: number, wide: number, high: number, zone: number, level: number): void {
  for (let y = y0; y < y0 + high; y++) for (let x = x0; x < x0 + wide; x++) { w.setZone(x, y, zone); w.layers.devLevel[w.grid.idx(x, y)] = level; }
  w.invalidateIndex();
}
function clear(w: World, x0: number, y0: number, wide: number, high: number): void {
  for (let y = y0; y < y0 + high; y++) for (let x = x0; x < x0 + wide; x++) { w.setZone(x, y, 0); w.layers.devLevel[w.grid.idx(x, y)] = 0; }
  w.invalidateIndex();
}
function run(w: World, ticks: number): void { const s = new PollutionSystem(); for (let k = 0; k < ticks; k++) s.update(w); }
/** Ticks the real rule takes to bring (x, y) down to where homes can grow; null if it does not in `most`. */
function realTicks(w: World, x: number, y: number, most = 1000): number | null {
  const s = new PollutionSystem();
  for (let k = 1; k <= most; k++) { s.update(w); if (w.layers.pollution[w.grid.idx(x, y)] <= UNTIL) return k; }
  return null;
}
/** A factory block with a home lot beside it, after the smoke has built up. */
function factoryTown(): World {
  const w = grass();
  lots(w, 20, 20, 8, 8, ZONE_I, 3);
  lots(w, 28, 22, 2, 2, ZONE_R, 1);
  run(w, 300);
  return w;
}

describe('a polluted tile', () => {
  it('says how long until a cleared factory block is clean, as the real run has it', () => {
    for (const [x, y] of [[24, 24], [28, 22], [20, 20]]) {
      const w = factoryTown();
      clear(w, 20, 20, 8, 8);
      expect(w.layers.pollution[w.grid.idx(x, y)]).toBeGreaterThan(UNTIL);
      const said = pollutionOutlook(w, x, y) as { clearsInTicks: number }, real = realTicks(w, x, y)!;
      expect(said.clearsInTicks, `${x},${y}`).toBe(real);
      expect(clearingDays(said.clearsInTicks) * BALANCE.ticksPerDay).toBeGreaterThanOrEqual(real + BALANCE.ticksPerDay);
      expect(pollutionLine(factoryTownCleared(), x, y)).toContain(`about ${clearingDays(real)} days`);
    }
  });

  it('with a factory left next door: kept dirty by industry, and the real run agrees', () => {
    const w = factoryTown();
    clear(w, 20, 20, 7, 8);                       // one column of factories stays
    expect(pollutionOutlook(w, 26, 24)).toEqual({ keptBy: 'industry' });
    expect(realTicks(w, 26, 24)).toBeNull();
    expect(pollutionLine(w, 26, 24)).toContain('Kept dirty by industry nearby');
    // And far enough from it, the same block still clears, when the real run says.
    const far = factoryTown();
    clear(far, 20, 20, 7, 8);
    const said = pollutionOutlook(far, 20, 24) as { clearsInTicks: number };
    expect(said.clearsInTicks).toBe(realTicks(far, 20, 24));
  });

  it('names the power plant where that is what keeps it', () => {
    const w = grass();
    for (let y = 30; y < 33; y++) for (let x = 30; x < 33; x++) w.layers.building[w.grid.idx(x, y)] = BUILDING_POWER_PLANT;
    w.invalidateIndex();
    run(w, 300);
    expect(pollutionOutlook(w, 33, 31)).toEqual({ keptBy: 'power' });
  });

  it('shows under the verdict on a home lot, without opening Details, and only once', () => {
    const w = factoryTown();
    clear(w, 20, 20, 8, 8);
    const html = tileInfoHtml(w, 28, 22, false, false);
    const at = html.indexOf('Clearing up'), details = html.indexOf('<details');
    expect(at).toBeGreaterThan(html.indexOf('ti-verdict'));
    expect(at).toBeLessThan(details);
    expect(html.indexOf('Clearing up', at + 1)).toBe(-1);
    w.layers.devLevel[w.grid.idx(28, 22)] = BALANCE.growth.maxLevel;   // full-grown: nothing left to promise
    w.tick += BALANCE.ticksPerDay;
    expect(pollutionLine(w, 28, 22)).toBe('');
  });

  it('has no line where homes can grow, on industry, or on a clean tile', () => {
    const w = factoryTown();
    expect(pollutionLine(w, 24, 24)).toBe('');    // a factory
    expect(pollutionLine(w, 60, 60)).toBe('');
    lots(w, 34, 24, 1, 1, ZONE_C, 1);
    expect(w.layers.pollution[w.grid.idx(34, 24)]).toBeLessThanOrEqual(UNTIL);
    expect(pollutionLine(w, 34, 24)).toBe('');
  });
});

function factoryTownCleared(): World { const w = factoryTown(); clear(w, 20, 20, 8, 8); return w; }
