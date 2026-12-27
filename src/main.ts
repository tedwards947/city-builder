import { PaneSheets, paneSheets } from './ui/paneSheet';
import { isAccessRoad } from './sim/roadRules';
import { KeyPan, panKeyOf, panStep, TAP_TILES } from './input/keyPan';
import { TILE_SIZE, Projection } from './render/Projection';
import { isLargeBuilding } from './sim/buildingShapes';
import { placementFor, cyclePlacementTurn, resetPlacementTurn } from './input/placement';
import { hasDocks } from './sim/buildingShapes';
import { World } from './sim/World';
import type { CityEvents } from './sim/EventBus';
import { layTestFreeway } from './sim/freewayDemo';
import { freewayRunUpkeepPerDay, freewayUnlock, freewayUnlocked, freewayUnlockPopulation, replacedDeckRefund } from './sim/freeway';
import { isFreewayPiece, freewayGapFill, freewayGapFillCost } from './sim/freewayPieces';
import { buildingUpkeep } from './sim/serviceValue';
import { planFreeway } from './input/freewayPlan';
import { addFreewayConnection } from './sim/connections';
import { PaneClose } from './ui/PaneClose';
import { AimConfirm } from './ui/AimConfirm';
import { PageTouches } from './input/pageTouches';
import { CapstoneClearDialog } from './ui/CapstoneClearDialog';
import { isCapstone } from './sim/capstones';
import { reachPreviewAnchor, builtReachAt, type BuiltReach } from './input/reachPreview';
import { calendarDay, weekday as weekdayOf } from './sim/calendar';
import { Camera } from './render/Camera';
import { CanvasRenderer } from './render/CanvasRenderer';
import type { RoadPreview, ZonePreview } from './render/CanvasRenderer';
import { localizeHTML, t, tArray, getLocale } from './i18n';
import { loadDistrictNames } from './data/districtNames';
import { trackBlocker, trackBuildCost } from './sim/rail';
import type { FailReason } from './commands/Command';

localizeHTML();

import { CommandHistory } from './commands/CommandHistory';
import { reduceAnimation, setReduceAnimation, SAVER_FPS } from './render/ambient';
import { FrameGovernor, FRAME_RATES, type FrameState } from './frameGovernor';
import { cityRung } from './sim/growthLadder';
import { landmarkNeedParams, landmarkToolKind, landmarkReleased, type LandmarkNeed } from './sim/landmarks';
import { LandmarkPanel, landmarkPicker, openLandmarks, landmarksShown } from './ui/LandmarkPanel';
import { Scheduler } from './sim/Scheduler';
import { createSystems, refreshCoverage, type SimSystems } from './sim/createSystems';
import { computeServiceCoverage } from './sim/systems/ServiceSystem';
import { TransitSystem } from './sim/systems/TransitSystem';
import { VibeSystem } from './sim/systems/VibeSystem';
import { InputController, roadClassForTool, zoneForTool, isLandscapeTool, trackLevelForTool } from './input/InputController';
import type { Tool, RoadMode } from './input/InputController';
import { autoRoadPath, planAutoRoad } from './input/autoRoad';
import { autoRailPathCached, planAutoRail } from './input/autoRail';
import { planZoneFill } from './input/zoneFill';
import type { ZoneMode } from './input/zoneFill';
import { loadZoneMode, saveZoneMode, zoneModeFor } from './ui/zoneMode';
import { loadRoadMode, saveRoadMode } from './ui/RoadModeMenu';
import { Toolbar, toolbarItems } from './ui/Toolbar';
import { LocalStore } from './persistence/LocalStore';
import { SaveManager } from './persistence/SaveManager';
import { writeLeaveSave, adoptLeaveSave, clearLeaveSave } from './persistence/leaveSave';
import { isPractice, slotFor, inPractice, setInPractice } from './persistence/practice';
import { PRACTICE_SLOT } from './persistence/slots';
import { Autosave, AUTOSAVE_SLOT, AUTOSAVE_NAME, AUTOSAVE_BACKUP_SLOT, saveToSlot } from './persistence/Autosave';
import { NewerSaveError } from './persistence/SaveFormat';
import { crossingFrom, freewayLockAt, lockedMouthBeside } from './sim/connections';
import { CrashScreen } from './ui/CrashScreen';
import { crashDetails, notOurs } from './crash/report';
import { keepCity } from './crash/keepCity';
import { downloadSave } from './persistence/download';
import { VERSION_LABEL } from './version';
import { fitView, startCentre } from './render/startView';
import { applyView, leaveViewFor, rememberView, savedViewOf, viewOfCamera, writeLeaveView, type SavedView } from './persistence/savedView';
import { MusicManager } from './audio/MusicManager';
import { SoundEffects } from './audio/SoundEffects';
import { MediaKeys } from './audio/MediaKeys';
import { NewGameDialog } from './ui/NewGameDialog';
import { SaveLoadPanel } from './ui/SaveLoadPanel';
import { DebtUi } from './ui/DebtUi';
import { debtPauseDue, newDebtWatch } from './sim/debtPause';
import { hasCapacity, seatsIfOpened } from './sim/serviceCapacity';
import { seatWords } from './ui/capacityFormat';
import { MusicPanel } from './ui/MusicPanel';
import { TileInfoPanel } from './ui/TileInfoPanel';
import { BadgeTooltip } from './ui/BadgeTooltip';
import { PcFloat } from './ui/PcFloat';
import { pcOfCap } from './ui/pcFormat';
import { pcTooltip } from './ui/pcTooltip';
import { gainLevel, pcOutlook } from './ui/ordinanceGain';
import { moneyTrend, TREND_GLYPH } from './ui/moneyTrend';
import { pcTrend, PC_TREND_GLYPH, SteadyTrend } from './ui/pcTrend';
import { DOCK_CHANGED } from './ui/debugDock';
import { pcCap, pcQuote } from './sim/politics';
import { landscapePreview } from './ui/landscapePreview';
import { brushTiles, landscapeBrush, stepLandscapeBrush } from './input/landscape';
import { HudCollapse } from './ui/hudCollapse';
import { hoverPcPreview, nuisanceTints, pcLabel, pcNote, isQuietNuisance } from './ui/pcPreview';
import { MilestoneBanner } from './ui/MilestoneBanner';
import { UnlockNews, unlockText, type Unlock } from './ui/unlockNews';
import { OrdinancePanel, ordinancesShown } from './ui/OrdinancePanel';
import { RequestFeedback, requestText } from './ui/RequestFeedback';
import { RequestLog, requestLogState } from './ui/RequestLog';
import { fairCard, fairCardSig, fairCardShown } from './ui/FairCard';
import { marathonCard, marathonCardSig, marathonCardShown, finishLines } from './ui/MarathonCard';
import { drawBar, drawBarSig, drawWhy } from './ui/MarathonDrawBar';
import { addDraftPoint, moveDraftPoint, removeDraftPoint, undoDraft, draftPoints, drawnRoute, suggestDraft, setDraftDrag, setDraftFlash, clearDraftPoints, snapPoint, MARATHON_DRAW } from './sim/marathonDraw';
import type { RouteSize } from './sim/marathonRoutes';
import { setMarathonChoosing, canMoveFinish, finishTile, setFinishDrag, finishDragAt, moveFinish, finishPreview, courseOf, cityHasStations, marathonView } from './sim/marathon';
import { dragHeight } from './render/clay/marathonDrag';
import { fairResult } from './ui/fairResult';
import { ResultCard } from './ui/ResultCard';
import { bidBigEvent, startBigEvent, cleanLoadedBigEvent, setBigEventDebug } from './sim/bigEvents';
import { progressView } from './ui/requestInfo';
import type { AreaHighlight } from './render/CanvasRenderer';
import { clusterTiles, type ClusterFields, type TilePoint } from './render/clay/tileOutline';
import { REQUEST_COLOUR } from './render/clay/requestBadges';
import { handleRadius } from './render/marathonDraw';
import type { PcPreview } from './ui/pcPreview';
import type { PcQuote } from './sim/politics';
import { toolPrice, buildingKindForTool, capstoneLocks, onePerCity, builtOnce, landmarkButton } from './ui/Toolbar';
import { buildingUnlocked, unlockPopulation } from './sim/leisure';
import { EconPanel } from './ui/EconPanel';
import { ToastPanel } from './ui/ToastPanel';
import { firstDistrictFormed } from './ui/firstDistrict';
import { districtName } from './sim/districts';
import { DemandChart } from './ui/DemandChart';
import { TrafficOverlay } from './render/TrafficOverlay';
import { TrafficTuningPanel } from './ui/TrafficTuningPanel';
import { PoliticsTuningPanel } from './ui/PoliticsTuningPanel';
import { EconomyTuningPanel } from './ui/EconomyTuningPanel';
import { PoliticsSystem } from './sim/systems/PoliticsSystem';
import { DEBUG, ANNEX, DISTRICTS } from './debug';
import { startAnnex, plots as annexPlots, plotAt, buyPlot, ownedMask, firstPlotAffordable } from './sim/annex';
import { shapeTiles } from './render/clay/bigBuildings';
import { LandOverlay } from './render/landOverlay';
import { ToolView } from './ui/toolView';
import { legendPlace } from './render/legendPlace';
import { LandPanel } from './ui/LandPanel';
import { setLiveCitySave } from './ui/LanguagePicker';
import { mergeLot, mergeReport, nearestMergeable, type LotShape } from './sim/lots';
import { MarkerPanel, markerZoomOf } from './ui/MarkerPanel';
import { drawMarkerPins } from './render/markerPins';
import { TitleScreen } from './ui/TitleScreen';
import { CameraTour } from './title/CameraTour';
import { findTourSpots } from './title/tourSpots';
import { SHOWCASE_PATH, markTitleSeen, titleDue, wantTitle } from './title/launch';
import { Tutorial, tutorialDone } from './ui/TutorialCard';
import { ToolHint } from './ui/ToolHint';
import { TUTORIAL_PATH, beginTutorial } from './tutorial/rules';
import { brightKeys, streetPath, streetGrid, PRACTICE_STEPS } from './tutorial/steps';
import { ChecklistCard } from './ui/ChecklistCard';
import { Tips, type TipId } from './ui/Tips';
import { giveChecklist } from './tutorial/checklist';
import { ShowcaseKeeper } from './title/showcaseKeeper';
import { BALANCE } from './data/balance';
import { blankWorld } from './gen/tutorialMap';
import { farmStatus } from './sim/farmland';
import {
  BUILDING_POLICE, BUILDING_FIRE, BUILDING_SCHOOL, BUILDING_HOSPITAL, BUILDING_PARK,
  ZONE_R, ZONE_C, ZONE_I,
} from './sim/constants';

// Initialize the sprite registry

const SERVICE_TOOL_KIND: Partial<Record<Tool, number>> = {
  police: BUILDING_POLICE,
  fire:   BUILDING_FIRE,
  school: BUILDING_SCHOOL,
  hospital: BUILDING_HOSPITAL,
  park:   BUILDING_PARK,
};

// ── Canvas / Camera / Renderer ────────────────────────────────────────────────
// Must come first — startGame() uses camera.

const canvas       = document.getElementById('canvas') as HTMLCanvasElement;
const camera       = new Camera(window.innerWidth, window.innerHeight);
const renderer     = new CanvasRenderer(canvas);
const trafficOverlay = new TrafficOverlay();
const landOverlay = new LandOverlay();

/**
 * The most map pixels per CSS pixel, by screen. Touch: 1.5 (owner, 2026-12-09: a phone fills ~44% fewer pixels at
 * 1.5 than at 2, with little to see in it at arm's length; battery first). Desktop: 1.5 ON TRIAL (owner, 2026-12-10,
 * judging it on 5174; was 2, and set it back to 2 if it looks worse): a Retina Mac draws the map at 1.5× like phones.
 */
const MAP_DPR_CAP = { desktop: 1.5, touch: 1.5 };

/**
 * `?mapdpr=1`, `1.5` or `2`: that cap instead of MAP_DPR_CAP, on every screen (owner's pinch test of the zoom speed,
 * 2026-12-12). Anything else is ignored. Still never above the screen's own ratio.
 */
const MAP_DPR_OVERRIDE = ((v) => (v === 1 || v === 1.5 || v === 2 ? v : null))(Number(new URLSearchParams(location.search).get('mapdpr') ?? NaN));

/** The map's pixels per CSS pixel: the screen's, at most MAP_DPR_CAP (or ?mapdpr). The HUD and panels stay at the screen's own. */
function mapDpr(): number {
  const coarse = typeof matchMedia === 'function' && matchMedia('(pointer: coarse)').matches;
  return Math.min(window.devicePixelRatio || 1, MAP_DPR_OVERRIDE ?? (coarse ? MAP_DPR_CAP.touch : MAP_DPR_CAP.desktop));
}

function resize(): void {
  const dpr = mapDpr();
  canvas.width  = Math.floor(window.innerWidth  * dpr);
  canvas.height = Math.floor(window.innerHeight * dpr);
  canvas.style.width  = window.innerWidth  + 'px';
  canvas.style.height = window.innerHeight + 'px';
  renderer.ctx.setTransform(dpr, 0, 0, dpr, 0, 0);
  camera.resize(window.innerWidth, window.innerHeight);
}
window.addEventListener('resize', resize);
resize();

/** Spread each sim tick over frames (sim/Scheduler.ts). ?spread=off: one frame a tick, as before, to compare. */
const SPREAD_TICKS = new URLSearchParams(location.search).get('spread') !== 'off';
// `?edits=wait`: an edit waits for the whole tick in hand, as before (Scheduler.editsFinishTick), to compare.
const EDITS_WAIT = new URLSearchParams(location.search).get('edits') === 'wait';
// `?flood=heap`: the traffic route search on its old binary heap in place of the bucket queue (TransitSystem.floodQueue), to compare or as a way back.
if (new URLSearchParams(location.search).get('flood') === 'heap') TransitSystem.floodQueue = 'heap';

// ── Mutable game state ────────────────────────────────────────────────────────
// Single object so closures always see the current world/history/scheduler.

const state = {
  world:     null as unknown as World,
  history:   null as unknown as CommandHistory,
  scheduler: null as unknown as Scheduler,
  transit:   null as unknown as TransitSystem,
  sim:       null as unknown as SimSystems,
  seenChanges: 0,
  politics:  undefined as PoliticsSystem | undefined,
};

// Named districts (sim/districts.ts): on for every city (owner 2026-12-24). BALANCE.districts.enabled stays off for the lab, the tests
// and the golden city; ?districts=off is the one switch that backs it out (a save's districts are kept and show again without it).
if (DISTRICTS) { Object.assign(BALANCE.districts, { enabled: true }); void loadDistrictNames(getLocale()); }
// Annexing (sim/annex.ts): every new city starts on one plot (owner 2026-12-24). BALANCE.annex.enabled stays off for the lab, the tests
// and the golden city; the game turns it on here. ?annex=off leaves it off (debugging). A city keeps the plots it has either way.
if (ANNEX) Object.assign(BALANCE.annex, { enabled: true });

// Developer tools, only with ?debug=true.
setBigEventDebug(DEBUG);   // debug-only events (BigEventDef.debugOnly; none now) are offered, and kept on a load, only with ?debug=true
const trafficTuning = DEBUG
  ? new TrafficTuningPanel(() => state.world, () => { state.scheduler.finishTick(); state.transit.recompute(state.world); })
  : null;
const politicsTuning = DEBUG
  ? new PoliticsTuningPanel(() => state.world, () => state.politics, (n) => { for (let k = 0; k < n; k++) state.scheduler.tick(); })
  : null;
const economyTuning = DEBUG ? new EconomyTuningPanel(() => state.world) : null;
// For agents driving the page in a headless browser (?debug=true only):
// `__city.world`, `__city.camera.centerOnTile(x, y)`, `__city.tick(n)`.
if (DEBUG) {
  (window as unknown as { __city: unknown }).__city = {
    get world() { return state.world; },
    get scheduler() { return state.scheduler; },
    /** Open the Landmarks picker (as the toolbar's button will). */
    openLandmarks,
    camera,
    /** The renderer: `renderer.structures.bytes` / `.peakBytes` is the standing layer's memory (debug, for measuring). */
    renderer,
    tick: (n = 1) => { for (let k = 0; k < n; k++) state.scheduler.tick(); },
    /** The marathon's finish arch: its map tile (−1 with none), and the drawn tile size (for finding it on screen). */
    finishTile: () => finishTile(state.world),
    /** The marathon's drawn route: its points and the joined loop (sim/marathonDraw.ts), and whether drawing is on. */
    draft: () => ({ points: [...draftPoints(state.world)], route: drawnRoute(state.world), drawing: marathonDrawing }),
    tileSize: TILE_SIZE,
    /** `shape`: 'square' (2×2, any zone), or for shops 'wide' (two side by side, east–west) or 'tall' (north–south). (tx, ty) is the NW tile. */
    mergeLot: (tx: number, ty: number, shape: LotShape = 'square') => mergeLot(state.world, tx, ty, true, shape),
    /**
     * Add a freeway entry point (FREEWAY_DESIGN.md phase 7a; no map generates one yet): its mouth is edge tile
     * (tx, ty) and the next tile along that edge. Returns whether it was added. Run a freeway onto both tiles to join it.
     */
    addFreewayPoint: (tx: number, ty: number) => state.world.grid.inBounds(tx, ty) && addFreewayConnection(state.world, state.world.grid.idx(tx, ty)),
    /** Open every locked freeway point now, whatever the city's size (debug only). */
    openFreewayPoints: () => { state.world.connections = state.world.connections.map((c) => ({ kind: c.kind, tile: c.tile, edge: c.edge })); },
  };
}

// UI Panels (must be initialized before first startGame call)
const tileInfoPanel = new TileInfoPanel();
const badgeTooltip = new BadgeTooltip(canvas, (x, y) => renderer.badgeAt(x, y), (x, y) => {
  // A resident request: what they want, how long is left, what is at stake.
  const b = renderer.requestAt(x, y);
  if (!b) return null;
  const text = requestText(b.request, state.world.tick);
  const view = progressView(state.world, b.request), pct = view.bar;
  const progress = `<div style="color:#7dd8c0;margin-top:3px">${view.text}</div>` + (pct
    ? `<div style="position:relative;height:5px;border-radius:3px;background:rgba(255,255,255,0.14);margin:3px 0 1px"><i style="position:absolute;left:0;top:0;bottom:0;border-radius:3px;background:#7dd8c0;width:${Math.min(100, pct.covered)}%"></i><u style="position:absolute;top:-3px;bottom:-3px;width:2px;background:#fff;left:${Math.min(100, pct.needed)}%"></u></div>`
    : '');
  const more = b.count > 1 ? ` <span style="color:#98a2b0;font-weight:400">· ${t('ui.requests.more', { n: b.count - 1 })}</span>` : '';
  return {
    key: `request:${b.request.id}:${b.count}:${text.stakes}:${view.text}`,
    html: `<div style="font-weight:700;color:#fff;margin-bottom:2px"><span style="display:inline-block;width:9px;height:9px;border-radius:50%;margin-right:6px;background:${REQUEST_COLOUR}"></span>${text.title}${more}</div>${text.body}${progress}<div style="color:#7dd8c0;margin-top:3px">${text.stakes}</div>`,
  };
});
const econPanel = new EconPanel(() => state.world);
const toastPanel = new ToastPanel();
// The Land view (annexing; ui/LandPanel.ts): the toolbar's Land button (overlay 'land') turns it on, only in a city with land still to buy.
const landPanel: LandPanel = new LandPanel({
  getWorld: () => state.world,
  formatMoney: (n) => formatMoney(n),
  onView: (on) => {
    if (on) {
      beforeLand = { world: state.world, view: viewOfCamera(camera) };
      setTool('none');
      queueMicrotask(frameLand);   // once the card is up, to fit beside it
    } else {
      if (overlay === 'land') { overlay = 'none'; toolbar.setOverlay(overlay); }   // left by picking a tool, or nothing left to buy
      camera.zoomFloor = 0.25;
      if (beforeLand?.world === state.world) applyView(camera, beforeLand.view, state.world.grid.width, state.world.grid.height);
      beforeLand = null;
    }
    state.world.grid.markDirty(0, 0);
  },
  onBuy: (plot) => {
    const why = buyPlot(state.world, plot);
    if (why === null) { toastPanel.showToast(t('ui.toast.plotBoughtTitle'), t('ui.toast.plotBought'), 'info'); landPanel.choose(-1); }
    else if (why === 'funds' || why === 'politicalCapital') notifyRejected(why);
    landPanel.update();
  },
});
/** Everything the tool would touch is land the city has not bought, so there is nothing for ✓ to confirm (touch). Set each frame. */
let allUnowned = false;

/** The tiles (x1/y1 exclusive) covered by some plots. */
function plotExtent(wanted: Set<number>): { x0: number; y0: number; x1: number; y1: number } | null {
  const a = state.world.annex!;
  let x0 = Infinity, y0 = Infinity, x1 = -Infinity, y1 = -Infinity;
  for (let c = 0; c < a.plotOf.length; c++) {
    if (!wanted.has(a.plotOf[c])) continue;
    const x = (c % a.cols) * a.size, y = Math.floor(c / a.cols) * a.size;
    x0 = Math.min(x0, x); y0 = Math.min(y0, y); x1 = Math.max(x1, x + a.size); y1 = Math.max(y1, y + a.size);
  }
  const { width, height } = state.world.grid;
  return x0 < x1 ? { x0, y0, x1: Math.min(width, x1), y1: Math.min(height, y1) } : null;
}
/** The part of the screen the Land view's card leaves clear (on touch the HUD's top strip counts as taken too). */
function landArea(): { left: number; top: number; right: number; bottom: number } {
  const area = { left: 8, top: 8, right: camera.viewportW - 8, bottom: camera.viewportH - 8 };
  if (!document.body.classList.contains('hud-touch')) return area;
  const card = document.getElementById('land-card')!.getBoundingClientRect();
  if (card.right < camera.viewportW * 0.6) area.left = card.right + 8;
  else {
    area.bottom = card.top - 8;
    area.top = (document.getElementById('citystats')?.getBoundingClientRect().bottom ?? 0) + 8;
  }
  return area;
}
/** Whether the marathon's route choice was open last frame (updatePanels). */
let marathonChoosing = false;
/**
 * The largest part of the screen left clear by the open Requests panel, the debug dock and the stats box and toolbar
 * (#hud-right), for the marathon's routes while they are chosen: a strip between them from top to bottom, or the part
 * above or below the panel (a phone's sheet).
 */
function requestsFreeArea(): { left: number; top: number; right: number; bottom: number } {
  const W = camera.viewportW, H = camera.viewportH, m = 12;
  const rectOf = (id: string) => { const r = document.getElementById(id)?.getBoundingClientRect(); return r && r.width > 0 && r.height > 0 ? r : null; };
  const panel = requestLog.isOpen ? rectOf('request-log') : null;
  const others = ['debug-dock', 'hud-right'].map(rectOf).filter((r): r is DOMRect => r !== null);
  type Area = { left: number; top: number; right: number; bottom: number };
  const size = (a: Area) => Math.max(0, a.right - a.left) * Math.max(0, a.bottom - a.top);
  const cands: Area[] = [];
  // Strips from top to bottom between the panels.
  const spans = [...(panel ? [panel] : []), ...others].map((r) => [r.left, r.right]).sort((x, y) => x[0] - y[0]);
  let x = m;
  for (const [l, r] of spans) { if (l - m > x) cands.push({ left: x, top: m, right: l - m, bottom: H - m }); x = Math.max(x, r + m); }
  if (W - m > x) cands.push({ left: x, top: m, right: W - m, bottom: H - m });
  // Above and below the Requests panel, kept clear of the others beside it.
  if (panel) for (const a of [{ left: m, top: m, right: W - m, bottom: panel.top - m }, { left: m, top: panel.bottom + m, right: W - m, bottom: H - m }]) {
    for (const o of others) {
      if (o.bottom < a.top || o.top > a.bottom || o.right < a.left || o.left > a.right) continue;
      // A wide one (a phone's stats strip) takes the top or bottom off; a narrow one (the toolbar) a side.
      if (o.width > W / 2) { if (o.top - a.top < a.bottom - o.bottom) a.top = Math.max(a.top, o.bottom + m); else a.bottom = Math.min(a.bottom, o.top - m); }
      else if (o.left > W / 2) a.right = Math.min(a.right, o.left - m); else a.left = Math.max(a.left, o.right + m);
    }
    cands.push(a);
  }
  return cands.reduce((best, a) => (size(a) > size(best) ? a : best), { left: m, top: m, right: m, bottom: m });
}
/**
 * Centre tile (x, y) in the part of the screen the panels and the toolbar leave clear, at the zoom as it is (the
 * marathon's Show the finish). With too little room beside the Requests panel (a phone), the panel closes first.
 */
function showClear(x: number, y: number): void {
  let area = requestsFreeArea();
  if (area.right - area.left < 120 || area.bottom - area.top < 120) { requestLog.close(); area = requestsFreeArea(); }
  const p = Projection.tileToWorld(x + 0.5, y + 0.5);
  camera.x = p.x - (area.left + area.right) / (2 * camera.zoom);
  camera.y = p.y - (area.top + area.bottom) / (2 * camera.zoom);
  state.world.grid.markDirty(0, 0);
}
/** The camera as it was before the Land view, to put back on leaving (and what a save records meanwhile). */
let beforeLand: { world: World; view: SavedView } | null = null;
const playerView = (): SavedView => (beforeLand?.world === state.world ? beforeLand.view : viewOfCamera(camera));
/**
 * Turning the Land view on: zoom out (if need be) to take in the land the player owns and the plots touching it,
 * so the plots on sale and their prices are on screen. A phone opens a city close in, inside the one plot owned.
 */
function frameLand(): void {
  const w = state.world;
  if (!w.annex || !landPanel.view) return;
  const wanted = new Set<number>();
  for (const p of annexPlots(w)) if (p.owned) { wanted.add(p.id); for (const n of p.neighbors) wanted.add(n); }
  const r = plotExtent(wanted);
  if (r) camera.fitInto(r.x0, r.y0, r.x1, r.y1, landArea());
}
/** A chosen plot mostly under the card: slide the map so it shows. */
function revealPlot(plot: number): void {
  const r = plot >= 0 ? plotExtent(new Set([plot])) : null;
  if (!r) return;
  const a = Projection.tileToWorld(r.x0, r.y0), b = Projection.tileToWorld(r.x1, r.y1);
  const l = camera.worldToScreenX(a.x), t = camera.worldToScreenY(a.y), rt = camera.worldToScreenX(b.x), bt = camera.worldToScreenY(b.y);
  const card = document.getElementById('land-card')!.getBoundingClientRect();
  const hidden = Math.max(0, Math.min(rt, card.right) - Math.max(l, card.left)) * Math.max(0, Math.min(bt, card.bottom) - Math.max(t, card.top));
  if (hidden < 0.4 * (rt - l) * (bt - t)) return;
  const area = landArea();
  camera.panBy((area.left + area.right) / 2 - (l + rt) / 2, (area.top + area.bottom) / 2 - (t + bt) / 2);
}
// Sound effects only listen (world events, toolbar and toast DOM); see src/audio/SoundEffects.ts.
const sfx = new SoundEffects({ camera, getWorld: () => state.world, getSpeed: () => state.scheduler.speed });
const pcFloat = new PcFloat(document.getElementById('game')!, camera);
const requestFeedback = new RequestFeedback((title, message, type, place) => toastPanel.showToast(title, message, type, place));
const unlockNews = new UnlockNews();
// A big event's result card (ui/ResultCard.ts); a new or loaded city closes the last one's.
const resultCard = new ResultCard();
let resultsOf: World | null = null;
const onEventEnded = (p: unknown): void => {
  const spec = resultsOf && !toastPanel.quiet ? fairResult(resultsOf, p as CityEvents['bigEventEnded']) : null;
  if (spec) resultCard.show(spec);
};
function watchResults(world: World): void {
  resultsOf?.events.off('bigEventEnded', onEventEnded);
  resultsOf = world;
  world.events.on('bigEventEnded', onEventEnded);
  resultCard.close();
}
const milestoneBanner = new MilestoneBanner(document.getElementById('game')!, (title, message, unlock) => { if (unlock) unlockCard(unlock, title, message); else toastPanel.showToast(title, message, 'info'); }, (population) => unlockNews.at(population));
/** The card for what the city can now build (ui/unlockNews.ts). A click picks it, or opens the list it is in. */
function unlockCard(unlock: Unlock, title: string, message: string): void {
  const world = state.world;
  toastPanel.showToast(title, message, 'info', undefined, { ms: 25000, full: true, keep: true, onClick: () => {
    if (state.world !== world) return;
    if (unlock.kind === 'landmarks') { if (!landmarkPanel.isOpen) openLandmarks(); return; }
    if (unlock.tools.length === 1 && !builtOnce(world, unlock.tools[0])) { setTool(unlock.tools[0]); hudCollapse.toolInUse(); return; }
    hudCollapse.reveal(['capstones']);
    toolbar.openFamily('capstones');
  } });
}
const demandChart = new DemandChart();

const store   = new LocalStore();
void store.warm();
// Old saves without vibe layers get them seeded on load. bootstrapVibes keeps
// no state, so a throwaway VibeSystem is enough.
const manager = new SaveManager(store, 'local', {
  bootstrapVibes: (world) => new VibeSystem().bootstrapVibes(world),
});
// Every save (slot, autosave, file) keeps the camera view, so a loaded city opens where it was left.
manager.viewSource = (world) => (world === state.world ? playerView() : null);
manager.beforeSave = (world) => { if (world === state.world) state.scheduler.finishTick(); };
const autosave = new Autosave(manager, () => state.world, undefined, () =>
  toastPanel.showToast(t('ui.toast.autosaveFailedTitle'), t('ui.toast.autosaveFailed'), 'alert'));

function syncSpeedButtons(): void {
  const speed = state.scheduler.speed;
  document.querySelectorAll<HTMLButtonElement>('.speed').forEach(b =>
    b.classList.toggle('active', parseInt(b.dataset.speed ?? '0', 10) === speed));
  // Hard-to-miss paused state: a chip under the speed buttons.
  const chip = document.getElementById('paused-chip');
  if (chip) { chip.textContent = t('ui.paused.chip'); chip.classList.toggle('hidden', speed !== 0); }
}

// ── Title screen ──────────────────────────────────────────────────────────────
// Shown on the first launch of each day (title/launch.ts): the game's name and
// Continue / New city / Load over a live showcase city, the camera touring its
// busy spots (title/tourSpots.ts, title/CameraTour.ts). The city behind is NOT
// the player's: nothing autosaves while the title is up.

const titleStore = ((): Storage | null => { try { return window.localStorage; } catch { return null; } })();
/** The zoom a game opens at (the camera's own default). */
const PLAY_ZOOM = camera.zoom;
/**
 * The stored autosave is from a NEWER build than this one and could not be
 * opened: nothing autosaves (it would replace that city with the empty one on
 * screen) until the player starts or loads a city themselves.
 */
let autosaveHeld = false;
/** Set once the loop has died: nothing more is drawn, ticked or saved over the city. */
let crashed = false;
let cityStartedAt = performance.now();
/** How loud the sound effects are while the title is up, as a share of the player's own FX level (owner, 2026-11-19). */
const TITLE_FX = 0.4;
/** Whether the title screen is up. */
let titleUp = wantTitle({
  param: new URLSearchParams(location.search).get('title'),
  tooling: DEBUG || navigator.webdriver === true,
  due: titleDue(titleStore, new Date()),
});
/** The player's own city while the practice town is in play (null: they have none with anything in it). */
let realCity: World | null = null;
/** The player's own city, loaded and held while the title shows (null: there is none). */
let savedWorld: World | null = null;
const tour = new CameraTour(camera, () => findTourSpots(state.world));
document.getElementById('title-version')!.textContent = VERSION_LABEL;
const titleScreen = new TitleScreen({
  onContinue: () => {
    if (!savedWorld) return;
    // With no showcase the title sits over the player's own city, paused: just carry on in it.
    if (state.world === savedWorld) { closeTitle(); restoreView(savedWorld); setSpeed(1); showLoadNotes(savedWorld); for (const notice of afterTitle.splice(0)) notice(); }
    else startGame(savedWorld, false, savedViewOf(savedWorld));
  },
  onNew: () => newGameDialog.show(),
  onLoad: () => saveLoadPanel.showLoad(),
  onTutorial: () => askTutorial(),
  onTouch: () => tour.stop(),
});
/** The showcase behind the title: its save file, and what keeps it from failing (title/showcaseKeeper.ts). */
let showcase: { text: string; keeper: ShowcaseKeeper } | null = null;
/** Notices raised while the title was up (about the player's own save): shown when it closes. */
const afterTitle: Array<() => void> = [];
if (titleUp) {
  titleScreen.show();           // at once: the city loads behind it
  toastPanel.quiet = true;      // nothing but the title's own panes shows
  sfx.setScale(TITLE_FX);       // the showcase city's sounds, quieter (the player's FX slider is not touched)
  markTitleSeen(titleStore, new Date());
}
/** ?debug=true only: the tour is running over the city in play, as a preview (ui/MarkerPanel.ts). */
let tourPreview = false;
function closeTitle(): void {
  titleUp = false;
  showcase = null;
  tour.stop();
  titleScreen.hide();
  camera.zoom = PLAY_ZOOM;      // the tour leaves the zoom wherever it was
  toastPanel.quiet = false;
  sfx.setScale(1);
}

/** Start playing `world`. `behindTitle`: it is only the backdrop of the title screen, which stays up. */
/**
 * Drop a touch plan waiting for ✓ (its undo step is still open). Anything that runs a command, or swaps the city,
 * calls this first, so the plan is never folded into someone else's step or taken back against another city.
 * Set once the input controller exists (startGame runs before that, with nothing waiting).
 */
let dropAim: () => void = () => {};
/** Ends drawing the marathon's route (set where the drawing is; a no-op before): a city loaded mid-draw starts with no drawing mode on. */
let endDrawing: () => void = () => {};
/**
 * `view`: the camera view the city was saved with (persistence/savedView.ts), for the player's own loaded cities
 * only; none (a new city, the tutorial, the showcase, an old save) centres the map as before.
 */
function startGame(world: World, behindTitle = false, view: SavedView | null = null): void {
  dropAim();
  endDrawing();
  if (titleUp && !behindTitle) closeTitle();
  if (!behindTitle) autosaveHeld = false;       // the player started or loaded a city: it is theirs to save
  if (tourPreview) { tourPreview = false; tour.stop(); }
  if (world.bigEvent) cleanLoadedBigEvent(world);   // a big event under way in the save carries on (a debug-only kind only with ?debug=true)
  state.world     = world;
  if (!behindTitle) { setInPractice(titleStore, isPractice(world)); if (!isPractice(world)) realCity = null; }
  cityStartedAt   = performance.now();
  state.history   = new CommandHistory(world);
  // Systems carry per-game state, so every new or loaded world gets a fresh set.
  const sim = createSystems();
  state.transit = sim.transit;
  state.sim = sim;
  state.seenChanges = 0;
  state.politics = sim.systems.find((s): s is PoliticsSystem => s instanceof PoliticsSystem);
  // Settle traffic now, while the city is loading, rather than on the first
  // traffic tick: that pass is the costliest of the game (~20 ms on a big
  // city), and roads show their traffic from the first frame.
  sim.transit.recompute(world);
  // A city saved while paused may hold coverage from before its last edits.
  refreshCoverage(world, sim);
  state.scheduler = new Scheduler(world, sim.systems);
  // A tick's work is spread over the frames before the next one (sim/Scheduler.ts); an edit, an undo or a save
  // finishes the tick in hand first. ?spread=off runs each tick in one frame, as before, to compare.
  state.scheduler.spread = SPREAD_TICKS;
  state.scheduler.editsFinishTick = EDITS_WAIT; state.history.beforeChange = () => state.scheduler.beforeEdit();
  syncSpeedButtons();
  autosave.reset();
  toastPanel.setWorld(world);
  pcFloat.setWorld(world);
  milestoneBanner.setWorld(world);
  watchResults(world);
  unlockNews.setWorld(world);
  requestFeedback.setWorld(world);
  tips.setWorld(world);
  watchCapstones(world);
  if (view) applyView(camera, view, world.grid.width, world.grid.height);
  else {
    // A phone starts closer in (mobile audit A9): about 30 px a tile (was 40: too close, everyone pinched out), not the 24 px a fingertip cannot place on.
    if (typeof matchMedia === 'function' && matchMedia('(pointer: coarse)').matches && Math.min(window.innerWidth, window.innerHeight) < 600) camera.zoom = Math.max(camera.minZoom, Math.min(camera.maxZoom, 30 / TILE_SIZE));
    // A city with land still to buy (sim/annex.ts) opens on the land it owns.
    const home = world.annex ? annexPlots(world).find((q) => q.owned) : undefined;
    if (home) camera.centerOnTile(home.tile % world.grid.width, Math.floor(home.tile / world.grid.width));
    else camera.centerOnTile(world.grid.width / 2, world.grid.height / 2);
    // Once the HUD is laid out (and the title gone), a new city turns to the end of its highway.
    const end = roadEnds.get(world);
    if (end !== undefined) requestAnimationFrame(() => { if (state.world === world) showRoadEnd(world, end); });
  }
  landPanel.setView(false);
  tutorial.attach(world, camera);
  document.getElementById('hint')?.classList.remove('hidden');
  if (!behindTitle) {
    showLoadNotes(world);
    for (const notice of afterTitle.splice(0)) notice();
  }
}

/** Each new city's highway end (the tile the player builds on from), for its opening view. */
const roadEnds = new WeakMap<World, number>();
function noteRoadEnd(world: World, highway: number[]): void {
  // An island has no highway: it opens where the freeway's crossing comes ashore, for the player to bridge.
  const end = highway.at(-1) ?? (world.annex ? world.connections.map((c) => crossingFrom(world, c)).find((line) => line.length > 0)?.at(-1) : undefined);
  if (end !== undefined) roadEnds.set(world, end);
}

/** Open on the road's end, clear of the HUD, the toolbar, the first toast and the tutorial card, with the owned land (the whole map if all of it is) filling the screen. */
function showRoadEnd(world: World, end: number): void {
  const mask = ownedMask(world);
  const width = world.grid.width, w = camera.viewportW, h = camera.viewportH;
  let sx = 0, sy = 0, n = 0;
  if (mask) for (let i = 0; i < mask.length; i++) if (mask[i]) { sx += i % width; sy += Math.floor(i / width); n++; }
  if (n === 0) { sx = width / 2; sy = world.grid.height / 2; n = 1; }
  // A desktop's panels are round the edges: the middle of the screen is clear.
  let clear = { left: w * 0.2, top: h * 0.25, right: w * 0.8, bottom: h * 0.75 };
  if (document.body.classList.contains('hud-touch')) {
    const box = (id: string): DOMRect | null => { const r = document.getElementById(id)?.getBoundingClientRect(); return r && r.width ? r : null; };
    const stats = box('citystats'), bar = box('toolbar');
    // Below the HUD (on a landscape phone it is off to one side), left of the open toolbar, above the toast and music.
    const toast = box('toast-container');   // the first-plot toast, shown by now: taller in some languages and widths
    const card = box('tutorial-card') ?? box('checklist-card');
    const under = toast && toast.height && toast.top > h / 3 ? Math.min(h - 150, toast.top) : h - 150;
    const floor = card && card.top > h / 3 ? Math.min(under, card.top) : under;
    clear = { left: 24, top: (w > h ? 56 : stats?.bottom ?? 120) + 24, right: (bar ? bar.left : w) - 24, bottom: floor - 24 };
  }
  camera.zoom = Math.max(camera.zoom, 1);
  const tile = (tx: number, ty: number) => Projection.tileToWorld(tx + 0.5, ty + 0.5);
  const c = startCentre(tile(end % width, Math.floor(end / width)), tile(sx / n, sy / n), { w, h }, clear, camera.zoom);
  camera.x = c.x - w / (2 * camera.zoom);
  camera.y = c.y - h / (2 * camera.zoom);
  tutorial.cameraPlaced(camera);
}

/** Put the camera back where `world` was saved, if its save kept a view (Continue over the player's own city, toured behind the title). */
function restoreView(world: World): void {
  const view = savedViewOf(world);
  if (view) applyView(camera, view, world.grid.width, world.grid.height);
}

/** Tell the player, once, what upgrading their old save changed (never for the title's showcase). */
function showLoadNotes(world: World): void {
  if (world.loadNotes.stationsRebuilt) {
    toastPanel.showToast(t('ui.toast.stationsRebuiltTitle'), t('ui.toast.stationsRebuilt', { n: world.loadNotes.stationsRebuilt }), 'info');
  }
  if (world.loadNotes.freewayPiecesRemoved) {
    toastPanel.showToast(t('ui.toast.freewayPiecesTitle'), t('ui.toast.freewayPieces', { n: world.loadNotes.freewayPiecesRemoved, money: formatMoney(world.loadNotes.freewayPiecesRefund ?? 0) }), 'info');
  }
  const { freewayDiamondsConverted: made, freewayDiamondsRemoved: gone } = world.loadNotes;
  if (made || gone) {
    const parts = [
      made ? t('ui.toast.freewayDiamondsConverted', { n: made }) : '',
      gone ? t('ui.toast.freewayDiamondsRemoved', { n: gone, money: formatMoney(world.loadNotes.freewayDiamondsRefund ?? 0) }) : '',
    ];
    toastPanel.showToast(t('ui.toast.freewayDiamondsTitle'), parts.filter(Boolean).join(' '), 'info');
  }
  world.loadNotes = {};
}

const saveLoadPanel = new SaveLoadPanel(
  manager,
  () => state.world,
  (world) => confirmReplace('load', () => startGame(world, false, savedViewOf(world))),
  // A Save also refreshes the autosave, so a refresh right after it reopens what was saved (owner, 2026-12-07).
  (world, slot, name) => saveToSlot(manager, world === state.world && !titleUp && !autosaveHeld ? autosave : null, world, slot, name),
);

// ── Tutorial (TUTORIAL_DESIGN.md) ─────────────────────────────────────────────
// A guided first city: one goal at a time on a card, the toolbar button for it
// pulsing, and a ghost on the map where the step has a spot.
const tutorial = new Tutorial({
  onPoint: (keys) => {
    toolbar.setPulse(keys);
    hudCollapse.reveal(keys);
    document.querySelectorAll('#speedbar .speed[data-speed="2"], #speedbar .speed[data-speed="3"]').forEach(b => b.classList.toggle('tut-pulse', keys.includes('speed')));
    document.getElementById('demand-chart-wrap')?.classList.toggle('tut-pulse', keys.includes('demand'));
    document.getElementById('stat-money')?.parentElement?.classList.toggle('tut-pulse', keys.includes('money'));
  },
  // Paused behind the last card, with the view the steps opened put away; 1× when the player carries on.
  onEnding: () => {
    setSpeed(1);
    setSpeed(0);
    setTool('none');
    if (overlay !== 'none') toggleOverlay(overlay);
  },
  onNewCity: () => newGameDialog.show(),
  onKeep: () => setSpeed(1),
  canGoBack: () => isPractice(state.world) && realCity !== null,
  onBack: () => void backToMyCity(),
});
const checklist = new ChecklistCard(titleStore);
// The first city's tips (ui/Tips.ts). The jam one opens the Traffic view when clicked, the fair's and the marathon's the Requests panel they are in.
const TIP_CLICK: Partial<Record<TipId, () => void>> = {
  jam: () => { if (overlay !== 'traffic') toggleOverlay('traffic'); },
  fair: () => { if (!requestLog.isOpen) togglePanel('requests'); },
  marathon: () => { if (!requestLog.isOpen) togglePanel('requests'); },
};
const tips = new Tips(titleStore, (id) => toastPanel.showToast(t(id === 'fair' ? 'ui.fair.title' : id === 'marathon' ? 'ui.marathon.title' : 'ui.tips.title'), t('ui.tips.' + id), 'info', undefined,
  { ms: 20000, full: true, keep: true, onClick: TIP_CLICK[id] }), () => !titleUp && !marathonDrawing);   // no tips while drawing the marathon's route
/** Never dimmed in the practice town, besides what the cards have introduced: the camera, Undo and the Menu. */
const ALWAYS_BRIGHT = ['view', 'undo', 'new', 'save', 'load', 'tutorial'];
// The city the zone setting was last chosen for. Checked each frame: the first city starts before the toolbar exists.
let zoneWorld: World | null = null;
function dimToolbar(): void {
  if (state.world !== zoneWorld) {
    zoneWorld = state.world;
    zoneMode = zoneModeFor(isPractice(zoneWorld));
    toolbar.setZoneMode(zoneMode);
  }
  const bright = titleUp ? null : brightKeys(state.world);
  if (bright) for (const key of ALWAYS_BRIGHT) bright.add(key);
  toolbar.setBright(bright);
}
// The practice town's street card asks for a whole marked grid: if the screen or the card hides some of it (a
// phone), the view opens out to show it above the card. Once, when the card comes up.
let gridShownFor: World | null = null;
function showPracticeGrid(): void {
  const world = state.world, at = world.tutorial;
  if (titleUp || at?.v !== 2 || PRACTICE_STEPS[at.step]?.id !== 'start' || gridShownFor === world) return;
  const card = document.getElementById('tutorial-card')?.getBoundingClientRect(), path = streetGrid(world)?.path;
  if (!card?.height || !path || path.length < 2) return;
  gridShownFor = world;
  // With the tile it starts from (the highway's end), so the player sees where to begin.
  const tiles = [...path, [2 * path[0][0] - path[1][0], 2 * path[0][1] - path[1][1]]];
  const xs = tiles.map((p) => p[0]), ys = tiles.map((p) => p[1]);
  const low = Projection.tileToWorld(Math.min(...xs), Math.min(...ys)), high = Projection.tileToWorld(Math.max(...xs) + 1, Math.max(...ys) + 1);
  const stats = document.getElementById('citystats')?.getBoundingClientRect();
  const view = fitView({ left: low.x, top: low.y, right: high.x, bottom: high.y },
    { left: 8, top: (stats?.bottom ?? 56) + 8, right: camera.viewportW - 8, bottom: card.top - 8 }, camera, GRID_MIN_TILE_PX / TILE_SIZE);
  if (!view) return;
  Object.assign(camera, view);
  tutorial.cameraPlaced(camera);
}
/** The smallest a tile gets when the grid is fitted to the screen: a finger can still draw along it. */
const GRID_MIN_TILE_PX = 24;
/** Start the tutorial city (its own map; a small default one until that map exists). */
async function startTutorial(): Promise<void> {
  let world: World;
  try {
    const res = await fetch(import.meta.env.BASE_URL + TUTORIAL_PATH);
    if (!res.ok) throw new Error(String(res.status));
    world = manager.importGame(await res.text());
  } catch {
    // The map would not load (offline?): a small plain map still teaches the basics.
    world = new World(64, 64, 7, { vegAmount: 'low' });
  }
  if (!world.tutorial) beginTutorial(world);
  if (isPractice(world) && !await keepRealCity()) return;
  // Open where the first street starts: on a phone the middle of the map has the highway off the screen.
  const path = streetPath(world)?.path;
  if (path && path.length > 1) {
    // A few tiles back down the highway from the first free one, so the road itself is in view.
    const back = (i: 0 | 1): number => path[0][i] - 4 * (path[1][i] - path[0][i]);
    roadEnds.set(world, back(1) * world.grid.width + back(0));
  }
  startGame(world);
  setSpeed(1);
  if (isPractice(world)) void autosave.saveNow();   // so a reload this second still finds it
}

/** Before the practice town takes the screen: put the player's city away. False: it could not be saved, so stay. */
async function keepRealCity(): Promise<boolean> {
  if (!titleUp && isPractice(state.world)) return true;   // starting the practice again: already put away
  const real = titleUp ? savedWorld : state.world;
  realCity = real && !isPractice(real) && atRisk() ? real : null;
  if (!realCity || titleUp || autosaveHeld) return true;
  try { await manager.saveGame(realCity, AUTOSAVE_SLOT, AUTOSAVE_NAME); } catch (err) {
    console.warn('Could not put the city away:', err);
    toastPanel.showToast(t('ui.toast.autosaveFailedTitle'), t('ui.toast.autosaveFailed'), 'alert');
    return false;
  }
  clearLeaveSave(titleStore);
  return true;
}

/** Out of the practice town, into the player's city as they left it. The practice town stays in its own slot. */
async function backToMyCity(): Promise<void> {
  await autosave.saveNow();
  let real: World | null = null;
  try { real = await manager.loadGame(AUTOSAVE_SLOT, AUTOSAVE_BACKUP_SLOT); } catch (err) { console.warn('Could not load the city to go back to:', err); }
  if (!real) { toastPanel.showToast(t('ui.toast.savedCityUnreadableTitle'), t('ui.toast.savedCityUnreadable'), 'alert'); return; }
  startGame(real, false, savedViewOf(real));
  setSpeed(1);
  showLoadNotes(real);
}

/** Whether the player has built anything in `world` (a highway the map came with does not count). */
function hasBuilt(world: World): boolean {
  if (world.index.zonedCount > 0) return true;
  const { roadClass, building, rail } = world.layers;
  for (let i = 0; i < building.length; i++) {
    if (building[i] !== 0 || rail[i] !== 0 || isAccessRoad(roadClass[i])) return true;
  }
  return false;
}
// Starting a new city, the tutorial or a loaded one replaces the city in play (and the autosave then
// saves over it), so ask first if the player has built anything.
/** Cities made this session: until edited there is nothing of the player's to lose (their country roads aside). */
const madeHere = new WeakSet<World>();
function atRisk(): boolean {
  if (!titleUp && isPractice(state.world)) return realCity !== null;   // the practice town itself is never at risk
  const world = titleUp ? savedWorld : state.world;   // behind the title the city at risk is the player's saved one
  if (!world || isPractice(world) || !hasBuilt(world)) return false;
  return !(madeHere.has(world) && world === state.world && state.history.changes === 0);
}
const replaceModal = document.getElementById('tutorial-modal')!;
const REPLACE_TEXT = {
  newCity: { title: 'ui.replaceCity.newTitle', body: 'ui.replaceCity.newBody', start: 'ui.replaceCity.newStart' },
  load: { title: 'ui.replaceCity.loadTitle', body: 'ui.replaceCity.loadBody', start: 'ui.replaceCity.loadStart' },
} as const;
let replaceWith: (() => void) | null = null;
function confirmReplace(kind: keyof typeof REPLACE_TEXT, go: () => void): void {
  if (!atRisk()) { go(); return; }
  replaceWith = go;
  const set = (selector: string, key: (typeof REPLACE_TEXT)[keyof typeof REPLACE_TEXT]['title' | 'body' | 'start']): void => {
    const el = replaceModal.querySelector<HTMLElement>(selector)!;
    el.dataset.i18n = key;   // so a change of language keeps the right words
    el.textContent = t(key);
  };
  set('h2', REPLACE_TEXT[kind].title); set('.modal-text', REPLACE_TEXT[kind].body); set('#tutorial-start', REPLACE_TEXT[kind].start);
  replaceModal.classList.remove('hidden');
  (document.getElementById('tutorial-cancel') as HTMLButtonElement).focus();
}
// The practice town has its own save slot, so starting it replaces nothing.
function askTutorial(): void { void startTutorial(); }
const closeReplace = (): void => { replaceWith = null; replaceModal.classList.add('hidden'); };
document.getElementById('tutorial-cancel')!.addEventListener('click', closeReplace);
document.getElementById('tutorial-start')!.addEventListener('click', () => { const go = replaceWith; closeReplace(); go?.(); });
replaceModal.addEventListener('click', (e) => { if (e.target === replaceModal) closeReplace(); });

// After the player places a capstone: offer to bulldoze the small buildings it replaces (TODO.md cc).
// A redo places it again without asking; the bulldoze step is redone on its own.
const capstoneClear = new CapstoneClearDialog(() => { dropAim(); return state.history; }, (title, text, type) => toastPanel.showToast(title, text, type));
// ?debug=true: lay a test freeway (src/sim/freewayDemo.ts) at the map centre, or at (x, y), to look at the art.
if (DEBUG) (window as unknown as { layTestFreeway: (x?: number, y?: number) => number }).layTestFreeway = (x, y) =>
  layTestFreeway(state.world, x ?? Math.floor(state.world.grid.width / 2), y ?? Math.floor(state.world.grid.height / 2));
let redoing = false;
const redo = (): void => { redoing = true; try { const why = state.history.redo(); if (why) notifyRejected(why); } finally { redoing = false; } };
const onCapstonePlaced = (p: { kind: number }): void => {
  if (redoing || !isCapstone(p.kind)) return;
  const w = state.world;
  setTimeout(() => capstoneClear.offer(w, p.kind), 0);   // after the placement, and the history step, are done
};
let clearWorld: World | null = null;
function watchCapstones(world: World): void {
  clearWorld?.events.off('buildingPlaced', onCapstonePlaced as never);
  capstoneClear.hide();
  clearWorld = world;
  world.events.on('buildingPlaced', onCapstonePlaced as never);
}

const newGameDialog = new NewGameDialog((opts) => confirmReplace('newCity', () => {
  const world = opts.blank
    ? blankWorld(opts.width, opts.height, opts.seed)
    : new World(opts.width, opts.height, opts.seed, { waterAmount: opts.waterAmount, vegAmount: opts.vegAmount, mapType: opts.mapType, ...(opts.countryside ? { countryside: opts.countryside } : {}) });
  if (!opts.blank) world.startDay = BALANCE.calendar.newGameStartDay;   // spring; the tutorial keeps 1 Jan
  madeHere.add(world);
  if (!opts.blank) noteRoadEnd(world, startAnnex(world));   // one plot owned (not with ?annex=off), the highway laid from the edge
  if (!opts.blank) giveChecklist(world, titleStore);
  startGame(world);
  // Once for each new city with land to buy: why the land round it is dimmed, and that its price is something to save toward
  // (PM 2026-12-24). A click opens the Land view.
  if (world.annex) toastPanel.showToast(t('ui.toast.firstPlotTitle'), t('ui.toast.firstPlot'), 'info', undefined, { ms: 25000, full: true, keep: true, onClick: () => { if (state.world === world && overlay !== 'land') toggleOverlay('land'); } });
}));

// Start with the default world so everything below has a world to point at.
// If an autosave exists it replaces this as soon as it has loaded (see the
// bottom of this file); the frame loop does not start until then.
// (`true`: if the title screen is up, it stays up.)
const firstWorld = new World(256, 256, 42, { vegAmount: 'low' });
firstWorld.startDay = BALANCE.calendar.newGameStartDay;
madeHere.add(firstWorld);
noteRoadEnd(firstWorld, startAnnex(firstWorld));   // a new city like any other, if the player ends up in it (no save, no title)
startGame(firstWorld, true);

// ── Input ─────────────────────────────────────────────────────────────────────

let currentTool: Tool = 'none';
let hoverTile: { tx: number; ty: number } | null = null;
/** The last tile the pointer was over on the map (it stays when the pointer leaves for a button). */
let lastMapTile: { tx: number; ty: number } | null = null;
// At most one overlay is shown at a time.
type Overlay = 'none' | 'traffic' | 'vibe' | 'school' | 'health' | 'police' | 'fireCover' | 'landValue' | 'land';
let overlay: Overlay = 'none';
/** Placing a service opens its coverage view (ui/toolView.ts). */
const toolView = new ToolView();

// A refused click or drag says why, at most once every few seconds per reason
// (a drag stroke can be refused on every tile it crosses).
const REJECT_TOAST_MS = 4000;
const lastRejectToast: Record<string, number> = {};
function notifyRejected(reason: FailReason): void {
  sfx.refused();
  const now = performance.now();
  if (now - (lastRejectToast[reason] ?? -Infinity) < REJECT_TOAST_MS) return;
  lastRejectToast[reason] = now;
  // A freeway point still locked: say when it opens, and that the town does not need it (an island's only link).
  const lockedUntil = reason === 'reservedFreeway' ? freewayLockAt(state.world, hoverTile ? state.world.grid.idx(hoverTile.tx, hoverTile.ty) : null) : 0;
  if (lockedUntil) {
    toastPanel.showToast(t('ui.toast.cantBuildTitle'), t('ui.toast.reservedFreewayLocked', { n: lockedUntil.toLocaleString('en-US') }), 'warning', undefined, { ms: 15000, full: true });
    return;
  }
  toastPanel.showToast(
    t('ui.toast.cantBuildTitle'),
    reason.startsWith('needs') ? t(`ui.toast.${reason as LandmarkNeed}`, landmarkNeedParams(buildingKindForTool(currentTool) ?? -1)) : t(reason === 'funds' ? 'ui.toast.noFunds' : reason === 'noWater' ? 'ui.toast.needsWater' : reason === 'notOpenWater' ? 'ui.toast.needsOpenWater' : reason === 'alreadyBuilt' ? 'ui.toast.onePerCity' : reason === 'locked' ? 'ui.toast.lockedBuilding' : reason === 'reservedHighway' ? 'ui.toast.reservedHighway' : reason === 'reservedFreeway' ? 'ui.toast.reservedFreeway' : reason === 'reservedRail' ? 'ui.toast.reservedRail' : reason === 'unowned' ? 'ui.toast.unowned' : reason === 'eventOn' ? (state.world.bigEvent?.kind === 'marathon' ? 'ui.toast.raceOn' : 'ui.toast.eventOn') : 'ui.toast.noPoliticalCapital', reason === 'locked' ? { n: capstoneLocks.need(currentTool).toLocaleString('en-US') } : undefined),
    'warning',
  );
}

// Road tools: 'manual' = drag to draw, 'auto' = click a start, click an end.
// Set by the switch in the toolbar's Roads fly-out (wired up below).
let roadMode: RoadMode = loadRoadMode();
// Zone tools: 'drag' = paint tile by tile, 'fill' = click beside a road to zone
// the lots along it. Set by the switch in the toolbar's Zones fly-out.
let zoneMode: ZoneMode = loadZoneMode();

const input = new InputController(
  canvas,
  camera,
  () => state.world,
  () => state.history,
  () => currentTool,
  (tile) => { hoverTile = tile; if (tile) lastMapTile = tile; },
  (reason) => notifyRejected(reason),
  () => roadMode,
  () => zoneMode,
);
// The marathon's finish arch: pressed while it may move (preparing, the break), it
// follows the pointer along the course, snapping to the finish spots, with a label over it saying what is near
// (stations in walking distance, few could reach it); it is put down where the pointer lifts, or stays put if there
// is no spot there. Within about a finger's width of the arch (a mouse: a little less), at any zoom.
const finishTip = document.createElement('div');
finishTip.className = 'toast info mara-drag-tip';
finishTip.hidden = true;
document.body.appendChild(finishTip);
function showFinishTip(): void {
  const w = state.world, k = finishDragAt(w), tiles = courseOf(w);
  if (k === null || !tiles) { finishTip.hidden = true; return; }
  const at = k >= 0 ? tiles[k] : finishTile(w), W = w.grid.width;
  if (at < 0) { finishTip.hidden = true; return; }
  const words = k >= 0 ? finishLines(finishPreview(w, k), cityHasStations(w)) : ['⚠ ' + t('ui.marathon.finish.noSpot')];
  finishTip.replaceChildren(...words.map((s) => { const d = document.createElement('div'); d.textContent = s; return d; }));
  // Above the arch, clear of the finger; kept on the screen (below the arch if there is no room above).
  finishTip.hidden = false;
  // Over the drag art (render/clay/marathonDrag.ts): the badge arch at the spot, or the "can't drop" badge at the pointer.
  const spot = k >= 0 ? at : (marathonView(w)?.finish?.pointer ?? at), ts = TILE_SIZE * camera.zoom;
  const r = canvas.getBoundingClientRect(), p = camera.worldToScreen((spot % W + 0.5) * TILE_SIZE, (Math.floor(spot / W) + 0.5) * TILE_SIZE);
  const tw = finishTip.offsetWidth, th = finishTip.offsetHeight, x = r.left + p.sx, y = r.top + p.sy;
  const above = y - dragHeight(ts, k >= 0) - th, top = above >= 8 ? above : y + ts / 2 + 40;
  finishTip.style.left = `${Math.round(Math.max(16, Math.min(window.innerWidth - 16 - tw, x - tw / 2)))}px`;
  finishTip.style.top = `${Math.round(Math.min(window.innerHeight - 8 - th, top))}px`;
}
// The marathon's route drawing (sim/marathonDraw.ts, ui/MarathonDrawBar.ts). Draw a route on the card
// closes the Requests panel and puts the drawing bar up: a tap on a road adds a point (on the loop's line, a point
// there, between the two it joins), a press on a point picks it up to move it (a tap on it removes it), a drag
// anywhere else pans and two fingers zoom as ever. A refused point says why beside it for a moment.
let marathonDrawing = false;
const drawBarEl = document.createElement('div');
drawBarEl.className = 'mara-draw-bar';
drawBarEl.id = 'mara-draw-bar';
let drawDetails = false;
drawBarEl.hidden = true;
document.body.appendChild(drawBarEl);
let drawBarShown = '';
const drawTip = document.createElement('div');
drawTip.className = 'toast info mara-drag-tip';
drawTip.hidden = true;
document.body.appendChild(drawTip);
let drawTipTimer = 0;
/** Say `text` above tile `at` for a moment; `refused`: mark the tile on the map too (graphics' red cross). */
function showDrawTip(at: number, text: string, refused = false): void {
  if (refused) setDraftFlash(state.world, at);
  const W = state.world.grid.width, r = canvas.getBoundingClientRect();
  const p = camera.worldToScreen((at % W + 0.5) * TILE_SIZE, (Math.floor(at / W) + 0.5) * TILE_SIZE);
  drawTip.textContent = text;
  drawTip.hidden = false;
  const tw = drawTip.offsetWidth, th = drawTip.offsetHeight, x = r.left + p.sx, y = r.top + p.sy;
  const above = y - 36 - th, top = above >= 8 ? above : y + 36;
  drawTip.style.left = `${Math.round(Math.max(16, Math.min(window.innerWidth - 16 - tw, x - tw / 2)))}px`;
  drawTip.style.top = `${Math.round(Math.min(window.innerHeight - 8 - th, top))}px`;
  window.clearTimeout(drawTipTimer);
  drawTipTimer = window.setTimeout(() => { drawTip.hidden = true; setDraftFlash(state.world, null); }, 2600);
}
const SUGGEST_ORDER: RouteSize[] = ['medium', 'long', 'short'];
let suggestNext = 0;
function startDrawing(): void {
  requestLog.close();
  setTool('none');
  marathonDrawing = true;
  document.body.classList.add('mara-drawing');
  hudCollapse.setDrawing(true);
  drawBarShown = '';
  drawDetails = false;
  const r = drawnRoute(state.world);
  if (r && r.tiles.length > 1) queueMicrotask(() => { updateDrawBar(); showDrawn(r.tiles); });
}
/**
 * The map left clear while drawing: below the stats box, above the drawing bar, left of the toolbar when it is out.
 * In canvas pixels.
 */
function drawFreeArea(): { left: number; top: number; right: number; bottom: number } {
  const c = canvas.getBoundingClientRect(), m = 12;
  const area = { left: m, top: m, right: c.width - m, bottom: c.height - m };
  const rect = (el: Element | null) => { const r = el?.getBoundingClientRect(); return r && r.width > 0 && r.height > 0 ? r : null; };
  const stats = rect(document.getElementById('citystats')), bar = rect(drawBarEl.hidden ? null : drawBarEl), tools = rect(document.getElementById('hud-right'));
  if (stats && stats.width > c.width / 2) area.top = Math.max(area.top, stats.bottom - c.top + m);
  // On a phone the toolbar is a full-width block over the top (stats, then the pan and menu buttons): below all of it.
  if (tools && tools.width > c.width / 2) area.top = Math.max(area.top, tools.bottom - c.top + m);
  if (bar) area.bottom = Math.min(area.bottom, bar.top - c.top - m);
  if (tools && tools.width < c.width / 2 && tools.left > c.width / 2) area.right = Math.min(area.right, tools.left - c.left - m);
  return area;
}
/** Show a drawn loop: all of it if it fits at the zoom allowed, else its start in the middle and as much as fits. */
function showDrawn(tiles: readonly number[]): void {
  const W = state.world.grid.width, area = drawFreeArea();
  // The handles, the start's flag and its tick keep their size on screen whatever the zoom (render/marathonDraw.ts):
  // leave room for them, or on a phone the route fits but point 1 and the start hang off the edge. Only on a narrow
  // screen: a wide one has the room already and frames as before.
  const room = area.right - area.left < 600 ? Math.round(handleRadius() * 2.5) : 0;
  area.left += room; area.right -= room; area.top += room; area.bottom -= room;
  if (area.right - area.left < 60 || area.bottom - area.top < 60 || tiles.length === 0) return;
  let x0 = Infinity, y0 = Infinity, x1 = -Infinity, y1 = -Infinity;
  for (const i of tiles) { const x = i % W, y = Math.floor(i / W); x0 = Math.min(x0, x); y0 = Math.min(y0, y); x1 = Math.max(x1, x); y1 = Math.max(y1, y); }
  const pad = 2, a = Projection.tileToWorld(x0 - pad, y0 - pad), b = Projection.tileToWorld(x1 + 1 + pad, y1 + 1 + pad);
  const fit = Math.min((area.right - area.left) / (b.x - a.x), (area.bottom - area.top) / (b.y - a.y));
  // All of it if it fits at the usual zoom limit (zooming out, never in); else the start in the middle of the clear part.
  const all = fit >= camera.minZoom;
  camera.zoom = Math.max(camera.minZoom, Math.min(camera.zoom, fit));
  const s = tiles[0], at = all ? { x: (a.x + b.x) / 2, y: (a.y + b.y) / 2 } : { x: (s % W + 0.5) * TILE_SIZE, y: (Math.floor(s / W) + 0.5) * TILE_SIZE };
  camera.x = at.x - (area.left + area.right) / (2 * camera.zoom);
  camera.y = at.y - (area.top + area.bottom) / (2 * camera.zoom);
  state.world.grid.markDirty(0, 0);
}
function stopDrawing(): void {
  marathonDrawing = false;
  document.body.classList.remove('mara-drawing');
  hudCollapse.setDrawing(false);
  drawBarEl.hidden = true;
  drawTip.hidden = true;
  setDraftDrag(state.world, null);
  setDraftFlash(state.world, null);
}
endDrawing = () => { if (marathonDrawing) stopDrawing(); };
const drawActions = {
  details: () => { drawDetails = !drawDetails; },
  undo: () => { undoDraft(state.world); },
  clear: () => { clearDraftPoints(state.world); },
  suggest: () => {
    const w = state.world;
    if (suggestDraft(w, SUGGEST_ORDER[suggestNext++ % SUGGEST_ORDER.length])) { const r = drawnRoute(w); if (r) showDrawn(r.tiles); }
  },
  bid: () => {
    state.scheduler.finishTick();
    if (bidBigEvent(state.world, 'marathon', { points: [...draftPoints(state.world)] })) stopDrawing();
  },
  done: () => stopDrawing(),
};
/** The drawing bar, redrawn when what it says changes. */
function updateDrawBar(): void {
  if (!marathonDrawing) return;
  const look = { slim: hudCollapse.phoneSized(), details: drawDetails };
  const sig = drawBarSig(state.world, look);
  if (sig !== drawBarShown) { drawBarShown = sig; drawBarEl.replaceChildren(drawBar(state.world, drawActions, look)); }
  drawBarEl.hidden = false;
}
/** The point under screen point (sx, sy): within about a finger's width (a mouse: less), the lower number winning. */
function drawPointAt(sx: number, sy: number, touch: boolean): number {
  const pts = draftPoints(state.world), W = state.world.grid.width, reach = touch ? 22 : 12;
  let best = -1, bd = reach + 0.5;
  for (let k = 0; k < pts.length; k++) {
    const p = camera.worldToScreen((pts[k] % W + 0.5) * TILE_SIZE, (Math.floor(pts[k] / W) + 0.5) * TILE_SIZE);
    const d = Math.hypot(p.sx - sx, p.sy - sy);
    if (d < bd - 0.5) { bd = d; best = k; }   // the nearest; within half a pixel, the lower number (drawn on top)
  }
  return best;
}
input.tapHook = (tile) => {
  if (!marathonDrawing) return false;
  const w = state.world, W = w.grid.width, at = tile.ty * W + tile.tx;
  // On the loop's line (within a tile): a point there, between the two points it joins.
  const r = drawnRoute(w);
  let insert: number | undefined;
  if (r && r.tiles.length > 1) {
    let best = -1, bd = 2;
    r.tiles.forEach((t, k) => { const d = Math.max(Math.abs(t % W - tile.tx), Math.abs(Math.floor(t / W) - tile.ty)); if (d < bd) { bd = d; best = k; } });
    if (best >= 0) {
      const pos = draftPoints(w).map((p) => r.tiles.indexOf(p));
      insert = pos.filter((q) => q >= 0 && q <= best).length;
      const res = addDraftPoint(w, r.tiles[best], insert);
      if (!res.ok) showDrawTip(r.tiles[best], drawWhy(res.refusal), true);
      return true;
    }
  }
  const res = addDraftPoint(w, at);
  if (!res.ok) showDrawTip(at, drawWhy(res.refusal), true);
  return true;
};
input.grab = (sx, sy, touch) => {
  const w = state.world;
  if (marathonDrawing) {
    const k = drawPointAt(sx, sy, touch);
    if (k < 0) return null;   // a tap adds a point, a drag pans
    const W = w.grid.width, H = w.grid.height, start = draftPoints(w)[k];
    const idx = (p: { tx: number; ty: number }) => Math.max(0, Math.min(H - 1, p.ty)) * W + Math.max(0, Math.min(W - 1, p.tx));
    let moved = false;
    canvas.style.cursor = 'grabbing';
    const end = (): void => { setDraftDrag(w, null); canvas.style.cursor = ''; };
    return {
      move: (p) => {
        const tile = idx(p);
        if (tile !== start) moved = true;
        if (!moved) return;
        setDraftDrag(w, { k, tile });
        // Words above the finger: why it can't go here, or the loop it makes.
        const s = snapPoint(w, tile), r = drawnRoute(w);
        if ('refusal' in s) showDrawTip(tile, drawWhy(s.refusal));
        else if (r && !r.ok && r.refusal && r.refusal !== 'fewPoints') showDrawTip(s.tile, drawWhy(r.refusal));
        else if (r && r.size) showDrawTip(s.tile, t('ui.marathon.draw.length', { n: r.length, size: t('ui.marathon.size.' + r.size), min: MARATHON_DRAW.lengthMin, max: MARATHON_DRAW.lengthMax }));
      },
      drop: (p) => {
        end();
        if (!moved) { removeDraftPoint(w, k); return; }   // a tap on a point removes it
        const at = idx(p), res = moveDraftPoint(w, k, at);
        if (!res.ok) showDrawTip(at, drawWhy(res.refusal), true); else drawTip.hidden = true;
      },
      cancel: end,
    };
  }
  if (!canMoveFinish(w)) return null;
  const at = finishTile(w);
  if (at < 0) return null;
  const W = w.grid.width, H = w.grid.height, { tx, ty } = camera.screenToTile(sx, sy);
  const reach = Math.max(1, Math.ceil((touch ? 28 : 18) / (TILE_SIZE * camera.zoom)));
  if (Math.max(Math.abs(tx - at % W), Math.abs(ty - Math.floor(at / W))) > reach) return null;
  const idx = (p: { tx: number; ty: number }) => Math.max(0, Math.min(H - 1, p.ty)) * W + Math.max(0, Math.min(W - 1, p.tx));
  const end = (): void => { setFinishDrag(w, null); finishTip.hidden = true; canvas.style.cursor = ''; };
  setFinishDrag(w, at);
  canvas.style.cursor = 'grabbing';
  showFinishTip();
  return {
    move: (p) => { setFinishDrag(w, idx(p)); showFinishTip(); },
    drop: (p) => { end(); state.scheduler.finishTick(); moveFinish(w, idx(p)); },   // no spot near: the arch stays
    cancel: end,
  };
};
// Focus markers (sim/markers.ts), ?debug=true only: the Focus tool and the bulldozer edit them,
// a panel lists them, and the tour can be previewed. A press or a scroll on the map stops the preview.
const markerPanel = DEBUG ? new MarkerPanel({
  getWorld: () => state.world,
  getHistory: () => { dropAim(); return state.history; },
  camera,
  placing: () => currentTool === 'focus',
  setPlacing: (on) => setTool(on ? 'focus' : 'none'),
  touring: () => tourPreview,
  setTouring: (on) => {
    tourPreview = on;
    if (on) tour.start(performance.now()); else tour.stop();
  },
}) : null;
if (DEBUG) {
  input.markerZoom = () => markerZoomOf(camera);
  const stopPreview = (): void => { if (tourPreview) { tourPreview = false; tour.stop(); } };
  canvas.addEventListener('pointerdown', stopPreview, true);
  canvas.addEventListener('wheel', stopPreview, { capture: true, passive: true });
}

// ── Event Listeners ───────────────────────────────────────────────────────────

const ordinancePanel = new OrdinancePanel(document.getElementById('game')!, () => state.world);
// The Landmarks picker (ui/LandmarkPanel.ts): the toolbar's Landmarks button calls openLandmarks().
const landmarkPanel = new LandmarkPanel(document.getElementById('game')!, () => state.world, (tool) => { setTool(tool); hudCollapse.toolInUse(); }, DEBUG);
landmarkPicker.open = () => togglePanel('landmarks');
// The toolbar's Landmarks button (ui/Toolbar.ts landmarkButton): shown from the first rung with a landmark, opens the picker.
// Only the released landmarks (BALANCE.landmarks.kinds `released`: Big City's five, owner 2026-12-12) are for every
// player; the rest are ?debug=true only: the picker does not list them and their tool is not armed (setTool).
landmarkButton.shown = () => landmarksShown(state.world, DEBUG);
landmarkButton.open = () => openLandmarks();

// Jumping to a place: a toast about somewhere, or a quest-log row, moves the
// camera there, and the place is outlined and blinks for a moment.
const ARRIVAL_MS = 2600;
let arrival: { x0: number; y0: number; x1: number; y1: number; at: number; tiles?: TilePoint[] } | null = null;
function focusArea(place: { x0: number; y0: number; x1: number; y1: number } & ClusterFields): void {
  camera.focusOn(place.x0, place.y0, place.x1, place.y1);
  arrival = { x0: place.x0, y0: place.y0, x1: place.x1, y1: place.y1, at: performance.now(), tiles: clusterTiles(place, state.world.grid.width) ?? undefined };
}
toastPanel.onGo = focusArea;
const requestLog = new RequestLog(document.getElementById('game')!, () => state.world, (req) => focusArea(req));
// The big events' cards in the quest log: the county fair (ui/FairCard.ts, sim/countyFair.ts) and the marathon
// (ui/MarathonCard.ts, sim/marathon.ts).
requestLog.extraCard = {
  sig: (w) => fairCardSig(w) + '#' + marathonCardSig(w),
  card: (w) => {
    const fair = fairCard(w, {
      bid: () => { state.scheduler.finishTick(); bidBigEvent(state.world, 'fair'); },
      place: () => { requestLog.close(); setTool('fairground'); hudCollapse.toolInUse(); },
      start: () => { state.scheduler.finishTick(); startBigEvent(state.world); },
    });
    const marathon = marathonCard(w, {
      draw: () => startDrawing(),
      start: () => { state.scheduler.finishTick(); startBigEvent(state.world); },
      show: (x, y) => showClear(x, y),
    });
    if (!marathon) return fair;
    if (!fair) return marathon;
    const both = document.createElement('div');
    both.append(fair, marathon);
    return both;
  },
};

// Where the pointer is over the map, for outlining the request whose badge it is on.
const pointer = { x: 0, y: 0, inside: false };
canvas.addEventListener('pointermove', (e) => {
  const r = canvas.getBoundingClientRect();
  pointer.x = e.clientX - r.left; pointer.y = e.clientY - r.top; pointer.inside = true;
});
canvas.addEventListener('pointerleave', () => { pointer.inside = false; });
// The tutorial's run-the-clock card: since when the game has been paused (null: running).
let pausedSince: number | null = null;
// The tutorial's "click a home" step: a click (not a drag) with Inspect on a home tile.
let pressAt: { x: number; y: number } | null = null;
canvas.addEventListener('pointerdown', (e) => { pressAt = { x: e.clientX, y: e.clientY }; });
canvas.addEventListener('pointerup', (e) => {
  if (!tutorial.active || !pressAt || currentTool !== 'inspect' || !e.isPrimary) return;
  if (Math.hypot(e.clientX - pressAt.x, e.clientY - pressAt.y) > 6) return;
  // From the tap itself: after a touch there is no hovered tile.
  const w = state.world, r = canvas.getBoundingClientRect(), { tx, ty } = camera.screenToTile(e.clientX - r.left, e.clientY - r.top);
  if (w.grid.inBounds(tx, ty) && w.layers.zone[w.grid.idx(tx, ty)] === ZONE_R) { tutorial.ui.inspectedHome = true; }
});

// A click (not a drag) with Inspect on a police or fire station, a school, a hospital or a park shows what it covers
// (owner, 2026-12-24), until the next click, another tool, or the card's ×. The pointer may move off to look.
let inspected: (BuiltReach & { world: World }) | null = null;
canvas.addEventListener('pointerup', (e) => {
  if (currentTool !== 'inspect' || !pressAt || !e.isPrimary || Math.hypot(e.clientX - pressAt.x, e.clientY - pressAt.y) > 6) return;
  const r = canvas.getBoundingClientRect(), at = camera.screenToTile(e.clientX - r.left, e.clientY - r.top);
  const b = builtReachAt(state.world, at.tx, at.ty);
  inspected = b && { ...b, world: state.world };
});
/** The tiles the clicked building covers now; null with none, or once it is gone (bulldozed, undone, another city). */
function inspectedReach(): Set<number> | null {
  if (!inspected) return null;
  const now = inspected.world === state.world ? builtReachAt(state.world, inspected.tx, inspected.ty) : null;
  if (now?.kind !== inspected.kind) { inspected = null; return null; }
  return cachedCoveragePreview(state.world, now.tx, now.ty, now.kind, now.rot);
}

/** The areas to outline this frame: where the camera just jumped (three blinks), and the request under the pointer. */
function areaHighlights(now: number): AreaHighlight[] {
  const out: AreaHighlight[] = [];
  if (arrival) {
    const age = (now - arrival.at) / ARRIVAL_MS;
    if (age >= 1) arrival = null;
    else out.push({ ...arrival, alpha: 0.25 + 0.75 * Math.abs(Math.sin(age * Math.PI * 3)) * (age > 0.85 ? (1 - age) / 0.15 : 1) });
  }
  if (currentTool === 'inspect' && pointer.inside) {
    const b = renderer.requestAt(pointer.x, pointer.y);
    if (b) out.push({ x0: b.request.x0, y0: b.request.y0, x1: b.request.x1, y1: b.request.y1, alpha: 1, tiles: clusterTiles(b.request, state.world.grid.width) ?? undefined });
  }
  out.push(...tutorial.highlights(now));
  // A bulldoze or highway drag that is cutting buildings off from their road: outline them in red before release.
  const pulse = 0.65 + 0.35 * Math.abs(Math.sin(now / 260));
  for (const b of state.history?.cuttingOff ?? []) out.push({ x0: b.x0, y0: b.y0, x1: b.x1, y1: b.y1, tiles: b.tiles, alpha: pulse, warn: true });
  // A farmstead with no road, beside it or by a driveway, earns nothing: keep it outlined until one arrives.
  const farms = farmStatus(state.world);
  if (farms.farms > 0 && farms.aliveFarms < farms.farms) {
    const gw = state.world.grid.width;
    for (const [id, f] of farms.byFarm) {
      if (f.alive) continue;
      const tx = (id - 1) % gw, ty = Math.floor((id - 1) / gw);
      out.push({ x0: tx, y0: ty, x1: tx + 1, y1: ty + 1, alpha: pulse, warn: true });
    }
  }
  return out;
}

// Touch (mobile audit A2): every pane gets a 44 px ×, and a tap on the map closes the open Budget, Ordinances or
// Requests pane and does nothing else (it must not place or paint what is under the finger).
// Touch: a tap with a building tool, or a finished drag, only aims; ✓ places it, ✗ drops it (input.aim, src/ui/AimConfirm.ts).
dropAim = () => { input.cancelAim(); };
// Touches anywhere on the page (a finger on ✓, ✗, a pane): a finger on the map while one is down is half of a two-finger
// gesture. The set is cleared whenever a lost "up" could have left an entry behind (src/input/pageTouches.ts).
{
  const outside = new PageTouches();
  input.outsideTouches = () => outside.size;
  document.addEventListener('pointerdown', (e) => {
    if (e.pointerType !== 'touch') return;
    if (e.target === canvas) { outside.mapDown(e.isPrimary); return; }
    outside.add(e.pointerId);
    input.touchElsewhere();
  }, true);
  for (const type of ['pointerup', 'pointercancel'] as const) document.addEventListener(type, (e) => { outside.remove(e.pointerId); }, true);
  // A lost "up" on the map itself would leave the map in two-finger (zoom) mode: InputController drops stale fingers on
  // its own (a primary touch, the browser's count of fingers down), and here when nothing can be down at all.
  window.addEventListener('blur', () => { outside.clear(); input.resetTouches(); });
  document.addEventListener('visibilitychange', () => { if (document.visibilityState === 'hidden') { outside.clear(); input.resetTouches(); } });
}
// ✗ drops the aim and an Auto road's start with it (the start's marker is part of the same plan).
const aimConfirm = new AimConfirm(document.body, () => input.confirmAim(), () => { input.cancelAim(); input.cancelAutoRoad(); });
/** Undo and redo first drop a plan waiting for ✓ (that is the "undo" a finger expects of it). */
function undo(): void { if (input.cancelAim()) return; sfx.undo(state.history.canUndo); const why = state.history.undo(); if (why) notifyRejected(why); }
function redoStep(): void { input.cancelAim(); sfx.redo(state.history.canRedo); redo(); }
let infoAnchorFor = '';
const paneClose = new PaneClose(document.body, [
  { el: () => document.getElementById('econ-panel'), close: () => { if (econPanel.isOpen) econPanel.toggle(); } },
  { el: () => document.getElementById('ordinance-panel'), close: () => { ordinancePanel.close(); } },
  { el: () => document.getElementById('request-log'), close: () => { requestLog.close(); } },
  { el: () => document.getElementById('landmark-panel'), close: () => { landmarkPanel.close(); } },
  { el: () => tileInfoPanel.element, close: () => { tileInfoPanel.dismiss(); inspected = null; } },
], () => document.body.classList.contains('hud-touch'));
/** On a phone the panes are sheets that fold to their title (ui/paneSheet.ts). */
const paneSheetUi = new PaneSheets();
/** Close the open Budget, Ordinances or Requests pane; false if none is open. */
function closeOpenPane(): boolean {
  if (econPanel.isOpen) { econPanel.toggle(); return true; }
  return ordinancePanel.close() || requestLog.close() || landmarkPanel.close();
}
{
  const game = document.getElementById('game')!;
  const down = new Set<number>(), swallowed = new Set<number>();
  game.addEventListener('pointerdown', (e) => {
    if (e.pointerType !== 'touch') return;
    const first = down.size === 0;
    down.add(e.pointerId);
    if (e.target === canvas) tileInfoPanel.reopen();
    // That tap closes the pane and is not a tap on the map; a second finger of the same gesture is not one either.
    // On a phone the pane is a sheet: that tap folds it to its title line (the city is right there), and once
    // folded the map takes touches as usual (ui/paneSheet.ts).
    if (e.target === canvas && ((first && (paneSheets() ? paneSheetUi.collapseOpen() : closeOpenPane())) || swallowed.size > 0)) { swallowed.add(e.pointerId); e.stopPropagation(); }
  }, true);
  for (const type of ['pointermove', 'pointerup', 'pointercancel'] as const) {
    game.addEventListener(type, (e) => {
      if (swallowed.has(e.pointerId)) e.stopPropagation();
      if (type !== 'pointermove') { swallowed.delete(e.pointerId); down.delete(e.pointerId); }
    }, true);
  }
}

/** The Budget, Ordinances, Requests and Landmarks panels open in the same spot: opening one closes the others. */
function togglePanel(which: 'budget' | 'ordinances' | 'requests' | 'landmarks'): void {
  dropAim();   // a pane is no place for a plan's ✓ to float over
  if (which !== 'budget' && econPanel.isOpen) econPanel.toggle();
  if (which !== 'ordinances') ordinancePanel.close();
  if (which !== 'requests') requestLog.close();
  if (which !== 'landmarks') landmarkPanel.close();
  if (which === 'budget') { document.getElementById('econ-panel')!.style.right = besideHud() + 'px'; econPanel.toggle(); if (econPanel.isOpen && tutorial.active) tutorial.ui.budgetOpened = true; }
  else if (which === 'ordinances') ordinancePanel.toggle(besideHud());
  else if (which === 'requests') requestLog.toggle(besideHud());
  else landmarkPanel.toggle(besideHud());
  paneSheetUi.expandAll();   // a pane opens unfolded
}
/** Where a panel opened from the toolbar sits: just left of the stats and toolbar column. */
function besideHud(): number {
  // With ?debug=true a dock of tuning panels sits beside the column; open left of that.
  const edge = document.getElementById('debug-dock') ?? document.getElementById('hud-right')!;
  return window.innerWidth - edge.getBoundingClientRect().left + 8;
}

// The debug dock changes width when it folds: keep an open panel beside it, not under it.
window.addEventListener(DOCK_CHANGED, () => {
  const right = besideHud() + 'px';
  for (const id of ['econ-panel', 'ordinance-panel', 'request-log', 'landmark-panel']) { const el = document.getElementById(id); if (el) el.style.right = right; }
  toastsMovedFor = '';
});

// The residents a capstone still needs (read live, so a new city or a load is picked up): until then it is not on the toolbar.
capstoneLocks.showLocked = DEBUG;
capstoneLocks.need = (tool) => {
  if (tool === 'freeway') return freewayUnlocked(state.world) ? 0 : freewayUnlockPopulation();   // the freeway tool unlocks by the same rule (sim/freeway.ts)
  const k = buildingKindForTool(tool); return k !== undefined && !buildingUnlocked(state.world, k) ? unlockPopulation(k) : 0;
};
// ?debug=true: freeways and their pieces can be built on any city (FREEWAY_DESIGN.md).
freewayUnlock.skip = DEBUG;
onePerCity.built = (tool) => builtOnce(state.world, tool);
// Phone play: the toolbar folds behind one button, the city pane to its main figures (ui/hudCollapse.ts).
const hudCollapse = new HudCollapse(document.getElementById('tools-toggle') as HTMLButtonElement, document.getElementById('citystats')!, document.getElementById('pan-toggle') as HTMLButtonElement | null);
hudCollapse.onPan = () => setTool('none');   // the Move button beside the folded toolbar: put the tool down, drag pans
canvas.addEventListener('pointerdown', () => hudCollapse.toolInUse());   // a tool armed by opening its family, or the toolbar brought back and left
hudCollapse.onToolsBack = () => { paneSheetUi.collapseOpen(); };   // tools brought back over a pane sheet: it folds out of their way
const toolHint = new ToolHint<Tool>(() => document.getElementById('toast-container'));
canvas.addEventListener('pointerdown', () => toolHint.hide(), true);
const toolbar = new Toolbar(document.getElementById('toolbar')!, roadMode, zoneMode, {
  onTool: (tool) => setTool(tool),
  onToolChosen: (tool) => {
    hudCollapse.toolInUse();
    // A finger cannot hover for the tooltip. The tutorial's cards explain their own tools.
    const hint = document.body.classList.contains('hud-touch') && !tutorial.active ? toolbar.hintFor(tool) : null;
    if (hint) toolHint.show(tool, hint.title, hint.text);
  },
  onOverlay: (which) => toggleOverlay(which),
  onAction: (action) => {
    if (action !== 'undo' && action !== 'redo') sfx.menuClicked();
    switch (action) {
      case 'new':    newGameDialog.show(); break;
      case 'save':   saveLoadPanel.showSave(); break;
      case 'load':   saveLoadPanel.showLoad(); break;
      case 'tutorial': askTutorial(); break;
      case 'undo':   undo(); break;
      case 'redo':   redoStep(); break;
      case 'budget':     togglePanel('budget'); break;
      case 'ordinances': togglePanel('ordinances'); break;
      case 'requests':   togglePanel('requests'); break;
      case 'landmarks':  landmarkButton.open(); break;   // the landmark picker (its hooks: ui/Toolbar.ts landmarkButton)
      case 'underground': setUnderground(!underground); break;
      case 'lowBuildings': lowBuildings = !lowBuildings; break;
      case 'reduceAnimation': setReduceAnimation(!reduceAnimation()); break;
    }
  },
  onRoadMode: (mode) => {
    roadMode = mode;
    saveRoadMode(mode);
    input.cancelAutoRoad();   // a half-laid road does not carry over
  },
  onZoneMode: (mode) => {
    zoneMode = mode;
    if (!isPractice(state.world)) saveZoneMode(mode);
  },
});

/** The PC part of a plan's price tag: nothing if PC does not come into it. */
function pcTag(q: PcQuote): { text: string; ok: boolean; note?: string } | undefined {
  const text = pcLabel(q);
  if (!text || isQuietNuisance(q)) return undefined;   // neighbours objecting to a zone: the tint says it
  return { text, ok: q.affordable, note: pcNote(q, state.world) };
}

/** "$410/day upkeep" for a price tag. */
function upkeepPerDayText(perDay: number): string {
  return t('ui.freeway.upkeepPerDay', { money: formatMoney(Math.round(perDay)) });
}

/** The homes a plan would upset, tinted; the plan's own tag carries the price. */
function planPcPreview(at: { tx: number; ty: number }, q: PcQuote): PcPreview | null {
  const tints = nuisanceTints(q);
  return tints.length ? { at, rings: [], tints, label: '', ok: q.affordable } : null;
}

/**
 * Toasts appear top centre. When the Budget or Ordinances panel is open and
 * would sit under them, the toasts move left so they do not cover its rows.
 */
let toastsMovedFor = '';
// The window's width, read when it changes: reading innerWidth every frame, after the HUD writes, forced a layout.
let viewWidth = window.innerWidth, viewHeight = window.innerHeight;
const noteViewSize = (): void => { viewWidth = window.innerWidth; viewHeight = window.innerHeight; };
window.addEventListener('resize', noteViewSize);
window.addEventListener('orientationchange', noteViewSize);
function keepToastsClear(): void {
  const open = requestLog.isOpen ? document.getElementById('request-log') : ordinancePanel.isOpen ? document.getElementById('ordinance-panel') : econPanel.isOpen ? document.getElementById('econ-panel') : null;
  const key = (open ? open.id : '') + ':' + viewWidth;
  if (key === toastsMovedFor) return;
  toastsMovedFor = key;
  const toasts = document.getElementById('toast-container');
  if (!toasts) return;
  const half = toasts.offsetWidth / 2 || 140;
  const centre = viewWidth / 2;
  const panelLeft = open ? open.getBoundingClientRect().left : Infinity;
  // Keep the toasts' right edge 12px clear of the panel, but never push them off the left edge.
  toasts.style.left = centre + half + 12 > panelLeft ? Math.max(half + 8, panelLeft - 12 - half) + 'px' : '';
}

/** Toggle one overlay; turning one on turns the others off. */
function toggleOverlay(which: Exclude<Overlay, 'none'>): void {
  toolView.viewPicked();
  overlay = overlay === which ? 'none' : which;
  // The Land view is an overlay too: on with it, off with any other (and never on with nothing to buy).
  landPanel.setView(overlay === 'land');
  if (overlay === 'land' && !landPanel.view) overlay = 'none';
  toolbar.setOverlay(overlay);
  sfx.menuClicked();
}

// The underground view: the surface fades and subway tunnels show (drawn by the renderer).
// While it is on, the bulldozer takes out subway track instead of clearing the surface.
let underground = false;
// Views › Low buildings: the towers on merged 2×2 lots drawn a few floors high (render/clay/bigLots.ts).
let lowBuildings = false;
function setUnderground(on: boolean): void {
  underground = on;
  input.underground = on;
}

function setTool(tool: Tool): void {
  { const lm = landmarkToolKind(tool); if (!DEBUG && lm !== undefined && !landmarkReleased(lm)) return; }   // unreleased landmarks: ?debug=true only
  if (tool !== 'none' && marathonDrawing) stopDrawing();   // a tool ends drawing the marathon's route (the draft stays: Keep drawing)
  if (tool !== currentTool) resetPlacementTurn();
  // The subway tools work underground: show it. (The player turns the view off again with U.)
  if (tool === 'railSubway' || tool === 'rampSubway' || tool === 'subwayStation' || tool === 'subwayCross') setUnderground(true);
  if (tool !== 'none' && tutorial.active) tutorial.ui.toolPicked = true;
  if (tool !== 'none') landPanel.setView(false);   // the Land view is for looking and buying: picking a tool leaves it
  currentTool = tool;
  toolHint.toolIs(tool);
  // A service tool brings its coverage view, silently; any other puts back what was open.
  overlay = toolView.toolPicked(tool, overlay);
  toolbar.setOverlay(overlay);
  sfx.toolPicked(tool);
  // Picked from a button: nothing is under the pointer yet, so Inspect opens on nothing (it used to show the last tile painted).
  if (tool === 'inspect' && !pointer.inside) hoverTile = null;
  tileInfoPanel.setVisible(tool === 'inspect');
  if (tool !== 'inspect') inspected = null;
  toolbar.setTool(tool);
  hudCollapse.setTool(tool);
  document.getElementById('hint')?.classList.add('hidden');
}

// ── Speed buttons ─────────────────────────────────────────────────────────────

document.querySelectorAll<HTMLButtonElement>('.speed').forEach(btn => {
  btn.addEventListener('click', () => {
    setSpeed(parseInt(btn.dataset.speed ?? '1', 10));
  });
});

// ── Keyboard shortcuts ────────────────────────────────────────────────────────

// In the Land view a click on the map (not a drag) chooses the plot under it.
let landPress: { x: number; y: number } | null = null;
canvas.addEventListener('pointerdown', (e) => { landPress = landPanel.view && e.button === 0 ? { x: e.clientX, y: e.clientY } : null; });
canvas.addEventListener('pointerup', (e) => {
  const press = landPress;
  landPress = null;
  if (!press || !landPanel.view || Math.hypot(e.clientX - press.x, e.clientY - press.y) > 6) return;
  const r = canvas.getBoundingClientRect();
  const { tx, ty } = camera.screenToTile(e.clientX - r.left, e.clientY - r.top);
  const w = state.world;
  const plot = w.grid.inBounds(tx, ty) ? plotAt(w, w.grid.idx(tx, ty)) : -1;
  landPanel.choose(plot);
  revealPlot(plot);
  w.grid.markDirty(0, 0);
});

// Arrow keys pan the view (src/input/keyPan.ts): a tap nudges, holding pans smoothly. Never while typing or in a dialog.
const keyPan = new KeyPan();
const panBlocked = (): boolean => titleUp || debtUi.blocking || !!document.querySelector('.modal:not(.hidden)');
window.addEventListener('keydown', (e) => {
  const k = panKeyOf(e.key);
  if (!k || e.ctrlKey || e.metaKey || e.altKey || isTypingTarget(e.target, e.key) || panBlocked()) return;
  e.preventDefault();
  keyPan.press(k, performance.now());
});
window.addEventListener('keyup', (e) => {
  const k = panKeyOf(e.key);
  if (!k) return;
  const nudge = keyPan.release(k, performance.now());
  if (nudge && !panBlocked()) camera.panBy(-nudge.x * TAP_TILES * TILE_SIZE * camera.zoom, -nudge.y * TAP_TILES * TILE_SIZE * camera.zoom);
});
window.addEventListener('blur', () => keyPan.clear());

// A slider the pointer used gives the keyboard back to the game; one reached by Tab keeps it (arrows move it).
let sliderPointer = false;
window.addEventListener('pointerdown', (e) => { sliderPointer = e.target instanceof HTMLInputElement && e.target.type === 'range'; }, true);
window.addEventListener('pointerup', () => {
  if (!sliderPointer) return;
  sliderPointer = false;
  setTimeout(() => { const a = document.activeElement; if (a instanceof HTMLInputElement && a.type === 'range') a.blur(); }, 0);
}, true);
window.addEventListener('pointercancel', () => { sliderPointer = false; }, true);

function isTypingTarget(target: EventTarget | null, key = ''): boolean {
  if (!(target instanceof HTMLElement)) return false;
  // A slider takes only the keys that move it; every other hotkey still plays the game.
  if (target instanceof HTMLInputElement && (target.type === 'range' || target.type === 'checkbox')) {
    return /^(arrow|home$|end$|page)/i.test(key) || (target.type === 'checkbox' && key === ' ');
  }
  return target.tagName === 'INPUT' || target.tagName === 'TEXTAREA'
      || target.tagName === 'SELECT' || target.isContentEditable;
}

function setSpeed(speed: number): void {
  state.scheduler.setSpeed(speed);
  syncSpeedButtons();
}

/** The dialog on top, if one is open (later in the page is on top). */
const openDialog = (): HTMLElement | null => [...document.querySelectorAll<HTMLElement>('.modal:not(.hidden)')].at(-1) ?? null;

window.addEventListener('keydown', (e) => {
  // An open dialog has the keyboard: Esc closes it (by its own cancel button; also from its text field, and over
  // the title), and no key plays the city behind it.
  const dialog = openDialog();
  if (dialog) {
    if (e.key === 'Escape') dialog.querySelector<HTMLButtonElement>('#ng-cancel, #sl-cancel, #tutorial-cancel, #capstone-clear-no, #crash-close')?.click();
    return;
  }
  // Never steal keys from text fields (seed input, etc.).
  if (isTypingTarget(e.target, e.key)) return;
  // Game over: the card takes the pointer; hotkeys do nothing either.
  if (debtUi.blocking) return;
  // The title screen is up: the city behind it is not for playing.
  if (titleUp) return;

  const key = e.key.toLowerCase();

  // Escape backs out one step at a time: an open fly-out closes, then a road
  // started in auto mode is abandoned, and with nothing left to cancel the
  // tool goes back to View.
  if (key === 'escape') {
    if (marathonDrawing) { stopDrawing(); return; }
    if (toolbar.closeFlyout()) return;
    if (closeOpenPane()) return;
    if (landPanel.view) { landPanel.setView(false); return; }
    if (input.autoRoadStart) { input.cancelAutoRoad(); return; }
    setTool('none');
    return;
  }

  // [ and ] change the Landscape brush size.
  if ((key === '[' || key === ']') && !e.ctrlKey && !e.metaKey && isLandscapeTool(currentTool)) {
    stepLandscapeBrush(key === '[' ? -1 : 1);
    toolbar.refresh();
    return;
  }

  // X turns a building that can be turned (the seaport) while it is being placed.
  if (key === 'x' && !e.ctrlKey && !e.metaKey) {
    const kind = buildingKindForTool(currentTool);
    if (kind !== undefined && hasDocks(kind)) { cyclePlacementTurn(); return; }
  }

  // Undo / redo are the only shortcuts that use Ctrl/Cmd.
  if (e.ctrlKey || e.metaKey) {
    if (key === 'z' && !e.altKey) {
      e.preventDefault();
      if (marathonDrawing && !e.shiftKey) undoDraft(state.world);   // drawing a route: undo the last point
      else if (e.shiftKey) redoStep();
      else undo();
    } else if (key === 'y' && e.ctrlKey && !e.shiftKey && !e.altKey) {
      e.preventDefault();
      redoStep();
    }
    return; // leave every other Ctrl/Cmd combo (reload, copy, …) to the browser
  }
  if (e.altKey) return;


  if (key === ' ') {
    e.preventDefault();
    setSpeed(state.scheduler.speed === 0 ? 1 : 0);
    return;
  }
  if (key === 'u') { setUnderground(!underground); return; }
  // Tool and overlay keys come from the toolbar list, so the tooltips cannot lie.
  const item = toolbarItems().find(i => i.hotkey === key || i.altHotkey === key);
  if (item?.action === 'ordinances') { if (ordinancesShown()) togglePanel('ordinances'); }
  else if (item?.action === 'requests') { if (!item.shown || item.shown()) togglePanel('requests'); }
  else if (item?.tool !== undefined) setTool(item.tool);
  else if (item?.overlay !== undefined && (!item.shown || item.shown())) toggleOverlay(item.overlay);
});

// ── HUD ───────────────────────────────────────────────────────────────────────

const statTile  = document.getElementById('stat-tile')!;
const statCam   = document.getElementById('stat-cam')!;
const statZoom  = document.getElementById('stat-zoom')!;
const statPC    = document.getElementById('stat-pc')!;
const statPCRate = document.getElementById('stat-pc-rate')!;
const statPCTrend = document.getElementById('stat-pc-trend')!;
const pcTrendShown = new SteadyTrend();
const pcBar     = document.getElementById('pc-bar')!;
/** What the PC bar was last given (its width and colour): written only on a change. */
const pcBarShown = { width: '100%', colour: '' };
const statMoney = document.getElementById('stat-money')!;
const statMoneyTrend = document.getElementById('stat-money-trend')!;
if (DEBUG) {
  // Play-test helper: a little money on demand, next to the money figure.
  const more = document.createElement('button');
  more.id = 'debug-money';
  more.type = 'button';
  more.textContent = '+$10k';
  more.addEventListener('click', () => { state.world.budget.money += 10000; });
  statMoney.after(more);
  // Graphics check: every seaport sends a ship now, even with no trade yet.
  const ship = document.createElement('button');
  ship.id = 'debug-ship';
  ship.type = 'button';
  ship.textContent = 'Send ship';
  ship.addEventListener('click', () => renderer.sendShips());
  more.after(ship);
  // 2×2 lots (sim/lots.ts): merge the zoned block nearest where the pointer last was on the map, whatever its level.
  const merge = document.createElement('button');
  merge.id = 'debug-merge';
  merge.type = 'button';
  merge.textContent = 'Merge 2×2';
  merge.addEventListener('click', () => {
    // Nearest the last place the pointer was on the map; failing that, the middle of the view.
    const c = camera.screenToTile(camera.viewportW / 2, camera.viewportH / 2);
    // A 2×2 if there is one; failing that a pair of shops, side by side then one above the other.
    let done = false;
    for (const shape of ['square', 'wide', 'tall'] as const) {
      const at = (lastMapTile && nearestMergeable(state.world, lastMapTile.tx, lastMapTile.ty, true, 24, shape)) ?? nearestMergeable(state.world, c.tx, c.ty, true, 24, shape);
      // A merge shows its own toast (lotMerged); say so when there is nothing to merge.
      if (at && mergeLot(state.world, at.tx, at.ty, true, shape)) { done = true; break; }
    }
    if (!done) toastPanel.showToast('Merge 2×2 (debug)', 'Nothing to merge: no 2×2 square of one zone (two lots by two, no road or building in it), and no two shop lots side by side, within 24 tiles of where the pointer last was on the map, or of the middle of the view.', 'warning');
  });
  ship.after(merge);
  // Merging is rare at the shipped chances: try it with a quick one (homes, shops and industry alike).
  const auto = document.createElement('button');
  auto.id = 'debug-auto-merge';
  auto.type = 'button';
  const knobs = BALANCE.lots as { chancePerDay: number; industryChancePerDay: number };   // BALANCE is edited live by the debug tools, never saved
  const shippedChance = knobs.chancePerDay, shippedIndustry = knobs.industryChancePerDay;
  const label = () => { auto.textContent = knobs.chancePerDay === 0.25 ? 'Merging: fast' : knobs.chancePerDay > 0 ? 'Merging: on' : 'Merging: off'; };
  auto.addEventListener('click', () => {
    const fast = knobs.chancePerDay !== 0.25;
    knobs.chancePerDay = fast ? 0.25 : shippedChance;
    knobs.industryChancePerDay = fast ? 0.25 : shippedIndustry;
    label();
    if (knobs.chancePerDay <= 0 && knobs.industryChancePerDay <= 0) { toastPanel.showToast('Merging off (debug)', 'Lots no longer merge on their own.', 'info'); return; }
    const pct = (c: number): string => `${+(c * 100).toFixed(2)}%`;
    // Say where the city stands, so "nothing happened" can be told from "nothing qualifies".
    const w = state.world, r = mergeReport(w), need = BALANCE.lots.streakDays;
    const sat = Math.round(w.stats.satisfaction * 100), satNeed = Math.round(BALANCE.lots.minSatisfaction * 100);
    toastPanel.showToast(knobs.chancePerDay === 0.25 ? 'Merging fast (debug)' : 'Merging on (debug)', `A ready block has a ${pct(knobs.chancePerDay)} chance a day (industry ${pct(knobs.industryChancePerDay)}). Level-3 lots: ${r.topLots}; in a 2×2 square of one zone: ${r.squares} squares; shop pairs: ${r.pairs}. `
      + `Thriving today: ${r.happyToday} lots (needs no problems, a prime spot — downtown, or by a park or water — and city satisfaction ${satNeed}%; it is ${sat}%). `
      + `Longest streak: ${r.bestStreak} of ${need} days. Blocks ready now: ${r.ready}.`, 'info');
  });
  label();
  merge.after(auto);
}
const debtUi = new DebtUi({
  getWorld: () => state.world, formatMoney,
  onLoad: () => saveLoadPanel.showLoad(), onNew: () => newGameDialog.show(),
});
/** The bars along the top of the screen: the Inspect pane starts below them. */
const topBars = [document.getElementById('citystats')!, document.getElementById('speedbar')!];
const statPop   = document.getElementById('stat-pop')!;
const statTitle = document.getElementById('stat-title')!;   // the city's rung on the growth ladder: Town, City, …
const statPower = document.getElementById('stat-power')!;
const statWater  = document.getElementById('stat-water')!;
const statSewage = document.getElementById('stat-sewage')!;
const statServices   = document.getElementById('stat-services')!;
const statCongestion = document.getElementById('stat-congestion')!;
const statDate   = document.getElementById('stat-date')!;
// The HUD is checked every frame but a node is only touched when its text changed (a text write
// replaces the node and can cost a layout). Keyed on the value, so money after a build still shows at once.
const hudText = new WeakMap<Element, string>();
function setHud(el: Element, text: string): void {
  if (hudText.get(el) === text) return;
  hudText.set(el, text);
  el.textContent = text;
}

function formatMoney(n: number): string {
  const sign = n < 0 ? '-' : '';
  const abs = Math.abs(Math.floor(n));
  if (abs >= 1_000_000) return sign + '$' + (abs / 1_000_000).toFixed(1) + 'M';
  if (abs >= 10_000)    return sign + '$' + (abs / 1_000).toFixed(1) + 'k';
  return sign + '$' + abs;
}

/** The date shown: the calendar's day (it began on world.startDay), with the simulation's weekday (from days played: event days are Saturdays). */
function formatDate(world: World): string {
  const totalDays = calendarDay(world);
  const year      = 1900 + Math.floor(totalDays / 360);
  const dayOfYear = totalDays % 360;
  const month     = Math.floor(dayOfYear / 30) + 1;
  const day       = (dayOfYear % 30) + 1;
  const months    = tArray('common.months');
  const weekday   = tArray('common.weekdays')[weekdayOf(world.tick)] ?? '???';
  return weekday + ' ' + day + ' ' + (months[month - 1] ?? '???') + ' ' + year;
}

const ZONE_PREVIEW_COLOR: Record<number, string> = {
  [ZONE_R]: '#6fd86f', [ZONE_C]: '#8faee0', [ZONE_I]: '#e0b060',
};

// ── Main loop ─────────────────────────────────────────────────────────────────

/**
 * The tiles a service building would cover where the pointer is. Worked out again only when the
 * tile, the kind or the map (grid.edits goes up on every tile change) is different, not every frame.
 */
let coverageCache: { world: World; tx: number; ty: number; kind: number; rot: number; edits: number; covered: Set<number> } | null = null;
function cachedCoveragePreview(world: World, tx: number, ty: number, kind: number, rot: number): Set<number> {
  const c = coverageCache;
  if (c && c.world === world && c.tx === tx && c.ty === ty && c.kind === kind && c.rot === rot && c.edits === world.grid.edits) return c.covered;
  const covered = computeServiceCoverage(world, tx, ty, kind, undefined, undefined, rot);
  coverageCache = { world, tx, ty, kind, rot, edits: world.grid.edits, covered };
  return covered;
}

/** Auto-pause when the city goes into debt (sim/debtPause.ts): not behind the title, not once the game is over. */
const debtWatch = newDebtWatch();

// ── How often to draw (frameGovernor.ts) ─────────────────────────────────────
const governor = new FrameGovernor();
governor.on = new URLSearchParams(location.search).get('fps') !== '60';   // `?fps=60`: a draw on every frame, as before
// Anything the player does: draw at the live rate for a moment.
for (const type of ['pointerdown', 'pointermove', 'pointerup', 'wheel', 'keydown', 'keyup', 'touchstart', 'touchmove', 'touchend']) {
  const moves = type.endsWith('move');
  window.addEventListener(type, (e) => {
    const now = performance.now();
    governor.poke(now);
    if (!moves && !(e as KeyboardEvent).repeat) governor.act(now);   // a press, not a pan under way: the HUD answers at once
    wakeLoop();
  }, { capture: true, passive: true });
}
window.addEventListener('resize', () => { governor.poke(performance.now()); wakeLoop(); });
// Coming back to the tab or the window: a paused game may be asleep (frameGovernor.ts), so look round at once.
window.addEventListener('focus', () => { governor.poke(performance.now()); wakeLoop(); });
document.addEventListener('visibilitychange', () => { if (document.visibilityState === 'visible') { governor.poke(performance.now()); wakeLoop(); } });
// The loop's next call: the browser's next frame, or, when nothing needs one that soon (a city at rest between
// ticks), a timer (frameGovernor.ts sleep). Anything the player does wakes it at once.
let loopTimer: ReturnType<typeof setTimeout> | null = null;
function nextFrame(now: number): void {
  const wait = governor.sleep(now, state.scheduler.msToNextWork());
  if (wait <= 0) { requestAnimationFrame(frame); return; }
  // A frame's worth early: the timer hands over to the browser's next frame, which is what `frame` runs on.
  loopTimer = setTimeout(() => { loopTimer = null; requestAnimationFrame(frame); }, Math.max(0, wait - 16));
}
function wakeLoop(): void {
  if (loopTimer === null) return;
  clearTimeout(loopTimer);
  loopTimer = null;
  requestAnimationFrame(frame);
}
/** What was on screen at the last draw, to tell whether the next frame has anything new to show. */
const drawn = { world: null as World | null, tick: -1, changes: -1, x: NaN, y: NaN, zoom: NaN, title: false, marks: false };
/** What the HUD and panels showed when last brought up to date. */
const hudSeen = { world: null as World | null, tick: -1, changes: -1, money: NaN, pc: NaN, tx: -1, ty: -1, x: NaN, y: NaN, zoom: NaN, tool: '' as string, overlay: '' as string };
let coveredAt = -Infinity, covered = false;

/** Marks that fade or pulse by the clock (a request's outcome, an arrival's highlight): while any show, the map is not at rest. */
function timedMarks<T>(marks: T[]): T[] {
  if (marks.length > 0) drawn.marks = true;
  return marks;
}

function frameState(now: number, keyPanning: boolean): FrameState {
  const w = state.world;
  // A dialog over the map (`.modal`): looked for when the player does something, and a few times a second.
  if (governor.live(now) || now - coveredAt > 250) { coveredAt = now; covered = !!document.querySelector('.modal:not(.hidden)'); }
  // Also while the renderer has pictures left to make (hasWork): they are made a few a frame.
  const moving = keyPanning || camera.x !== drawn.x || camera.y !== drawn.y || camera.zoom !== drawn.zoom
    || ((titleUp || tourPreview) && tour.gliding(now)) || renderer.hasWork();   // the tour rests still for seconds at each spot: only its flights are live
  // Chunks the simulation dirtied count only once no tick is in hand: a tick spread over several frames would
  // otherwise draw the map 2–4 times a tick, each time partway through (ENGINEER 3's 1× audit, 2026-12-14: a
  // 100k city went from 8.6 to 6.3 draws a second, CPU from 52 to 42%). Growth shows when its tick ends (w.tick
  // moves then). What the player does draws at once whatever the tick: every command moves history.changes.
  const changed = w !== drawn.world || w.tick !== drawn.tick || state.history.changes !== drawn.changes || titleUp !== drawn.title
    || (w.grid.dirtyChunks.size > 0 && !state.scheduler.inTick) || state.transit.settlingAfterEdit;
  // The rate the last draw's moving things need (render/frameReport.ts: 30 with cars in view, 10 with only
  // smoke, 1 for a countdown, 0 when still). The timed marks, the traffic overlay and the tutorial draw by the
  // clock outside that report: the full ambient rate for them. (The city behind the title is the renderer's.)
  const asked = drawn.marks || overlay === 'traffic' || tutorial.active ? FRAME_RATES.ambient : renderer.frameReport.fps;
  const fps = reduceAnimation() ? Math.min(asked, SAVER_FPS) : asked;   // Menu › Reduce animation
  // Stopped, and nothing else that goes by the clock: the governor lets the loop sleep (no heartbeat draws, a
  // look round a second) once the view has rested a moment. An edit waiting for its autosave keeps it awake.
  const still = state.scheduler.stopped && !titleUp && !tourPreview && !tutorial.active && !autosave.editPending;
  return { moving, changed, fps, covered, still };
}

function noteDrawn(): void {
  const w = state.world;
  drawn.world = w; drawn.tick = w.tick; drawn.changes = state.history.changes;
  drawn.x = camera.x; drawn.y = camera.y; drawn.zoom = camera.zoom; drawn.title = titleUp;
  drawn.marks = false;   // set again by timedMarks during this draw
}

/**
 * Whether anything the HUD and panels show has changed since they were last brought up to date. While the map is
 * being panned the camera's place does not count (governor.hud refreshes it a few times a second); it does as soon
 * as the camera holds still.
 */
function hudChanged(panning: boolean): boolean {
  const w = state.world, h = hudSeen;
  const tx = hoverTile ? hoverTile.tx : -1, ty = hoverTile ? hoverTile.ty : -1;
  const same = h.world === w && h.tick === w.tick && h.changes === state.history.changes && h.money === w.budget.money
    && h.pc === w.budget.politicalCapital && h.tx === tx && h.ty === ty && (panning || (h.x === camera.x && h.y === camera.y))
    && h.zoom === camera.zoom && h.tool === currentTool && h.overlay === overlay;
  if (same) return false;
  h.world = w; h.tick = w.tick; h.changes = state.history.changes; h.money = w.budget.money; h.pc = w.budget.politicalCapital;
  h.tx = tx; h.ty = ty; h.zoom = camera.zoom; h.tool = currentTool; h.overlay = overlay;
  return true;
}

/** The camera must hold still this long before a pan counts as over, ms: a finger's moves do not come on every frame. Well inside the live window (LIVE_HOLD_MS), so a draw follows it and the Camera figures end up right. */
const PAN_STILL_MS = 100;
let pannedAt = -Infinity;
let lastPanAt = 0;
const crashScreen = new CrashScreen();
const reportText = (err: unknown): string => crashDetails(err, {
  userAgent: navigator.userAgent,
  screen: `${screen.width}x${screen.height}, window ${window.innerWidth}x${window.innerHeight}, x${window.devicePixelRatio}`,
  map: `${state.world.grid.width}x${state.world.grid.height}`,
  language: document.documentElement.lang,
});
/** Save to file from the crash screen: the city as it is, or failing that the autosave as stored. */
async function crashSaveToFile(): Promise<void> {
  const name = t('ui.saveLoad.defaultCityName');
  const world = titleUp && savedWorld ? savedWorld : state.world;
  let text: string;
  try { text = manager.exportGame(world, name); }
  catch {
    const stored = await manager.loadGame(AUTOSAVE_SLOT);
    if (!stored) throw new Error('No autosave.');
    text = manager.exportGame(stored, name);
  }
  downloadSave(text, name);
}
function fatal(err: unknown): void {
  if (crashed) return;
  crashed = true;
  console.error(err);
  try { setSpeed(0); } catch { /* the screen matters more */ }
  crashScreen.show(reportText(err), true, crashSaveToFile);
  void keepCity({
    canSave: !titleUp && !autosaveHeld && !isPractice(state.world),
    ranMs: performance.now() - cityStartedAt,
    held: async () => {
      const slots = (await manager.listSlots()).map((s) => s.slot);
      return { autosave: slots.includes(AUTOSAVE_SLOT), backup: slots.includes(AUTOSAVE_BACKUP_SLOT) };
    },
    backUp: () => manager.copySlot(AUTOSAVE_SLOT, AUTOSAVE_BACKUP_SLOT),
    check: () => { manager.importGame(manager.exportGame(state.world, AUTOSAVE_NAME)); },
    save: () => manager.saveGame(state.world, AUTOSAVE_SLOT, AUTOSAVE_NAME),
  }).then((kept) => crashScreen.kept(kept));
}
// An error elsewhere (a click or key handler, a promise): the game goes on; say so once per error, a few at most.
const told = new Set<string>();
function smallError(err: unknown, message: string, file = ''): void {
  if (crashed || notOurs(err, message, file) || told.has(message) || told.size >= 3) return;
  told.add(message);
  const details = reportText(err ?? message);
  toastPanel.showToast(t('ui.crash.title'), t('ui.crash.toast'), 'alert', undefined, { full: true, onClick: () => crashScreen.show(details, false, crashSaveToFile) });
}
window.addEventListener('error', (e) => smallError(e.error, e.message, e.filename));
window.addEventListener('unhandledrejection', (e) => smallError(e.reason, String((e.reason as Error | undefined)?.message ?? e.reason)));
// Once a city: say when the first plot can be paid for, since only the Land view shows the prices.
setInterval(() => {
  const world = state.world, a = world.annex;
  if (crashed || titleUp || tutorial.active || !a || a.toldAffordable || !firstPlotAffordable(world)) return;
  a.toldAffordable = true;
  if (landPanel.view) return;   // already looking
  toastPanel.showToast(t('ui.toast.affordTitle'), t('ui.toast.afford'), 'info', undefined, { ms: 20000, full: true, onClick: () => { if (state.world === world && overlay !== 'land') toggleOverlay('land'); } });
}, 3000);

function frame(now: number): void {
  if (crashed) return;
  try { runFrame(now); } catch (err) { fatal(err); }
}
/** One turn of the loop; it asks for the next at its end. */
function runFrame(now: number): void {
  const pd = keyPan.direction(performance.now());
  if ((pd.x !== 0 || pd.y !== 0) && !panBlocked()) { const st = panStep(pd, Math.min(0.05, (now - lastPanAt) / 1000)); camera.panBy(-st.x, -st.y); }   // (the loop may have slept: one frame's step at most)
  lastPanAt = now;
  // A road edit shows in the traffic within a quarter of a second, even while paused, spread over
  // frames so a burst of edits does not stall the game (TransitSystem.refreshInFrames). Before the
  // tick, so a tick never meets an edit the traffic has not started on (it would settle it whole).
  state.transit.refreshInFrames(state.world);
  state.scheduler.update(now);
  if (!titleUp && !state.world.budget.gameOver && debtPauseDue(debtWatch, state.world, state.world.budget.money) && state.scheduler.speed !== 0) {
    setSpeed(0);
    toastPanel.showToast(t('ui.toast.debtPausedTitle'), t('ui.toast.debtPaused'), 'alert');
  }
  // A road edit also shows in what it connects: power, water and services reach a road or zone built while the
  // clock is stopped (paused, or game over), instead of showing "No power" until it runs again.
  if (state.history.changes !== state.seenChanges) {
    state.seenChanges = state.history.changes;
    if (state.scheduler.stopped) refreshCoverage(state.world, state.sim);
  }
  if (titleUp || tourPreview) tour.update(now);
  if (titleUp && showcase) keepShowcase();
  if ((tutorial.active || isPractice(state.world)) && !titleUp) {
    // "Press ▶" is for someone left paused a while, not for a pause to build.
    if (state.scheduler.speed !== 0) pausedSince = null; else pausedSince ??= now;
    tutorial.ui.paused = pausedSince !== null && now - pausedSince > 10_000;
    tutorial.update(camera, now, input.strokeOpen);
  }
  dimToolbar();
  showPracticeGrid();
  checklist.update(titleUp ? null : state.world, now);
  if (!titleUp) tips.update(now);
  if (!titleUp && !autosaveHeld) autosave.tick(now, state.scheduler.speed === 0, state.history.changes);
  // Everything above runs on every call, so the sim keeps its timing. The draw, and the HUD after it, only as
  // often as what is on screen needs (frameGovernor.ts).
  if (!governor.draw(now, frameState(now, pd.x !== 0 || pd.y !== 0))) { nextFrame(now); return; }
  if (camera.x !== drawn.x || camera.y !== drawn.y) pannedAt = now;
  const panning = now - pannedAt < PAN_STILL_MS;
  noteDrawn();
  const serviceKind = SERVICE_TOOL_KIND[currentTool];
  // The reach of the building about to be placed (input/reachPreview.ts): the parks of every size too.
  const reachKind = serviceKind ?? buildingKindForTool(currentTool);
  const reachAt = hoverTile ? reachPreviewAnchor(state.world, reachKind, hoverTile.tx, hoverTile.ty) : null;
  const coveragePreview = reachAt ? cachedCoveragePreview(state.world, reachAt.tx, reachAt.ty, reachKind!, reachAt.rot) : null;
  // Auto road mode: the road that a click would build now, and its price.
  // Zone fill mode: the lots a click would zone now, and their price.
  // Political capital at the pointer. A plan (zone fill, auto road) carries its
  // own merged quote; otherwise it is quoted for the one tile under the pointer.
  let pcPreview: PcPreview | null = null;
  let zonePreview: ZonePreview | null = null;
  const fillZone = zoneMode === 'fill' ? zoneForTool(currentTool) : undefined;
  if (fillZone !== undefined && hoverTile) {
    const plan = planZoneFill(state.world, hoverTile, fillZone);
    zonePreview = {
      tiles: plan.tiles, ok: plan.affordable, at: hoverTile,
      color: ZONE_PREVIEW_COLOR[fillZone] ?? '#fff',
      label: plan.cost > 0 ? '$' + plan.cost.toLocaleString('en-US') : t('ui.toolbar.free'),
      pc: pcTag(plan.pc),
    };
    pcPreview = planPcPreview(hoverTile, plan.pc);
  }
  let roadPreview: RoadPreview | null = null;
  const roadStart = input.autoRoadStart;
  const roadClass = roadClassForTool(currentTool);
  if (roadStart && hoverTile && roadClass !== undefined) {
    const plan = planAutoRoad(state.world, autoRoadPath(roadStart, hoverTile), roadClass);
    roadPreview = { tiles: plan.tiles, ok: plan.affordable, label: '$' + plan.cost.toLocaleString('en-US'), pc: pcTag(plan.pc) };
    pcPreview = planPcPreview(hoverTile, plan.pc);
  }
  // Track in auto mode, a start clicked: the line the game would lay to the pointer, and its price.
  const autoLevel = trackLevelForTool(currentTool);
  if (roadStart && hoverTile && autoLevel !== undefined) {
    const plan = planAutoRail(state.world, autoRailPathCached(state.world, roadStart, hoverTile, performance.now(), autoLevel));
    roadPreview = plan.found
      ? { tiles: plan.tiles, ok: plan.affordable, label: '$' + plan.cost.toLocaleString('en-US'), pc: pcTag(plan.pc) }
      : { tiles: [roadStart, hoverTile], ok: false, label: t('ui.rail.noRoute') };
    if (plan.found) pcPreview = planPcPreview(hoverTile, plan.pc);
  }
  // Track (clay/rail.ts): the tile under the pointer, with its price or why track can't go there.
  const trackLevel = trackLevelForTool(currentTool);
  if (!roadPreview && hoverTile && trackLevel !== undefined) {
    const why = trackBlocker(state.world, hoverTile.tx, hoverTile.ty, trackLevel), cost = trackBuildCost(state.world, hoverTile.tx, hoverTile.ty, trackLevel);
    roadPreview = why || cost === null
      ? { tiles: [hoverTile], ok: false, label: t(`ui.rail.${why ?? 'blocked'}`) }
      : { tiles: [hoverTile], ok: state.world.budget.money >= cost, label: '$' + cost.toLocaleString('en-US') };
    // Homes near ground or elevated track object: tint them, and show the price only if the city is short.
    if (!why && cost !== null) {
      const q = pcQuote(state.world, { type: 'track', tx: hoverTile.tx, ty: hoverTile.ty, level: trackLevel });
      roadPreview.pc = pcTag(q);
      pcPreview = planPcPreview(hoverTile, q);
    }
  }
  // The freeway (input/freewayPlan.ts): what a release (or, in Auto, a click) would lay now, both lines of
  // it, with its price or why it cannot go there. With nothing started yet, the pair under the pointer.
  if (currentTool === 'freeway' && hoverTile) {
    const drag = input.freewayDrag;
    const plan = drag ? planFreeway(state.world, drag.start, drag.end, drag.axis, false, drag.trail)
      : roadStart ? planFreeway(state.world, roadStart, hoverTile, null, false, input.autoRoadTrail)
      : planFreeway(state.world, hoverTile, hoverTile, null);
    const locked = !freewayUnlocked(state.world);
    roadPreview = {
      tiles: plan.tiles.length > 0 ? plan.tiles : [hoverTile],
      ok: plan.affordable,
      label: locked ? t('ui.freeway.locked', { n: freewayUnlockPopulation().toLocaleString('en-US') })
        : plan.ok ? '$' + plan.cost.toLocaleString('en-US') : t(`ui.freeway.${plan.reason ?? 'blocked'}`),
    };
    // Homes beside it object (sim/freewayNuisance.ts): tint them, and show the PC price as roads do.
    if (plan.pc && !locked) {
      roadPreview.pc = pcTag(plan.pc);
      pcPreview = planPcPreview(hoverTile, plan.pc);
    }
    // What the run costs to keep, a day, after its price and PC (owner 2026-12-05).
    if (plan.ok && !locked) roadPreview.pc = { ...(roadPreview.pc ?? { text: '', ok: true }), upkeep: upkeepPerDayText(freewayRunUpkeepPerDay(plan.tiles.length)) };
  }
  if (!zonePreview && !roadPreview && hoverTile) {
    pcPreview = hoverPcPreview(state.world, currentTool, hoverTile);
    if (pcPreview) {
      if (buildingKindForTool(currentTool) !== undefined) pcPreview.money = toolPrice(currentTool).cost;
    } else {
      // A building on several tiles always shows its price at the pointer, where it can go.
      const kind = buildingKindForTool(currentTool);
      if (kind !== undefined && isLargeBuilding(kind)) {
        const a = placementFor(state.world, kind, hoverTile.tx, hoverTile.ty);
        const blocker = state.world.placeBlocker(a.tx, a.ty, kind, a.rot);
        if (blocker === null) pcPreview = { at: hoverTile, building: { kind, tx: a.tx, ty: a.ty, rot: a.rot }, rings: [], tints: [], label: '', ok: true, money: toolPrice(currentTool).cost };
        // A seaport that does not fit: say what it needs. On a pond, that the water must reach the map edge.
        else if (hasDocks(kind) && blocker !== 'offMap') pcPreview = { at: hoverTile, building: { kind, tx: a.tx, ty: a.ty, rot: a.rot }, rings: [], tints: [], label: '', ok: false, money: toolPrice(currentTool).cost, note: t(blocker === 'notOpenWater' ? 'ui.hud.needsOpenWater' : 'ui.hud.needsDockSite') };
        // The land is free but there is no water beside it (a water pump): say so at the pointer.
        else if (blocker === 'noWater') pcPreview = { at: hoverTile, building: { kind, tx: a.tx, ty: a.ty }, rings: [], tints: [], label: '', ok: false, money: toolPrice(currentTool).cost, note: t('ui.hud.needsWater') };
        // A landmark whose site or city lacks something (sim/landmarks.ts): say what.
        else if (blocker !== null && blocker.startsWith('needs')) pcPreview = { at: hoverTile, building: { kind, tx: a.tx, ty: a.ty }, rings: [], tints: [], label: '', ok: false, money: toolPrice(currentTool).cost, note: t(`ui.hud.${blocker as LandmarkNeed}`, landmarkNeedParams(kind)) };
      }
    }
  }
  // A cloverleaf held over a freeway or a highway that crosses its middle takes those tiles over (sim/freeway.ts
  // cloverleafReplaces), and so does a freeway end held on a run's last two pairs (freewayEndReplaces): say what
  // it replaces and show the price with the deck's refund. Held on a freeway anywhere else, say why not.
  const overKind = buildingKindForTool(currentTool);
  if (!zonePreview && !roadPreview && hoverTile && (overKind === 37 || overKind === 35)) {   // BUILDING_FREEWAY_CLOVERLEAF, BUILDING_FREEWAY_END
    const a = placementFor(state.world, overKind, hoverTile.tx, hoverTile.ty);
    const check = state.world.checkPlacement(a.tx, a.ty, overKind, a.rot);
    if (check.ok && check.replaces && pcPreview) {
      const deck = check.replaces.freeway.length, refund = replacedDeckRefund(deck);
      pcPreview.money = formatMoney(Math.max(0, BALANCE.buildings[overKind].cost - refund));
      if (!pcPreview.note) {
        pcPreview.note = deck > 0 ? t('ui.freeway.cloverReplaces', { n: deck, money: refund >= 1000 && refund < 10_000 ? '$' + (refund / 1000).toFixed(1) + 'k' : formatMoney(refund) }) : t('ui.freeway.cloverReplacesHighway', { n: check.replaces.highway.length });
        pcPreview.good = true;
      }
    }
    // Placed just short of a run in line, it carries the run up to itself (freewayGapFill): the price shown
    // takes in that deck, as the charge does, when the city has the money for both.
    if (check.ok && pcPreview) {
      const base = Math.max(0, BALANCE.buildings[overKind].cost - replacedDeckRefund(check.replaces?.freeway.length ?? 0));
      const extra = freewayGapFillCost(state.world, freewayGapFill(state.world, a.tx, a.ty, overKind, a.rot).pairs);
      if (extra !== null && extra > 0 && state.world.budget.money >= base + extra) pcPreview.money = formatMoney(base + extra);
    } else if (!check.ok && !check.offMap && check.blocked.some((i) => state.world.layers.freeway[i] !== 0) && !(overKind === 37 && (check.replaces?.freeway.length ?? 0) > 0)) {
      // (A cloverleaf that IS centred on a run or a bend, with another freeway in its way, is not told to centre itself.)
      pcPreview = { at: hoverTile, building: { kind: overKind, tx: a.tx, ty: a.ty, rot: a.rot }, rings: [], tints: [], label: '', ok: false, money: toolPrice(currentTool).cost, note: t(overKind === 37 ? 'ui.freeway.cloverOffCenter' : 'ui.freeway.endOffEnd') };
    }
  }
  // Landscape tools: the stroke under way, or the brush under the pointer, and what it would do.
  const strokeTiles = input.landscapeStroke;
  const landscape = isLandscapeTool(currentTool) && hoverTile && state.world.grid.inBounds(hoverTile.tx, hoverTile.ty)
    ? landscapePreview(state.world, currentTool, strokeTiles ?? brushTiles(state.world, hoverTile.tx, hoverTile.ty, landscapeBrush()), hoverTile)
    : null;
  // A freeway piece (ramp, end, cloverleaf): its upkeep a day after its price and PC (owner 2026-12-05).
  {
    const kind = buildingKindForTool(currentTool);
    if (pcPreview?.money && kind !== undefined && isFreewayPiece(kind)) pcPreview.upkeep = upkeepPerDayText(buildingUpkeep(kind) * BALANCE.ticksPerDay);
  }
  if (landscape) pcPreview = null;
  // Annexing: a tool held over land the city has not bought is refused there. The renderer turns those tiles red;
  // the tag says why (owner 2026-12-12).
  const ownedTiles = ownedMask(state.world);
  allUnowned = false;
  if (ownedTiles && hoverTile && !landscape && currentTool !== 'none' && currentTool !== 'inspect') {
    const W = state.world.grid.width, kind = buildingKindForTool(currentTool);
    const off = (tx: number, ty: number) => state.world.grid.inBounds(tx, ty) && ownedTiles[ty * W + tx] === 0;
    let under: readonly { tx: number; ty: number }[] = [hoverTile];
    if (zonePreview) under = zonePreview.tiles;
    else if (roadPreview) under = roadPreview.tiles;
    else if (kind !== undefined && isLargeBuilding(kind)) {
      const a = placementFor(state.world, kind, hoverTile.tx, hoverTile.ty);
      under = shapeTiles(kind, a.tx, a.ty, a.rot).map((p) => ({ tx: p.x, ty: p.y }));
    }
    allUnowned = under.length > 0 && under.every((p) => off(p.tx, p.ty));
    if (under.some((p) => off(p.tx, p.ty))) {
      const note = t('ui.toast.unowned'), plan = zonePreview ?? roadPreview;
      // Red, and never "Free": the land is refused (ENG2's phone pass, #887).
      if (plan) { plan.ok = false; if (plan.label === t('ui.toolbar.free')) plan.label = ''; plan.pc = { ...(plan.pc ?? { text: '', ok: true }), ok: false, note }; }
      else {
        pcPreview ??= { at: hoverTile, rings: [], tints: [], label: '', ok: false, money: toolPrice(currentTool).cost };
        Object.assign(pcPreview, { ok: false, note, good: false, warning: false });
      }
    }
  }
  // A street that would end at a freeway's way in looks joined and is not: while it is locked, say so before it is paid for.
  if (hoverTile && roadClassForTool(currentTool) !== undefined && !allUnowned) {
    const opens = (roadPreview?.tiles ?? [hoverTile]).map((p) => lockedMouthBeside(state.world, p.tx, p.ty)).find((n) => n > 0);
    if (opens) {
      const note = t('ui.toast.freewayLockedShort', { n: opens.toLocaleString('en-US') });
      if (roadPreview) { if (!roadPreview.pc?.note) roadPreview.pc = { ...(roadPreview.pc ?? { text: '', ok: true }), note }; }
      else if (!pcPreview?.note) {
        pcPreview ??= { at: hoverTile, rings: [], tints: [], label: '', ok: true, money: toolPrice(currentTool).cost };
        Object.assign(pcPreview, { note, warning: true });
      }
    }
  }
  // A street that would end at a freeway's way in looks joined and is not: while it is locked, say so before it is paid for.
  if (hoverTile && roadClassForTool(currentTool) !== undefined && !allUnowned) {
    const opens = (roadPreview?.tiles ?? [hoverTile]).map((p) => lockedMouthBeside(state.world, p.tx, p.ty)).find((n) => n > 0);
    if (opens) {
      const note = t('ui.toast.freewayLockedShort', { n: opens.toLocaleString('en-US') });
      if (roadPreview) { if (!roadPreview.pc?.note) roadPreview.pc = { ...(roadPreview.pc ?? { text: '', ok: true }), note }; }
      else if (!pcPreview?.note) {
        pcPreview ??= { at: hoverTile, rings: [], tints: [], label: '', ok: true, money: toolPrice(currentTool).cost };
        Object.assign(pcPreview, { note, warning: true });
      }
    }
  }
  // Seats and beds on the map while placing a school or hospital, or looking at one.
  let seatView: { kind: number; gained: readonly number[] } | null = null;
  if (serviceKind !== undefined && hasCapacity(serviceKind)) {
    const can = hoverTile !== null && !allUnowned && state.world.isBuildable(hoverTile.tx, hoverTile.ty, false);
    const change = can ? seatsIfOpened(state.world, hoverTile!.tx, hoverTile!.ty, serviceKind) : null;
    seatView = { kind: serviceKind, gained: change ? change.gained : [] };
    // What the new building would do, under the price, unless the tag already has something to say.
    if (change && change.gainedResidents > 0 && !pcPreview?.note) {
      // With no political cost there is no tag yet: show the price so the note has somewhere to go.
      pcPreview ??= { at: hoverTile!, rings: [], tints: [], label: '', ok: true, money: toolPrice(currentTool).cost };
      pcPreview.note = t(seatWords(serviceKind) + '.gain', { n: Math.round(change.gainedResidents).toLocaleString('en-US') });
      pcPreview.good = true;
    }
  } else if (currentTool === 'inspect' && hoverTile) {
    const kind = state.world.layers.building[state.world.grid.idx(hoverTile.tx, hoverTile.ty)];
    if (kind !== 0 && hasCapacity(kind)) seatView = { kind, gained: [] };
  }
  // The school or health map: the same marks, without a tool selected.
  if (seatView === null && overlay === 'school') seatView = { kind: BUILDING_SCHOOL, gained: [] };
  else if (seatView === null && overlay === 'health') seatView = { kind: BUILDING_HOSPITAL, gained: [] };
  else if (seatView === null && overlay === 'police') seatView = { kind: BUILDING_POLICE, gained: [] };
  else if (seatView === null && overlay === 'fireCover') seatView = { kind: BUILDING_FIRE, gained: [] };
  // Behind the title: the city alone, with no pointer marks, badges or guides.
  if (titleUp) renderer.render(state.world, camera, { now, bare: true, smooth: tour.active });
  else renderer.render(state.world, camera, {
    smooth: tourPreview && tour.active, speed: state.scheduler.stopped ? 0 : state.scheduler.speed,
    seatView,
    pcPreview,
    requestOutcomes: timedMarks(requestFeedback.outcomes(performance.now())),
    areaHighlights: timedMarks(areaHighlights(performance.now())),
    hoverTile, tool: currentTool, coveragePreview: allUnowned ? null : coveragePreview, builtReach: inspectedReach(), now, roadPreview, zonePreview, landscape,
    overlay: overlay === 'traffic' || overlay === 'land' ? 'none' : overlay,   // the traffic and land overlays are drawn separately, below
    underground,
    lowBuildings,
    // The land you do not own, dimmed under the tool previews (a refused preview's red stays strong on a phone).
    underGuides: state.world.annex && !underground ? (ctx) => landOverlay.render(ctx, state.world, camera, landPanel.view, landPanel.chosen, landPanel.labels()) : undefined,
  });
  if (overlay === 'traffic' && !titleUp) trafficOverlay.render(renderer.ctx, state.world, camera, hoverTile);
  landPanel.update();
  if (DEBUG && !titleUp) drawMarkerPins(renderer.ctx, state.world, camera);
  if (governor.hud(now, hudChanged(panning), panning)) updatePanels(now);
  else if (panning) updatePinned();
  nextFrame(now);
}

/** What is pinned to a place on the map, so follows it on every frame of a pan: the badge tooltip and the ✓/✗ beside an aimed tile. */
function updatePinned(): void {
  badgeTooltip.update(currentTool === 'inspect');
  const aim = input.aim;
  // Touch, an Auto road started and no end aimed yet: ✗ alone beside the start, to drop it (audit A10).
  const start = !aim && document.body.classList.contains('hud-touch') ? input.autoRoadStart : null;
  const a = aim ?? (start ? { tile: start, from: start } : null);
  if (a) {
    const t0 = Math.min(a.tile.tx, a.from.tx), t1 = Math.max(a.tile.tx, a.from.tx) + 1, u0 = Math.min(a.tile.ty, a.from.ty), u1 = Math.max(a.tile.ty, a.from.ty) + 1;
    aimConfirm.update({
      x0: camera.worldToScreenX(Projection.tileToWorldX(t0)), x1: camera.worldToScreenX(Projection.tileToWorldX(t1)),
      y0: camera.worldToScreenY(Projection.tileToWorldY(u0)), y1: camera.worldToScreenY(Projection.tileToWorldY(u1)),
    }, viewWidth, viewHeight, !aim || allUnowned, renderer.priceTag);
  } else aimConfirm.update(null, viewWidth, viewHeight);
}

/**
 * The HUD and the panels, brought up to date. Not on every frame: when something they show changed
 * (hudChanged), while the player is doing something, and a few times a second otherwise (frameGovernor.ts).
 */
function updatePanels(now: number): void {
  hudSeen.x = camera.x; hudSeen.y = camera.y;
  markerPanel?.update();
  trafficTuning?.update();
  politicsTuning?.update();
  economyTuning?.update();
  // Touch: the Inspect pane opens on the far side of the screen from the tapped tile, chosen when the tile changes
  // (not as the map is panned under it): left/right on a wide screen, below/above on a tall one.
  if (hoverTile && document.body.classList.contains('hud-touch')) {
    const key = hoverTile.tx + ',' + hoverTile.ty;
    if (key !== infoAnchorFor) {
      infoAnchorFor = key;
      const x = camera.worldToScreenX(Projection.tileToWorldX(hoverTile.tx + 0.5)), y = camera.worldToScreenY(Projection.tileToWorldY(hoverTile.ty + 0.5));
      const half = TILE_SIZE * camera.zoom / 2 + 10, W = viewWidth, H = viewHeight;
      // Room each side leaves between the tile and the pane's far edge (the pane's anchors are in index.html); take the roomier.
      if (W > H) {
        const left = x - half - 8 - 8, right = W - 210 - (x + half + 8);
        tileInfoPanel.setAnchor(right >= left ? 'right' : 'left', right >= left ? right : left);
      } else {
        const above = y - half - Math.max(132, topBars[0].getBoundingClientRect().bottom + 8), below = H - 132 - (y + half);
        tileInfoPanel.setAnchor(below >= above ? 'bottom' : 'top', below >= above ? below : above);
      }
    }
  }
  tileInfoPanel.update(state.world, hoverTile, state.scheduler.speed === 0);
  if (document.body.classList.contains('hud-touch')) tileInfoPanel.clearBars(topBars);
  requestLogState.open = state.world.politics.requests.length;
  requestLogState.extra = fairCardShown(state.world) || marathonCardShown(state.world);
  // The marathon's route choice is open while its offer shows in the open Requests panel, and while the player draws
  // a route (the art draws the draft then).
  const biddable = (!state.world.bigEvent || (state.world.bigEvent.phase === 'done' && state.world.bigEvent.kind !== 'marathon')) && marathonCardShown(state.world);
  if (marathonDrawing && !biddable) stopDrawing();   // bid for, or another event came first
  const choosingNow = (requestLog.isOpen || marathonDrawing) && biddable;
  setMarathonChoosing(state.world, choosingNow);
  updateDrawBar();
  if (!choosingNow && marathonChoosing && overlay !== 'land') camera.zoomFloor = 0.25;
  marathonChoosing = choosingNow;
  toolbar.syncShown();
  requestLog.update();
  keepToastsClear();
  paneClose.update();
  updatePinned();
  if (ordinancePanel.isOpen && !ordinancesShown()) ordinancePanel.close();   // switched off while open
  ordinancePanel.update();
  landmarkPanel.update();
  econPanel.update();
  paneSheetUi.update();
  // The Land view counts as a pane: on a phone the toolbar folds out of the map's way (its card has a × to leave).
  hudCollapse.setPaneOpen(econPanel.isOpen || ordinancePanel.isOpen || requestLog.isOpen || landmarkPanel.isOpen || landPanel.view);
  const { rDemand, cDemand, iDemand } = state.world.stats;
  demandChart.update(state.world.tick, rDemand, cDemand, iDemand);
  if (hoverTile) setHud(statTile, `${hoverTile.tx}, ${hoverTile.ty}`);
  setHud(statCam, `${Math.round(camera.x)}, ${Math.round(camera.y)}`);
  setHud(statZoom, camera.zoom.toFixed(2) + '×');
  const pc = state.world.budget.politicalCapital;
  // Shown as "pc / cap". One-off bonuses can lift it past the cap: the bar
  // stays full and the figure brightens.
  const pcMax = pcCap(state.world);
  const pcOver = Math.floor(pc) > pcMax;
  setHud(statPC, pcOfCap(pc, pcMax));
  statPC.classList.toggle('critical', pc < pcMax * 0.2);
  statPC.classList.toggle('low',      pc >= pcMax * 0.2 && pc < pcMax * 0.5);
  statPC.classList.toggle('over',     pcOver);
  pcBar.classList.toggle('over', pcOver);
  // What the city gains a game day after ordinance upkeep (below the cap, not this tick's clamped gain), the figure
  // the Ordinances panel shows. A city that loses PC drains: red arrow, striped bar. The tutorial holds PC full
  // (tutorial/rules.ts), so a drain there means nothing: show a calm, full bar.
  const pcPerDay = state.world.tutorial ? 0 : pcOutlook(state.world).now;
  const draining = pcPerDay < -0.05;
  // Political debt (below 0, from closing services): everything that costs PC is refused until it is paid off.
  const inDebt = pc < 0;
  // An arrow, not the exact rate (owner, 2026-12-07); the rate is in its tooltip.
  const pcArrow = pcTrendShown.update(pcTrend(pcPerDay, pc, pcMax, gainLevel(state.world, pcPerDay) !== 'fine'), now);
  setHud(statPCTrend, PC_TREND_GLYPH[pcArrow]);
  statPCTrend.classList.toggle('up', pcArrow === 'up');
  statPCTrend.classList.toggle('down', pcArrow === 'down');
  const pcTip = pcTooltip(state.world);
  if (statPC.title !== pcTip) { statPC.title = pcTip; statPCTrend.title = pcTip; }
  setHud(statPCRate, inDebt ? t('ui.hud.pcDebt') : '');
  statPC.classList.toggle('debt', inDebt);
  statPCRate.classList.toggle('debt', inDebt);
  pcBar.parentElement!.classList.toggle('debt', inDebt);
  statPCRate.classList.toggle('draining', draining);
  statPC.classList.toggle('draining', draining);
  pcBar.classList.toggle('draining', draining);
  // In whole percent, and written only when that changes: the bar's width has a 0.3 s transition, and PC creeps a
  // little every tick, so a finer width started a layout-and-paint animation of the stats box twice a second at
  // 1× (~24 layouts a second for a change under a pixel; ENGINEER 3, battery, 2026-12-14).
  const pcWidth = Math.round(Math.max(0, Math.min(100, (pc / pcMax) * 100))) + '%';
  if (pcBarShown.width !== pcWidth) { pcBarShown.width = pcWidth; (pcBar as HTMLElement).style.width = pcWidth; }
  const pcColour = pcOver ? '#c9fff1' : pc < pcMax * 0.2 ? '#e07070' : pc < pcMax * 0.5 ? '#e0b050' : '#7dd8c0';
  if (pcBarShown.colour !== pcColour) { pcBarShown.colour = pcColour; (pcBar as HTMLElement).style.background = pcColour; }
  setHud(statMoney, formatMoney(state.world.budget.money));
  statMoney.classList.toggle('negative', state.world.budget.money < 0);
  // Trend arrow: green up while earning, red down while spending; doubled when the gap is large.
  const { income, expenses } = state.world.budget;
  const trend = moneyTrend(income, expenses);
  setHud(statMoneyTrend, TREND_GLYPH[trend]);
  statMoneyTrend.classList.toggle('up', trend === 'up' || trend === 'up2');
  statMoneyTrend.classList.toggle('down', trend === 'down' || trend === 'down2');
  const net = (income - expenses) * BALANCE.ticksPerDay;
  const trendTitle = t('ui.hud.moneyTrend', { amount: (net > 0 ? '+' : '') + formatMoney(net) });
  if (statMoneyTrend.title !== trendTitle) statMoneyTrend.title = trendTitle;   // only when the text changes: an attribute write is a DOM change
  debtUi.update();
  toastPanel.checkFull(state.world);
  for (const u of unlockNews.check()) { const { title, what } = unlockText(u); unlockCard(u, title, what); }
  const formed = toastPanel.quiet ? null : firstDistrictFormed(state.world);
  if (formed) {
    const world = state.world, { bounds } = formed;
    toastPanel.showToast(t('ui.toast.firstDistrictTitle', { name: districtName(formed, getLocale()) ?? '' }), t('ui.toast.firstDistrict'), 'info', undefined, { ms: 25000, full: true, keep: true, onClick: () => {
      if (state.world !== world) return;
      if (overlay !== 'vibe') toggleOverlay('vibe');
      focusArea(bounds);
    } });
  }
  setHud(statPop, state.world.stats.population.toLocaleString('en-US'));
  {
    const rung = cityRung(state.world);
    setHud(statTitle, rung ? t(`ui.ladder.titles.${rung.id}` as 'ui.ladder.titles.town') : '');
  }
  // Demand / supply; red while demand outruns supply.
  const utility = (el: HTMLElement, demand: number, supply: number) => {
    setHud(el, `${demand.toLocaleString('en-US')} / ${supply.toLocaleString('en-US')}`);
    el.classList.toggle('short', demand > supply);
  };
  const stats = state.world.stats;
  utility(statPower, stats.powerDemand, stats.powerSupply);
  utility(statWater, stats.waterDemand, stats.waterSupply);
  utility(statSewage, stats.sewageDemand, stats.sewageSupply);
  setHud(statServices, `${state.world.stats.servicesCoveredZones}`);
  setHud(statCongestion, `${state.world.stats.avgCongestion}`);
  setHud(statDate, formatDate(state.world));
}

// ── Autosave ──────────────────────────────────────────────────────────────────
// Saved every ~60s of unpaused play (autosave.tick in the frame loop), 3 s after the
// player's last edit (paused or not), and whenever the tab is hidden or closed.

// That save does not land before a refresh or a closed tab is gone (IndexedDB is asynchronous), so the
// camera view is also kept synchronously in localStorage for the autosave it goes with (savedView.ts).
function saveOnLeave(): void {
  if (titleUp || autosaveHeld || crashed) return;
  // First, the copy that cannot be lost: localStorage is synchronous, IndexedDB's write often is not done before the page is gone.
  try { writeLeaveSave(titleStore, manager.exportGame(state.world, AUTOSAVE_NAME)); } catch (err) { console.warn('Could not keep the city on leaving:', err); }
  const savedAt = manager.savedAtOf(state.world, slotFor(state.world));
  if (savedAt !== null) writeLeaveView(titleStore, playerView(), savedAt);
  void autosave.saveNow();
}
// The language switcher saves a city in play and waits for it before it reloads (ui/LanguagePicker.ts).
setLiveCitySave(async () => {
  if (titleUp || autosaveHeld || crashed) { return true; }   // nothing of the player's to keep, or it was kept at the crash
  const ok = await autosave.saveNow();
  if (ok) { const savedAt = manager.savedAtOf(state.world, slotFor(state.world)); if (savedAt !== null) writeLeaveView(titleStore, playerView(), savedAt); }
  return ok;
});
document.addEventListener('visibilitychange', () => { if (document.visibilityState === 'hidden') saveOnLeave(); });
window.addEventListener('pagehide', saveOnLeave);

/**
 * The showcase must never fail while it sits behind the title: its funds are
 * held every frame, and if the city still declines over a long idle it starts
 * again from its save file, the camera staying where it is.
 */
function keepShowcase(): void {
  if (!showcase) return;
  showcase.keeper.hold(state.world);
  if (!showcase.keeper.declined(state.world)) return;
  const { text } = showcase, { x, y, zoom } = camera;
  const world = manager.importGame(text);
  startGame(world, true);
  showcase = { text, keeper: new ShowcaseKeeper(world) };
  camera.zoom = zoom; camera.x = x; camera.y = y;
}

/** The showcase city for the title screen and its save file, or null if the site has none (or it will not load). */
async function loadShowcase(): Promise<{ world: World; text: string } | null> {
  try {
    const res = await fetch(import.meta.env.BASE_URL + SHOWCASE_PATH);
    if (!res.ok) return null;
    const text = await res.text();
    return { world: manager.importGame(text), text };
  } catch (err) {
    console.warn('No showcase city for the title screen:', err);
    return null;
  }
}

// Resume the autosaved city if there is one; or, on the first launch of the
// day, put the showcase city behind the title screen and hold the player's
// city for Continue. Then start the frame loop.
async function boot(): Promise<void> {
  let saved: World | null = null;
  try {
    await adoptLeaveSave(titleStore, manager, AUTOSAVE_SLOT);   // a refresh's save that IndexedDB did not get to
    saved = await manager.loadGame(AUTOSAVE_SLOT, AUTOSAVE_BACKUP_SLOT);
    // The view on leaving, if it was kept for this very autosave, is newer than the one inside it.
    const savedAt = saved ? manager.savedAtOf(saved, AUTOSAVE_SLOT) : null;
    const left = savedAt !== null ? leaveViewFor(titleStore, savedAt) : null;
    if (saved && left) rememberView(saved, left);
  } catch (err) {
    // The save stays where it is until the next autosave, and a copy is already in the backup slot.
    console.warn('Could not load autosave:', err);
    if (err instanceof NewerSaveError) autosaveHeld = true;
    const notice = err instanceof NewerSaveError
      ? () => toastPanel.showToast(t('ui.toast.newerSaveTitle'), t('ui.toast.newerSave'), 'alert')
      : () => toastPanel.showToast(t('ui.toast.savedCityUnreadableTitle'), t('ui.toast.savedCityUnreadable'), 'alert');
    // Under the title nothing else shows: the notice waits until the player starts or loads a city.
    if (titleUp) afterTitle.push(notice); else notice();
  }
  // Left in the practice town: a reload goes back to it, the player's city held in its own slot.
  let practice: World | null = null;
  if (inPractice(titleStore)) {
    try { practice = await manager.loadGame(PRACTICE_SLOT); } catch (err) { console.warn('Could not load the practice town:', err); }
  }
  if (!titleUp) {
    if (practice) {
      realCity = saved && hasBuilt(saved) ? saved : null;
      startGame(practice, false, savedViewOf(practice));
    } else if (saved) startGame(saved, false, savedViewOf(saved));
    return;
  }
  if (practice && !(saved && hasBuilt(saved))) saved = practice;   // Continue: the player's city first
  savedWorld = saved;
  const shown = await loadShowcase();
  if (shown) {
    startGame(shown.world, true);
    showcase = { text: shown.text, keeper: new ShowcaseKeeper(shown.world) };
  } else {
    // No showcase: tour the player's own city instead (or the empty default map), PAUSED,
    // so that nothing happens to it while nobody is playing.
    if (saved) startGame(saved, true);
    setSpeed(0);
  }
  tour.start(performance.now());
  titleScreen.ready(saved !== null, saved === null && !tutorialDone());
}
void boot().finally(() => requestAnimationFrame(frame));

// ── Music ─────────────────────────────────────────────────────────────────────

const musicManager = new MusicManager((name) => musicPanel.onTrackChange(name));
const musicPanel = new MusicPanel(musicManager, sfx);
{
  // On a phone the music bar and the notices sit bottom left, where the views' keys are drawn: they go above both.
  const bars = ['music-panel', 'toast-container'].map((id) => document.getElementById(id)).filter((e) => e !== null);
  const place = (): void => {
    let lift = 0;
    if (document.body.classList.contains('hud-touch')) for (const bar of bars) {
      const r = bar.getBoundingClientRect();
      if (r.height > 0 && r.top > window.innerHeight / 3) lift = Math.max(lift, Math.round(window.innerHeight - r.top));
    }
    legendPlace.lift = lift;
    // An open toolbar reaching down to the keys takes its columns too.
    const tools = document.getElementById('toolbar')?.getBoundingClientRect();
    const covered = document.body.classList.contains('hud-touch') && tools && tools.height > 0 && tools.bottom > window.innerHeight - lift - 120;
    legendPlace.clear = covered ? Math.max(0, Math.round(window.innerWidth - tools.left)) : 0;
    wakeLoop();
  };
  if (typeof ResizeObserver !== 'undefined') {
    const seen = new ResizeObserver(place);
    for (const bar of [...bars, document.getElementById('toolbar')!]) seen.observe(bar);
  }
  new MutationObserver(place).observe(document.body, { attributes: true, attributeFilter: ['class'] });   // hud-touch, the title screen
  window.addEventListener('resize', place);
  place();
}
sfx.setMusic(musicManager);
// The keyboard's play/pause key, headphone taps and the system's Now Playing controls pause all the game's sound
const mediaKeys = new MediaKeys(musicManager, sfx);

// Auto-play on first interaction, except under browser automation
// (Playwright / Puppeteer / headless Chrome set navigator.webdriver) or with
// ?music=off, so agents driving the game don't fill the room with music.
// The music panel's play button still works either way.
const musicAutoplayOff =
  navigator.webdriver === true ||
  new URLSearchParams(location.search).get('music') === 'off';
const startMusic = () => {
  if (!mediaKeys.isPaused) musicManager.start(); // left paused by the media keys last time: stay quiet
  musicPanel.updateUI();
  window.removeEventListener('mousedown', startMusic);
  window.removeEventListener('touchstart', startMusic);
  window.removeEventListener('keydown', startMusic);
};
if (!musicAutoplayOff) {
  window.addEventListener('mousedown', startMusic);
  window.addEventListener('touchstart', startMusic);
  window.addEventListener('keydown', startMusic);
}
