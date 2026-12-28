// What TransitSystem worked out on its last pass, for the traffic overlay,
// the tile inspector and the tuning panel. Read-only outside TransitSystem,
// never saved: it is rebuilt from the layers on the first pass after a load.

import { isAccessRoad } from './roadRules';
import { doorTile } from './lots';
import { RAIL_GROUND, RAIL_ELEVATED, RAIL_SUBWAY } from './constants';
import { freewayUnit, hasFreeway, isFreewayLead } from './freeway';
import type { World } from './World';
import { ZONE_R, ZONE_C, ZONE_I } from './constants';
import { BALANCE, type TrafficMarketKey } from '../data/balance';

/**
 * One travel-time map: time to the nearest destination, and the way there.
 *
 * Its arrays are indexed by NODE. A road tile's node is its tile index. A tile
 * of rail track is a second node, tile index + `TrafficData.tiles` (so a level
 * crossing is two nodes). `parent` and `order` hold nodes: one that is
 * `>= tiles` is not a road: track (slots 1 to 3) or the freeway's lead line
 * (slot 4), on tile `node % tiles`. Ask isCarNode which nodes cars drive on.
 */
export interface TrafficField {
  // Travel time per road tile to the nearest door, in street tiles
  // (congestion included). Infinity = unreachable.
  dist: Float32Array;
  parent: Int32Array;    // next tile on the quickest way there; -1 at a door
  order: Int32Array;     // road tiles in order of increasing dist (doors first)
  count: number;         // number of valid entries in `order`
  // Doors: road tiles next to a destination zone. Indexed by road tile.
  doorCap: Float32Array;   // trips the zones at this door can take; 0 = not a door
  doorLoad: Float32Array;  // trips that ended at this door on the last iteration
  /** Total trips wanting this destination type ÷ total door capacity. */
  demandRatio: number;
  /** Trips put on the road toward this destination type on the last iteration. */
  demand: number;
  /** Trips that origins wanted to make but could not: no road, no route to any door, out of reach, or (a limited market) no room at any door. */
  stranded: number;
  /** Of those, the trips with no way to any door within reach (no road, no route, too far); not those a full door turned away. */
  unreached?: number;
  /**
   * True when some door of this map starts at more than 0 (a door provider gave it a handicap):
   * `dist` then includes the handicap, doors are no longer the first entries of `order`, and a
   * door on the way to a better one is passed through (its `parent` is not -1).
   */
  handicapped: boolean;
}

/**
 * A MARKET is one kind of trip: who sends it, who receives it, how many per
 * level, and how many a destination can take. Each market has its own map,
 * door capacities, prices and road volumes. To add a kind of trip, add a row
 * to MARKET_DEFS; the traffic pass, overlay and debug tools all loop over it.
 */
export type MarketKey = TrafficMarketKey;

/** `dest` of a market no zone receives: its only destinations are buildings (door providers). */
export const NO_ZONE = -1;

export interface MarketDef {
  key: MarketKey;
  origin: number;                                   // zone type that sends the trips
  dest: number;                                     // zone type that receives them, or NO_ZONE
  /** Trips per origin level (read live from BALANCE). */
  rate: () => number;
  /** Trips each destination level can take (read live from BALANCE). Unused for a NO_ZONE market. */
  capacity: () => number;
  /** How much road each trip takes up, 1 if left out (a truck is more than a car). */
  weight?: () => number;
  /** Origins further than this from the nearest door (travel time, in street tiles) send nothing. No limit if left out. */
  reach?: () => number;
  /**
   * `reach` is judged on the UNCONGESTED time of the way an origin would take, not the congested time. For a
   * market whose whole crowd shares one way in (a stadium event by one rail line): judged on the congested
   * time, the crowd travelling pushed every home past the reach at once, so on the next pass nobody travelled,
   * the way emptied, and it began again (the owner's island stadium, 2026-12-10: full on 1 pass in 10).
   * Congestion still slows and jams the trips; it only no longer decides who sets out.
   */
  reachUncongested?: boolean;
  /** The trips are people, who take a train when that is faster. Freight never rides. */
  rides?: boolean;
  /** Its doors come and go by themselves (a stadium event): when they do, the pass settles as it does after a road edit. */
  occasional?: boolean;
  /**
   * No more trips set out than the doors have room for (a building-only market). Without it every
   * trip wanted drives to its nearest door, full or not. With it, each door takes its room's worth
   * of the trips nearest it; the rest try the doors that still have room, once, and what still does
   * not fit stays home (counted in the field's `stranded`).
   */
  limited?: boolean;
  /**
   * With `limited`: only doors at an outside connection (a highway point) are limited; any other
   * door (a seaport) takes every trip that comes, as before.
   */
  limitedAtEntriesOnly?: boolean;
}

export const MARKET_DEFS: readonly MarketDef[] = [
  { key: 'shopping', origin: ZONE_R, dest: ZONE_C, rate: () => BALANCE.transit.tripsRtoC, capacity: () => BALANCE.transit.shopCapacity, rides: true },
  { key: 'jobs',     origin: ZONE_R, dest: ZONE_I, rate: () => BALANCE.transit.tripsRtoI, capacity: () => BALANCE.transit.jobCapacity, rides: true },
  // Shops fetch their goods: every shop draws from the nearest industry with output to spare
  // (or from a seaport's imports, sim/seaport.ts).
  { key: 'goods',    origin: ZONE_C, dest: ZONE_I, rate: () => BALANCE.transit.tripsCtoI, capacity: () => BALANCE.transit.goodsCapacity },
  // Industry sends goods to a seaport. No zone receives exports: the ports are the only doors,
  // so with no connected port (or the trips switched off) this market does not run at all.
  { key: 'exports',  origin: ZONE_I, dest: NO_ZONE,
    rate: () => BALANCE.port.exportTripsPerLevel, capacity: () => 0,
    weight: () => BALANCE.port.truckWeight, reach: () => BALANCE.port.reach,
    // Limited at highway points only (2026-11-21, ENGINEER 3): a point takes its `exportTrucks` and no
    // more drive to it; the rest try another door (a port, another point) or stay put. Seaports unchanged.
    limited: true, limitedAtEntriesOnly: true },
  // Homes send visitors to buildings that draw them (an airport, a landmark: BALANCE.transit.buildings).
  // No zone receives visitors, so with no such building (or the trips at 0) this market does not run.
  // Limited (2026-11-21): an airport or a highway to the region takes its room's worth and no more set out.
  { key: 'visitors', origin: ZONE_R, dest: NO_ZONE, rate: () => BALANCE.transit.tripsVisitors, capacity: () => 0, rides: true, limited: true },
  // Leisure (LEISURE_DESIGN.md, sim/leisureTraffic.ts): homes, and tourists arriving at a gateway,
  // go to attractions. No zone receives them, so with no attraction on a road the market does not run.
  // An attraction's appeal is a head start (a door handicap), so people weigh appeal against travel time.
  { key: 'leisure', origin: ZONE_R, dest: NO_ZONE, rate: () => BALANCE.leisure.tripsPerLevel, capacity: () => 0,
    reach: () => BALANCE.leisure.reach, rides: true },
  // Stadium events (sim/eventDays.ts): fans go to the stadium. Its doors exist during an event only,
  // so between events this market holds nothing and costs nothing. The crowd is scaled over the
  // event (setMarketScale).
  { key: 'event', origin: ZONE_R, dest: NO_ZONE, rate: () => BALANCE.leisure.event.fansPerLevel, capacity: () => 0,
    reach: () => BALANCE.leisure.event.reach, reachUncongested: true, rides: true, occasional: true, limited: true },
  // Students (sim/students.ts; prototype, BALANCE.students.enabled): homes → the nearest school with room. Limited:
  // a full school's students go on to the next door with room, and what still does not fit stays home.
  { key: 'students', origin: ZONE_R, dest: NO_ZONE, rate: () => (BALANCE.students.enabled ? BALANCE.students.perLevel : 0), capacity: () => 0,
    rides: true, limited: true },
  // The university's students, from the whole city and (sim/students.ts) from outside by the open points.
  { key: 'campus', origin: ZONE_R, dest: NO_ZONE, rate: () => (BALANCE.students.enabled ? BALANCE.students.campusPerLevel : 0), capacity: () => 0,
    weight: () => BALANCE.students.campusWeight, rides: true, limited: true },
];

// ── Doors that are not zones ────────────────────────────────────────────────
//
// A market's destinations are normally developed zone tiles of `def.dest`.
// A BUILDING can be a destination too (a seaport takes goods): it registers a
// door provider, which is asked on every traffic pass for the road tiles its
// buildings are entered from and how many trips each can take. Those doors
// behave exactly like zone doors: trips route to the nearest, fill it, and
// spill to others nearby. With no provider registered nothing changes.

/**
 * Called once per market per traffic pass. Call `add(roadTile, capacity)` for
 * each extra door: a street or avenue tile (anything else is ignored) and the
 * trips it can take (0 or less is ignored). Must be a pure function of the
 * world and the balance numbers: the pass re-runs only when what it adds changes.
 * One other tile is taken: the lead tile of an open FREEWAY point's pair
 * (connections.ts isFreewayEntryTile), where the door is on the freeway's node.
 *
 * `handicap` (0 if left out) is travel time, in street tiles, added to every
 * trip that ends at this door: the map starts there at `handicap` instead of
 * 0, so a door with a smaller handicap is preferred from further away (an
 * attraction's appeal is a head start: the best has handicap 0). Where two
 * buildings share a door tile the smaller handicap counts.
 */
export type DoorProvider = (world: World, market: MarketKey, add: (roadTile: number, capacity: number, handicap?: number) => void) => void;

const doorProviders: DoorProvider[] = [];

/** Register a door provider. Returns a function that removes it again (for tests). */
export function addDoorProvider(provider: DoorProvider): () => void {
  doorProviders.push(provider);
  return () => { const k = doorProviders.indexOf(provider); if (k >= 0) doorProviders.splice(k, 1); };
}

/** Whether any building can be a market destination at all (false = the usual, zone-only pass). */
export function hasDoorProviders(): boolean {
  return doorProviders.length > 0;
}

/** Every extra door of `market`, from every provider. */
export function extraDoors(world: World, market: MarketKey, add: (roadTile: number, capacity: number, handicap?: number) => void): void {
  for (const provider of doorProviders) provider(world, market, add);
}

// ── Closed roads and held results (the marathon: docs/MARATHON_DESIGN.md §2) ──
// A closure is soft: its road tiles stay roads, and a car entering one pays `cost` × a street tile's time on top of
// the usual (marshals wave cars across, slowly; nobody drives along it). Nothing that reads the road tiles changes.
// While traffic is held, what the race would unfairly change is held at its value from before: growth's
// accessibility and congestion, late students, the goods shortage and traffic requests. With no provider, or one
// that returns null, none of this does anything.

export interface RoadClosure {
  tiles: readonly number[];
  cost: number;
  /** Tiles of `tiles` where crossing is cheaper (the marathon's marshalled crossings, a tuning trial): `cheapCost` instead. */
  cheap?: readonly number[];
  cheapCost?: number;
  /**
   * Set only when several closures are on at once (roadClosure joins them): each tile's own cost, in step with
   * `tiles`. It replaces `cost`, `cheap` and `cheapCost` for whoever reads the closure.
   */
  costs?: readonly number[];
}

// Each hook takes several providers (the marathon's today; the Games' next): one registering never drops another's.
const closureProviders: ((world: World) => RoadClosure | null)[] = [];
const holdProviders: ((world: World) => boolean)[] = [];
const walkVenueProviders: ((world: World) => readonly WalkVenue[])[] = [];

function addProvider<F>(list: F[], f: F): () => void {
  list.push(f);
  // Once only: the same function registered twice has two removers, and calling one twice must not take both away.
  let on = true;
  return () => { if (!on) return; on = false; const k = list.lastIndexOf(f); if (k >= 0) list.splice(k, 1); };
}

/**
 * Whether a closure closes anything: tiles, and a cost above 0 that is a real number. One with a cost that is not
 * finite (or a marshalled crossing's that is not) is refused whole: added to a road's cost it could never be taken
 * off again (Infinity − Infinity is NaN, and the road stayed dead until a reload).
 */
function closes(c: RoadClosure | null): c is RoadClosure {
  if (!c || c.tiles.length === 0 || !(c.cost > 0) || !Number.isFinite(c.cost)) return false;
  return !(c.cheap && c.cheap.length > 0) || (Number.isFinite(c.cheapCost ?? 0) && (c.cheapCost ?? 0) >= 0);
}

/** Register closed roads. Several providers may: roadClosure joins what they close. Returns a function that removes this one again. */
export function setRoadClosure(f: (world: World) => RoadClosure | null): () => void {
  return addProvider(closureProviders, f);
}

/**
 * The roads closed now, or null. One closure on: that provider's own object, as it gave it. Several on at once: one
 * closure of every tile any of them closes, each tile at the highest cost any of them puts on it (`costs`).
 * A TILE MUST NOT BE LISTED TWICE IN ONE CLOSURE: alone, TransitSystem adds its cost once for each time it is listed;
 * joined with another closure, once. The marathon's course never repeats a tile (a drawn loop and the finder's routes
 * use no tile twice, and mendCourse gives null rather than a course that does), so nothing depends on which.
 */
export function roadClosure(world: World): RoadClosure | null {
  let one: RoadClosure | null = null, many: RoadClosure[] | null = null;
  for (const f of closureProviders) {
    const c = f(world);
    if (!closes(c)) continue;
    if (!one) one = c; else (many ??= [one]).push(c);
  }
  if (!many) return one;
  const at = new Map<number, number>();
  for (const c of many) {
    const cheap = c.cheap && c.cheap.length > 0 ? new Set(c.cheap) : null, cheapCost = c.cheapCost ?? 0;
    for (const i of c.tiles) { const cost = cheap?.has(i) ? cheapCost : c.cost; if (cost > (at.get(i) ?? -1)) at.set(i, cost); }
  }
  const tiles = [...at.keys()], costs = tiles.map((i) => at.get(i)!);
  let most = 0;
  for (const c of costs) if (c > most) most = c;   // a loop: Math.max(...costs) overflows the stack on a very long list
  return { tiles, cost: most, costs };
}

/**
 * Walk-in places that are not a building (the marathon's finish, a trial): `tiles` to measure the walk from, `gates` the
 * roads walkers arrive at. Stations within leisure.event.walk.tiles get walking links to them, as at the stadium.
 */
export interface WalkVenue {
  tiles: readonly number[]; gates: readonly number[];
  /**
   * The station keeps its ordinary way out to the road for fans (the Herculean Games: a station by the arena must
   * still let off fans going on to the pool). Left out, fans who get off there can only walk in, as at the stadium.
   */
  openExit?: boolean;
}
/** Register walk-in places. Several providers may: walkVenues lists all of theirs. Returns a function that removes this one again. */
export function setWalkVenues(f: (world: World) => readonly WalkVenue[]): () => void {
  return addProvider(walkVenueProviders, f);
}
/** Every provider's walk-in places, in the order the providers registered (one provider with any: its own list). */
export function walkVenues(world: World): readonly WalkVenue[] {
  let one: readonly WalkVenue[] | null = null, many: WalkVenue[] | null = null;
  for (const f of walkVenueProviders) {
    const v = f(world);
    if (v.length === 0) continue;
    if (!one) one = v; else (many ??= [...one]).push(...v);
  }
  return many ?? one ?? NO_VENUES;
}
const NO_VENUES: readonly WalkVenue[] = [];

const retryFreeProviders: ((world: World, market: TrafficMarketKey) => boolean)[] = [];
/**
 * Register when a limited market's second try (trips a full door turned away, looking for another with room) judges
 * its reach on the uncongested time of the way, as the first try does (MarketDef.reachUncongested). The Herculean
 * Games: fans turned away at the nearer venue were judged on jammed times and stranded, leaving the farther one empty.
 * Off for everyone else (the marathon's finish doors use the same second try). Returns a function that removes it.
 */
export function setRetryReachUncongested(f: (world: World, market: TrafficMarketKey) => boolean): () => void {
  return addProvider(retryFreeProviders, f);
}
export function retryReachUncongested(world: World, market: TrafficMarketKey): boolean {
  for (const f of retryFreeProviders) if (f(world, market)) return true;
  return false;
}

const retryTryProviders: ((world: World, market: TrafficMarketKey) => number)[] = [];
/**
 * How many tries a limited market's turned-away trips get after the first (default 1): each further try leaves out
 * the places that filled on the one before. The Games: one per venue past the first, so on finals night the fans the
 * pool and the stadium turn away still reach the arena (with one try they ended at the second venue). 1 for everyone
 * else: the fair, the marathon and leisure are as before. Returns a function that removes the provider.
 */
export function setRetryTries(f: (world: World, market: TrafficMarketKey) => number): () => void {
  return addProvider(retryTryProviders, f);
}
export function retryTries(world: World, market: TrafficMarketKey): number {
  let n = 1;
  for (const f of retryTryProviders) n = Math.max(n, Math.floor(f(world, market)));
  return n;
}

/** Register when traffic results are held (the marathon's: from its first wave to its end). Several providers may: held if any says so. Returns a function that removes this one again. */
export function setTrafficHold(f: (world: World) => boolean): () => void {
  return addProvider(holdProviders, f);
}

/** Whether results an event would unfairly change are held at their value from before it. */
export function trafficHeld(world: World): boolean {
  for (const f of holdProviders) if (f(world)) return true;
  return false;
}

// ── After each whole round ──────────────────────────────────────────────────
// A round is spread over frames on a big city (TransitSystem.steps), and a limited market's doors are emptied and
// refilled in pieces: read between two pieces, a crowd count misses the trips still to come (up to a third of a
// stadium's fans for a frame or two). Counts for the screen are taken here instead, after every market's round is
// whole, and read from there. Display only: nothing the sim decides reads them.

export type RoundListener = (world: World, data: TrafficData) => void;
const roundListeners: RoundListener[] = [];

/** Call `f` after every whole round of the traffic pass. Returns a function that removes it again (for tests). */
export function onTrafficRound(f: RoundListener): () => void {
  roundListeners.push(f);
  return () => { const k = roundListeners.indexOf(f); if (k >= 0) roundListeners.splice(k, 1); };
}

/** The traffic system, at the end of each round: every market's doors and volumes are whole. */
export function trafficRoundDone(world: World, data: TrafficData): void {
  for (const f of roundListeners) f(world, data);
}

// ── Origins that are not zones ──────────────────────────────────────────────
//
// A market's trips normally start at developed zone tiles of `def.origin`. A
// BUILDING can send trips too (arrivals at an airport heading for the shops):
// it registers a trip provider, which is asked on every traffic pass for the
// road tiles its trips start from and how many. Those trips behave exactly
// like a zone's: they take the quickest way to the nearest door, fill it and
// spill. Trips with no way to a door (or beyond the market's reach) count as
// stranded. With no provider registered nothing changes.

/**
 * Called once per market per traffic pass. Call `add(roadTile, trips)` for
 * each source: a street or avenue tile (anything else is ignored) and the
 * trips per tick starting there (0 or less is ignored). Must be a pure
 * function of the world and the balance numbers, like a DoorProvider.
 *
 * With `railLevel` (a RAIL_ bit) the trips start on that level's track on the
 * tile instead: riders already on a train. Only an outside rail connection's
 * tile is taken (sim/connectionRail.ts), and only a market whose trips ride
 * can carry them; anywhere else they are ignored.
 *
 * With `railLevel` = ON_FREEWAY the trips start on the freeway over the tile:
 * cars driving in at an open freeway point. Only the lead tile of such a
 * point's pair is taken (connections.ts isFreewayEntryTile).
 */
export const ON_FREEWAY = 8;   // not a RAIL_ bit (1, 2, 4)

export type TripProvider = (world: World, market: MarketKey, add: (roadTile: number, trips: number, railLevel?: number) => void) => void;

const tripProviders: TripProvider[] = [];

/** Register a trip provider. Returns a function that removes it again (for tests). */
export function addTripProvider(provider: TripProvider): () => void {
  tripProviders.push(provider);
  return () => { const k = tripProviders.indexOf(provider); if (k >= 0) tripProviders.splice(k, 1); };
}

/** Whether any building can send trips at all. */
export function hasTripProviders(): boolean {
  return tripProviders.length > 0;
}

/** Every extra source of `market`'s trips, from every provider. */
export function extraTrips(world: World, market: MarketKey, add: (roadTile: number, trips: number, railLevel?: number) => void): void {
  for (const provider of tripProviders) provider(world, market, add);
}

/**
 * Trips served at one building's doors in one market on the last pass: what
 * arrived, up to the room, by the building's share of each door. `roads` are
 * its door tiles and `capacity` what it can take in total, as it told the
 * door provider. In road units: divide by marketWeight for trips.
 */
export function servedAtDoors(roads: readonly number[], field: { doorLoad: Float32Array; doorCap: Float32Array } | undefined, capacity: number): number {
  if (!field || !(capacity > 0) || roads.length === 0) return 0;
  const share = capacity / roads.length;
  let trips = 0;
  for (const ri of roads) {
    const cap = field.doorCap[ri];
    if (!(cap > 0)) continue;
    // A door may be shared (two buildings on one road, or one beside a zone): take this building's part of it.
    trips += Math.min(field.doorLoad[ri], cap) * Math.min(1, share / cap);
  }
  return trips;
}

/** Trips each origin level sends in this market. */
export function marketRate(def: MarketDef): number { return def.rate(); }

// A market's origin rate can be scaled by the state of the city (a stadium event's crowd grows
// and drains: sim/eventDays.ts). The owner of the market registers the scale; 1 if none.
const marketScales = new Map<MarketKey, (world: World) => number>();
export function setMarketScale(key: MarketKey, scale: (world: World) => number): void { marketScales.set(key, scale); }
/** What the trips this market's zones send are multiplied by right now (0 or more; 1 for most markets). */
export function marketScale(world: World, key: MarketKey): number {
  const f = marketScales.get(key);
  return f ? Math.max(0, f(world)) : 1;
}
/** Trips each destination level can take in this market. */
export function marketCapacity(def: MarketDef): number { return def.capacity(); }
/** Road each trip of this market takes up (1 unless the market says otherwise). */
export function marketWeight(def: MarketDef): number { const w = def.weight ? def.weight() : 1; return w > 0 ? w : 1; }
/** The furthest an origin may be from a door and still send trips (Infinity unless the market says otherwise). */
export function marketReach(def: MarketDef): number { const r = def.reach ? def.reach() : Infinity; return r > 0 ? r : Infinity; }

export interface TrafficMarket {
  def: MarketDef;
  field: TrafficField;     // the way to this market's destinations, with doors and prices
  // Trips passing through each node (road tile, or track tile + `tiles`).
  // Averaged over recent iterations, so where routes alternate the traffic
  // shows as split.
  volume: Float32Array;
}

/** A train station as traffic sees it. */
export interface StationTraffic {
  /** Tile index of the station building's anchor. */
  anchor: number;
  /** The streets and avenues it is entered from. Empty: no road, so nobody boards here. */
  roads: number[];
  /** Riders boarding here on the last iteration (trips, all markets). */
  boardings: number;
}

/** Rail traffic: what the trains carry. */
export interface RailTraffic {
  /**
   * Per track node (node − tiles; so plain tile index for ground track): riders the track
   * there carries before it counts as full; 0 where there is no track. Read it with railCapacity.
   */
  capacity: Float32Array;
  /** Every station, in world.buildings order. */
  stations: StationTraffic[];
  /** Riders boarding at all stations on the last iteration. */
  boardings: number;
  /** Stadium fans who got off at a station near the stadium and walked in, on the last iteration (leisure.event.walk). */
  eventWalkIn?: number;
  /** Per road tile: the event's fans who walked in from a station at this gate, on the last iteration. Undefined with no walk-in. */
  eventWalkAt?: Float32Array;
  /** Per road tile: trips (jobs, shopping and visitors together) that got off at a station near a landmark and walked in at this gate, on the last iteration (BALANCE.landmarks.stationWalk). Undefined with no such station. */
  landmarkWalkAt?: Float32Array;
  /** Per landmark with a station within a walk (its anchor tile): trips that walked in from a station, smoothed over the last few rounds (what Inspect shows). */
  landmarkByTrain?: Map<number, number>;
  /** Per landmark with a station within a walk (its anchor tile): how full the track at its fullest platform is (1 = rail.capacity). Absent with no such landmark. */
  landmarkLine?: Map<number, number>;
}

export interface TrafficData {
  /** Bumped every time the pass is recomputed. */
  version: number;
  /**
   * Tiles on the map. A node below this is a road tile; `tiles + i` is the ground track on
   * tile i, `2 × tiles + i` its elevated track and `3 × tiles + i` its subway (railNode);
   * `4 × tiles + i` is the freeway lead tile over tile i (freewayNode).
   * The tile of any node is `node % tiles`.
   */
  tiles: number;
  /** Rail traffic. Track volumes are in each market's `volume`, at railNode(d, i, level); see railVolume. */
  rail: RailTraffic;
  /** Every market, in MARKET_DEFS order. */
  markets: TrafficMarket[];
  // The same markets by name.
  shopping: TrafficMarket; // homes → commerce
  jobs: TrafficMarket;     // homes → industry
  goods: TrafficMarket;    // commerce → industry (shops fetching goods)
  exports: TrafficMarket;  // industry → seaport (all zero while no port takes exports)
  visitors: TrafficMarket; // homes → buildings that draw visitors (all zero while none takes them)
  leisure: TrafficMarket;  // homes and tourists → attractions (all zero while none stands on a road)
  event: TrafficMarket;    // fans → the stadium (all zero except on an event day)
  students: TrafficMarket; // homes → schools (all zero unless BALANCE.students is on)
  campus: TrafficMarket;   // homes and students from outside → the university (all zero unless on and one stands on a road)
  /** The way to the nearest developed homes (no trips follow it; used for accessibility). */
  toR: TrafficField;
  // What accessibility is measured on (TransitSystem). Each is one of the maps above unless a
  // building takes part in the shopping or jobs market, when it is a map of its own.
  /** Homes' way to the nearest shops / jobs, counting zones only (not doors that buildings add). */
  toShops: TrafficField;
  toJobs: TrafficField;
  /** Shops' way to the nearest customers: homes, or a building that sends shoppers (an airport). */
  toCustomers: TrafficField;
  /** Industry's way to the nearest workers: homes, or a building that sends job seekers. */
  toWorkers: TrafficField;
  /** False while the pass is still settling toward a stable assignment. */
  settled: boolean;
}

/** Nodes per tile of the traffic network: the road, the track on each rail level (ground, elevated, subway), then the freeway. */
export const NODES_PER_TILE = 5;
/** Which of a tile's nodes the freeway's lead line is (0 is the road, 1 to 3 the track). */
export const FREEWAY_SLOT = 4;
/** How many of a tile's nodes are track (slots 1 to 3). */
export const RAIL_SLOTS = 3;

/** The node of the freeway lead tile over tile `i`: `FREEWAY_SLOT × tiles + i`. */
export function freewayNode(d: TrafficData, i: number): number {
  return FREEWAY_SLOT * d.tiles + i;
}

/**
 * Whether cars drive on `node`: a road tile or a freeway lead tile. Every
 * other node is track, which only riders use. (`tiles` is TrafficData.tiles.)
 */
export function isCarNode(node: number, tiles: number): boolean {
  return node < tiles || node >= FREEWAY_SLOT * tiles;
}

/** Which of a tile's nodes the track of `level` is: 1 ground, 2 elevated, 3 subway (0 is the road). */
export function railSlot(level: number): number {
  return level === RAIL_ELEVATED ? 2 : level === RAIL_SUBWAY ? 3 : 1;
}

/** The node of the `level` track on tile `i` (ground by default): `railSlot(level) × tiles + i`. */
export function railNode(d: TrafficData, i: number, level: number = RAIL_GROUND): number {
  return railSlot(level) * d.tiles + i;
}

export function makeTrafficData(n: number): TrafficData {
  // Five nodes per tile: the road, the track on each of the three rail levels, and the freeway.
  const nn = NODES_PER_TILE * n;
  // Markets that have never carried trips all hold the same values, so they share one field and one volume
  // (~31 MB each on a Large map); TransitSystem gives a market its own copy the first time it carries trips.
  const idleField = makeTrafficField(nn), idleVolume = new Float32Array(nn);
  const markets = MARKET_DEFS.map((def): TrafficMarket => ({ def, field: idleField, volume: idleVolume }));
  const byKey = (key: MarketKey) => markets.find(m => m.def.key === key)!;
  const toR = makeTrafficField(nn);
  return {
    version: 0, markets, tiles: n, rail: { capacity: new Float32Array(RAIL_SLOTS * n), stations: [], boardings: 0 },
    shopping: byKey('shopping'), jobs: byKey('jobs'), goods: byKey('goods'), exports: byKey('exports'), visitors: byKey('visitors'), leisure: byKey('leisure'), event: byKey('event'), students: byKey('students'), campus: byKey('campus'),
    toR, toShops: byKey('shopping').field, toJobs: byKey('jobs').field, toCustomers: toR, toWorkers: toR, settled: false,
  };
}

export function makeTrafficField(n: number): TrafficField {
  return {
    dist: new Float32Array(n), parent: new Int32Array(n), order: new Int32Array(n), count: 0,
    doorCap: new Float32Array(n), doorLoad: new Float32Array(n), demandRatio: 0, demand: 0, stranded: 0, handicapped: false,
  };
}

/** Travel time from a road tile to the nearest destination on `field` (Infinity if none). */
export function travelTime(field: TrafficField, roadIdx: number): number {
  return field.dist[roadIdx];
}

/** Total trips through a road tile. */
export function trafficVolume(d: TrafficData, i: number): number {
  let v = 0;
  for (const m of d.markets) v += m.volume[i];
  return v;
}

/** Riders on the `level` track (ground by default) of tile `i`, all markets. */
export function railVolume(d: TrafficData, i: number, level: number = RAIL_GROUND): number {
  return trafficVolume(d, railNode(d, i, level));
}

/** Riders the `level` track on tile `i` carries before it counts as full; 0 where there is none. */
export function railCapacity(d: TrafficData, i: number, level: number = RAIL_GROUND): number {
  return d.rail.capacity[railNode(d, i, level) - d.tiles];
}

/** How full the `level` track on tile `i` is: riders ÷ capacity (1 = full; more is overloaded). 0 where there is no track. */
export function railLoad(d: TrafficData, i: number, level: number = RAIL_GROUND): number {
  const cap = railCapacity(d, i, level);
  return cap > 0 ? railVolume(d, i, level) / cap : 0;
}

/** Trips a freeway carries before it counts as full (the whole 2-wide freeway: only its lead line is a node). */
export function freewayCapacity(): number {
  const c = BALANCE.freeway.capacity;
  return c > 0 ? c : 1;
}

/**
 * The lead tile whose traffic freeway tile `i` shows: itself if it is a lead
 * tile, else a lead tile of its pair or corner block (a run never branches, so
 * every lead tile of a unit carries the same through traffic). -1 with no freeway.
 */
export function freewayLeadFor(world: World, i: number): number {
  if (!hasFreeway(world, i)) return -1;
  if (isFreewayLead(world, i)) return i;
  const lead = freewayUnit(world, i)[0];
  return lead !== undefined && isFreewayLead(world, lead) ? lead : -1;
}

/** Trips on the freeway over tile `i`, all markets. A partner tile shows its lead's. 0 with no freeway. */
export function freewayVolume(world: World, d: TrafficData, i: number): number {
  const lead = freewayLeadFor(world, i);
  return lead < 0 ? 0 : trafficVolume(d, freewayNode(d, lead));
}

/** How full the freeway over tile `i` is: trips ÷ capacity (1 = full). A partner tile shows its lead's. */
export function freewayLoad(world: World, d: TrafficData, i: number): number {
  return freewayVolume(world, d, i) / freewayCapacity();
}

// ── Joins between the freeway and the roads ─────────────────────────────────
//
// A freeway run joins nothing by itself: cars get on and off only where a join
// says so. The interchange pieces will be the joins (FREEWAY_DESIGN.md, phase
// 3). Until then a join provider is the only way onto a freeway, and nothing
// in the game registers one: tests and the bench do.

/**
 * Called when the traffic pass links the network. Call `add(leadTile,
 * roadTile, time)` for each join: a freeway lead tile, a road tile of any
 * class, and the time (in street tiles, 0 or more) passing between them
 * takes. It works both ways. Anything else is ignored. Must be a pure
 * function of the world: the pass re-links only when what it adds changes.
 */
export type FreewayJoinProvider = (world: World, add: (leadTile: number, roadTile: number, time: number) => void) => void;

const freewayJoinProviders: FreewayJoinProvider[] = [];

/** Register a freeway join provider. Returns a function that removes it again (for tests). */
export function addFreewayJoinProvider(provider: FreewayJoinProvider): () => void {
  freewayJoinProviders.push(provider);
  return () => { const k = freewayJoinProviders.indexOf(provider); if (k >= 0) freewayJoinProviders.splice(k, 1); };
}

/** Whether anything joins freeways to roads at all. */
export function hasFreewayJoinProviders(): boolean {
  return freewayJoinProviders.length > 0;
}

/** Every join, from every provider. */
export function freewayJoins(world: World, add: (leadTile: number, roadTile: number, time: number) => void): void {
  for (const provider of freewayJoinProviders) provider(world, add);
}

/** Trips a road tile of this class can carry before it counts as full. */
export function roadCapacity(roadClass: number): number {
  return BALANCE.roadClasses[roadClass]?.capacity ?? BALANCE.roadClasses[1].capacity;
}

/**
 * A road tile's load as the traffic overlay and the drawn cars show it: volume ÷
 * capacity, except at a level crossing (`groundTrack`), where the capacity is cut by
 * BALANCE.rail.crossing.overlayCut × the line's load (up to 1). Looks only.
 */
export function shownRoadLoad(d: TrafficData, i: number, roadClass: number, groundTrack: boolean): number {
  let cap = roadCapacity(roadClass);
  if (groundTrack) {
    const cut = BALANCE.rail.crossing.overlayCut;
    if (cut > 0) cap *= Math.max(0.05, 1 - cut * Math.min(1, railLoad(d, i)));
  }
  return trafficVolume(d, i) / cap;
}

/** Index of the tile's k-th cardinal neighbour (W, E, N, S), or -1 off the map. */
export function neighbourIndex(i: number, k: number, width: number, height: number): number {
  const x = i % width;
  if (k === 0) return x > 0 ? i - 1 : -1;
  if (k === 1) return x < width - 1 ? i + 1 : -1;
  if (k === 2) return i >= width ? i - width : -1;
  return i < width * (height - 1) ? i + width : -1;
}

/**
 * The adjacent street or avenue tile from which a zone tile's trips enter the
 * network for `field` (the one nearest the destination), or -1 if it has no
 * access road or none of them reaches a destination. Highways give no access.
 */
export function bestAccessRoad(world: World, zoneIdx: number, field: TrafficField): number {
  const { width, height } = world.grid;
  const roadClass = world.layers.roadClass;
  // A tile of a merged 2×2 lot with no road of its own goes out through its building's (sim/lots.ts).
  if (world.layers.lot[zoneIdx] !== 0) zoneIdx = doorTile(world, zoneIdx);
  let best = -1, bestDist = Infinity;
  for (let k = 0; k < 4; k++) {
    const ri = neighbourIndex(zoneIdx, k, width, height);
    if (ri < 0) continue;
    const rc = roadClass[ri];
    if (!isAccessRoad(rc)) continue;
    if (field.dist[ri] < bestDist) { bestDist = field.dist[ri]; best = ri; }
  }
  return best;
}
