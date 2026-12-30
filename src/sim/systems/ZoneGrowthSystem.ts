// Zone growth. Eligible tiles (zoned + powered + road access) develop
// gradually at a low random probability per tick.

import { roadGrowthMult } from '../roadHierarchy';
import { isAccessRoad } from '../roadRules';
import { stationGrowthMask } from '../rail';
import { leisureGrowthMult } from '../leisureTraffic';
import { World } from '../World';
import { ZONE_NONE, ZONE_R, ZONE_C, ZONE_I } from '../constants';
import { BALANCE } from '../../data/balance';
import { ordinanceModifier } from '../ordinances';
import { markDeveloped } from '../established';
import { taxExodusChance, feltTax } from '../tax';
import { runSteps, type Steps } from '../Scheduler';
import { trafficHeld } from '../TrafficData';
import { HOUSE_LEVEL, suburbMask, suburbSteps, suburbsOn } from '../suburbs';

/** How many zoned tiles a step of the growth pass looks at (System.steps). */
const TILES_A_STEP = 4096;

/** Inverse of `a` modulo `m`, or 0 if there is none (a and m share a factor). */
function modInverse(a: number, m: number): number {
  let r0 = m, r1 = a % m, t0 = 0, t1 = 1;
  while (r1 !== 0) {
    const q = Math.floor(r0 / r1);
    [r0, r1] = [r1, r0 - q * r1];
    [t0, t1] = [t1, t0 - q * t1];
  }
  return r0 === 1 ? ((t0 % m) + m) % m : 0;
}

/**
 * The zoned tiles in the order a scan `i = (start + k·step) mod n`, k = 0…n-1,
 * visits them. The scan reaches tile i at k = (i − start)·step⁻¹ mod n, so
 * sorting by that k gives the order without walking the whole map. Returns
 * null when step has no inverse mod n (the scan then repeats tiles, and the
 * caller walks it as written).
 */
function steppedOrder(world: World, start: number, step: number, n: number): Int32Array | null {
  const inv = modInverse(step, n);
  if (inv === 0) return null;
  const { zoned, zonedCount } = world.index;
  const order = new Int32Array(zonedCount);
  if (n <= 2 ** 26) {
    // Each tile's turn is different, so sorting `turn × n + tile` sorts by turn, and the tile is the remainder.
    // Whole numbers below 2^52: exact. A plain numeric sort is several times faster than one with a comparator
    // (the sort was most of a 135 ms growth pass on a full Large map: docs/SCALE_LAB.md).
    const keys = new Float64Array(zonedCount);
    // Both factors are below n ≤ 2^20 or so, so the product is exact.
    for (let q = 0; q < zonedCount; q++) keys[q] = (((((zoned[q] - start) % n) + n) % n) * inv % n) * n + zoned[q];
    keys.sort();
    for (let q = 0; q < zonedCount; q++) order[q] = keys[q] % n;
    return order;
  }
  const when = new Float64Array(n > 0 ? zonedCount : 0);
  for (let q = 0; q < zonedCount; q++) {
    when[q] = ((((zoned[q] - start) % n) + n) % n) * inv % n;
    order[q] = q;
  }
  order.sort((a, b) => when[a] - when[b]);
  for (let q = 0; q < zonedCount; q++) order[q] = zoned[order[q]];
  return order;
}

export class ZoneGrowthSystem {
  /** The congestion on the last growth pass before traffic was held (a marathon): read instead while it is. */
  private _congBefore: Uint8Array | null = null;
  update(world: World): void { runSteps(this.steps(world)); }

  /** update() in steps (System.steps): the growth pass pauses every TILES_A_STEP tiles, in the same order with the same rolls. */
  *steps(world: World): Steps {
    // Suburbs (sim/suburbs.ts; prototype): count them again after a layout change here, in steps, every tick, so
    // neither the growth pass nor the day's merges (LotMergeSystem, later in the tick) count them all at once.
    if (suburbsOn()) yield* suburbSteps(world);
    if (world.tick % BALANCE.growth.tickInterval !== 0) return;
    const pass = this._growth(world);
    for (let k = 0; k < pass.count; k += TILES_A_STEP) {
      yield;
      pass.run(k, Math.min(pass.count, k + TILES_A_STEP));
    }
    yield;
    this._exodus(world);
  }

  /** The growth pass, ready to run: `run(from, to)` visits tiles from..to−1 of its order (all of them, in order, once). */
  private _growth(world: World): { count: number; run: (from: number, to: number) => void } {
    const { width, height } = world.grid;
    const zone = world.layers.zone;
    const dev = world.layers.devLevel;
    const power = world.layers.power;
    const water = world.layers.water;
    const sewage = world.layers.sewage;
    const services = world.layers.services;
    const education = world.layers.education;
    const pollution = world.layers.pollution;
    const crime = world.layers.crime;
    const roadClass = world.layers.roadClass;
    // During a marathon growth reads the congestion from before the race (TrafficData.trafficHeld): the course
    // empties some streets and fills the detours, and neither should change who grows.
    const live = world.layers.congestion;
    let congestion = live;
    if (trafficHeld(world)) { if (this._congBefore && this._congBefore.length === live.length) congestion = this._congBefore; }
    else { if (!this._congBefore || this._congBefore.length !== live.length) this._congBefore = new Uint8Array(live.length); this._congBefore.set(live); }
    const abandoned = world.layers.abandoned;
    const hasPowerSurplus  = world.stats.powerSupply >= world.stats.powerDemand;
    const hasWaterSurplus  = world.stats.waterSupply >= world.stats.waterDemand;
    const hasSewageSurplus = world.stats.sewageSupply >= world.stats.sewageDemand;

    // Ordinances scale the chance to grow: every zone (Fast-Track Permits)
    // and industry on top of that (Clean Air Act).
    const growthAll = ordinanceModifier(world, 'growth');
    const growthIndustry = growthAll * ordinanceModifier(world, 'industrialGrowth');

    // Randomize scan order with a prime step to prevent top-left always growing first.
    const n = width * height;
    const step = 97;
    const nearStation = stationGrowthMask(world);
    // Suburbs (sim/suburbs.ts; prototype, null while off): homes there stay houses and shops stay small.
    const suburb = suburbsOn() ? suburbMask(world) : null;
    const house = world.house;
    const stepDown = suburb !== null && BALANCE.suburbs.stepDown ? BALANCE.growth.homeProbabilityByLevel[HOUSE_LEVEL] ?? BALANCE.growth.probability : 0;
    let idx = Math.floor(world.rng() * n);
    // Only zoned tiles can grow, so visit just those — in the order the
    // stepped scan would reach them, which keeps the random rolls identical.
    const visit = steppedOrder(world, idx, step, n);
    const count = visit ? visit.length : n;
    const run = (from: number, to: number) => {
     for (let k = from; k < to; k++) {
      const i = visit ? visit[k] : (idx + k * step) % n;
      if (zone[i] === ZONE_NONE) continue;
      if (abandoned[i] !== 0) continue;
      const inSuburb = suburb !== null && suburb[i] === 1;
      if (inSuburb) {
        if (zone[i] === ZONE_C && dev[i] >= 1) continue;                            // a corner shop stays one
        if (zone[i] === ZONE_R && dev[i] === HOUSE_LEVEL && house[i] !== 0) continue; // a nicer house already
        // An apartment block standing in a suburb comes down to a nicer house (a merged lot never does).
        if (zone[i] === ZONE_R && dev[i] === HOUSE_LEVEL + 1 && world.layers.lot[i] === 0) {
          if (stepDown > 0 && world.rng() < stepDown) {
            dev[i] = HOUSE_LEVEL; house[i] = 1;
            const sx = i % width;
            world.grid.markDirty(sx, (i - sx) / width);
            world.events.emit('tileDeclined', { tx: sx, ty: (i - sx) / width, zone: ZONE_R, level: HOUSE_LEVEL, reason: 'suburb' });
          }
          continue;
        }
      }
      if (dev[i] >= BALANCE.growth.maxLevel) continue;
      
      // Basic requirements for any growth (level 0 -> 1)
      if (power[i] === 0) continue;
      if (water[i] === 0) continue;

      // Resource shortage penalties (soft caps)
      let shortagePenalty = 1.0;
      if (!hasPowerSurplus && dev[i] > 0)  shortagePenalty *= 0.1; // brownout
      if (!hasWaterSurplus && dev[i] > 0)  shortagePenalty *= 0.1; // drought
      if (!hasSewageSurplus && dev[i] >= 2) shortagePenalty *= 0.1; // sewage overload

      // Service/Education/Healthcare requirements
      if (dev[i] >= 2 && sewage[i] === 0) continue;    // no sewage: cap at level 2
      if (dev[i] >= 2 && services[i] === 0) continue;   // no service coverage: cap at level 2
      if (zone[i] === ZONE_R && dev[i] >= 2 && education[i] < BALANCE.education.growthThreshold) continue; // education too low
      if (zone[i] === ZONE_R && world.layers.sickness[i] > BALANCE.healthcare.growthThreshold) continue; // too sick to attract residents
      
      // R and C zones don't grow in heavily polluted or high-crime areas.
      if (zone[i] !== ZONE_I && pollution[i] > BALANCE.pollution.growthThreshold) continue;
      if (zone[i] !== ZONE_I && crime[i] > BALANCE.crime.growthThreshold) continue;
      // Road access: direct adjacency check (1-tile radius).
      // Highways do NOT provide access for growth.
      // Also track max nearby road congestion for the growth penalty.
      const x = i % width, y = (i - x) / width;
      let hasRoad = false;
      let maxCongestion = 0;
      const neighbors = [[-1, 0], [1, 0], [0, -1], [0, 1]] as const;
      for (const [dx, dy] of neighbors) {
        const nx = x + dx, ny = y + dy;
        if (world.grid.inBounds(nx, ny)) {
          const ni = ny * width + nx;
          const rc = roadClass[ni];
          if (isAccessRoad(rc)) {
            hasRoad = true;
            if (congestion[ni] > maxCongestion) maxCongestion = congestion[ni];
          }
        }
      }
      if (!hasRoad) continue;
      const demandMult = zone[i] === ZONE_R ? world.stats.rDemand
                       : zone[i] === ZONE_C ? world.stats.cDemand
                       : world.stats.iDemand;
      // Congestion penalty: heavily congested roads throttle further growth.
      const congestionMult = 1 - (maxCongestion / 255) * BALANCE.transit.congestionGrowthPenalty;
      // Accessibility multiplier: zones with no road path to complementary zone
      // types grow slower. Only applied at dev >= 1 so new zones can always
      // get started without requiring pre-existing complementary zones nearby.
      let accessMult = 1.0;
      if (dev[i] > 0) {
        const a = world.layers.accessibility[i] / 255;
        accessMult = BALANCE.transit.accessFloor + (1 - BALANCE.transit.accessFloor) * a;
      }
      const ordinance = zone[i] === ZONE_I ? growthIndustry : growthAll;
      const baseP = zone[i] === ZONE_R ? (BALANCE.growth.homeProbabilityByLevel[dev[i]] ?? BALANCE.growth.probability) : BALANCE.growth.probability;
      // Homes and shops near a station with a road and riders grow faster (sim/rail.ts).
      const station = nearStation !== null && nearStation[i] === 1 && zone[i] !== ZONE_I ? BALANCE.rail.stationGrowth.mult : 1;
      // Homes growing to level 3 want leisure in reach (sim/leisureTraffic.ts); without it they grow slower.
      const leisure = zone[i] === ZONE_R ? leisureGrowthMult(world, i, dev[i] + 1) : 1;
      // Road hierarchy (sim/roadHierarchy.ts; prototype, 1 while off): homes like quiet streets, shops busy roads.
      const roadFeel = roadGrowthMult(world, i);
      if (world.rng() < baseP * demandMult * congestionMult * accessMult * shortagePenalty * ordinance * station * leisure * roadFeel) {
        if (inSuburb && zone[i] === ZONE_R && dev[i] === HOUSE_LEVEL) {
          // In a suburb the step to level 3 is a nicer house, not a taller one.
          house[i] = 1;
          world.grid.markDirty(x, y);
          world.events.emit('tileDeveloped', { tx: x, ty: y, zone: ZONE_R, level: HOUSE_LEVEL });
          continue;
        }
        dev[i]++;
        if (house[i] !== 0) house[i] = 0;   // it grew: whatever it was, it is not a nicer house now
        if (dev[i] === 1) markDeveloped(world, i);   // built up from empty: its years start now
        world.grid.markDirty(x, y);
        world.events.emit('tileDeveloped', { tx: x, ty: y, zone: zone[i], level: dev[i] });
      }
     }
    };
    return { count, run };
  }

  private _exodus(world: World): void {
    const { width } = world.grid;
    const zone = world.layers.zone, dev = world.layers.devLevel, abandoned = world.layers.abandoned;
    // Tax exodus: while the tax level is above neutral, each developed home
    // may lose one level this pass. No rolls at all while it is off.
    const exodus = taxExodusChance(feltTax(world));   // the felt tax: the quarter's mean (sim/tax.ts)
    if (exodus > 0) {
      const { zoned, zonedCount } = world.index;
      for (let q = 0; q < zonedCount; q++) {
        const i = zoned[q];
        if (zone[i] !== ZONE_R || dev[i] === 0 || abandoned[i] !== 0) continue;
        if (world.rng() >= exodus) continue;
        if (world.layers.lot[i] !== 0) continue;        // a merged 2×2 lot never drops a level: it declines as one building (sim/lots.ts)
        dev[i]--;
        if (world.house[i] !== 0) world.house[i] = 0;
        const x = i % width;
        world.grid.markDirty(x, (i - x) / width);
        world.events.emit('tileDeclined', { tx: x, ty: (i - x) / width, zone: ZONE_R, level: dev[i], reason: 'tax' });
      }
    }
  }
}
