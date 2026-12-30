// The county fair (sim/countyFair.ts on sim/bigEvents.ts): its price grows with the city, the fairground is a
// 6×6 park with its targets, and a whole fair runs in a small town: three days, a medal, the rewards.

import { describe, it, expect, beforeEach, afterEach } from 'vitest';
import type { World } from '../sim/World';
import { TransitSystem } from '../sim/systems/TransitSystem';
import { BUILDING_FAIRGROUND, BUILDING_PARK, ROAD_STREET, ROAD_AVENUE, ROAD_NONE, ROAD_HIGHWAY, ZONE_R } from '../sim/constants';
import { BALANCE } from '../data/balance';
import { COUNTY_FAIR, FAIR_DEF, fairSiteOpen, fairSeats } from '../sim/countyFair';
import { serialize, deserialize } from '../persistence/Serializer';
import { registerBigEvent, bidBigEvent, bidBlocker, startBigEvent, tickBigEvents, bigEventTargets, readyToStart, bigSessionOn, visitorsIn, bigEventLift, sessionMedal, cleanLoadedBigEvent, sessionSize, sessionSeats } from '../sim/bigEvents';
import { BulldozeCommand } from '../commands/BulldozeCommand';
import { BuildRoadCommand } from '../commands/BuildRoadCommand';
import { PlaceBuildingCommand } from '../commands/PlaceBuildingCommand';
import { CommandHistory } from '../commands/CommandHistory';
import { footprintTiles } from '../sim/buildingShapes';
import { countsAsPark } from '../sim/leisure';
import { jamLine } from '../ui/jamInfo';
import { fairStats } from '../ui/fairStats';
import { tileInfoHtml } from '../ui/TileInfoPanel';
import { landWorld } from './pcTestWorld';
import { expectUndoRefusedExactly, expectLikeTwin } from './heldUndoHelper';
import { BUILDING_FREEWAY_CLOVERLEAF } from '../sim/constants';
import { LINK_S, LINK_W } from '../sim/rail';
import { pcCap } from '../sim/politics';
import { NetworkSystem } from '../sim/systems/NetworkSystem';

/** The road networks, as NetworkSystem works them out each tick in the game (the 'road' target reads them). */
const nets = () => { w.roadNetDirty = true; new NetworkSystem().update(w); };

const LE = BALANCE.leisure as unknown as { gateways: Record<number, number> };
const shippedGateways = { ...LE.gateways };
let w: World;
let transit: TransitSystem;

/** A street along y = 30, `n` level-3 homes south of it, a city of `pop` (the fair's minimum by default). */
function town(n: number, pop = COUNTY_FAIR.minPopulation): void {
  w = landWorld(96);
  for (let x = 2; x <= 93; x++) w.setRoad(x, 30, ROAD_STREET);
  for (let k = 0; k < n; k++) { const i = w.grid.idx(10 + k, 31); w.layers.zone[i] = ZONE_R; w.layers.devLevel[i] = 3; }
  w.stats.population = pop;
  w.budget.money = 1_000_000;
  w.budget.politicalCapital = 1000;
  w.tick = 80;
  transit = new TransitSystem();
}
function run(n: number): void { for (let k = 0; k < n; k++) { w.tick++; transit.update(w); tickBigEvents(w); } }

beforeEach(() => { registerBigEvent(FAIR_DEF); LE.gateways = {}; });
afterEach(() => { LE.gateways = { ...shippedGateways }; });

describe('county fair', () => {
  it('unlocks at 20k; costs $25k or $1.50 a resident, whichever is more, and 10% of the PC cap', () => {
    town(10, 19_999);
    expect(bidBlocker(w, 'fair')).toBe('population');
    w.stats.population = 20_000;
    expect(FAIR_DEF.bidMoney(w)).toBe(30_000);
    w.stats.population = 50_000;
    expect(FAIR_DEF.bidMoney(w)).toBe(75_000);
    w.stats.population = 10_000;
    expect(FAIR_DEF.bidMoney(w)).toBe(25_000);
    w.stats.population = 20_000;
    const pc = w.budget.politicalCapital;
    expect(bidBigEvent(w, 'fair')).toBe(true);
    expect(pc - w.budget.politicalCapital).toBe(Math.round(0.1 * pcCap(w)));
  });

  it('the fairground is a 6×6 park, one per city; the targets are it and a road beside it', () => {
    town(10);
    expect(footprintTiles(96, 96, 40, 23, BUILDING_FAIRGROUND, 0)?.length).toBe(36);
    expect(countsAsPark(BUILDING_FAIRGROUND)).toBe(true);
    bidBigEvent(w, 'fair');
    expect(bigEventTargets(w)!.map((x) => x.done)).toEqual([false, false]);
    expect(w.placeBuilding(40, 10, BUILDING_FAIRGROUND)).toBe(true);     // away from the street
    nets();
    expect(bigEventTargets(w)!.map((x) => x.done)).toEqual([true, false]);
    expect(readyToStart(w)).toBe(false);
    expect(w.placeBuilding(60, 10, BUILDING_FAIRGROUND)).toBe(false);    // one per city
  });

  it('Inspect on a jammed street names the fairground and its visitors, not the stadium and its fans', () => {
    town(80);                                                             // more than one street carries
    expect(w.placeBuilding(40, 24, BUILDING_FAIRGROUND)).toBe(true);
    nets();
    bidBigEvent(w, 'fair');
    expect(startBigEvent(w)).toBe(true);
    let line: string | null = null;
    for (let k = 0; k < 200 && !line?.includes('fair'); k++) { run(1); line = jamLine(w, 38, 30); }
    expect(line).toContain('fairgoers');
    expect(line).toContain('the fairground');
    expect(line).not.toMatch(/fans|stadium/);
  });

  it('the fairground tells the fair\'s numbers, on its pin and in Inspect, without the quest log', () => {
    town(3);
    expect(w.placeBuilding(40, 24, BUILDING_FAIRGROUND)).toBe(true);
    nets();
    expect(fairStats(w)).toBeNull();                                      // a park between fairs: no pin
    bidBigEvent(w, 'fair');
    expect(fairStats(w)!.head).toBe('30 days to open it');
    expect(startBigEvent(w)).toBe(true);
    run(COUNTY_FAIR.dayTicks >> 1);
    const s = fairStats(w)!;
    expect(s.head).toMatch(/^Fair day 1 of 3 · \d+ s left$/);
    expect(s.visitors).toMatch(new RegExp(`^\\d+ of ${FAIR_DEF.seats(w)} visitors in$`));              // day 1's places
    expect(s.progress).toBeGreaterThan(0.4);
    expect(s.track).toEqual({ text: 'On track for gold', medal: 'gold' });
    expect(s.gauges!.map((g) => g.medal)).toEqual(['gold', 'gold', 'gold']);
    expect(s.gauges!.every((g) => g.at >= 2 / 3 && g.at <= 1)).toBe(true);
    expect(s.days).toEqual([null, null, null]);
    const tal = w.bigEvent!.tallies[0], jam = tal.jamSum;
    tal.jamSum = 0.3 * tal.judged;                                        // jams alone take it to silver, and their gauge says so
    expect(fairStats(w)!.track!.medal).toBe('silver');
    expect(fairStats(w)!.gauges!.map((g) => g.medal)).toEqual(['gold', 'gold', 'silver']);
    expect(fairStats(w)!.gauges![2].at).toBeCloseTo(0.5);
    tal.jamSum = jam;
    expect(tileInfoHtml(w, 41, 25, false, false)).toContain(s.visitors!);
    for (let k = 0; k < COUNTY_FAIR.dayTicks && bigSessionOn(w); k++) run(1);
    run(1);
    expect(fairStats(w)!.head).toContain('Day 2 opens in');
    expect(fairStats(w)!.medals!.won).toHaveLength(1);
    expect(fairStats(w)!.days).toEqual(['gold', null, null]);
    expect(fairStats(w)!.track!.text).toBe('Day 1: gold');
    expect(fairStats(w)!.gauges).toHaveLength(3);                         // the day just over: what to fix
    expect(tileInfoHtml(w, 41, 25, false, false)).toContain('medal-word');
    expect(fairStats(w)!.progress).toBeUndefined();
  });

  it('a whole fair in a quiet town: three days with breaks, then gold and its rewards', () => {
    town(3);                                                              // a crowd one street carries, day 3 (2×) too
    expect(w.placeBuilding(40, 24, BUILDING_FAIRGROUND)).toBe(true);     // its south edge on the street
    nets();
    bidBigEvent(w, 'fair');
    expect(readyToStart(w)).toBe(true);
    expect(startBigEvent(w)).toBe(true);
    let on = 0, seen = 0;
    const total = COUNTY_FAIR.days * COUNTY_FAIR.dayTicks + (COUNTY_FAIR.days - 1) * COUNTY_FAIR.breakTicks;
    for (let k = 0; k < total + 2; k++) { run(1); if (bigSessionOn(w)) { on++; seen = Math.max(seen, visitorsIn(w)); } }
    expect(on).toBe(COUNTY_FAIR.days * COUNTY_FAIR.dayTicks);
    expect(seen).toBeGreaterThan(0);
    expect(w.bigEvent!.phase).toBe('done');
    expect(w.bigEvent!.medal).toBe('gold');
    expect(w.bigEvent!.pcReward).toBeCloseTo(0.3 * pcCap(w), 0);
    // Each day bigger than the last (the owner, 2026-12-25: "i mostly just watched"), gently (2026-12-29: "its way too
    // intense"): 1×, 1.25×, 1.5× the first day's places.
    const seats = w.bigEvent!.tallies.map((t) => t.seats);
    expect(seats[1] / seats[0]).toBeCloseTo(1.25, 1);
    expect(seats[2] / seats[0]).toBeCloseTo(1.5, 1);
    expect(seats[0]).toBe(FAIR_DEF.seats(w));
  });

  it('day 1 is in proportion to the city up to 50k (about 200 at 40k, 100 at 20k), then grows slowly: about 430 at 184k', () => {
    town(1);
    const at = (pop: number) => { w.stats.population = pop; return FAIR_DEF.seats(w); };
    expect(at(40_000)).toBeGreaterThan(180); expect(at(40_000)).toBeLessThan(230);
    expect(at(20_000)).toBeGreaterThan(90); expect(at(20_000)).toBeLessThan(115);
    expect(at(1000)).toBe(COUNTY_FAIR.seatsMin);
    // Up to the knee as rule 1; past it (pop / knee)^power.
    for (const p of [20_000, 40_000, 50_000]) expect(at(p)).toBe(fairSeats(p, 1));
    expect(at(184_000)).toBeGreaterThan(400); expect(at(184_000)).toBeLessThan(460);   // rule 1: about 935
    expect(at(184_000)).toBeLessThan(0.5 * fairSeats(184_000, 1));
    expect(at(126_000)).toBeLessThan(0.6 * fairSeats(126_000, 1));
    expect(at(400_000)).toBeGreaterThan(at(235_000));                               // still growing, slowly
    // Rule 1, for a fair bid under it: about 1,200 at 235k.
    expect(fairSeats(235_000, 1)).toBe(Math.round(COUNTY_FAIR.seatsScale * Math.pow(235_000, COUNTY_FAIR.seatsPower)));
  });

  it('a fair bid before the rule keeps the crowd it was bid with; one bid now is stamped', () => {
    town(1);
    w.stats.population = 40_000;
    const now = FAIR_DEF.seats(w);
    expect(bidBigEvent(w, 'fair')).toBe(true);
    expect(w.bigEvent!.crowdRule).toBe(2);
    expect(FAIR_DEF.seats(w)).toBe(now);
    delete w.bigEvent!.crowdRule;                                        // as in a save from before the rule
    expect(FAIR_DEF.seats(w)).toBe(fairSeats(40_000, 0));
    expect(fairSeats(40_000, 0)).toBeGreaterThan(380);                // the curve alone: about 420
    const back = deserialize(serialize(w));
    expect(back.bigEvent!.crowdRule).toBeUndefined();
    expect(FAIR_DEF.seats(back)).toBe(fairSeats(40_000, 0));
  });

  it('a fair bid under rule 1 keeps its crowd and its days (1, 1.5, 2) across a save; one bid now has rule 2\'s', () => {
    town(1);
    w.stats.population = 184_000;
    expect(bidBigEvent(w, 'fair')).toBe(true);
    expect([0, 1, 2].map((k) => sessionSize(w, FAIR_DEF, k))).toEqual([1, 1.25, 1.5]);
    w.bigEvent!.crowdRule = 1;                                           // as in a save from before rule 2
    const back = deserialize(serialize(w));
    expect(back.bigEvent!.crowdRule).toBe(1);
    expect(FAIR_DEF.seats(back)).toBe(fairSeats(184_000, 1));
    expect([0, 1, 2].map((k) => sessionSize(back, FAIR_DEF, k))).toEqual([1, 1.5, 2]);
    expect(sessionSeats(back, FAIR_DEF, 2)).toBe(Math.round(2 * fairSeats(184_000, 1)));
  });

  // Engine on the owner's 235k city: visitors came by highway, and the jam score read 0% with the highway at 13× capacity.
  it('a fairground reached by highway: the highway and an over-full gate count in the jam', () => {
    w = landWorld(96);
    for (let x = 2; x <= 93; x++) w.setRoad(x, 30, ROAD_HIGHWAY);
    for (let k = 0; k < 40; k++) { const i = w.grid.idx(10 + k, 31); w.layers.zone[i] = ZONE_R; w.layers.devLevel[i] = 3; }
    w.stats.population = 600; w.budget.money = 1e6; w.budget.politicalCapital = 1000; w.tick = 80;
    transit = new TransitSystem();
    registerBigEvent({ ...FAIR_DEF, minPopulation: 0 });
    // The homes' street runs under the fairground's lane; the fairground (x 40–45, y 20–25) is reached by a short
    // street down to the highway, so the crowd's way in is the highway, then that lane.
    for (let x = 2; x <= 93; x++) w.setRoad(x, 33, ROAD_STREET);
    for (let k = 0; k < 40; k++) { const i = w.grid.idx(10 + k, 32); w.layers.zone[i] = ZONE_R; w.layers.devLevel[i] = 3; }
    for (let y = 26; y <= 29; y++) w.setRoad(43, y, ROAD_STREET);
    for (let y = 31; y <= 32; y++) w.setRoad(60, y, ROAD_STREET);
    expect(w.placeBuilding(40, 20, BUILDING_FAIRGROUND)).toBe(true);
    nets();
    expect(bidBigEvent(w, 'fair')).toBe(true);
    expect(startBigEvent(w)).toBe(true);
    expect(w.bigEvent!.phase).toBe('running');
    run(COUNTY_FAIR.dayTicks);
    expect(w.bigEvent!.tallies[0].judged).toBeGreaterThan(0);
    expect(w.bigEvent!.tallies[0].jamSum).toBeGreaterThan(0);
  });

  it('says before the bid when the city has no open 6×6 spot by a road', () => {
    town(1);
    expect(fairSiteOpen(w)).toBe(true);
    for (let y = 0; y < 96; y++) for (let x = 0; x < 96; x++) if (w.layers.roadClass[w.grid.idx(x, y)] === 0 && (x + y) % 5 === 0) w.setRoad(x, y, ROAD_STREET);
    w.grid.edits++;
    expect(fairSiteOpen(w)).toBe(false);                                  // a street every few tiles: nowhere open 6×6
  });

  it('a crowd bigger than its one street can carry: stuck homes and jam time give bronze', () => {
    town(30, 600);                                                        // the town's own 600 residents
    registerBigEvent({ ...FAIR_DEF, minPopulation: 0 });
    expect(w.placeBuilding(40, 24, BUILDING_FAIRGROUND)).toBe(true);
    bidBigEvent(w, 'fair'); startBigEvent(w);
    run(COUNTY_FAIR.days * COUNTY_FAIR.dayTicks + (COUNTY_FAIR.days - 1) * COUNTY_FAIR.breakTicks + 2);
    expect(w.bigEvent!.tallies.every((t) => t.jamSum > 0 && t.stuckSum / t.judged / t.pop > 0.02)).toBe(true);
    expect(w.bigEvent!.medal).toBe('bronze');
  });

  // Engine's review (#1049): bulldozing the fairground or its road mid-fair used to win gold.
  it('the fairground and its gate roads are held while the fair runs; before it, the bulldozer works', () => {
    town(8);
    expect(w.placeBuilding(40, 24, BUILDING_FAIRGROUND)).toBe(true);
    nets();
    bidBigEvent(w, 'fair');
    expect(new BulldozeCommand(42, 26).execute(w)).toBe(true);           // preparing: still the player's to move
    expect(w.placeBuilding(40, 24, BUILDING_FAIRGROUND)).toBe(true);
    startBigEvent(w);
    run(10);
    const onFair = new BulldozeCommand(42, 26), onGate = new BulldozeCommand(42, 30), elsewhere = new BulldozeCommand(80, 30);
    expect(onFair.execute(w)).toBe(false);
    expect(onFair.failReason).toBe('eventOn');
    expect(onGate.execute(w)).toBe(false);                               // the street along its south edge
    expect(elsewhere.execute(w)).toBe(true);
  });

  // The hold is on every command (CommandHistory), not the bulldozer alone: a park placed on a gate road took the road.
  it('a building placed on a gate road while the fair runs is refused, and an undo that would take the road too', () => {
    town(8);
    expect(w.placeBuilding(40, 24, BUILDING_FAIRGROUND)).toBe(true);
    nets();
    const gate = w.grid.idx(42, 30), h = new CommandHistory(w);
    // The player relays that stretch of street by command before the fair.
    expect(w.clearTile(42, 30)).toBe(true);
    expect(h.run(new BuildRoadCommand(42, 30, ROAD_STREET))).toBe(true);
    bidBigEvent(w, 'fair'); startBigEvent(w);
    run(10);
    const money = w.budget.money, park = new PlaceBuildingCommand(42, 30, BUILDING_PARK);
    expect(h.run(park)).toBe(false);
    expect(park.failReason).toBe('eventOn');
    expect(w.layers.roadClass[gate]).toBe(ROAD_STREET);
    expect(w.budget.money).toBe(money);
    expect(h.undo()).toBe('eventOn');
    expect(w.layers.roadClass[gate]).toBe(ROAD_STREET);
    expect(h.canUndo).toBe(true);
    expect(h.run(new PlaceBuildingCommand(80, 40, BUILDING_PARK))).toBe(true);   // elsewhere: as ever
  });

  // CITY-ONCALL on #1177 (live in 1.1): the put-back of a refused undo could itself be refused in debt, half work in
  // a stroke, and kept the political capital charged for stranded homes.
  describe('an undo the fair refuses leaves the city exactly as it was', () => {
    /** The fair running, its gate road (42, 30) laid by `lay` as the newest step. */
    function fairOn(lay: (h: CommandHistory) => void): CommandHistory {
      town(8);
      expect(w.placeBuilding(40, 24, BUILDING_FAIRGROUND)).toBe(true);
      nets();
      const h = new CommandHistory(w);
      expect(w.clearTile(42, 30)).toBe(true);
      lay(h);
      bidBigEvent(w, 'fair'); startBigEvent(w);
      run(10);
      expect(w.bigEvent?.phase).toBe('running');
      return h;
    }
    const gateRoad = (h: CommandHistory) => { expect(h.run(new BuildRoadCommand(42, 30, ROAD_STREET))).toBe(true); };

    it('in debt, however deep', () => {
      for (const money of [-500, -10, -1, 0, 1]) {
        const h = fairOn(gateRoad);
        w.budget.money = money;
        expectUndoRefusedExactly(w, h);
        expect(w.layers.roadClass[w.grid.idx(42, 30)]).toBe(ROAD_STREET);
        // Once the fair is over the same step undoes as ever: the road goes and its price comes back.
        w.bigEvent = null;
        expect(h.undo()).toBeNull();
        expect(w.layers.roadClass[w.grid.idx(42, 30)]).toBe(ROAD_NONE);
        expect(w.budget.money).toBe(money + BALANCE.costs.road);
        expect(h.redo()).toBeNull();
        expect(w.layers.roadClass[w.grid.idx(42, 30)]).toBe(money >= 0 ? ROAD_STREET : ROAD_NONE);   // the refund pays for it again, unless the city is in debt
      }
    });

    it('an undo that changes a held road without taking it away still works', () => {
      const h = fairOn(gateRoad);
      expect(h.run(new BuildRoadCommand(42, 30, ROAD_AVENUE))).toBe(true);   // widened while the fair runs
      expect(h.undo()).toBeNull();
      expect(w.layers.roadClass[w.grid.idx(42, 30)]).toBe(ROAD_STREET);
      expect(h.canRedo).toBe(true);
    });

    it('in a stroke with another road, in debt, whichever was laid first', () => {
      for (const first of [true, false]) for (const money of [-5, -500, 1000]) {
        const h = fairOn((h) => {
          h.beginBatch();
          if (first) gateRoad(h);
          expect(h.run(new BuildRoadCommand(60, 31, ROAD_STREET))).toBe(true);
          if (!first) gateRoad(h);
          h.endBatch();
        });
        w.budget.money = money;
        expectUndoRefusedExactly(w, h);
        expect(w.layers.roadClass[w.grid.idx(42, 30)]).toBe(ROAD_STREET);
        expect(w.layers.roadClass[w.grid.idx(60, 31)]).toBe(ROAD_STREET);
      }
    });

    // The twin that never pressed undo (CITY-ONCALL on #1179): after the fair, the real undo pays out the same.
    /** Build with `lay`, press undo during the fair if `press`, end the fair, undo for real. `during` changes the city while the fair runs (both twins). */
    function after(lay: (h: CommandHistory) => void, during: () => void = () => {}): (press: boolean) => { w: World; h: CommandHistory } {
      return (press) => {
        const h = fairOn(lay);
        during();
        if (press) for (let k = 0; k < 3; k++) expect(h.undo()).toBe('eventOn');
        run(20);
        w.budget.politicalCapital += 1;   // it has regenerated a little since
        w.bigEvent = null;
        expect(h.undo()).toBeNull();
        return { w, h };
      };
    }

    it('MF1: a stroke redone with money for only one of its roads refunds one road, not two', () => {
      expectLikeTwin(after((h) => {
        h.beginBatch(); gateRoad(h); expect(h.run(new BuildRoadCommand(60, 31, ROAD_STREET))).toBe(true); h.endBatch();
        expect(h.undo()).toBeNull();
        const money = w.budget.money;
        w.budget.money = BALANCE.costs.road;   // enough for one
        expect(h.redo()).toBeNull();
        expect(w.layers.roadClass[w.grid.idx(42, 30)]).toBe(ROAD_STREET);
        expect(w.layers.roadClass[w.grid.idx(60, 31)]).toBe(ROAD_NONE);
        w.budget.money = money;
      }));
    });

    it('MF2: a home that grew beside the road is still charged for when the road is really undone', () => {
      let charged = 0;
      const grow = () => { const home = w.grid.idx(42, 31); w.layers.zone[home] = ZONE_R; w.layers.devLevel[home] = 3; w.clearTile(41, 31); w.clearTile(43, 31); };
      const out = after(gateRoad, grow);
      expectLikeTwin((press) => { const r = out(press); charged = 1001 - r.w.budget.politicalCapital; return r; });
      expect(charged).toBeGreaterThan(0);
    });

    it('MF3: a road paved over a home gives the same political capital back', () => {
      expectLikeTwin(after((h) => {
        const home = w.grid.idx(42, 30);
        w.layers.zone[home] = ZONE_R; w.layers.devLevel[home] = 2;
        gateRoad(h);
        expect(w.budget.politicalCapital).toBeLessThan(1000);   // paving it cost something
      }));
    });

    it('MF4: a cloverleaf placed with no money for its gap deck does not refund a deck', () => {
      expectLikeTwin(after((h) => {
        w.connections = []; w.politics.peakPopulation = 1_000_000;
        for (let x = 10; x <= 27; x++) { expect(w.layFreeway(x, 62, { kind: 'pair', side: LINK_S })).toBe(true); if (x > 10) expect(w.linkFreeway(w.grid.idx(x, 62), LINK_W)).toBe(true); }
        const money = w.budget.money, clover = BALANCE.buildings[BUILDING_FREEWAY_CLOVERLEAF].cost;
        w.budget.money = clover + BALANCE.costs.road + 5;   // the road and the piece, not the deck
        h.beginBatch(); gateRoad(h); expect(h.run(new PlaceBuildingCommand(30, 60, BUILDING_FREEWAY_CLOVERLEAF))).toBe(true); h.endBatch();
        expect(w.budget.money).toBe(5);
        expect(w.layers.freeway[w.grid.idx(28, 62)]).toBe(0);   // the gap stayed open
        w.budget.money = money;
      }));
    });

    it('with homes it would strand: no political capital is charged, and they are not marked cut off', () => {
      const h = fairOn(gateRoad);
      // A tall home that grew since, whose only road is the gate road.
      const home = w.grid.idx(42, 31);
      w.layers.zone[home] = ZONE_R; w.layers.devLevel[home] = 3;
      w.clearTile(41, 31); w.clearTile(43, 31);
      const pc = w.budget.politicalCapital;
      expectUndoRefusedExactly(w, h);
      expect(w.budget.politicalCapital).toBe(pc);
      expect(w.layers.devLevel[home]).toBe(3);
    });
  });

  it('a day with no judged pass, or whose venue went, is never better than bronze; no lift without a venue', () => {
    const t = { start: 0, judged: 0, wanted: 0, arrived: 0, seats: 400, stuckNow: 0, stuckSum: 0, pop: 1000, jamSum: 0, medal: null };
    expect(sessionMedal(FAIR_DEF, t)).toBe('bronze');
    expect(sessionMedal(FAIR_DEF, { ...t, judged: 10, wanted: 400, arrived: 400, lost: true })).toBe('bronze');
    expect(sessionMedal(FAIR_DEF, { ...t, judged: 10, wanted: 400, arrived: 400 })).toBe('gold');
    town(8);
    expect(w.placeBuilding(40, 24, BUILDING_FAIRGROUND)).toBe(true);
    nets();
    bidBigEvent(w, 'fair'); startBigEvent(w);
    run(20);
    // Gone some other way than the bulldozer (it is held): lifted for a moment so it can be cleared.
    w.bigEvent!.phase = 'preparing';
    expect(new BulldozeCommand(42, 26).execute(w)).toBe(true);
    w.bigEvent!.phase = 'running';
    run(COUNTY_FAIR.days * COUNTY_FAIR.dayTicks + (COUNTY_FAIR.days - 1) * COUNTY_FAIR.breakTicks + 2);
    expect(w.bigEvent!.phase).toBe('done');
    expect(w.bigEvent!.medal).toBe('bronze');
    expect(bigEventLift(w)).toBeNull();
  });

  it("a fairground whose road doesn't join the city's streets doesn't tick the road target", () => {
    town(8);
    w.setRoad(40, 60, ROAD_STREET); w.setRoad(41, 60, ROAD_STREET);    // a stub of its own, far from the town's street
    expect(w.placeBuilding(40, 54, BUILDING_FAIRGROUND)).toBe(true);
    nets();
    bidBigEvent(w, 'fair');
    expect(bigEventTargets(w)![1]).toEqual({ key: 'roadJoin', done: false });
    expect(readyToStart(w)).toBe(false);
  });

  it('a loaded fair with more days than this build has is clamped, and an unknown kind is dropped', () => {
    town(8);
    expect(w.placeBuilding(40, 24, BUILDING_FAIRGROUND)).toBe(true);
    nets();
    bidBigEvent(w, 'fair'); startBigEvent(w);
    w.bigEvent!.session = 7;
    cleanLoadedBigEvent(w);
    expect(w.bigEvent!.session).toBe(COUNTY_FAIR.days - 1);
    (w.bigEvent as unknown as { kind: string }).kind = 'nonesuch';
    cleanLoadedBigEvent(w);
    expect(w.bigEvent).toBeNull();
  });
});
