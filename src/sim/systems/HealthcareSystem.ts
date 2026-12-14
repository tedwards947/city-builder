import type { World } from '../World';
import { ZONE_R } from '../constants';
import { BALANCE } from '../../data/balance';
import { coverOf, alertsQuiet } from '../regionalCover';

/**
 * HealthcareSystem manages citizen sickness and death events for residential zones.
 *
 * Sickness model:
 *   - R zones without hospital coverage accumulate sickness over time.
 *   - R zones with hospital coverage recover.
 *   - High sickness → death events (visual indicator only; does not reduce devLevel).
 *   - Death events set a recentDeath timer that counts down each tick.
 *
 * The "75-year natural lifespan" flavour is preserved by the base death chance being
 * effectively zero at sickness=0 — citizens die naturally at a negligible background rate
 * when fully healthy, but sicken and die noticeably faster without healthcare.
 */
export class HealthcareSystem {
  private _lastCrisisAlertTick = -Infinity;

  update(world: World): void {
    const { width } = world.grid;
    const zone = world.layers.zone;
    const dev = world.layers.devLevel;
    const hospital = world.layers.hospital;
    const sickness = world.layers.sickness;
    const recentDeath = world.layers.recentDeath;
    const abandoned = world.layers.abandoned;
    const b = BALANCE.healthcare;
    // A small town is covered by the region's hospital (sim/regionalCover.ts): 0 with no cover.
    const cover = coverOf(world);
    const sicken = b.sicknessProbability * (1 - cover), ease = 1 - b.recoveryProbability * cover;

    const area = world.index.area(world);
    for (let y = area.y0; y <= area.y1; y++) {
    for (let i = y * width + area.x0, rowEnd = y * width + area.x1; i <= rowEnd; i++) {
      // Tick down the recentDeath visual timer on all tiles.
      if (recentDeath[i] > 0) {
        recentDeath[i]--;
      }

      // Sickness only applies to developed, non-abandoned residential zones.
      if (zone[i] !== ZONE_R || dev[i] === 0 || abandoned[i] !== 0) {
        sickness[i] = 0;
        continue;
      }

      if (hospital[i] === 1) {
        // Hospital coverage: each tick has a chance to reduce sickness by 1.
        if (sickness[i] > 0 && world.rng() < b.recoveryProbability) {
          sickness[i]--;
        }
      } else {
        // No hospital coverage: each tick has a chance to increase sickness by 1. Under regional cover the chance
        // is smaller, and there is a chance it eases by 1 instead (one roll either way, as with no cover).
        const roll = sickness[i] < 255 || (cover > 0 && sickness[i] > 0) ? world.rng() : 1;
        if (roll < sicken) { if (sickness[i] < 255) sickness[i]++; }
        else if (cover > 0 && roll >= ease && sickness[i] > 0) sickness[i]--;
      }

      // Roll for a death event — chance scales with sickness level.
      const deathChance = b.baseDeathChance + (sickness[i] / 255) * b.deathChanceMax;
      if (world.rng() < deathChance) {
        recentDeath[i] = b.deathVisualDuration;
        world.events.emit('deathEvent', { tx: i % width, ty: (i / width) | 0 });
      }
    }
    }

    // Emit healthcareCrisis when city-wide average sickness exceeds threshold (with cooldown).
    const cooldown = world.tick - this._lastCrisisAlertTick >= b.crisisCooldownTicks;
    if (cooldown && !alertsQuiet(world)) {
      let sicknessSum = 0;
      let sicknessCount = 0;
      let affectedTiles = 0;
      // The sickest home (first on a tie), so the toast can show where. A crisis needs an
      // average above the threshold, so some home was counted and worst is never -1 then.
      let worst = -1;
      const { zoned, zonedCount } = world.index;
      for (let k = 0; k < zonedCount; k++) {
        const i = zoned[k];
        if (zone[i] === ZONE_R && dev[i] > 0 && abandoned[i] === 0) {
          sicknessSum += sickness[i];
          sicknessCount++;
          if (sickness[i] > b.crisisThreshold) affectedTiles++;
          if (worst < 0 || sickness[i] > sickness[worst]) worst = i;
        }
      }
      const avgSickness = sicknessCount > 0 ? sicknessSum / sicknessCount : 0;
      if (avgSickness > b.crisisThreshold) {
        world.events.emit('healthcareCrisis', { avgSickness, threshold: b.crisisThreshold, affectedTiles, tx: worst % world.grid.width, ty: Math.floor(worst / world.grid.width) });
        this._lastCrisisAlertTick = world.tick;
      }
    }
  }
}
