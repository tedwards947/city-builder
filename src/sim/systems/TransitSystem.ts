// TransitSystem — flow-based traffic over the road network.
//
// There are no individual trips or routes. One ITERATION does this for each
// MARKET (see TrafficData.MARKET_DEFS):
//
//     shopping: homes → commerce     jobs: homes → industry
//     goods:    commerce → industry  (shops fetch goods from industry)
//     exports:  industry → seaports  (only while a connected port takes them)
//     visitors: homes → buildings that draw visitors (only while one takes them)
//     leisure:  homes and tourists → attractions (only while one stands on a road)
//     event:    fans → the stadium (only on an event day)
//
//   Buildings can also take or send trips in any market (BALANCE.transit
//   .buildings, sim/buildingTraffic.ts): their access roads are extra doors
//   or extra sources.
//
//   1. MAP. A flood over the road network gives every road tile its travel
//      time to the nearest destination of the market and the way there.
//      Crossing a tile costs 1 / speedMult of its road class, more when the
//      tile is congested, so avenues and highways are "shorter" and jams push
//      traffic elsewhere. A "door" is a road tile next to a developed
//      destination zone; its capacity is its zones' levels × the market's
//      capacity per level.
//
//   2. FLOW. Each developed origin tile puts (devLevel × trips rate) onto its
//      best adjacent road. Road tiles are then swept from farthest to nearest,
//      each handing its traffic on to the neighbours nearer the destination:
//      most to the best one, less to each the more of a detour it is. Traffic
//      ends at the first door it reaches.
//
//   3. PASS ON. A BUILDING's door (a school's jobs) is small. What arrives
//      there beyond its room drives on, from that door along the roads, to
//      the nearest zone door. So a building takes the trips it has room for
//      and the rest still reach the zones, on the road, as they would
//      without it.
//
//   4. SPILL. A door that got more trips than it has room for passes the
//      excess to other doors within SPILL_RADIUS road tiles that still have
//      room, nearest first — so a street of shops fills up along its length
//      instead of everything stopping at the first one. What still does not
//      fit stays at the door, which then shows as over capacity: the district
//      needs more shops (or jobs, or industry).
//
// Nothing in 2 to 4 feeds back, so they cannot oscillate. The one feedback is
// congestion → travel time → routes; it is kept calm by the smooth split in 2
// and by averaging, per tile, any volume that keeps changing. Iterations
// repeat until nothing moves much: a few per pass, more on the first pass,
// after a road edit and from recompute().
//
// Then: CONGESTION = volume / capacity of the road class, as a 0-255 byte,
// and ACCESSIBILITY per zone tile from travel time — homes look for the
// nearer of commerce or industry, commerce and industry look for homes.
// For homes only ZONES count: a building that takes shoppers or commuters (a
// school's staff, an airport) is a door for traffic but gives homes no
// accessibility. For commerce and industry a building that SENDS shoppers or
// job seekers (an airport's arrivals) counts like homes do.
// 255 = next door, falling linearly to 0 at BALANCE.transit.commuteMax.
// ZoneGrowthSystem uses it as a growth multiplier.
//
// Highways carry traffic but give no access: zones join the network only
// through streets and avenues (the same rule ZoneGrowthSystem uses).
//
// RAIL (RAIL_DESIGN.md). Every tile of track is a second NODE of the network,
// numbered tile + n, joined to the track tiles sim/rail.ts says it joins. A
// station is a portal: each of its access roads is tied to its platform, at
// BALANCE.rail.boardTime a crossing. The flood of a market whose trips are
// people (`rides`) may pass through portals, so a trip goes by train exactly
// when that is the faster way, and the sweep then puts it on the track
// instead of the roads. Freight markets never use a portal. Track has a
// capacity and slows when over it, as a road does; a 3-way or 4-way junction
// takes extra time and carries less; a level crossing slows the cars by how
// full the track is and the trains by how full the road is. Stations have no
// limit: the roads round them carry the riders. Riders boarding pay a fare.
// With no station that has a road, none of this runs.
//
// FREEWAYS (FREEWAY_DESIGN.md). Every LEAD tile of a freeway is a node too
// (the fifth of its tile), joined along the run's stored links only. Cars
// drive on it: it costs 1 / BALANCE.freeway.speedMult a tile and slows past
// free flow of BALANCE.freeway.capacity, as a road does. A run joins the roads
// only where a JOIN says so (TrafficData.FreewayJoinProvider; the interchange
// pieces, later). A join is a way between a road node and a lead node that
// every market may take, people and freight alike; a station's portal is for
// riders only. Nodes that cars use: isCarNode. With no join nothing drives on
// a freeway and the roads' results are unchanged.
//
// The maps and per-market volumes are published as `world.traffic` for the
// overlay, inspector and tuning panel.
//
// Runs every transit.flowInterval ticks while its inputs change or traffic is
// still settling, and at once when the road layer changes.

import { isAccessRoad, isLimitedAccess } from '../roadRules';
import { doorTile, levelWeight } from '../lots';
import { World } from '../World';
import { isLandmarkKind, landmarkRow } from '../landmarks';
import { runSteps, type Steps } from '../Scheduler';
import { isEntryTile, openFreeways, freewayEntryLead, connectionLocked } from '../connections';
import { isRailEntryTile } from '../connectionRail';
import { ROAD_NONE, ROAD_STREET, ZONE_R, ZONE_C, ZONE_I, RAIL_GROUND, RAIL_ELEVATED, RAIL_SUBWAY, BUILDING_SUBWAY_CROSS, BUILDING_FAIRGROUND, isStadiumKind } from '../constants';
import { railLinks, rampOther, isLevelCrossing, LINK_N, LINK_E, LINK_S, LINK_W } from '../rail';
import { hasPlatforms, platformLevel, rampLevel, shapeRoles, stationPlatform } from '../buildingShapes';
import { BALANCE } from '../../data/balance';
import { ordinanceModifier } from '../ordinances';
import {
  type TrafficData, type TrafficField, type MarketKey,
  makeTrafficData, makeTrafficField, marketRate, marketScale, marketCapacity, marketWeight, marketReach, NO_ZONE,
  neighbourIndex, roadCapacity, trafficVolume, travelTime,
  hasDoorProviders, extraDoors, hasTripProviders, extraTrips, NODES_PER_TILE, RAIL_SLOTS, FREEWAY_SLOT, railSlot,
  freewayCapacity, freewayJoins, hasFreewayJoinProviders, ON_FREEWAY, roadClosure, trafficHeld, trafficRoundDone, walkVenues, retryReachUncongested, type MarketDef } from '../TrafficData';
import { FREEWAY_PRESENT, FREEWAY_LEAD, FREEWAY_LINKS } from '../constants';
import { isFreewayPiece, freewayPieceLinks, freewayPieceJoined, freewayPieceNumbers } from '../freewayPieces';
import '../seaport';   // registers the seaports' doors with the markets
import '../buildingTraffic';   // registers the doors and trips of BALANCE.transit.buildings
import '../leisureTraffic';    // registers the attractions' doors and the tourists (LEISURE_DESIGN.md)
import '../eventDays';         // registers the stadium's event-day doors and fans
import '../students';          // registers the schools' and the university's doors and students from outside (prototype)

// Iteration control. Not balance: these only affect how fast traffic settles.
const ITERATIONS_FIRST_PASS = 24;   // first pass of a game, and recompute()
const ITERATIONS_AFTER_EDIT = 12;   // the player changed a road: settle it while they watch
const ITERATIONS_PER_PASS = 3;
/** The flood heap's first size; it doubles when full (_push). */
const HEAP_START = 1 << 16;
const ITERATIONS_MAX = 18;          // since the inputs last changed; then stop regardless
const AVERAGE_WINDOW = 20;          // rounds a tile that keeps changing is averaged over
const STABLE_LOAD = 0.01;           // a tile whose volume / capacity moved less than this did not change
const SETTLED_LOAD = 0.02;          // largest change in volume / capacity that still counts as settled
const RAIL_LEVELS = [RAIL_GROUND, RAIL_ELEVATED, RAIL_SUBWAY] as const;   // the level of node slots 1, 2, 3
const CONGESTION_CAP = 3;           // load ratio beyond which a tile gets no slower
const COST_EASE = 0.3;              // share of the way a tile's travel cost moves per round
const RAIL_COST_SETTLED = 0.01;     // a track or crossing cost this close to its target has arrived
// How strongly traffic prefers the shortest way: each tile of detour cuts a
// route's share by e^-ROUTE_SPREAD. Higher = closer to "everyone takes the
// single best route" (and jumpier); lower = traffic smeared over more routes.
const ROUTE_SPREAD = 1.5;
// How far (in road tiles) a full door's overflow looks for doors with room.
const SPILL_RADIUS = 12;

/**
 * A copy of `a` that writes only its non-zero entries into a new (zeroed) array. The browser commits a typed
 * array's memory a page at a time as it is written, so the parts of the copy that stay 0 cost nothing, as they
 * cost nothing in a market's own array before (slice() would write, and so commit, every page).
 */
/** In _handOnAtPortal's candidates: a walking link in to the stadium (not a station to board at). */
const WALK_IN = -2;

function copySparse<T extends Float32Array | Int32Array | Uint8Array>(a: T): T {
  const out = new (a.constructor as new (n: number) => T)(a.length);
  for (let i = 0; i < a.length; i++) { const v = a[i]; if (v !== 0 || Object.is(v, -0)) out[i] = v; }
  return out;
}

export class TransitSystem {
  /**
   * Road tiles from which the daily pass is spread over ticks (see update). Below it a pass is
   * cheap (under about 10 ms on a 20k city) and runs whole, as before. Not balance: tests lower it.
   */
  static stagedFromRoads = 2000;
  /**
   * After a road edit, the most a frame spends on the pass's rounds (refreshInFrames), in ms. At least
   * one round always runs, so a big city takes one round a frame and a small one several.
   */
  static frameBudgetMs = 6;
  /** The tick after a growth pass, when EconomySystem is at its dearest: a staged pass does no work on it. */
  static economyTick(tick: number): boolean {
    return (tick - 1) % BALANCE.growth.tickInterval === 0;
  }
  private _n = 0;
  private _data!: TrafficData;
  private _flow!: Float32Array;     // traffic being swept along one map
  private _raw!: Float32Array;      // one market's volumes this iteration, before averaging
  // Per market, per road tile: last iteration's raw volume, and for how many
  // rounds in a row it has been changing (see _merge).
  private _prev: Float32Array[] = [];
  private _unstable: Uint8Array[] = [];
  private _firstIteration = true;   // nothing to compare against yet
  private _room!: Float32Array;     // capacity left at each door
  private _catchUp = 0;              // extra passes still owed on the coming ticks (see update)
  private _stage = 0;                // a daily pass spread over ticks: 0 = none running, else in progress (see update)
  private _inSteps = false;          // update() is under way in steps and paused between two of them (see steps)
  private _afterEdit = false;        // the pass under way follows a road edit and is spread over frames (refreshInFrames)
  private _iterLeft = 0;             // rounds the running pass may still take
  private _wasOpen: boolean[] = [];  // per market: whether buildings gave it doors on the last pass (see MarketDef.occasional)
  private _bldCap!: Float32Array;   // the part of each door's capacity that buildings added, this market
  private _doorStart!: Float32Array; // the handicap of each building door, this market (see DoorProvider)
  private _steerStart!: Float32Array; // the steering part of each door's handicap, this market (DoorProvider `steer`)
  private _rootStart: Float32Array | null = null;   // _reachTimes: each node's door handicap (scratch)
  private _reachTime: Float32Array | null = null;   // _reachTimes: the times the reach is judged on (scratch)
  private _onward!: Float32Array;   // trips leaving full building doors for the zones (see _passOn)
  // Scratch for one market's round: the way to its zone doors only (_passOn), or a limited market's second
  // try (_retry). A market needs one or the other, never both, and each floods it afresh.
  private _route: TrafficField | null = null;
  // A limited market (see MarketDef.limited): the second try's trips, each node's door,
  // what each door is wanted for, and the doors that are full.
  private _retryFlow: Float32Array | null = null;
  private _doorOf: Int32Array | null = null;
  private _doorWant: Float32Array | null = null;
  private _placeRoom: Float32Array | null = null;
  private _doorShut: Uint8Array | null = null;
  // A limited market with limitedAtEntriesOnly: the doors that are not limited (a seaport's), this market.
  private _unlimitedDoor: ((roadTile: number) => boolean) | undefined;
  private _cost!: Float32Array;     // travel cost per road tile this iteration
  // Per road class byte: travel cost per tile (1 / speedMult). Refreshed each pass.
  private readonly _classCost: number[] = [0, 1, 1, 1];
  // Binary min-heap for the floods (lazy deletion).
  private _heapKey!: Float32Array;
  private _heapId!: Int32Array;
  private _heapSize = 0;
  // The bucket queue (TransitSystem.floodQueue = 'bucket', the default): see _qPush.
  private _sortKey = new Float32Array(0);     // the travel times in `order`'s order, for the sort after a bucket flood
  private _bHead: Int32Array | null = null;   // per bucket: its first entry, -1 = empty
  private _bNext = new Int32Array(0);         // per entry: the next in its bucket
  private _bId = new Int32Array(0);
  private _bKey = new Float32Array(0);
  private _bCount = 0;                        // entries made this flood
  private _bLive = 0;                         // entries still in the buckets
  private _bCur = 0;                          // the lowest bucket that may hold one
  private _bMax = -1;                         // the highest bucket used this flood
  private _bInv = 0;                          // 1 / a bucket's width
  private _bLimitKey = 0;                     // keys from here up go to the heap; 0 = the heap takes everything
  // Breadth-first search state for _spill.
  private _bfsQueue!: Int32Array;
  private _bfsFrom!: Int32Array;    // tile each visited tile was reached from
  private _bfsSeen!: Uint32Array;   // search number that last visited the tile
  private _bfsSteps!: Uint8Array;
  private _bfsRun = 0;
  // Hash of the roads and zones, of the roads alone, and the tuning values, at the last pass.
  private _lastInputHash = NaN;
  private _lastRoadHash = NaN;
  private _lotAccessTable: Int32Array | null = null;   // see _lotAccess
  private _spare: { dist: Float32Array; parent: Int32Array; order: Int32Array; doorCap: Float32Array } | null = null;   // see _floodSteps
  private _lotAccessStale = true;
  private _lotAccessFor = -1;
  private _roadTilesMemo: { world: World | null; layout: number; edits: number; hash: number } = { world: null, layout: -1, edits: -1, hash: 0 };
  private _lastTuning = '';
  private _iter = 0;                // iterations since the inputs last changed
  // Tile lists set at the start of each pass. Everything after that loops
  // over these, so a pass costs in proportion to the built-up area, not to
  // the size of the map.
  private _roads!: Int32Array;      // road tiles (world.index's list)
  private _roadCount = 0;
  private _lots!: Int32Array;       // developed, non-abandoned zone tiles
  private _lotCount = 0;
  private _fresh = true;            // no pass has run yet
  private _tripsScale = 1;          // ordinance multiplier on trips, read once per pass
  // For each road tile, its four neighbours (W, E, N, S) that are also road
  // tiles, -1 where there is none: _nb[4 * tile + k]. Rebuilt when the road
  // layer changes, so the floods, sweeps and spills step along the network
  // without working out and checking each neighbour again.
  private _nb!: Int32Array;
  private _nbStale = true;
  // Per market: how many doors and how many sources of trips buildings added
  // on this pass, and whether the market is switched off and holding nothing
  // (a market no zone receives, with no building door or no trips: it is then
  // skipped altogether).
  private _extraDoorCount: number[] = [];
  private _extraTripCount: number[] = [];
  // The way to the nearest shops and jobs counting zones only, for
  // accessibility. Made and filled only while buildings add doors to the
  // shopping or jobs market; otherwise the market's own map is the same thing.
  private _zoneShops: TrafficField | null = null;
  private _zoneJobs: TrafficField | null = null;
  // The way to the nearest customers (for shops) and workers (for industry):
  // homes plus buildings that send shoppers / job seekers. Made and filled
  // only while a building sends such trips; otherwise it is the way to homes.
  private _customers: TrafficField | null = null;
  private _workers: TrafficField | null = null;
  private _idle: boolean[] = [];
  /** Whether market k has its own arrays yet (_adopt); until then it shares the never-used markets' ones. */
  private _own: boolean[] = [];
  /** Off: every market gets its own arrays at once, as before (tests compare the two). */
  static shareIdleMarkets = true;
  /** How many nodes a step of a flood takes off its heap (_floodSteps). A test sets it low to pause inside small floods. */
  static floodPopsAStep = 4096;
  // ── Rail ──
  // Track nodes (tile + n), and every node the list-based loops must visit:
  // the roads, then the track nodes (the road list itself while there is no track).
  private _railNodes = new Int32Array(0);
  private _railCount = 0;
  private _railEver = false;        // track nodes have held values that may need wiping
  private _allNodes = new Int32Array(0);
  private _nodes!: Int32Array;
  private _nodeCount = 0;
  // Per track node, indexed node − n (so by plain tile index for ground track):
  private _railKind!: Uint8Array;   // how many track tiles of its level it joins (3, 4 = a junction)
  private _railCap!: Float32Array;  // its capacity (the published data.rail.capacity)
  private _railExtra!: Float32Array; // time a level crossing adds to it this iteration (ground track only)
  private _railJam!: Float32Array;   // the jam time that is part of its cost now
  private _railRamp!: Uint8Array;    // 1 = the high or deep end of a ramp: passing it takes rail.rampTime longer
  private _crossings: number[] = []; // tiles that are level crossings
  private _closed: readonly number[] = [];   // road tiles closed this pass (a marathon's course: TrafficData.roadClosure)
  private _closedCost = 0;                    // what entering one adds, in cost units
  private _closedCosts: readonly number[] | null = null;   // several closures on at once: each tile's own (RoadClosure.costs), in step with _closed
  private _closedOn: number[] = [];           // the tiles the extra is on in _cost now, and how much (to take it off again)
  private _closedAdded: number[] = [];
  private _cheap: Set<number> | null = null;  // tiles of the closure that cost _cheapCost instead (TrafficData.RoadClosure.cheap)
  private _cheapCost = 0;
  private _wasClosed = false;                 // a closure on the last pass: a change settles like a road edit
  private _accessWritten = false;             // accessibility has been worked out at least once on this map (see trafficHeld)
  private _crossSaved: number[] = [];
  private _fwEntry: number[] = [];             // the lead tiles of open freeway points' pairs: doors and trips may be on their freeway nodes
  // Portals: station access road ↔ platform node, both ways, as linked lists per node.
  private _xHead!: Int32Array;      // first portal out of each node, -1 = none
  private _xNext: number[] = [];
  private _xTo: number[] = [];
  private _xStation: number[] = []; // index into data.rail.stations
  private _xCount = 0;
  private _useRail = false;         // the flood and sweep under way may pass through station portals
  private _usePortals = false;      // … or through any portal at all: a station's (riders) or a freeway join (everyone)
  private _stationPortals = 0;      // how many of the portals are stations'
  private _xTime: number[] = [];    // a freeway join's time; a station's portal takes rail.boardTime instead
  // ── Walking in to the stadium (BALANCE.leisure.event.walk) ──
  // A station within walk.tiles of the stadium has a walking link from each of its platform nodes to the
  // stadium's nearest road gates. Only the stadium's fans use it, only to get off (never to board), and only
  // into a gate that is a door of the pass under way. A fan who gets off at such a station always walks: the
  // station's ordinary way out onto its streets is closed to fans. What walks in is counted at the road gate
  // like any other fan (one pool of seats) and taken off that gate tile's traffic: walkers load no street.
  private _xWalk: number[] = [];    // per portal: ≥ 0 = a walking link, the time it adds to boardTime; −1 = not one
  private _xWalkTag: number[] = []; // per portal: 0 = a link to the stadium or fairground; a link to a landmark has the bits of the markets it takes (1 jobs, 2 shopping, 4 visitors)
  private _walkTag = 0;             // which links the market under way may use: 0 the event's; 1, 2 or 4 the landmarks' for jobs, shopping or visitors
  // The riders' head start to a landmark (BALANCE.landmarks.stationHeadStart; see _lmPrepare).
  private _lms: { anchor: number; roads: number[]; tiles: readonly number[]; share: [number[], number[]]; takes: [boolean, boolean]; links: { e: number; gate: number; node: number; time: number }[] }[] = [];
  private _lmHead = new Map<number, [number, number]>();   // per landmark (anchor tile): its head start now, for jobs and for shopping
  private _xLm: number[] = [];      // per portal: for a walking link to a landmark, the landmark's place in _lms (-1 on every other portal)
  private _candLm: number[] = [];   // per candidate of _handOnAtPortal: its _xLm
  private _xH: number[] = [];       // per portal: the head start on this walking link, for the market under way (0 on every other portal)
  private _lmNode = new Uint8Array(0);   // per node: 1 = a platform with a head start, this market (nobody boards there: _floodRun)
  private _lmShift = 0;             // what every door's start is raised by in this market's flood, so the head start is never below 0 (taken off again after)
  private _lmSeed = false;          // the flood under way is the market's own (not _passOn's or a retry's)
  private _lmSlot = -1;             // 0 jobs, 1 shopping, -1 any other market
  private _sweepLoad: Float32Array | null = null;   // the doorLoad of the sweep under way
  private _lmLinks = 0;             // how many landmark walking links there are
  private _lmDone = new Float32Array(0);     // _lmAt as it stood at the end of the last whole round
  private _lmWorld: World | null = null;     // the world _lmHead was read from
  private _lmAt = new Float32Array(0);       // per gate road: trips that walked in to a landmark there, this iteration (all three markets)
  private _walkOn = false;          // the market under way may use walking links (the stadium's fans; or a landmark's workers, shoppers and visitors)
  private _walkNode = new Uint8Array(0);     // 1 = a platform node with walking links
  private _walkLinked = new Uint8Array(0);   // 1 = a platform node with fans' walking links, its way out open or not (see _flood)
  private _linkVenue = new Int32Array(0);    // per platform node: a bit for each walk-in place its fans' walking links reach
  private _gateVenue = new Int32Array(0);    // per road tile: a bit for each walk-in place it is a gate of
  private _gateTiles: number[] = [];         // the road tiles with a _gateVenue bit (to clear them)
  private _walkNodes: number[] = [];         // those nodes (to clear the flags)
  private _walkIn = new Float32Array(0);     // per gate road: traffic that walked in on this sweep (not yet taken off the tile)
  private _walkAt = new Float32Array(0);     // per gate road: fans on foot standing at this gate, this iteration (they go round to another gate on foot, _spill)
  private _eventWalk = new Float32Array(0);  // the event market's _walkAt once its round is done (copied at the end of the round as eventWalkAt)
  private _eventWalkDone = new Float32Array(0);
  private _eventWalkOn = false;
  private _openWalks = 0;                    // platforms with walking links that keep their road exit (WalkVenue.openExit)
  private _walkFans = 0;                     // fans who walked in, this iteration
  private _xTransfers: number[] = [];   // the portals that are a cross station's change of line: their time is rail.crossStation.transferTime
  private _boardTime = 0;
  // ── Freeways ──
  // Lead tiles' nodes (FREEWAY_SLOT × n + tile). Listed again only when the freeway layer changes.
  private _fwNodes = new Int32Array(0);
  private _fwCount = 0;
  private _fwEver = false;          // freeway nodes have held values that may need wiping
  private _fwVersion = -1;          // world.freewayVersion the list was made from
  private _fwJoins = 0;             // joins between a lead node and a road node
  private _fwCap = 1;               // BALANCE.freeway.capacity, read once per pass
  private _fwLeads = 0;             // how many of _fwNodes are lead tiles; the rest are interchange pieces
  // Interchange pieces (sim/freewayPieces.ts): one node each, on its anchor tile's freeway slot.
  private _pieceKind!: Uint8Array;  // per tile: the building kind of the piece whose node is there, 0 = none (a lead tile's node, or nothing)
  private _pieceTiles: number[] = [];
  private readonly _pcCap: number[] = [];    // per piece kind: capacity and delay, read once per pass
  private readonly _pcTime: number[] = [];
  private _lastPieceRoads = '';     // the road classes the pieces may join, at the last pass
  private _railEasing = false;      // a track or crossing cost is still on its way to its new value
  private _curWeight = 1;           // road taken up per trip of the market being swept
  private _stBoard = new Float32Array(0);   // riders boarding per station, this iteration
  private readonly _candTo = new Int32Array(16);
  private readonly _candW = new Float32Array(16);
  private readonly _candSt = new Int32Array(16);

  /**
   * The daily pass is spread over ticks (owner 2026-11-29: a hitch each game day on a big
   * city): the tick it falls due checks the inputs and runs one round, each following tick
   * one more round, and the tick after the last round works out the way to homes, shops and
   * jobs, congestion and accessibility. Same rounds as one pass, about a quarter of the
   * work per tick. The first pass of a game still runs whole; if the roads change while a
   * pass is under way, the pass is finished at once with the roads as they are now. Only from
   * TransitSystem.stagedFromRoads road tiles: a smaller city's pass runs whole, as before.
   * A stage waits out the tick after each growth pass (ticks 1 and 5 of a day), when
   * EconomySystem's running costs re-read the grown city (about 20 ms on fullcity), so no tick
   * carries both (PM 2026-11-29).
   */
  update(world: World): void { runSteps(this.steps(world)); }

  /**
   * update() in steps (System.steps), so a pass or a round does not hold a frame on a big city: a pause after
   * each market's round and after each flood of the pass's end. A market's maps are whole at every pause.
   * While paused, refreshInFrames does nothing (no road can have changed: an edit runs the tick out first).
   */
  *steps(world: World): Steps {
    this._inSteps = true;
    try { yield* this._updateSteps(world); } finally { this._inSteps = false; }
  }

  private *_updateSteps(world: World): Steps {
    const due = world.tick % BALANCE.transit.flowInterval === 0;
    if (this._afterEdit && this._stage > 0) {
      // A pass after a road edit is being spread over frames: it stands in for this tick's work, a
      // due daily pass included (it is the fresher one). Roads changed again: start it over.
      if (this._n !== world.grid.width * world.grid.height) { this._afterEdit = false; yield* this._runSteps(world, ITERATIONS_PER_PASS, false); return; }
      if (this._roadHash(world) !== this._lastRoadHash) { this._startAfterEdit(world); return; }
      if (this._iterLeft > 0 && !this._data.settled) yield* this._stepSteps(world);
      else { this._stage = 0; this._afterEdit = false; yield* this._finishSteps(world); }
      return;
    }
    if (this._stage > 0) {
      if (due || this._n !== world.grid.width * world.grid.height || this._roadHash(world) !== this._lastRoadHash) {
        // Roads changed under the pass (or the next one is due already): settle it in full now.
        yield* this._runSteps(world, ITERATIONS_PER_PASS, false);
        return;
      }
      if (TransitSystem.economyTick(world.tick)) return;
      if (this._iterLeft > 0 && !this._data.settled) yield* this._stepSteps(world);
      else { this._stage = 0; yield* this._finishSteps(world); }
      return;
    }
    if (!due) {
      // Catching up after an occasional market started or stopped (see _begin): a few rounds on
      // each of the next ticks, so the work is spread over frames instead of landing in one.
      if (this._catchUp > 0) { this._catchUp--; yield* this._runSteps(world, ITERATIONS_PER_PASS, false); }
      return;
    }
    // The first pass of a game settles with many rounds: whole, so a loaded city has traffic at once.
    // A small road network runs whole too: its pass is cheap.
    if (this._fresh || this._n !== world.grid.width * world.grid.height || world.index.roadCount < TransitSystem.stagedFromRoads) {
      yield* this._runSteps(world, ITERATIONS_PER_PASS, false);
      return;
    }
    if (!(yield* this._beginSteps(world, ITERATIONS_PER_PASS, false))) return;
    yield;
    this._stage = 1;
    if (this._iterLeft > 0 && !this._data.settled) yield* this._stepSteps(world);
  }

  /** Recompute now, whatever the tick, and iterate until settled (used by the tuning panel). */
  recompute(world: World): void {
    this._run(world, ITERATIONS_FIRST_PASS, true);
  }

  /**
   * Call every frame. If the road layer has changed since the last pass (the
   * player built, upgraded or bulldozed a road, or undid one), run a pass
   * straight away — also while paused — instead of waiting for the next
   * traffic tick. Cheap when nothing changed: one pass over the road list.
   */
  refreshIfRoadsChanged(world: World): void {
    if (this._n !== world.grid.width * world.grid.height) return; // no pass has run yet
    if (this._roadHash(world) === this._lastRoadHash) return;
    this._afterEdit = false;
    this._run(world, ITERATIONS_AFTER_EDIT, false);
  }

  /**
   * Call every frame (main.ts): what refreshIfRoadsChanged does, spread over frames, so deleting
   * roads in quick succession does not stall the game (owner 2026-12-01; a whole pass was about
   * 110 ms on fullcity). A road edit starts the pass (it reads the inputs, about 8 ms on fullcity);
   * each following frame runs its rounds, as many as fit in `frameBudgetMs` (at least one); the
   * frame after the last round works out the way, congestion and accessibility and publishes.
   * Another edit before then starts it over, so a burst of edits ends in one finished pass, about
   * 0.25 s after the last one on fullcity. Also while paused. A city with fewer than
   * `stagedFromRoads` road tiles runs the pass whole at once, as before: it is cheap.
   */
  refreshInFrames(world: World, now: () => number = () => performance.now()): void {
    if (this._inSteps) return;   // the tick's own work on traffic is part done: leave it be until it ends
    if (this._n !== world.grid.width * world.grid.height) return; // no pass has run yet
    if (this._roadHash(world) !== this._lastRoadHash) {
      if (world.index.roadCount < TransitSystem.stagedFromRoads) this.refreshIfRoadsChanged(world);
      else this._startAfterEdit(world);
      return;
    }
    if (!this._afterEdit || this._stage === 0) return;
    if (this._iterLeft > 0 && !this._data.settled) {
      const t0 = now();
      do this._step(world); while (this._iterLeft > 0 && !this._data.settled && now() - t0 < TransitSystem.frameBudgetMs);
      return;
    }
    this._finishAfterEdit(world);
  }

  /** Whether a pass after a road edit is still being spread over frames (its traffic is not published yet). */
  get settlingAfterEdit(): boolean { return this._afterEdit && this._stage > 0; }

  /** Start a pass after a road edit, replacing any pass under way; its rounds follow on the next frames. */
  private _startAfterEdit(world: World): void {
    this._stage = 0;
    this._afterEdit = false;
    if (!this._begin(world, ITERATIONS_AFTER_EDIT, false)) return;
    this._stage = 1;
    this._afterEdit = true;
  }

  private _finishAfterEdit(world: World): void {
    this._stage = 0;
    this._afterEdit = false;
    this._finish(world);
  }

  /** Hash of where the roads are and what class each is. */
  private _roadHash(world: World): number {
    const roadClass = world.layers.roadClass;
    const { roads, roadCount } = world.index;
    // The road tiles' part is remembered while nothing has been built, cleared or marked dirty (in the game:
    // World.indexOnChange). It is called every frame, and was ~2.7 ms a frame on a full Large map.
    const memo = this._roadTilesMemo;
    let h: number;
    if (world.indexOnChange && memo.world === world && memo.layout === world.layoutVersion && memo.edits === world.grid.edits) h = memo.hash;
    else {
      h = 0x811c9dc5 | 0;
      for (let k = 0; k < roadCount; k++) {
        const i = roads[k];
        h = Math.imul(h ^ i, 0x9e3779b1);
        h = Math.imul(h ^ roadClass[i], 0x85ebca6b);
        h ^= h >>> 15;
      }
      memo.world = world; memo.layout = world.layoutVersion; memo.edits = world.grid.edits; memo.hash = h;
    }
    // Track, and the stations (a station cleared or brought back changes no track). Likewise the
    // freeway's interchange pieces, which matter only once a freeway has been laid.
    const rails = world.railVersion !== 0, freeways = world.freewayVersion !== 0;
    if (rails || freeways) {
      if (rails) h = Math.imul(h ^ world.railVersion, 0x9e3779b1);
      const width = world.grid.width;
      for (const b of world.buildings) {
        // The stadium and the fairground too (sim/countyFair.ts): the stations near one get their walking
        // links when it is placed and lose them when it is cleared (a stadium built after its station had none until the next road edit).
        if (!(rails && (platformLevel(b.kind) !== 0 || rampLevel(b.kind) !== 0 || isStadiumKind(b.kind) || b.kind === BUILDING_FAIRGROUND || isLandmarkKind(b.kind))) && !(freeways && isFreewayPiece(b.kind))) continue;
        h = Math.imul(h ^ (b.ty * width + b.tx), 0x9e3779b1);
        h = Math.imul(h ^ (b.kind * 4 + ((b.rot ?? 0) & 3)), 0x85ebca6b);
        h ^= h >>> 15;
      }
    }
    // Walk-in places that are not buildings (the marathon's finish, a trial): their gates link stations like a venue's.
    if (rails) for (const v of walkVenues(world)) for (const g of v.gates) { h = Math.imul(h ^ (g + 0x6a09e667), 0x9e3779b1); h ^= h >>> 15; }
    // Freeways, and what joins them to the roads.
    if (world.freewayVersion !== 0) {
      h = Math.imul(h ^ world.freewayVersion, 0x85ebca6b);
      // Freeway points at the edge (a point added or removed changes where trips may enter).
      for (const c of world.connections) if (c.kind === 'freeway') h = Math.imul(h ^ (c.tile + 1) ^ (connectionLocked(world, c) ? 0x40000000 : 0), 0x9e3779b1);   // a point opening counts as a road edit
      if (hasFreewayJoinProviders()) {
        freewayJoins(world, (lead, road, time) => {
          h = Math.imul(h ^ lead, 0x9e3779b1);
          h = Math.imul(h ^ road, 0x85ebca6b);
          h = Math.imul(h ^ Math.round(time * 1000), 0x9e3779b1);
          h ^= h >>> 15;
        });
      }
    }
    return h ^ roadCount;
  }

  /** A whole pass in this tick (a road edit, recompute, the first pass): replaces any pass under way. */
  private _run(world: World, rounds: number, force: boolean): void { runSteps(this._runSteps(world, rounds, force)); }

  private *_runSteps(world: World, rounds: number, force: boolean): Steps {
    this._stage = 0;
    this._afterEdit = false;
    if (!(yield* this._beginSteps(world, rounds, force))) return;
    yield;
    while (this._iterLeft > 0 && !this._data.settled) yield* this._stepSteps(world);
    yield* this._finishSteps(world);
  }

  /** One round of the pass under way. */
  private _step(world: World): void { runSteps(this._stepSteps(world)); }

  private *_stepSteps(world: World): Steps {
    this._iterLeft--;
    const moved = yield* this._iterateSteps(world);
    this._iter++;
    if (!moved || this._iter >= ITERATIONS_MAX) this._data.settled = true;
  }

  /** Read the inputs and decide the pass: false when nothing changed and traffic has settled. */
  private _begin(world: World, rounds: number, force: boolean): boolean { return runSteps(this._beginSteps(world, rounds, force)); }

  /** The start of a pass: has anything it reads changed? If so, the road links are made again. In steps (System.steps). */
  private *_beginSteps(world: World, rounds: number, force: boolean): Steps<boolean> {
    const { width, height } = world.grid;
    const n = width * height;

    if (this._n !== n) {
      this._n = n;
      this._data = makeTrafficData(n);
      // Five nodes per tile (its road, its track on each rail level and its freeway) for everything a flood or sweep touches.
      const nn = NODES_PER_TILE * n;
      this._flow = new Float32Array(nn);
      this._raw = new Float32Array(nn);
      this._room = new Float32Array(nn);
      this._bldCap = new Float32Array(n);
      this._doorStart = new Float32Array(n);
      this._steerStart = new Float32Array(n);
      this._onward = new Float32Array(nn);
      this._route = null;
      this._spare = null;
      this._retryFlow = null; this._doorOf = null; this._doorWant = null; this._placeRoom = null; this._doorShut = null;
      this._cost = new Float32Array(nn);
      // The flood's heap grows as it needs to (_push), so it holds what the biggest flood so far needed.
      this._heapKey = new Float32Array(HEAP_START);
      this._heapId = new Int32Array(HEAP_START);
      this._railKind = new Uint8Array(RAIL_SLOTS * n);
      this._railCap = this._data.rail.capacity;
      this._railExtra = new Float32Array(RAIL_SLOTS * n);
      this._railJam = new Float32Array(RAIL_SLOTS * n);
      this._railRamp = new Uint8Array(RAIL_SLOTS * n);
      this._xHead = new Int32Array(nn).fill(-1);
      this._xNext.length = 0; this._xTo.length = 0; this._xStation.length = 0; this._xTime.length = 0; this._xWalk.length = 0; this._xWalkTag.length = 0; this._xH.length = 0; this._xLm.length = 0; this._xCount = 0;
      this._stationPortals = 0; this._fwJoins = 0;
      this._crossings.length = 0;
      this._railCount = 0;
      this._railEver = false;
      this._fwCount = 0;
      this._fwLeads = 0;
      this._fwEver = false;
      this._fwVersion = -1;
      this._pieceKind = new Uint8Array(n);
      this._pieceTiles.length = 0;
      this._bfsQueue = new Int32Array(n);
      this._bfsFrom = new Int32Array(n);
      this._bfsSeen = new Uint32Array(n);
      this._bfsSteps = new Uint8Array(n);
      this._lots = new Int32Array(n);
      // Markets that have never carried trips share these, as they share their field and volume (makeTrafficData).
      const idlePrev = new Float32Array(nn), idleUnstable = new Uint8Array(nn);
      this._prev = this._data.markets.map(() => idlePrev);
      this._unstable = this._data.markets.map(() => idleUnstable);
      this._own = this._data.markets.map(() => false);
      if (!TransitSystem.shareIdleMarkets) for (let k = 0; k < this._own.length; k++) this._adopt(k);
      this._extraDoorCount = this._data.markets.map(() => 0);
      this._extraTripCount = this._data.markets.map(() => 0);
      this._wasOpen = this._data.markets.map(() => false);
      this._idle = this._data.markets.map(() => false);
      this._firstIteration = true;
      this._lastInputHash = NaN;
      this._fresh = true;
      this._accessWritten = false; this._wasClosed = false; this._closedOn.length = 0; this._closedAdded.length = 0;
      this._nb = new Int32Array(nn * 4);
      this._nbStale = true;
      this._zoneShops = null;
      this._zoneJobs = null;
      this._customers = null;
      this._workers = null;
    }

    const zone      = world.layers.zone;
    const dev       = world.layers.devLevel;
    const abandoned = world.layers.abandoned;
    const T = BALANCE.transit;
    const data = this._data;

    // Has anything the pass reads changed? The hash takes in each tile's
    // position: a plain sum misses changes that cancel out (a road moved, one
    // zone growing as another shrinks).
    // Roads and zoned tiles come from the shared index; the list of
    // developed lots is built here while hashing them.
    const { roads, roadCount, zoned, zonedCount } = world.index;
    const lots = this._lots;
    let lotCount = 0;
    const roadHash = this._roadHash(world);
    let h = roadHash;
    for (let q = 0; q < zonedCount; q++) {
      const i = zoned[q];
      const live = dev[i] > 0 && abandoned[i] === 0;
      h = Math.imul(h ^ i, 0x9e3779b1);
      h = Math.imul(h ^ (zone[i] | (dev[i] << 8) | (live ? 1 << 24 : 0)), 0x85ebca6b);
      h ^= h >>> 15;
      if (live) lots[lotCount++] = i;
    }
    h ^= zonedCount;
    yield;
    // Doors that buildings add to a market (a seaport) are an input too.
    if (hasDoorProviders()) {
      for (let k = 0; k < data.markets.length; k++) {
        this._extraDoorCount[k] = 0;
        extraDoors(world, data.markets[k].def.key, (ri, cap, handicap = 0) => {
          if (cap > 0) this._extraDoorCount[k]++;
          h = Math.imul(h ^ (ri * 4 + k), 0x9e3779b1);
          h = Math.imul(h ^ Math.round(cap * 1000), 0x85ebca6b);
          if (handicap > 0) h = Math.imul(h ^ Math.round(handicap * 1000), 0x9e3779b1);
          h ^= h >>> 15;
        });
      }
    }
    // So is a scale on a market's trips (a stadium event's crowd growing and draining).
    for (let k = 0; k < data.markets.length; k++) {
      const s = marketScale(world, data.markets[k].def.key);
      if (s !== 1) { h = Math.imul(h ^ (Math.round(s * 1000) * 8 + k), 0x9e3779b1); h ^= h >>> 15; }
    }
    // So are closed roads (a marathon's course while a wave is on).
    const closure = roadClosure(world);
    this._closed = closure ? closure.tiles : [];
    this._closedCost = closure ? closure.cost : 0;
    this._closedCosts = closure?.costs ?? null;
    if (this._closedCosts) for (const c of this._closedCosts) { h = Math.imul(h ^ Math.round(c * 1000), 0x27d4eb2f); h ^= h >>> 15; }
    this._cheap = closure?.cheap && closure.cheap.length > 0 ? new Set(closure.cheap) : null;
    this._cheapCost = closure?.cheapCost ?? 0;
    if (this._cheap) { for (const i of this._cheap) { h = Math.imul(h ^ (i + 0x2c1b3c6d), 0x9e3779b1); h ^= h >>> 15; } h = Math.imul(h ^ Math.round(this._cheapCost * 1000), 0x85ebca6b); }
    if (closure) {
      for (const i of closure.tiles) { h = Math.imul(h ^ (i + 0x51ed27), 0x9e3779b1); h ^= h >>> 15; }
      h = Math.imul(h ^ Math.round(closure.cost * 1000), 0x85ebca6b);
    }
    // So are the trips buildings send (arrivals at an airport).
    if (hasTripProviders()) {
      for (let k = 0; k < data.markets.length; k++) {
        this._extraTripCount[k] = 0;
        extraTrips(world, data.markets[k].def.key, (ri, trips, railLevel = 0) => {
          if (!(trips > 0)) return;
          this._extraTripCount[k]++;
          h = Math.imul(h ^ (ri * 8 + k + railLevel * 0x1000000), 0x9e3779b1);
          h = Math.imul(h ^ Math.round(trips * 1000), 0x85ebca6b);
          h ^= h >>> 15;
        });
      }
    }
    this._roads = roads; this._roadCount = roadCount; this._lotCount = lotCount;
    if (this._railCount === 0 && this._fwCount === 0) { this._nodes = roads; this._nodeCount = roadCount; }
    let tuning = `${T.commuteMax},${T.congestionDelay},${T.freeFlow}`;
    for (const m of data.markets) tuning += `,${marketRate(m.def)},${marketCapacity(m.def)},${marketWeight(m.def)},${marketReach(m.def)}`;
    // Free Transit scales the trips put on the roads; a change means a new pass.
    this._tripsScale = ordinanceModifier(world, 'trafficTrips');
    tuning += `,${this._tripsScale}`;
    for (const k of [1, 2, 3]) {
      const rc = BALANCE.roadClasses[k];
      tuning += `,${rc.capacity},${rc.speedMult}`;
      this._classCost[k] = 1 / rc.speedMult;
    }
    this._fwCap = freewayCapacity();
    tuning += `,${BALANCE.freeway.capacity},${BALANCE.freeway.speedMult}`;
    let pieceRoads = '';
    for (const kind in BALANCE.freeway.pieces) {
      const p = freewayPieceNumbers(Number(kind));
      this._pcCap[kind] = p.capacity; this._pcTime[kind] = p.time;
      tuning += `,${p.capacity},${p.time}`;
      pieceRoads += `${kind}:${p.roads.join('')},`;
    }
    // Which roads a piece may join decides the links, not only the costs: link again when it changes.
    if (pieceRoads !== this._lastPieceRoads) { this._lastPieceRoads = pieceRoads; this._nbStale = true; }
    const RL = BALANCE.rail;
    tuning += `,${RL.speedMult},${RL.capacity},${RL.congestionDelay},${RL.jam.from},${RL.jam.delay},${RL.jam.power},${RL.rampTime},${RL.boardTime},${RL.junction3.delay},${RL.junction3.capacityMult},${RL.junction4.delay},${RL.junction4.capacityMult},${RL.crossing.carDelay},${RL.crossing.trainDelay},${RL.crossStation.transferTime}`;
    const changed = force || world.traffic !== data || h !== this._lastInputHash || tuning !== this._lastTuning;
    if (!changed && data.settled) return false;
    if (changed) {
      this._lotAccessStale = true;   // roads or lots may have changed: _lotAccess works the table out again
      this._lastInputHash = h;
      this._lastTuning = tuning;
      // Roads added or removed: wipe what the list-based loops below would
      // otherwise leave behind on tiles that are no longer roads.
      yield;
      if (roadHash !== this._lastRoadHash) this._clearOffRoad(world);
      if (roadHash !== this._lastRoadHash || this._nbStale) { this._linkRoads(world); yield; this._linkRail(world); this._linkFreeway(world); this._listNodes(); }
      this._lastRoadHash = roadHash;
      this._iter = 0;
      data.settled = false;
    }

    // An occasional market (an event day) started or stopped: a whole crowd joined or left the
    // roads at once, so settle with as many rounds as after a road edit instead of over the
    // coming days. The rounds are spread over the next ticks (update), not run in this one.
    for (let k = 0; k < data.markets.length; k++) {
      const open = this._extraDoorCount[k] > 0;
      if (open !== this._wasOpen[k]) {
        this._wasOpen[k] = open;
        if (data.markets[k].def.occasional && rounds < ITERATIONS_AFTER_EDIT) this._catchUp = Math.ceil(ITERATIONS_AFTER_EDIT / ITERATIONS_PER_PASS) - 1;
      }
    }
    // The course closed or opened: every trip that used it moves at once, so settle as after a road edit.
    const closedNow = this._closed.length > 0;
    if (closedNow !== this._wasClosed) {
      this._wasClosed = closedNow;
      if (rounds < ITERATIONS_AFTER_EDIT) this._catchUp = Math.max(this._catchUp, Math.ceil(ITERATIONS_AFTER_EDIT / ITERATIONS_PER_PASS) - 1);
    }
    this._iterLeft = this._fresh ? ITERATIONS_FIRST_PASS : rounds;
    this._fresh = false;
    return true;
  }

  /** The end of a pass: the way to homes, shops and jobs, congestion and accessibility, then publish. */
  private _finish(world: World): void { runSteps(this._finishSteps(world)); }

  private *_finishSteps(world: World): Steps {
    const { width, height } = world.grid;
    const roadClass = world.layers.roadClass;
    const zone      = world.layers.zone;
    const T = BALANCE.transit;
    const data = this._data;
    const roads = this._roads, roadCount = this._roadCount;
    const { zoned, zonedCount } = world.index;

    // The way to homes is only needed for accessibility, so once per pass,
    // with the roads as slow as the final volumes make them.
    this._updateCosts(world);
    this._ride(true);   // people look for homes, shops and jobs by train too
    yield* this._floodSteps(world, ZONE_R, data.toR, 1);
    yield;
    // Likewise the way to shops and jobs without the doors buildings add (see Accessibility).
    const shopsK = data.markets.indexOf(data.shopping), jobsK = data.markets.indexOf(data.jobs);
    let toShops = data.shopping.field, toJobs = data.jobs.field;
    if (this._extraDoorCount[shopsK] > 0) {
      toShops = this._zoneShops ??= this._newField();
      yield* this._floodSteps(world, ZONE_C, toShops, 1);
      yield;
    }
    if (this._extraDoorCount[jobsK] > 0) {
      toJobs = this._zoneJobs ??= this._newField();
      yield* this._floodSteps(world, ZONE_I, toJobs, 1);
      yield;
    }
    // And the way to customers and workers: homes, plus buildings that send shoppers or job seekers.
    let toCustomers = data.toR, toWorkers = data.toR;
    if (this._extraTripCount[shopsK] > 0) {
      toCustomers = this._customers ??= this._newField();
      yield* this._floodSteps(world, ZONE_R, toCustomers, 1, undefined, 'shopping');
      yield;
    }
    if (this._extraTripCount[jobsK] > 0) {
      toWorkers = this._workers ??= this._newField();
      yield* this._floodSteps(world, ZONE_R, toWorkers, 1, undefined, 'jobs');
      yield;
    }
    data.toShops = toShops; data.toJobs = toJobs; data.toCustomers = toCustomers; data.toWorkers = toWorkers;

    // ── Congestion ────────────────────────────────────────────────────────────
    const congestion = world.layers.congestion;
    let totalCong = 0;
    congestion.fill(0);
    for (let k = 0; k < roadCount; k++) {
      const i = roads[k];
      const c = Math.min(255, Math.round(trafficVolume(data, i) / roadCapacity(roadClass[i]) * 255));
      congestion[i] = c;
      totalCong += c;
    }
    world.stats.avgCongestion = roadCount > 0 ? Math.round(totalCong / roadCount) : 0;
    yield;

    // ── Accessibility ─────────────────────────────────────────────────────────
    // What each zone type needs within reach. Homes: the nearer of commerce
    // (shopping) or industry (jobs), zones only: doors that buildings add to
    // a market do not count. Commerce: customers, which are homes or a
    // building that sends shoppers. Industry: workers, homes or a building
    // that sends job seekers.
    // (TODO.md: let commerce also need industry, via the goods market's map.)
    const accessibility = world.layers.accessibility;
    const commuteMax = T.commuteMax;
    // Held during a marathon: growth keeps the accessibility from before the race (it is worked out once if the city
    // was loaded mid-race, as the layer is not saved).
    const holdAccess = this._accessWritten && trafficHeld(world);

    if (!holdAccess) accessibility.fill(0);
    const lotLayer = world.layers.lot;
    for (let q = 0; !holdAccess && q < zonedCount; q++) {
      const zi = zoned[q];
      const zoneType = zone[zi];

      // A tile of a merged 2×2 lot with no road of its own is reached through its building's (sim/lots.ts).
      const door = lotLayer[zi] !== 0 ? doorTile(world, zi) : zi;
      let best = Infinity;
      for (let k = 0; k < 4; k++) {
        const ri = neighbourIndex(door, k, width, height);
        if (ri < 0) continue;
        const rc = roadClass[ri];
        if (!isAccessRoad(rc)) continue;
        const t = zoneType === ZONE_R
          ? Math.min(travelTime(toShops, ri), travelTime(toJobs, ri))
          : travelTime(zoneType === ZONE_C ? toCustomers : toWorkers, ri);
        if (t < best) best = t;
      }

      accessibility[zi] = best < commuteMax ? Math.round(255 * (1 - best / commuteMax)) : 0;
    }
    this._accessWritten = true;

    data.version++;
    world.traffic = data;
  }

  /**
   * The road layer changed. The loops in a pass only visit current road
   * tiles, so anything stored on a tile that has stopped being a road has to
   * be wiped here. The one whole-map loop in the system besides the input scan.
   */
  /** A field for this map, its travel times Infinity and its doors 0 everywhere (as _clearOffRoad leaves the others). */
  private _newField(): TrafficField {
    const field = makeTrafficField(NODES_PER_TILE * this._n);
    field.dist.fill(Infinity);
    return field;
  }

  /** The flood's spare arrays (_floodSteps). */
  private _newSpare(nn: number): { dist: Float32Array; parent: Int32Array; order: Int32Array; doorCap: Float32Array } {
    return { dist: new Float32Array(nn).fill(Infinity), parent: new Int32Array(nn), order: new Int32Array(nn), doorCap: new Float32Array(nn) };
  }

  private _clearOffRoad(world: World): void {
    const n = this._n;
    const roadClass = world.layers.roadClass;
    const data = this._data;
    for (const field of [data.toR, ...data.markets.map(m => m.field), this._zoneShops, this._zoneJobs, this._customers, this._workers, this._route]) {
      if (!field) continue;
      field.dist.fill(Infinity);
      field.doorCap.fill(0);
      field.doorLoad.fill(0);
    }
    // The flood's spare arrays are swapped into fields (_floodSteps): alike off the node list too.
    if (this._spare) { this._spare.dist.fill(Infinity); this._spare.doorCap.fill(0); }
    this._flow.fill(0);
    this._raw.fill(0);
    const cost = this._cost;
    const markets = data.markets;
    for (let i = 0; i < n; i++) {
      if (roadClass[i] !== ROAD_NONE) continue;
      cost[i] = 0;
      for (let k = 0; k < markets.length; k++) {
        markets[k].volume[i] = 0;
        this._prev[k][i] = 0;
        this._unstable[k][i] = 0;
      }
    }
    // The same for track nodes whose track has gone.
    if (this._railEver) {
      const rail = world.layers.rail;
      const building = world.layers.building;
      for (let slot = 1; slot <= RAIL_SLOTS; slot++) {
        const level = RAIL_LEVELS[slot - 1], base = slot * n;
        for (let i = 0; i < n; i++) {
          if (rail[i] & level) continue;
          if (slot === 1 && building[i] === BUILDING_SUBWAY_CROSS) continue;   // its north–south line's node (_linkRail)
          const node = base + i;
          cost[node] = 0;
          for (let k = 0; k < markets.length; k++) {
            markets[k].volume[node] = 0;
            this._prev[k][node] = 0;
            this._unstable[k][node] = 0;
          }
        }
      }
    }
    // And for freeway nodes whose lead tile has gone.
    if (this._fwEver) {
      const fw = world.layers.freeway, base = FREEWAY_SLOT * n, lead = FREEWAY_PRESENT | FREEWAY_LEAD;
      const building = world.layers.building;
      for (let i = 0; i < n; i++) {
        if ((fw[i] & lead) === lead || isFreewayPiece(building[i])) continue;   // a piece's node is on one of its tiles
        const node = base + i;
        cost[node] = 0;
        for (let k = 0; k < markets.length; k++) {
          markets[k].volume[node] = 0;
          this._prev[k][node] = 0;
          this._unstable[k][node] = 0;
        }
      }
    }
  }

  /** Record, for every road tile, which of its four neighbours are road tiles. */
  private _linkRoads(world: World): void {
    const { width, height } = world.grid;
    const roadClass = world.layers.roadClass;
    const nb = this._nb;
    const roads = this._roads, roadCount = this._roadCount;
    nb.fill(-1);
    for (let q = 0; q < roadCount; q++) {
      const i = roads[q];
      for (let k = 0; k < 4; k++) {
        const ni = neighbourIndex(i, k, width, height);
        if (ni >= 0 && roadClass[ni] !== ROAD_NONE) nb[i * 4 + k] = ni;
      }
    }
    this._nbStale = false;
  }

  /**
   * Rail: list the track nodes, join them as sim/rail.ts says, note the level
   * crossings, and tie each station's access roads to its platform (the
   * portal a rider boards and leaves through). Call after _linkRoads, which
   * empties the neighbour table.
   */
  private _linkRail(world: World): void {
    const n = this._n;
    const width = world.grid.width;
    const rail = world.layers.rail;
    const nb = this._nb, kind = this._railKind, cap = this._railCap;
    const data = this._data;
    if (this._xCount > 0 || this._railCount > 0) { this._xHead.fill(-1); kind.fill(0); cap.fill(0); this._railExtra.fill(0); this._railRamp.fill(0); }
    this._xNext.length = 0; this._xTo.length = 0; this._xStation.length = 0; this._xTime.length = 0; this._xWalk.length = 0; this._xWalkTag.length = 0; this._xH.length = 0; this._xLm.length = 0; this._xCount = 0;
    this._stationPortals = 0;
    this._xTransfers.length = 0;
    this._crossings.length = 0;
    data.rail.stations = [];
    data.rail.boardings = 0;
    this._stBoard = new Float32Array(0);

    let count = 0;
    if (world.railVersion !== 0) {
      if (this._railNodes.length < 3 * n) this._railNodes = new Int32Array(3 * n);
      const nodes = this._railNodes;
      for (let slot = 1; slot <= RAIL_SLOTS; slot++) {
        const level = RAIL_LEVELS[slot - 1], base = slot * n;
        for (let i = 0; i < n; i++) {
          if (!(rail[i] & level)) continue;
          const node = base + i, r = node - n;
          nodes[count++] = node;
          const links = railLinks(world, i, level);
          let c = 0;
          // The neighbour table's order: W, E, N, S. Track joins track of its own level.
          if (links & LINK_W) { nb[node * 4] = node - 1; c++; }
          if (links & LINK_E) { nb[node * 4 + 1] = node + 1; c++; }
          if (links & LINK_N) { nb[node * 4 + 2] = node - width; c++; }
          if (links & LINK_S) { nb[node * 4 + 3] = node + width; c++; }
          kind[r] = c;
          cap[r] = BALANCE.rail.capacity;   // refined each iteration (_updateRailCosts)
          if (level === RAIL_GROUND && isLevelCrossing(world, i)) this._crossings.push(i);
        }
      }
      // A ramp joins the ground track at its low end to the elevated or subway track at its
      // other end: the two tiles are neighbours, so the join takes the neighbour slot that
      // points from one to the other (free, since each end joins its own level only outward).
      for (const b of world.buildings) {
        const level = rampLevel(b.kind);
        if (level === 0) continue;
        const low = b.ty * width + b.tx;
        const other = rampOther(world, low);
        if (!other || !(rail[low] & RAIL_GROUND) || !(rail[other.tile] & level)) continue;
        const a = n + low, z = railSlot(level) * n + other.tile;
        const step = other.tile - low;
        const slot = step === -1 ? 0 : step === 1 ? 1 : step === -width ? 2 : 3;
        nb[a * 4 + slot] = z;
        nb[z * 4 + (slot ^ 1)] = a;
        this._railRamp[z - n] = 1;
      }
      // A cross station (RAIL_DESIGN.md "Cross station"): two lines cross under its entrance and neither is a
      // junction, so the middle tile needs a node for each line. The west–east line keeps the tile's subway
      // node. The north–south line passes through a node of its own there: the tile's GROUND-track node,
      // which is free (the entrance stands on the tile, and no ground track goes under a building). So each
      // line runs straight through with its own capacity, and nobody turns for free; changing lines is a
      // portal between the two nodes (below).
      for (const b of world.buildings) {
        if (b.kind !== BUILDING_SUBWAY_CROSS) continue;
        const tile = b.ty * width + b.tx;
        const mid = railSlot(RAIL_SUBWAY) * n + tile, north = mid - width, south = mid + width, own = n + tile;
        // Not whole (a damaged save): left as the junction it is.
        if (nb[mid * 4 + 2] !== north || nb[mid * 4 + 3] !== south || (rail[tile] & RAIL_GROUND) !== 0) continue;
        nb[mid * 4 + 2] = -1; nb[mid * 4 + 3] = -1;
        nb[north * 4 + 3] = own; nb[south * 4 + 2] = own;
        nb[own * 4 + 2] = north; nb[own * 4 + 3] = south;
        nodes[count++] = own;
        kind[mid - n] = 2; kind[own - n] = 2;
        cap[own - n] = BALANCE.rail.capacity;
      }
    }
    this._railCount = count;
    if (count === 0) return;
    this._railEver = true;

    const platforms: [number, number, number, number][] = [];   // station, its anchor x and y, a platform node
    for (const b of world.buildings) {
      // Riders get on and off at one track node: the middle platform tile of a train station
      // (the rest of the platform is track like any other), the tunnel under a subway station's entrance.
      let at = -1;
      if (hasPlatforms(b.kind)) {
        const tiles = world.buildingTilesAt(b.tx, b.ty), roles = shapeRoles(b.kind);
        const platform = tiles.filter((_, k) => roles[k] === 'platform');
        if (platform.length > 0) at = n + platform[platform.length >> 1];
      } else if (stationPlatform(b.kind, 0).length > 0) {
        // The middle tile of its platform: under a subway station's entrance, overhead beside an elevated station's.
        const [dx, dy] = stationPlatform(b.kind, b.rot ?? 0)[1], level = platformLevel(b.kind);
        const mid = (b.ty + dy) * width + b.tx + dx;
        if (rail[mid] & level) at = railSlot(level) * n + mid;
      } else continue;
      const roads = world.buildingAccessRoads(b.tx, b.ty);
      const station = data.rail.stations.length;
      data.rail.stations.push({ anchor: b.ty * width + b.tx, roads, boardings: 0 });
      if (at < 0) continue;
      platforms.push([station, b.tx, b.ty, at]);
      for (const r of roads) { this._addPortal(r, at, station); this._addPortal(at, r, station); }
      // A cross station: riders also board the north–south line (at its own node under the entrance), and
      // riders change between the two lines in rail.crossStation.transferTime.
      const own = n + b.ty * width + b.tx;
      if (b.kind === BUILDING_SUBWAY_CROSS && nb[own * 4 + 2] === at - width) {
        platforms.push([station, b.tx, b.ty, own]);
        for (const r of roads) { this._addPortal(r, own, station); this._addPortal(own, r, station); }
        this._xTransfers.push(this._xCount, this._xCount + 1);
        this._addPortal(at, own, -1); this._addPortal(own, at, -1);
      }
    }
    // Walking in to the stadium (and the fairground, sim/bigEvents.ts): links from the platforms of the stations
    // near each to its nearest road gates. Only a pass's doors take walkers, so the fairground's gates matter on fair days only.
    const walk = BALANCE.leisure.event.walk;
    for (const node of this._walkNodes) { this._walkNode[node] = 0; this._walkLinked[node] = 0; this._linkVenue[node] = 0; }
    for (const g of this._gateTiles) this._gateVenue[g] = 0;
    this._gateTiles.length = 0;
    this._walkNodes.length = 0;
    this._openWalks = 0;
    this._lmLinks = 0;
    this._lms.length = 0;
    this._lmNode.fill(0); this._lmShift = 0;
    const lmWalk = BALANCE.landmarks.stationWalk > 0;
    const places: { tiles: readonly number[]; gates: readonly number[]; landmark: number; anchor: number; openExit?: boolean }[] = [];
    if (walk.tiles > 0 && platforms.length > 0) {
      for (const venue of world.buildings) {
        // A landmark too (BALANCE.landmarks.stationWalk): its workers, shoppers and visitors who get off at a station
        // within walk.tiles walk in to its gates and load no street. Unlike fans they may also leave the station by road.
        // Only a landmark people travel to: one that holds homes alone (the Garden Tower) has no doors to walk in at.
        const lmCap = lmWalk ? landmarkRow(venue.kind)?.capacity : undefined;
        const landmark = lmCap === undefined ? 0 : ((lmCap.jobs ?? 0) > 0 ? 1 : 0) | ((lmCap.shoppers ?? 0) > 0 ? 2 : 0) | ((lmCap.visitors ?? 0) > 0 ? 4 : 0);
        if (!isStadiumKind(venue.kind) && venue.kind !== BUILDING_FAIRGROUND && landmark === 0) continue;
        places.push({ tiles: world.buildingTilesAt(venue.tx, venue.ty), gates: world.buildingAccessRoads(venue.tx, venue.ty), landmark, anchor: venue.ty * width + venue.tx });
      }
      for (const v of walkVenues(world)) places.push({ tiles: v.tiles, gates: v.gates, landmark: 0, anchor: -1, openExit: v.openExit === true });
    }
    let fanBit = 0;
    for (const { tiles, gates, landmark, anchor, openExit } of places) {
      // The place's bit, for a walk-in place whose stations keep their way out open (the Games' venues; every other
      // closes it to fans): its gates, and the platforms that walk to it (_toLinkedVenue). Counted among those places
      // only, so stadiums, the fairground and landmarks never use up the 31 bits (CITY-ONCALL's review of #1162).
      const bit = landmark === 0 && openExit && fanBit < 31 ? 1 << fanBit++ : 0;
      const lm = landmark !== 0 && gates.length > 0 ? { anchor, roads: [...gates], tiles, share: [[], []] as [number[], number[]], takes: [(landmark & 1) !== 0, (landmark & 2) !== 0] as [boolean, boolean], links: [] as { e: number; gate: number; node: number; time: number }[] } : null;
      if (gates.length > 0) {
        if (this._lmAt.length !== n) this._lmAt = new Float32Array(n);
        if (this._lmNode.length !== NODES_PER_TILE * n) this._lmNode = new Uint8Array(NODES_PER_TILE * n);
        if (this._walkNode.length !== NODES_PER_TILE * n) { this._walkNode = new Uint8Array(NODES_PER_TILE * n); this._walkLinked = new Uint8Array(NODES_PER_TILE * n); this._linkVenue = new Int32Array(NODES_PER_TILE * n); this._gateVenue = new Int32Array(n); this._walkIn = new Float32Array(NODES_PER_TILE * n); this._walkAt = new Float32Array(n); }
        for (const [station, sx, sy, node] of platforms) {
          let d = Infinity;
          for (const t of tiles) { const tx = t % width, ty = (t - tx) / width; d = Math.min(d, Math.abs(tx - sx) + Math.abs(ty - sy)); }
          if (!(d <= walk.tiles)) continue;
          const away = (g: number): number => Math.abs(g % width - sx) + Math.abs(((g / width) | 0) - sy);
          const nearest = [...gates].sort((a, b) => away(a) - away(b) || a - b).slice(0, Math.max(1, walk.gates));
          if (landmark === 0 && !openExit) { this._walkNode[node] = 1; this._walkLinked[node] = 1; this._walkNodes.push(node); }
          else if (landmark === 0) { this._openWalks++; this._walkLinked[node] = 1; this._walkNodes.push(node); }   // walking links that leave the station's road exit open
          if (bit !== 0) {
            this._linkVenue[node] |= bit;
            for (const g of gates) if (g < n) { if (this._gateVenue[g] === 0) this._gateTiles.push(g); this._gateVenue[g] |= bit; }
          }
          for (const g of nearest) {
            const time = walk.timePerTile * away(g), tag = landmark;
            this._addPortal(g, node, station); this._xWalk[this._xCount - 1] = time; this._xWalkTag[this._xCount - 1] = tag;
            this._addPortal(node, g, station); this._xWalk[this._xCount - 1] = time; this._xWalkTag[this._xCount - 1] = tag;
            if (lm) { this._lmLinks++; lm.links.push({ e: this._xCount - 1, gate: g, node, time }); }
          }
        }
      }
      if (lm && lm.links.length > 0) { for (const l of lm.links) this._xLm[l.e] = this._lms.length; this._lms.push(lm); }
    }
    // Landmarks beside each other (within two walks) share the riders who get off for any of them, by the room each
    // has: else the one whose own line is full, and so has no head start, loses its train-borne workers to its neighbour.
    for (const L of this._lms) for (let slot = 0; slot < 2; slot++) {
      const doors = L.share[slot] = [...L.roads];
      if (!L.takes[slot]) continue;
      for (const M of this._lms) {
        if (M === L || !M.takes[slot]) continue;
        let d = Infinity;
        for (const a of L.tiles) for (const b of M.tiles) { const v = Math.abs(a % width - b % width) + Math.abs(((a / width) | 0) - ((b / width) | 0)); if (v < d) d = v; }
        if (d <= 2 * walk.tiles) for (const r of M.roads) if (!doors.includes(r)) doors.push(r);
      }
    }
    // A landmark that is gone, or has no station near any more, forgets its head start.
    if (this._lmHead.size > 0) for (const a of [...this._lmHead.keys()]) if (!this._lms.some((L) => L.anchor === a)) this._lmHead.delete(a);
    this._stBoard = new Float32Array(data.rail.stations.length);
    this._stationPortals = this._xCount;
  }

  /**
   * The riders' head start to a landmark, for the market under way (jobs or shopping). A landmark's doors are no
   * nearer than anyone else's, so alone it fills only from the streets round it. People on a train count the
   * platform beside it as `h` nearer than it is, so the line brings them from further off, and they walk in and
   * load no street. Drivers gain nothing. `h` is the landmark's own and moves a step a pass (_lmAdjust): up while
   * the landmark has room, down when more arrive than it holds; that is what keeps riders to its room.
   */
  private _lmPrepare(): void {
    const H = BALANCE.landmarks.stationHeadStart, slot = this._lmSlot;
    this._lmShift = 0;
    for (const L of this._lms) for (const l of L.links) { this._xH[l.e] = 0; this._lmNode[l.node] = 0; }   // (a pass cut short may have left some set)
    if (!(H.max > 0)) return;
    for (const L of this._lms) {
      if (!L.takes[slot]) continue;
      const h = Math.min(H.max, this._lmHead.get(L.anchor)?.[slot] ?? 0);
      if (!(h > 0)) continue;
      for (const l of L.links) { this._xH[l.e] = h; this._lmNode[l.node] = 1; }
      this._lmShift = H.max;
    }
  }

  /**
   * `amount` of riders with a head start walk in to landmark `lm` from a platform: they go in at whichever of its
   * doors have room, in proportion (they are on foot and load no street, so they are not tied to the gate nearest
   * the platform). What the landmark has no room for stands at `gate` and goes on like any door's excess.
   */
  private _lmArrive(route: TrafficField, lm: number, gate: number, amount: number, perTrip: number): void {
    const room = this._room, load = this._sweepLoad!, L = this._lms[lm], doors = L ? L.share[this._lmSlot] : [];
    let rest = amount;
    if (L) {
      const { doorCap, parent } = route;
      let rr = 0;
      for (const r of doors) if (doorCap[r] > 0 && parent[r] < 0 && room[r] > 0) rr += room[r];
      if (rr > 0) {
        const part = amount < rr ? amount : rr;
        for (const r of doors) {
          if (!(doorCap[r] > 0 && parent[r] < 0 && room[r] > 0)) continue;
          const a = part * room[r] / rr;
          load[r] += a; room[r] -= a; this._walkAt[r] += a; this._lmAt[r] += a * perTrip;
        }
        rest -= part;
      }
    }
    if (rest > 1e-9) { load[gate] += rest; room[gate] -= rest; this._walkAt[gate] += rest; this._lmAt[gate] += rest * perTrip; }
  }

  /** After the market's sweep: move each landmark's head start by how full it is, and put the links back to plain ones for what follows (_passOn, _spill). */
  private _lmAdjust(field: TrafficField): void {
    const H = BALANCE.landmarks.stationHeadStart, slot = this._lmSlot, room = this._room, doorCap = field.doorCap;
    const scale = Math.max(1, field.demandRatio), railCap = this._data.rail.capacity;
    for (const L of this._lms) {
      for (const l of L.links) { this._xH[l.e] = 0; this._lmNode[l.node] = 0; }
      if (!L.takes[slot] || !(H.max > 0)) continue;
      let cap = 0, spare = 0;
      for (const r of L.roads) { cap += doorCap[r] * scale; spare += room[r]; }
      if (!(cap > 0)) continue;
      const fill = 1 - spare / cap;
      let head = this._lmHead.get(L.anchor);
      if (!head) this._lmHead.set(L.anchor, head = [0, 0]);
      // A step in proportion to how far from full it is, and never a big one: a landmark's catchment along a line
      // grows steeply with the head start, and a coarse step swung it between a sixth full and full day by day.
      // Nor more riders than its stations' lines can bring: once the track at one of its platforms is `line` full
      // the head start backs off. Past full a line jams, the riders leave it, it clears and they come back, round
      // after round (_updateRailCosts), and the landmark would swing between nearly empty and full.
      let line = 0;
      for (const l of L.links) {
        const v = trafficVolume(this._data, l.node) / (railCap[l.node - this._n] > 0 ? railCap[l.node - this._n] : 1);
        if (v > line) line = v;
      }
      let short = H.fill - fill;
      if (line > H.line) short = Math.min(short, H.line - line);
      const step = H.gain * short;
      head[slot] = Math.max(0, Math.min(H.max, head[slot] + (step > H.step ? H.step : step < -H.step ? -H.step : step)));
    }
    this._lmShift = 0;
  }

  /** A way from node `from` to node `to` that is not in the neighbour table: a station's portal (`station` ≥ 0, riders only, rail.boardTime), or a freeway join (`station` −1, everyone, `time`). */
  private _addPortal(from: number, to: number, station: number, time = 0): void {
    const e = this._xCount++;
    this._xTo[e] = to;
    this._xStation[e] = station;
    this._xTime[e] = time;
    this._xWalk[e] = -1;
    this._xWalkTag[e] = 0;
    this._xH[e] = 0;
    this._xLm[e] = -1;
    this._xNext[e] = this._xHead[from];
    this._xHead[from] = e;
  }

  /**
   * Freeways: list the lead tiles' nodes, join each along its run's stored
   * links, and add the joins to the roads (TrafficData.FreewayJoinProvider).
   * Call after _linkRail, which empties the portal lists.
   */
  private _linkFreeway(world: World): void {
    const n = this._n, width = world.grid.width;
    const fw = world.layers.freeway;
    const base = FREEWAY_SLOT * n, lead = FREEWAY_PRESENT | FREEWAY_LEAD;
    this._fwJoins = 0;
    // The pieces of the last linking are no longer nodes until found again below.
    const pieceKind = this._pieceKind;
    for (const i of this._pieceTiles) pieceKind[i] = 0;
    this._pieceTiles.length = 0;
    // Open freeway points (connections.ts): the lead tile of each one's pair, where its doors and trips are.
    this._fwEntry = world.freewayVersion === 0 ? [] : openFreeways(world).map((c) => freewayEntryLead(world, c));
    if (world.freewayVersion === 0) { this._fwCount = 0; this._fwLeads = 0; return; }
    const push = (node: number) => {
      if (this._fwCount >= this._fwNodes.length) { const grown = new Int32Array(Math.max(64, this._fwNodes.length * 2)); grown.set(this._fwNodes); this._fwNodes = grown; }
      this._fwNodes[this._fwCount++] = node;
    };
    if (this._fwVersion !== world.freewayVersion) {
      this._fwVersion = world.freewayVersion;
      this._fwCount = 0;
      for (let i = 0; i < n; i++) if ((fw[i] & lead) === lead) push(base + i);
      this._fwLeads = this._fwCount;
    }
    this._fwCount = this._fwLeads;   // the lead tiles first; the pieces' nodes are added after them
    if (this._fwLeads === 0) return;
    this._fwEver = true;
    const nb = this._nb, nodes = this._fwNodes;
    const isLead = (i: number) => i >= 0 && i < n && (fw[i] & lead) === lead;
    // An interchange piece that stands at a freeway and at a road is one node (on its anchor tile,
    // which holds no freeway), tied to the lead tile and to each of its roads. Its own cost and
    // capacity (_updateCosts) are what passing through it takes, so the ties themselves take no time.
    let against: number[] | null = null;   // (anchor, anchor) of each freeway end against a cloverleaf, both carrying
    for (const b of world.buildings) {
      if (!isFreewayPiece(b.kind)) continue;
      const links = freewayPieceLinks(world, b.tx, b.ty, b.kind, b.rot ?? 0);
      if (!freewayPieceJoined(links)) continue;
      const anchor = b.ty * width + b.tx, node = base + anchor;
      for (const p of links.pieces) if (p > anchor) (against ??= []).push(anchor, p);
      pieceKind[anchor] = b.kind;
      this._pieceTiles.push(anchor);
      push(node);
      // A cloverleaf may join several runs; the rest join one.
      for (const l of links.leads) { this._addPortal(node, base + l, -1, 0); this._addPortal(base + l, node, -1, 0); }
      for (const r of links.roads) { this._addPortal(node, r, -1, 0); this._addPortal(r, node, -1, 0); }
      this._fwJoins++;
    }
    // A freeway end squarely against a cloverleaf: their two nodes are tied, if both carry (an end with no road
    // has no node; a cloverleaf with no run carries nothing, and then nor does the end).
    if (against) for (let k = 0; k < against.length; k += 2) {
      const a = against[k], b = against[k + 1];
      if (pieceKind[a] === 0 || pieceKind[b] === 0) continue;
      this._addPortal(base + a, base + b, -1, 0); this._addPortal(base + b, base + a, -1, 0);
    }
    for (let q = 0; q < this._fwLeads; q++) {
      const node = nodes[q], i = node - base, links = fw[i] & FREEWAY_LINKS;
      // The neighbour table's order: W, E, N, S. A lead tile joins the lead tiles its links name, nothing else.
      if ((links & LINK_W) && isLead(i - 1)) nb[node * 4] = node - 1;
      if ((links & LINK_E) && isLead(i + 1)) nb[node * 4 + 1] = node + 1;
      if ((links & LINK_N) && isLead(i - width)) nb[node * 4 + 2] = node - width;
      if ((links & LINK_S) && isLead(i + width)) nb[node * 4 + 3] = node + width;
    }
    if (hasFreewayJoinProviders()) {
      const roadClass = world.layers.roadClass;
      freewayJoins(world, (leadTile, road, time) => {
        if (!isLead(leadTile) || !(road >= 0 && road < n) || roadClass[road] === ROAD_NONE) return;
        const t = time > 0 ? time : 0;
        this._addPortal(road, base + leadTile, -1, t);
        this._addPortal(base + leadTile, road, -1, t);
        this._fwJoins++;
      });
    }
  }

  /** Every node the list-based loops must visit: the roads, then the track nodes, then the freeway nodes (the road list itself while there are neither). Call after the three _link methods. */
  private _listNodes(): void {
    const rails = this._railCount, fws = this._fwCount;
    if (rails === 0 && fws === 0) { this._nodes = this._roads; this._nodeCount = this._roadCount; }
    else {
      const total = this._roadCount + rails + fws;
      if (this._allNodes.length < total) this._allNodes = new Int32Array(Math.max(total, this._allNodes.length * 2));
      this._allNodes.set(this._roads.subarray(0, this._roadCount));
      this._allNodes.set(this._railNodes.subarray(0, rails), this._roadCount);
      this._allNodes.set(this._fwNodes.subarray(0, fws), this._roadCount + rails);
      this._nodes = this._allNodes; this._nodeCount = total;
    }
  }

  /** Say whether the flood and sweep that follow carry people, who may ride (`riders`), and so which portals are open to them. */
  private _ride(riders: boolean): void {
    this._useRail = riders && this._stationPortals > 0;
    this._usePortals = this._useRail || this._fwJoins > 0;
  }

  /** Travel cost per road tile from the current volumes: slower when loaded past free flow. */
  private _updateCosts(world: World): void {
    const T = BALANCE.transit;
    const roadClass = world.layers.roadClass;
    const data = this._data;
    const cost = this._cost;
    const classCost = this._classCost;
    const roads = this._roads, roadCount = this._roadCount;
    // A level crossing's road tile is costed again below, from what it cost before this loop.
    const crossings = this._crossings, saved = this._crossSaved;
    for (let q = 0; q < crossings.length; q++) saved[q] = cost[crossings[q]];
    // Take the closure's extra off before easing, so the ease works on the road's own cost.
    if (this._closedOn.length > 0) {
      for (let q = 0; q < this._closedOn.length; q++) { const i = this._closedOn[q]; cost[i] = Math.max(0, cost[i] - this._closedAdded[q]); }
      this._closedOn.length = 0; this._closedAdded.length = 0;
    }
    for (let k = 0; k < roadCount; k++) {
      const i = roads[k];
      const rc = roadClass[i];
      const ratio = trafficVolume(data, i) / roadCapacity(rc);
      const over = Math.min(ratio, CONGESTION_CAP) - T.freeFlow;
      const target = classCost[rc] * (over > 0 ? 1 + T.congestionDelay * over : 1);
      // Ease toward the new cost rather than jumping to it, so a road that
      // just filled up sheds traffic gradually instead of all at once.
      // (0 = a tile that had no cost yet.)
      cost[i] = cost[i] === 0 || this._firstIteration ? target : cost[i] + (target - cost[i]) * COST_EASE;
    }
    // Freeway lead tiles: costed like a road, with the freeway's own speed and capacity.
    if (this._fwCount > 0) {
      const fwNodes = this._fwNodes, fwCap = this._fwCap, leads = this._fwLeads;
      const speed = BALANCE.freeway.speedMult, fwBase = 1 / (speed > 0 ? speed : 1);
      const pieceKind = this._pieceKind, pcCap = this._pcCap, pcTime = this._pcTime, slot = FREEWAY_SLOT * this._n;
      for (let q = 0; q < this._fwCount; q++) {
        const node = fwNodes[q];
        // A lead tile, or (after them in the list) an interchange piece with its own capacity and delay.
        const kind = q < leads ? 0 : pieceKind[node - slot];
        const room = kind === 0 ? fwCap : pcCap[kind], time = kind === 0 ? fwBase : pcTime[kind];
        const over = Math.min(trafficVolume(data, node) / room, CONGESTION_CAP) - T.freeFlow;
        const target = time * (over > 0 ? 1 + T.congestionDelay * over : 1);
        cost[node] = cost[node] === 0 || this._firstIteration ? target : cost[node] + (target - cost[node]) * COST_EASE;
      }
    }
    // A closed road (the marathon's course): entering it costs _closedCost more, at once (not eased: the course closes
    // at the gun). Crossing it pays that once, as the cost of a step is the mean of its two tiles'; driving along it
    // pays it every tile. A home or shop whose only road it is still gets out, paying it once.
    if (this._closed.length > 0) {
      const extra = this._closedCost * classCost[ROAD_STREET], cheap = this._cheap, cheapExtra = this._cheapCost * classCost[ROAD_STREET];
      const each = this._closedCosts;
      for (let q = 0; q < this._closed.length; q++) {
        const i = this._closed[q];
        if (roadClass[i] === ROAD_NONE || cost[i] === 0) continue;
        const add = each ? each[q] * classCost[ROAD_STREET] : cheap && cheap.has(i) ? cheapExtra : extra;
        cost[i] += add;
        this._closedOn.push(i); this._closedAdded.push(add);
      }
    }
    this._railEasing = false;
    if (this._railCount > 0) this._updateRailCosts(world);
  }

  /**
   * Travel cost per track tile: 1 / rail speed, more when loaded past free
   * flow, much more when jammed (past BALANCE.rail.jam.from of capacity),
   * plus the delay of a junction (which also carries less). At a level
   * crossing (BALANCE.rail.crossing) the cars wait carDelay × rail load ×
   * road load (each counted up to 1): the gates are down in proportion to the
   * trains, and only a busy road queues behind them. The trains wait
   * trainDelay × road load.
   */
  private _updateRailCosts(world: World): void {
    const n = this._n;
    const RL = BALANCE.rail, T = BALANCE.transit;
    const roadClass = world.layers.roadClass;
    const data = this._data, cost = this._cost;
    const kind = this._railKind, cap = this._railCap, extra = this._railExtra;
    const first = this._firstIteration;
    const base = 1 / (RL.speedMult > 0 ? RL.speedMult : 1);
    this._boardTime = RL.boardTime > 0 ? RL.boardTime : 0;
    const transfer = RL.crossStation.transferTime > 0 ? RL.crossStation.transferTime : 0;
    for (const e of this._xTransfers) this._xTime[e] = transfer;

    const crossings = this._crossings, saved = this._crossSaved;
    const carWait = RL.crossing.carDelay > 0 ? RL.crossing.carDelay : 0;
    const trainWait = RL.crossing.trainDelay > 0 ? RL.crossing.trainDelay : 0;
    let easing = false;
    for (let q = 0; q < crossings.length; q++) {
      const i = crossings[q], rc = roadClass[i];
      const roadRatio = trafficVolume(data, i) / roadCapacity(rc);
      const railRatio = cap[i] > 0 ? trafficVolume(data, n + i) / cap[i] : 0;
      extra[i] = trainWait * Math.min(1, roadRatio);
      const over = Math.min(roadRatio, CONGESTION_CAP) - T.freeFlow;
      const target = this._classCost[rc] * (over > 0 ? 1 + T.congestionDelay * over : 1) + carWait * Math.min(1, railRatio) * Math.min(1, roadRatio);
      const was = saved[q];
      cost[i] = was === 0 || first ? target : was + (target - was) * COST_EASE;
      if (Math.abs(target - cost[i]) > RAIL_COST_SETTLED) easing = true;
    }

    const jam = RL.jam as { from: number; delay: number; power: number };
    const jamFrom = jam.from > 0 ? jam.from : 0, jamDelay = jam.delay, jamPower = jam.power > 0 ? jam.power : 1;
    const jamWas = this._railJam;
    const ramp = this._railRamp, rampTime = RL.rampTime > 0 ? RL.rampTime : 0;
    const nodes = this._railNodes;
    for (let q = 0; q < this._railCount; q++) {
      const node = nodes[q], i = node - n, c = kind[i];
      let time = base, room: number = RL.capacity;
      if (ramp[i]) time += rampTime;
      if (c === 3) { time += RL.junction3.delay; room *= RL.junction3.capacityMult; }
      else if (c >= 4) { time += RL.junction4.delay; room *= RL.junction4.capacityMult; }
      if (!(room > 0)) room = 1;
      cap[i] = room;
      const load = Math.min(trafficVolume(data, node) / room, CONGESTION_CAP);
      const over = load - T.freeFlow;
      const jammed = load - jamFrom;
      const target = time * (over > 0 ? 1 + RL.congestionDelay * over : 1) + extra[i];
      // The jam is NOT eased. It is steep, and a steep cost that lags behind the volume makes
      // riders swing between two lines in slow waves that never settle; applied at once, they
      // swap every round or two, which the volume averaging (_merge) turns into a steady split.
      const was = cost[node] - jamWas[i];
      const eased = cost[node] === 0 || first ? target : was + (target - was) * COST_EASE;
      const jamNow = jammed > 0 && jamDelay > 0 ? jamDelay * (jamPower === 1 ? jammed : Math.pow(jammed, jamPower)) : 0;
      jamWas[i] = jamNow;
      cost[node] = eased + jamNow;
      if (Math.abs(target - eased) > RAIL_COST_SETTLED) easing = true;
    }
    // A junction built on a quiet line, or a crossing whose other side filled up, changes a
    // cost with no change in volume: the pass must go on until the cost has arrived.
    this._railEasing = easing;
  }

  /** One round of map → flow → spill for every market. Returns whether anything moved noticeably. */
  private *_iterateSteps(world: World): Steps<boolean> {
    this._updateCosts(world);
    yield;

    let moved = 0;
    const markets = this._data.markets;
    const stBoard = this._stBoard;
    if (stBoard.length > 0) stBoard.fill(0);
    this._walkFans = 0;
    if (this._lmLinks > 0) {
      this._lmAt.fill(0);
      // The head starts are kept in the save (World.landmarkHead), so a loaded city's landmarks are as full as they were.
      if (this._lmWorld !== world) { this._lmWorld = world; this._lmHead.clear(); if (world.landmarkHead) for (const k in world.landmarkHead) this._lmHead.set(Number(k), [world.landmarkHead[k][0], world.landmarkHead[k][1]]); }
    }
    for (let k = 0; k < markets.length; k++) {
      const m = markets[k];
      const def = m.def;
      // Road units per trip: a building's trips are scaled like a zone's.
      const scale = marketWeight(def) * this._tripsScale;
      const rate = marketRate(def) * scale * marketScale(world, def.key);
      if (def.dest === NO_ZONE && (this._extraDoorCount[k] === 0 || (rate === 0 && this._extraTripCount[k] === 0))) {
        // Nowhere to go, or nothing to send: the market holds nothing and costs nothing.
        if (!this._idle[k]) { this._emptyMarket(k); this._idle[k] = true; }
        continue;
      }
      this._idle[k] = false;
      if (!this._own[k]) this._adopt(k);
      const field = m.field;   // read after _adopt, which replaces it
      // People take a train when it is faster; freight never does.
      this._ride(def.rides === true);
      const lmMarket = this._lmLinks > 0 && def.rides === true && (def.key === 'jobs' || def.key === 'shopping' || def.key === 'visitors');
      this._walkTag = !lmMarket ? 0 : def.key === 'jobs' ? 1 : def.key === 'shopping' ? 2 : 4;
      this._walkOn = lmMarket || (def.key === 'event' && (this._walkNodes.length > 0 || this._openWalks > 0));
      if (this._walkOn) this._walkAt.fill(0);
      this._curWeight = marketWeight(def);
      this._lmSlot = !lmMarket ? -1 : def.key === 'jobs' ? 0 : def.key === 'shopping' ? 1 : -1;
      if (this._lmSlot >= 0) this._lmPrepare();
      this._lmSeed = true;
      yield* this._floodSteps(world, def.dest, field, marketCapacity(def), def.key);
      this._lmSeed = false;
      // A pause between the pieces of a market's round (a round was 46–74 ms on a full Large map,
      // docs/TICK_SPREAD_LAB.md). The market's way (field) is whole here and its traffic (volume) is the last
      // round's until _merge; the scratch arrays between the pieces are this system's own, and nothing else
      // of traffic runs while it is paused (steps).
      yield;
      const wanted = this._inject(world, field, def.origin, rate, this._flow, marketReach(def), this._extraTripCount[k] > 0 ? def.key : undefined, scale, def.reachUncongested === true);
      const limited = def.limited === true && def.dest === NO_ZONE;
      // A limited market: each door's room's worth sets out; the rest wait in _retryFlow for a second try.
      const unlimitedDoor = limited && def.limitedAtEntriesOnly === true ? (ri: number) => !isEntryTile(world, ri) : undefined;
      this._unlimitedDoor = unlimitedDoor;
      const demand = limited ? this._limitToRoom(field, this._flow, true) : wanted;
      this._openDoors(field, demand);
      this._sweep(field, this._flow, field.doorLoad, true);
      if (this._lmSlot >= 0) this._lmAdjust(field);
      yield;
      if (limited && wanted - demand > 1e-6) { this._retry(world, def, field, wanted - demand); yield; }
      if (def.dest !== NO_ZONE && this._extraDoorCount[k] > 0) { this._passOn(world, def.dest, marketCapacity(def), field); yield; }
      this._spill(world, field);
      if (def.key === 'event') {
        this._eventWalkOn = this._walkOn;
        if (this._walkOn) { if (this._eventWalk.length !== this._walkAt.length) this._eventWalk = new Float32Array(this._walkAt.length); this._eventWalk.set(this._walkAt); }
      }
      moved = Math.max(moved, this._merge(world, m.volume, this._prev[k], this._unstable[k]));
      yield;
    }

    if (stBoard.length > 0) {
      const stations = this._data.rail.stations;
      let total = 0;
      for (let q = 0; q < stations.length; q++) { stations[q].boardings = stBoard[q]; total += stBoard[q]; }
      this._data.rail.boardings = total;
    }

    this._data.rail.eventWalkIn = this._walkFans;
    if (this._eventWalkOn) {
      if (this._eventWalkDone.length !== this._eventWalk.length) this._eventWalkDone = new Float32Array(this._eventWalk.length);
      this._eventWalkDone.set(this._eventWalk);
      this._data.rail.eventWalkAt = this._eventWalkDone;
    } else this._data.rail.eventWalkAt = undefined;
    // What Inspect and the tests read is a finished copy: _lmAt is emptied and refilled over several frames each round.
    if (this._lmLinks > 0) {
      if (this._lmDone.length !== this._lmAt.length) this._lmDone = new Float32Array(this._lmAt.length);
      this._lmDone.set(this._lmAt);
      this._data.rail.landmarkWalkAt = this._lmDone;
      const shown = this._data.rail.landmarkByTrain ??= new Map<number, number>();
      for (const a of [...shown.keys()]) if (!this._lms.some((L) => L.anchor === a)) shown.delete(a);
      let heads: Record<number, [number, number]> | null = null;
      for (const L of this._lms) {
        let now = 0;
        for (const r of L.roads) now += this._lmAt[r];
        const was = shown.get(L.anchor);
        shown.set(L.anchor, was === undefined ? now : was + (now - was) * 0.25);   // the count swings 10–20% round to round
        const h = this._lmHead.get(L.anchor);
        if (h && (h[0] > 0 || h[1] > 0)) (heads ??= {})[L.anchor] = [Math.round(h[0] * 100) / 100, Math.round(h[1] * 100) / 100];
      }
      world.landmarkHead = heads;
    } else { this._data.rail.landmarkWalkAt = undefined; this._data.rail.landmarkByTrain = undefined; if (world.landmarkHead) world.landmarkHead = null; }
    if (this._lmLinks > 0) { const m = this._data.rail.landmarkLine ??= new Map<number, number>(); m.clear(); const cap = this._data.rail.capacity; for (const L of this._lms) { let line = 0; for (const l of L.links) { const v = trafficVolume(this._data, l.node) / (cap[l.node - this._n] > 0 ? cap[l.node - this._n] : 1); if (v > line) line = v; } m.set(L.anchor, line); } }
    else this._data.rail.landmarkLine = undefined;
    this._walkOn = false;
    this._firstIteration = false;
    trafficRoundDone(world, this._data);   // the counts for the screen, now that every market's round is whole
    return moved > SETTLED_LOAD || this._railEasing;
  }

  /** Wipe a market that has stopped running: no doors, no routes, no traffic. */
  private _emptyMarket(k: number): void {
    const { field, volume } = this._data.markets[k];
    const prev = this._prev[k], unstable = this._unstable[k];
    const roads = this._nodes, roadCount = this._nodeCount;
    for (let q = 0; q < roadCount; q++) {
      const i = roads[q];
      volume[i] = 0; prev[i] = 0; unstable[i] = 0;
      field.dist[i] = Infinity; field.doorCap[i] = 0; field.doorLoad[i] = 0;
    }
    field.count = 0;
    field.demandRatio = 0;
    field.demand = 0;
    field.stranded = 0;
  }

  /**
   * Fill `field` with the travel time from every road tile to the nearest
   * developed, non-abandoned zone tile of `zoneType`, and the way there
   * (Dijkstra from all doors at once). A zone is entered from an adjacent
   * street or avenue; its capacity is shared between its doors. For a market
   * (`market` given), buildings registered as destinations add their doors too.
   * With `sendersOf` given, the roads from which buildings send that market's
   * trips are destinations as well (for the way to customers and workers).
   */
  private _flood(world: World, zoneType: number, field: TrafficField, capPerLevel: number, market?: MarketKey, sendersOf?: MarketKey, shut?: Uint8Array): void {
    runSteps(this._floodSteps(world, zoneType, field, capPerLevel, market, sendersOf, shut));
  }

  /**
   * _flood in steps (System.steps): a pause every `floodPopsAStep` nodes taken off the heap, so one flood of
   * a big city does not hold a frame (it was the last piece of a pass that could not be cut: 20–30 ms on a
   * full Large map). Only a flood of more nodes than that is split. Its new map is made in a SPARE set of arrays and swapped into `field` when it is whole,
   * so nothing that reads the field while the flood is paused (the overlay, Inspect, the cars) ever sees it
   * half made: it reads the last whole one. The arrays `field` gives up become the spare. That works because
   * every field's arrays are alike off the node list (dist Infinity, doorCap 0: _newField, _clearOffRoad).
   */
  private *_floodSteps(world: World, zoneType: number, field: TrafficField, capPerLevel: number, market?: MarketKey, sendersOf?: MarketKey, shut?: Uint8Array): Steps {
    const roadClass = world.layers.roadClass;
    const zone      = world.layers.zone;
    const dev       = world.layers.devLevel;
    // A flood that cannot be split (no more nodes than a step takes) is made in the field itself, as it always
    // was, with no pause: so only a city big enough to need the pauses carries the spare arrays.
    const split = this._nodeCount > TransitSystem.floodPopsAStep;
    const spare = split ? (this._spare ??= this._newSpare(field.dist.length)) : null;
    const { dist, parent, order, doorCap } = spare ?? field;
    const roads = this._roads, roadCount = this._roadCount;
    const lots = this._lots, lotCount = this._lotCount;
    // The riders' head start to a landmark (_lmPrepare): every door starts `shift` later and the platforms beside
    // the landmark are seeded below; `shift` is taken off every time again once the map is whole.
    const shift = this._lmSeed && shut === undefined ? this._lmShift : 0;

    const nodes = this._nodes, nodeCount = this._nodeCount;
    for (let k = 0; k < nodeCount; k++) { const ri = nodes[k]; dist[ri] = Infinity; doorCap[ri] = 0; }
    this._heapSize = 0;
    this._queueReset();

    // Each lot's access roads come from _lotAccess (worked out once per change of the city, not per flood).
    const access = this._lotAccess(world);
    for (let q = 0; q < lotCount; q++) {
      const i = lots[q];
      if (zone[i] !== zoneType) continue;
      const a = q * 4;
      let doors = 0;
      for (let k = 0; k < 4; k++) if (access[a + k] >= 0) doors++;
      if (doors === 0) continue;
      const share = levelWeight(dev[i]) * capPerLevel / doors;
      for (let k = 0; k < 4; k++) { const ri = access[a + k]; if (ri >= 0) doorCap[ri] += share; }
    }

    // Building doors may start at more than 0 (a handicap: see DoorProvider). Zone doors never do.
    let handicapped = false, doorHandicap = false;
    const doorStart = this._doorStart, steerStart = this._steerStart;
    const fwEntry = this._fwEntry;
    if (market !== undefined && hasDoorProviders()) {
      const bldCap = this._bldCap;
      for (let k = 0; k < roadCount; k++) bldCap[roads[k]] = 0;
      extraDoors(world, market, (ri, cap, handicap = 0, steer = false) => {
        if (!(cap > 0) || ri < 0 || ri >= roadClass.length) return;
        // An open freeway point (connections.ts): its door is on the freeway's node over the pair's lead tile.
        if (roadClass[ri] === ROAD_NONE && fwEntry.length > 0 && fwEntry.includes(ri)) {
          const node = FREEWAY_SLOT * this._n + ri;
          if (shut === undefined || shut[node] === 0) doorCap[node] += cap;
          return;
        }
        if (shut !== undefined && shut[ri] !== 0) return;   // a full door, on a limited market's second try
        const rc = roadClass[ri];
        if (rc === ROAD_NONE || (isLimitedAccess(rc) && !isEntryTile(world, ri))) return;   // a highway has doors only at an outside connection
        // The tile's start before this door (Infinity for a new door): if this door lowers it, its kind of handicap is the tile's.
        const before = handicapped && doorCap[ri] > 0 ? doorStart[ri] : Infinity;
        if (handicap > 0 && !handicapped) {
          // The first handicap of this flood: every door so far starts at 0.
          handicapped = true;
          for (let k = 0; k < roadCount; k++) doorStart[roads[k]] = 0;
          doorStart[ri] = doorCap[ri] > 0 ? 0 : handicap;
        } else if (handicapped) {
          const h = handicap > 0 ? handicap : 0;
          doorStart[ri] = doorCap[ri] > 0 ? Math.min(doorStart[ri], h) : h;
        }
        // A steering handicap (DoorProvider `steer`) is kept apart for the reach. Where doors share a tile the smallest
        // start counts, so the tile's steering part is that door's: a later door with a smaller start, steered or not,
        // replaces it (CITY-ONCALL: steer 15 then 0 on one tile had stretched the reach by 15).
        if (steer && handicap > 0 && !doorHandicap) { doorHandicap = true; for (let k = 0; k < roadCount; k++) steerStart[roads[k]] = 0; }
        if (doorHandicap && handicapped && doorStart[ri] < before) steerStart[ri] = steer ? doorStart[ri] : 0;
        doorCap[ri] += cap; bldCap[ri] += cap;
      });
    }
    if (sendersOf !== undefined) {
      extraTrips(world, sendersOf, (ri, trips, railLevel = 0) => {
        if (!(trips > 0) || ri < 0 || ri >= roadClass.length || railLevel !== 0) return;   // riders already on a train are nobody's customers at the track
        const rc = roadClass[ri];
        if (rc !== ROAD_NONE && (!isLimitedAccess(rc) || isEntryTile(world, ri))) doorCap[ri] += trips;
      });
    }

    for (let k = 0; k < roadCount; k++) {
      const ri = roads[k];
      if (doorCap[ri] === 0) continue;
      const start = (handicapped ? doorStart[ri] : 0) + shift;
      dist[ri] = start;
      parent[ri] = -1;
      this._qPush(ri, start);
    }
    // Doors at open freeway points: on the freeway's node, starting at 0 like any plain door.
    for (let k = 0; k < fwEntry.length; k++) {
      const node = FREEWAY_SLOT * this._n + fwEntry[k];
      if (doorCap[node] === 0) continue;
      dist[node] = shift;
      parent[node] = -1;
      this._qPush(node, shift);
    }
    if (shift > 0) {
      // A platform within a walk of a landmark that takes this market: riders are there `h` sooner than the walk
      // from it to the gate would make it. Only people already on a train gain (nobody boards there: _floodRun).
      const cost = this._cost, xH = this._xH, boardTime = this._boardTime;
      for (const L of this._lms) for (const l of L.links) {
        const h = xH[l.e];
        if (!(h > 0) || doorCap[l.gate] === 0) continue;
        const d = Math.fround(dist[l.gate] + boardTime + l.time + (cost[l.gate] + cost[l.node]) * 0.5 - h);
        if (d < dist[l.node]) { dist[l.node] = d; parent[l.node] = l.gate; this._qPush(l.node, d); }
      }
    }
    let count = 0;
    for (;;) {
      count = this._floodRun(dist, parent, order, count, split ? TransitSystem.floodPopsAStep : Infinity);
      if (this._heapSize === 0 && this._bLive === 0) break;
      yield;
    }
    // The bucket queue lists a bucket's nodes in any order, but the sweep needs `order` by travel time: it hands a
    // stream to EVERY nearer neighbour, not only the parent, and one listed later has had its turn, so the stream
    // was left there (2026-12-25: 1–12% of a market's trips never reached a door). An insertion sort: `order` runs
    // from bucket to bucket in order already, so no node moves further than the length of its own bucket. Nodes
    // with the same time keep their order.
    if (TransitSystem.floodQueue === 'bucket') {
      // The times are copied out in `order`'s order first, so the sort reads memory in a row.
      let key = this._sortKey;
      if (key.length < count) key = this._sortKey = new Float32Array(order.length);
      for (let k = 0; k < count; k++) key[k] = dist[order[k]];
      for (let k = 1; k < count; k++) {
        const d = key[k];
        if (!(key[k - 1] > d)) continue;
        const node = order[k];
        let j = k - 1;
        for (; j >= 0 && key[j] > d; j--) { key[j + 1] = key[j]; order[j + 1] = order[j]; }
        key[j + 1] = d; order[j + 1] = node;
      }
    }
    if (shift > 0) { for (let k = 0; k < count; k++) dist[order[k]] -= shift; handicapped = true; }   // doors are no longer first in `order`
    // The doors' steering handicaps, kept with the map for the reach (_reachTimes): only a flood that had one.
    if (doorHandicap) {
      const fs = field.doorStart && field.doorStart.length === dist.length ? field.doorStart : (field.doorStart = new Float32Array(dist.length));
      const nr = steerStart.length;
      for (let k = 0; k < count; k++) { const i = order[k]; fs[i] = parent[i] < 0 && i < nr ? steerStart[i] : 0; }
    } else if (field.doorStart) field.doorStart = null;
    if (spare) {
      // Whole: swap it in. What the field held becomes the spare for the next flood.
      spare.dist = field.dist; spare.parent = field.parent; spare.order = field.order; spare.doorCap = field.doorCap;
      field.dist = dist; field.parent = parent; field.order = order; field.doorCap = doorCap;
    }
    field.count = count;
    field.handicapped = handicapped;
  }

  /**
   * Whether the way by road from `road` (along `parent`, to its door) ends at a gate of a walk-in place that platform
   * `platform` has fans' walking links to. Asked only of the few platforms with such links, at their ways out.
   */
  private _toLinkedVenue(road: number, platform: number, parent: Int32Array): boolean {
    let d = road;
    for (let k = 0; parent[d] >= 0 && k < 100_000; k++) d = parent[d];
    return d < this._n && (this._gateVenue[d] & this._linkVenue[platform]) !== 0;
  }

  /** The flood's main loop: take up to `limit` nodes off the heap. Returns the count of nodes in `order` so far. */
  private _floodRun(dist: Float32Array, parent: Int32Array, order: Int32Array, count: number, limit: number): number {
    const cost = this._cost, nb = this._nb;
    const useRail = this._useRail, usePortals = this._usePortals;
    const xHead = this._xHead, xNext = this._xNext, xTo = this._xTo, xStation = this._xStation, xTime = this._xTime, boardTime = this._boardTime;
    const bHead = this._bHead;
    const xWalk = this._xWalk, xTag = this._xWalkTag, walkTag = this._walkTag, walkOn = this._walkOn, walkNode = this._walkNode, walkLinked = this._walkLinked, n = this._n;
    const lmNode = this._lmNode, lmOn = this._lmShift > 0;
    for (;;) {
      let key: number, cur: number;
      if (this._bLive > 0) {
        // The bucket queue first: every key in it is below every key in the heap.
        if (limit-- <= 0) break;
        let b = this._bCur, e = bHead![b];
        while (e < 0) e = bHead![++b];
        this._bCur = b;
        bHead![b] = this._bNext[e];
        this._bLive--;
        key = this._bKey[e]; cur = this._bId[e];
      } else {
        if (this._heapSize === 0 || limit-- <= 0) break;
        key = this._heapKey[0];
        cur = this._pop();
      }
      if (key > dist[cur]) continue; // stale entry
      order[count++] = cur;

      const curCost = cost[cur];
      for (let k = cur * 4, end = k + 4; k < end; k++) {
        const ni = nb[k];
        if (ni < 0) continue;
        // Half of each tile is crossed when stepping from one to the next.
        const nd = Math.fround(key + (curCost + cost[ni]) * 0.5);
        if (nd < dist[ni]) {
          dist[ni] = nd;
          parent[ni] = cur;
          this._qPush(ni, nd);
        }
      }
      // A station's portal: from an access road onto the platform, or off it (riders only).
      // A freeway join: between a road and a lead tile (everyone).
      if (usePortals) {
        for (let e = xHead[cur]; e >= 0; e = xNext[e]) {
          const station = xStation[e] >= 0;
          if (station && !useRail) continue;
          const ni = xTo[e];
          const walkT = xWalk[e];
          // A walking link: fans only, off the train (ni is the platform) and in at a gate that is a door.
          if (walkT >= 0) { if (!walkOn || (walkTag === 0 ? xTag[e] !== 0 : (xTag[e] & walkTag) === 0) || cur >= n || parent[cur] >= 0) continue; }
          // Fans who get off at a station with walking links walk: its ordinary way out is closed to them. Where it is
          // left open (fans going on to another venue), only for those going on: one whose way by road ends at a gate
          // of a venue this platform walks to walks in instead, however much road lies between (else a station by a
          // gate road sent its fans in by road, as traffic: the 235k's arena, a ring of road by its new station, went
          // from 44% walking in to 17%; by its old one, 6 tiles off on an avenue the ring ran on, to 31%).
          else if (walkOn && walkTag === 0 && station && cur < n && (walkNode[ni] === 1 || (walkLinked[ni] === 1 && this._toLinkedVenue(cur, ni, parent)))) continue;
          // A platform with a head start to a landmark: nobody boards there, or a driver would gain the riders' head start by passing through the station.
          else if (lmOn && station && cur >= n && ni < n && lmNode[cur] === 1) continue;
          const nd = Math.fround(key + (station ? boardTime + Math.max(0, walkT) : xTime[e]) + (curCost + cost[ni]) * 0.5);
          if (nd < dist[ni]) {
            dist[ni] = nd;
            parent[ni] = cur;
            this._qPush(ni, nd);
          }
        }
      }
    }
    return count;
  }

  /**
   * The access roads of each developed lot, four slots a lot in `_lots`' order (the neighbours in the usual
   * order; -1 where there is none): the street or avenue tiles beside it, or beside its building's door tile
   * for a tile of a merged lot. Every flood and every round asked this of every lot again, though it changes
   * only when a road, a lot or a merged lot does: it is worked out once after each change of the pass's inputs
   * (_beginSteps sets _lotAccessStale) and read from then on. (ENGINEER 3, 2026-12-09: the flood was most of
   * the sim's cost at 100k on a phone.)
   */
  private _lotAccess(world: World): Int32Array {
    const lotCount = this._lotCount;
    if (!this._lotAccessStale && this._lotAccessFor === lotCount && this._lotAccessTable !== null) return this._lotAccessTable;
    const { width, height } = world.grid;
    const roadClass = world.layers.roadClass, lot = world.layers.lot, lots = this._lots;
    let table = this._lotAccessTable;
    if (table === null || table.length < lotCount * 4) table = this._lotAccessTable = new Int32Array(Math.max(lotCount * 4, 1024));
    for (let q = 0; q < lotCount; q++) {
      const i = lots[q];
      // A tile of a merged 2×2 lot with no road of its own takes its trips in and out through its building's (sim/lots.ts).
      const door = lot[i] !== 0 ? doorTile(world, i) : i;
      for (let k = 0; k < 4; k++) {
        const ri = neighbourIndex(door, k, width, height);
        table[q * 4 + k] = ri >= 0 && isAccessRoad(roadClass[ri]) ? ri : -1;
      }
    }
    this._lotAccessStale = false;
    this._lotAccessFor = lotCount;
    return table;
  }

  private _freeCost: Float32Array | null = null;
  private _freeTime: Float32Array | null = null;

  /**
   * For every node of `field`'s map: the time to its door along the way the map gives, with every tile at its
   * UNCONGESTED cost (a road's class, a freeway's or a piece's own time, a track tile's with its ramp and
   * junction; boarding and transfer times as they are). Worked out from the map as flooded (each node after
   * its parent), so it costs one pass over the nodes and no second flood. Only for a market whose reach is
   * judged this way (MarketDef.reachUncongested).
   */
  private _freeTimes(world: World, field: TrafficField): Float32Array {
    const cost = this._cost, nn = cost.length;
    const free = this._freeCost && this._freeCost.length === nn ? this._freeCost : (this._freeCost = new Float32Array(nn));
    const out = this._freeTime && this._freeTime.length === nn ? this._freeTime : (this._freeTime = new Float32Array(nn));
    // Each node's uncongested cost (never above what it costs now).
    const roadClass = world.layers.roadClass, classCost = this._classCost;
    const roads = this._roads, roadCount = this._roadCount;
    for (let k = 0; k < roadCount; k++) { const i = roads[k]; free[i] = Math.min(cost[i], classCost[roadClass[i]]); }
    if (this._fwCount > 0) {
      const fwNodes = this._fwNodes, leads = this._fwLeads, pieceKind = this._pieceKind, pcTime = this._pcTime, slot = FREEWAY_SLOT * this._n;
      const speed = BALANCE.freeway.speedMult, fwBase = 1 / (speed > 0 ? speed : 1);
      for (let q = 0; q < this._fwCount; q++) {
        const node = fwNodes[q];
        free[node] = Math.min(cost[node], q < leads ? fwBase : pcTime[pieceKind[node - slot]]);
      }
    }
    if (this._railCount > 0) {
      const RL = BALANCE.rail, n = this._n, kind = this._railKind, ramp = this._railRamp, nodes = this._railNodes;
      const base = 1 / (RL.speedMult > 0 ? RL.speedMult : 1), rampTime = RL.rampTime > 0 ? RL.rampTime : 0;
      for (let q = 0; q < this._railCount; q++) {
        const node = nodes[q], i = node - n, c = kind[i];
        let time = base;
        if (ramp[i]) time += rampTime;
        if (c === 3) time += RL.junction3.delay; else if (c >= 4) time += RL.junction4.delay;
        free[node] = Math.min(cost[node], time);
      }
    }
    // Along the map: a step costs half of each tile, plus the boarding or join time (what is left of the step
    // once the tiles' congested halves are taken off).
    const { order, parent, dist, count } = field;
    for (let k = 0; k < count; k++) {
      const i = order[k], p = parent[i];
      if (p < 0) { out[i] = dist[i]; continue; }
      const extra = dist[i] - dist[p] - (cost[p] + cost[i]) * 0.5;
      // A door's own value is its time (it may come later in `order` than a platform with a head start to it).
      out[i] = (parent[p] < 0 ? dist[p] : out[p]) + (free[p] + free[i]) * 0.5 + (extra > 0 ? extra : 0);
    }
    return out;
  }

  /**
   * The times the reach is judged on: `base` (the map's times, or _freeTimes) less the handicap of the door each
   * node's way ends at. A handicap steers which door a trip takes (a shared crowd's venues, sim/games.ts); it is
   * not time on the way, so a fan within reach of a steered venue is never stranded by it. `base` itself when no
   * door of the map had a handicap.
   */
  private _reachTimes(field: TrafficField, base: Float32Array): Float32Array {
    const fs = field.doorStart;
    if (!fs) return base;
    const n = base.length;
    const root = this._rootStart && this._rootStart.length === n ? this._rootStart : (this._rootStart = new Float32Array(n));
    const out = this._reachTime && this._reachTime.length === n ? this._reachTime : (this._reachTime = new Float32Array(n));
    const { order, parent, count } = field;
    // Each node after its parent in `order` (as _freeTimes reads it): its door's handicap is its parent's.
    for (let k = 0; k < count; k++) {
      const i = order[k], p = parent[i];
      // A parent that is a door is read straight (a platform with a landmark's head start can come before its gate).
      const h = p < 0 ? fs[i] : parent[p] < 0 ? fs[p] : root[p];
      root[i] = h;
      out[i] = base[i] - h;
    }
    return out;
  }

  /**
   * Put each origin zone's trips on its best adjacent road. Returns the total.
   * An origin further than `reach` from the nearest door sends nothing. With
   * `market` given, the trips buildings send in it are added too, each times
   * `scale`, straight onto the road tiles they start from. `freeReach`: the reach is judged on the uncongested
   * time of the way there (MarketDef.reachUncongested).
   */
  private _inject(world: World, field: TrafficField, originZone: number, rate: number, flow: Float32Array, reach = Infinity, market?: MarketKey, scale = 1, freeReach = false): number {
    const zone = world.layers.zone;
    const dev  = world.layers.devLevel;
    const roadClass = world.layers.roadClass;
    const lots = this._lots, lotCount = this._lotCount;
    const nodes = this._nodes, nodeCount = this._nodeCount;
    for (let k = 0; k < nodeCount; k++) flow[nodes[k]] = 0;
    field.stranded = 0;
    // No destination of this type anywhere: every trip wanted is stranded.
    const nowhere = field.count === 0;
    let total = 0, stranded = 0;
    if (rate !== 0) {
      const access = this._lotAccess(world), dist = field.dist;
      const far = reach < Infinity && !nowhere ? this._reachTimes(field, freeReach ? this._freeTimes(world, field) : dist) : dist;
      for (let q = 0; q < lotCount; q++) {
        const i = lots[q];
        if (zone[i] !== originZone) continue;
        const trips = levelWeight(dev[i]) * rate;
        if (nowhere) { stranded += trips; continue; }
        // The lot's access road nearest a destination (bestAccessRoad, from the remembered table: same order, same pick).
        let road = -1, bestDist = Infinity;
        for (let k = q * 4, end = k + 4; k < end; k++) { const ri = access[k]; if (ri >= 0 && dist[ri] < bestDist) { bestDist = dist[ri]; road = ri; } }
        if (road < 0 || !(dist[road] < Infinity) || far[road] > reach) { stranded += trips; continue; }
        flow[road] += trips;
        total += trips;
      }
    }
    if (market !== undefined) {
      const far = reach < Infinity && !nowhere ? this._reachTimes(field, freeReach ? this._freeTimes(world, field) : field.dist) : field.dist;
      extraTrips(world, market, (ri, n, railLevel = 0) => {
        if (!(n > 0) || ri < 0 || ri >= roadClass.length) return;
        if (railLevel === ON_FREEWAY) {
          // Cars driving in at an open freeway point: they start on the freeway's node there, nowhere else.
          if (!this._fwEntry.includes(ri)) return;
          const node = FREEWAY_SLOT * this._n + ri;
          const trips = n * scale;
          if (nowhere || !(field.dist[node] < Infinity) || far[node] > reach) { stranded += trips; return; }
          flow[node] += trips;
          total += trips;
          return;
        }
        if (railLevel !== 0) {
          // Riders coming in on a train: they start on the track of an outside rail connection, nowhere else.
          if (!(world.layers.rail[ri] & railLevel) || !isRailEntryTile(world, ri)) return;
          const node = railSlot(railLevel) * this._n + ri;
          const trips = n * scale;
          if (nowhere || !this._useRail || !(field.dist[node] < Infinity) || far[node] > reach) { stranded += trips; return; }
          flow[node] += trips;
          total += trips;
          return;
        }
        const rc = roadClass[ri];
        if (rc === ROAD_NONE || (isLimitedAccess(rc) && !isEntryTile(world, ri))) return;   // trips start on a highway only at an outside connection
        const trips = n * scale;
        if (nowhere || !(field.dist[ri] < Infinity) || far[ri] > reach) { stranded += trips; return; }
        flow[ri] += trips;
        total += trips;
      });
    }
    field.stranded = stranded;
    field.unreached = stranded;
    return total;
  }

  /**
   * A limited market (MarketDef.limited): cut the trips in `flow` down to what the doors of
   * `route` have room for. Doors within SPILL_RADIUS road tiles of each other count as one place
   * (the door tiles along an airport's front: _spill shares what arrives between them). Each trip
   * belongs to the place its quickest way ends at; a place wanted for more than its room keeps
   * that share of every trip that is its, and the rest is taken off `flow`. On the `first` try a
   * place's room is its doors' capacity, what is taken off is kept in `_retryFlow`, and the doors
   * of full places are noted in `_doorShut`, for _retry. On the second its room is what its doors
   * have left (`_room`). Returns the trips left in `flow`.
   */
  private _limitToRoom(route: TrafficField, flow: Float32Array, first: boolean): number {
    const nn = NODES_PER_TILE * this._n;
    const doorOf = this._doorOf ??= new Int32Array(nn);
    const want = this._doorWant ??= new Float32Array(nn);
    const placeRoom = this._placeRoom ??= new Float32Array(nn);
    const shut = this._doorShut ??= new Uint8Array(nn);
    const retry = this._retryFlow ??= new Float32Array(nn);
    const { order, count, parent, doorCap } = route;
    const nb = this._nb, room = this._room;
    const queue = this._bfsQueue, seen = this._bfsSeen, steps = this._bfsSteps;
    if (first) { const nodes = this._nodes; for (let k = 0; k < this._nodeCount; k++) retry[nodes[k]] = 0; }

    // Places: each door joins the place of the first door found within SPILL_RADIUS of it.
    for (let k = 0; k < count; k++) { const i = order[k]; if (parent[i] < 0) doorOf[i] = -1; }
    for (let k = 0; k < count; k++) {
      const door = order[k];
      if (parent[door] >= 0 || doorOf[door] >= 0) continue;
      doorOf[door] = door; want[door] = 0; placeRoom[door] = 0;
      const run = ++this._bfsRun;
      let head = 0, tail = 0;
      seen[door] = run; steps[door] = 0; queue[tail++] = door;
      while (head < tail) {
        const cur = queue[head++];
        if (cur !== door && route.dist[cur] < Infinity && parent[cur] < 0 && doorOf[cur] < 0) doorOf[cur] = door;
        if (steps[cur] >= SPILL_RADIUS) continue;
        for (let d = 0; d < 4; d++) {
          const ni = nb[cur * 4 + d];
          if (ni < 0 || ni >= this._n || seen[ni] === run) continue;
          seen[ni] = run; steps[ni] = steps[cur] + 1;
          queue[tail++] = ni;
        }
      }
    }
    for (let k = 0; k < count; k++) {
      const i = order[k];
      if (parent[i] >= 0) continue;
      // A door with no limit (MarketDef.limitedAtEntriesOnly: a seaport) has room for everything.
      const free = this._unlimitedDoor !== undefined && i < this._n && this._unlimitedDoor(i);
      placeRoom[doorOf[i]] += free ? Infinity : first ? doorCap[i] : room[i];
      if (first) shut[i] = 0;
    }
    // Each node's place: where its quickest way ends. Doors come before what leads to them in `order`.
    for (let k = 0; k < count; k++) { const i = order[k]; if (parent[i] >= 0) doorOf[i] = doorOf[parent[i]]; }
    for (let k = 0; k < count; k++) { const i = order[k]; if (flow[i] > 0) want[doorOf[i]] += flow[i]; }
    let left = 0;
    for (let k = 0; k < count; k++) {
      const i = order[k];
      const f = flow[i];
      if (!(f > 0)) continue;
      const place = doorOf[i];
      const fits = placeRoom[place];
      if (want[place] <= fits) { left += f; continue; }
      const keep = fits > 0 ? f * fits / want[place] : 0;
      flow[i] = keep;
      left += keep;
      if (first) retry[i] = f - keep;
    }
    // A place wanted for all its room or more is full: the second try leaves its doors out.
    if (first) for (let k = 0; k < count; k++) { const i = order[k]; if (parent[i] < 0 && want[doorOf[i]] >= placeRoom[doorOf[i]] - 1e-6) shut[i] = 1; }
    return left;
  }

  /**
   * A limited market's second try: the trips its full doors turned away (`_retryFlow`) look for a
   * door that still has room, with the full ones left out. What fits is swept onto the roads and
   * counted at those doors; what does not (no other door, none in reach, or no room there either)
   * stays home and is added to the field's `stranded`.
   */
  private _retry(world: World, def: MarketDef, field: TrafficField, turnedAway: number): void {
    const retry = this._retryFlow!, shut = this._doorShut!;
    const room = this._room;
    // Any door with room left? (After the first sweep a door's room is its capacity less what came.)
    let any = false;
    for (let k = 0; k < field.count && !any; k++) {
      const i = field.order[k];
      if (field.parent[i] < 0 && shut[i] === 0 && (room[i] > 1e-6 || (this._unlimitedDoor !== undefined && i < this._n && this._unlimitedDoor(i)))) any = true;
    }
    if (!any) { field.stranded += turnedAway; return; }
    const route = this._route ??= this._newField();
    this._flood(world, def.dest, route, marketCapacity(def), def.key, undefined, shut);
    // Trips with no way to an open door, or one beyond the market's reach, stay home. The reach on the way's
    // uncongested time where a provider asks for it (setRetryReachUncongested; the Games), as on the first try.
    const reach = marketReach(def);
    const far = reach < Infinity ? this._reachTimes(route, def.reachUncongested === true && retryReachUncongested(world, def.key) ? this._freeTimes(world, route) : route.dist) : route.dist;
    const nodes = this._nodes, nodeCount = this._nodeCount;
    let trying = 0;
    for (let k = 0; k < nodeCount; k++) {
      const i = nodes[k];
      if (!(retry[i] > 0)) continue;
      if (!(route.dist[i] < Infinity) || far[i] > reach) retry[i] = 0;
      else trying += retry[i];
    }
    const going = trying > 0 ? this._limitToRoom(route, retry, false) : 0;
    if (going > 0) {
      this._sweep(route, retry, field.doorLoad, false);
      field.demand += going;
      let cap = 0;
      for (let k = 0; k < field.count; k++) cap += field.doorCap[field.order[k]];
      field.demandRatio = cap > 0 ? field.demand / cap : 0;
    }
    field.stranded += turnedAway - going;
  }

  /**
   * Set each door's room for this iteration. When there are more trips than
   * capacity in total, every door's room is scaled up by the same factor, so
   * "over capacity" then means a door got more than its SHARE.
   */
  private _openDoors(field: TrafficField, demand: number): void {
    const { doorCap, doorLoad, order, count } = field;
    const room = this._room;
    let totalCap = 0;
    for (let k = 0; k < count; k++) totalCap += doorCap[order[k]];
    field.demandRatio = totalCap > 0 ? demand / totalCap : 0;
    field.demand = demand;
    const scale = Math.max(1, field.demandRatio);
    for (let k = 0; k < count; k++) {
      const ri = order[k];
      room[ri] = doorCap[ri] * scale;
      doorLoad[ri] = 0;
    }
  }

  /**
   * Sweep `flow` along the map `route` from farthest to nearest, so every
   * road tile accumulates the traffic passing through it (into `_raw`, which
   * is emptied first if `reset`). Traffic ends at the first door of `route`
   * it reaches, and is counted there in `doorLoad`.
   */
  private _sweep(route: TrafficField, flow: Float32Array, doorLoad: Float32Array, reset: boolean): void {
    const nb = this._nb;
    const { dist, parent, order, count } = route;
    const room = this._room;
    const raw = this._raw;
    const cost = this._cost;
    const roads = this._nodes, roadCount = this._nodeCount;
    if (reset) for (let k = 0; k < roadCount; k++) raw[roads[k]] = 0;
    const usePortals = this._usePortals, xHead = this._xHead;
    const walkOn = this._walkOn, walkIn = this._walkIn;
    this._sweepLoad = doorLoad;

    // Farthest first: every tile a stream is handed to is nearer, so it is
    // handled later.
    for (let k = count - 1; k >= 0; k--) {
      const ri = order[k];
      const f = flow[ri];
      if (f === 0) continue;
      raw[ri] += f;
      if (parent[ri] < 0) {
        // A door: the stream ends here. (It may get more than it has room
        // for; _spill deals with that.)
        doorLoad[ri] += f;
        room[ri] -= f;
        // Fans who walked in from a platform are in the seats but were never on this tile's road.
        if (walkOn && walkIn[ri] > 0) { raw[ri] -= Math.min(raw[ri], walkIn[ri]); this._walkAt[ri] += walkIn[ri]; if (this._walkTag !== 0) this._lmAt[ri] += walkIn[ri] / this._curWeight; walkIn[ri] = 0; }
        continue;
      }

      // Hand the stream on to every neighbour that is nearer the destination,
      // not just the best one: most to the best, less to each the more of a
      // detour it is. Near-equal routes then share traffic, and a small
      // change in cost shifts a little traffic instead of flipping all of it.
      // A node with a portal (a station's access road, or its platform) has more ways on than four.
      if (usePortals && xHead[ri] >= 0) { this._handOnAtPortal(route, flow, ri, f); continue; }

      const here = dist[ri], hereCost = cost[ri];
      let n0 = -1, n1 = -1, n2 = -1, n3 = -1;
      let w0 = 0, w1 = 0, w2 = 0, w3 = 0;
      for (let d = 0; d < 4; d++) {
        const ni = nb[ri * 4 + d];
        if (ni < 0 || !(dist[ni] < here)) continue;
        // How much longer the trip is via this neighbour than via the best one.
        const detour = dist[ni] + (hereCost + cost[ni]) * 0.5 - here;
        const wgt = detour <= 0 ? 1 : Math.exp(-ROUTE_SPREAD * detour);
        if (d === 0) { n0 = ni; w0 = wgt; } else if (d === 1) { n1 = ni; w1 = wgt; }
        else if (d === 2) { n2 = ni; w2 = wgt; } else { n3 = ni; w3 = wgt; }
      }
      const total = w0 + w1 + w2 + w3;
      if (total <= 0) { flow[parent[ri]] += f; continue; }
      const share = f / total;
      if (n0 >= 0) flow[n0] += share * w0;
      if (n1 >= 0) flow[n1] += share * w1;
      if (n2 >= 0) flow[n2] += share * w2;
      if (n3 >= 0) flow[n3] += share * w3;
    }
  }

  /**
   * _sweep's handing on, for a node that has portals: the same split by
   * detour, over its neighbours and its portals alike. What goes from a road
   * onto a platform is counted as boarding at that station.
   */
  private _handOnAtPortal(route: TrafficField, flow: Float32Array, ri: number, f: number): void {
    const n = this._n;
    const nb = this._nb, cost = this._cost;
    const { dist, parent } = route;
    const xNext = this._xNext, xTo = this._xTo, xStation = this._xStation, xTime = this._xTime;
    const useRail = this._useRail;
    const to = this._candTo, wt = this._candW, st = this._candSt;
    const here = dist[ri], hereCost = cost[ri], boardTime = this._boardTime;
    let cnt = 0, total = 0;
    for (let d = 0; d < 4; d++) {
      const ni = nb[ri * 4 + d];
      if (ni < 0 || !(dist[ni] < here)) continue;
      const detour = dist[ni] + (hereCost + cost[ni]) * 0.5 - here;
      const w = detour <= 0 ? 1 : Math.exp(-ROUTE_SPREAD * detour);
      to[cnt] = ni; wt[cnt] = w; st[cnt] = -1; cnt++; total += w;
    }
    let parentStation = -1, parentWalk = false;
    const walkOn = this._walkOn, lmOn = walkOn && this._lmSeed === false && this._lmSlot >= 0 && ri >= n, getOff = BALANCE.landmarks.stationHeadStart.getOff;
    for (let e = this._xHead[ri]; e >= 0; e = xNext[e]) {
      const station = xStation[e] >= 0;
      if (station && !useRail) continue;   // a station's portal is for riders; a freeway join is for everyone
      const ni = xTo[e];
      const walkT = this._xWalk[e];
      // The same rules as the flood's: a walking link is for fans getting off, into a gate that is a door;
      // and a platform with walking links has no other way out for fans.
      if (walkT >= 0) { if (!walkOn || (this._walkTag === 0 ? this._xWalkTag[e] !== 0 : (this._xWalkTag[e] & this._walkTag) === 0) || ri < n || parent[ni] >= 0) continue; }
      else if (walkOn && this._walkTag === 0 && station && ri >= n && (this._walkNode[ri] === 1 || (this._walkLinked[ri] === 1 && this._toLinkedVenue(ni, ri, parent)))) continue;
      else if (this._lmShift > 0 && station && ri < n && ni >= n && this._lmNode[ni] === 1) continue;   // nobody boards at a platform with a head start (as the flood)
      if (ni === parent[ri]) { parentStation = xStation[e]; parentWalk = walkT >= 0; }
      // A walking link with a head start counts as that much shorter (so its gate, a door, need not be nearer).
      // Also where the head start is held back (a full line): riders already passing the landmark's station weigh
      // the walk in as `getOff` shorter, so they get off there rather than ride on. That puts nobody new on the line.
      const h = lmOn && walkT >= 0 && this._xLm[e] >= 0 ? (this._xH[e] > getOff ? this._xH[e] : getOff) : 0;
      if (cnt >= to.length || !(dist[ni] - h < here)) continue;
      const detour = dist[ni] - h + (station ? boardTime + Math.max(0, walkT) : xTime[e]) + (hereCost + cost[ni]) * 0.5 - here;
      const w = detour <= 0 ? 1 : Math.exp(-ROUTE_SPREAD * detour);
      to[cnt] = ni; wt[cnt] = w; st[cnt] = walkT >= 0 ? WALK_IN : xStation[e]; this._candLm[cnt] = h > 0 && !(dist[ni] < here) ? this._xLm[e] : -1; cnt++; total += w;
    }
    // Walkers share the gates by the room each has left, not by which is a tile nearer: a gate given more than
    // its share would send the rest round to the next one by road (_spill), and walkers load no street.
    if (walkOn && ri >= n) {
      const room = this._room;
      let ww = 0, rr = 0;
      for (let k = 0; k < cnt; k++) if (st[k] === WALK_IN) { ww += wt[k]; rr += Math.max(0, room[to[k]]); }
      if (rr > 0) for (let k = 0; k < cnt; k++) if (st[k] === WALK_IN) wt[k] = ww * Math.max(0, room[to[k]]) / rr;
    }
    const boarding = ri < n;   // from a road, a portal leads onto a platform
    const perTrip = 1 / this._curWeight;
    if (total <= 0) {
      flow[parent[ri]] += f;
      if (boarding && parentStation >= 0) this._stBoard[parentStation] += f * perTrip;
      if (parentWalk) { this._walkIn[parent[ri]] += f; if (this._walkTag === 0) this._walkFans += f * perTrip; }
      return;
    }
    const share = f / total;
    for (let k = 0; k < cnt; k++) {
      const amount = share * wt[k];
      if (st[k] === WALK_IN && !(dist[to[k]] < here)) {
        // A gate reached by a head start is not nearer, so its turn in the sweep has passed: the walkers arrive
        // at its door here (as _sweep does at a door; they were never on its road).
        this._lmArrive(route, this._candLm[k], to[k], amount, perTrip);
        continue;
      }
      flow[to[k]] += amount;
      if (st[k] === WALK_IN) { this._walkIn[to[k]] += amount; if (this._walkTag === 0) this._walkFans += amount * perTrip; }
      else if (boarding && st[k] >= 0) this._stBoard[st[k]] += amount * perTrip;
    }
  }

  /**
   * What arrived at a building's door beyond its room drives on to the zones:
   * from that door, along the way to the nearest zone door of `zoneType`,
   * adding to the roads in between. Without this a small building door near
   * homes would swallow every trip of its neighbourhood (the spill only looks
   * SPILL_RADIUS tiles for room) and the trips would never be on the road. A
   * door shared by a building and a zone keeps its excess, like any zone door,
   * and so does every door when no zone door can be reached.
   */
  private _passOn(world: World, zoneType: number, capPerLevel: number, field: TrafficField): void {
    const { order, count, parent, doorLoad } = field;
    const room = this._room, bldCap = this._bldCap, raw = this._raw;
    let any = false;
    for (let k = 0; k < count; k++) {
      const door = order[k];
      if (parent[door] >= 0) { if (field.handicapped) continue; break; }   // doors come first in `order` (travel time 0) unless some have a handicap
      if (bldCap[door] > 0 && -room[door] > 1e-6) { any = true; break; }
    }
    if (!any) return;

    const route = this._route ??= this._newField();
    this._flood(world, zoneType, route, capPerLevel);
    if (route.count === 0) return;
    const onward = this._onward;
    const roads = this._nodes, roadCount = this._nodeCount;
    for (let k = 0; k < roadCount; k++) onward[roads[k]] = 0;
    for (let k = 0; k < count; k++) {
      const door = order[k];
      if (parent[door] >= 0) { if (field.handicapped) continue; break; }
      const excess = -room[door];
      if (!(bldCap[door] > 0) || !(excess > 1e-6)) continue;
      if (!(route.dist[door] < Infinity) || route.parent[door] < 0) continue;   // no zone door to go on to, or this is one
      onward[door] = excess;
      doorLoad[door] -= excess;
      room[door] = 0;
      // The sweep below counts these trips on this tile again as they leave: they are the same vehicles.
      raw[door] = raw[door] > excess ? raw[door] - excess : 0;
    }
    this._sweep(route, onward, doorLoad, false);
  }

  /**
   * Pass each over-full door's excess to doors with room within SPILL_RADIUS
   * road tiles, nearest first, adding the traffic to the roads in between.
   * Doors are handled in a fixed order and nothing here depends on earlier
   * iterations, so the result is the same every time for the same inputs.
   */
  private _spill(_world: World, field: TrafficField): void {
    const nb = this._nb;
    const { order, count, parent, doorLoad, doorCap, handicapped } = field;
    const room = this._room;
    const raw = this._raw;
    const queue = this._bfsQueue, from = this._bfsFrom, seen = this._bfsSeen, steps = this._bfsSteps;
    const walkOn = this._walkOn, walkAt = this._walkAt;

    for (let k = 0; k < count; k++) {
      const door = order[k];
      if (parent[door] >= 0) { if (handicapped) continue; break; }   // doors come first in `order` (travel time 0) unless some have a handicap
      if (door >= this._n) continue;   // a freeway point's door: what does not fit there stays there (the search below walks road tiles only)
      let excess = -room[door];
      if (excess <= 1e-6) continue;

      // Breadth-first over road tiles from the door.
      const run = ++this._bfsRun;
      let head = 0, tail = 0;
      seen[door] = run; steps[door] = 0; from[door] = -1;
      queue[tail++] = door;
      while (head < tail && excess > 1e-6) {
        const cur = queue[head++];
        if (cur !== door && room[cur] > 0 && (parent[cur] < 0 || (handicapped && doorCap[cur] > 0))) {
          // A door with room: send it what fits, along the way we came.
          const take = excess < room[cur] ? excess : room[cur];
          room[cur] -= take;
          doorLoad[cur] += take;
          doorLoad[door] -= take;
          room[door] += take;
          excess -= take;
          // Fans on foot at a full gate go round to the next one on foot: they load no street.
          let drive = take;
          if (walkOn && walkAt[door] > 0) {
            const onFoot = take < walkAt[door] ? take : walkAt[door];
            walkAt[door] -= onFoot; walkAt[cur] += onFoot; drive -= onFoot;
          }
          if (drive > 0) for (let t = cur; t !== door; t = from[t]) raw[t] += drive;
        }
        if (steps[cur] >= SPILL_RADIUS) continue;
        for (let d = 0; d < 4; d++) {
          const ni = nb[cur * 4 + d];
          if (ni < 0 || seen[ni] === run) continue;
          seen[ni] = run; steps[ni] = steps[cur] + 1; from[ni] = cur;
          queue[tail++] = ni;
        }
      }
    }
  }

  /**
   * Merge this iteration's volumes (`_raw`) into `out`, tile by tile. A tile
   * whose volume is the same as on the previous iteration takes the new
   * value as it is, so a change (a new road, a grown zone) shows at once and
   * nothing else is disturbed. A tile whose volume keeps changing — routes
   * trading traffic as they jam — is averaged over its recent iterations
   * instead, so it shows the split rather than flickering. Returns the
   * largest change in volume / capacity.
   */
  private _merge(world: World, out: Float32Array, prev: Float32Array, unstable: Uint8Array): number {
    const roadClass = world.layers.roadClass;
    const raw = this._raw;
    const first = this._firstIteration;
    const roads = this._nodes, roadCount = this._nodeCount;
    const n = this._n, railCap = this._railCap;
    const fwFrom = FREEWAY_SLOT * n, fwCap = this._fwCap, pieceKind = this._pieceKind, pcCap = this._pcCap;

    let moved = 0;
    for (let k = 0; k < roadCount; k++) {
      const i = roads[k];
      const r = raw[i], o = out[i], before = prev[i];
      if (r === 0 && o === 0 && before === 0) continue;
      prev[i] = r;
      const cap = i < n ? roadCapacity(roadClass[i]) : i >= fwFrom ? (pieceKind[i - fwFrom] !== 0 ? pcCap[pieceKind[i - fwFrom]] : fwCap) : (railCap[i - n] || 1);
      let next: number;
      if (first) {
        next = r;
        unstable[i] = 0;
      } else if (Math.abs(r - before) <= cap * STABLE_LOAD) {
        // Unchanged since last round. A tile that changed once (an edit)
        // takes the new value now; one that has been swinging for a while
        // has to hold still for as long before it is trusted again.
        if (unstable[i] <= 1) {
          next = r;
          unstable[i] = 0;
        } else {
          unstable[i]--;
          next = o + (r - o) / (unstable[i] + 1);
        }
      } else {
        const rounds = unstable[i] < AVERAGE_WINDOW ? unstable[i] + 1 : AVERAGE_WINDOW;
        unstable[i] = rounds;
        next = o + (r - o) / (rounds + 1);
      }
      out[i] = next;
      // A tile that has been averaging for a full window has reached its
      // split; its remaining wobble does not count as "still settling".
      if (unstable[i] >= AVERAGE_WINDOW) continue;
      // One that is partway to a new value does, however small the step:
      // stopping now would leave it stranded halfway.
      if (unstable[i] > 0) { moved = 1; continue; }
      const rel = Math.abs(next - o) / cap;
      if (rel > moved) moved = rel;
    }
    return moved;
  }

  /**
   * The flood's queue: a bucket queue (the default since 2026-12-09: ENGINEER 3 measured a quarter off the whole
   * sim at 1M) in place of the binary heap, which stays as `'heap'` (`?flood=heap`, `FLOOD_QUEUE=heap` in Node). A bucket is HALF the least travel cost of any node wide, and every step from a
   * node to the next costs at least that least cost, so a node is never reached more cheaply from another in
   * its own bucket: the nodes of a bucket can be taken in any order and the travel times come out the same as
   * the heap's. Only which of two ways of EQUAL time is kept (`parent`) and the order nodes of nearly equal
   * time are listed in (`order`) may differ; a node's parent is always in an earlier bucket, so `order` still
   * lists every parent before its children. Keys past the last bucket go to the heap, which is taken from once
   * the buckets are empty (all its keys are higher), so a long or slow way costs speed, not rightness.
   */
  static floodQueue: 'heap' | 'bucket' = (globalThis as { process?: { env?: Record<string, string | undefined> } }).process?.env?.FLOOD_QUEUE === 'heap' ? 'heap' : 'bucket';

  /** Buckets of the bucket queue: keys past them go to the heap. */
  static floodBuckets = 1 << 16;

  /** Empty the bucket queue and size its buckets for the flood about to begin (after the costs are set). */
  private _queueReset(): void {
    if (this._bHead && this._bMax >= 0) this._bHead.fill(-1, 0, this._bMax + 1);
    this._bCount = 0; this._bLive = 0; this._bCur = 0; this._bMax = -1; this._bLimitKey = 0;
    if (TransitSystem.floodQueue !== 'bucket') return;
    const cost = this._cost, nodes = this._nodes, nodeCount = this._nodeCount;
    let least = Infinity;
    for (let k = 0; k < nodeCount; k++) { const c = cost[nodes[k]]; if (c < least) least = c; }
    if (!(least > 0) || least === Infinity) return;      // a node with no cost: the heap
    const buckets = TransitSystem.floodBuckets;
    if (!this._bHead || this._bHead.length !== buckets) this._bHead = new Int32Array(buckets).fill(-1);
    const width = least * 0.5;
    this._bInv = 1 / width;
    this._bLimitKey = width * (buckets - 1);
  }

  /** Put a node in the flood's queue: its bucket, or the heap for a key past the last bucket (or with the trial off). */
  private _qPush(id: number, key: number): void {
    if (!(key < this._bLimitKey)) { this._push(id, key); return; }
    const b = (key * this._bInv) | 0;
    const e = this._bCount;
    if (e === this._bId.length) {
      const size = Math.max(1024, e * 2);
      const next = new Int32Array(size), ids = new Int32Array(size), keys = new Float32Array(size);
      next.set(this._bNext); ids.set(this._bId); keys.set(this._bKey);
      this._bNext = next; this._bId = ids; this._bKey = keys;
    }
    this._bCount = e + 1;
    const head = this._bHead!;
    this._bId[e] = id; this._bKey[e] = key; this._bNext[e] = head[b];
    head[b] = e;
    this._bLive++;
    if (b > this._bMax) this._bMax = b;
    if (b < this._bCur) this._bCur = b;
  }

  private _push(id: number, key: number): void {
    if (this._heapSize === this._heapKey.length) this._growHeap();
    const keys = this._heapKey, ids = this._heapId;
    let i = this._heapSize++;
    while (i > 0) {
      const p = (i - 1) >> 1;
      if (keys[p] <= key) break;
      keys[i] = keys[p]; ids[i] = ids[p];
      i = p;
    }
    keys[i] = key; ids[i] = id;
  }

  /** Twice the room, keeping what is in the heap. */
  private _growHeap(): void {
    const keys = new Float32Array(this._heapKey.length * 2), ids = new Int32Array(this._heapId.length * 2);
    keys.set(this._heapKey); ids.set(this._heapId);
    this._heapKey = keys; this._heapId = ids;
  }

  /**
   * Give market `k` its own field, volume and convergence arrays, copied from the ones the markets that have
   * never carried trips share. Those get only writes that are the same for every such market (_emptyMarket,
   * _clearOffRoad), so the copy holds exactly what the market's own arrays would have held.
   */
  private _adopt(k: number): void {
    const m = this._data.markets[k], shared = m.field;
    const field: TrafficField = {
      ...shared,
      dist: copySparse(shared.dist), parent: copySparse(shared.parent), order: copySparse(shared.order),
      doorCap: copySparse(shared.doorCap), doorLoad: copySparse(shared.doorLoad),
    };
    m.field = field;
    m.volume = copySparse(m.volume);
    this._prev[k] = copySparse(this._prev[k]);
    this._unstable[k] = copySparse(this._unstable[k]);
    this._own[k] = true;
    // The ways to shops and jobs are these markets' own fields unless a pass has set others.
    const data = this._data;
    if (m === data.shopping && data.toShops === shared) data.toShops = field;
    if (m === data.jobs && data.toJobs === shared) data.toJobs = field;
  }

  private _pop(): number {
    const keys = this._heapKey, ids = this._heapId;
    const top = ids[0];
    const size = --this._heapSize;
    if (size > 0) {
      const key = keys[size], id = ids[size];
      let i = 0;
      for (;;) {
        let c = 2 * i + 1;
        if (c >= size) break;
        if (c + 1 < size && keys[c + 1] < keys[c]) c++;
        if (keys[c] >= key) break;
        keys[i] = keys[c]; ids[i] = ids[c];
        i = c;
      }
      keys[i] = key; ids[i] = id;
    }
    return top;
  }
}
