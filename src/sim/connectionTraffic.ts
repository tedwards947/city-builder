// What travels through an outside connection (CONNECTIONS_DESIGN.md, phase 2:
// the highway). A highway point that is OPEN (a highway stands on its tile;
// never in the tutorial city: connections.ts openHighways) joins the traffic
// system's markets at that one tile:
//
//   VISITORS IN    It is a tourist gateway, like the airport: it brings up to
//                  `visitors` a tick of the tourists the city's pull draws
//                  (sim/leisureTraffic.ts shares them between the gateways),
//                  and of the tourist fans on a stadium event.
//   EXPORTS OUT    Industry within reach sends trucks to it (a door in the
//                  'exports' market), up to `exportTrucks` a tick. Each truck
//                  it has room for earns BALANCE.port.exportIncomePerTrip, as
//                  at a seaport. No imports and no boost to industry.
//   DAY-TRIPPERS   Shoppers from the next town: `shopPull` a tick for each
//                  developed commerce level in the city, in whole trips, but
//                  no more than the room the highways' `visitors` have left
//                  after the tourists. They start at the point's tile as
//                  shopping trips and go to the shops like anyone else. The
//                  airport brings none: it counts attractions only.
//   REGIONAL       (Freeway points only; owner 2026-12-05, ENGINEER 3's
//   SHOPPERS       proposal A.) Each open freeway point also brings shoppers
//                  from the wider region on top of the day-trippers:
//                  `freeway.shopPull` a tick for each developed commerce
//                  level, in whole trips, up to the room the point has left
//                  after its tourists and its share of the day-trippers. So
//                  opening a freeway point really adds visitors.
//   VISITOR        Each of those shoppers from outside (day-trippers and
//   SPENDING       regional shoppers) spends `visitorSpend` in the city's
//                  shops: money a tick, not tax (visitorSpendingIncome).
//   RESIDENTS OUT  Homes send it visitors (a door in the 'visitors' market,
//                  beside the airport's), up to `residentsOut` a tick. They
//                  pay nothing. The room is a real limit (the market is
//                  `limited`): no more set out for the point than it takes;
//                  the rest try another point or the airport, or stay home.
//
// Everything enters and leaves on the point's own tile, so it all drives the
// road the player built inward from it. The traffic pass lets trips start and
// end on a highway tile there and nowhere else (connections.ts isEntryTile).
//
// Numbers live in BALANCE.connections.highway and are read live. Everything
// here is derived from the map and the last traffic pass: nothing is saved.

import type { World } from './World';
import { BALANCE } from '../data/balance';
import { addDoorProvider, addTripProvider, servedAtDoors, ON_FREEWAY, FREEWAY_SLOT } from './TrafficData';
import { RAIL_GROUND, ZONE_C } from './constants';
import { openRails } from './connectionRail';
import { levelWeight } from './lots';
import { connectionOn, connectionLocked, isJoined, openHighways, openFreeways, freewayEntryLead, type Connection } from './connections';
import { gatewayCapacity, touristsArriving } from './leisureTraffic';
import { commuters } from './commuters';

const H = () => BALANCE.connections.highway;
// A FREEWAY point (FREEWAY_DESIGN.md §8, phase 7a) does everything a highway point does, with its own, larger
// numbers. Its trips enter and leave on the freeway's node over the lead tile of the pair on its mouth.
const F = () => BALANCE.connections.freeway;
const truckWeight = (): number => (BALANCE.port.truckWeight > 0 ? BALANCE.port.truckWeight : 1);

/** Road the export trucks one highway point can take fill, counting each truck at its road weight. */
const exportDoorCapacity = (): number => H().exportTrucks * truckWeight();
/** The same for a freeway point. */
const freewayExportCapacity = (): number => F().exportTrucks * truckWeight();

// Each open highway point is a door for exports and for residents travelling out.
addDoorProvider((world, market, add) => {
  const capacity = market === 'exports' ? exportDoorCapacity() : market === 'visitors' ? H().residentsOut : 0;
  if (capacity > 0) for (const c of openHighways(world)) add(c.tile, capacity);
  // So is each open freeway point, at the lead tile of its pair (the traffic pass puts the door on the freeway there).
  const more = market === 'exports' ? freewayExportCapacity() : market === 'visitors' ? F().residentsOut : 0;
  if (more > 0) for (const c of openFreeways(world)) add(freewayEntryLead(world, c), more);
});

const shopCache = new WeakMap<World, { tick: number; edits: number; levels: number }>();

/** Developed commerce levels in the city (abandoned shops left out). Counted once a tick at most. */
function commerceLevels(world: World): number {
  const c = shopCache.get(world);
  if (c && c.tick === world.tick && c.edits === world.grid.edits) return c.levels;
  const { zone, devLevel, abandoned } = world.layers;
  let levels = 0;
  for (let i = 0; i < zone.length; i++) if (zone[i] === ZONE_C && devLevel[i] > 0 && abandoned[i] === 0) levels += levelWeight(devLevel[i]);
  shopCache.set(world, { tick: world.tick, edits: world.grid.edits, levels });
  return levels;
}

/** What an open point can bring in a tick: a highway's or a rail line's `visitors`. 0 for a point that is not open. */
function visitorsRoom(world: World, c: Connection): number {
  if (c.kind === 'highway') return openHighways(world).includes(c) ? Math.max(0, H().visitors) : 0;
  if (c.kind === 'freeway') return freewayEntryLead(world, c) >= 0 && !world.tutorial ? Math.max(0, F().visitors) : 0;
  return openRails(world).includes(c) ? Math.max(0, BALANCE.connections.rail.visitors) : 0;
}

/** What the open highway and rail points can bring in together. */
function connectionsRoom(world: World): number {
  return openHighways(world).length * Math.max(0, H().visitors) + openRails(world).length * Math.max(0, BALANCE.connections.rail.visitors)
    + openFreeways(world).length * Math.max(0, F().visitors);
}

/**
 * Day-trippers a tick arriving by all the open highway and rail points
 * together: the shops' pull, in whole trips, up to the room the points have
 * left after the tourists they bring.
 */
export function dayTrippers(world: World): number {
  const pull = H().shopPull;
  if (!(pull > 0)) return 0;
  const room = connectionsRoom(world);
  if (!(room > 0)) return 0;
  const total = gatewayCapacity(world);
  const tourists = total > 0 ? touristsArriving(world) * room / total : 0;
  // Whole trips, so a shop growing a level does not start a new traffic pass each time.
  return Math.max(0, Math.min(Math.floor(commerceLevels(world) * pull), Math.floor(room - tourists)));
}

/**
 * Regional shoppers a tick arriving by freeway point `c`, on top of the day-trippers: `freeway.shopPull` for each
 * commerce level, in whole trips, up to the room the point has left after its tourists and its share of the
 * day-trippers. 0 for a point that is not an open freeway point.
 */
export function regionalShoppers(world: World, c: Connection): number {
  const pull = F().shopPull;
  if (c.kind !== 'freeway' || !(pull > 0)) return 0;
  const room = visitorsRoom(world, c);
  if (!(room > 0)) return 0;
  const total = gatewayCapacity(world);
  const tourists = total > 0 ? touristsArriving(world) * room / total : 0;
  const local = dayTrippers(world) * room / connectionsRoom(world);
  return Math.max(0, Math.min(Math.floor(commerceLevels(world) * pull), Math.floor(room - tourists - local)));
}

// Day-trippers start at the open points as shopping trips, shared by what each point can bring:
// on a highway point's tile, or riding in on a rail point's track.
addTripProvider((world, market, add) => {
  if (market !== 'shopping') return;
  const trips = dayTrippers(world);
  if (!(trips > 0)) return;
  const room = connectionsRoom(world);
  const byRoad = Math.max(0, H().visitors), byRail = Math.max(0, BALANCE.connections.rail.visitors);
  if (byRoad > 0) for (const c of openHighways(world)) add(c.tile, trips * byRoad / room);
  if (byRail > 0) for (const c of openRails(world)) add(c.tile, trips * byRail / room, RAIL_GROUND);
  const byFreeway = Math.max(0, F().visitors);
  if (byFreeway > 0) for (const c of openFreeways(world)) add(freewayEntryLead(world, c), trips * byFreeway / room, ON_FREEWAY);
});

// Regional shoppers start on the freeway over each open freeway point's lead tile, like its day-trippers.
addTripProvider((world, market, add) => {
  if (market !== 'shopping' || !(F().shopPull > 0)) return;
  for (const c of openFreeways(world)) {
    const n = regionalShoppers(world, c);
    if (n > 0) add(freewayEntryLead(world, c), n, ON_FREEWAY);
  }
});

/**
 * Money a tick from shoppers from outside (BALANCE.connections.visitorSpend for each): the day-trippers by highway
 * and rail, and every open freeway point's regional shoppers. Not tax. 0 with no open point.
 */
export function visitorSpendingIncome(world: World): number {
  const per = BALANCE.connections.visitorSpend;
  if (!(per > 0)) return 0;
  let shoppers = dayTrippers(world);
  if (F().shopPull > 0) for (const c of openFreeways(world)) shoppers += regionalShoppers(world, c);
  return shoppers * per;
}

/** Tourists and day-trippers a tick arriving through point `c` (0 for a point that is not open). */
export function visitorsArrivingAt(world: World, c: Connection): number {
  const room = visitorsRoom(world, c);
  if (!(room > 0)) return 0;
  const total = gatewayCapacity(world);
  return (total > 0 ? touristsArriving(world) * room / total : 0) + dayTrippers(world) * room / connectionsRoom(world) + regionalShoppers(world, c);
}

/** The node the point's doors are on: a highway point's tile, or the freeway's node over a freeway point's lead tile (-1 if not joined). */
function doorNode(world: World, c: Connection): number {
  if (c.kind !== 'freeway') return c.tile;
  const lead = freewayEntryLead(world, c);
  return lead < 0 ? -1 : FREEWAY_SLOT * world.grid.width * world.grid.height + lead;
}

/** Export trucks a tick the highway or freeway point took on the last traffic pass (up to its room). */
function trucksAt(world: World, c: Connection): number {
  const node = doorNode(world, c);
  if (node < 0) return 0;
  return servedAtDoors([node], world.traffic?.exports.field, c.kind === 'freeway' ? freewayExportCapacity() : exportDoorCapacity()) / truckWeight();
}

/** Money per tick from the trucks leaving by highway (0 with no open point or no traffic pass yet). */
export function connectionExportIncome(world: World): number {
  const perTrip = BALANCE.port.exportIncomePerTrip;
  if (!world.traffic || !(perTrip > 0)) return 0;
  let trucks = 0;
  if (H().exportTrucks > 0) for (const c of openHighways(world)) trucks += trucksAt(world, c);
  if (F().exportTrucks > 0) for (const c of openFreeways(world)) trucks += trucksAt(world, c);
  return trucks * perTrip;
}

/** What one point is doing, from the map and the last traffic pass. Per tick. */
export interface ConnectionTrade {
  kind: Connection['kind'];
  /** A highway (or ground track) stands on its tile. */
  joined: boolean;
  /** A freeway point the city is still too small for (connections.ts connectionLocked), and the population it opens at (0: no lock). */
  locked: boolean;
  unlockAt: number;
  /** It carries traffic: a highway point with a highway on it, or a rail point whose track leads to a station with a road. Never in the tutorial city. */
  open: boolean;
  /** Tourists arriving through it, and the most it can bring. */
  visitorsIn: number;
  visitorsCapacity: number;
  /** Day-trippers arriving through it, heading for the shops, with a freeway point's regional shoppers. They share `visitorsCapacity` with the tourists. */
  dayTrippers: number;
  /** Export trucks leaving through it that it has room for, the most it can take, and what they earn. */
  exports: number;
  exportCapacity: number;
  income: number;
  /** Residents travelling out through it that it has room for, and the most it can take. */
  residentsOut: number;
  residentsOutCapacity: number;
  /** Commuters from the next town arriving through it to fill empty jobs (sim/commuters.ts), and the most a point brings (by road, or riding in by rail). */
  commutersIn: number;
  commutersCapacity: number;
}

/** What the point on tile `i` is doing, or null if there is no point there. For Inspect and the overlay. */
export function connectionTradeAt(world: World, i: number): ConnectionTrade | null {
  const c = connectionOn(world, i);
  if (!c) return null;
  const room = visitorsRoom(world, c);
  const highway = c.kind === 'highway', freeway = c.kind === 'freeway';
  const road = highway || freeway;     // a point cars use: it takes exports and residents going out
  const open = highway ? openHighways(world).includes(c) : room > 0;
  const cfg = freeway ? F() : H();
  const total = open ? gatewayCapacity(world) : 0;
  const exports = open && road ? trucksAt(world, c) : 0;
  return {
    kind: c.kind,
    joined: isJoined(world, c),
    locked: connectionLocked(world, c),
    unlockAt: freeway ? c.unlockAt ?? 0 : 0,
    open,
    visitorsIn: total > 0 ? touristsArriving(world) * room / total : 0,
    visitorsCapacity: road ? cfg.visitors : BALANCE.connections.rail.visitors,
    dayTrippers: room > 0 ? dayTrippers(world) * room / connectionsRoom(world) + regionalShoppers(world, c) : 0,
    exports,
    exportCapacity: road ? cfg.exportTrucks : 0,
    income: exports * BALANCE.port.exportIncomePerTrip,
    residentsOut: open && road ? servedAtDoors([doorNode(world, c)], world.traffic?.visitors.field, cfg.residentsOut) : 0,
    residentsOutCapacity: road ? cfg.residentsOut : 0,
    // Commuters drive in at highway and freeway points and ride in at rail points (sim/commuters.ts).
    commutersIn: open ? (freeway ? commuters(world).byFreeway : highway ? commuters(world).byRoad : commuters(world).byRail).get(c.tile) ?? 0 : 0,
    commutersCapacity: freeway ? BALANCE.connections.commuters.perFreeway : highway ? BALANCE.connections.commuters.perEntry : BALANCE.connections.commuters.rail,
  };
}
