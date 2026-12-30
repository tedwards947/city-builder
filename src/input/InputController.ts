// Unified pointer input (mouse + touch).
//
//   View / Inspect tool      drag → pan camera
//   Road / zone / bulldoze   primary drag → paint along the path (one undo step
//                            per stroke); right/middle drag or two fingers → pan
//   Road tools, auto mode    tap → start; tap again → build an L-shaped road to
//                            that tile (one undo step, all or nothing);
//                            the rail tool the same, on a line that finds its
//                            own way (autoRail.ts);
//                            right-click or cancelAutoRoad() → abandon; drag → pan
//   Zone tools, fill mode    tap → zone the lots along that side of the road
//                            (one undo step, all or nothing); drag → pan
//   Landscape tools          primary drag → a round brush gathers tiles; on
//                            release one command plants trees or edits water
//                            (one undo step, all or nothing)
//   Building tools           tap → place one; drag → pan
//   Wheel / pinch            zoom
//
// Produces Commands via CommandHistory. Never mutates world directly.

import { landmarkToolKind } from '../sim/landmarks';
import { placeMarkerCommand, removeMarkerCommand } from '../commands/MarkerCommands';
import { BUILDING_LARGE_POWER_PLANT, BUILDING_LARGE_WATER_PLANT, BUILDING_LARGE_SEWAGE_PLANT, BUILDING_SEAPORT, BUILDING_AIRPORT, BUILDING_STATION, BUILDING_STATION_L, BUILDING_STATION_ELEVATED, BUILDING_RAMP_ELEVATED, BUILDING_RAMP_SUBWAY, BUILDING_SUBWAY_STATION, BUILDING_SUBWAY_CROSS, RAIL_GROUND, RAIL_ELEVATED, RAIL_SUBWAY, RAIL_SURFACE } from '../sim/constants';
import type { Camera } from '../render/Camera';
import type { World } from '../sim/World';
import type { Command, FailReason } from '../commands/Command';
import type { CommandHistory } from '../commands/CommandHistory';
import { BuildRoadCommand } from '../commands/BuildRoadCommand';
import { BuildTrackCommand, RemoveSubwayCommand } from '../commands/BuildTrackCommand';
import { PaintZoneCommand } from '../commands/PaintZoneCommand';
import { PlaceBuildingCommand } from '../commands/PlaceBuildingCommand';
import { placementAnchor, placementFor } from './placement';
import { BulldozeCommand } from '../commands/BulldozeCommand';
import { PlantTreesCommand, ClearTreesCommand } from '../commands/TreeCommands';
import { EditWaterCommand } from '../commands/EditWaterCommand';
import { brushTiles, landscapeBrush, speciesGroups, treeChoice } from './landscape';
import { PaintGroundCommand } from '../commands/PaintGroundCommand';
import { GROUND_GRASS, GROUND_SCRUB, GROUND_DESERT, type PaintGround } from '../sim/countryside';
import { BUILDING_SEWAGE_WORKS, BUILDING_WATERWORKS, BUILDING_FIRE_HQ, BUILDING_POLICE_HQ, BUILDING_GENERAL_HOSPITAL, BUILDING_NUCLEAR_PLANT, BUILDING_UNIVERSITY } from '../sim/constants';
import { BUILDING_FARMSTEAD, BUILDING_MID_PARK, BUILDING_BIG_PARK, BUILDING_BEACH_PARK, BUILDING_LIDO, BUILDING_PLAZA, BUILDING_MUSEUM, BUILDING_DRIVE_IN, BUILDING_STADIUM, BUILDING_FAIRGROUND, BUILDING_AQUATICS, BUILDING_ARENA, BUILDING_VILLAGE, BUILDING_GAMES_MONUMENT } from '../sim/constants';
import { ZONE_R, ZONE_C, ZONE_I, ROAD_NONE, VEG_NONE, BUILDING_NONE, ROAD_STREET, ROAD_AVENUE, ROAD_HIGHWAY, BUILDING_POWER_PLANT, BUILDING_WATER_TOWER, BUILDING_SEWAGE_PLANT, BUILDING_POLICE, BUILDING_FIRE, BUILDING_SCHOOL, BUILDING_HOSPITAL, BUILDING_PARK } from '../sim/constants';
import { tilesBetween, dominantAxis, axisLockedLine } from './dragPath';
import { connectionOn, reservedAgainst } from '../sim/connections';
import type { Axis, TilePos } from './dragPath';
import { wheelZoomFactor } from './wheelZoom';
import { autoRoadPath } from './autoRoad';
import { autoRailPath } from './autoRail';
import { planZoneFill } from './zoneFill';
import type { ZoneMode } from './zoneFill';
import { BUILDING_FREEWAY_RAMP, BUILDING_FREEWAY_END, BUILDING_FREEWAY_CLOVERLEAF } from '../sim/constants';
import { BuildFreewayCommand } from '../commands/BuildFreewayCommand';
import { planFreeway } from './freewayPlan';

/** How the road tools lay roads: by dragging, or click a start then click an end. */
export type RoadMode = 'manual' | 'auto';

export type Tool = 'none' | 'inspect' | 'road' | 'avenue' | 'highway' | 'zoneR' | 'zoneC' | 'zoneI' | 'power' | 'water' | 'sewage' | 'largePower' | 'largeWater' | 'largeSewage' | 'seaport' | 'airport' | 'rail' | 'railElevated' | 'railSubway' | 'station' | 'stationL' | 'stationElevated' | 'rampElevated' | 'rampSubway' | 'subwayStation' | 'subwayCross' | 'police' | 'fire' | 'school' | 'hospital' | 'park' | 'midPark' | 'bigPark' | 'beachPark' | 'lido' | 'plaza' | 'museum' | 'driveIn' | 'stadium' | 'fairground' | 'aquatics' | 'arena' | 'village' | 'gamesMonument' | 'sewageWorks' | 'waterworks' | 'fireHq' | 'policeHq' | 'generalHospital' | 'nuclearPlant' | 'university' | 'bulldoze' | 'trees' | 'addWater' | 'removeWater' | 'focus' | 'freeway' | 'freewayRamp' | 'freewayEnd' | 'freewayCloverleaf' | 'farmstead' | 'groundGrass' | 'groundScrub' | 'groundDesert' | `landmark${number}`;   // a landmark's tool (sim/landmarks.ts landmarkTool): picked in the Landmarks panel, not on the toolbar

const ROAD_TOOL_CLASS: Partial<Record<Tool, number>> = {
  // The tool lays the highway class specifically.
  road: ROAD_STREET, avenue: ROAD_AVENUE, highway: ROAD_HIGHWAY,
};
const ZONE_TOOL_ZONE: Partial<Record<Tool, number>> = {
  zoneR: ZONE_R, zoneC: ZONE_C, zoneI: ZONE_I,
};
const BUILDING_TOOL_KIND: Partial<Record<Tool, number>> = {
  sewageWorks: BUILDING_SEWAGE_WORKS, waterworks: BUILDING_WATERWORKS, fireHq: BUILDING_FIRE_HQ, policeHq: BUILDING_POLICE_HQ, generalHospital: BUILDING_GENERAL_HOSPITAL, nuclearPlant: BUILDING_NUCLEAR_PLANT, university: BUILDING_UNIVERSITY,
  midPark: BUILDING_MID_PARK, bigPark: BUILDING_BIG_PARK, beachPark: BUILDING_BEACH_PARK, lido: BUILDING_LIDO, plaza: BUILDING_PLAZA, museum: BUILDING_MUSEUM, driveIn: BUILDING_DRIVE_IN, stadium: BUILDING_STADIUM, fairground: BUILDING_FAIRGROUND, aquatics: BUILDING_AQUATICS, arena: BUILDING_ARENA, village: BUILDING_VILLAGE, gamesMonument: BUILDING_GAMES_MONUMENT,
  power: BUILDING_POWER_PLANT, water: BUILDING_WATER_TOWER, sewage: BUILDING_SEWAGE_PLANT,
  largePower: BUILDING_LARGE_POWER_PLANT, largeWater: BUILDING_LARGE_WATER_PLANT, largeSewage: BUILDING_LARGE_SEWAGE_PLANT, seaport: BUILDING_SEAPORT, airport: BUILDING_AIRPORT,
  station: BUILDING_STATION, stationL: BUILDING_STATION_L, stationElevated: BUILDING_STATION_ELEVATED,
  rampElevated: BUILDING_RAMP_ELEVATED, rampSubway: BUILDING_RAMP_SUBWAY, subwayStation: BUILDING_SUBWAY_STATION, subwayCross: BUILDING_SUBWAY_CROSS,
  freewayRamp: BUILDING_FREEWAY_RAMP, freewayEnd: BUILDING_FREEWAY_END, freewayCloverleaf: BUILDING_FREEWAY_CLOVERLEAF,
  police: BUILDING_POLICE, fire: BUILDING_FIRE, school: BUILDING_SCHOOL,
  hospital: BUILDING_HOSPITAL, park: BUILDING_PARK,
  farmstead: BUILDING_FARMSTEAD,   // sim/farmland.ts
};

export { placementAnchor } from './placement';

/** The building a tool places, or undefined if it places none. */
export function buildingKindForPlacing(tool: string): number | undefined {
  return BUILDING_TOOL_KIND[tool as Tool] ?? landmarkToolKind(tool);
}

/** The road class a tool builds, or undefined if it is not a road tool. */
export function roadClassForTool(tool: Tool): number | undefined {
  return ROAD_TOOL_CLASS[tool];
}

/** The zone a tool paints, or undefined if it is not a zone tool. */
export function zoneForTool(tool: Tool): number | undefined {
  return ZONE_TOOL_ZONE[tool];
}

/** The Landscape tools: a brush that gathers a stroke and applies it on release. */
export function isLandscapeTool(tool: Tool): boolean {
  return tool === 'trees' || tool === 'addWater' || tool === 'removeWater' || groundForTool(tool) !== undefined;
}

/** The ground a Ground brush tool paints (sim/countryside.ts), or undefined for any other tool. */
export function groundForTool(tool: Tool): PaintGround | undefined {
  return tool === 'groundGrass' ? GROUND_GRASS : tool === 'groundScrub' ? GROUND_SCRUB : tool === 'groundDesert' ? GROUND_DESERT : undefined;
}

const TRACK_TOOL_LEVEL: Partial<Record<Tool, number>> = { rail: RAIL_GROUND, railElevated: RAIL_ELEVATED, railSubway: RAIL_SUBWAY };

/** The rail level a track tool lays (a RAIL_ bit), or undefined for any other tool. */
export function trackLevelForTool(tool: Tool): number | undefined {
  return TRACK_TOOL_LEVEL[tool];
}

/** Tools that paint along a drag instead of panning. */
export function isPaintTool(tool: Tool): boolean {
  return tool in ROAD_TOOL_CLASS || tool in TRACK_TOOL_LEVEL || tool in ZONE_TOOL_ZONE || tool === 'bulldoze' || isLandscapeTool(tool) || tool === 'freeway';
}

/**
 * Lay the freeway the tool's plan gives for a drag from `start` to `end`
 * (input/freewayPlan.ts), as one undo step, or none of it. Returns null when
 * it was laid; else why not: a FailReason worth telling the player (funds,
 * locked), or 'plan' when the plan itself cannot be laid (the preview says why).
 */
export function buildFreeway(world: World, history: CommandHistory, start: TilePos, end: TilePos, axis: Axis | null, trail: readonly TilePos[] | null = null): FailReason | 'plan' | null {
  const plan = planFreeway(world, start, end, axis, false, trail);
  if (!plan.ok) return 'plan';
  history.beginBatch();
  for (const u of plan.units) {
    const cmd = new BuildFreewayCommand(u.tx, u.ty, u.shape, u.links, u.tryLinks);
    if (!history.run(cmd)) { history.cancelBatch(); return cmd.failReason ?? 'plan'; }
  }
  history.endBatch();
  return null;
}

/**
 * Build the Command a tool issues for one tile, or null if the tool issues
 * none. In the underground view (`underground`) the bulldozer takes out
 * subway track and leaves the surface alone.
 */
export function commandForTool(tool: Tool, tx: number, ty: number, world?: World, underground = false, markerZoom?: number): Command | null {
  // Markers (sim/markers.ts) can be edited only with ?debug=true, which is when `markerZoom` is given:
  // the Focus tool puts one down or takes it up, and the bulldozer takes one up before it touches the tile.
  if (markerZoom !== undefined && world && world.grid.inBounds(tx, ty) && (tool === 'focus' || tool === 'bulldoze')) {
    const remove = removeMarkerCommand(world, tx, ty);
    if (remove) return remove;
    if (tool === 'focus') return placeMarkerCommand(world, { x: tx, y: ty, kind: 'focus', zoom: markerZoom });
  }
  const roadClass = ROAD_TOOL_CLASS[tool];
  if (roadClass !== undefined) return new BuildRoadCommand(tx, ty, roadClass);
  const level = TRACK_TOOL_LEVEL[tool];
  if (level !== undefined) return new BuildTrackCommand(tx, ty, level);
  const zone = ZONE_TOOL_ZONE[tool];
  if (zone !== undefined) return new PaintZoneCommand(tx, ty, zone);
  const kind = buildingKindForPlacing(tool);   // a landmark's tool too
  if (kind !== undefined) {
    // With the world to hand, a kind that turns (the seaport) goes the way the preview shows it.
    if (world) { const p = placementFor(world, kind, tx, ty); return new PlaceBuildingCommand(p.tx, p.ty, kind, p.rot); }
    const a = placementAnchor(kind, tx, ty); return new PlaceBuildingCommand(a.tx, a.ty, kind);
  }
  if (tool === 'bulldoze') {
    if (underground) return new RemoveSubwayCommand(tx, ty);
    // The bulldozer also clears trees (owner, landscaping mocks: no separate eraser).
    if (world && world.grid.inBounds(tx, ty)) {
      const i = world.grid.idx(tx, ty), L = world.layers;
      if (L.vegetation[i] !== VEG_NONE && L.building[i] === BUILDING_NONE && L.roadClass[i] === ROAD_NONE && (L.rail[i] & RAIL_SURFACE) === 0) return new ClearTreesCommand([i]);
    }
    return new BulldozeCommand(tx, ty);
  }
  return null;
}

// What the current single-pointer gesture is doing.
//   tap   — may become a tap (apply tool on release) or turn into a pan
//   pan   — panning only; never applies a tool
//   paint — drag-painting a stroke
//   undecided — (touch, with a plan waiting for ✓) a finger down that is not yet a drag, a tap or half of a two-finger pan
type Gesture = 'tap' | 'pan' | 'paint' | 'undecided' | 'grab';

/**
 * Something on the map the pointer picked up (the marathon's finish arch): it follows the pointer's tile, and is put
 * down where the pointer lifts. Cancelled (put back) by a second finger or a cancelled pointer.
 */
export interface MapGrab { move(tile: TilePos): void; drop(tile: TilePos): void; cancel(): void }

interface Stroke {
  tool: Tool;
  history: CommandHistory;
  world: World;
  start: TilePos;
  last: TilePos;
  axis: Axis | null;        // roads only: locked once the pointer leaves the start tile
  visited: Set<number>;     // tile indices already handled in this stroke
  saidReserved?: boolean;   // the stroke has told the player a connection tile is kept for another kind
  brushed: number[] | null; // landscape tools: the tiles gathered so far, in order (applied on release)
  planned: boolean;         // the freeway tool: nothing is laid while dragging; the whole plan is laid on release
  trail: TilePos[];         // the freeway tool: the tiles the pointer has been on, in order (the plan's jog follows it)
  released: boolean;        // touch: the finger is up and the stroke waits for ✓ (confirmAim) or ✗ (cancelAim)
  // The bulldozer: homes this stroke has left without a road, their residents, and the PC the stroke has cost so far.
  roadLost: { tiles: { tx: number; ty: number; residents: number }[]; pc: number; reward: number };
}

export class InputController {
  private readonly canvas: HTMLCanvasElement;
  private readonly camera: Camera;
  private readonly getWorld: () => World;
  private readonly getHistory: () => CommandHistory;
  private readonly getTool: () => Tool;
  private readonly onHover: (tile: { tx: number; ty: number }) => void;
  private readonly onRejected: ((reason: FailReason, at?: { tx: number; ty: number }) => void) | undefined;
  private readonly getRoadMode: () => RoadMode;
  private readonly getZoneMode: () => ZoneMode;

  private readonly pointers = new Map<number, { sx: number; sy: number }>();
  /**
   * Which of `pointers` are fingers, and when each was last heard from (a counter, not a clock). A finger whose "up"
   * never arrives would stay in `pointers` for good, and every later finger would count as the second of a pinch: the
   * map stuck in zoom, nothing placeable (owner, 2026-12-07). See `_dropStaleTouches`.
   */
  private readonly touchSeen = new Map<number, number>();
  private touchClock = 0;
  private lastSingle: { sx: number; sy: number } | null = null;
  private lastPinchDist = 0;
  private lastPinchMid: { sx: number; sy: number } | null = null;
  private isDragging = false;
  private downPos: { sx: number; sy: number } | null = null;
  private readonly dragThreshold = 6;
  private gesture: Gesture = 'tap';
  private stroke: Stroke | null = null;
  private downButton = 0;
  /** The underground view is on (set by main): the bulldozer then works on subway track. */
  underground = false;
  /** Set by main with ?debug=true only: markers can then be edited, and this gives the zoom a new focus marker records. */
  markerZoom: (() => number) | null = null;
  /** This gesture began with a finger (a mouse and a pen are unchanged). */
  private touchGesture = false;
  /** Touch: the painting finger has moved past the drag threshold. Until it has, it is a tap on its first tile (a finger wobbles). */
  private paintMoved = false;
  /**
   * Touches down on the page but not on the map (a finger on ✓, ✗, a pane or the toolbar), set by main. A finger on the map
   * while one of those is down is half of a two-finger gesture, not a one-finger drag (it must not paint or drop a waiting plan).
   */
  outsideTouches: () => number = () => 0;
  /**
   * Set by main: a one-pointer press at this screen point picks up something on the map (the marathon's finish arch,
   * while it may move) instead of using the tool or panning; null for nothing there.
   */
  grab: ((sx: number, sy: number, touch: boolean) => MapGrab | null) | null = null;
  /**
   * Set by main: a tap on the map (not a drag, which pans) goes here first; true when it was used (the marathon's
   * route drawing: a point on a road), and the tool then does nothing.
   */
  tapHook: ((tile: TilePos) => boolean) | null = null;
  private held: MapGrab | null = null;
  /** Touch: a tap with a building (or fill, or an auto road's end) tool aims here and waits for ✓; nothing is placed yet. */
  private aimTap: { tool: Tool; world: World; tile: TilePos } | null = null;
  // Auto road mode: the start tile, once clicked, until the road is built or abandoned.
  private autoStart: { tool: Tool; world: World; tile: TilePos; trail: TilePos[] } | null = null;

  constructor(
    canvas: HTMLCanvasElement,
    camera: Camera,
    getWorld: () => World,
    getHistory: () => CommandHistory,
    getTool: () => Tool,
    onHover: (tile: { tx: number; ty: number }) => void,
    onRejected?: (reason: FailReason, at?: { tx: number; ty: number }) => void,
    getRoadMode: () => RoadMode = () => 'manual',
    getZoneMode: () => ZoneMode = () => 'drag',
  ) {
    this.canvas = canvas;
    this.camera = camera;
    this.getWorld = getWorld;
    this.getHistory = getHistory;
    this.getTool = getTool;
    // The freeway in Auto mode: the tiles the pointer passes between the two clicks are its trail (freewayPlan.ts).
    this.onHover = (tile) => {
      const a = this.autoStart;
      if (a && a.tool === 'freeway' && a.trail.length < 4096) {
        const last = a.trail[a.trail.length - 1];
        if (last.tx !== tile.tx || last.ty !== tile.ty) for (const t of tilesBetween(last, tile).slice(1)) a.trail.push(t);
      }
      onHover(tile);
    };
    this.onRejected = onRejected;
    this.getRoadMode = getRoadMode;
    this.getZoneMode = getZoneMode;
    canvas.addEventListener('pointerdown',   this._down.bind(this));
    canvas.addEventListener('pointermove',   this._move.bind(this));
    canvas.addEventListener('pointerup',     this._up.bind(this));
    canvas.addEventListener('pointercancel', this._cancel.bind(this));
    // Capture lost without an up (the element hidden, the browser took the touch): the pointer is gone all the same.
    canvas.addEventListener('lostpointercapture', (e: Event) => { if (this.pointers.has((e as PointerEvent).pointerId)) this._cancel(e as PointerEvent); });
    // The browser's own list of fingers down: anything tracked beyond it is stale (a lost up).
    const reconcile = (e: Event) => this.reconcileTouches((e as TouchEvent).touches?.length ?? 0);
    canvas.addEventListener('touchstart', reconcile, { passive: true });
    canvas.addEventListener('touchend', reconcile, { passive: true });
    canvas.addEventListener('wheel',         this._wheel.bind(this), { passive: false });
    // Right-drag pans, so the browser context menu must not open.
    canvas.addEventListener('contextmenu',   (e) => e.preventDefault());
  }

  private _getLocal(e: PointerEvent): { sx: number; sy: number } {
    const rect = this.canvas.getBoundingClientRect();
    return { sx: e.clientX - rect.left, sy: e.clientY - rect.top };
  }

  private _down(e: PointerEvent): void {
    e.preventDefault();
    // The browser's primary touch is the first finger of a gesture: no other finger is down, so any still listed are stale.
    if (e.pointerType === 'touch' && e.isPrimary === true) this._dropStaleTouches(0);
    this.canvas.setPointerCapture(e.pointerId);
    const p = this._getLocal(e);
    this.pointers.set(e.pointerId, p);
    if (e.pointerType === 'touch') this.touchSeen.set(e.pointerId, ++this.touchClock);
    if (this.pointers.size === 1) {
      // A finger has no hover: without this a clean tap left Inspect (and the placement preview) on whatever
      // tile the last drag ended on (docs/MOBILE_AUDIT.md).
      this.onHover(this.camera.screenToTile(p.sx, p.sy));
      this.lastSingle = p;
      this.downPos = p;
      this.isDragging = false;
      const tool = this.getTool();
      // Mouse: only the primary button uses the tool; middle/right always pan.
      // Touch and pen report button 0.
      const primary = e.button === 0;
      this.downButton = e.button;
      this.touchGesture = e.pointerType === 'touch';
      this.paintMoved = false;
      const grabbed = primary && !(this.touchGesture && this.outsideTouches() > 0) ? this.grab?.(p.sx, p.sy, this.touchGesture) ?? null : null;
      if (!primary) {
        this.gesture = 'pan';
      } else if (this.touchGesture && this.outsideTouches() > 0) {
        this.gesture = 'pan';       // the other finger of this gesture is on the page's controls: pan only
      } else if (grabbed) {
        this.gesture = 'grab';      // picked up: it follows the pointer, the map stays put
        this.held = grabbed;
      } else if (this.touchGesture && this.stroke?.released && isPaintTool(tool) && !this._autoRoadTool(tool) && !this._zoneFillTool(tool)) {
        // A plan is waiting for ✓: this finger may be a new plan, a re-aim (a tap) or half of a two-finger pan (which leaves the plan be).
        this.gesture = 'undecided';
      } else if (this._autoRoadTool(tool) || this._zoneFillTool(tool)) {
        this.gesture = 'tap';       // a click acts (road start / end, zone fill); a drag pans
      } else if (isPaintTool(tool)) {
        this.gesture = 'paint';
        this._beginStroke(tool, this.camera.screenToTile(p.sx, p.sy));
      } else {
        this.gesture = 'tap';
      }
    } else if (this.pointers.size === 2) {
      // A second finger turns the gesture into pan/zoom. If the first finger
      // had started a paint stroke, revert it — it was not meant as paint.
      // (A stroke already released and waiting for ✓ is not that finger's: it stays.)
      if (!this.stroke?.released) this._abortStroke();
      this._dropGrab(null);           // two fingers: the thing picked up goes back, and the gesture pans
      this.gesture = 'pan';
      const pts = [...this.pointers.values()];
      this.lastPinchDist = Math.hypot(pts[0].sx - pts[1].sx, pts[0].sy - pts[1].sy);
      this.lastPinchMid = { sx: (pts[0].sx + pts[1].sx) / 2, sy: (pts[0].sy + pts[1].sy) / 2 };
    }
  }

  private _move(e: PointerEvent): void {
    const p = this._getLocal(e);
    if (!this.pointers.has(e.pointerId)) {
      this.onHover(this.camera.screenToTile(p.sx, p.sy));
      return;
    }
    this.pointers.set(e.pointerId, p);
    if (this.touchSeen.has(e.pointerId)) this.touchSeen.set(e.pointerId, ++this.touchClock);
    if (this.pointers.size === 1 && this.lastSingle) {
      const tile = this.camera.screenToTile(p.sx, p.sy);
      if (this.gesture === 'grab') {
        this.held?.move(tile);
      } else if (this.gesture === 'paint') {
        // A finger that has not moved past the threshold is still a tap: one tile, however small the tiles are drawn.
        if (!this.paintMoved && this.touchGesture && this.downPos && Math.hypot(p.sx - this.downPos.sx, p.sy - this.downPos.sy) <= this.dragThreshold) { /* wobble */ }
        else { this.paintMoved = true; this._extendStroke(tile); }
      } else if (this.gesture === 'undecided') {
        // A drag with a plan waiting: it is a new plan, from where the finger went down.
        if (this.downPos && Math.hypot(p.sx - this.downPos.sx, p.sy - this.downPos.sy) > this.dragThreshold) {
          this._abortStroke();
          this.gesture = 'paint';
          this.paintMoved = true;
          this._beginStroke(this.getTool(), this.camera.screenToTile(this.downPos.sx, this.downPos.sy));
          this._extendStroke(tile);
        }
      } else {
        const dx = p.sx - this.lastSingle.sx;
        const dy = p.sy - this.lastSingle.sy;
        if (!this.isDragging && this.downPos) {
          if (Math.hypot(p.sx - this.downPos.sx, p.sy - this.downPos.sy) > this.dragThreshold) {
            this.isDragging = true;
          }
        }
        if (this.isDragging) this.camera.panBy(dx, dy);
      }
      this.lastSingle = p;
      this.onHover(tile);
    } else if (this.pointers.size === 2) {
      const pts = [...this.pointers.values()];
      const dist = Math.hypot(pts[0].sx - pts[1].sx, pts[0].sy - pts[1].sy);
      const midX = (pts[0].sx + pts[1].sx) / 2;
      const midY = (pts[0].sy + pts[1].sy) / 2;
      // Two-finger drag pans (so panning works while a paint tool is active)…
      if (this.lastPinchMid) {
        this.camera.panBy(midX - this.lastPinchMid.sx, midY - this.lastPinchMid.sy);
      }
      // …and pinch zooms about the midpoint.
      if (this.lastPinchDist > 0) {
        this.camera.zoomAt(midX, midY, dist / this.lastPinchDist);
      }
      this.lastPinchDist = dist;
      this.lastPinchMid = { sx: midX, sy: midY };
    }
  }

  private _up(e: PointerEvent): void {
    const p = this.pointers.get(e.pointerId);
    this.pointers.delete(e.pointerId);
    this.touchSeen.delete(e.pointerId);
    if (this.pointers.size === 0 && p) {
      if (this.gesture === 'grab') {
        this._dropGrab(this.camera.screenToTile(p.sx, p.sy));
      } else if (this.gesture === 'paint') {
        if (this.paintMoved || !this.touchGesture) this._extendStroke(this.camera.screenToTile(p.sx, p.sy));
        if (this.touchGesture) this._releaseStroke(); else this._endStroke();
      } else if (this.gesture === 'undecided') {
        // A tap with a plan waiting: aim again, with a new one-tile plan here (where the finger went down: it wobbles on the way up).
        const at = this.downPos ?? p, tile = this.camera.screenToTile(at.sx, at.sy);
        this._abortStroke();
        if (this.getWorld().grid.inBounds(tile.tx, tile.ty)) {
          this._beginStroke(this.getTool(), tile);
          this._releaseStroke();
        }
      } else if (this.gesture === 'tap' && !this.isDragging) {
        const at = this.touchGesture && this.downPos ? this.downPos : p, tile = this.camera.screenToTile(at.sx, at.sy);
        if (this.getWorld().grid.inBounds(tile.tx, tile.ty)) {
          if (this.tapHook?.(tile)) { /* used: the tool does nothing */ }
          else if (this.touchGesture && this._needsConfirm(this.getTool())) this.aimTap = { tool: this.getTool(), world: this.getWorld(), tile };
          else this._tapAction(tile);
        }
      } else if (this.gesture === 'pan' && !this.isDragging && this.downButton === 2) {
        // A right-click (not a right-drag, which pans) abandons a started road.
        this.cancelAutoRoad();
      }
    }
    this._afterRelease();
  }

  private _cancel(e: PointerEvent): void {
    // Browser took the gesture away (e.g. system swipe): keep what was painted
    // as a normal undo step, but never apply a tap.
    this.pointers.delete(e.pointerId);
    this.touchSeen.delete(e.pointerId);
    if (this.pointers.size === 0 && !this.stroke?.released) { if (this.touchGesture) this._releaseStroke(); else this._endStroke(); }
    this._afterRelease();
  }

  /**
   * The browser says `down` fingers are on the screen (TouchEvent.touches, which counts fingers on the page's controls
   * too, so it is never fewer than are really on the map): fingers tracked beyond that lost their "up", so the ones
   * heard from longest ago are dropped. Called on every touchstart and touchend on the map.
   */
  reconcileTouches(down: number): void {
    if (this.touchSeen.size > down) this._dropStaleTouches(down);
  }

  /** Every finger dropped, as if its touch was cancelled (the window lost focus, the page was hidden). */
  resetTouches(): void { this._dropStaleTouches(0); }

  /** Drop tracked fingers, oldest heard from first, until `keep` are left; then settle as after a cancel. */
  private _dropStaleTouches(keep: number): void {
    if (this.touchSeen.size <= keep) return;
    const oldest = [...this.touchSeen.entries()].sort((a, b) => a[1] - b[1]);
    for (const [id] of oldest.slice(0, this.touchSeen.size - keep)) { this.pointers.delete(id); this.touchSeen.delete(id); }
    // As a cancel does: a stroke still painting is kept as its own undo step and waits for ✓; nothing is tapped.
    if (this.pointers.size === 0 && this.stroke && !this.stroke.released) { if (this.touchGesture) this._releaseStroke(); else this._endStroke(); }
    this._afterRelease();
  }

  /** Put down what the pointer holds: at `tile`, or back where it was (null). */
  private _dropGrab(tile: TilePos | null): void {
    const g = this.held;
    this.held = null;
    if (!g) return;
    if (tile) g.drop(tile); else g.cancel();
  }

  private _afterRelease(): void {
    if (this.pointers.size === 0) this._dropGrab(null);   // a cancelled or lost pointer: put back
    if (this.pointers.size < 2) {
      this.lastPinchDist = 0;
      this.lastPinchMid = null;
    }
    if (this.pointers.size === 0) {
      this.lastSingle = null;
      this.isDragging = false;
      this.downPos = null;
      this.gesture = 'tap';
    } else if (this.pointers.size === 1) {
      // One finger left after a two-finger gesture: keep panning with it,
      // and make sure lifting it does not count as a tap.
      this.lastSingle = [...this.pointers.values()][0];
      this.gesture = 'pan';
      this.isDragging = true;
    }
  }

  private _wheel(e: WheelEvent): void {
    e.preventDefault();
    const rect = this.canvas.getBoundingClientRect();
    const sx = e.clientX - rect.left;
    const sy = e.clientY - rect.top;
    this.camera.zoomAt(sx, sy, wheelZoomFactor(e.deltaY, e.deltaMode, e.ctrlKey));
  }

  // ── Touch: aim, then confirm ────────────────────────────────────────────────
  // A finger cannot hover, so on touch nothing is built by the tap or drag itself: a tap with a building tool aims
  // (the ghost and price show at the tile, as a mouse hover gives them), and a drag shows its plan. A ✓ (src/ui/AimConfirm.ts)
  // places or lays it; a ✗, or aiming again, drops it. A mouse and a pen are unchanged.

  /** A tap with `tool` builds something at the tapped tile (so it aims first on touch). An auto road's first tap only marks its start. */
  private _needsConfirm(tool: Tool): boolean {
    if (this._autoRoadTool(tool)) return this.autoRoadStart !== null;
    return buildingKindForPlacing(tool) !== undefined || this._zoneFillTool(tool);
  }

  private _tapAction(tile: TilePos): void {
    if (this._autoRoadTool(this.getTool())) this._autoRoadClick(tile);
    else if (this._zoneFillTool(this.getTool())) this._zoneFillClick(tile);
    else this._applyTool(tile.tx, tile.ty);
  }

  /**
   * A second touch landed somewhere that is not the map while a finger is on it: that finger is half of a two-finger
   * gesture, so a stroke it was painting is taken back, and it pans from here on. (A plan already waiting stays.)
   */
  touchElsewhere(): void {
    if (this.pointers.size === 0) return;
    if (!this.stroke?.released) this._abortStroke();
    this.gesture = 'pan';
    this.isDragging = true;
  }

  /** Touch: the finger is up. Keep the stroke (and its open undo step) for ✓ or ✗. */
  private _releaseStroke(): void {
    const s = this.stroke;
    if (s) s.released = true;
  }

  /** What is waiting for ✓ or ✗: the tile it is aimed at, or the end of the dragged plan. Null if nothing, or if the tool or world has changed since. */
  get aim(): { tool: Tool; tile: TilePos; from: TilePos; kind: 'tap' | 'stroke' } | null {
    const a = this.aimTap, s = this.stroke;
    if (a && (a.tool !== this.getTool() || a.world !== this.getWorld())) { this.aimTap = null; return null; }
    if (a) return { tool: a.tool, tile: a.tile, from: a.tile, kind: 'tap' };
    if (s?.released) {
      if (s.tool !== this.getTool() || s.world !== this.getWorld()) { this.cancelAim(); return null; }
      return { tool: s.tool, tile: s.last, from: s.start, kind: 'stroke' };
    }
    return null;
  }

  /**
   * The bulldozer's stroke, painting or waiting for ✓, has taken some homes' last road: those homes, their residents,
   * the PC the stroke has cost, and where the stroke is now. The roads are already gone, so no hover quote can say it.
   */
  get strokeRoadLost(): { tiles: readonly TilePos[]; residents: number; pc: number; reward: number; at: TilePos } | null {
    const s = this.stroke;
    // A new game or a load while the pointer is held swaps the world: the old city's homes are not this one's.
    if (!s || s.world !== this.getWorld() || s.roadLost.tiles.length === 0) return null;
    // A home the same stroke went on to bulldoze is gone, not cut off (its displacement is in the PC total already).
    const L = s.world.layers, seen = new Set<number>(), tiles: TilePos[] = [];
    let residents = 0;
    for (const h of s.roadLost.tiles) {
      const i = s.world.grid.idx(h.tx, h.ty);
      if (seen.has(i) || L.zone[i] !== ZONE_R || L.devLevel[i] === 0) continue;
      seen.add(i); tiles.push({ tx: h.tx, ty: h.ty }); residents += h.residents;
    }
    return tiles.length > 0 ? { tiles, residents, pc: s.roadLost.pc, reward: s.roadLost.reward, at: s.last } : null;
  }

  /**
   * A stroke is being painted or waits for ✓: its tiles are in the city but may yet be taken back, so whatever
   * judges what has been built (the tutorial) should wait.
   */
  get strokeOpen(): boolean { return this.stroke !== null; }

  /** ✓: place what was aimed at, or lay the dragged plan (one undo step, as a mouse's would be). */
  confirmAim(): void {
    const a = this.aim;
    if (!a) return;
    if (a.kind === 'tap') { this.aimTap = null; this._tapAction(a.tile); }
    else this._endStroke();
  }

  /** ✗ (or the tool changed, or Undo): drop the aim, and take back a dragged plan. Returns whether there was one. */
  cancelAim(): boolean {
    const had = this.aimTap !== null || this.stroke?.released === true;
    this.aimTap = null;
    if (this.stroke?.released) this._abortStroke();
    return had;
  }

  // ── Auto road mode ──────────────────────────────────────────────────────────

  private _autoRoadTool(tool: Tool): boolean {
    return (tool in ROAD_TOOL_CLASS || tool in TRACK_TOOL_LEVEL || tool === 'freeway') && this.getRoadMode() === 'auto';
  }

  /**
   * The start of the road being laid in auto mode, or null. A start made with
   * another tool, another mode or another world no longer counts.
   */
  get autoRoadStart(): TilePos | null {
    const a = this.autoStart;
    if (!a) return null;
    if (a.tool !== this.getTool() || a.world !== this.getWorld() || !this._autoRoadTool(a.tool)) {
      this.autoStart = null;
      return null;
    }
    return a.tile;
  }

  /** The freeway being laid in auto mode: the tiles the pointer has passed since its start, in order. Null otherwise. */
  get autoRoadTrail(): readonly TilePos[] | null {
    return this.autoRoadStart && this.autoStart ? this.autoStart.trail : null;
  }

  /** Abandon the road being laid in auto mode, if any. Returns whether there was one. */
  cancelAutoRoad(): boolean {
    const had = this.autoRoadStart !== null;
    this.autoStart = null;
    return had;
  }

  private _autoRoadClick(tile: TilePos): void {
    const start = this.autoRoadStart;
    const tool = this.getTool();
    if (!start) {
      this.autoStart = { tool, world: this.getWorld(), tile, trail: [tile] };
      return;
    }
    if (tool === 'freeway') {
      // The freeway's plan (freewayPlan.ts): all of it or none. A plan that cannot be laid keeps the start.
      const why = buildFreeway(this.getWorld(), this.getHistory(), start, tile, null, this.autoStart?.trail ?? null);
      if (why === null) this.autoStart = null;
      else if (why !== 'plan') this.onRejected?.(why);
      return;
    }
    // Track finds its own way (autoRail.ts); with no way there, the click does nothing and the start is kept.
    const level = TRACK_TOOL_LEVEL[tool];
    const rail = level !== undefined ? autoRailPath(this.getWorld(), start, tile, level) : null;
    if (level !== undefined && !rail) return;
    const path: TilePos[] = rail ?? autoRoadPath(start, tile);
    // Build the whole route as one undo step, or none of it: if any tile is
    // refused for money or political capital, everything is taken back and the
    // start is kept, so the player can pick a nearer end.
    const history = this.getHistory();
    history.beginBatch();
    let refused: FailReason | undefined, kept: FailReason | null = null;
    for (let k = 0; k < path.length; k++) {
      const { tx, ty } = path[k];
      // A track line says what each tile is: track of some level (a ground line bridges with
      // elevated track), or one end of a ramp (placed whole from its low end).
      const step = rail ? rail[k] : null;
      const cmd = !step ? commandForTool(tool, tx, ty, this.getWorld(), this.underground, this.markerZoom?.())
        : step.ramp === 'low' ? new PlaceBuildingCommand(tx, ty, BUILDING_RAMP_ELEVATED, step.rot ?? 0)
        : step.ramp === 'high' ? null
        : (this.getWorld().getRail(tx, ty) & step.level) !== 0 ? null     // track that is already there
        : new BuildTrackCommand(tx, ty, step.level);
      if (!cmd || history.run(cmd)) continue;
      if (cmd.failReason) { refused = cmd.failReason; break; }
      kept ??= this._reservedFor(this.getWorld(), tool, this.getWorld().grid.idx(tx, ty));
    }
    if (refused) {
      history.cancelBatch();
      this.onRejected?.(refused);
      return;
    }
    history.endBatch();
    this.autoStart = null;
    // A tile of the route was an outside connection's, kept for another kind: it was skipped, so say why.
    if (kept) this.onRejected?.(kept);
  }

  // ── Zone fill mode ──────────────────────────────────────────────────────────

  private _zoneFillTool(tool: Tool): boolean {
    return tool in ZONE_TOOL_ZONE && this.getZoneMode() === 'fill';
  }

  /** Zone every lot the fill reaches from `tile`, as one undo step, or none of them. */
  private _zoneFillClick(tile: TilePos): void {
    const tool = this.getTool();
    const zone = ZONE_TOOL_ZONE[tool];
    if (zone === undefined) return;
    const plan = planZoneFill(this.getWorld(), tile, zone);
    if (plan.tiles.length === 0) return;
    const history = this.getHistory();
    history.beginBatch();
    let refused: FailReason | undefined;
    for (const { tx, ty } of plan.tiles) {
      const cmd = commandForTool(tool, tx, ty, this.getWorld(), this.underground, this.markerZoom?.());
      if (!cmd) continue;
      if (!history.run(cmd) && cmd.failReason) { refused = cmd.failReason; break; }
    }
    if (refused) {
      history.cancelBatch();
      this.onRejected?.(refused);
      return;
    }
    history.endBatch();
  }

  // ── Drag-paint strokes ──────────────────────────────────────────────────────

  private _beginStroke(tool: Tool, tile: TilePos): void {
    const history = this.getHistory();
    const landscape = isLandscapeTool(tool);
    const planned = tool === 'freeway';
    if (!landscape && !planned) history.beginBatch();
    this.stroke = {
      tool, history,
      world: this.getWorld(),
      start: tile, last: tile,
      axis: null,
      visited: new Set(),
      brushed: landscape ? [] : null,
      planned,
      trail: [tile],
      released: false,
      roadLost: { tiles: [], pc: 0, reward: 0 },
    };
    if (planned) return;
    if (landscape) this._brush([tile]); else this._paintTiles([tile]);
  }

  /** The freeway being dragged out (nothing is laid until release): where it started, where the pointer is, and its first leg's axis. Null otherwise. */
  get freewayDrag(): { start: TilePos; end: TilePos; axis: Axis | null; trail: readonly TilePos[] } | null {
    const s = this.stroke;
    return s && s.planned && s.world === this.getWorld() ? { start: s.start, end: s.last, axis: s.axis, trail: s.trail } : null;
  }

  /** The landscape stroke under way, as tile indices, or null. */
  get landscapeStroke(): readonly number[] | null {
    const s = this.stroke;
    return s && s.brushed && s.world === this.getWorld() ? s.brushed : null;
  }

  private _brush(tiles: TilePos[]): void {
    const s = this.stroke;
    if (!s || !s.brushed) return;
    const r = landscapeBrush();
    for (const { tx, ty } of tiles) for (const i of brushTiles(s.world, tx, ty, r)) {
      if (s.visited.has(i)) continue;
      s.visited.add(i);
      s.brushed.push(i);
    }
  }

  /** Applies a landscape stroke as one undo step, or not at all. */
  private _applyBrushed(s: Stroke): void {
    const tiles = s.brushed;
    if (!tiles || tiles.length === 0 || s.world !== this.getWorld()) return;
    const ground = groundForTool(s.tool);
    const cmds: Command[] = ground !== undefined ? [new PaintGroundCommand(tiles, ground)]
      : s.tool === 'trees' ? [...speciesGroups(tiles, treeChoice())].map(([sp, group]) => new PlantTreesCommand(group, sp))
      : [new EditWaterCommand(tiles, s.tool === 'addWater')];
    s.history.beginBatch();
    let refused: FailReason | undefined;
    for (const cmd of cmds) if (!s.history.run(cmd) && cmd.failReason) { refused = cmd.failReason; break; }
    if (refused) { s.history.cancelBatch(); this.onRejected?.(refused); return; }
    s.history.endBatch();
  }

  private _extendStroke(tile: TilePos): void {
    const s = this.stroke;
    if (!s) return;
    if (tile.tx === s.last.tx && tile.ty === s.last.ty) return;
    if (s.planned) {
      // The freeway: only note where the pointer is. Its first leg runs along the axis it first moved on.
      if (s.axis === null) s.axis = dominantAxis(s.start, tile);
      // The trail takes every tile on the way, so a fast pointer leaves no gaps (bounded: a very long scribble stops adding).
      if (s.trail.length < 4096) for (const t of tilesBetween(s.last, tile).slice(1)) s.trail.push(t);
      s.last = tile;
      return;
    }
    if (s.tool in ROAD_TOOL_CLASS || s.tool in TRACK_TOOL_LEVEL) {
      // Roads: a straight line from the drag start, locked to the axis the
      // pointer first moved along.
      if (s.axis === null) s.axis = dominantAxis(s.start, tile);
      if (s.axis !== null) this._paintTiles(axisLockedLine(s.start, tile, s.axis));
    } else if (s.brushed) {
      this._brush(tilesBetween(s.last, tile));
    } else {
      // Zones / bulldoze: every tile the pointer crossed since the last sample.
      this._paintTiles(tilesBetween(s.last, tile));
    }
    s.last = tile;
  }

  private _paintTiles(tiles: TilePos[]): void {
    const s = this.stroke;
    if (!s) return;
    const { world, history, tool, visited } = s;
    // A new game / load mid-stroke swaps the world; stop painting into the old one.
    if (world !== this.getWorld()) return;
    const zone = ZONE_TOOL_ZONE[tool];
    for (const { tx, ty } of tiles) {
      if (!world.grid.inBounds(tx, ty)) continue;
      const i = world.grid.idx(tx, ty);
      if (visited.has(i)) continue;
      visited.add(i);
      if (zone !== undefined) {
        // Sweeping a zone brush should fill around roads, not delete them,
        // and should not pay again for tiles that are already this zone.
        if (world.layers.roadClass[i] !== ROAD_NONE) continue;
        if (world.layers.zone[i] === zone) continue;
      }
      const cmd = commandForTool(tool, tx, ty, this.getWorld(), this.underground, this.markerZoom?.());
      if (!cmd) continue;
      if (history.run(cmd)) {
        const q = cmd instanceof BulldozeCommand ? cmd.pcQuoted : null;
        if (q) { s.roadLost.pc += q.cost; s.roadLost.reward += q.reward; if (q.roadLost) s.roadLost.tiles.push(...q.roadLost); }
        continue;
      }
      if (cmd.failReason) { this.onRejected?.(cmd.failReason, { tx, ty }); continue; }
      const kept = s.saidReserved ? null : this._reservedFor(world, tool, i);
      if (kept) { s.saidReserved = true; this.onRejected?.(kept); }
    }
  }

  /** A road tool refused on an outside connection's tile that is kept for another kind (a freeway or rail point, or a highway point for a lesser road): which, else null. */
  private _reservedFor(world: World, tool: Tool, i: number): FailReason | null {
    const cls = ROAD_TOOL_CLASS[tool];
    if (cls === undefined || !reservedAgainst(world, i, cls === ROAD_HIGHWAY ? 'highway' : null)) return null;
    const c = connectionOn(world, i);
    return !c ? null : c.kind === 'freeway' ? 'reservedFreeway' : c.kind === 'rail' ? 'reservedRail' : 'reservedHighway';
  }

  private _endStroke(): void {
    const s = this.stroke;
    if (!s) return;
    this.stroke = null;
    if (s.planned) {
      if (s.world !== this.getWorld()) return;
      const why = buildFreeway(s.world, s.history, s.start, s.last, s.axis, s.trail);
      if (why !== null && why !== 'plan') this.onRejected?.(why);
    } else if (s.brushed) this._applyBrushed(s);
    else s.history.endBatch();
  }

  private _abortStroke(): void {
    const s = this.stroke;
    if (!s) return;
    this.stroke = null;
    if (!s.brushed && !s.planned) s.history.cancelBatch();
  }

  private _applyTool(tx: number, ty: number): void {
    const cmd = commandForTool(this.getTool(), tx, ty, this.getWorld(), this.underground, this.markerZoom?.());
    if (cmd) this._run(this.getHistory(), cmd, { tx, ty });
  }

  /** Runs a command; if it was refused for funds / political capital, tells the UI. */
  private _run(history: CommandHistory, cmd: Command, at?: TilePos): void {
    if (!history.run(cmd) && cmd.failReason) this.onRejected?.(cmd.failReason, at);
  }
}
