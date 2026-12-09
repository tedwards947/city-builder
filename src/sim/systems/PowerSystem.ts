// Power propagation.
// Plants energize adjacent road tiles. Power flows along connected roads
// (same road network component). Power then radiates one tile off any
// powered road — so zones adjacent to a powered road receive power.
// The work is in utilityCoverage.ts, shared with water and sewage.

import { World } from '../World';
import { BUILDING_POWER_PLANT, BUILDING_LARGE_POWER_PLANT } from '../constants';
import { BALANCE } from '../../data/balance';
import { capstoneOutputs } from '../capstones';
import { spreadUtility, utilityDemand } from './utilityCoverage';
import { heatDemandMult } from '../heatwave';
import { stormPowerLoss } from '../storm';

export class PowerSystem {
  private _inShortage = false;

  update(world: World): void {
    let totalSupply = spreadUtility(
      world, world.layers.power,
      { [BUILDING_POWER_PLANT]: BALANCE.power.plantOutput, [BUILDING_LARGE_POWER_PLANT]: BALANCE.power.largePlantOutput, ...capstoneOutputs('power') },
      0, BALANCE.power.propagationRange,
    );
    // Demand from developed zones (abandoned tiles consume nothing).
    // A heatwave raises it (sim/heatwave.ts): applied to the total here, after utilityDemand's cache, so one
    // starting or ending needs no rebuild. Exactly 1 otherwise.
    const heat = heatDemandMult(world);
    const baseDemand = utilityDemand(world, 1, BALANCE.power.perDevLevel);
    const totalDemand = heat === 1 ? baseDemand : Math.round(baseDemand * heat);
    // The plant a storm's wind knocked out supplies nothing (sim/storm.ts): taken off the total, 0 otherwise.
    const stormLoss = stormPowerLoss(world);
    if (stormLoss > 0) totalSupply = Math.max(0, totalSupply - stormLoss);
    world.stats.powerSupply = totalSupply;
    world.stats.powerDemand = totalDemand;

    const shortage = totalDemand > totalSupply;
    if (shortage && !this._inShortage) {
      world.events.emit('powerShortage', { supply: totalSupply, demand: totalDemand, deficit: totalDemand - totalSupply });
    } else if (!shortage && this._inShortage) {
      world.events.emit('powerRestored', { supply: totalSupply, demand: totalDemand });
    }
    this._inShortage = shortage;
  }
}
