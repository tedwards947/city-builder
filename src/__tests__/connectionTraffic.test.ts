// Outside connections, phase 2 (CONNECTIONS_DESIGN.md, sim/connectionTraffic.ts):
// what travels through a joined highway point. Visitors in, export trucks
// out, residents travelling out, all on the point's one highway tile.

import { describe, it, expect, beforeEach, afterEach } from 'vitest';
import type { World } from '../sim/World';
import { BALANCE } from '../data/balance';
import { BUILDING_PLAZA, ROAD_AVENUE, ROAD_HIGHWAY, ROAD_NONE, ROAD_STREET, ZONE_C, ZONE_I, ZONE_R } from '../sim/constants';
import { TransitSystem } from '../sim/systems/TransitSystem';
import { EconomySystem } from '../sim/systems/EconomySystem';
import { connectionOn, isEntryTile, openHighways, resetConnections } from '../sim/connections';
import { connectionExportIncome, connectionTradeAt, dayTrippers, visitorSpendingIncome } from '../sim/connectionTraffic';
import { budgetLines } from '../ui/EconPanel';
import { beginTutorial, endTutorial } from '../tutorial/rules';
import { cityPull, gatewayCapacity, gatewayRoads, hasGateway, touristsArriving } from '../sim/leisureTraffic';
import { addDoorProvider, addTripProvider, trafficVolume } from '../sim/TrafficData';
import { landWorld } from './pcTestWorld';

const FLOW = BALANCE.transit.flowInterval;
const H = BALANCE.connections.highway;
const SIZE = 128, ROW = 64;

let w: World;
let transit: TransitSystem;
let pass = 0;
const idx = (x: number, y: number) => w.grid.idx(x, y);
const zone = (x: number, y: number, z: number, level: number) => {
  w.layers.zone[idx(x, y)] = z; w.layers.devLevel[idx(x, y)] = level; w.layers.landValue[idx(x, y)] = 128;
};
const traffic = () => { w.tick = ++pass * FLOW; transit.update(w); return w.traffic!; };
/** The point on the west edge of the row. */
const POINT = ROW * SIZE;

// A highway in from the west edge (x 0–8), then a street along the row to x = 100.
// The map's points are worked out with the highway there, so the west one is on it.
beforeEach(() => {
  w = landWorld(SIZE);
  for (let x = 0; x <= 8; x++) w.setRoad(x, ROW, ROAD_HIGHWAY);
  for (let x = 9; x <= 100; x++) w.setRoad(x, ROW, ROAD_STREET);
  resetConnections(w);
  transit = new TransitSystem();
  pass = 0;
});

const plaza = (x: number) => expect(w.placeBuilding(x, ROW - 2, BUILDING_PLAZA)).toBe(true);
const homes = (x: number, n: number, level = 2) => { for (let k = 0; k < n; k++) zone(x + k, ROW + 1, ZONE_R, level); };
const industry = (x: number, n: number, level = 2) => { for (let k = 0; k < n; k++) zone(x + k, ROW + 1, ZONE_I, level); };

describe('a joined highway point', () => {
  it('is open once a highway stands on its tile, and only then', () => {
    expect(connectionOn(w, POINT)).toMatchObject({ kind: 'highway' });
    expect(openHighways(w).map((c) => c.tile)).toEqual([POINT]);
    expect(isEntryTile(w, POINT)).toBe(true);
    expect(isEntryTile(w, POINT + 1)).toBe(false);          // the next tile of the same highway
    w.setRoad(0, ROW, ROAD_NONE);
    expect(openHighways(w)).toEqual([]);
    expect(isEntryTile(w, POINT)).toBe(false);
    expect(connectionTradeAt(w, POINT)).toMatchObject({ joined: false, open: false, visitorsIn: 0, exports: 0, residentsOut: 0 });
    expect(connectionTradeAt(w, POINT + 1)).toBeNull();
  });

  it('carries nothing in the tutorial city', () => {
    w.tutorial = { step: 0 };
    plaza(40); industry(60, 10); homes(20, 10);
    expect(openHighways(w)).toEqual([]);
    expect(hasGateway(w)).toBe(false);
    const t = traffic();
    expect(trafficVolume(t, POINT)).toBe(0);
    expect(connectionExportIncome(w)).toBe(0);
  });
});

describe('visitors in', () => {
  it('the point is a gateway: tourists arrive on its tile and drive in to the attraction', () => {
    plaza(40);
    expect(hasGateway(w)).toBe(true);
    expect(gatewayCapacity(w)).toBe(H.visitors);
    expect(gatewayRoads(w)).toEqual([{ capacity: H.visitors, roads: [POINT] }]);
    const pull = cityPull(w);
    expect(pull).toBeGreaterThan(0);
    expect(touristsArriving(w)).toBe(Math.min(pull, H.visitors));
    const t = traffic();
    // No homes: every leisure trip on the road is a tourist, and they all pass along the highway.
    expect(t.leisure.volume[POINT]).toBeCloseTo(touristsArriving(w), 3);
    expect(t.leisure.volume[idx(5, ROW)]).toBeCloseTo(touristsArriving(w), 3);
    expect(t.leisure.volume[idx(30, ROW)]).toBeCloseTo(touristsArriving(w), 3);
    expect(t.leisure.field.stranded).toBe(0);
    expect(connectionTradeAt(w, POINT)).toMatchObject({ kind: 'highway', joined: true, open: true, visitorsCapacity: H.visitors });
    expect(connectionTradeAt(w, POINT)!.visitorsIn).toBeCloseTo(touristsArriving(w), 6);
  });

  it('no more than it can bring, however strong the pull', () => {
    const room = H.visitors;
    (H as { visitors: number }).visitors = 30;                 // below the seven plazas' pull
    try {
      for (const x of [20, 30, 40, 50, 60, 70, 80]) plaza(x);
      expect(cityPull(w)).toBeGreaterThan(H.visitors);
      expect(touristsArriving(w)).toBe(H.visitors);
      expect(traffic().leisure.volume[POINT]).toBeCloseTo(H.visitors, 3);
    } finally { (H as { visitors: number }).visitors = room; }
  });

  it('with the highway off the point there is no gateway, and nobody comes', () => {
    plaza(40);
    w.setRoad(0, ROW, ROAD_NONE);
    expect(hasGateway(w)).toBe(false);
    expect(touristsArriving(w)).toBe(0);
    expect(traffic().leisure.volume[idx(5, ROW)]).toBe(0);
  });
});

describe('exports out', () => {
  it('industry within reach sends trucks out by the highway, and each one earns the port\'s price', () => {
    industry(20, 10, 3);
    const t = traffic();
    const wanted = 10 * 3 * BALANCE.port.exportTripsPerLevel;                 // 3 trucks a tick
    expect(t.exports.volume[POINT]).toBeCloseTo(wanted, 3);
    expect(t.exports.volume[idx(12, ROW)]).toBeCloseTo(wanted, 3);
    const trade = connectionTradeAt(w, POINT)!;
    expect(trade.exports).toBeCloseTo(wanted, 3);
    expect(trade.exportCapacity).toBe(H.exportTrucks);
    expect(trade.income).toBeCloseTo(wanted * BALANCE.port.exportIncomePerTrip, 3);
    expect(connectionExportIncome(w)).toBeCloseTo(trade.income, 6);
  });

  it('it takes no more trucks than its room, and is paid for no more', () => {
    industry(15, 80, 3);                                                        // 24 trucks a tick wanted
    traffic();
    expect(connectionTradeAt(w, POINT)!.exports).toBeCloseTo(H.exportTrucks, 3);
    expect(connectionExportIncome(w)).toBeCloseTo(H.exportTrucks * BALANCE.port.exportIncomePerTrip, 3);
  });

  it('trucks it has no room for do not drive to it: the road carries its room\'s worth (a seaport is not limited)', () => {
    industry(15, 80, 3);                                                        // 24 trucks a tick wanted
    const t = traffic();
    const wanted = 80 * 3 * BALANCE.port.exportTripsPerLevel;
    expect(wanted).toBeGreaterThan(H.exportTrucks);
    expect(t.exports.volume[POINT]).toBeCloseTo(H.exportTrucks * BALANCE.port.truckWeight, 2);
    expect(t.exports.volume[idx(10, ROW)]).toBeCloseTo(H.exportTrucks * BALANCE.port.truckWeight, 2);
    expect(t.exports.field.stranded).toBeCloseTo((wanted - H.exportTrucks) * BALANCE.port.truckWeight, 2);
  });

  it('the money reaches the budget', () => {
    industry(20, 10, 3);
    traffic();
    const economy = new EconomySystem();
    const before = w.budget.money;
    economy.update(w);
    const withPoint = w.budget.money - before;
    w.setRoad(0, ROW, ROAD_NONE);
    traffic();
    const mid = w.budget.money;
    economy.update(w);
    const without = w.budget.money - mid;
    // Losing the point tile also saves a tile of highway upkeep, so the gap is at least the export money less that.
    expect(withPoint - without).toBeGreaterThan(3 * BALANCE.port.exportIncomePerTrip - 5);
  });

  it('industry beyond the port\'s reach exports nothing', () => {
    const reach = BALANCE.port.reach;
    (BALANCE.port as { reach: number }).reach = 10;
    try {
      industry(80, 10, 3);
      const t = traffic();
      expect(t.exports.volume[POINT]).toBe(0);
      expect(connectionExportIncome(w)).toBe(0);
    } finally { (BALANCE.port as { reach: number }).reach = reach; }
  });
});

describe('residents travelling out', () => {
  it('homes send visitors out by the highway, up to its room; they pay nothing', () => {
    homes(20, 40, 3);
    const t = traffic();
    const wanted = 40 * 3 * BALANCE.transit.tripsVisitors;                     // 6 a tick
    expect(t.visitors.volume[POINT]).toBeCloseTo(wanted, 3);
    const trade = connectionTradeAt(w, POINT)!;
    expect(trade.residentsOut).toBeCloseTo(wanted, 3);
    expect(trade.residentsOutCapacity).toBe(H.residentsOut);
    expect(trade.income).toBe(0);
  });

  it('with no point joined (and no airport) nobody travels', () => {
    homes(20, 40, 3);
    w.setRoad(0, ROW, ROAD_NONE);
    expect(traffic().visitors.volume[idx(5, ROW)]).toBe(0);
  });

  // The room is a real limit (ENGINEER 3, 2026-11-21): it used to cap only what was counted,
  // while every trip wanted still drove to the point.
  describe('more want to leave than the point has room for', () => {
    const T = BALANCE.transit as { tripsVisitors: number };
    const shipped = T.tripsVisitors, room = H.residentsOut;
    // Room for 30 a point, so two points can take the 60 the homes below want.
    beforeEach(() => { T.tripsVisitors = 0.5; (H as { residentsOut: number }).residentsOut = 30; });
    afterEach(() => { T.tripsVisitors = shipped; (H as { residentsOut: number }).residentsOut = room; });
    const wanted = 40 * 3 * 0.5;   // 60 a tick from 40 level-3 homes

    it('only its room\'s worth drive there; the rest stay home', () => {
      homes(20, 40, 3);
      const t = traffic();
      expect(wanted).toBeGreaterThan(H.residentsOut);
      expect(t.visitors.volume[POINT]).toBeCloseTo(H.residentsOut, 2);
      expect(t.visitors.volume[idx(10, ROW)]).toBeCloseTo(H.residentsOut, 2);     // where the highway meets the street
      expect(t.visitors.field.demand).toBeCloseTo(H.residentsOut, 2);
      expect(t.visitors.field.stranded).toBeCloseTo(wanted - H.residentsOut, 2);
      expect(connectionTradeAt(w, POINT)!.residentsOut).toBeCloseTo(H.residentsOut, 2);
    });

    it('the load follows the number: half the room, half the traffic', () => {
      homes(20, 40, 3);
      const room = H.residentsOut;
      (H as { residentsOut: number }).residentsOut = room / 2;
      try {
        expect(traffic().visitors.volume[idx(10, ROW)]).toBeCloseTo(room / 2, 2);
      } finally { (H as { residentsOut: number }).residentsOut = room; }
    });

    it('a second point takes those the first has no room for, and the first carries no more than its room', () => {
      homes(20, 40, 3);
      // A highway out of the east end of the street to the east edge: every home is nearer the west point.
      for (let x = 101; x <= 127; x++) w.setRoad(x, ROW, ROAD_HIGHWAY);
      resetConnections(w);
      const EAST = ROW * SIZE + 127;
      expect(openHighways(w).map((c) => c.tile).sort((a, b) => a - b)).toEqual([POINT, EAST]);
      const t = traffic();
      expect(t.visitors.volume[POINT]).toBeCloseTo(H.residentsOut, 0);              // within half a trip: homes between the two split a little
      expect(t.visitors.volume[EAST]).toBeCloseTo(wanted - H.residentsOut, 0);
      expect(t.visitors.volume[POINT] + t.visitors.volume[EAST]).toBeCloseTo(wanted, 0);
      expect(t.visitors.field.stranded).toBeCloseTo(0, 0);
      expect(t.visitors.field.demand).toBeCloseTo(wanted, 0);
      expect(connectionTradeAt(w, EAST)!.residentsOut).toBeCloseTo(wanted - H.residentsOut, 0);
    });

    it('with both points full the rest stay home', () => {
      homes(20, 60, 3);                                        // 90 a tick, room for 60
      for (let x = 101; x <= 127; x++) w.setRoad(x, ROW, ROAD_HIGHWAY);
      resetConnections(w);
      const t = traffic();
      // Within a trip: homes between the two split a little, and which of two equal ways one takes hangs on the flood's tie order.
      expect(Math.abs(t.visitors.volume[POINT] - H.residentsOut)).toBeLessThan(1);
      expect(Math.abs(t.visitors.volume[ROW * SIZE + 127] - H.residentsOut)).toBeLessThan(1);
      expect(t.visitors.volume[POINT] + t.visitors.volume[ROW * SIZE + 127]).toBeCloseTo(2 * H.residentsOut, 0);
      expect(t.visitors.field.stranded).toBeCloseTo(90 - 2 * H.residentsOut, 0);
    });
  });
});

describe('day-trippers', () => {
  const shops = (x: number, n: number, level = 3) => { for (let k = 0; k < n; k++) zone(x + k, ROW - 1, ZONE_C, level); };
  const levels = (n: number, level = 3) => n * (BALANCE.growth.levelWeight[level] ?? level);

  it('shoppers from the next town come for the shops: shopPull a commerce level, in whole trips, as shopping trips from the point', () => {
    shops(20, 60);
    const want = Math.floor(levels(60) * H.shopPull);
    expect(want).toBeGreaterThan(0);
    expect(dayTrippers(w)).toBe(want);
    const t = traffic();
    // No homes: every shopping trip on the road is a day-tripper, and they all come in along the highway.
    expect(t.shopping.volume[POINT]).toBeCloseTo(want, 3);
    expect(t.shopping.volume[idx(5, ROW)]).toBeCloseTo(want, 3);
    expect(t.shopping.field.stranded).toBe(0);
    expect(connectionTradeAt(w, POINT)!.dayTrippers).toBe(want);
  });

  it('a city with no shops gets none, and abandoned shops do not count', () => {
    expect(dayTrippers(w)).toBe(0);
    shops(20, 60);
    for (let x = 20; x < 80; x++) w.layers.abandoned[idx(x, ROW - 1)] = 1;
    expect(dayTrippers(w)).toBe(0);
  });

  it('no more than the room the highway has', () => {
    const pull = H.shopPull;
    (H as { shopPull: number }).shopPull = 1;
    try {
      shops(20, 60);
      expect(dayTrippers(w)).toBe(H.visitors);
    } finally { (H as { shopPull: number }).shopPull = pull; }
  });

  it('tourists come first: day-trippers fill what room they leave', () => {
    const pull = H.shopPull;
    (H as { shopPull: number }).shopPull = 1;
    try {
      shops(50, 40);
      plaza(20); plaza(30);
      const tourists = touristsArriving(w);
      expect(tourists).toBeGreaterThan(0);
      expect(dayTrippers(w)).toBe(Math.floor(H.visitors - tourists));
    } finally { (H as { shopPull: number }).shopPull = pull; }
  });

  it('they spend visitorSpend each in the city: money that is not tax, on its own Budget line (owner 2026-12-05)', () => {
    shops(20, 60);
    const trips = dayTrippers(w);
    expect(trips).toBeGreaterThan(0);
    expect(visitorSpendingIncome(w)).toBe(trips * BALANCE.connections.visitorSpend);
    traffic();
    const economy = new EconomySystem();
    const C = BALANCE.connections as { visitorSpend: number };
    const per = C.visitorSpend;
    try {
      let before = w.budget.money;
      economy.update(w);
      const withSpend = w.budget.money - before;
      const lines = budgetLines(w);
      expect(lines.visitors).toBeCloseTo(trips * per, 6);
      expect(lines.tax + lines.visitors + lines.other - lines.upkeep - lines.running - lines.ordinances).toBeCloseTo(lines.net, 6);
      C.visitorSpend = 0;
      expect(visitorSpendingIncome(w)).toBe(0);
      before = w.budget.money;
      economy.update(w);
      expect(withSpend - (w.budget.money - before)).toBeCloseTo(trips * per, 6);   // the tax level does not scale it
      expect(budgetLines(w).visitors).toBe(0);
    } finally { C.visitorSpend = per; }
    w.setRoad(0, ROW, ROAD_NONE);
    expect(visitorSpendingIncome(w)).toBe(0);                             // no open point: nobody comes, nobody spends
  });

  it('none without a joined highway, and none at shopPull 0', () => {
    shops(20, 60);
    const pull = H.shopPull;
    (H as { shopPull: number }).shopPull = 0;
    try { expect(dayTrippers(w)).toBe(0); } finally { (H as { shopPull: number }).shopPull = pull; }
    w.setRoad(0, ROW, ROAD_NONE);
    expect(dayTrippers(w)).toBe(0);
    expect(traffic().shopping.volume[idx(5, ROW)]).toBe(0);
  });
});

describe('the tutorial city', () => {
  it('the connection is off during the tutorial and on from the moment it ends', () => {
    plaza(40); industry(60, 10);
    beginTutorial(w, 1);
    expect(openHighways(w)).toEqual([]);
    expect(hasGateway(w)).toBe(false);
    expect(trafficVolume(traffic(), POINT)).toBe(0);
    endTutorial(w);
    expect(openHighways(w).map((c) => c.tile)).toEqual([POINT]);
    expect(hasGateway(w)).toBe(true);
    expect(trafficVolume(traffic(), POINT)).toBeGreaterThan(0);
  });
});

describe('the highway itself', () => {
  it('everything shares the one tile: in and out add up there', () => {
    plaza(40); homes(20, 40, 3);
    for (let x = 12; x <= 21; x++) zone(x, ROW - 1, ZONE_I, 3);              // industry on the north side, within reach
    const t = traffic();
    const tourists = touristsArriving(w), trucks = 3, out = 6;
    // Residents going to the plaza do not use the highway; these three do.
    expect(trafficVolume(t, POINT)).toBeCloseTo(tourists + trucks + out, 2);
  });

  it('any other highway tile still has no doors: a building\'s trips on one are ignored', () => {
    for (let x = 30; x <= 34; x++) w.setRoad(x, ROW - 10, ROAD_HIGHWAY);
    homes(20, 40, 3);
    const mid = idx(32, ROW - 10);
    const offDoor = addDoorProvider((_w, market, add) => { if (market === 'visitors') add(mid, 50); });
    const offTrip = addTripProvider((_w, market, add) => { if (market === 'visitors') add(mid, 50); });
    try {
      const t = traffic();
      expect(t.visitors.field.doorCap[mid]).toBe(0);
      expect(t.visitors.volume[mid]).toBe(0);
      expect(t.visitors.field.doorCap[POINT]).toBe(H.residentsOut);
    } finally { offDoor(); offTrip(); }
  });

  it('a street or avenue cannot stand on the point, so a point is always entered by highway', () => {
    w.setRoad(0, ROW, ROAD_NONE);
    expect(w.setRoad(0, ROW, ROAD_AVENUE)).toBe(false);
    expect(w.setRoad(0, ROW, ROAD_HIGHWAY)).toBe(true);
  });
});
