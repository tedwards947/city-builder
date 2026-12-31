// Pollution diffusion system.
// Industry zones and power plants emit pollution each tick; beside a freeway
// its noise holds pollution at a floor (sim/freewayNuisance.ts).
// Pollution decays over time and diffuses to neighbouring tiles,
// reaching a steady state that reflects the city's industrial footprint.
// The pollution layer feeds back into ZoneGrowthSystem —
// R and C zones above the threshold cannot grow.
//
// Works on the rectangle where pollution can be non-zero this tick — where it
// already is, plus the built-up area (the sources), plus one tile for the
// diffusion step — rather than the whole map. Everything outside is 0 and
// stays 0, so the result is the same as a whole-map pass.

import { levelWeight } from '../lots';
import { World } from '../World';
import { runSteps, type Steps } from '../Scheduler';
import { ZONE_I, BUILDING_POWER_PLANT, BUILDING_LARGE_POWER_PLANT, isSeaportKind, TERRAIN_WATER, VEG_NONE } from '../constants';
import { BALANCE } from '../../data/balance';
import { ordinanceModifier } from '../ordinances';
import { FieldBounds, unionRect, growRect } from '../FieldBounds';
import { freewayNuisanceIfAny } from '../freewayNuisance';

/** Rows of a pass between two pauses of steps(). */
const ROWS = 64;

export class PollutionSystem {
  // Reuse buffers to avoid per-tick GC pressure.
  private diffBuf: Float32Array = new Float32Array(0);
  private prevPol: Uint8Array = new Uint8Array(0);
  private next: Uint8Array = new Uint8Array(0);
  // Where pollution is non-zero.
  private readonly live = new FieldBounds();

  update(world: World): void { runSteps(this.steps(world)); }

  /** update() in steps (System.steps): each pass pauses every ROWS rows. Same order, same numbers. */
  *steps(world: World): Steps {
    const { width, height } = world.grid;
    const n = width * height;
    const pol = world.layers.pollution;
    const zone = world.layers.zone;
    const dev      = world.layers.devLevel;
    const building = world.layers.building;
    const veg      = world.layers.vegetation;

    const { decayRate, diffusionRate, vegDecayMult } = BALANCE.pollution;
    // Ordinances scale what the sources put out: all of them (Fast-Track
    // Permits) and industry on top of that (Clean Air Act).
    const all = ordinanceModifier(world, 'pollution');
    const industryOutput = BALANCE.pollution.industryOutput * all * ordinanceModifier(world, 'industrialPollution');
    const powerPlantOutput = BALANCE.pollution.powerPlantOutput * all;
    // A large power plant smokes from every one of its tiles.
    const largePowerPlantOutput = BALANCE.pollution.largePowerPlantOutput * all;
    // A seaport's yard smokes too (its docks, over the water, do not).
    const seaportOutput = BALANCE.pollution.seaportOutput * all;
    const terrain = world.layers.terrain;
    // Freeway noise (sim/freewayNuisance.ts): a floor on pollution beside a freeway, × its weight.
    const noise = freewayNuisanceIfAny(world);
    const noiseOutput = noise ? BALANCE.freeway.nuisance.pollution * all / 255 : 0;

    if (this.prevPol.length !== n) this.prevPol = new Uint8Array(n);
    if (this.diffBuf.length !== n) this.diffBuf = new Float32Array(n);
    if (this.next.length !== n) this.next = new Uint8Array(n);
    this.live.scan(pol, width, 0);

    // `src`: where pollution can be non-zero once sources are added.
    // `work`: that plus the one tile diffusion can carry it.
    const src = unionRect(this.live.rect(), world.index.area(world));
    if (src.x1 < src.x0) return; // nothing built, nothing polluted
    const work = growRect(src, width, height, 1);
    const diffBuf = this.diffBuf;
    const prevPol = this.prevPol;
    // The pass pauses part-way (steps), and a frame may be drawn in a pause: the half-done values (decayed, not yet
    // spread) are kept here, and `pol` gets only finished ones, in the last loop.
    const next = this.next;

    // Snapshot current values so we can do targeted dirty marking later.
    for (let y = work.y0; y <= work.y1; y++) {
      const a = y * width + work.x0, b = y * width + work.x1 + 1;
      prevPol.set(pol.subarray(a, b), a);
      next.set(pol.subarray(a, b), a);
      diffBuf.fill(0, a, b);
    }

    for (let y = src.y0; y <= src.y1; y++) {
      if (y > src.y0 && (y - src.y0) % ROWS === 0) yield;
      for (let i = y * width + src.x0, rowEnd = y * width + src.x1; i <= rowEnd; i++) {
        // 1. Decay — multiply by decayRate (faster where there are trees).
        let rate = decayRate;
        if (veg[i] !== VEG_NONE) rate *= vegDecayMult;
        let p = Math.floor(pol[i] * rate);

        // 2. Add sources.
        if (zone[i] === ZONE_I && dev[i] > 0) p = Math.min(255, Math.round(p + levelWeight(dev[i]) * industryOutput));
        if (building[i] === BUILDING_POWER_PLANT) p = Math.min(255, Math.round(p + powerPlantOutput));
        else if (building[i] === BUILDING_LARGE_POWER_PLANT) p = Math.min(255, Math.round(p + largePowerPlantOutput));
        else if (seaportOutput !== 0 && isSeaportKind(building[i]) && terrain[i] !== TERRAIN_WATER) p = Math.min(255, Math.round(p + seaportOutput));
        if (noiseOutput > 0 && noise![i] !== 0) p = Math.max(p, Math.min(255, Math.round(noise![i] * noiseOutput)));
        next[i] = p;
      }
    }

    // 3. Conserving diffusion (Laplacian step).
    //    Each tile transfers diffusionRate × its value to each neighbour,
    //    and subtracts the same amount — so total pollution only decreases via decay.
    yield;
    for (let y = src.y0; y <= src.y1; y++) {
      if (y > src.y0 && (y - src.y0) % ROWS === 0) yield;
      for (let x = src.x0; x <= src.x1; x++) {
        const i = y * width + x;
        if (next[i] === 0) continue;
        const spread = next[i] * diffusionRate;
        let neighbours = 0;
        if (x > 0)          { diffBuf[i - 1]    += spread; neighbours++; }
        if (x < width - 1)  { diffBuf[i + 1]    += spread; neighbours++; }
        if (y > 0)          { diffBuf[i - width] += spread; neighbours++; }
        if (y < height - 1) { diffBuf[i + width] += spread; neighbours++; }
        diffBuf[i] -= spread * neighbours; // subtract what was given away
      }
    }

    yield;
    for (let y = work.y0; y <= work.y1; y++) {
      if (y > work.y0 && (y - work.y0) % ROWS === 0) yield;
      for (let x = work.x0; x <= work.x1; x++) {
        const i = y * width + x;
        pol[i] = Math.min(255, Math.max(0, next[i] + Math.round(diffBuf[i])));
        // Only mark chunks that actually changed rather than forcing a full redraw.
        if (pol[i] !== prevPol[i]) world.grid.markDirty(x, y);
      }
    }

  }
}
