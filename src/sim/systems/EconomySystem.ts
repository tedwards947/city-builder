import { ownedMask } from '../annex';
import { landmarkTax, landmarkResidents } from '../landmarkCapacity';
import { levelWeight } from '../lots';
import { trackMaintenance, railFareIncome } from '../rail';
import { freewayMaintenance } from '../freeway';
import { World } from '../World';
import { runSteps, type Steps } from '../Scheduler';
import { ZONE_NONE, ZONE_R, ZONE_C, ZONE_I, ROAD_NONE } from '../constants';
import { BALANCE } from '../../data/balance';
import { isServiceKind } from '../serviceValue';
import { ordinanceModifier, ordinanceMoneyPerTick } from '../ordinances';
import { updateDebt, type DebtWarnings } from '../debt';
import { taxIncomeMult, noteIncomeBeforeTaxLevel, sampleTax } from '../tax';
import { goodsIncomeMult } from '../goods';
import { exportIncome } from '../seaport';
import { connectionExportIncome, visitorSpendingIncome } from '../connectionTraffic';
import { buildingTripIncome } from '../buildingTraffic';
import { leisureTicketIncome } from '../leisureTraffic';
import { eventTicketIncome, collectEventRailIncome } from '../eventDays';
import { bigEventSpendingMult, bigEventShopMult, noteEventShopTax } from '../bigEvents';
import { cruiseShopTiles } from '../cruise';
import { headcountCost } from '../runningCost';
import { farmIncome } from '../farmland';
import { sprawlMult, noteRoadUpkeep } from '../sprawl';

/** Zoned tiles between two pauses of steps(). */
const TILES_A_STEP = 8192;

export class EconomySystem {
  private _inDebt = false;
  private _lastWarnTick = -Infinity;
  private _debtWarned: DebtWarnings = { half: false, limit: false };

  update(world: World): void { runSteps(this.steps(world)); }

  /** update() in steps (System.steps): pauses between its sums, which are added in the same order. */
  *steps(world: World): Steps {
    if (world.tick % BALANCE.ticksPerDay === 0) sampleTax(world);   // the felt tax's daily sample
    const zone = world.layers.zone;
    const dev = world.layers.devLevel;
    const lv = world.layers.landValue;
    const roadClass = world.layers.roadClass;
    const abandoned = world.layers.abandoned;
    const { taxRates } = world.budget;
    // Ordinances (Curfew, Business Incentives) scale tax income from shops and industry.
    // Shops short of goods earn less (sim/goods.ts; no effect while its penalty is 0).
    const shopBase = ordinanceModifier(world, 'commercialIncome') * goodsIncomeMult(world);
    // A lasting event bonus (sim/bigEvents.ts: the marathon's best medal) scales it too, on top: exactly ×1 with none.
    const eventShops = bigEventShopMult(world);
    const shopIncome = eventShops !== 1 ? shopBase * eventShops : shopBase;
    let shopTax = 0;
    // The car cruise's bonus (sim/cruise.ts): shops along its loop, for a while after it. Null with none: nothing changes.
    const cruiseShops = cruiseShopTiles(world), cruiseMult = 1 + BALANCE.cruise.shopBonus;
    let cruiseExtra = 0;
    const industryIncome = ordinanceModifier(world, 'industrialIncome');
    // Homes and shops: lvMult = floor + (1 − floor) × lv/128 (floor 0 = plain lv/128, shipped).
    const lvFloor = BALANCE.tax.landValueFloor;
    const serviceMult = BALANCE.maintenance.serviceMult;
    let income = 0;
    let population = 0;
    let roadMaintenance = 0;
    const { zoned, zonedCount, roads, roadCount, frontageCount } = world.index;
    for (let k = 0; k < zonedCount; k++) {
      if (k > 0 && k % TILES_A_STEP === 0) yield;
      const i = zoned[k];
      if (zone[i] !== ZONE_NONE && dev[i] > 0) {
        // Abandoned tiles have no residents and generate no income.
        if (abandoned[i] !== 0) continue;
        if (zone[i] === ZONE_R) {
          population += BALANCE.growth.popPerLevel[dev[i]] ?? 0;
        }
        const baseRate = zone[i] === ZONE_R ? taxRates.R
                       : zone[i] === ZONE_C ? taxRates.C
                       : taxRates.I;
        // Land value multiplies income: lv 128 = neutral, 0 = half, 255 = ~2×
        // Industry uses a fixed multiplier (see BALANCE.tax.industryLandValueMult).
        const lvMult = zone[i] === ZONE_I ? BALANCE.tax.industryLandValueMult : lvFloor + (1 - lvFloor) * (lv[i] / 128);
        // Education multiplies income for R zones: 0 = 1x, 255 = taxMultiplier
        let eduMult = 1.0;
        if (zone[i] === ZONE_R) {
          const edu = world.layers.education[i];
          eduMult = 1.0 + (edu / 255) * (BALANCE.education.taxMultiplier - 1.0);
        }
        // Sickness reduces income for R zones: 0 = no penalty, 255 = taxPenalty reduction
        let sickMult = 1.0;
        if (zone[i] === ZONE_R) {
          const sick = world.layers.sickness[i];
          sickMult = 1.0 - (sick / 255) * BALANCE.healthcare.taxPenalty;
        }
        const ordinance = zone[i] === ZONE_C ? shopIncome : zone[i] === ZONE_I ? industryIncome : 1;
        let tax = levelWeight(dev[i]) * baseRate * lvMult * eduMult * sickMult * ordinance;
        if (cruiseShops !== null && cruiseShops[i] !== 0 && zone[i] === ZONE_C) { cruiseExtra += tax * (cruiseMult - 1); tax *= cruiseMult; }
        income += tax;
        if (zone[i] === ZONE_C) shopTax += tax;
      }
    }
    yield;
    // Landmarks (sim/landmarkCapacity.ts): their residents, and tax on their homes, jobs and shops. Nothing with none.
    const lmTax = landmarkTax(world, shopIncome, industryIncome);
    income += lmTax;
    // The event's part of shop tax (before the tax level), for the money breakdown's own line.
    noteEventShopTax(world, (eventShops !== 1 ? (shopTax - cruiseExtra) * (1 - 1 / eventShops) + (lmTax - landmarkTax(world, shopBase, industryIncome)) : 0) + cruiseExtra);
    population += landmarkResidents(world);
    // The city's tax level scales all tax income (exactly 1 at the neutral level).
    const taxBase = income;
    income *= taxIncomeMult(world.budget.taxLevel);
    // What is not tax is never scaled by it: what the seaports earn from exports (trade), what
    // buildings earn per trip they take (an airport's passengers), tickets at the attractions
    // (sim/leisureTraffic.ts) and at the stadium on an event day (sim/eventDays.ts), and the fares
    // riders pay at the stations, and what shoppers from outside spend (sim/connectionTraffic.ts).
    // (Added one at a time, in this order, so the total stays bit for bit what it was.)
    const taxed = income;
    yield;
    income += exportIncome(world);
    yield;
    income += connectionExportIncome(world);   // trucks leaving by a highway to the region: 0 with none joined
    income += buildingTripIncome(world);
    yield;
    income += leisureTicketIncome(world);
    yield;
    income += eventTicketIncome(world);
    income += collectEventRailIncome(world);     // the game-day fare of fans who walk in from a station by the stadium
    income += railFareIncome(world);
    yield;
    income += visitorSpendingIncome(world) * bigEventSpendingMult(world);    // shoppers from outside: 0 with no open point (× exactly 1 with no big event payoff)
    yield;
    const farms = farmIncome(world);               // the fields of farmsteads with a road (sim/farmland.ts)
    if (farms > 0) income += farms;                // only in a city that has some: the sums of any other are untouched
    noteIncomeBeforeTaxLevel(world, taxBase, income - taxed);
    yield;
    // A road on land the city does not own (the highway laid for it from the edge: sim/annex.ts) costs it nothing.
    const mine = ownedMask(world);
    for (let k = 0; k < roadCount; k++) {
      const i = roads[k];
      if (roadClass[i] !== ROAD_NONE && (mine === null || mine[i] === 1)) {
        roadMaintenance += BALANCE.roadClasses[roadClass[i]]?.maintenance ?? 0;
      }
    }
    // Sprawl (sim/sprawl.ts): more road per resident than the target costs more a tile. Exactly ×1 for a small or dense city.
    const sprawl = sprawlMult(frontageCount, population);
    if (sprawl !== 1) { noteRoadUpkeep(world, sprawl, roadMaintenance * (sprawl - 1)); roadMaintenance *= sprawl; }
    else noteRoadUpkeep(world, 1, 0);
    yield;
    roadMaintenance += trackMaintenance(world);   // rail track is kept up with the roads
    roadMaintenance += freewayMaintenance(world); // and so are freeways (0 with none)
    // Service buildings (police, fire, school, hospital, park) scale by maintenance.serviceMult.
    const buildingMaintenance = world.buildings.reduce(
      (sum, b) => sum + (BALANCE.buildings[b.kind]?.maintenance ?? 0) * (isServiceKind(b.kind) ? serviceMult : 1), 0);
    yield;
    // Plus what serving the residents costs: per resident covered, per unit of utility supplied.
    const headcount = headcountCost(world).total;
    yield;
    const expenses = roadMaintenance + buildingMaintenance + headcount + ordinanceMoneyPerTick(world);
    world.budget.money += income - expenses;
    world.budget.income = income;
    world.budget.expenses = expenses;
    world.stats.population = population;

    // The debt limit, its warnings and countdown, and game over.
    updateDebt(world, this._debtWarned);

    // Budget alerts: once on entering / leaving debt, throttled while heading there.
    const money = world.budget.money;
    if (money < 0) {
      if (!this._inDebt) {
        this._inDebt = true;
        world.events.emit('debtEntered', { money });
      }
      return;
    }
    if (this._inDebt) {
      this._inDebt = false;
      world.events.emit('debtCleared', { money });
    }
    const net = income - expenses;
    if (net < 0) {
      const daysLeft = money / -net / BALANCE.ticksPerDay;
      if (daysLeft < BALANCE.budget.lowFundsWarningDays &&
          world.tick - this._lastWarnTick >= BALANCE.budget.warningCooldownTicks) {
        this._lastWarnTick = world.tick;
        world.events.emit('budgetWarning', { money, daysLeft });
      }
    }
  }
}
