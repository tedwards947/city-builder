// Draws a frame: the cached chunk layer, then everything that sits on top of
// it and changes from frame to frame.
//
// This file is the order of the passes and the passes themselves. The parts
// with their own rules live elsewhere:
//   ChunkCache.ts      when a chunk of the static layer is redrawn
//   chunkPainter.ts    what the static layer looks like, and its signature
//   flatTiles.ts       the flat look used in the static layer
//   clay/*             sprites, trees, roads and cars, badges, routes

import { drawLandmarkArt } from './clay/landmarkArt';
import { drawGamesBuilding } from './clay/gamesArt';
import { venueArtLoaded } from './clay/venueSprites';
import { drawFairground } from './clay/fairArt';
import { venueOfKinds } from '../sim/bigEvents';
import { drawDriveIn } from './clay/driveInArt';
import { drawFairPin, keepFairPin, keepGamesPin } from './clay/fairPin';
import { stadiumStatus } from './clay/gamesCrowd';
import { beginFrameReport, frameReport, noteMotion, MOTION_FPS, RAIL_FPS, STEPPED_FPS, type FrameReport } from './frameReport';
import { drawViewHighlight } from './viewHighlight';
import { drawFireArrow, drillFireTile, fireArrowAt } from './fireArrow';
import { drawRiskSpots, VIEW_RISK, RISK_COLOUR } from './riskSpots';
import { CoverageView, isCoverageOverlay, COVER_IN_COLOUR, COVER_OUT_COLOUR, COVER_FULL_COLOUR, type CoverageOverlay } from './coverageView';
import { drawLeisureBuilding, drawLeisurePins } from './clay/leisureArt';
import { drawCapstone, isCapstoneArt } from './clay/capstoneArt';
import { drawCapstoneFlights } from './clay/capstoneAnim';
import { isLeisureKind } from '../sim/leisure';
import { beginBeachFrame, drawBeachTile } from './clay/beachProps';
import { isLotAnchor, lotShape, LOT_SIZE } from '../sim/lots';
import { isFreewayPieceKind, TERRAIN_WATER, isStadiumKind, BUILDING_AIRPORT, BUILDING_FAIRGROUND, BUILDING_DRIVE_IN, isSeaportKind, BUILDING_STATION, BUILDING_STATION_L, BUILDING_STATION_ELEVATED, BUILDING_RAMP_ELEVATED, BUILDING_RAMP_SUBWAY, BUILDING_SUBWAY_STATION, BUILDING_SUBWAY_CROSS, RAIL_ELEVATED, RAIL_SUBWAY, RAIL_GROUND, BUILDING_FARMSTEAD } from '../sim/constants';
import { drawFreeway, freewayUnjoinedSpots, FREEWAY_LIFT } from './freewayArt';
import { columnRises, hidesRoad, RISE_ROWS, standsOver } from './bigRise';
import { IN_FRONT_ROWS, FREEWAY_SHADOW, castsFreewayShadow, lateBehind, lateRise } from './inFront';
import { LateDraws, OVER_LOTS, drawAround, type Rect } from './lateDraws';
import { daylight } from './daylight';
import { drawNightShade } from './nightShade';
import { NightLights } from './nightLights';
import { CAR_LIGHTS_FROM, CAR_LIGHTS_ON, type CarLights } from './carLights';
import { noteFreewayCars } from './freewayArt';
import { drawRailTile, drawStation, drawElevatedIslandTops, railArtReady, drawRamp, drawRampTrack, drawElevatedLayer, drawSubwayLayer, drawSubwayEntrance, drawSubwayRampShade } from './clay/rail';
import { railLinks } from '../sim/rail';
import { ownedMask } from '../sim/annex';
import { farmsteadAt, planFarmstead } from '../sim/farmland';
import { countryside, drawFarmstead, farmKindAt } from './countryside';
import { drawTrains } from './clay/trains';
import { buildingSeats, homeSeat } from '../sim/serviceCapacity';
import { drawConnectionStubs, drawConnectionHints } from './clay/connectionStubs';
import { tileSetEdges, clusterTiles, type TilePoint } from './clay/tileOutline';
import { isLargeBuilding, placementRules, footprintTiles, footprintEdge, buildingShape, hasDocks, shapeRoles, overheadPlatform } from '../sim/buildingShapes';
import { buildingKindForPlacing } from '../input/InputController';
import { placementFor } from '../input/placement';
import { placeTag, type Box } from './tagPlace';
import { openWater } from '../sim/openWater';
import { seaports, portTrade, shipRoute } from '../sim/seaport';
import { shipRuns, shipsAt, SHIP_LENGTH, type Run, type Berth, type ShipState } from './clay/ships';
import { drawAirport, airportArtReady, drawAirportNoRoad } from './clay/airport';
import { airportSkyBoost } from '../sim/gamesVenues';
import { t as tr } from '../i18n';
import { buildingTripsAt } from '../sim/buildingTraffic';
import { shapeBox, shapeTiles, drawBigStandIn, drawBigArtExtras, footprintBand } from './clay/bigBuildings';
import { layoutRequestBadges, drawRequestBadge, drawRequestOutcome, type RequestBadge, type RequestOutcome } from './clay/requestBadges';
import type { PcPreview } from '../ui/pcPreview';
import type { LandscapePreview, TagTone } from '../ui/landscapePreview';
import type { World } from '../sim/World';
import type { Camera, TileBounds } from './Camera';
import { Projection, TILE_SIZE } from './Projection';
import { resolvePalette, resolveTilePalette } from './CharacterPalette';
import type { VibeState } from './SpriteTypes';
import { SmoothZoom } from './SmoothZoom';
import { DistrictMap, districtViewOn, CHARACTERS, CHARACTER_RGB } from './districtMap';
import { PeopleView, peopleViewOn } from './peopleView';
import { peopleMap } from '../sim/people';
import { feelDesigns, updateFeelLooks } from './clay/feelLook';
import { districts } from '../sim/districts';
import { legendPlace, wrapText } from './legendPlace';
import { VIBE_COLORS } from './vibeColors';
import { ChunkCache } from './ChunkCache';
import { makeStructurePainter, chunkEmitters, mergedLotVibe } from './structurePainter';
import { CHUNK_SIZE } from '../sim/Grid';
import { chunkPainter, CLAY_TREE_MIN_TILE } from './chunkPainter';
import { drawnRoadAt, drawnRoadsAround } from './drawnRoads';
import { marathonCourse, marathonView } from './marathonView';
import { cruiseToDraw } from './cruiseView';
import { cruiseShow } from '../sim/cruise';
import { cruiseArms, cruiseLights, drawCruiseTile, type CruiseDay } from './clay/cruiseArt';
import { drawMarathonRoute, flagTop } from './marathonRoute';
import { drawRouteDraw } from './marathonDraw';
import { drawLoopMark } from './loopMark';
import { drawFinishDrag } from './clay/marathonDrag';
import { drawRaceTile, marathonPinAt, raceArms, raceShows, type RaceDay } from './clay/marathonArt';
import { gameClock } from './clay/stadiumField';
import { pavements, zebraTurn, type Pavements } from './pavements';
import { drawPerson, drawWalkers, walkersShow } from './walkers';
import { gardenPeople } from './clay/suburbProps';
import { withNightPaving } from './clay/nightPaving';
import { drawMergedFront, nightStep, withFeelProps } from './clay/shopProps';
import { drawClubLine, drawRiders, drawStreetSide, streetAt, streetPropsShow } from './streetProps';
import { drawShip } from './clay/shipArt';
import { drawWater } from './waterArt';
import { ambientClock, ambientMoves } from './ambient';
import { clayArtEpoch, loadClaySprites, beginClayFrame, pickClaySprite, lotVibe, bigClaySprite, drawClaySprite, LOOK_NO_POWER, collectClayEffects, drawClayEffects, drawClayFire, drawClaySmolder, type ClayEffect } from './clay/ClaySprites';
import { wildTreesEpoch, loadWildTrees, wildTreesReady, beginWildTreeFrame, drawWildTrees, wildDensity, wildVariant } from './clay/wildTrees';
import { roadTrafficCars, beginTrafficFrame, drawTrafficCars, type TrafficCar, type CarHold } from './clay/roads';
import { drawBigLot, beginBigLotFrame, planBigLot, bigLotRise, MAX_LOT_RISE, drawPairLot, pairSprite, planPair, pairRise } from './clay/bigLots';
import { trafficVolume, shownRoadLoad } from '../sim/TrafficData';
import { emptyLotBadgeRadius, findProblemClusters, drawProblemBadge, pinRadius, crimeProblem, healthProblem, lotProblemMask, CRIME_BADGE_MIN, SICKNESS_BADGE_MIN, type ProblemCluster, type BadgeKind } from './clay/problemPins';
import { drawCommuteRoutes } from './clay/commuteRoute';
import { BALANCE } from '../data/balance';
import { ZONE_NONE, ZONE_R, ROAD_NONE, ROAD_STREET, ROAD_AVENUE, VEG_NONE, BUILDING_NONE } from '../sim/constants';
import { CJK_SANS } from './canvasFont';

/**
 * Up to this tile size (zoom 3) the standing layer is cached per chunk; closer, it is drawn per tile. It was 24 (zoom
 * 1.5), but the game now starts at 30 px a tile (#750) and the title tour rests at 32–42 (ENG3, 2026-12-09: both drew
 * every sprite every frame). A chunk drawn at the exact size is as sharp as drawing per tile; at 48 a chunk is
 * ~2.4 MB and a full large screen ~35 MB, inside the caps.
 */
const STRUCTURE_MAX_TILE = 48;
/** Standing-layer chunks drawn again per frame because what they show changed (a vibe pass changes many at once). */
const STRUCTURE_REPAINTS_PER_FRAME = 8;
/**
 * The standing layer's memory cap: 96 MB, or 32 MB on a touch screen (iPad and phone Safari give a page far less).
 * Zoomed out a full screen of it is about 17–24 MB on a large monitor.
 */
const coarsePointer = (): boolean => typeof matchMedia === 'function' && matchMedia('(pointer: coarse)').matches;
function structureCapBytes(): number {
  return (coarsePointer() ? 32 : 96) * 1024 * 1024;
}
/**
 * The ground layer's memory cap: 128 MB, or 48 MB on a touch screen. Its chunks are bigger zoomed in (a full screen
 * at the closest zoom is 25–50 MB), and before the cap a Large map kept every chunk it had seen (about 256 MB at zoom 1).
 */
function groundCapBytes(): number {
  return (coarsePointer() ? 48 : 128) * 1024 * 1024;
}

/** A merged lot among the buildings put back (LateDraws.putBack `what`): below 0, so its first tile's own picture is another. */
const lotKey = (anchor: number): number => -1 - anchor;

/** A tall merged-lot building's opacity while the pointer is on a tile behind it. */
const LOT_FADED_ALPHA = 0.22;

/** A whole-map tint the renderer can draw over the tiles. */
/** Zone and dezone tools: they act on a whole merged lot. */
const isZoneTool = (tool: string): boolean => tool.startsWith('zone');

export type MapOverlay = 'none' | 'vibe' | 'school' | 'health' | 'police' | 'fireCover' | 'landValue';

/** Everything about a frame besides the world and the camera. All optional. */
export interface RenderOptions {
  /** The game's speed (0 paused, 1–3): the players on the stadium's field stand still while it is paused. Default 1. */
  speed?: number;
  /** Drawn over the map and under the guides (tool previews, hover): the land view's dimming, so it never mutes a preview's red. */
  underGuides?: (ctx: CanvasRenderingContext2D) => void;
  /** The tile under the pointer: outlined, and with the inspect tool its trips are drawn. */
  hoverTile?: { tx: number; ty: number } | null;
  /** The selected tool's name (decides the hover outline's colour and the inspect routes). */
  tool?: string;
  overlay?: MapOverlay;
  /** The underground view is on: fade the surface and show subway track (world.layers.rail & RAIL_SUBWAY). */
  underground?: boolean;
  /** Tile indices to highlight as the reach of the service building about to be placed. */
  coveragePreview?: Set<number> | null;
  /** Tile indices the building clicked with Inspect covers. */
  builtReach?: Set<number> | null;
  /**
   * Seats at the schools (or beds at the hospitals) on the map: a fill bar
   * under each building of `kind`, a dot on each home in reach that has no
   * place, and `gained`, the homes a building at the pointer would seat.
   */
  seatView?: { kind: number; gained: readonly number[] } | null;
  /** The frame's time in ms. Drives animation and zoom smoothing. */
  now?: number;
  /** A road about to be built (auto road mode): its tiles in order, start first. */
  roadPreview?: RoadPreview | null;
  /** Lots about to be zoned (zone fill mode). */
  zonePreview?: ZonePreview | null;
  /** Political capital at the pointer: fall-off rings, homes that object, and the PC price. */
  pcPreview?: PcPreview | null;
  /** A Landscape brush or stroke: ghost trees or water, blocked tiles, what it floods, and its tag. */
  landscape?: LandscapePreview | null;
  /** Resident requests that have just been met or missed, to mark for a moment. */
  requestOutcomes?: readonly RequestOutcome[];
  /** Areas to outline (tiles, inclusive corners), each at `alpha` 0–1: where the camera just jumped to, or the request under the pointer. */
  areaHighlights?: readonly AreaHighlight[];
  /** False: keep daylight (a map view drawn after the renderer, which it is told nothing of). */
  night?: boolean;
  /** The title screen: the city alone. No problem badges, district pins, request marks, tile grid or other guides. */
  bare?: boolean;
  /** Views › Low buildings: towers on merged 2×2 lots are drawn a few floors high, so the city behind them shows. */
  lowBuildings?: boolean;
  /**
   * The camera is zooming by itself (the title tour): draw the frame at a whole
   * tile size and scale the finished picture to the camera's zoom
   * (SmoothZoom.ts). Tiles drawn one by one at a tile size that changes every
   * frame land on whole pixels unevenly, so roads and buildings wiggle.
   */
  smooth?: boolean;
}

/** `tiles`, when given, is what gets outlined (a cluster of homes); otherwise the rectangle. */
/** `warn`: red, for a building about to stop working (a drag is cutting off its road). */
/** `loop`: a closed loop of road tiles in order, marked along the road (render/loopMark.ts) in place of an outline. */
export interface AreaHighlight { x0: number; y0: number; x1: number; y1: number; alpha: number; tiles?: readonly TilePoint[]; warn?: boolean; loop?: readonly number[] }

export interface ZonePreview {
  tiles: ReadonlyArray<{ tx: number; ty: number }>;
  /** False draws it in red: the city cannot pay for it. */
  ok: boolean;
  /** CSS colour of the zone being painted. */
  color: string;
  /** Short text shown beside `at`, e.g. the price. */
  label?: string;
  at: { tx: number; ty: number };
  /** Political capital for the same tag: its text, and whether the city can cover it. */
  pc?: PcTag;
}

/** The political-capital part of a price tag. */
export interface PcTag {
  text: string;
  ok: boolean;
  /** A second line, e.g. why the action is refused. */
  note?: string;
  /** A third line, under the note and in its colour. */
  note2?: string;
  /** The note is a warning about something still allowed: drawn in amber. */
  warn?: boolean;
  /** The note is good news: drawn in green. */
  good?: boolean;
  /** What it costs to keep, after the price and PC: "$410/day upkeep" (the freeway and its pieces). */
  upkeep?: string;
}

export interface RoadPreview {
  tiles: ReadonlyArray<{ tx: number; ty: number }>;
  /** False draws it in red: the city cannot pay for it. */
  ok: boolean;
  /** Short text shown beside the end tile, e.g. the price. */
  label?: string;
  /** Political capital for the same tag. */
  pc?: PcTag;
}

// The land value map (the owner judges the road hierarchy by it, ROAD_HIERARCHY.md): every zoned tile tinted by its
// value on a purple → blue → green → yellow ramp, readable without red/green. The key's four bands are Inspect's
// (TileInfoPanel: low under 60, medium under 110, good under 160, prime above).
const LAND_VALUE_STOPS: readonly (readonly [number, readonly [number, number, number]])[] = [
  [20, [72, 30, 110]], [85, [52, 96, 170]], [135, [40, 165, 130]], [200, [250, 222, 60]],
];
const _landValueColors: string[] = Array.from({ length: 256 }, (_, v) => {
  const S = LAND_VALUE_STOPS;
  let k = 1;
  while (k < S.length - 1 && v > S[k][0]) k++;
  const [a, ca] = S[k - 1], [b, cb] = S[k], f = Math.min(1, Math.max(0, (v - a) / (b - a)));
  const c = ca.map((x, n) => Math.round(x + (cb[n] - x) * f));
  return `rgba(${c[0]},${c[1]},${c[2]},0.62)`;
});
/** A label's first letter in capitals (Inspect's band names are lower case, for the middle of a sentence). */
const cap = (t: string): string => t.charAt(0).toUpperCase() + t.slice(1);
/** The land value key: each Inspect band's colour (at its middle) and its range. */
const LAND_VALUE_BANDS: readonly (readonly [number, string, string])[] = [[30, 'landValue.low', '0–59'], [85, 'landValue.medium', '60–109'], [135, 'landValue.good', '110–159'], [200, 'landValue.prime', '160+']];

/** The key shown bottom-left while an overlay is on: [swatch colour, label]. */
// The vibe map. Each tile is tinted by its strongest axis: one colour for each end of each axis, fainter the
// nearer neutral (128). A tile within VIBE_NEUTRAL of neutral on every axis is left clear.
export { VIBE_COLORS };
/** How far from neutral (of the 100 a target can reach, sim/vibeTargets.ts) counts as full strength. */
const VIBE_FULL = 100;
/** Within this of neutral on every axis a tile gets no tint: the vibe study's "carries character" is beyond it (balance/vibeStudy.ts). */
export const VIBE_NEUTRAL = 8;
const VIBE_STEPS = 10;
const vibeAlpha = (s: number) => 0.12 + 0.5 * s;
/** Fill styles per axis end and strength step, made once. */
const _vibeFills: string[] = [];
for (let a = 0; a < 3; a++) for (let end = 0; end < 2; end++) for (let k = 0; k <= VIBE_STEPS; k++) {
  const [r, g, b] = VIBE_COLORS[a][end];
  _vibeFills.push(`rgba(${r},${g},${b},${vibeAlpha(k / VIBE_STEPS).toFixed(3)})`);
}
/** The vibe map's tint for a tile's three vibe bytes (green, egalitarian, planned); null for neutral. */
export function vibeTint(green: number, egal: number, planned: number): string | null {
  const d = [green - 128, egal - 128, planned - 128];
  let a = 0;
  if (Math.abs(d[1]) > Math.abs(d[a])) a = 1;
  if (Math.abs(d[2]) > Math.abs(d[a])) a = 2;
  if (Math.abs(d[a]) <= VIBE_NEUTRAL) return null;
  const s = Math.min(1, Math.abs(d[a]) / VIBE_FULL);
  return _vibeFills[(a * 2 + (d[a] > 0 ? 0 : 1)) * (VIBE_STEPS + 1) + Math.round(s * VIBE_STEPS)];
}

/** How long a burned-out lot keeps smouldering on screen (render-only, real time). */
const SMOULDER_MS = 20000;
/** Tile size (px) from which roads show cars. */
const TRAFFIC_MIN_TILE = 12;
/** Tile size (px) from which roads show every car; below it, half of them. */
const TRAFFIC_FULL_TILE = 20;
/** Tile size (px) from which problems show as a badge per building; below it, one pin per district. */
const PROBLEM_BADGE_MIN_TILE = 30;
const REDUCED_MOTION = typeof matchMedia === 'function' ? matchMedia('(prefers-reduced-motion: reduce)') : null;
/** A near-miss freeway pin's pulse, one ring out every this many ms. */
const FREEWAY_PULSE_MS = 1400;
/** Below this tile size, districts of one or two lots get no pin. */
const PROBLEM_SMALL_PIN_MIN_TILE = 10;
const PROBLEM_PIN_REFRESH_MS = 400;
const BADGE_KINDS: readonly BadgeKind[] = ['crime', 'health', 'power', 'water', 'commute', 'cutoff', 'road', 'death', 'freeway'];

export class CanvasRenderer {
  readonly ctx: CanvasRenderingContext2D;
  /** The static layer (terrain, roads, flat buildings), cached per chunk. */
  readonly chunks = new ChunkCache(chunkPainter, { onPaint: (id) => this.structures.markStale(id), capBytes: groundCapBytes(), evictOnZoom: true });
  /**
   * The standing layer (wild trees and one-tile sprites), cached per chunk while zoomed out to STRUCTURE_MAX_TILE
   * (render/structurePainter.ts, PERF_TRIAGE.md R1). Its memory is capped and off-screen chunks go when the zoom changes.
   */
  readonly structures = new ChunkCache(
    makeStructurePainter({
      groundTileSize: (w, tx, ty) => this.chunks.tileSizeAt(w, tx, ty), clayTreeMinTile: CLAY_TREE_MIN_TILE,
      low: () => this._lowBuildings, excluded: () => this._fadedLots,
    }),
    { externalDirty: true, contentBudget: STRUCTURE_REPAINTS_PER_FRAME, capBytes: structureCapBytes(), evictOnZoom: true, onPaint: (id, sig) => this.nightLights.painted(id, sig) },
  );
  /** What glows at night (render/nightLights.ts); empty by day. */
  readonly nightLights = new NightLights((world, cx, cy) => this.structures.painter.signature(world, cx, cy));
  private _structureEpoch = -1;
  private _structureLow = false;
  /** Merged lots faded because the pointer is behind them: left out of the standing layer and drawn per frame. */
  private readonly _fadedLots = new Set<number>();
  private _nightStep = 8;
  private readonly canvas: HTMLCanvasElement;

  private _clayEffects: ClayEffect[] = [];
  /** Per frame: seconds since a ship tied up at each seaport (by anchor), for its cranes. */
  private _portWork = new Map<number, number>();
  /** ?debug=true "Send ship": when (renderer seconds) every port last sent a ship regardless of trade. */
  private _shipsSentAt = -Infinity;
  private _lastShipT = 0;
  /** Each seaport's sailing path and berth, kept while its route (cached by the sim until the map changes) is the same. */
  private _shipPaths = new WeakMap<readonly number[], { runs: Run[]; berth: Berth }>();
  /** The one big building faded because the pointer is behind it (its anchor), or −1. */
  private _fadedBig = -1;
  /** What is drawn after the buildings it lies among, and the buildings put back over it (render/lateDraws.ts). */
  private readonly _late = new LateDraws();
  /** The underground view: track and freeways lie over every building, and none is put back. */
  private _underground = false;
  /** Each big building's rise by tile column (render/bigRise.ts), with the art and tile size it was measured at. */
  private readonly _rises = new Map<string, { epoch: number; tile: number; rises: number[] }>();
  /** Measuring one now: the airport is drawn with no planes, which would count as part of it. */
  private _measuring = false;
  /** What the spare canvas holds: the faded building of the frame at `now` (NaN: something else). */
  private _scratchOf = { now: NaN, anchor: -1, scale: 1 };
  private _scratch: HTMLCanvasElement | null = null;
  /** Lots whose markers / fire are drawn after every sprite: [tileIndex, sx, sy] triples. */
  private _markerQueue: number[] = [];
  private _utilityQueue: number[] = [];
  private _fireQueue: number[] = [];
  private _pins: ProblemCluster[] = [];
  private _pinsWorld: World | null = null;
  private _pinsTick = -1;
  private _pinsAt = 0;
  // Every badge and pin drawn last frame as (x, y, radius, kind index, count), for `badgeAt`.
  private _badges: number[] = [];
  // Every resident-request badge drawn last frame, for `requestAt`.
  private _requestBadges: RequestBadge[] = [];
  private _trafficCars: TrafficCar[] = [];
  /** Where the cars drawn are noted for their lights (render/carLights.ts); null by day and from far out. */
  private _carLights: CarLights | null = null;
  private _vibe: VibeState = { egalitarian: 0, green: 0, planned: 0, isNight: false };
  /** This frame's pointer tile and Low buildings switch, for the merged lots (hover-to-hide). */
  private _lotHover: { tx: number; ty: number } | null = null;
  private _lowBuildings = false;
  /** When each visible tile was last seen burning (ms), for the smoulder afterwards. Render-only. */
  private _lastBurn = new Map<number, number>();
  private _lastBurnWorld: World | null = null;
  private readonly _smooth = new SmoothZoom();
  /** The fire, police, school and health views' coverage, baked on change (render/coverageView.ts); whether it is on this frame. */
  private readonly _coverage = new CoverageView();
  private _coverageOn = false;
  /** Where the last frame drew its price tag, on screen, if it did: the ✓ and ✗ keep clear of it (ui/AimConfirm.ts). */
  priceTag: { x0: number; y0: number; x1: number; y1: number } | null = null;
  private readonly _districtMap = new DistrictMap();
  private readonly _peopleView = new PeopleView();
  private _ambientSec = 0;

  constructor(canvas: HTMLCanvasElement) {
    this.canvas = canvas;
    this.ctx = canvas.getContext('2d')!;
    loadClaySprites();
    loadWildTrees();
  }

  /**
   * The badge or pin under canvas point (x, y) in the last frame drawn, topmost
   * first, or null. `count` is the number of lots a district pin stands for.
   */
  /** The resident-request badge under a point of the canvas (CSS pixels), if any. */
  requestAt(x: number, y: number): RequestBadge | null {
    for (const b of this._requestBadges) {
      if (Math.hypot(b.x - x, b.y - y) <= b.r + 4) return b;
    }
    return null;
  }

  badgeAt(x: number, y: number): { kind: BadgeKind; count: number } | null {
    const b = this._badges;
    for (let q = b.length - 5; q >= 0; q -= 5) {
      const dx = x - b[q], dy = y - b[q + 1], r = b[q + 2] + 2;
      if (dx * dx + dy * dy <= r * r) return { kind: BADGE_KINDS[b[q + 3]], count: b[q + 4] };
    }
    return null;
  }

  /**
   * What the frame just drawn needs next (render/frameReport.ts), for the frame-rate governor: the rate its moving
   * content needs (0 when nothing on screen moves by itself) and whether caches still have work for later frames.
   */
  get frameReport(): Readonly<FrameReport> { return frameReport; }

  /**
   * For the frame-rate governor (src/frameGovernor.ts): after the last render() nothing in view moves with the clock
   * and no pictures are left to make, so until the world, camera, pointer or UI changes the next frame would be the same.
   */
  canRest(): boolean { return frameReport.fps === 0 && !frameReport.settling; }

  /** For the frame-rate governor: pictures are still being made a few a frame (caches, re-makes at a new zoom, art loading). */
  hasWork(): boolean { return frameReport.settling; }

  /** Draws one frame. The passes run back to front. */
  render(world: World, camera: Camera, options: RenderOptions = {}): void {
    beginFrameReport();
    if (camera.zoom < 0.02) return;
    if (options.smooth) {
      const dpr = this.ctx.getTransform().a || 1;
      const view = this._smooth.frame(camera, dpr);
      if (view) {
        this._renderFrame(view.ctx, view.ctx.canvas.width, view.ctx.canvas.height, world, view.camera, options);
        this._smooth.blit(this.ctx, camera, dpr);
        return;
      }
    }
    this._renderFrame(this.ctx, this.canvas.width, this.canvas.height, world, camera, options);
  }

  private _renderFrame(ctx: CanvasRenderingContext2D, cw: number, ch: number, world: World, camera: Camera, options: RenderOptions): void {
    this.priceTag = null;
    this._speed = options.speed ?? 1;
    const { hoverTile = null, tool = 'none', overlay = 'none', coveragePreview = null, now = 0, roadPreview = null, zonePreview = null, pcPreview = null, landscape = null, underground = false, bare = false } = options;
    // Annexing: the land the city does not own, for the tool previews (red there; sim/annex.ts).
    const owned = ownedMask(world), W = world.grid.width;
    this._unowned = owned ? (tx, ty) => tx >= 0 && ty >= 0 && tx < W && ty < world.grid.height && owned[ty * W + tx] === 0 : () => false;
    ctx.fillStyle = '#0d1b2a';
    ctx.fillRect(0, 0, cw, ch);

    const bounds = camera.visibleTileBounds(world.grid);
    const ts = TILE_SIZE * camera.zoom;

    // 1. The static layer.
    // The countryside's fields (render/countryside.ts): worked out again after an edit, marking the chunks to look
    // again only when the fields changed.
    countryside(world);
    // A change also touches the chunks around it: a tool marks only the chunk it worked in, but the ground of the next
    // one reads a few tiles past its edge (how roads and track join, the forest floor's corners, the shore), and so
    // does the standing layer, which reads the same dirty marks (the ground drains them). Marked means looked at, not redrawn.
    if (world.grid.dirtyChunks.size > 0) {
      const cols = world.grid.chunkCols, rows = world.grid.chunkRows;
      for (const id of world.grid.dirtyChunks) {
        const cx = id % cols, cy = (id - cx) / cols;
        for (let dy = -1; dy <= 1; dy++) for (let dx = -1; dx <= 1; dx++) {
          const nx = cx + dx, ny = cy + dy;
          if (nx >= 0 && ny >= 0 && nx < cols && ny < rows) { this.chunks.markStale(ny * cols + nx); this.structures.markStale(ny * cols + nx); }
        }
      }
    }
    this.chunks.update(world, bounds, camera.zoom, now);
    this.chunks.draw(ctx, world, camera, bounds);
    // 1a. Outside connections: the stubs and signs off the map's edge (clay/connectionStubs.ts).
    const ox0 = camera.worldToScreenX(Projection.tileToWorldX(0)), oy0 = camera.worldToScreenY(Projection.tileToWorldY(0));
    drawConnectionStubs(ctx, world, ox0, oy0, ts, cw, ch, now);

    // 1a'. The tile grid and the forest floor are in the chunks (chunkPainter.ts paintGroundGuides).

    // 1a''. The water moves (render/waterArt.ts).
    this._ambientSec = ambientClock(now, this._speed);
    drawWater(ctx, world, ox0, oy0, ts, this._ambientSec, this._speed > 0 && ambientMoves(), bounds);

    // 1b. Ships, on the water and under everything that stands (cranes reach over them).
    this._drawShips(ctx, world, camera, bounds, now);

    // 2. Trees, sprites, overlay tints, cars, then smoke and fire above them.
    this._lotHover = hoverTile; this._lowBuildings = options.lowBuildings === true;
    const marathon = underground ? null : marathonView(world), course = marathon?.phase === 'race' && raceShows(ts) ? marathonCourse(world, marathon) : null;
    this._race = marathon && course ? { course, wave: marathon.wave === true, crowd: marathon.crowd ?? 1, sec: gameClock(now, this._speed), tile: Math.ceil(ts), dpr: ctx.getTransform().a || 1 } : null;
    // The car cruise (clay/cruiseArt.ts); never on race day's streets.
    this._cruise = underground || this._race ? null : cruiseToDraw(world, now, gameClock(now, this._speed), this._speed > 0, Math.ceil(ts), () => ctx.getTransform().a || 1);
    this._underground = underground;
    this.nightLights.cars.count = 0;
    this._carLights = CAR_LIGHTS_ON && ts > CAR_LIGHTS_FROM && options.night !== false && overlay === 'none' && !underground && daylight().dark > 0.35 ? this.nightLights.cars : null;
    this._drawLots(ctx, world, camera, bounds, ts, overlay, now);
    // Trains (clay/trains.ts), over the track and the stations; then elevated track (cars pass under
    // it) and its trains; then, in the underground view, the dimmed surface, subway track and its trains.
    {
      const ox = camera.worldToScreenX(Projection.tileToWorldX(0)), oy = camera.worldToScreenY(Projection.tileToWorldY(0)), b = bounds;
      this._late.add(OVER_LOTS, () => {
        drawTrains(ctx, world, ox, oy, ts, now, b.x0, b.y0, b.x1, b.y1);
        this._drawSubwayRampShades(ctx, world, ox, oy, ts, b.x0, b.y0, b.x1, b.y1);
        drawElevatedLayer(ctx, world, ox, oy, ts, b.x0, b.y0, b.x1, b.y1);
        drawTrains(ctx, world, ox, oy, ts, now, b.x0, b.y0, b.x1, b.y1, RAIL_ELEVATED);
        drawElevatedIslandTops(ctx, world, ox, oy, ts, b.x0, b.y0, b.x1, b.y1);
        const carLights = this._carLights;
        if (carLights) noteFreewayCars((x, y, ang, lorry, braking) => carLights.add((x - ox) / ts, (y - oy) / ts, ang, lorry, braking, true));
        drawFreeway(ctx, world, ox, oy, ts, b.x0, b.y0, b.x1, b.y1, now);   // freeway decks over everything below (render/freewayArt.ts)
        noteFreewayCars(null);
      });
      this._late.flush(ctx, OVER_LOTS);   // and the buildings in front of them back over them
      // Capstone aircraft in the air or taxiing (clay/capstoneAnim.ts), above the buildings.
      drawCapstoneFlights(ctx, world, ox, oy, ts, now);
      if (underground) {
        drawSubwayLayer(ctx, world, ox, oy, ts, b.x0, b.y0, b.x1, b.y1);
        drawTrains(ctx, world, ox, oy, ts, now, b.x0, b.y0, b.x1, b.y1, RAIL_SUBWAY);
      }
    }

    // Night (render/daylight.ts): the picture so far is shaded in one pass, then what glows is drawn; all that follows
    // stays as by day. A map view (and the underground) is for reading, so it keeps daylight.
    const light = daylight();
    if (options.night !== false && overlay === 'none' && !underground && (light.dark > 0 || light.warm > 0)) {
      drawNightShade(ctx, light, cw, ch);
      if (light.dark > 0 && ts > STRUCTURE_MAX_TILE) this._updateFadedLots(world);   // else done with the standing layer
      if (light.dark > 0) this.nightLights.draw(ctx, world, camera, bounds, light.dark, this._lowBuildings, this._fadedBig >= 0 ? [...this._fadedLots, this._fadedBig] : [...this._fadedLots], now, this._speed, this._race ?? this._cruise);
    }
    if (light.dark <= 0) this.nightLights.sleep();

    // 2b. A marathon's course as a bold line (render/marathonRoute.ts), and over its start its board (none until fairStats
    // knows the marathon).
    if (marathon && !bare) {
      const c = marathon.phase === 'choosing' ? null : marathonCourse(world, marathon), s = c?.tiles[c.start];
      const ox = camera.worldToScreenX(Projection.tileToWorldX(0)), oy = camera.worldToScreenY(Projection.tileToWorldY(0));
      if (marathon.phase === 'choosing' && marathon.draw) drawRouteDraw(ctx, marathon.draw, world.grid.width, ox, oy, ts);
      drawMarathonRoute(ctx, marathon, world.grid.width, ox, oy, ts, s?.i);
      if (c && marathon.finish?.moving) drawFinishDrag(ctx, c, marathon.finish, ox, oy, ts, world.grid.width);
      else if (c && s) {
        const p = marathonPinAt(c);
        keepFairPin(world, ox + p.x * ts, oy + Math.min(p.y * ts, (s.y + 0.5) * ts - flagTop(marathon, ts)), ts);
      }
    }

    // 2b'. The stadium's countdown pin, over the freeway decks and trains (clay/leisureArt.ts).
    drawLeisurePins(ctx);
    drawFairPin(ctx);

    // 2c'. The Vibe view: the map dimmed, each district in the colour of its character (render/districtMap.ts).
    // ?debug=true: the feels and the people take its place (render/peopleView.ts; its key is ui/PeopleKey.ts).
    const peopleView = overlay === 'vibe' && peopleViewOn(world) && !bare && !underground;
    if (peopleView) this._peopleView.drawView(ctx, world, camera, cw, ch);
    const districtView = overlay === 'vibe' && districtViewOn() && !bare && !underground && !peopleView;
    if (districtView) this._districtMap.drawView(ctx, world, camera, cw, ch);
    // 2c'. Fire, police, school, health: what the buildings reach (render/coverageView.ts), under their pins.
    this._coverageOn = isCoverageOverlay(overlay) && !bare && !underground;
    if (this._coverageOn) this._coverage.draw(ctx, world, overlay as CoverageOverlay, camera.worldToScreenX(0), camera.worldToScreenY(0), ts, camera.viewportW, camera.viewportH);
    // Placing one of them: what it would reach and the homes it would take in, as part of the view, under the pins.
    const reachInView = this._coverageOn && coveragePreview !== null && options.seatView != null;
    if (reachInView) this._coverage.drawReach(ctx, world.grid.width, coveragePreview!, options.seatView!.gained, camera.worldToScreenX(0), camera.worldToScreenY(0), ts);
    // The building clicked with Inspect: what it covers, over whatever view is open.
    if (options.builtReach && !bare && !underground) this._coverage.drawReach(ctx, world.grid.width, options.builtReach, [], camera.worldToScreenX(0), camera.worldToScreenY(0), ts, !this._coverageOn);
    // Police and fire: the lots where crime or fire risk is bad, over the homes a new station would take in.
    const risk = this._coverageOn ? VIEW_RISK[overlay as CoverageOverlay] : undefined;
    if (risk) drawRiskSpots(ctx, world, risk, camera.worldToScreenX(0), camera.worldToScreenY(0), ts, bounds);
    // 2d. The buildings the view is about (render/viewHighlight.ts).
    if (overlay !== 'none' && !bare) {
      const X = (tx: number) => camera.worldToScreenX(tx * TILE_SIZE), Y = (ty: number) => camera.worldToScreenY(ty * TILE_SIZE);
      drawViewHighlight(ctx, world, overlay, X, Y, ts, bounds.x0, bounds.y0, bounds.x1, bounds.y1);
    }

    // 3. Problem badges and district pins.
    if (bare) { this._badges.length = 0; this._requestBadges.length = 0; return; }
    this._drawBadges(ctx, world, camera, ts, now, cw, ch);
    this._drawRequests(ctx, world, camera, ts, options.requestOutcomes ?? [], now);
    for (const h of options.areaHighlights ?? []) {
      if (h.loop) drawLoopMark(ctx, h.loop, world.grid.width, camera.worldToScreenX(0), camera.worldToScreenY(0), ts, h.alpha);
      else this._drawAreaHighlight(ctx, camera, ts, h);
      if (h.alpha > 0) noteMotion(MOTION_FPS);   // it fades
    }
    if (districtView) this._districtMap.drawNames(ctx, world, camera, cw, ch);   // over the pins
    if (peopleView) this._peopleView.drawNames(ctx, world, camera, cw, ch);
    // The tutorial's fire drill: an arrow to the building that burns.
    const drill = drillFireTile(world);
    if (drill >= 0) {
      const gw = world.grid.width, x = camera.worldToScreenX((drill % gw) * TILE_SIZE), y = camera.worldToScreenY(Math.floor(drill / gw) * TILE_SIZE);
      drawFireArrow(ctx, fireArrowAt(x, y, ts, camera.viewportW, camera.viewportH), Math.max(34, Math.min(56, ts * 0.9)), now, REDUCED_MOTION?.matches === true);
      noteMotion(MOTION_FPS);
    }

    // 4. The inspected lot's trips to work and shops (or to homes), along the roads.
    if (tool === 'inspect' && hoverTile && world.grid.inBounds(hoverTile.tx, hoverTile.ty)) {
      const i = world.grid.idx(hoverTile.tx, hoverTile.ty);
      if (world.layers.zone[i] !== ZONE_NONE && world.layers.devLevel[i] > 0 && world.layers.abandoned[i] === 0) {
        drawCommuteRoutes(ctx, world, i, ts, camera.worldToScreenX(0), camera.worldToScreenY(0));
      }
    }

    // 5. Guides: overlay key, coverage preview, hover outline, map edge (the tile grid is on the ground, 1a').
    options.underGuides?.(ctx);
    if (coveragePreview !== null && !reachInView) this._drawCoveragePreview(ctx, world, camera, bounds, ts, coveragePreview);
    if (options.seatView) this._drawSeatView(ctx, world, camera, bounds, ts, reachInView ? { kind: options.seatView.kind, gained: [] } : options.seatView);
    // The key and the price tag go over the washes, so both stay readable.
    if (overlay !== 'none') this._drawOverlayLegend(ctx, world, overlay, camera.viewportW - legendPlace.clear, camera.viewportH - legendPlace.lift);
    // A building's tag waits until its ghost is drawn (below): a large ghost's wash would cover it.
    if (pcPreview !== null) this._drawPcPreview(ctx, camera, pcPreview, !pcPreview.building);
    if (roadPreview !== null) this._drawRoadPreview(ctx, world, camera, ts, roadPreview);
    if (zonePreview !== null) this._drawZonePreview(ctx, camera, ts, zonePreview);
    if (landscape !== null) this._drawLandscapePreview(ctx, world, camera, ts, landscape);
    drawConnectionHints(ctx, world, ox0, oy0, ts, now, tool === 'highway' ? 'highway' : tool === 'rail' ? 'rail' : tool === 'freeway' ? 'freeway' : null);
    // A Landscape brush shows its own shape: no box round the middle tile as well.
    if (hoverTile && landscape === null && world.grid.inBounds(hoverTile.tx, hoverTile.ty)) this._drawHover(ctx, world, camera, ts, hoverTile, tool, pcPreview !== null && !pcPreview.ok, pcPreview?.warning === true);
    if (pcPreview?.building) this._drawPcTag(ctx, camera, pcPreview);

    const tlsx = camera.worldToScreenX(0);
    const tlsy = camera.worldToScreenY(0);
    const brsx = camera.worldToScreenX(world.grid.width * TILE_SIZE);
    const brsy = camera.worldToScreenY(world.grid.height * TILE_SIZE);
    ctx.strokeStyle = 'rgba(255,255,255,0.25)';
    ctx.lineWidth = 2;
    ctx.strokeRect(tlsx, tlsy, brsx - tlsx, brsy - tlsy);
  }

  /**
   * Everything drawn per visible tile each frame: wild trees, the clay sprite
   * and its tint, the overlay tint and traffic cars; then, above all of those,
   * smoke and fire. Also queues the lots that `_drawBadges` will look at.
   */
  /** Over the ground trains: each subway ramp's dark wash and kerb in view (clay/rail.ts drawSubwayRampShade). */
  private _drawSubwayRampShades(ctx: CanvasRenderingContext2D, world: World, ox: number, oy: number, ts: number, x0: number, y0: number, x1: number, y1: number): void {
    const { width, height } = world.grid, B = world.layers.building, T = Math.ceil(ts);
    for (let ty = Math.max(0, y0 - 1); ty <= Math.min(height - 1, y1 + 1); ty++) for (let tx = Math.max(0, x0 - 1); tx <= Math.min(width - 1, x1 + 1); tx++) {
      const i = ty * width + tx;
      if (B[i] !== BUILDING_RAMP_SUBWAY || world.buildingAnchorAt(i) !== i) continue;
      const r = world.buildingRotAt(i) & 3, lx = r === 2 ? tx - 1 : tx, ly = r === 3 ? ty - 1 : ty;
      drawSubwayRampShade(ctx, r, ox + lx * ts, oy + ly * ts, T);
    }
  }

  private _drawLots(ctx: CanvasRenderingContext2D, world: World, camera: Camera, bounds: TileBounds, ts: number, overlay: MapOverlay, now: number): void {
    const p = resolvePalette(world.character, BALANCE.character.axisMax);
    const tsi = Math.ceil(ts) + 1;
    const vibeOverlay = overlay === 'vibe' && !districtViewOn(), landValueOverlay = overlay === 'landValue';
    const hasOverlay = vibeOverlay || landValueOverlay;   // the coverage views tint no tiles here
    const clayTile = Math.ceil(ts);
    beginClayFrame(clayTile, now);
    beginWildTreeFrame(clayTile, now);
    beginTrafficFrame(clayTile, now);
    beginBigLotFrame(clayTile, now);
    const clayEffects = this._clayEffects;
    clayEffects.length = 0;
    this._late.begin();
    const markerQueue = this._markerQueue;
    const fireQueue = this._fireQueue;
    markerQueue.length = 0;
    const utilityQueue = this._utilityQueue;
    utilityQueue.length = 0;
    fireQueue.length = 0;
    if (this._lastBurnWorld !== world) { this._lastBurnWorld = world; this._lastBurn.clear(); }

    // Clay trees replace the chunk layer's flat ones. Each chunk draws flat
    // trees only below CLAY_TREE_MIN_TILE, and chunks can briefly be at
    // different sizes around a zoom, so the choice is made per tile from the
    // size ITS chunk was drawn at: the two never show together.
    const clayTrees = wildTreesReady();
    // Umbrellas and towels on the sand near beach parks (clay/beachProps.ts).
    const beachTiles = beginBeachFrame(world);

    // Zoomed out, wild trees, one-tile sprites and merged lots come from the cached standing layer
    // (structurePainter.ts); the loop below then only draws them for a chunk that has no picture yet, and a merged
    // lot faded because the pointer is behind it. Big buildings, cars, fire and smoke are still drawn here, over
    // it, with the things that stand in front put back over them.
    // `window.__liveStructures = true` (debug, for comparing and measuring) draws them per tile as before.
    const structured = ts <= STRUCTURE_MAX_TILE && !(globalThis as { __liveStructures?: boolean }).__liveStructures;
    const cols = world.grid.chunkCols;
    // ?debug=true: buildings that suit a place's feel. At every zoom: close up they are drawn per tile, not from the cache.
    updateFeelLooks(world, (id) => this.structures.markStale(id));
    // Nightlife wakes at sunset and goes in at sunrise (clay/shopProps.ts), some lots at each step.
    if (peopleMap(world) && nightStep() !== this._nightStep) {
      this._nightStep = nightStep();
      for (let id = 0; id < world.grid.chunkCols * world.grid.chunkRows; id++) this.structures.markStale(id);
    }
    if (structured) {
      const epoch = clayArtEpoch() * 4 + wildTreesEpoch();
      if (epoch !== this._structureEpoch || this._lowBuildings !== this._structureLow) {
        // A design or the trees arrived, or Low buildings was switched: every chunk checks whether it now looks different.
        this._structureEpoch = epoch; this._structureLow = this._lowBuildings;
        for (let id = 0; id < cols * world.grid.chunkRows; id++) this.structures.markStale(id);
      }
      this._updateFadedLots(world);
      this.structures.update(world, bounds, camera.zoom, now);
      this.structures.draw(ctx, world, camera, bounds);
    }
    const cachedAt = (tx: number, ty: number): boolean => structured && this.structures.hasPicture(((ty / CHUNK_SIZE) | 0) * cols + ((tx / CHUNK_SIZE) | 0));
    /**
     * Puts the standing layer back over what was just drawn on tiles (tx0..tx1, ty0..ty1): whatever stands in the
     * rows in front leans up into it (a roof 0.21 tile, trees 0.75, a tower up to MAX_LOT_RISE). Not the top
     * 0.35 of the back row, where things behind lean down into it.
     */
    const frontFix = (tx0: number, tx1: number, ty0: number, ty1: number): void => {
      if (!structured || ty1 + 1 >= world.grid.height) return;
      this.structures.blit(ctx, world, camera, tx0, Math.max(ty0 + 0.35, ty1 + 1 - MAX_LOT_RISE - 0.1), tx1 + 1, ty1 + 1);
    };
    const fadedLots = this._fadedLots;
    this._fadedBig = this._bigBehindPointer(world, camera, now);
    /** A merged lot, from the tile the map draws it at. `shown`: the standing layer has it on screen already. */
    const drawLot = (la: number, tile: number, shown = false): void => {
      const sh = la < 0 ? null : lotShape(world, la);
      if (!sh) return;
      const W = world.grid.width, ax = la % W, ay = (la - ax) / W, draw = () => this._drawMergedLot(ctx, world, camera, la);
      this._stand(ctx, world, camera, ts, ax, ax + LOT_SIZE[sh].w - 1, ay, tile, lotKey(la), draw, shown, this._lotBehindPointer(world, la));
      if (!shown) frontFix(ax, ax + LOT_SIZE[sh].w - 1, ay, ay + LOT_SIZE[sh].h - 1);
    };
    const drawBig = (anchor: number, kind: number): void => {
      const W = world.grid.width, ax = anchor % W, ay = (anchor - ax) / W, box = shapeBox(kind, world.buildingRotAt(anchor));
      this._stand(ctx, world, camera, ts, ax + box.minX, ax + box.maxX, ay + box.minY, anchor + box.drawDx + box.drawDy * W, anchor, () => this._drawBig(ctx, world, camera, anchor, kind, now), false, anchor === this._fadedBig);
      frontFix(ax + box.minX, ax + box.maxX, ay + box.minY, ay + box.maxY);
    };

    const people = ambientMoves() && walkersShow(ts) ? pavements(world, world.tick) : null;
    const peopleX = camera.worldToScreenX(0), peopleY = camera.worldToScreenY(0), dpr = people || streetPropsShow(ts) ? ctx.getTransform().a || 1 : 1;
    /** A run of road tiles in this row whose cars get the standing layer put back over them (x0 −1: none). */
    const run = { x0: -1, x1: -2, tower: false };
    const carLights = this._carLights;
    const flushRun = (ty: number): void => {
      if (run.x0 >= 0) this.structures.blit(ctx, world, camera, run.x0, run.tower ? ty : ty + 0.2, run.x1 + 1, ty + 1);
      run.x0 = -1; run.x1 = -2;
    };
    for (let ty = bounds.y0; ty <= bounds.y1; ty++) {
      flushRun(ty - 1);
      this._late.flush(ctx, ty - 1);
      for (let tx = bounds.x0; tx <= bounds.x1; tx++) {
        const i = world.grid.idx(tx, ty);

        const zone       = world.layers.zone[i];
        const building   = world.layers.building[i];
        const fireV      = world.layers.fire[i];
        const road       = world.layers.roadClass[i];

        const cached = cachedAt(tx, ty);
        if (!cached && clayTrees && this._clayTreesAt(world, tx, ty) && this._hasTree(world, i)) {
          let around = 0;
          for (let dy = -1; dy <= 1; dy++) for (let dx = -1; dx <= 1; dx++) {
            if ((dx !== 0 || dy !== 0) && world.grid.inBounds(tx + dx, ty + dy) && this._hasTree(world, world.grid.idx(tx + dx, ty + dy))) around++;
          }
          drawWildTrees(ctx, world.layers.vegetation[i], wildVariant(tx, ty), wildDensity(around),
            Math.floor(camera.worldToScreenX(Projection.tileToWorldX(tx))), Math.floor(camera.worldToScreenY(Projection.tileToWorldY(ty))), clayTile);
        }

        if (beachTiles.size > 0) {
          const flags = beachTiles.get(i);
          if (flags !== undefined) noteMotion(MOTION_FPS);   // umbrellas pop up and fold
          if (flags !== undefined) drawBeachTile(ctx, i, flags, Math.floor(camera.worldToScreenX(Projection.tileToWorldX(tx))), Math.floor(camera.worldToScreenY(Projection.tileToWorldY(ty))), clayTile, now);
        }

        // Skip entirely empty tiles to save CPU (But include roads!)
        if (zone === ZONE_NONE && building === BUILDING_NONE && fireV === 0 && road === ROAD_NONE && !hasOverlay) continue;

        const congestion = world.layers.congestion[i];
        const dev        = world.layers.devLevel[i];
        const visualVariant = world.layers.visualVariant[i];

        const sx  = camera.worldToScreenX(Projection.tileToWorldX(tx));
        const sy  = camera.worldToScreenY(Projection.tileToWorldY(ty));
        const sxi = Math.floor(sx);
        const syi = Math.floor(sy);
        // Zoomed in, every lot is checked for a missing road, power or water, empty ones too.
        // A merged lot gets one set of badges, queued from its anchor.
        if (ts >= PROBLEM_BADGE_MIN_TILE && zone !== ZONE_NONE && (world.layers.lot[i] === 0 || isLotAnchor(world.layers.lot[i]))) utilityQueue.push(i, sxi, syi);

        // 1. Draw Sprite (Buildings/Houses)
        // Localized Vibe for sprite selection
        // (One object reused for every tile: nothing keeps it.)
        const localVibe = this._vibe;
        localVibe.egalitarian = (world.layers.vibeEgalitarian[i] - 128) / 128;
        localVibe.green       = (world.layers.vibeGreen[i] - 128) / 128;
        localVibe.planned     = (world.layers.vibePlanned[i] - 128) / 128;

        // Clay image sprites. Until they load (or where no image exists) the
        // chunk layer's flat drawing shows through.
        const isAbandoned = world.layers.abandoned[i] !== 0;
        // A building on several tiles is drawn once, at its draw tile (clay/bigBuildings.ts).
        const big = building !== BUILDING_NONE && isLargeBuilding(building);
        if (big) {
          const anchor = world.buildingAnchorAt(i), box = shapeBox(building, world.buildingRotAt(anchor));
          if (i === anchor + box.drawDx + box.drawDy * world.grid.width) drawBig(anchor, building);
        }
        // A subway station's entrance (clay/rail.ts); its platform shows in the underground view.
        if ((building === BUILDING_SUBWAY_STATION || building === BUILDING_SUBWAY_CROSS) && railArtReady()) {
          drawSubwayEntrance(ctx, sxi, syi, clayTile, building === BUILDING_SUBWAY_CROSS);   // a cross station: its interchange sign
        }
        // A merged lot (sim/lots.ts) is drawn once, from its last tile in draw order
        // (a 2×2's bottom-left quarter, a pair's east or south tile), so rows behind it are already drawn.
        const lotQ = world.layers.lot[i];
        if (lotQ === 3 || lotQ === 6 || lotQ === 8) {
          const la = world.lotAnchor(i);
          // In a cached chunk the lot is already on screen, unless it is faded (left out of the cache).
          drawLot(la, i, cached && !fadedLots.has(la));
        }
        if (isLotAnchor(lotQ) && dev > 0) markerQueue.push(i, sxi, syi);
        // A pair of shops (lot 5–8) keeps its two level-3 pictures until its own art has loaded.
        const merged = (lotQ >= 1 && lotQ <= 4) || (lotQ >= 5 && this._pairArt(world, i));
        // In a cached chunk the sprite is already on screen: it is only picked to be put back over track or a freeway behind it.
        const clay = big || merged || ((building === BUILDING_SUBWAY_STATION || building === BUILDING_SUBWAY_CROSS) && railArtReady()) || (cached && !lateBehind(world, tx, tx, ty)) ? undefined : withFeelProps(world, i, pickClaySprite(zone, building, dev, localVibe, isAbandoned, visualVariant, i, feelDesigns(world, i)));
        if (cached && !big && !merged && building === BUILDING_NONE && zone !== ZONE_NONE && dev > 0) markerQueue.push(i, sxi, syi);

        if (clay && cached) {
          const look = building === BUILDING_NONE && !isAbandoned && world.layers.power[i] === 0 ? LOOK_NO_POWER : 0, v = visualVariant >> 3;
          this._stand(ctx, world, camera, ts, tx, tx, ty, i, i, () => drawClaySprite(ctx, clay, sxi, syi, clayTile, v, look), true);
        } else if (clay) {
          // The lot ID picks the design (low bits) and the ground tone (higher bits).
          // A lot without power shows it on the building itself (lights out).
          const look = building === BUILDING_NONE && !isAbandoned && world.layers.power[i] === 0 ? LOOK_NO_POWER : 0, v = visualVariant >> 3;
          this._stand(ctx, world, camera, ts, tx, tx, ty, i, i, () => drawClaySprite(ctx, clay, sxi, syi, clayTile, v, look));
          if (building === BUILDING_NONE) {
            // The plot hides the chunk layer's status tints, so repeat them here.
            let tint: string | null = null;
            if (isAbandoned) tint = 'rgba(24,18,12,0.38)';
            else if (look) tint = null;
            else if (world.layers.sewage[i] === 0 && dev >= 2) tint = p.noSewageTint;
            else if (world.layers.services[i] === 0 && dev >= 2) tint = p.noServicesTint;
            if (tint) {
              ctx.fillStyle = tint;
              ctx.fillRect(sxi, syi, clayTile, clayTile);
            }
          }
          // The club's line, on its own forecourt (streetProps.ts).
          if (people && clay.id.startsWith('com-2-d/') && !clay.id.endsWith('z')) drawClubLine(ctx, world, tx, ty, sxi, syi, ts, dpr, this._ambientSec, this._speed > 0);
          // Someone out in a suburb garden (clay/suburbProps.ts); the child on the trampoline keeps jumping.
          if (people && fireV === 0) for (const g of gardenPeople(world, i)) {
            const jump = g.pose === 'bounce' ? 0.03 + 0.055 * Math.abs(Math.sin(this._ambientSec * 3.2 + i)) : 0;
            drawPerson(ctx, i + g.x * 100, g.child, g.head, sxi + g.x * ts, syi + (g.y - jump) * ts, ts, dpr, g.pose === 'sit');
            if (jump && this._speed > 0) noteMotion(MOTION_FPS);
          }
          if (!isAbandoned && fireV === 0 && ts >= 10) collectClayEffects(clay, sxi, syi, clayTile, i, clayEffects);
          // The plot also hides the chunk layer's crime / sickness / death markers:
          // queue them to be redrawn above every sprite.
          if (building === BUILDING_NONE && dev > 0) markerQueue.push(i, sxi, syi);
        }

        // 2. Draw Overlays
        if (vibeOverlay) {
          const fill = vibeTint(world.layers.vibeGreen[i], world.layers.vibeEgalitarian[i], world.layers.vibePlanned[i]);
          if (fill !== null) { ctx.fillStyle = fill; ctx.fillRect(sxi, syi, tsi, tsi); }
        }

        if (landValueOverlay && zone !== ZONE_NONE) {
          ctx.fillStyle = _landValueColors[world.layers.landValue[i]];
          ctx.fillRect(sxi, syi, tsi, tsi);
        }

        // Fire and its aftermath are drawn after every sprite, so flames are
        // not hidden by the building in front.
        if (fireV > 0) {
          this._lastBurn.set(i, now);
          fireQueue.push(i, sxi, syi);
        } else if (this._lastBurn.has(i)) {
          if (now - this._lastBurn.get(i)! > SMOULDER_MS) this._lastBurn.delete(i);
          else fireQueue.push(i, sxi, syi);
        }

        const race = this._race, cruise = this._cruise, walk = race?.course.at.has(i) || cruise?.course.at.has(i) ? null : people;
        // What stands along the pavements of a neighbourhood with a feel (streetProps.ts); not on an event's course.
        const street = streetPropsShow(ts) && road !== ROAD_NONE && !race?.course.at.has(i) && !cruise?.course.at.has(i) ? streetAt(world, tx, ty) : null;
        if (ts >= TRAFFIC_MIN_TILE && road !== ROAD_NONE && (street || congestion > 8 || race?.course.at.has(i) || cruise?.course.at.has(i) || walk?.at.has(i))) {
          // Each road tile shows its own load as cars in its lanes (see clay/roads.ts).
          const traffic = world.traffic;
          const volume = traffic ? trafficVolume(traffic, i) : 0;
          const load = traffic ? shownRoadLoad(traffic, i, road, (world.layers.rail[i] & RAIL_GROUND) !== 0) : congestion / 255;
          const cars = this._trafficCars;
          // Cars only a few pixels long are thinned by half: they cost as much to draw and say no more.
          const around = drawnRoadsAround(world, tx, ty);
          let count = roadTrafficCars(tx, ty, drawnRoadAt(world, tx, ty), (race && raceArms(race, i, around)) ?? (cruise && cruiseArms(cruise, i, around)) ?? around, congestion > 8 ? load : 0,
            volume > 0 ? traffic!.goods.volume[i] / volume : 0, now / 1000, cars, ts < TRAFFIC_FULL_TILE ? 0.5 : 1, walk ? carHold(walk, i, now / 1000) : null);
          if (street) drawStreetSide(ctx, street.back, sxi, syi, ts, dpr);
          drawTrafficCars(ctx, cars, count, sxi, syi, clayTile);
          carLights?.addAll(tx, ty, cars, count, load > 1);
          if (count > 0) noteMotion(MOTION_FPS);
          // People on its pavements and crossings (render/walkers.ts).
          if (walk && drawWalkers(ctx, walk, i, peopleX, peopleY, ts, dpr, this._ambientSec, now / 1000, this._speed > 0)) count = Math.max(1, count);
          if (street?.riders && people) drawRiders(ctx, world, tx, ty, sxi, syi, ts, dpr, this._ambientSec, this._speed > 0);
          if (street && drawStreetSide(ctx, street.front, sxi, syi, ts, dpr)) count = Math.max(1, count);
          // Race day: the course and the cars waiting to cross it (clay/marathonArt.ts).
          if (race && drawRaceTile(ctx, race, i, sxi, syi, Math.min(1, load * 0.9), this._waitsInFront(ctx, world, camera, tx, ty, now, structured))) count = Math.max(1, count);
          if (carLights && cruise?.course.at.has(i)) cruiseLights(cruise, i, (x, y, a) => carLights.add(tx + x, ty + y, a, false, false, false));
          if (cruise?.course.at.has(i) && drawCruiseTile(ctx, cruise, i, sxi, syi, this._waitsInFront(ctx, world, camera, tx, ty, now, structured))) count = Math.max(1, count);
          // Trees, roofs and towers in the rows in front lean up over the road: put them back over the cars (the
          // whole tile where a tower stands just in front, else below the lip of whatever is behind).
          // Joined into runs along the row (one copy per run, not per tile: ENG3 counted ~1,550 a frame).
          if (count > 0 && ty + 1 < world.grid.height && cachedAt(tx, ty) && this._standsAt(world, tx, ty + 1)) {
            const W = world.grid.width, tower = world.layers.lot[(ty + 1) * W + tx] !== 0 || (ty + 2 < world.grid.height && world.layers.lot[(ty + 2) * W + tx] !== 0);
            if (run.x1 === tx - 1 && run.tower === tower) run.x1 = tx;
            else { flushRun(ty); run.x0 = run.x1 = tx; run.tower = tower; }
          }
        }
      }

    }

    flushRun(bounds.y1);
    this._late.flush(ctx, bounds.y1 + 1);

    // Merged lots whose bottom-left quarter is off screen but whose building is not (a tower reaches up).
    {
      const W = world.grid.width, H = world.grid.height;
      const yMax = Math.min(H - 1, bounds.y1 + Math.ceil(MAX_LOT_RISE) + 2);
      for (let ty = Math.max(0, bounds.y0); ty <= yMax; ty++) for (let tx = Math.max(0, bounds.x0 - 1); tx <= Math.min(W - 1, bounds.x1 + 1); tx++) {
        if (tx >= bounds.x0 && tx <= bounds.x1 && ty <= bounds.y1) continue;   // drawn in the loop
        const i = ty * W + tx, q = world.layers.lot[i];
        // Cached, these are in the chunks they reach already; only a faded one is drawn.
        if (q === 3 || q === 6 || q === 8) { const la = world.lotAnchor(i); drawLot(la, i, structured && !fadedLots.has(la)); }
      }
    }

    // Big buildings whose draw tile is off screen but whose body is not.
    for (const b of world.buildings) {
      if (!isLargeBuilding(b.kind)) continue;
      const box = shapeBox(b.kind, b.rot ?? 0), dx = b.tx + box.drawDx, dy = b.ty + box.drawDy;
      if (dx >= bounds.x0 && dx <= bounds.x1 && dy >= bounds.y0 && dy <= bounds.y1) continue;   // drawn in the loop
      if (b.tx + box.maxX < bounds.x0 || b.tx + box.minX > bounds.x1 || b.ty + box.maxY < bounds.y0 || b.ty + box.minY > bounds.y1) continue;
      drawBig(world.grid.idx(b.tx, b.ty), b.kind);
    }
    this._late.flush(ctx, OVER_LOTS - 1);

    // Smoke and steam from the one-tile sprites in cached chunks, from the list each chunk kept when it was drawn.
    if (structured && ts >= 10) {
      const W = world.grid.width, F = world.layers.fire;
      const cx0 = (bounds.x0 / CHUNK_SIZE) | 0, cy0 = (bounds.y0 / CHUNK_SIZE) | 0;
      const cx1 = Math.min(cols - 1, (bounds.x1 / CHUNK_SIZE) | 0), cy1 = Math.min(world.grid.chunkRows - 1, (bounds.y1 / CHUNK_SIZE) | 0);
      for (let cy = cy0; cy <= cy1; cy++) for (let cx = cx0; cx <= cx1; cx++) {
        const id = cy * cols + cx;
        if (!this.structures.hasPicture(id)) continue;
        for (const e of chunkEmitters.get(id) ?? []) {
          if (F[e.i] !== 0) continue;
          const tx = e.i % W, ty = (e.i - tx) / W;
          if (tx < bounds.x0 || tx > bounds.x1 || ty < bounds.y0 || ty > bounds.y1) continue;
          collectClayEffects(e.clay, Math.floor(camera.worldToScreenX(Projection.tileToWorldX(tx))), Math.floor(camera.worldToScreenY(Projection.tileToWorldY(ty))), clayTile, e.i, clayEffects);
        }
      }
    }

    // Smoke, steam and flares rise over everything behind them.
    if (clayEffects.length > 0) { drawClayEffects(ctx, clayEffects, now * 0.001); noteMotion(STEPPED_FPS); }   // stepped to 10 fps

    if (fireQueue.length > 0) noteMotion(STEPPED_FPS);
    for (let q = 0; q < fireQueue.length; q += 3) {
      const i = fireQueue[q], fx = fireQueue[q + 1], fy = fireQueue[q + 2];
      const fireV = world.layers.fire[i];
      const seed = ((i * 2654435761) >>> 0) / 4294967296;
      if (fireV > 0) drawClayFire(ctx, fx, fy, clayTile, now * 0.001, seed, fireV / BALANCE.fire.burnDuration);
      else drawClaySmolder(ctx, fx, fy, clayTile, now * 0.001, seed, 1 - (now - this._lastBurn.get(i)!) / SMOULDER_MS);
    }
  }

  /**
   * The water's edge within reach of the pointer, as a bright line where water
   * meets land: where a building that needs water can go. Stronger (and
   * pulsing) while the spot under the pointer has no water beside it.
   */
  private _drawShoreHint(ctx: CanvasRenderingContext2D, world: World, at: { tx: number; ty: number }, X: (tx: number) => number, Y: (ty: number) => number, urgent: boolean, open: Uint8Array | null = null): void {
    const R = 18, terrain = world.layers.terrain, grid = world.grid;
    // With `open` (a seaport), only water that reaches the map edge counts, and it is washed lightly so it is clear which water that is.
    const isWater = (x: number, y: number) => grid.inBounds(x, y) && (open ? open[grid.idx(x, y)] === 1 : terrain[grid.idx(x, y)] === TERRAIN_WATER);
    ctx.save();
    if (open) {
      ctx.fillStyle = 'rgba(120,220,255,0.16)';
      for (let y = at.ty - R; y <= at.ty + R; y++) for (let x = at.tx - R; x <= at.tx + R; x++) {
        if (isWater(x, y)) ctx.fillRect(X(x), Y(y), X(x + 1) - X(x), Y(y + 1) - Y(y));
      }
    }
    ctx.lineCap = 'round';
    ctx.lineWidth = urgent ? 3 : 2;
    ctx.strokeStyle = `rgba(120,220,255,${urgent ? 0.7 + 0.3 * Math.sin(performance.now() / 180) : 0.55})`;
    ctx.beginPath();
    for (let y = at.ty - R; y <= at.ty + R; y++) {
      for (let x = at.tx - R; x <= at.tx + R; x++) {
        if (!grid.inBounds(x, y) || isWater(x, y)) continue;      // from the land side
        if (isWater(x, y - 1)) { ctx.moveTo(X(x), Y(y)); ctx.lineTo(X(x + 1), Y(y)); }
        if (isWater(x, y + 1)) { ctx.moveTo(X(x), Y(y + 1)); ctx.lineTo(X(x + 1), Y(y + 1)); }
        if (isWater(x - 1, y)) { ctx.moveTo(X(x), Y(y)); ctx.lineTo(X(x), Y(y + 1)); }
        if (isWater(x + 1, y)) { ctx.moveTo(X(x + 1), Y(y)); ctx.lineTo(X(x + 1), Y(y + 1)); }
      }
    }
    ctx.stroke();
    ctx.restore();
  }

  /**
   * Ships calling at each seaport that trades (clay/ships.ts). A ship's place
   * comes from the clock, its port's route and ships a day, so nothing is
   * stored. Bridge tiles are cut out of the drawing, so ships pass under them.
   */
  /** Debug: every seaport with a sea route sends a ship now, trade or not. */
  sendShips(): void { this._shipsSentAt = this._lastShipT; }

  private _drawShips(ctx: CanvasRenderingContext2D, world: World, camera: Camera, bounds: TileBounds, now: number): void {
    this._portWork.clear();
    const { width } = world.grid;
    const tile = camera.zoom * TILE_SIZE, t = now * 0.001;   // exact, so ships stay on their tiles across a big map
    const ox = camera.worldToScreenX(0), oy = camera.worldToScreenY(0);
    this._lastShipT = t;
    const sent = t - this._shipsSentAt;
    for (const port of seaports(world)) {
      const anchor = world.grid.idx(port.tx, port.ty);
      const trade = portTrade(world, anchor);
      const forced = sent >= 0 && sent < 120;
      if (!forced && (!trade || trade.shipsPerDay <= 0)) continue;
      const route = shipRoute(world, anchor);
      if (!route || route.length === 0) continue;
      let p = this._shipPaths.get(route);
      if (!p) { p = { berth: portBerth(world, anchor, route), runs: shipRuns(route, width) }; this._shipPaths.set(route, p); }
      const seed = ((anchor * 2654435761) >>> 0) / 4294967296;
      const ships = shipsAt(p.runs, p.berth, t, trade?.shipsPerDay ?? 0, seed, forced ? sent : -1);
      for (const st of ships) {
        if (st.work >= 0) this._portWork.set(anchor, st.work);
        if (st.a > 0) this._drawOneShip(ctx, world, camera, bounds, st, ox, oy, tile, t);
      }
    }
  }

  /** One ship (clay/shipArt.ts), faded by its `a` and clipped out of bridge tiles so it passes under. */
  private _drawOneShip(ctx: CanvasRenderingContext2D, world: World, camera: Camera, bounds: TileBounds, st: ShipState,
    ox: number, oy: number, tile: number, t: number): void {
    const { width, height } = world.grid, { terrain, roadClass } = world.layers;
    const r = SHIP_LENGTH / 2 + 1.8;   // the hull and its wake
    if (st.x + r < bounds.x0 || st.x - r > bounds.x1 + 1 || st.y + r < bounds.y0 || st.y - r > bounds.y1 + 2) return;
    noteMotion(RAIL_FPS);
    ctx.save();
    let clipped = false;
    const x0 = Math.max(0, Math.floor(st.x - r)), x1 = Math.min(width - 1, Math.ceil(st.x + r));
    const y0 = Math.max(0, Math.floor(st.y - r)), y1 = Math.min(height - 1, Math.ceil(st.y + r));
    for (let y = y0; y <= y1; y++) for (let x = x0; x <= x1; x++) {
      const i = y * width + x;
      if (terrain[i] !== TERRAIN_WATER || roadClass[i] === ROAD_NONE) continue;
      if (!clipped) { ctx.beginPath(); ctx.rect(0, 0, camera.viewportW, camera.viewportH); clipped = true; }
      const L = Math.floor(ox + x * tile), T = Math.floor(oy + y * tile);
      ctx.rect(L, T, Math.floor(ox + (x + 1) * tile) - L, Math.floor(oy + (y + 1) * tile) - T);
    }
    if (clipped) ctx.clip('evenodd');
    const sx = ox + st.x * tile, sy = oy + st.y * tile;
    ctx.globalAlpha = st.a;
    drawShip(ctx, st, sx, sy, tile, t);
    ctx.restore();
  }

  /**
   * A building on several tiles, anchored at tile index `anchor`: its clay
   * sprite across the whole footprint with what moves drawn over it, or the
   * code-drawn stand-in while it has no art or the art has not loaded.
   */
  /** Whether tile `i` is part of a merged shop pair whose clay art has loaded (so its own picture is not drawn). */
  private _pairArt(world: World, i: number): boolean {
    const shape = lotShape(world, i), anchor = world.lotAnchor(i);
    return (shape === 'wide' || shape === 'tall') && anchor >= 0 && pairSprite(shape, world.layers.visualVariant[anchor]) !== undefined;
  }

  /**
   * A merged lot's building (clay/bigLots.ts): a 2×2, or a pair of shops. A tall
   * one fades while the pointer is on a tile it stands in front of
   * (hover-to-hide; on a phone, the tapped tile), so the lots behind it can be
   * seen and clicked.
   */
  /**
   * Every building that stands goes through here: x0..x1 wide, its back row `row`, drawn by the map at `tile`, told apart by `what`. Track,
   * trains and freeways are drawn after the lots, so a building in front of them would show them over its upper floors
   * (owner saw elevated track across a tower, and a freeway across the Grand Hotel): it is put back over those parts.
   * `shown`: on screen already, from the standing layer. `faded`: see-through, so those parts are left out at first.
   */
  private _stand(ctx: CanvasRenderingContext2D, world: World, camera: Camera, ts: number, x0: number, x1: number, row: number, tile: number, what: number, draw: () => void, shown = false, faded = false): void {
    const over = !this._underground && lateBehind(world, x0, x1, row) ? this._lateRects(world, camera, ts, x0, x1, row) : null;
    if (!shown) { if (over && faded) drawAround(ctx, over, draw); else draw(); }
    if (over) this._late.putBack(OVER_LOTS, tile, what, over, draw);
  }

  /** The screen rectangles behind a building (x0..x1 wide, its back row `row`) where track, trains and freeways are drawn over it: whole pixels, none below its back row. */
  private _lateRects(world: World, camera: Camera, ts: number, x0: number, x1: number, row: number): Rect[] {
    const W = world.grid.width, out: Rect[] = [];
    const X = (tx: number) => Math.floor(camera.worldToScreenX(Projection.tileToWorldX(tx))), Y = (ty: number) => Math.floor(camera.worldToScreenY(Projection.tileToWorldY(ty)));
    for (let r = Math.max(0, row - IN_FRONT_ROWS); r < row; r++) for (let x = Math.max(0, x0); x <= Math.min(W - 1, x1); x++) {
      const up = Math.ceil(lateRise(world, r * W + x) * ts);
      if (up > 0) out.push([X(x), Y(r) - up, X(x + 1) - X(x), Y(r + 1) - Y(r) + up]);
      // The shadow a freeway on the tile to the left throws across this one.
      else if (x > 0 && castsFreewayShadow(world, r * W + x - 1)) out.push([X(x), Y(r), Math.ceil(FREEWAY_SHADOW * ts), Y(r + 1) - Y(r)]);
    }
    return out;
  }

  /** A big building as this frame shows it: whole, or faded while the pointer is behind it. */
  private _drawBig(ctx: CanvasRenderingContext2D, world: World, camera: Camera, anchor: number, kind: number, now: number): void {
    if (anchor !== this._fadedBig) {
      const ax = anchor % world.grid.width, learnt = this.nightLights.learn(world, anchor, kind,
        Math.floor(camera.worldToScreenX(Projection.tileToWorldX(ax))), Math.floor(camera.worldToScreenY(Projection.tileToWorldY((anchor - ax) / world.grid.width))), camera.zoom * TILE_SIZE);
      this._drawBigBuilding(ctx, world, camera, anchor, kind, now);
      learnt?.();
      return;
    }
    // Drawn whole on the side first, so its parts (trees, lights, a parked helicopter) do not show through each other.
    const W = world.grid.width, box = shapeBox(kind, world.buildingRotAt(anchor)), ax = anchor % W, ay = (anchor - ax) / W, ts = camera.zoom * TILE_SIZE;
    const x0 = Math.max(0, Math.floor(camera.worldToScreenX(Projection.tileToWorldX(ax + box.minX - 1)))), y0 = Math.max(0, Math.floor(camera.worldToScreenY(Projection.tileToWorldY(ay + box.minY - RISE_ROWS))));
    const w = Math.min(camera.viewportW, x0 + Math.ceil((box.maxX - box.minX + 5) * ts)) - x0, h = Math.min(camera.viewportH, Math.ceil(camera.worldToScreenY(Projection.tileToWorldY(ay + box.maxY + 2)))) - y0;
    if (w <= 0 || h <= 0) return;
    // Once a frame: with a freeway behind it, it is shown in two parts (_stand).
    const had = this._scratchOf, side = had.now === now && had.anchor === anchor && this._scratch ? { canvas: this._scratch, scale: had.scale }
      : this._drawAside(world, camera, anchor, kind, now, x0, y0, w, h, ctx.getTransform().a || 1);
    if (!side) return;
    this._scratchOf = { now, anchor, scale: side.scale };
    const was = ctx.globalAlpha;
    ctx.globalAlpha = was * LOT_FADED_ALPHA;
    ctx.drawImage(side.canvas, 0, 0, side.canvas.width, side.canvas.height, x0, y0, side.canvas.width / side.scale, side.canvas.height / side.scale);
    ctx.globalAlpha = was;
  }

  /** Draws a big building into the spare canvas: the part of the screen from (x0, y0), w × h px, at `scale`. */
  private _drawAside(world: World, camera: Camera, anchor: number, kind: number, now: number, x0: number, y0: number, w: number, h: number, scale: number): { canvas: HTMLCanvasElement; ctx: CanvasRenderingContext2D; scale: number } | null {
    const canvas = this._scratch ??= document.createElement('canvas'), ctx = canvas.getContext('2d');
    if (!ctx) return null;
    this._scratchOf.now = NaN;
    const cw = Math.ceil(w * scale), ch = Math.ceil(h * scale);
    if (canvas.width !== cw || canvas.height !== ch) { canvas.width = cw; canvas.height = ch; }   // also clears it
    else { ctx.setTransform(1, 0, 0, 1, 0, 0); ctx.clearRect(0, 0, cw, ch); }
    ctx.setTransform(scale, 0, 0, scale, -x0 * scale, -y0 * scale);
    this._drawBigBuilding(ctx, world, camera, anchor, kind, now);
    return { canvas, ctx, scale };
  }

  /** How far a big building's picture rises above its back edge, by tile column: measured once from what it draws, and again when art arrives. */
  private _bigRises(world: World, camera: Camera, anchor: number, kind: number, now: number): readonly number[] {
    const W = world.grid.width, rot = world.buildingRotAt(anchor), ts = camera.zoom * TILE_SIZE, epoch = clayArtEpoch() * 64 + venueArtLoaded();
    const key = `${kind}/${rot}/${isLeisureKind(kind) ? world.layers.visualVariant[anchor] : 0}`, had = this._rises.get(key);
    if (had && had.epoch === epoch && (had.tile >= 16 || had.tile * 2 > ts)) return had.rises;
    const box = shapeBox(kind, rot), ax = anchor % W, ay = (anchor - ax) / W, cols = box.maxX - box.minX + 1, effects = this._clayEffects.length;
    const x0 = Math.floor(camera.worldToScreenX(Projection.tileToWorldX(ax + box.minX))), y1 = Math.floor(camera.worldToScreenY(Projection.tileToWorldY(ay + box.minY)));
    const w = Math.round(cols * ts), h = Math.round(RISE_ROWS * ts);
    this._measuring = true;
    const side = w > 0 && h > 0 ? this._drawAside(world, camera, anchor, kind, now, x0, y1 - h, w, h, 1) : null;
    this._measuring = false;
    this._clayEffects.length = effects;   // its smoke is collected when it is drawn for real
    if (!side) return [];
    const px = side.ctx.getImageData(0, 0, w, h).data;
    const rises = columnRises((x, y) => px[(y * w + x) * 4 + 3], cols, ts);
    this._rises.set(key, { epoch, tile: ts, rises });
    return rises;
  }

  /** The tall big building the pointer is behind (its anchor), or −1. */
  private _bigBehindPointer(world: World, camera: Camera, now: number): number {
    const h = this._lotHover;
    if (!h || !world.grid.inBounds(h.tx, h.ty)) return -1;
    const W = world.grid.width, own = world.buildingAnchorAt(h.ty * W + h.tx);
    for (let y = h.ty + 1; y <= Math.min(world.grid.height - 1, h.ty + RISE_ROWS); y++) {
      const i = y * W + h.tx, kind = world.layers.building[i];
      if (kind === BUILDING_NONE || !isLargeBuilding(kind) || isFreewayPieceKind(kind)) continue;
      const anchor = world.buildingAnchorAt(i);
      if (anchor < 0 || anchor === own) continue;
      const ax = anchor % W;
      if (standsOver(kind, world.buildingRotAt(anchor), ax, (anchor - ax) / W, this._bigRises(world, camera, anchor, kind, now), h.tx, h.ty)) return anchor;
    }
    return -1;
  }

  /** How far a merged lot rises above its back edge, in tiles. */
  private _lotRise(world: World, anchor: number, shape: NonNullable<ReturnType<typeof lotShape>>): number {
    const zone = world.layers.zone[anchor], variant = world.layers.visualVariant[anchor], v = mergedLotVibe(world, anchor);
    return shape === 'square' ? bigLotRise(planBigLot(zone, variant, v), this._lowBuildings) : pairRise(planPair(shape, variant, v));
  }

  /** Whether the pointer is on a tile this merged lot stands in front of. */
  private _lotBehindPointer(world: World, anchor: number): boolean {
    const h = this._lotHover, shape = h ? lotShape(world, anchor) : null;
    if (!h || !shape) return false;
    const W = world.grid.width, ax = anchor % W, ay = (anchor - ax) / W;
    return h.tx >= ax && h.tx < ax + LOT_SIZE[shape].w && h.ty < ay && h.ty >= ay - Math.ceil(this._lotRise(world, anchor, shape));
  }

  /**
   * How something standing on the near edge of street tile (tx, ty), like a marathon's barriers and arch, waits to be
   * drawn over the low roofs in front of it. Null: something tall stands right in front, so it goes under that at once.
   * Anything tall further forward is drawn after the row it waits for, so it covers it by itself; but zoomed out the
   * towers are in the cached layer, drawn already, so those are put back.
   */
  private _waitsInFront(ctx: CanvasRenderingContext2D, world: World, camera: Camera, tx: number, ty: number, now: number, structured: boolean): ((draw: () => void) => void) | null {
    const W = world.grid.width, H = world.grid.height, L = world.layers, wait = (after: number) => (draw: () => void): void => this._late.add(after, draw);
    if (ty + 1 >= H) return wait(ty + 1);
    const i = (ty + 1) * W + tx, kind = L.building[i];
    if (L.lot[i] !== 0) return null;
    let after = ty + 1;
    if (kind !== BUILDING_NONE && isLargeBuilding(kind) && !isFreewayPieceKind(kind)) {
      const anchor = world.buildingAnchorAt(i);
      if (hidesRoad(this._bigRises(world, camera, anchor, kind, now))) return null;
      after = Math.floor(anchor / W) + shapeBox(kind, world.buildingRotAt(anchor)).maxY;   // a low one: over its roof
    }
    if (structured) {
      // As far as a tile's race art reaches past it (marathonArt PAD); the lot's back row is at least two below the tile.
      const X = (x: number) => Math.floor(camera.worldToScreenX(Projection.tileToWorldX(x))), Y = (y: number) => Math.floor(camera.worldToScreenY(Projection.tileToWorldY(y)));
      const reach: Rect = [X(tx - 1), Y(ty - 1), X(tx + 2) - X(tx - 1), Y(ty + 2) - Y(ty - 1)];
      for (let y = ty + 2, had = -1; y <= Math.min(H - 1, ty + 1 + Math.ceil(MAX_LOT_RISE)); y++) {
        const la = L.lot[y * W + tx] !== 0 ? world.lotAnchor(y * W + tx) : -1, shape = la >= 0 ? lotShape(world, la) : null;
        if (!shape || la === had || this._fadedLots.has(la)) continue;
        if (this._lotRise(world, la, shape) > Math.floor(la / W) - ty - 1) this._late.putBack(after, shape === 'wide' ? la + 1 : la + W, lotKey(la), [reach], () => this._drawMergedLot(ctx, world, camera, la));
        had = la;
      }
    }
    return wait(after);
  }

  private _drawMergedLot(ctx: CanvasRenderingContext2D, world: World, camera: Camera, anchor: number): void {
    if (anchor < 0) return;
    const shape = lotShape(world, anchor);
    if (!shape) return;
    const W = world.grid.width, ax = anchor % W, ay = (anchor - ax) / W;
    const zone = world.layers.zone[anchor], variant = world.layers.visualVariant[anchor];
    const low = this._lowBuildings;
    const abandoned = world.layers.abandoned[anchor] !== 0;
    const v = this._vibe;
    v.egalitarian = (world.layers.vibeEgalitarian[anchor] - 128) / 128;
    v.green = (world.layers.vibeGreen[anchor] - 128) / 128;
    v.planned = (world.layers.vibePlanned[anchor] - 128) / 128;
    const vibe = lotVibe(v, abandoned, anchor, variant);
    const alpha = this._lotBehindPointer(world, anchor) ? LOT_FADED_ALPHA : 1;
    // The exact tile size, not rounded up: a lot n tiles wide drawn at n × ceil(tile) grew by up to n px
    // and snapped back every 1/16 of zoom, so it jiggled against the ground while zooming.
    const tile = camera.zoom * TILE_SIZE;
    const sx = Math.floor(camera.worldToScreenX(Projection.tileToWorldX(ax))), sy = Math.floor(camera.worldToScreenY(Projection.tileToWorldY(ay)));
    if (shape === 'square') drawBigLot(ctx, zone, variant, abandoned, sx, sy, tile, alpha, low, vibe, false, (s) => withNightPaving(world, anchor, s));
    else drawPairLot(ctx, shape, variant, abandoned, sx, sy, tile, alpha, vibe, false, (s) => withNightPaving(world, anchor, s));
    if (alpha === 1) drawMergedFront(ctx, world, anchor, LOT_SIZE[shape].w, sx, sy + (LOT_SIZE[shape].h - 1) * tile, tile, LOT_SIZE[shape].h);
  }

  /** The game's speed this frame (RenderOptions.speed). */
  private _speed = 1;
  /** Race day of a marathon, as this frame draws it, or null. */
  private _race: RaceDay | null = null;
  private _cruise: CruiseDay | null = null;

  private _drawBigBuilding(ctx: CanvasRenderingContext2D, world: World, camera: Camera, anchor: number, kind: number, now: number): void {
    const width = world.grid.width, ax = anchor % width, ay = (anchor - ax) / width;
    const rot = world.buildingRotAt(anchor);
    // A building that stands at the water's edge (the pump) shows a pipe running into the water.
    let water: { x: number; y: number } | null = null;
    if (placementRules(kind).needsWaterEdge) {
      const tiles = footprintTiles(width, world.grid.height, ax, ay, kind);
      if (tiles) for (const i of footprintEdge(width, world.grid.height, tiles)) {
        if (world.layers.terrain[i] === TERRAIN_WATER) { water = { x: i % width, y: (i - (i % width)) / width }; break; }
      }
    }
    // The airport draws its own ground, props and the planes coming and going (clay/airport.ts) once its art has loaded.
    if (kind === BUILDING_AIRPORT && airportArtReady()) {
      const active = !this._measuring && (buildingTripsAt(world, ax, ay)?.connected ?? true);
      const L = world.layers, grass = resolveTilePalette(L.vibeEgalitarian[anchor], L.vibeGreen[anchor], L.vibePlanned[anchor], BALANCE.character.axisMax).grass;
      const sx = camera.worldToScreenX(Projection.tileToWorldX(ax)), sy = camera.worldToScreenY(Projection.tileToWorldY(ay));
      drawAirport(ctx, sx, sy, camera.zoom * TILE_SIZE, now * 0.001, active, ((anchor * 2654435761) >>> 0) / 4294967296, grass, airportSkyBoost(world));
      noteMotion(RAIL_FPS);   // planes come and go
      // No road along the terminal: where it must go, and a note (the owner saw no planes and could not tell why).
      if (!active && !this._measuring) drawAirportNoRoad(ctx, sx, sy, camera.zoom * TILE_SIZE, now * 0.001);
      return;
    }
    // A freeway piece is drawn whole by render/freewayArt.ts, with the deck: no stand-in, no outline.
    if (isFreewayPieceKind(kind)) return;
    const X = (tx: number) => Math.floor(camera.worldToScreenX(Projection.tileToWorldX(tx))), Y = (ty: number) => Math.floor(camera.worldToScreenY(Projection.tileToWorldY(ty)));
    // A farmstead (render/countryside.ts): barn, silo and house; faded while it has no road (its fields are too).
    if (kind === BUILDING_FARMSTEAD) { drawFarmstead(ctx, ax, ay, camera.zoom * TILE_SIZE, X, Y, farmsteadAt(world, ax, ay)?.alive === false, farmKindAt(ax, ay)); return; }
    const box = shapeBox(kind, rot), n = box.maxX - box.minX + 1;
    // A ramp (clay/rail.ts): its picture, and the game's track up (or down) its strip.
    if (kind === BUILDING_RAMP_ELEVATED || kind === BUILDING_RAMP_SUBWAY) {
      const tile = Math.ceil(camera.zoom * TILE_SIZE), subway = kind === BUILDING_RAMP_SUBWAY;
      if (railArtReady()) { drawRamp(ctx, subway, rot, X(ax + box.minX), Y(ay + box.minY), tile); drawRampTrack(ctx, subway, rot, X(ax + box.minX), Y(ay + box.minY), tile); }
      else drawBigStandIn(ctx, kind, shapeTiles(kind, ax, ay, rot), X, Y, now * 0.001, water, -1);
      return;
    }
    // A station (clay/rail.ts): a straight one draws its own track, spread round its island; a curved one gets the
    // game's own track over its platform after the house.
    if (kind === BUILDING_STATION || kind === BUILDING_STATION_L) {
      const tile = Math.ceil(camera.zoom * TILE_SIZE), w = box.maxX - box.minX + 1, h = box.maxY - box.minY + 1;
      if (railArtReady()) drawStation(ctx, kind, rot, X(ax + box.minX), Y(ay + box.minY), w, h, tile);
      else drawBigStandIn(ctx, kind, shapeTiles(kind, ax, ay, rot), X, Y, now * 0.001, water, -1);
      const roles = shapeRoles(kind);
      buildingShape(kind, rot).forEach(([dx, dy], k) => {
        if (roles[k] !== 'platform' || (kind === BUILDING_STATION && railArtReady())) return;   // a straight station draws its own spread track
        const i = anchor + dx + dy * width;
        drawRailTile(ctx, railLinks(world, i), X(ax + dx), Y(ay + dy), tile);
      });
      return;
    }
    // Capstones (clay/capstoneArt.ts): the painted block, plus its trees, runway, intake pipes and parked aircraft in code.
    // The art has one facing: a turned one (only until the engine fixes their facing) shows the stand-in.
    if (isCapstoneArt(kind) && rot === 0) {
      const tile = camera.zoom * TILE_SIZE;   // exact: see the merged lots
      const wc = water ? { x: X(water.x) + tile / 2, y: Y(water.y) + tile / 2 } : null;
      const L = world.layers, grass = resolveTilePalette(L.vibeEgalitarian[anchor], L.vibeGreen[anchor], L.vibePlanned[anchor], BALANCE.character.axisMax).grass;
      if (drawCapstone(ctx, kind, X(ax + box.minX), Y(ay + box.minY), n, box.maxY - box.minY + 1, tile, wc, now, anchor, grass)) { noteMotion(MOTION_FPS); return; }
    }
    // The county fair's fairground (clay/fairArt.ts): getting ready, open with its turning wheel, or a park.
    if (kind === BUILDING_FAIRGROUND && drawFairground(ctx, world, X(ax + box.minX), Y(ay + box.minY), camera.zoom * TILE_SIZE, now)) return;
    // The drive-in (clay/driveInArt.ts): cars come and go, and a film now and then.
    if (kind === BUILDING_DRIVE_IN && drawDriveIn(ctx, anchor, venueOfKinds(world, [kind]).roads.length > 0, cruiseShow(world) !== null, world.tick, X(ax + box.minX), Y(ay + box.minY), camera.zoom * TILE_SIZE, now)) return;
    // The Herculean Games' buildings (clay/gamesArt.ts); the pool and the arena are leisure buildings too.
    if (drawGamesBuilding(ctx, world, kind, anchor, X(ax + box.minX), Y(ay + box.minY), camera.zoom * TILE_SIZE, now, this._speed)) return;
    // Leisure buildings (clay/leisureArt.ts): parks, plazas, the museum, and the stadium with its event days.
    if (isLeisureKind(kind)) {
      const tile = camera.zoom * TILE_SIZE, stadium = isStadiumKind(kind) ? stadiumStatus(world) : null, L = X(ax + box.minX), T = Y(ay + box.minY);   // exact: see the merged lots
      if (stadium) keepGamesPin(world, 'stadium', L + n * tile / 2, T - tile * 0.5, tile);
      if (drawLeisureBuilding(ctx, kind, world.layers.visualVariant[anchor], L, T, n, box.maxY - box.minY + 1, tile, now, stadium?.status ?? null, world.tick, this._speed, stadium?.games ?? null)) return;
    }
    // A landmark's painted art (clay/landmarkArt.ts); one with none yet keeps its placeholder block.
    if (drawLandmarkArt(ctx, kind, X(ax + box.minX), Y(ay + box.minY), n, box.maxY - box.minY + 1, camera.zoom * TILE_SIZE)) return;
    const sprite = n === box.maxY - box.minY + 1 && buildingShape(kind).length === n * n ? bigClaySprite(kind) : undefined;
    if (!sprite) {
      noteMotion(isSeaportKind(kind) ? MOTION_FPS : STEPPED_FPS);   // cranes; a stand-in's smoke
      drawBigStandIn(ctx, kind, shapeTiles(kind, ax, ay, rot), X, Y, now * 0.001, water, this._portWork.get(anchor) ?? -1);
      return;
    }
    const tile = camera.zoom * TILE_SIZE, side = n * tile;   // exact: see the merged lots
    const L = X(ax + box.minX), T = Y(ay + box.minY);
    drawClaySprite(ctx, sprite, L, T, side);
    const burning = world.layers.fire[anchor] > 0;
    if (!burning) {
      drawBigArtExtras(ctx, kind, L, T, side, side, tile, now * 0.001, water ? X(water.x) + tile / 2 : null, water ? Y(water.y) + tile / 2 : null);
      noteMotion(STEPPED_FPS);   // stepped to 10 fps
      // Puffs a little larger than a small plant's, not n times larger.
      if (tile >= 10) collectClayEffects(sprite, L, T, side, anchor, this._clayEffects, (1 + n) / 2 / n);
    }
  }

  /**
   * Problem indicators (see clay/problemPins.ts): zoomed in, a badge on each
   * seriously affected building; zoomed out, one pin per troubled district.
   * Records what it drew for `badgeAt`.
   */
  private _drawBadges(ctx: CanvasRenderingContext2D, world: World, camera: Camera, ts: number, now: number, cw: number, ch: number): void {
    const markerQueue = this._markerQueue, utilityQueue = this._utilityQueue;
    const badges = this._badges;
    badges.length = 0;
    const badge = (x: number, y: number, r: number, kind: BadgeKind, count: number): void => {
      drawProblemBadge(ctx, x, y, r, kind, count);
      badges.push(x, y, r, BADGE_KINDS.indexOf(kind), count);
    };
    if (ts >= PROBLEM_BADGE_MIN_TILE) {
      const r = ts * 0.16;
      // A merged lot (queued once, from its anchor) is one building: its badges sit
      // over the whole footprint and show a problem any of its tiles has.
      const quarters = (i: number): readonly number[] => (world.layers.lot[i] !== 0 ? world.lotTilesAt(i) : [i]);
      const size = (i: number): { w: number; h: number } => { const sh = lotShape(world, i); return sh ? LOT_SIZE[sh] : { w: 1, h: 1 }; };
      for (let q = 0; q < markerQueue.length; q += 3) {
        const i = markerQueue[q], x = markerQueue[q + 1], y = markerQueue[q + 2];
        const tiles = quarters(i), { w, h } = size(i), SX = ts * w, SY = ts * h;
        if (tiles.some(k => crimeProblem(world, k, CRIME_BADGE_MIN))) badge(x + SX * 0.8, y + SY * 0.2, r, 'crime', 1);
        if (tiles.some(k => healthProblem(world, k, SICKNESS_BADGE_MIN))) badge(x + SX * 0.2, y + SY * 0.2, r, 'health', 1);
        if (world.layers.zone[i] === ZONE_R && tiles.some(k => world.layers.recentDeath[k] > 0)) badge(x + SX * 0.2, y + SY * 0.8, r, 'death', 1);
      }
      // No road, no power, no water, commute: along the front of the lot. With
      // no road the rest are symptoms and only the road badge shows.
      for (let q = 0; q < utilityQueue.length; q += 3) {
        const i = utilityQueue[q], tiles = quarters(i), { w, h } = size(i), SX = ts * w, SY = ts * h, x = utilityQueue[q + 1], y = utilityQueue[q + 2];
        let m = 0;
        for (const k of tiles) m |= lotProblemMask(world, k);
        // An empty lot has no building to keep clear: its marks sit in the middle, big enough to read on a phone.
        const empty = world.layers.devLevel[i] === 0, br = empty ? emptyLotBadgeRadius(ts) : r, by = y + SY * (empty ? 0.5 : 0.8);
        if (m & 64) { badge(x + SX * 0.5, by, br, 'road', 1); continue; }
        // Side by side, as far apart as on a 1×1 lot.
        const power = (m & 4) !== 0, water = (m & 8) !== 0;
        if (power) badge(x + SX * 0.5 - (water ? empty ? br : ts * 0.16 : 0), by, br, 'power', 1);
        if (water) badge(x + SX * 0.5 + (power ? empty ? br : ts * 0.12 : 0), by, br, 'water', 1);
        if (m & 32) badge(x + SX * 0.85, y + SY * 0.5, r, 'cutoff', 1);
        else if (m & 16) badge(x + SX * 0.85, y + SY * 0.5, r, 'commute', 1);
      }
    } else {
      // Districts are regrouped when the sim has ticked, at most a few times a second.
      if (this._pinsWorld !== world || (world.tick !== this._pinsTick && now - this._pinsAt > PROBLEM_PIN_REFRESH_MS)) {
        this._pins = findProblemClusters(world);
        this._pinsWorld = world; this._pinsTick = world.tick; this._pinsAt = now;
      }
      for (const pin of this._pins) {
        // When tiles are tiny, a lot or two on its own is not worth a pin.
        if (ts < PROBLEM_SMALL_PIN_MIN_TILE && pin.count < 3) continue;
        let x = camera.worldToScreenX(pin.x * TILE_SIZE);
        const y = camera.worldToScreenY(pin.y * TILE_SIZE), r = pinRadius(pin.count);
        // A district with two problems has both pins in the same place: step aside.
        for (let tries = 0, q = 0; tries < 6 && q < badges.length; q += 5) {
          const reach = (r + badges[q + 2]) * 0.85;
          if (Math.abs(badges[q + 1] - y) < reach && Math.abs(badges[q] - x) < reach) { x = badges[q] + r + badges[q + 2]; q = -5; tries++; }
        }
        if (x < -r || y < -r || x > cw + r || y > ch + r) continue;
        badge(x, y, r, pin.kind, pin.count);
      }
    }
    // Freeway pieces and run ends that join nothing: a pin on each at every zoom (there are only ever a few), at deck
    // height, bigger than the other badges (the owner missed one beside a 6×6 cloverleaf). A near miss (another freeway
    // within a few tiles: a run stopped short of a piece) also marks the gap and pulses, at the stepped rate.
    const fr = Math.max(11, Math.min(18, ts * 0.24)), lift = FREEWAY_LIFT * ts;
    for (const s of freewayUnjoinedSpots(world)) {
      if (s.gap) {
        const gx = camera.worldToScreenX(s.gap.x0 * TILE_SIZE), gy = camera.worldToScreenY(s.gap.y0 * TILE_SIZE) - lift;
        const gw = (s.gap.x1 - s.gap.x0 + 1) * ts, gh = (s.gap.y1 - s.gap.y0 + 1) * ts;
        if (gx < cw && gy < ch && gx + gw > 0 && gy + gh > 0) {
          ctx.save();
          ctx.fillStyle = 'rgba(230,60,45,0.22)'; ctx.fillRect(gx, gy, gw, gh);
          ctx.strokeStyle = '#e63c2d'; ctx.lineWidth = Math.max(2, ts * 0.06); ctx.setLineDash([Math.max(4, ts * 0.18), Math.max(3, ts * 0.12)]);
          ctx.strokeRect(gx + 1, gy + 1, gw - 2, gh - 2);
          ctx.restore();
        }
      }
      const x = camera.worldToScreenX(s.x * TILE_SIZE), y = camera.worldToScreenY(s.y * TILE_SIZE) - lift;
      if (x < -fr * 3 || y < -fr * 3 || x > cw + fr * 3 || y > ch + fr * 3) continue;
      if (s.near) {
        const ph = (now % FREEWAY_PULSE_MS) / FREEWAY_PULSE_MS;
        ctx.save();
        ctx.strokeStyle = `rgba(230,60,45,${(1 - ph) * 0.9})`; ctx.lineWidth = 3;
        ctx.beginPath(); ctx.arc(x, y, fr * (1.1 + ph * 1.6), 0, Math.PI * 2); ctx.stroke();
        ctx.restore();
        noteMotion(STEPPED_FPS);
      }
      badge(x, y, fr, 'freeway', 1);
    }
  }

  /** The vibe map's key, in rows like the traffic key: one row per axis with both ends, then how strength shows. */
  private _drawVibeLegend(ctx: CanvasRenderingContext2D, viewportH: number): void {
    const rgba = (c: readonly number[], a: number) => `rgba(${c[0]},${c[1]},${c[2]},${a})`;
    const strong = vibeAlpha(1), mild = vibeAlpha(0.3), G = VIBE_COLORS[0][0];
    // [swatch fill, or null for an empty outlined square; label]
    const rows: [string, [string | null, string][]][] = [
      [tr('ui.vibeLegend.green'), [[rgba(VIBE_COLORS[0][0], strong), tr('ui.vibeLegend.greenUp')], [rgba(VIBE_COLORS[0][1], strong), tr('ui.vibeLegend.greenDown')]]],
      [tr('ui.vibeLegend.egal'), [[rgba(VIBE_COLORS[1][0], strong), tr('ui.vibeLegend.egalUp')], [rgba(VIBE_COLORS[1][1], strong), tr('ui.vibeLegend.egalDown')]]],
      [tr('ui.vibeLegend.planned'), [[rgba(VIBE_COLORS[2][0], strong), tr('ui.vibeLegend.plannedUp')], [rgba(VIBE_COLORS[2][1], strong), tr('ui.vibeLegend.plannedDown')]]],
      [tr('ui.vibeLegend.strength'), [[rgba(G, strong), tr('ui.vibeLegend.strong')], [rgba(G, mild), tr('ui.vibeLegend.mild')], [null, tr('ui.vibeLegend.neutral')]]],
    ];
    ctx.font = '11px ' + CJK_SANS;
    ctx.textBaseline = 'middle';
    ctx.textAlign = 'left';
    const rowH = 16, titleW = 62, x0 = 12;
    const note = tr('ui.vibeLegend.note');
    const y0 = viewportH - 30 - rows.length * rowH;
    let maxW = ctx.measureText(note).width;
    for (const [, stops] of rows) {
      let w = titleW;
      for (const [, label] of stops) w += 14 + ctx.measureText(label).width + 12;
      maxW = Math.max(maxW, w);
    }
    ctx.globalAlpha = 1;
    ctx.fillStyle = 'rgba(0,0,0,0.6)';
    ctx.fillRect(x0 - 6, y0 - 5, maxW + 6, (rows.length + 1) * rowH + 6);
    rows.forEach(([title, stops], r) => {
      const y = y0 + r * rowH;
      ctx.fillStyle = '#999';
      ctx.fillText(title, x0, y + 5);
      let x = x0 + titleW;
      for (const [fill, label] of stops) {
        if (fill === null) { ctx.strokeStyle = '#888'; ctx.lineWidth = 1; ctx.strokeRect(x + 0.5, y + 0.5, 9, 9); }
        else {
          // Over a mid grey, as a tint shows over the map, so mild reads fainter than strong.
          ctx.fillStyle = '#5a5e58'; ctx.fillRect(x, y, 10, 10);
          ctx.fillStyle = fill; ctx.fillRect(x, y, 10, 10);
        }
        ctx.fillStyle = '#ccc';
        ctx.fillText(label, x + 14, y + 5);
        x += 14 + ctx.measureText(label).width + 12;
      }
    });
    ctx.fillStyle = '#999';
    ctx.fillText(note, x0, y0 + rows.length * rowH + 5);
  }

  private _drawOverlayLegend(ctx: CanvasRenderingContext2D, world: World, overlay: Exclude<MapOverlay, 'none'>, viewportW: number, viewportH: number): void {
    if (overlay === 'vibe' && peopleViewOn(world)) return;
    const districtView = overlay === 'vibe' && districtViewOn();
    if (overlay === 'vibe' && !districtView) { this._drawVibeLegend(ctx, viewportH); return; }
    // The land value key has a line under its bands saying what the value does (owner, 2026-12-06).
    const note = overlay === 'landValue' ? tr('ui.landValueLegend.tax') : districtView ? tr(districts(world).length ? 'ui.district.key.note' : 'ui.district.key.none') : '';
    const lx = 12;
    ctx.globalAlpha = 1.0;
    ctx.font = '11px ' + CJK_SANS;
    ctx.textBaseline = 'middle';
    ctx.textAlign = 'left';   // the badges leave it centred
    const risk = isCoverageOverlay(overlay) ? VIEW_RISK[overlay] : undefined;
    const entries: readonly (readonly [string, string])[] = districtView
      ? CHARACTERS.map((k) => [`rgb(${CHARACTER_RGB[k]})`, tr(`ui.district.key.${k}`)] as const)
      : overlay === 'landValue'
        ? LAND_VALUE_BANDS.map(([v, key, range]) => [_landValueColors[v].replace(/,0\.62\)$/, ',0.95)'), cap(tr(key)) + ' ' + range] as const)
        : [[COVER_IN_COLOUR, tr('ui.coverageLegend.covered')], [COVER_OUT_COLOUR, tr('ui.coverageLegend.outOfReach')],
          [COVER_FULL_COLOUR, tr(`ui.coverageLegend.${overlay === 'school' ? 'schoolFull' : overlay === 'health' ? 'hospitalFull' : overlay === 'police' ? 'policeFull' : 'fireFull'}`)],
          ...(risk ? [[RISK_COLOUR, tr(`ui.coverageLegend.${risk}`)] as const] : [])];
    // In rows, as many as the screen's width needs (a phone).
    const rows: { color: string; label: string; x: number }[][] = [[]];
    let x = lx, widest = 0;
    for (const [color, label] of entries) {
      const w = 28 + ctx.measureText(label).width;
      if (x > lx && x + w - 14 > viewportW - 12) { rows.push([]); x = lx; }
      rows[rows.length - 1].push({ color, label, x });
      x += w; widest = Math.max(widest, x - lx);
    }
    const notes = note ? wrapText(note, viewportW - 36, (s) => ctx.measureText(s).width) : [];
    const rowsH = (rows.length - 1) * 16, notesH = notes.length ? 18 + (notes.length - 1) * 15 : 0, ly = viewportH - 30 - notesH - rowsH;
    // A dark backing, so the key reads over a bright city.
    ctx.fillStyle = 'rgba(13,27,42,0.78)';
    ctx.fillRect(lx - 6, ly - 6, Math.max(widest - 2, ...notes.map((s) => ctx.measureText(s).width + 12)), 22 + notesH + rowsH);
    ctx.fillStyle = '#ccc';
    notes.forEach((s, k) => ctx.fillText(s, lx, ly + rowsH + 23 + k * 15));
    rows.forEach((row, k) => {
      for (const { color, label, x } of row) {
        ctx.fillStyle = color;
        ctx.fillRect(x, ly + k * 16, 10, 10);
        ctx.fillStyle = '#ccc';
        ctx.fillText(label, x + 14, ly + k * 16 + 5);
      }
    });
  }

  private _drawCoveragePreview(ctx: CanvasRenderingContext2D, world: World, camera: Camera, bounds: TileBounds, ts: number, coverage: Set<number>): void {
    for (let ty = bounds.y0; ty <= bounds.y1; ty++) {
      for (let tx = bounds.x0; tx <= bounds.x1; tx++) {
        const i = world.grid.idx(tx, ty);
        if (!coverage.has(i)) continue;
        const sx = camera.worldToScreenX(Projection.tileToWorldX(tx));
        const sy = camera.worldToScreenY(Projection.tileToWorldY(ty));
        const isRoad = world.layers.roadClass[i] !== ROAD_NONE;
        ctx.fillStyle = isRoad
          ? 'rgba(80, 200, 255, 0.55)'
          : 'rgba(80, 200, 255, 0.22)';
        ctx.fillRect(Math.floor(sx), Math.floor(sy), Math.ceil(ts) + 1, Math.ceil(ts) + 1);
      }
    }
  }

  /** Seats or beds on the map (see RenderOptions.seatView). */
  private _drawSeatView(ctx: CanvasRenderingContext2D, world: World, camera: Camera, bounds: TileBounds, ts: number, view: { kind: number; gained: readonly number[] }): void {
    const X = (tx: number) => Math.floor(camera.worldToScreenX(Projection.tileToWorldX(tx))), Y = (ty: number) => Math.floor(camera.worldToScreenY(Projection.tileToWorldY(ty)));
    const T = Math.ceil(ts), width = world.grid.width;
    // Homes that would gain a place light up green.
    ctx.lineWidth = 1;
    for (const i of view.gained) {
      const tx = i % width, ty = (i - tx) / width;
      if (tx < bounds.x0 || tx > bounds.x1 || ty < bounds.y0 || ty > bounds.y1) continue;
      ctx.fillStyle = 'rgba(125,216,125,0.45)'; ctx.fillRect(X(tx), Y(ty), T, T);
      if (T >= 8) { ctx.strokeStyle = '#9fe89f'; ctx.strokeRect(X(tx) + 0.5, Y(ty) + 0.5, T - 1, T - 1); }
    }
    // An amber dot on each home in reach of a building that has no place: every one that reaches it is full (in a
    // coverage view those homes are amber tiles already: render/coverageView.ts).
    if (T >= 8 && !this._coverageOn) {
      const r = Math.max(3, T * 0.17);
      for (let ty = bounds.y0; ty <= bounds.y1; ty++) for (let tx = bounds.x0; tx <= bounds.x1; tx++) {
        if (world.layers.zone[world.grid.idx(tx, ty)] !== ZONE_R) continue;
        if (homeSeat(world, tx, ty, view.kind)?.reason !== 'full') continue;
        const cx = X(tx) + T - r - 1, cy = Y(ty) + r + 1;
        ctx.fillStyle = '#e0b050'; ctx.strokeStyle = '#fff'; ctx.lineWidth = Math.max(1, r * 0.22);
        ctx.beginPath(); ctx.arc(cx, cy, r, 0, Math.PI * 2); ctx.fill(); ctx.stroke();
        if (r >= 5) { ctx.fillStyle = '#2a1c02'; ctx.fillRect(cx - r * 0.13, cy - r * 0.55, r * 0.26, r * 0.62); ctx.fillRect(cx - r * 0.13, cy + r * 0.25, r * 0.26, r * 0.26); }
      }
    }
    // A fill bar under each building of the kind: blue with room, amber when full.
    for (const b of world.buildings) {
      if (b.kind !== view.kind || b.tx < bounds.x0 || b.tx > bounds.x1 || b.ty < bounds.y0 || b.ty > bounds.y1) continue;
      const seats = buildingSeats(world, b.tx, b.ty);
      if (!seats || seats.capacity <= 0) continue;
      const fill = Math.max(0, Math.min(1, seats.seated / seats.capacity)), full = seats.seated >= seats.capacity || seats.inReachUnseated > 0;
      const w = Math.max(10, Math.round(T * 0.86)), h = Math.max(3, Math.round(T * 0.13));
      const x = X(b.tx) + Math.round((T - w) / 2), y = Y(b.ty) + T - h - 1;
      ctx.fillStyle = 'rgba(0,0,0,0.65)'; ctx.fillRect(x - 1, y - 1, w + 2, h + 2);
      ctx.fillStyle = 'rgba(255,255,255,0.22)'; ctx.fillRect(x, y, w, h);
      ctx.fillStyle = full ? '#e0b050' : '#7db8f0'; ctx.fillRect(x, y, Math.round(w * fill), h);
    }
  }

  /** A bright dashed outline and a light wash over an area: "here". */
  private _drawAreaHighlight(ctx: CanvasRenderingContext2D, camera: Camera, ts: number, h: AreaHighlight): void {
    if (h.alpha <= 0) return;
    const x = Math.round(camera.worldToScreenX(h.x0 * TILE_SIZE)), y = Math.round(camera.worldToScreenY(h.y0 * TILE_SIZE));
    const w = Math.round((h.x1 - h.x0 + 1) * ts), hh = Math.round((h.y1 - h.y0 + 1) * ts);
    ctx.save();
    ctx.globalAlpha = Math.min(1, h.alpha);
    ctx.fillStyle = h.warn ? 'rgba(255,84,64,0.22)' : 'rgba(125,216,192,0.14)';
    ctx.lineWidth = h.warn ? 3 : 2.5;
    ctx.setLineDash(h.warn ? [] : [9, 6]);
    ctx.strokeStyle = h.warn ? '#ff5a46' : '#9ff3dc';
    if (h.tiles && h.tiles.length > 0) {
      const X = (tx: number) => Math.round(camera.worldToScreenX(tx * TILE_SIZE)), Y = (ty: number) => Math.round(camera.worldToScreenY(ty * TILE_SIZE));
      for (const t of h.tiles) ctx.fillRect(X(t.x), Y(t.y), X(t.x + 1) - X(t.x), Y(t.y + 1) - Y(t.y));
      this._strokeTileSet(ctx, h.tiles, X, Y);
    } else {
      ctx.fillRect(x, y, w, hh);
      ctx.strokeRect(x + 0.5, y + 0.5, w, hh);
    }
    ctx.restore();
  }

  /** Strokes the outline of a set of tiles with the current line style. */
  private _strokeTileSet(ctx: CanvasRenderingContext2D, tiles: readonly TilePoint[], X: (tx: number) => number, Y: (ty: number) => number): void {
    ctx.beginPath();
    for (const e of tileSetEdges(tiles)) { ctx.moveTo(X(e.x0) + 0.5, Y(e.y0) + 0.5); ctx.lineTo(X(e.x1) + 0.5, Y(e.y1) + 0.5); }
    ctx.stroke();
  }

  /**
   * Resident requests: a veiled area with a haloed, marching dashed outline round each asking area, a badge
   * at its centre (merged where they would overlap), and a tick or cross where
   * one has just ended. Records the badges for `requestAt`.
   */
  private _drawRequests(ctx: CanvasRenderingContext2D, world: World, camera: Camera, ts: number, outcomes: readonly RequestOutcome[], now = 0): void {
    const requests = world.politics.requests;
    this._requestBadges = [];
    if (requests.length === 0 && outcomes.length === 0) return;
    {
      // The outlines march and the ticks and crosses fade: motion, if any of them is in view.
      const b = camera.visibleTileBounds(world.grid), inView = (x: number, y: number): boolean => x >= b.x0 - 1 && x <= b.x1 + 1 && y >= b.y0 - 1 && y <= b.y1 + 1;
      if (outcomes.some((o) => inView(o.tx, o.ty)) || requests.some((r) => (clusterTiles(r, world.grid.width) ?? []).some((t) => inView(t.x, t.y)))) noteMotion(MOTION_FPS);
    }
    const X = (tx: number) => camera.worldToScreenX(tx * TILE_SIZE), Y = (ty: number) => camera.worldToScreenY(ty * TILE_SIZE);
    // The asking area must stand out on every zone colour and on parks and trees (TODO p: the old teal dashes were
    // lost on green home lots): a faint light veil inside, then a dark halo under cream dashes that march slowly.
    const gridWidth = world.grid.width;
    ctx.beginPath();
    for (const r of requests) {
      const tiles = clusterTiles(r, gridWidth);
      if (tiles) for (const e of tileSetEdges(tiles)) { ctx.moveTo(Math.round(X(e.x0)) + 0.5, Math.round(Y(e.y0)) + 0.5); ctx.lineTo(Math.round(X(e.x1)) + 0.5, Math.round(Y(e.y1)) + 0.5); }
      else ctx.rect(Math.round(X(r.x0)) + 0.5, Math.round(Y(r.y0)) + 0.5, Math.round((r.x1 - r.x0 + 1) * ts), Math.round((r.y1 - r.y0 + 1) * ts));
    }
    ctx.fillStyle = 'rgba(255,246,220,0.13)';
    for (const r of requests) {
      const tiles = clusterTiles(r, gridWidth), T = Math.ceil(ts);
      if (tiles) for (const t of tiles) ctx.fillRect(Math.round(X(t.x)), Math.round(Y(t.y)), T, T);
      else ctx.fillRect(Math.round(X(r.x0)), Math.round(Y(r.y0)), Math.round((r.x1 - r.x0 + 1) * ts), Math.round((r.y1 - r.y0 + 1) * ts));
    }
    ctx.lineJoin = 'round';
    ctx.lineWidth = 4.5; ctx.strokeStyle = 'rgba(12,20,30,0.6)';
    ctx.stroke();
    ctx.lineWidth = 2; ctx.strokeStyle = '#fff3d4';
    ctx.setLineDash([7, 5]); ctx.lineDashOffset = -((now / 90) % 12);
    ctx.stroke();
    ctx.setLineDash([]); ctx.lineDashOffset = 0;
    this._requestBadges = layoutRequestBadges(requests, world.tick, (tx, ty) => ({ x: X(tx), y: Y(ty) }), undefined, gridWidth);
    // A request badge that would sit on a problem badge or pin steps aside, to the right.
    const taken = this._badges;
    for (const b of this._requestBadges) {
      for (let tries = 0, q = 0; tries < 6 && q < taken.length; q += 5) {
        const reach = (b.r + 4 + taken[q + 2]) * 0.9;
        if (Math.abs(taken[q + 1] - b.y) < reach && Math.abs(taken[q] - b.x) < reach) { b.x = taken[q] + taken[q + 2] + b.r + 6; q = -5; tries++; }
      }
    }
    for (const b of this._requestBadges) drawRequestBadge(ctx, b);
    for (const o of outcomes) drawRequestOutcome(ctx, X(o.tx), Y(o.ty), o.met, o.age);
  }

  /** The road about to be built in auto road mode: its tiles tinted, the start outlined, the price by the end. */
  /** Whether tile (tx, ty) is on land the city has not bought (annexing): set each frame; always false with no annexing. */
  private _unowned: (tx: number, ty: number) => boolean = () => false;

  private _drawRoadPreview(ctx: CanvasRenderingContext2D, world: World, camera: Camera, ts: number, preview: RoadPreview): void {
    const { tiles, ok, label } = preview;
    if (tiles.length === 0) return;
    const size = Math.ceil(ts) + 1;
    const fill = ok ? 'rgba(255,255,255,0.45)' : 'rgba(255,90,90,0.5)';
    const blocked = 'rgba(255,90,90,0.25)';
    for (const { tx, ty } of tiles) {
      const sx = Math.floor(camera.worldToScreenX(Projection.tileToWorldX(tx)));
      const sy = Math.floor(camera.worldToScreenY(Projection.tileToWorldY(ty)));
      // A tile no road can go on (a building) is skipped when building: show it fainter and red. Land not owned: red.
      ctx.fillStyle = this._unowned(tx, ty) ? 'rgba(230,60,50,0.55)' : world.isBuildable(tx, ty, true) ? fill : blocked;
      ctx.fillRect(sx, sy, size, size);
    }
    const start = tiles[0], end = tiles[tiles.length - 1];
    ctx.strokeStyle = ok ? '#fff' : '#f66';
    ctx.lineWidth = 2;
    ctx.strokeRect(
      Math.floor(camera.worldToScreenX(Projection.tileToWorldX(start.tx))) + 1,
      Math.floor(camera.worldToScreenY(Projection.tileToWorldY(start.ty))) + 1,
      Math.ceil(ts) - 1, Math.ceil(ts) - 1,
    );
    if (label) this._drawPriceTag(ctx, camera, tiles, end, label, ok, preview.pc);
  }

  /** The lots a zone fill would zone: tinted in the zone's colour and outlined, the price by the pointer. */
  /** A Landscape brush or stroke (art/clay-set/landscape-tools.html, C1 and D1–D4) with its tag by the pointer (E1). */
  private _drawLandscapePreview(ctx: CanvasRenderingContext2D, world: World, camera: Camera, ts: number, p: LandscapePreview): void {
    const W = world.grid.width, size = Math.ceil(ts);
    const at = (i: number): [number, number] => [
      Math.floor(camera.worldToScreenX(Projection.tileToWorldX(i % W))),
      Math.floor(camera.worldToScreenY(Projection.tileToWorldY(Math.floor(i / W)))),
    ];
    ctx.save();
    // One flat shape with one thin line round it, never a box a tile (owner, 2026-12-29: "too noisy").
    const flat = (tiles: readonly number[], colour: string): void => {
      ctx.beginPath();
      for (const i of tiles) { const [x, y] = at(i), [x1, y1] = [Math.floor(camera.worldToScreenX(Projection.tileToWorldX(i % W + 1))), Math.floor(camera.worldToScreenY(Projection.tileToWorldY(Math.floor(i / W) + 1)))]; ctx.rect(x, y, x1 - x, y1 - y); }
      ctx.fillStyle = colour; ctx.fill();
    };
    const outline = (tiles: readonly number[], colour: string): void => {
      const mine = new Set(tiles);
      ctx.beginPath();
      for (const i of tiles) {
        const [x, y] = at(i), tx = i % W, x1 = Math.floor(camera.worldToScreenX(Projection.tileToWorldX(tx + 1))), y1 = Math.floor(camera.worldToScreenY(Projection.tileToWorldY(Math.floor(i / W) + 1)));
        if (!mine.has(i - W)) { ctx.moveTo(x, y); ctx.lineTo(x1, y); }
        if (!mine.has(i + W)) { ctx.moveTo(x, y1); ctx.lineTo(x1, y1); }
        if (tx === 0 || !mine.has(i - 1)) { ctx.moveTo(x, y); ctx.lineTo(x, y1); }
        if (tx === W - 1 || !mine.has(i + 1)) { ctx.moveTo(x1, y); ctx.lineTo(x1, y1); }
      }
      ctx.strokeStyle = colour; ctx.lineWidth = 1.5; ctx.lineCap = 'square'; ctx.stroke(); ctx.lineCap = 'butt';
    };
    // What would change: ghost trees, ghost water or ghost land.
    if (p.tool === 'trees') {
      ctx.globalAlpha = 0.6;
      for (let k = 0; k < p.change.length; k++) {
        const i = p.change[k], [x, y] = at(i);
        if (ts >= 6) drawWildTrees(ctx, p.species[k], wildVariant(i % W, Math.floor(i / W)), 2, x, y, ts);
        else { ctx.fillStyle = '#3f7a35'; ctx.fillRect(x, y, size, size); }
      }
      ctx.globalAlpha = 1;
    } else if (p.tool === 'groundGrass' || p.tool === 'groundScrub' || p.tool === 'groundDesert') {
      // The Ground brush: the whole patches it would repaint, in the new ground's colour (render/countryside.ts).
      flat(p.change, p.tool === 'groundDesert' ? 'rgba(222,200,152,0.85)' : p.tool === 'groundScrub' ? 'rgba(168,160,104,0.85)' : 'rgba(118,160,84,0.85)');
    } else flat(p.change, p.tool === 'addWater' ? 'rgba(80,150,215,0.6)' : 'rgba(125,150,85,0.8)');
    const ground = p.tool === 'groundGrass' || p.tool === 'groundScrub' || p.tool === 'groundDesert';
    outline(ground && p.change.length > 0 ? p.change : p.brush, 'rgba(255,255,255,0.6)');
    // What blocks it: red with a cross. Land not owned blocks it too.
    ctx.lineWidth = Math.max(1.5, ts * 0.07);
    const refusedTiles = [...p.blocked, ...p.brush.filter((i) => this._unowned(i % W, Math.floor(i / W)) && !p.blocked.includes(i))];
    for (const i of refusedTiles) {
      const [x, y] = at(i), m = size * 0.28;
      ctx.fillStyle = 'rgba(230,60,50,0.55)'; ctx.fillRect(x, y, size, size);
      ctx.strokeStyle = '#ffdfda'; ctx.beginPath(); ctx.moveTo(x + m, y + m); ctx.lineTo(x + size - m, y + size - m); ctx.moveTo(x + size - m, y + m); ctx.lineTo(x + m, y + size - m); ctx.stroke();
    }
    // What adding water would bulldoze: every tile of each building, outlined red.
    ctx.strokeStyle = '#ff5a4a'; ctx.lineWidth = 2;
    for (const a of p.demolished) {
      const ax = a % W, ay = Math.floor(a / W);
      const tiles = world.layers.building[a] !== 0 ? world.buildingTilesAt(ax, ay) : [a];
      for (const i of tiles) { const [x, y] = at(i); ctx.strokeRect(x + 1, y + 1, size - 2, size - 2); }
    }
    // Ports and pumps the stroke cuts off, leaves dry or reconnects: a dashed ring round the whole building.
    ctx.lineWidth = 2.5; ctx.setLineDash([6, 4]);
    for (const { anchor, tone } of p.rings) {
      const tiles = world.buildingTilesAt(anchor % W, Math.floor(anchor / W));
      if (tiles.length === 0) continue;
      let x0 = Infinity, y0 = Infinity, x1 = -Infinity, y1 = -Infinity;
      for (const i of tiles) { const [x, y] = at(i); x0 = Math.min(x0, x); y0 = Math.min(y0, y); x1 = Math.max(x1, x + size); y1 = Math.max(y1, y + size); }
      ctx.strokeStyle = tone === 'warn' ? '#e0b050' : '#7dd87d';
      ctx.strokeRect(x0 - 2.5, y0 - 2.5, x1 - x0 + 5, y1 - y0 + 5);
    }
    ctx.setLineDash([]);
    ctx.restore();
    this._drawTagLines(ctx, camera, (p.brush.length > 0 ? p.brush : p.change).map((i) => ({ tx: i % W, ty: Math.floor(i / W) })), p.at, p.lines);
  }

  /** Where a `w` × `h` tag goes for what covers `tiles`, the pointer on `at`: beside it, never on it (render/tagPlace.ts). */
  private _placeTag(camera: Camera, tiles: ReadonlyArray<{ tx: number; ty: number }>, at: { tx: number; ty: number }, w: number, h: number): { x: number; y: number } {
    const box = (x0: number, y0: number, x1: number, y1: number): Box => ({
      x0: camera.worldToScreenX(Projection.tileToWorldX(x0)), y0: camera.worldToScreenY(Projection.tileToWorldY(y0)),
      x1: camera.worldToScreenX(Projection.tileToWorldX(x1 + 1)), y1: camera.worldToScreenY(Projection.tileToWorldY(y1 + 1)),
    });
    let x0 = at.tx, y0 = at.ty, x1 = at.tx, y1 = at.ty;
    for (const t of tiles) { x0 = Math.min(x0, t.tx); y0 = Math.min(y0, t.ty); x1 = Math.max(x1, t.tx); y1 = Math.max(y1, t.ty); }
    const p = placeTag(box(x0, y0, x1, y1), box(at.tx, at.ty, at.tx, at.ty), w, h, camera.viewportW, camera.viewportH, typeof document !== 'undefined' && document.body.classList.contains('hud-touch'));
    this.priceTag = { x0: p.x, y0: p.y, x1: p.x + w, y1: p.y + h };
    return p;
  }

  /** A tag of lines beside what is being placed, in the game's tooltip style. */
  private _drawTagLines(ctx: CanvasRenderingContext2D, camera: Camera, tiles: ReadonlyArray<{ tx: number; ty: number }>, at: { tx: number; ty: number }, lines: readonly { text: string; tone: TagTone }[]): void {
    if (lines.length === 0) return;
    const COLOUR: Record<TagTone, string> = { title: '#ffffff', money: '#7dd87d', bad: '#ff7a6a', pc: '#7dd8c0', warn: '#e0b050', good: '#7dd87d', dim: '#9aabb8' };
    const font = (tone: TagTone) => (tone === 'title' ? '600 ' : '500 ') + '12px system-ui, ' + CJK_SANS;
    ctx.save();
    ctx.textBaseline = 'middle'; ctx.textAlign = 'left';
    let w = 0;
    for (const l of lines) { ctx.font = font(l.tone); w = Math.max(w, ctx.measureText(l.text).width); }
    const LH = 17, h = lines.length * LH + 10, bw = w + 20;
    const { x, y } = this._placeTag(camera, tiles, at, bw, h);
    ctx.fillStyle = 'rgba(10,18,28,0.92)'; ctx.strokeStyle = 'rgba(255,255,255,0.18)'; ctx.lineWidth = 1;
    ctx.beginPath(); ctx.roundRect(x + 0.5, y + 0.5, bw, h, 6); ctx.fill(); ctx.stroke();
    lines.forEach((l, k) => { ctx.font = font(l.tone); ctx.fillStyle = COLOUR[l.tone]; ctx.fillText(l.text, x + 10, y + 5 + LH / 2 + k * LH); });
    ctx.restore();
  }

  private _drawZonePreview(ctx: CanvasRenderingContext2D, camera: Camera, ts: number, preview: ZonePreview): void {
    const { tiles, ok, color, label, at } = preview;
    const size = Math.ceil(ts);
    ctx.lineWidth = 1;
    for (const { tx, ty } of tiles) {
      const sx = Math.floor(camera.worldToScreenX(Projection.tileToWorldX(tx)));
      const sy = Math.floor(camera.worldToScreenY(Projection.tileToWorldY(ty)));
      const mine = !this._unowned(tx, ty);   // land not owned is refused: red
      ctx.globalAlpha = 0.55;
      ctx.fillStyle = ok && mine ? color : '#ff5a5a';
      ctx.fillRect(sx, sy, size + 1, size + 1);
      ctx.globalAlpha = 1;
      ctx.strokeStyle = ok && mine ? 'rgba(255,255,255,0.7)' : '#f66';
      ctx.strokeRect(sx + 0.5, sy + 0.5, size, size);
    }
    if (label && tiles.length > 0) this._drawPriceTag(ctx, camera, tiles, at, label, ok, preview.pc);
  }

  /**
   * A small price label beside `tiles` (what is being placed): money in green, then political
   * capital in teal, each red if the city cannot cover it, and an optional
   * second line saying why.
   */
  private _drawPriceTag(ctx: CanvasRenderingContext2D, camera: Camera, tiles: ReadonlyArray<{ tx: number; ty: number }>, at: { tx: number; ty: number }, label: string, ok: boolean, pc?: PcTag): void {
    const FONT = '600 12px system-ui, ' + CJK_SANS, SMALL = '500 10px system-ui, ' + CJK_SANS;
    ctx.textBaseline = 'middle';
    ctx.textAlign = 'left';
    ctx.font = FONT;
    const pcText = pc?.text ?? '';
    const sep = label && pcText ? ' · ' : '';
    const wLabel = ctx.measureText(label + sep).width;
    const wPc = ctx.measureText(pcText).width;
    const upkeep = pc?.upkeep ? (label || pcText ? ' · ' : '') + pc.upkeep : '';
    const wUpkeep = upkeep ? ctx.measureText(upkeep).width : 0;
    const note = pc?.note ?? '';
    ctx.font = SMALL;
    const note2 = note ? pc?.note2 ?? '' : '';
    const wNote = note ? Math.max(ctx.measureText(note).width, note2 ? ctx.measureText(note2).width : 0) : 0;
    const w = Math.max(wLabel + wPc + wUpkeep, wNote), bare = !label && !pcText && !upkeep, h = (note && !bare ? 34 : 20) + (note2 ? 13 : 0);   // bare: a note with no price, on one line
    const tag = this._placeTag(camera, tiles, at, w + 10, h), x = tag.x + 5, y = tag.y + 10;
    ctx.fillStyle = 'rgba(10,18,28,0.92)';
    ctx.fillRect(x - 5, y - 10, w + 10, h);
    if (pc && !pc.ok) {
      ctx.strokeStyle = '#e07070';
      ctx.lineWidth = 1;
      ctx.strokeRect(x - 4.5, y - 9.5, w + 9, h - 1);
    }
    ctx.font = FONT;
    ctx.fillStyle = ok ? '#7dd87d' : '#f77';
    ctx.fillText(label + sep, x, y);
    if (pcText) {
      ctx.fillStyle = pc!.ok ? '#7dd8c0' : '#f77';
      ctx.fillText(pcText, x + wLabel, y);
    }
    if (upkeep) {
      ctx.fillStyle = '#9ab';
      ctx.fillText(upkeep, x + wLabel + wPc, y);
    }
    if (note) {
      ctx.font = SMALL;
      ctx.fillStyle = pc?.warn ? '#ffd166' : pc?.good ? '#9fe89f' : pc && !pc.ok ? '#ffb4a8' : '#9ab';   // a refusal reads in light red
      ctx.fillText(note, x, y + (bare ? 0 : 15));
      if (note2) ctx.fillText(note2, x, y + (bare ? 0 : 15) + 13);
    }
  }

  /**
   * Political capital at the pointer. Homes that object are tinted red, darker
   * the more they mind. Round an unpopular building go its fall-off bands as
   * stepped outlines (manhattan distance, like service coverage): solid where
   * homes mind most, then dashed, then dotted. The price goes in the tag.
   */
  private _drawPcPreview(ctx: CanvasRenderingContext2D, camera: Camera, preview: PcPreview, tag = true): void {
    const { at, rings, tints, ok } = preview;
    const X = (tx: number) => Math.round(camera.worldToScreenX(Projection.tileToWorldX(tx)));
    const Y = (ty: number) => Math.round(camera.worldToScreenY(Projection.tileToWorldY(ty)));
    for (const { tx, ty, strength } of tints) {
      ctx.fillStyle = `rgba(224,72,72,${(0.18 + 0.42 * strength).toFixed(3)})`;
      ctx.fillRect(X(tx), Y(ty), X(tx + 1) - X(tx), Y(ty + 1) - Y(ty));
    }
    const DASH = [[], [7, 5], [2, 5]];
    ctx.lineWidth = 2;
    const big = preview.building && isLargeBuilding(preview.building.kind) ? preview.building : null;
    rings.forEach(({ within: r }, n) => {
      ctx.setLineDash(DASH[Math.min(n, DASH.length - 1)]);
      ctx.strokeStyle = `rgba(232,110,110,${ok ? 0.95 - 0.2 * Math.min(n, 2) : 1})`;
      ctx.beginPath();
      if (big) {
        // A building on several tiles: the ring is measured from its nearest tile, so it wraps the footprint.
        for (const e of footprintBand(big.kind, r, big.rot ?? 0)) { ctx.moveTo(X(big.tx + e.x0), Y(big.ty + e.y0)); ctx.lineTo(X(big.tx + e.x1), Y(big.ty + e.y1)); }
        ctx.stroke();
        return;
      }
      // Down the right-hand steps of the diamond, then back up the left.
      ctx.moveTo(X(at.tx), Y(at.ty - r));
      for (let dy = -r; dy <= r; dy++) {
        const x = X(at.tx + (r - Math.abs(dy)) + 1);
        ctx.lineTo(x, Y(at.ty + dy));
        ctx.lineTo(x, Y(at.ty + dy + 1));
      }
      for (let dy = r; dy >= -r; dy--) {
        const x = X(at.tx - (r - Math.abs(dy)));
        ctx.lineTo(x, Y(at.ty + dy + 1));
        ctx.lineTo(x, Y(at.ty + dy));
      }
      ctx.closePath();
      ctx.stroke();
    });
    ctx.setLineDash([]);
    if (tag) this._drawPcTag(ctx, camera, preview);
  }

  /** The price tag of a PC preview: money, political capital and the lines under them. */
  private _drawPcTag(ctx: CanvasRenderingContext2D, camera: Camera, preview: PcPreview): void {
    if (preview.label || preview.money || preview.note) {
      const b = preview.building;
      const tiles = !b ? [] : b.kind === BUILDING_STATION_ELEVATED ? overheadPlatform(b.kind, b.rot ?? 0).map(([dx, dy]) => ({ tx: b.tx + dx, ty: b.ty + dy }))
        : isLargeBuilding(b.kind) ? shapeTiles(b.kind, b.tx, b.ty, b.rot ?? 0).map((t) => ({ tx: t.x, ty: t.y })) : [{ tx: b.tx, ty: b.ty }];
      this._drawPriceTag(ctx, camera, tiles, preview.at, preview.money ?? '', true, { text: preview.label, ok: preview.ok, note: preview.note, note2: preview.note2, warn: preview.warning, good: preview.good, upkeep: preview.upkeep });
    }
  }

  private _drawHover(ctx: CanvasRenderingContext2D, world: World, camera: Camera, ts: number, hoverTile: { tx: number; ty: number }, tool: string, refused = false, warn = false): void {
    const sx = camera.worldToScreenX(Projection.tileToWorldX(hoverTile.tx));
    const sy = camera.worldToScreenY(Projection.tileToWorldY(hoverTile.ty));
    
    const isRoadTool = ['road', 'avenue', 'highway'].includes(tool);
    const isBuildable = world.isBuildable(hoverTile.tx, hoverTile.ty, isRoadTool);
    
    // Red when nothing can go here, when the action would be refused for lack of political capital, or (any tool
    // that changes the land) on land the city has not bought.
    const looking = tool === 'none' || tool === 'inspect';
    const ok = isBuildable && !refused && (looking || !this._unowned(hoverTile.tx, hoverTile.ty));
    // Amber: allowed, but with a warning (a service building off the road network).
    ctx.strokeStyle = !ok ? '#f66' : warn ? '#ffd166' : '#fff';
    ctx.lineWidth = 2;
    // Looking at or bulldozing a building on several tiles: outline all of it, whichever tile is under the pointer.
    const i = world.grid.idx(hoverTile.tx, hoverTile.ty), kind = world.layers.building[i];
    const merged = world.layers.lot[i] !== 0 && (tool === 'inspect' || tool === 'bulldoze' || isZoneTool(tool));
    if (merged || ((tool === 'inspect' || tool === 'bulldoze') && kind !== BUILDING_NONE && isLargeBuilding(kind))) {
      const width = world.grid.width;
      // A merged 2×2 lot comes down (or is rezoned) as one building.
      const tiles = (merged ? world.lotTilesAt(i) : world.buildingTilesAt(hoverTile.tx, hoverTile.ty)).map(k => ({ x: k % width, y: Math.floor(k / width) }));
      const X = (tx: number) => Math.floor(camera.worldToScreenX(Projection.tileToWorldX(tx))), Y = (ty: number) => Math.floor(camera.worldToScreenY(Projection.tileToWorldY(ty)));
      if (refused || (!looking && tiles.some((p) => this._unowned(p.x, p.y)))) {
        ctx.fillStyle = 'rgba(224,112,112,0.3)';
        for (const p of tiles) ctx.fillRect(X(p.x), Y(p.y), X(p.x + 1) - X(p.x), Y(p.y + 1) - Y(p.y));
        if (!looking) ctx.strokeStyle = '#f66';
      }
      if (tool === 'inspect') ctx.strokeStyle = '#fff';
      this._strokeTileSet(ctx, tiles, X, Y);
      return;
    }
    // Placing a building on several tiles: outline where it would stand (anchor under the pointer), red if it cannot go there.
    const placing = buildingKindForPlacing(tool);
    // An elevated station: its three overhead platform tiles, the pointer on the middle one (any of them may be the problem).
    if (placing === BUILDING_STATION_ELEVATED) {
      const a = placementFor(world, placing, hoverTile.tx, hoverTile.ty), check = a.check;
      const X = (tx: number) => Math.floor(camera.worldToScreenX(Projection.tileToWorldX(tx))), Y = (ty: number) => Math.floor(camera.worldToScreenY(Projection.tileToWorldY(ty)));
      const tiles = overheadPlatform(placing, a.rot).map(([dx, dy]) => ({ x: a.tx + dx, y: a.ty + dy }));
      const can = check.ok && !refused && !tiles.some((p) => this._unowned(p.x, p.y));
      tiles.forEach(p => {
        if (!world.grid.inBounds(p.x, p.y)) return;
        const blocked = check.blocked.includes(world.grid.idx(p.x, p.y)) || this._unowned(p.x, p.y);
        ctx.fillStyle = blocked ? 'rgba(224,72,72,0.5)' : refused ? 'rgba(224,112,112,0.3)' : 'rgba(190,230,255,0.3)';
        ctx.fillRect(X(p.x), Y(p.y), X(p.x + 1) - X(p.x), Y(p.y + 1) - Y(p.y));
      });
      ctx.strokeStyle = !can ? '#f66' : warn ? '#ffd166' : '#fff';
      this._strokeTileSet(ctx, tiles, X, Y);
      return;
    }
    if (placing !== undefined && isLargeBuilding(placing)) {
      // The pointer holds the middle of the footprint; a seaport also turns to face open water (input/placement.ts).
      const a = placementFor(world, placing, hoverTile.tx, hoverTile.ty);
      const tiles = shapeTiles(placing, a.tx, a.ty, a.rot);
      const X = (tx: number) => Math.floor(camera.worldToScreenX(Projection.tileToWorldX(tx))), Y = (ty: number) => Math.floor(camera.worldToScreenY(Projection.tileToWorldY(ty)));
      const check = a.check;
      const can = check.ok && !refused && !tiles.some((p) => this._unowned(p.x, p.y));
      const docks = hasDocks(placing), roles = shapeRoles(placing);
      // A seaport: wash the open water near the pointer and light its shores; ponds stay dark.
      if (docks) this._drawShoreHint(ctx, world, hoverTile, X, Y, check.notOpenWater.length > 0, openWater(world));
      // A kind that must stand beside water (the pump): light up the shore near the pointer.
      if (placementRules(placing).needsWaterEdge) this._drawShoreHint(ctx, world, hoverTile, X, Y, check.noWater);
      // A ghost of the building where it would stand.
      const ghost = bigClaySprite(placing), box = shapeBox(placing, a.rot);
      // No art yet: the stand-in itself, faint, so the yard, quay and docks show where they would be.
      if (!ghost && docks && check.ok) { ctx.globalAlpha = 0.6; drawBigStandIn(ctx, placing, tiles, X, Y, 0); ctx.globalAlpha = 1; }
      // The airport: its own art, faint, planes parked.
      if (placing === BUILDING_AIRPORT && check.ok && airportArtReady()) {
        ctx.globalAlpha = 0.6;
        drawAirport(ctx, camera.worldToScreenX(Projection.tileToWorldX(a.tx)), camera.worldToScreenY(Projection.tileToWorldY(a.ty)), camera.zoom * TILE_SIZE, 0, false, 0, 'rgba(0,0,0,0)');
        ctx.globalAlpha = 1;
      }
      if (ghost && tiles.length === (box.maxX - box.minX + 1) ** 2) {
        ctx.globalAlpha = 0.55;
        drawClaySprite(ctx, ghost, X(a.tx + box.minX), Y(a.ty + box.minY), (box.maxX - box.minX + 1) * Math.ceil(ts));
        ctx.globalAlpha = 1;
      }
      // A farmstead: the dirt driveway it would lay to the street, under the ghost (sim/farmland.ts planFarmstead).
      if (placing === BUILDING_FARMSTEAD) {
        ctx.fillStyle = 'rgba(196,166,112,0.75)'; ctx.strokeStyle = 'rgba(255,240,200,0.9)'; ctx.lineWidth = 1.5; ctx.setLineDash([4, 3]);
        for (const i of planFarmstead(world, a.tx, a.ty).driveway) {
          const px = i % world.grid.width, py = Math.floor(i / world.grid.width), x0 = X(px), y0 = Y(py), w = X(px + 1) - x0, h = Y(py + 1) - y0;
          ctx.fillRect(x0 + w * 0.3, y0 + h * 0.3, w * 0.4, h * 0.4); ctx.strokeRect(x0 + w * 0.3 + 0.5, y0 + h * 0.3 + 0.5, w * 0.4 - 1, h * 0.4 - 1);
        }
        ctx.setLineDash([]);
      }
      // Each tile says whether it is the problem: water, a building, a road, or off the map.
      tiles.forEach((p, k) => {
        if (!world.grid.inBounds(p.x, p.y)) return;
        const i = world.grid.idx(p.x, p.y);
        // A dock on a pond is a problem tile too; a dock that fits shows blue-white, on the water.
        // A second airport: every tile is the problem (one per city).
        const blocked = check.blocked.includes(i) || check.notOpenWater.includes(i) || !!check.alreadyBuilt || this._unowned(p.x, p.y);
        ctx.fillStyle = blocked ? 'rgba(224,72,72,0.5)' : refused ? 'rgba(224,112,112,0.3)' : roles[k] === 'dock' ? 'rgba(190,230,255,0.32)' : 'rgba(255,255,255,0.16)';
        ctx.fillRect(X(p.x), Y(p.y), X(p.x + 1) - X(p.x), Y(p.y + 1) - Y(p.y));
      });
      // Its entrances (the airport's terminal frontage): the tiles just north of them, where a street must run.
      // Teal where a street or avenue is needed, green where one already is.
      const doors = tiles.filter((_, k) => roles[k] === 'frontage').map(p => ({ x: p.x, y: p.y - 1 })).filter(p => world.grid.inBounds(p.x, p.y));
      if (doors.length > 0) {
        for (const p of doors) {
          const rc = world.layers.roadClass[world.grid.idx(p.x, p.y)], ok = rc === ROAD_STREET || rc === ROAD_AVENUE;
          ctx.fillStyle = ok ? 'rgba(79,191,122,0.55)' : 'rgba(125,216,192,0.35)';
          ctx.fillRect(X(p.x), Y(p.y), X(p.x + 1) - X(p.x), Y(p.y + 1) - Y(p.y));
        }
        ctx.strokeStyle = '#7dd8c0'; ctx.lineWidth = 2; ctx.setLineDash([5, 4]); this._strokeTileSet(ctx, doors, X, Y); ctx.setLineDash([]);
        if (ts >= 10) {
          const mx = (X(doors[0].x) + X(doors[doors.length - 1].x + 1)) / 2, my = Y(doors[0].y) - 4;
          ctx.font = '600 12px -apple-system, BlinkMacSystemFont, "Segoe UI", ' + CJK_SANS; ctx.textAlign = 'center'; ctx.textBaseline = 'bottom';
          ctx.lineWidth = 3; ctx.strokeStyle = 'rgba(16,22,29,0.85)'; ctx.strokeText(tr('ui.airport.roadHere'), mx, my);
          ctx.fillStyle = '#7dd8c0'; ctx.fillText(tr('ui.airport.roadHere'), mx, my);
        }
      }
      ctx.strokeStyle = !can ? '#f66' : warn ? '#ffd166' : '#fff';
      this._strokeTileSet(ctx, tiles, X, Y);
      return;
    }
    if (refused) {
      ctx.fillStyle = 'rgba(224,112,112,0.3)';
      ctx.fillRect(Math.floor(sx) + 1, Math.floor(sy) + 1, Math.ceil(ts) - 1, Math.ceil(ts) - 1);
    }
    ctx.strokeRect(Math.floor(sx) + 1, Math.floor(sy) + 1, Math.ceil(ts) - 1, Math.ceil(ts) - 1);
  }

  /** Whether the chunk holding this tile was drawn large enough that its trees are clay sprites, not flat ones. */
  /**
   * Which merged lots the pointer is behind (as _drawMergedLot fades them); when that changes, the chunks those lots
   * reach check themselves, so the standing layer leaves the faded ones out (and puts them back).
   */
  private _updateFadedLots(world: World): void {
    const h = this._lotHover, now = new Set<number>();
    if (h && world.grid.inBounds(h.tx, h.ty)) {
      const W = world.grid.width, reach = Math.ceil(MAX_LOT_RISE) + 1;
      for (let y = h.ty + 1; y <= Math.min(world.grid.height - 1, h.ty + reach); y++) for (let x = Math.max(0, h.tx - 1); x <= h.tx; x++) {
        const la = world.lotAnchor(y * W + x);
        if (la < 0 || now.has(la)) continue;
        if (this._lotBehindPointer(world, la)) now.add(la);
      }
    }
    const old = this._fadedLots;
    if (now.size === old.size && [...now].every((a) => old.has(a))) return;
    const touch = (la: number): void => {
      const W = world.grid.width, ax = la % W, ay = (la - ax) / W, cols = world.grid.chunkCols;
      const cx0 = Math.max(0, Math.floor((ax - 1) / CHUNK_SIZE)), cx1 = Math.min(cols - 1, Math.floor((ax + 4) / CHUNK_SIZE));
      const cy0 = Math.max(0, Math.floor((ay - MAX_LOT_RISE - 1) / CHUNK_SIZE)), cy1 = Math.min(world.grid.chunkRows - 1, Math.floor((ay + 3) / CHUNK_SIZE));
      for (let cy = cy0; cy <= cy1; cy++) for (let cx = cx0; cx <= cx1; cx++) this.structures.markStale(cy * cols + cx);
    };
    for (const la of old) touch(la);
    for (const la of now) touch(la);
    old.clear();
    for (const la of now) old.add(la);
  }

  /** Whether anything of the standing layer is on the tiles at (tx−1..tx+1, ty): a tree or a lot. */
  private _standsAt(world: World, tx: number, ty: number): boolean {
    const W = world.grid.width, L = world.layers;
    for (let x = Math.max(0, tx - 1); x <= Math.min(W - 1, tx + 1); x++) {
      const i = ty * W + x;
      if (L.zone[i] !== ZONE_NONE || L.building[i] !== BUILDING_NONE || (L.vegetation[i] !== VEG_NONE && L.roadClass[i] === ROAD_NONE)) return true;
    }
    return false;
  }

  private _clayTreesAt(world: World, tx: number, ty: number): boolean {
    return this.chunks.tileSizeAt(world, tx, ty) >= CLAY_TREE_MIN_TILE;
  }

  /** True if the tile shows a wild tree (vegetation on otherwise untouched land). */
  private _hasTree(world: World, i: number): boolean {
    const L = world.layers;
    return L.vegetation[i] !== VEG_NONE && L.roadClass[i] === ROAD_NONE && L.building[i] === BUILDING_NONE && L.zone[i] === ZONE_NONE;
  }
}

/** Whether the cars on tile `i` answer to a crossing in use nearby. */
function carHold(p: Pavements, i: number, time: number): CarHold | null {
  for (const axis of [0, 1]) {
    const z = p.stops.get(i * 2 + axis);
    if (z) return { axis, at: (axis === 0 ? z.x : z.y) + 0.5, since: zebraTurn(z, time).since, window: z.window };
  }
  return null;
}

/**
 * Where ships lie at a seaport: one tile out beyond the middle of its docks,
 * along the quay, or (if that is not open water) where its route starts.
 */
function portBerth(world: World, anchor: number, route: readonly number[]): Berth {
  const { width, height } = world.grid, ax = anchor % width, ay = (anchor - ax) / width;
  const tiles = world.buildingTilesAt(ax, ay), roles = shapeRoles(world.layers.building[anchor]);
  const docks = tiles.filter((_, k) => roles[k] === 'dock'), yard = tiles.filter((_, k) => roles[k] !== 'dock');
  const w = (i: number) => ({ x: i % width, y: (i - (i % width)) / width });
  const start = w(route[0]);
  if (docks.length === 0 || yard.length === 0) return { x: start.x + 0.5, y: start.y + 0.5, qx: 1, qy: 0 };
  const mid = (pts: { x: number; y: number }[]) => ({ x: pts.reduce((s, p) => s + p.x, 0) / pts.length + 0.5, y: pts.reduce((s, p) => s + p.y, 0) / pts.length + 0.5 });
  const d = mid(docks.map(w)), yd = mid(yard.map(w));
  const ex = Math.sign(Math.round(d.x - yd.x)), ey = ex !== 0 ? 0 : Math.sign(d.y - yd.y);
  // Under the crane booms, where the trolleys lower the boxes: a tile beyond the docks' middle when they face
  // east or west (side-on cranes), further out when they face north or south (end-on cranes, longer booms).
  const out = ex !== 0 ? 1 : 1.4;
  const bx = d.x + ex * out, by = d.y + ey * out, tx = Math.floor(bx), ty = Math.floor(by);
  const ok = tx >= 0 && ty >= 0 && tx < width && ty < height && world.layers.terrain[ty * width + tx] === TERRAIN_WATER;
  return ok ? { x: bx, y: by, qx: ex !== 0 ? 0 : 1, qy: ex !== 0 ? 1 : 0 } : { x: start.x + 0.5, y: start.y + 0.5, qx: ex !== 0 ? 0 : 1, qy: ex !== 0 ? 1 : 0 };
}
