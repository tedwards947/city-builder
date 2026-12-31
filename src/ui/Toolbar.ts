// The toolbar: a palette of icon tiles under the stats panel.
//
// A tile is either one thing (View, Clear, Undo) or a family (Roads, Zones,
// Services…). A family tile shows the member last picked; clicking it arms
// that member and opens a fly-out with the rest, so the common case is one
// click. Everything is built from TOOLBAR below: to add a tool, add an item to
// a family; to add a family, add an entry.

import { reduceAnimation } from '../render/ambient';
import { dayNight, daylightEnabled } from '../render/daylight';
import { soundBoxOpen } from './soundBox';
import { VERSION_LABEL } from '../version';
import { perDay } from './perDay';
import { landmarkToolKind } from '../sim/landmarks';
import { districtViewOn } from '../render/districtMap';
import { BUILDING_LARGE_POWER_PLANT, BUILDING_LARGE_WATER_PLANT, BUILDING_LARGE_SEWAGE_PLANT, BUILDING_SEAPORT, BUILDING_AIRPORT, BUILDING_STATION, BUILDING_STATION_L, BUILDING_STATION_ELEVATED, BUILDING_RAMP_ELEVATED, BUILDING_RAMP_SUBWAY, BUILDING_SUBWAY_STATION, BUILDING_SUBWAY_CROSS } from '../sim/constants';
import { BRUSH_RADII, landscapeBrush, setLandscapeBrush, treeChoice, setTreeChoice } from '../input/landscape';
import { TREE_SPECIES_MAX } from '../sim/landscaping';
import { WILD_SPECIES, drawTreeIcon, loadWildTrees } from '../render/clay/wildTrees';
import type { Tool, RoadMode } from '../input/InputController';
import { roadClassForTool, zoneForTool, trackLevelForTool } from '../input/InputController';
import type { ZoneMode } from '../input/zoneFill';
import { BALANCE } from '../data/balance';
import { buildingUpkeep } from '../sim/serviceValue';
import { unlockPopulation } from '../sim/leisure';
import {
  ROAD_HIGHWAY, BUILDING_POWER_PLANT, BUILDING_WATER_TOWER, BUILDING_SEWAGE_PLANT,
  BUILDING_POLICE, BUILDING_FIRE, BUILDING_SCHOOL, BUILDING_HOSPITAL, BUILDING_PARK,
} from '../sim/constants';
import { nuisanceRings } from '../sim/politics';
import type { NuisanceConfig } from '../sim/politics';
import { PC_SYMBOL } from './pcFormat';
import { ordinancesShown } from './OrdinancePanel';
import { requestLogShown, requestLogState } from './RequestLog';
import { landViewShown, landToolsShown } from './LandPanel';
import { t } from '../i18n';
import { BUILDING_SEWAGE_WORKS, BUILDING_WATERWORKS, BUILDING_FIRE_HQ, BUILDING_POLICE_HQ, BUILDING_GENERAL_HOSPITAL, BUILDING_NUCLEAR_PLANT, BUILDING_UNIVERSITY } from '../sim/constants';
import { BUILDING_MID_PARK, BUILDING_BIG_PARK, BUILDING_BEACH_PARK, BUILDING_LIDO, BUILDING_PLAZA, BUILDING_MUSEUM, BUILDING_DRIVE_IN, BUILDING_STADIUM, BUILDING_FAIRGROUND, BUILDING_AQUATICS, BUILDING_ARENA, BUILDING_VILLAGE, BUILDING_GAMES_MONUMENT, oldSizeKind } from '../sim/constants';
import { placementRules } from '../sim/buildingShapes';
import { iconSvg } from './toolbarIcons';
import type { IconName } from './toolbarIcons';

export type ToolbarOverlay = 'traffic' | 'vibe' | 'school' | 'health' | 'police' | 'fireCover' | 'landValue' | 'land';
export type ToolbarAction = 'new' | 'save' | 'load' | 'tutorial' | 'budget' | 'ordinances' | 'requests' | 'landmarks' | 'undo' | 'redo' | 'underground' | 'lowBuildings' | 'sound' | 'reduceAnimation' | 'dayNight';

/** One pickable thing. `key` names its strings: ui.toolbar.<key> and ui.toolbarDesc.<key>. */
export interface ToolbarItem {
  key: string;
  icon: IconName;
  tool?: Tool;
  overlay?: ToolbarOverlay;
  action?: ToolbarAction;
  /**
   * Keyboard shortcut, lower case. A single key is acted on by main.ts (it
   * picks the tool or toggles the overlay); one with 'mod+' is handled there by
   * hand and is listed here only so the tooltip can show it.
   */
  hotkey?: string;
  /** A second key that does the same and is not shown (the old crime and fire cover views' keys). */
  altHotkey?: string;
  /** Another ui.toolbarDesc string for now, if any (the Vibe view while it shows districts). */
  descKey?: () => string | undefined;
  /** If given and it returns false, the item is left out (a feature not switched on yet). */
  shown?: () => boolean;
  /** For a switch: whether it is on now (its row is marked; its family's button stays as it is). */
  on?: () => boolean;
  /** If given and above 0, the item is locked until the city has this many residents (shown greyed out with the number). */
  lockedAt?: () => number;
  /** If given and above 0, a small number on the tile (things waiting). */
  count?: () => number;
  /** Extra class for the icon (the zone colours). */
  cls?: string;
  /** In a fly-out, draw a thin line above this item (it starts a new group). */
  sepBefore?: boolean;
}
export interface ToolbarFamily {
  /** Names the family: ui.toolbar.<family>. */
  family: string;
  icon: IconName;
  items: ToolbarItem[];
}
export type ToolbarEntry = ToolbarItem | ToolbarFamily | 'sep';

/**
 * Residents a capstone still needs before it can be built (0 once unlocked), set by main.ts from
 * sim/leisure.ts buildingUnlocked/unlockPopulation. A locked capstone is left out, or with `showLocked` (?debug=true)
 * shown greyed out with that number, as the other locked tools are.
 */
export const capstoneLocks = { need: (_tool: Tool): number => 0, showLocked: false };
/** Whether the toolbar lists a Games building: set by main.ts from sim/games.ts gamesToolShown (from the bid on). Nothing until it is set. */
export const gamesTools = { shown: (_tool: Tool): boolean => false };
/** Whether the toolbar lists a capstone: the city can build it, or has it. */
function capstoneShown(tool: Tool): boolean {
  return capstoneLocks.showLocked || capstoneLocks.need(tool) <= 0 || onePerCity.built(tool);
}

/**
 * Whether the city already has the one building `tool` places that it may have only one of
 * (placementRules onePerCity: the capstones, the airport, the museum and the stadium). Such an
 * item shows greyed out as built, and comes back if that building is bulldozed.
 */
export function builtOnce(world: { buildings: readonly { kind: number }[] }, tool: Tool): boolean {
  const kind = BUILDING_KIND[tool];
  return kind !== undefined && placementRules(kind).onePerCity === true && (kindsBuilt(world.buildings).has(kind) || kindsBuilt(world.buildings).has(oldSizeKind(kind)));   // a building that grew counts in either size
}
/**
 * The kinds standing in a building list, worked out again only when the list changes length (a building added
 * or removed): the toolbar asks for each of its items every frame (ENG3: 36k–71k scans a frame on big cities).
 */
let builtMemo: { list: readonly { kind: number }[]; n: number; kinds: Set<number> } | null = null;
function kindsBuilt(list: readonly { kind: number }[]): Set<number> {
  if (builtMemo && builtMemo.list === list && builtMemo.n === list.length) return builtMemo.kinds;
  const kinds = new Set<number>();
  for (const b of list) kinds.add(b.kind);
  builtMemo = { list, n: list.length, kinds };
  return kinds;
}
/**
 * The Landmarks button's hooks, set by main.ts to the landmark picker's (ui/LandmarkPanel.ts openLandmarks and
 * landmarksShown on the current world). Until then the button stays hidden.
 */
export const landmarkButton = { shown: (): boolean => false, open: (): void => {} };
/** Set by main.ts to builtOnce on the current world. */
export const onePerCity = { built: (_tool: Tool): boolean => false };
/** Why an item cannot be picked now (locked until a population, or already built), or null. */
function blockedLabel(item: ToolbarItem): string | null {
  if (item.tool !== undefined && onePerCity.built(item.tool)) return t('ui.toolbar.builtOnce');
  const need = item.lockedAt?.() ?? 0;
  return need > 0 ? t('ui.toolbar.lockedAt', { n: need.toLocaleString('en-US') }) : null;
}

const isShown = (i: ToolbarItem): boolean => i.shown === undefined || i.shown();

export const TOOLBAR: ToolbarEntry[] = [
  { key: 'view', icon: 'view', tool: 'none', hotkey: '1' },
  { key: 'inspect', icon: 'inspect', tool: 'inspect', hotkey: 'i' },
  { key: 'clear', icon: 'bulldoze', tool: 'bulldoze', hotkey: '9' },
  { family: 'roads', icon: 'street', items: [
    { key: 'street', icon: 'street', tool: 'road', hotkey: '2' },
    { key: 'avenue', icon: 'avenue', tool: 'avenue', hotkey: 'a' },
    { key: 'highway', icon: 'highway', tool: 'highway', hotkey: 'h' },
  ] },
  // Freeways (FREEWAY_DESIGN.md; their own tile, owner 2026-12-05): the raised run and its pieces, locked until the
  // unlock population.
  { family: 'freeways', icon: 'freeway', items: [
    { key: 'freeway', icon: 'freeway', tool: 'freeway', lockedAt: () => capstoneLocks.need('freeway') },
    { key: 'freewayRamp', icon: 'freewayRamp', tool: 'freewayRamp', lockedAt: () => capstoneLocks.need('freewayRamp') },
    { key: 'freewayEnd', icon: 'freewayEnd', tool: 'freewayEnd', lockedAt: () => capstoneLocks.need('freewayEnd') },
    { key: 'freewayCloverleaf', icon: 'freewayCloverleaf', tool: 'freewayCloverleaf', lockedAt: () => capstoneLocks.need('freewayCloverleaf') },
  ] },
  // Rail (RAIL_DESIGN.md), by level: ground track and its two stations, then
  // elevated, then subway. Each level after the first starts a new group.
  { family: 'rail', icon: 'track', items: [
    { key: 'track', icon: 'track', tool: 'rail' },
    { key: 'station', icon: 'station', tool: 'station' },
    { key: 'stationL', icon: 'stationL', tool: 'stationL' },
    { key: 'trackElevated', icon: 'trackElevated', tool: 'railElevated', sepBefore: true },
    { key: 'rampElevated', icon: 'rampUp', tool: 'rampElevated' },
    { key: 'stationElevated', icon: 'stationElevated', tool: 'stationElevated' },
    { key: 'trackSubway', icon: 'trackSubway', tool: 'railSubway', sepBefore: true },
    { key: 'rampSubway', icon: 'portal', tool: 'rampSubway' },
    { key: 'subwayStation', icon: 'subway', tool: 'subwayStation' },
    { key: 'subwayCross', icon: 'subwayCross', tool: 'subwayCross' },
  ] },
  // Trade (SEAPORT_DESIGN.md): a yard on land with docks over open water;
  // the airport (art/clay-set/airport3.html): one per city, 12×5, never turned.
  { family: 'ports', icon: 'port', items: [
    { key: 'seaport', icon: 'port', tool: 'seaport' },
    { key: 'airport', icon: 'plane', tool: 'airport' },
  ] },
  { family: 'zones', icon: 'res', items: [
    { key: 'res', icon: 'res', tool: 'zoneR', cls: 'tb-r', hotkey: '3' },
    { key: 'com', icon: 'com', tool: 'zoneC', cls: 'tb-c', hotkey: '4' },
    { key: 'ind', icon: 'ind', tool: 'zoneI', cls: 'tb-i', hotkey: '5' },
    // A farmstead (sim/farmland.ts; owner's pick C, 2026-12-13): in every city (owner, 2026-12-29).
    { key: 'farmstead', icon: 'farmstead', tool: 'farmstead', hotkey: 'y', sepBefore: true, shown: landToolsShown },
  ] },
  { family: 'utilities', icon: 'power', items: [
    { key: 'plant', icon: 'power', tool: 'power', hotkey: '6' },
    { key: 'water', icon: 'water', tool: 'water', hotkey: '7' },
    { key: 'sewage', icon: 'sewage', tool: 'sewage', hotkey: '8' },
    // Buildings on several tiles (BIG_BUILDINGS_DESIGN.md): ?debug=true only until they are balanced.
    { key: 'largePlant', icon: 'power', tool: 'largePower' },
    { key: 'largeWater', icon: 'water', tool: 'largeWater' },
    { key: 'largeSewage', icon: 'sewage', tool: 'largeSewage' },
  ] },
  { family: 'services', icon: 'police', items: [
    { key: 'police', icon: 'police', tool: 'police', hotkey: '0' },
    { key: 'fireStation', icon: 'fire', tool: 'fire', hotkey: 'q' },
    { key: 'school', icon: 'school', tool: 'school', hotkey: 'w' },
    { key: 'hospital', icon: 'hospital', tool: 'hospital', hotkey: 'e' },
  ] },
  // Leisure (LEISURE_DESIGN.md), the design's two categories (BALANCE.leisure.kinds[kind].category):
  // parks and leisure repeat, unique buildings are one a city.
  { family: 'parks', icon: 'park', items: [
    { key: 'park', icon: 'park', tool: 'park', hotkey: 'r' },
    { key: 'midPark', icon: 'park', tool: 'midPark' },
    { key: 'bigPark', icon: 'park', tool: 'bigPark' },
    { key: 'beachPark', icon: 'beach', tool: 'beachPark' },
    { key: 'lido', icon: 'lido', tool: 'lido' },
    { key: 'plaza', icon: 'monument', tool: 'plaza' },
  ] },
  { family: 'unique', icon: 'stadium', items: [
    { key: 'museum', icon: 'museum', tool: 'museum', lockedAt: () => capstoneLocks.need('museum') },
    // The drive-in theater and its yearly car cruise (live since 1.2).
    { key: 'driveIn', icon: 'driveIn', tool: 'driveIn', lockedAt: () => capstoneLocks.need('driveIn') },
    { key: 'stadium', icon: 'stadium', tool: 'stadium', lockedAt: () => capstoneLocks.need('stadium') },
    // The Herculean Games' buildings (sim/gamesVenues.ts): each from when it may be placed (gamesBuildingAllowed), or once one stands.
    { key: 'aquatics', icon: 'aquatics', tool: 'aquatics', sepBefore: true, shown: () => gamesTools.shown('aquatics') },
    { key: 'arena', icon: 'arena', tool: 'arena', shown: () => gamesTools.shown('arena') },
    { key: 'village', icon: 'village', tool: 'village', shown: () => gamesTools.shown('village') },
    { key: 'gamesMonument', icon: 'gamesMonument', tool: 'gamesMonument', shown: () => gamesTools.shown('gamesMonument') },
  ] },
  // Capstones (CAPSTONE_DESIGN.md): whole-city buildings, one of each per city, in the order they unlock.
  // Each has its own icon, drawn from its art (owner's pick B, 2026-11-21), and shows only once the city can build it (owner,
  // 2026-12-25; a card says so, ui/unlockNews.ts): with none yet, the whole button is hidden.
  { family: 'capstones', icon: 'monument', items: [
    { key: 'sewageWorks', icon: 'capSewage', tool: 'sewageWorks', lockedAt: () => capstoneLocks.need('sewageWorks'), shown: () => capstoneShown('sewageWorks') },
    { key: 'waterworks', icon: 'capWater', tool: 'waterworks', lockedAt: () => capstoneLocks.need('waterworks'), shown: () => capstoneShown('waterworks') },
    { key: 'fireHq', icon: 'capFire', tool: 'fireHq', lockedAt: () => capstoneLocks.need('fireHq'), shown: () => capstoneShown('fireHq') },
    { key: 'policeHq', icon: 'capPolice', tool: 'policeHq', lockedAt: () => capstoneLocks.need('policeHq'), shown: () => capstoneShown('policeHq') },
    { key: 'generalHospital', icon: 'capHospital', tool: 'generalHospital', lockedAt: () => capstoneLocks.need('generalHospital'), shown: () => capstoneShown('generalHospital') },
    { key: 'nuclearPlant', icon: 'capNuclear', tool: 'nuclearPlant', lockedAt: () => capstoneLocks.need('nuclearPlant'), shown: () => capstoneShown('nuclearPlant') },
    { key: 'university', icon: 'capCampus', tool: 'university', lockedAt: () => capstoneLocks.need('university'), shown: () => capstoneShown('university') },
  ] },
  // Landmarks (LATE_GAME_DESIGN.md §1): ~20 unique RCI buildings unlocked by the city's rung, all behind ONE button
  // that opens their picker (owner: keep the toolbar uncrowded). Shown from the first rung that has one.
  { key: 'landmarks', icon: 'landmark', action: 'landmarks', shown: () => landmarkButton.shown() },
  // Landscape (art/clay-set/landscape-tools.html, owner's pick A1): a brush for trees and water.
  { family: 'landscape', icon: 'tree', items: [
    { key: 'trees', icon: 'tree', tool: 'trees', hotkey: 'k' },
    { key: 'addWater', icon: 'addWater', tool: 'addWater' },
    { key: 'removeWater', icon: 'removeWater', tool: 'removeWater' },
    // The Ground brush (sim/countryside.ts groundQuote): repaint your own land's ground.
    { key: 'groundGrass', icon: 'groundGrass', tool: 'groundGrass', sepBefore: true, shown: landToolsShown },
    { key: 'groundScrub', icon: 'groundScrub', tool: 'groundScrub', shown: landToolsShown },
    { key: 'groundDesert', icon: 'groundDesert', tool: 'groundDesert', shown: landToolsShown },
  ] },
  'sep',
  // Ways of looking at the city: the data maps, then the underground view.
  { family: 'views', icon: 'layers', items: [
    { key: 'traffic', icon: 'traffic', overlay: 'traffic', hotkey: 't' },
    { key: 'vibe', icon: 'vibe', overlay: 'vibe', hotkey: 'v', descKey: () => (districtViewOn() ? 'vibeDistricts' : undefined) },
    { key: 'landValueMap', icon: 'landValue', overlay: 'landValue', hotkey: 'm' },
    { key: 'schoolMap', icon: 'school', overlay: 'school', hotkey: 'g' },
    { key: 'healthMap', icon: 'hospital', overlay: 'health', hotkey: 'b' },
    { key: 'policeMap', icon: 'police', overlay: 'police', hotkey: 'p', altHotkey: 'c' },
    { key: 'fireMap', icon: 'fire', overlay: 'fireCover', hotkey: 'f', altHotkey: 'j' },
    // U also switches it (main.ts); no hotkey here, so the key is not handled twice.
    { key: 'undergroundView', icon: 'underground', action: 'underground', sepBefore: true },
    { key: 'lowBuildings', icon: 'lowBuildings', action: 'lowBuildings' },
  ] },
  // The Land view (annexing; ui/LandPanel.ts, render/landOverlay.ts): only in a city with land still to buy.
  { key: 'landView', icon: 'land', overlay: 'land', hotkey: 's', shown: landViewShown },
  { key: 'econ', icon: 'budget', action: 'budget' },
  { key: 'ordinances', icon: 'ordinances', action: 'ordinances', hotkey: 'o', shown: ordinancesShown },
  { key: 'requests', icon: 'requests', action: 'requests', hotkey: 'l', shown: requestLogShown, count: () => requestLogState.open },
  { key: 'undo', icon: 'undo', action: 'undo', hotkey: 'mod+z' },
  { key: 'redo', icon: 'redo', action: 'redo', hotkey: 'mod+shift+z' },
  { family: 'menu', icon: 'menu', items: [
    { key: 'new', icon: 'newCity', action: 'new' },
    { key: 'save', icon: 'save', action: 'save' },
    { key: 'load', icon: 'load', action: 'load' },
    { key: 'tutorial', icon: 'tutorial', action: 'tutorial' },
    // The music box, shown or put away (ui/soundBox.ts).
    { key: 'sound', icon: 'sound', action: 'sound', on: soundBoxOpen, sepBefore: true },
    // The battery saver (render/ambient.ts).
    { key: 'reduceAnimation', icon: 'reduceAnimation', action: 'reduceAnimation', on: reduceAnimation },
    { key: 'dayNight', icon: 'dayNight', action: 'dayNight', on: dayNight, shown: daylightEnabled },
  ] },
];

const BUILDING_KIND: Partial<Record<Tool, number>> = {
  sewageWorks: BUILDING_SEWAGE_WORKS, waterworks: BUILDING_WATERWORKS, fireHq: BUILDING_FIRE_HQ, policeHq: BUILDING_POLICE_HQ, generalHospital: BUILDING_GENERAL_HOSPITAL, nuclearPlant: BUILDING_NUCLEAR_PLANT, university: BUILDING_UNIVERSITY,
  midPark: BUILDING_MID_PARK, bigPark: BUILDING_BIG_PARK, beachPark: BUILDING_BEACH_PARK, lido: BUILDING_LIDO, plaza: BUILDING_PLAZA, museum: BUILDING_MUSEUM, driveIn: BUILDING_DRIVE_IN, stadium: BUILDING_STADIUM, fairground: BUILDING_FAIRGROUND, aquatics: BUILDING_AQUATICS, arena: BUILDING_ARENA, village: BUILDING_VILLAGE, gamesMonument: BUILDING_GAMES_MONUMENT,
  power: BUILDING_POWER_PLANT, water: BUILDING_WATER_TOWER, sewage: BUILDING_SEWAGE_PLANT,
  largePower: BUILDING_LARGE_POWER_PLANT, largeWater: BUILDING_LARGE_WATER_PLANT, largeSewage: BUILDING_LARGE_SEWAGE_PLANT, seaport: BUILDING_SEAPORT, airport: BUILDING_AIRPORT, station: BUILDING_STATION, stationL: BUILDING_STATION_L,
  rampElevated: BUILDING_RAMP_ELEVATED, stationElevated: BUILDING_STATION_ELEVATED, rampSubway: BUILDING_RAMP_SUBWAY, subwayStation: BUILDING_SUBWAY_STATION, subwayCross: BUILDING_SUBWAY_CROSS,
  police: BUILDING_POLICE, fire: BUILDING_FIRE, school: BUILDING_SCHOOL,
  hospital: BUILDING_HOSPITAL, park: BUILDING_PARK,
  freewayRamp: 34, freewayEnd: 35, freewayCloverleaf: 37,   // BUILDING_FREEWAY_RAMP, _END, _CLOVERLEAF (sim/constants.ts)
  farmstead: 100,   // BUILDING_FARMSTEAD (sim/farmland.ts): its price and upkeep in the tooltip
};
/** The numbers a tool's description states (its ui.toolbarDesc string's placeholders), read from BALANCE so they cannot go stale. */
export function toolDescParams(tool: Tool): Record<string, string | number> | undefined {
  const { power, water, sewage, service } = BALANCE;
  const output: Partial<Record<Tool, number>> = {
    power: power.plantOutput, largePower: power.largePlantOutput,
    water: water.towerOutput, largeWater: water.largePlantOutput,
    sewage: sewage.plantOutput, largeSewage: sewage.largePlantOutput,
  };
  // A track says what a stretch of it carries; a highway and a freeway, how their capacities compare.
  if (trackLevelForTool(tool) !== undefined) return { n: BALANCE.rail.capacity.toLocaleString('en-US') };
  if (tool === 'highway' || tool === 'freeway') return { x: Math.round(BALANCE.freeway.capacity / BALANCE.roadClasses[ROAD_HIGHWAY].capacity) };
  const amount = output[tool];
  if (amount !== undefined) return { amount: amount.toLocaleString('en-US') };
  const kind = BUILDING_KIND[tool];
  if (kind === undefined) return undefined;
  const range = service.coverageRange[kind];
  const need = unlockPopulation(kind);
  // A service's reach; a locked kind's residents; both for one that is both (the drive-in theater: a park that unlocks).
  if (range !== undefined) return need > 0 ? { range, n: need.toLocaleString('en-US') } : { range };
  return need > 0 ? { n: need.toLocaleString('en-US') } : undefined;
}

/** Flat per-tile prices, read when asked so a change to BALANCE shows at once. */
function flatCost(tool: Tool): number | undefined {
  const c = BALANCE.costs;
  return tool === 'zoneR' ? c.zoneR : tool === 'zoneC' ? c.zoneC : tool === 'zoneI' ? c.zoneI : tool === 'bulldoze' ? c.bulldoze
    : tool === 'trees' ? c.tree : tool === 'addWater' || tool === 'removeWater' ? c.water : tool === 'freeway' ? BALANCE.freeway.costPerTile : trackLevelForTool(tool) !== undefined ? BALANCE.rail.track[trackLevelForTool(tool)!]?.cost : undefined;
}

/** The building a tool places, if it places one. */
export function buildingKindForTool(tool: Tool): number | undefined {
  return BUILDING_KIND[tool] ?? landmarkToolKind(tool);   // a landmark's tool is not on the toolbar (ui/LandmarkPanel.ts)
}

/**
 * How far (in tiles) homes object to what this tool places, or 0 if it upsets
 * nobody. Political capital has no fixed prices, so the toolbar only says
 * which tools can cost it and when; the amount shows at the pointer.
 */
export function toolNuisanceRadius(tool: Tool, cfg?: NuisanceConfig): number {
  const zone = zoneForTool(tool), kind = BUILDING_KIND[tool];
  const source = zone !== undefined ? { zone } : kind !== undefined ? { kind } : null;
  if (!source) return 0;
  const rings = nuisanceRings(source, cfg);
  return rings.length ? rings[rings.length - 1].within : 0;
}

/** To the cent (a per-day rate is a per-tick one × ticksPerDay, which floats leave a hair off). */
const roundCents = (n: number): number => Math.round(n * 100) / 100;

function money(n: number): string {
  return '$' + (Number.isInteger(n) ? n.toLocaleString('en-US') : n.toFixed(2));
}

/**
 * Price and upkeep of a tool, read from BALANCE so they cannot drift from the sim. `cost` is the price with its unit
 * ("$40 / tile", localised); `amount` the price alone, for the fly-out's narrow column.
 */
export function toolPrice(tool: Tool): { cost?: string; amount?: string; upkeep?: string } {
  const roadClass = roadClassForTool(tool);
  if (roadClass !== undefined) {
    const rc = BALANCE.roadClasses[roadClass], price = money(rc.cost);
    return { cost: t('ui.toolbar.perTile', { price }), amount: price, upkeep: t('ui.toolbar.perTilePerDay', { price: money(roundCents(perDay(rc.maintenance))) }) };
  }
  const kind = buildingKindForTool(tool);
  if (kind !== undefined) {
    const b = BALANCE.buildings[kind], price = money(b.cost);
    // In millions in the list ("$1.25M", exact), where "$1,250,000" ran out of a phone's narrow fly-out.
    return { cost: price, amount: b.cost >= 1e6 ? '$' + b.cost / 1e6 + 'M' : price, upkeep: t('ui.toolbar.perDayUpkeep', { price: money(roundCents(perDay(buildingUpkeep(kind)))) }) };
  }
  const flat = flatCost(tool);
  // A tool whose price is set to 0 (zoning, since it became free) is free, not "$0 / tile".
  if (flat === 0) return { cost: t('ui.toolbar.free'), amount: t('ui.toolbar.free') };
  if (flat === undefined) return {};
  const price = money(flat);
  return { cost: t(tool === 'trees' ? 'ui.toolbar.perTree' : 'ui.toolbar.perTile', { price }), amount: price };
}

/** A label and its value side by side, in the order the language puts them. */
const labelled = (label: string, value: string): string => t('ui.toolbar.labelValue', { label, value });

/** Every pickable item, families flattened. */
export function toolbarItems(): ToolbarItem[] {
  return TOOLBAR.flatMap(e => e === 'sep' ? [] : 'family' in e ? e.items : [e]);
}

/** A hotkey as shown to the player: "H", "⌘Z" on a Mac, "Ctrl+Shift+Z" elsewhere. */
export function hotkeyLabel(hotkey: string, mac: boolean): string {
  return hotkey.split('+').map(part =>
    part === 'mod' ? (mac ? '⌘' : 'Ctrl')
    : part === 'shift' ? (mac ? '⇧' : 'Shift')
    : part.toUpperCase()).join(mac ? '' : '+');
}

/**
 * Whether the toolbar says which tools cost political capital near homes (the
 * "◆ near homes" badge in fly-outs, and the "only if homes are within N tiles"
 * lines in tooltips). Off for now (owner, 2026-11-19): in green it read as if
 * a power plant GRANTS capital. The charge itself, and its price at the
 * pointer, are unchanged. Set true to bring the hints back.
 */
export const SHOW_PC_NEAR_HOMES = false;

const IS_MAC = typeof navigator !== 'undefined' && /Mac|iPhone|iPad/.test(navigator.platform ?? '');

export interface ToolbarHooks {
  onTool(tool: Tool): void;
  onOverlay(overlay: ToolbarOverlay): void;
  onAction(action: ToolbarAction): void;
  onRoadMode(mode: RoadMode): void;
  onZoneMode(mode: ZoneMode): void;
  /** The player chose a tool in the toolbar and is done there (not: opened a family, which arms its last tool). */
  onToolChosen?(tool: Tool): void;
}

const isFamily = (e: ToolbarEntry): e is ToolbarFamily => e !== 'sep' && 'family' in e;

function node<K extends keyof HTMLElementTagNameMap>(tag: K, cls: string, html = ''): HTMLElementTagNameMap[K] {
  const e = document.createElement(tag);
  e.className = cls;
  if (html) e.innerHTML = html;
  return e;
}

/** Whether a button standing for `items` is drawn quieter: none of them is bright or in use. Never with no bright set. */
export function isDimmed(items: readonly ToolbarItem[], bright: ReadonlySet<string> | null, on: (item: ToolbarItem) => boolean): boolean {
  return bright !== null && !items.some(i => bright.has(i.key) || on(i));
}

export class Toolbar {
  private readonly root: HTMLElement;
  private readonly hooks: ToolbarHooks;
  private readonly tip: HTMLElement;
  private tool: Tool = 'none';
  private overlay: ToolbarOverlay | 'none' = 'none';
  private roadMode: RoadMode;
  private zoneMode: ZoneMode;
  /** The family whose fly-out is open, if any. */
  private open: string | null = null;
  /** The member each family last had picked (its tile shows that one). */
  private readonly last = new Map<string, string>();
  private shownSig = '';
  /** The count badge on each item that has one (the open requests), updated in place by syncShown. */
  private readonly countBadges = new Map<ToolbarItem, HTMLElement>();
  /** Each tile drawn (and the member a family tile stood for), and each open fly-out's rows, for refreshOn. */
  private readonly tiles = new Map<ToolbarEntry, { el: HTMLElement; face: string | null }>();
  private readonly rows = new Map<ToolbarItem, HTMLElement>();
  /** Items the tutorial points at (its current step): they pulse softly. */
  private pulse = new Set<string>();
  /** The practice town: the item keys its cards have introduced. Every other item is drawn quieter, and still works. Null: none is. */
  private bright: ReadonlySet<string> | null = null;

  constructor(root: HTMLElement, roadMode: RoadMode, zoneMode: ZoneMode, hooks: ToolbarHooks) {
    this.root = root;
    this.roadMode = roadMode;
    this.zoneMode = zoneMode;
    this.hooks = hooks;
    this.tip = node('div', 'tb-tip');
    document.body.append(this.tip);

    document.addEventListener('pointerdown', (e) => {
      if (this.open && !this.root.contains(e.target as Node)) { this.open = null; this.render(); }
    });
    this.render();
  }

  /** The zone setting changed with the city (ui/zoneMode.ts). */
  setZoneMode(mode: ZoneMode): void {
    if (mode === this.zoneMode) return;
    this.zoneMode = mode;
    this.render();
  }

  /** Redraws now (a setting changed from the keyboard, e.g. the brush size). */
  refresh(): void { this.render(); }

  /**
   * Call every frame: redraws if an item's `shown` answer changed (a feature
   * switched on or off while the game runs), and otherwise does nothing.
   */
  syncShown(): void {
    // What changes the toolbar's shape (an item shown or not, locked, built); a count only changes its badge.
    let sig = '';
    for (const e of TOOLBAR) {
      if (e === 'sep') { sig += ','; continue; }
      if (isFamily(e)) { for (const i of e.items) sig += !isShown(i) ? '-' : (i.lockedAt?.() ?? 0) > 0 ? 'L' : i.tool !== undefined && onePerCity.built(i.tool) ? 'B' : '.'; }
      else if (e.shown) sig += e.shown() ? '1' : '0';
      sig += ',';
    }
    if (sig !== this.shownSig) { this.shownSig = sig; this.render(); return; }
    // Counts (the open requests): update the badges in place.
    for (const [e, badge] of this.countBadges) {
      const n = e.count ? e.count() : 0, text = n > 0 ? String(n) : '';
      if (badge.textContent !== text) { badge.textContent = text; badge.hidden = n <= 0; }
    }
  }

  /** Show `tool` as the armed one (call from wherever the tool changes, keyboard included). */
  setTool(tool: Tool): void {
    if (tool === this.tool) return;
    this.tool = tool;
    for (const e of TOOLBAR) {
      if (!isFamily(e)) continue;
      const member = e.items.find(i => i.tool === tool);
      if (member) this.last.set(e.family, member.key);
    }
    this.refreshOn();
  }

  /**
   * After the tool or view changed: move the highlight (and the tutorial's pulse) in place. Only a family whose
   * tile now stands for another member (a new icon) redraws the toolbar (ENG3: a full redraw per tool change was
   * ~40 DOM changes, ~17 a second while building).
   */
  private refreshOn(): void {
    for (const [e, tile] of this.tiles) {
      if (e === 'sep' || !isFamily(e)) continue;
      const face = this.face(e);
      if ((face?.key ?? null) === tile.face) continue;
      // The family tile now stands for another member: its icon, frame and name, in place.
      tile.face = face?.key ?? null;
      tile.el.innerHTML = iconSvg(face?.icon ?? e.icon);
      tile.el.className = 'tb-tile' + (face?.cls ? ' ' + face.cls : '') + ' more';
      tile.el.setAttribute('aria-label', t('ui.toolbar.' + (face?.key ?? e.family)));
    }
    for (const [e, tile] of this.tiles) {
      if (e === 'sep') continue;
      if (isFamily(e)) {
        const face = this.face(e);
        tile.el.classList.toggle('on', face !== null && this.isOn(face));
        tile.el.classList.toggle('tb-pulse', e.items.some(i => this.pulses(i)));
        tile.el.classList.toggle('tb-dim', this.isDim(...e.items));
      } else {
        tile.el.classList.toggle('on', this.isOn(e));
        tile.el.classList.toggle('tb-pulse', this.pulses(e));
        tile.el.classList.toggle('tb-dim', this.isDim(e));
      }
    }
    for (const [item, row] of this.rows) {
      row.classList.toggle('on', this.isOn(item) || item.on?.() === true);
      row.classList.toggle('tb-pulse', this.pulses(item));
      row.classList.toggle('tb-dim', this.isDim(item));
    }
  }

  /**
   * Softly pulse these items (the tutorial's current step), and open the
   * fly-out of the first family that holds one, so the item is in view.
   */
  setPulse(keys: readonly string[]): void {
    // More to point at on the same card (Undo, once a street is down): a fly-out the player closed stays closed.
    const added = this.pulse.size > 0 && [...this.pulse].every(k => keys.includes(k));
    this.pulse = new Set(keys);
    if (added) { this.render(); return; }
    const fam = TOOLBAR.find((e): e is ToolbarFamily => isFamily(e) && e.items.some(i => this.pulse.has(i.key)));
    if (fam) this.open = fam.family;
    else if (keys.length > 0) this.open = null;   // the last step's fly-out would hide this one's tile
    this.render();
  }

  /**
   * Draw every item but these quieter (the practice town, tutorial/steps.ts brightKeys), or none (null). A family is
   * bright if any of its items is. Only the look changes: a dimmed button works as usual. Cheap to call often.
   */
  setBright(keys: ReadonlySet<string> | null): void {
    const was = this.bright;
    if (keys === was || (keys && was && keys.size === was.size && [...keys].every(k => was.has(k)))) return;
    this.bright = keys && new Set(keys);
    this.refreshOn();
  }

  private isDim(...items: readonly ToolbarItem[]): boolean {
    return isDimmed(items, this.bright, i => this.isOn(i));
  }

  /** Open a family's fly-out (a card about what is in it). */
  openFamily(family: string): void { this.open = family; this.render(); }

  /** Close the open fly-out, if there is one. Returns whether there was. */
  closeFlyout(): boolean {
    if (!this.open) return false;
    this.open = null;
    this.render();
    return true;
  }

  setOverlay(overlay: ToolbarOverlay | 'none'): void {
    if (overlay === this.overlay) return;
    this.overlay = overlay;
    this.refreshOn();
  }

  /** Whether an item pulses: the tutorial points at it and it is not yet the tool (or view) in use. */
  private pulses(item: ToolbarItem): boolean {
    return this.pulse.has(item.key) && !this.isOn(item);
  }

  private isOn(item: ToolbarItem): boolean {
    if (item.tool !== undefined) return item.tool === this.tool;
    if (item.overlay !== undefined) return item.overlay === this.overlay;
    return false;
  }

  private pick(item: ToolbarItem): void {
    if (item.tool !== undefined) this.hooks.onTool(item.tool);
    else if (item.overlay !== undefined) this.hooks.onOverlay(item.overlay);
    else if (item.action !== undefined) this.hooks.onAction(item.action);
  }

  private chosen(item: ToolbarItem): void { if (item.tool !== undefined) this.hooks.onToolChosen?.(item.tool); }

  /** The member a family tile stands for: the one in use, else the last picked, else the first. */
  private face(f: ToolbarFamily): ToolbarItem | null {
    const items = f.items.filter(isShown);
    if (items.every(i => i.tool === undefined)) return items.find(i => this.isOn(i)) ?? null;
    return items.find(i => this.isOn(i))
      ?? items.find(i => i.key === this.last.get(f.family))
      ?? items[0];
  }

  private render(): void {
    this.hideTip();
    this.root.textContent = '';
    this.countBadges.clear();
    this.tiles.clear();
    this.rows.clear();
    for (const e of TOOLBAR) {
      if (e === 'sep') { this.root.append(node('div', 'tb-sep')); continue; }
      if (!isFamily(e)) {
        if (e.shown && !e.shown()) continue;
        const b = this.tile(e.icon, e.cls, this.isOn(e), false, t('ui.toolbar.' + e.key));
        if (this.pulses(e)) b.classList.add('tb-pulse');
        if (this.isDim(e)) b.classList.add('tb-dim');
        if (e.count) {
          const n = e.count(), badge = node('span', 'tb-count', n > 0 ? String(n) : '');
          badge.hidden = n <= 0;
          b.append(badge);
          this.countBadges.set(e, badge);
        }
        b.addEventListener('click', () => { this.open = null; this.pick(e); this.render(); this.chosen(e); });
        this.hover(b, () => this.itemTip(e));
        this.root.append(b);
        this.tiles.set(e, { el: b, face: null });
        continue;
      }
      if (!e.items.some(isShown)) { if (this.open === e.family) this.open = null; continue; }   // nothing in it yet (the capstones)
      const face = this.face(e);
      const b = this.tile(face?.icon ?? e.icon, face?.cls, face !== null && this.isOn(face), true,
        t('ui.toolbar.' + (face?.key ?? e.family)));
      b.setAttribute('aria-expanded', String(this.open === e.family));
      if (e.items.some(i => this.pulses(i))) b.classList.add('tb-pulse');
      if (this.isDim(...e.items)) b.classList.add('tb-dim');
      b.addEventListener('click', () => {
        const opening = this.open !== e.family, face = this.face(e);
        this.open = opening ? e.family : null;
        if (opening && face?.tool !== undefined && blockedLabel(face) === null) this.pick(face);   // one click re-arms the last member (not a locked or built one)
        this.render();
      });
      this.hover(b, () => { const face = this.face(e); return this.open === e.family ? null : face ? this.itemTip(face) : { name: t('ui.toolbar.' + e.family) }; });
      this.root.append(b);
      this.tiles.set(e, { el: b, face: face?.key ?? null });
      if (this.open === e.family) this.root.append(this.flyout(e, b));
    }
  }

  private tile(icon: IconName, cls: string | undefined, on: boolean, more: boolean, label: string): HTMLButtonElement {
    const b = node('button', 'tb-tile' + (cls ? ' ' + cls : '') + (on ? ' on' : '') + (more ? ' more' : ''), iconSvg(icon));
    b.type = 'button';
    b.setAttribute('aria-label', label);
    return b;
  }

  private flyout(f: ToolbarFamily, anchor: HTMLElement): HTMLElement {
    const fly = node('div', 'tb-fly');
    fly.appendChild(node('div', 'tb-head', '')).textContent = t('ui.toolbar.' + f.family);
    for (const item of f.items) {
      if (item.shown && !item.shown()) continue;   // e.g. a debug-only tool
      if (item.sepBefore) fly.append(node('div', 'tb-fly-sep'));
      const blocked = blockedLabel(item);
      const row = node('button', 'tb-row' + (this.isOn(item) || item.on?.() ? ' on' : '') + (this.pulses(item) ? ' tb-pulse' : '') + (this.isDim(item) ? ' tb-dim' : '') + (blocked ? ' locked' : ''),
        `<span class="tb-ico${item.cls ? ' ' + item.cls : ''}">${iconSvg(item.icon)}</span>`);
      row.type = 'button';
      this.rows.set(item, row);
      row.appendChild(node('span', 'tb-name')).textContent = t('ui.toolbar.' + item.key);
      if (SHOW_PC_NEAR_HOMES && item.tool !== undefined && toolNuisanceRadius(item.tool) > 0) {
        row.appendChild(node('span', 'tb-pc')).textContent = labelled(PC_SYMBOL, t('ui.toolbar.pcNearHomes'));
      }
      const amount = item.tool !== undefined ? toolPrice(item.tool).amount : undefined;
      if (blocked) row.appendChild(node('span', 'tb-lock')).textContent = blocked;
      else if (amount) row.appendChild(node('span', 'tb-cost')).textContent = amount;
      if (blocked) row.setAttribute('aria-disabled', 'true');
      row.addEventListener('click', () => { if (blockedLabel(item)) return; this.open = null; this.pick(item); this.render(); this.chosen(item); });
      this.hover(row, () => this.itemTip(item), fly);
      fly.append(row);
    }
    if (f.family === 'roads' || f.family === 'rail') fly.append(this.roadModeSwitch());   // one setting for roads and track
    if (f.family === 'zones') fly.append(this.zoneModeSwitch());
    if (f.family === 'landscape') fly.append(this.landscapeOptions());
    if (f.family === 'menu') fly.appendChild(node('div', 'tb-version')).textContent = VERSION_LABEL;

    // Line up with the tile, but stay on screen.
    requestAnimationFrame(() => {
      // Too wide for the room left of the toolbar (a phone on its side): wrap its rows. Wrapped, it is taller.
      const box = fly.getBoundingClientRect();
      if (box.left < 8) {
        fly.style.width = 'max-content';   // or it shrinks to the toolbar's own width
        fly.style.maxWidth = box.right - 8 + 'px';
        fly.style.whiteSpace = 'normal';
        fly.style.overflowX = 'hidden';
      }
      const rootTop = this.root.getBoundingClientRect().top;
      const max = window.innerHeight - 8 - rootTop - fly.offsetHeight;
      fly.style.top = Math.max(-rootTop + 8, Math.min(anchor.offsetTop, max)) + 'px';
    });
    return fly;
  }

  /** Manual / auto road laying, one setting for all three road tools. */
  private roadModeSwitch(): HTMLElement {
    const box = node('div', 'tb-mode');
    box.appendChild(node('div', 'tb-head')).textContent = t('ui.roadMode.title');
    const seg = box.appendChild(node('div', 'tb-seg'));
    const options: Array<[RoadMode, string, string]> = [
      ['auto', t('ui.roadMode.auto'), t('ui.roadMode.autoDesc')],
      ['manual', t('ui.roadMode.manual'), t('ui.roadMode.manualDesc')],
    ];
    for (const [mode, label, desc] of options) {
      const b = node('button', mode === this.roadMode ? 'on' : '');
      b.type = 'button';
      b.textContent = label;
      b.appendChild(node('small', '')).textContent = desc;
      b.addEventListener('click', () => {
        this.roadMode = mode;
        this.hooks.onRoadMode(mode);
        this.render();   // the fly-out stays open: the player still has a road to pick
      });
      seg.append(b);
    }
    return box;
  }

  /** The tree species (Mixed or one of six, shown while Trees is picked) and the brush size, for the Landscape tools. */
  private landscapeOptions(): HTMLElement {
    const box = node('div', 'tb-mode');
    if (this.tool === 'trees') {
      box.appendChild(node('div', 'tb-head')).textContent = t('ui.landscape.species');
      const grid = box.appendChild(node('div', 'tb-species'));
      for (let sp = 0; sp <= TREE_SPECIES_MAX; sp++) {
        const b = node('button', sp === treeChoice() ? 'on' : '');
        b.type = 'button';
        const name = sp === 0 ? t('ui.landscape.mixed') : t(('ui.landscape.' + WILD_SPECIES[sp - 1]) as 'ui.landscape.beech');
        b.setAttribute('aria-label', name);
        b.title = name;
        if (sp === 0) b.textContent = name;
        else {
          const c = document.createElement('canvas'); c.width = 28; c.height = 32;
          const ctx = c.getContext('2d');
          if (ctx && !drawTreeIcon(ctx, sp, 28, 32)) loadWildTrees(() => drawTreeIcon(ctx, sp, 28, 32));
          b.append(c);
        }
        b.addEventListener('click', () => { setTreeChoice(sp); this.render(); });
        grid.append(b);
      }
    }
    box.appendChild(node('div', 'tb-head')).textContent = t('ui.landscape.brush');
    const seg = box.appendChild(node('div', 'tb-seg'));
    for (const r of BRUSH_RADII) {
      const b = node('button', r === landscapeBrush() ? 'on' : '');
      b.type = 'button';
      b.textContent = String(2 * r + 1);
      b.style.textAlign = 'center';
      b.addEventListener('click', () => { setLandscapeBrush(r); this.render(); });
      seg.append(b);
    }
    box.appendChild(node('div', 'tb-hint')).textContent = t('ui.landscape.brushHint');
    return box;
  }

  /** Drag / fill zoning, one setting for all three zone tools. */
  private zoneModeSwitch(): HTMLElement {
    const box = node('div', 'tb-mode');
    box.appendChild(node('div', 'tb-head')).textContent = t('ui.zoneMode.title');
    const seg = box.appendChild(node('div', 'tb-seg'));
    const options: Array<[ZoneMode, string, string]> = [
      ['drag', t('ui.zoneMode.drag'), t('ui.zoneMode.dragDesc')],
      ['fill', t('ui.zoneMode.fill'), t('ui.zoneMode.fillDesc')],
    ];
    for (const [mode, label, desc] of options) {
      const b = node('button', mode === this.zoneMode ? 'on' : '');
      b.type = 'button';
      b.textContent = label;
      b.appendChild(node('small', '')).textContent = desc;
      b.addEventListener('click', () => {
        this.zoneMode = mode;
        this.hooks.onZoneMode(mode);
        this.render();   // the fly-out stays open: the player still has a zone to pick
      });
      seg.append(b);
    }
    return box;
  }

  /** A tool's name, price and description, as its tooltip has them (ui/ToolHint.ts); null for no tool. */
  hintFor(tool: Tool): { title: string; text: string } | null {
    const item = toolbarItems().find((i) => i.tool === tool);
    if (!item || tool === 'none') return null;
    const tip = this.itemTip(item);
    return { title: tip.cost ? `${tip.name} · ${tip.cost}` : tip.name, text: tip.desc ?? '' };
  }

  private itemTip(item: ToolbarItem): TipText {
    const price = item.tool !== undefined ? toolPrice(item.tool) : {};
    const isRoad = item.tool !== undefined && (roadClassForTool(item.tool) !== undefined || trackLevelForTool(item.tool) !== undefined);   // track shares the roads' manual / auto setting
    const isZone = item.tool !== undefined && zoneForTool(item.tool) !== undefined;
    const radius = SHOW_PC_NEAR_HOMES && item.tool !== undefined ? toolNuisanceRadius(item.tool) : 0;
    const kind = item.tool !== undefined ? BUILDING_KIND[item.tool] : undefined;
    const earns = kind !== undefined && (BALANCE.politicalCapital.service.perResident[kind] ?? 0) > 0;
    return {
      pc: radius > 0 ? labelled(PC_SYMBOL, t('ui.toolbar.pcWithin', { n: radius }))
        : earns ? labelled(PC_SYMBOL, t('ui.toolbar.pcEarns')) : undefined,
      pcNote: radius > 0 ? t('ui.toolbar.pcAvoid') : undefined,
      name: t('ui.toolbar.' + item.key),
      desc: t('ui.toolbarDesc.' + (item.descKey?.() ?? item.key), item.tool !== undefined ? toolDescParams(item.tool) : undefined),
      cost: price.cost,
      upkeep: price.upkeep ? labelled(t('ui.toolbar.upkeep'), price.upkeep) : undefined,
      hotkey: item.hotkey ? labelled(t('ui.toolbar.shortcut'), hotkeyLabel(item.hotkey, IS_MAC)) : undefined,
      hint: item.tool !== undefined && onePerCity.built(item.tool) ? t('ui.toolbar.builtOnce')
        : isRoad
        // "Name: what it does", with each language's own colon (zh/ja '：'; #851).
        ? t('ui.tileInfo.nameState', { name: t('ui.roadMode.' + this.roadMode), state: t('ui.roadMode.' + this.roadMode + 'Desc') })
        : isZone
        ? t('ui.tileInfo.nameState', { name: t('ui.zoneMode.' + this.zoneMode), state: t('ui.zoneMode.' + this.zoneMode + 'Desc') })
        : undefined,
    };
  }

  /**
   * Show a tooltip level with `el`, to the left of `beside` (the whole toolbar, or the open fly-out). Not for a finger,
   * which cannot hover: a tap on a greyed-out row left its tooltip stuck off the screen's edge. It goes by the pointer that
   * came, not by the screen, so a laptop with both a touchscreen and a mouse keeps its tooltips.
   */
  private hover(el: HTMLElement, text: () => TipText | null, beside: HTMLElement = this.root): void {
    el.addEventListener('pointerenter', (e) => {
      if (e.pointerType === 'touch') return;
      const tip = text();
      if (!tip) return;
      this.tip.textContent = '';
      const line = (cls: string, s: string | undefined) => { if (s) this.tip.appendChild(node('div', cls)).textContent = s; };
      line('tb-tip-name', tip.name);
      line('tb-tip-desc', tip.desc);
      line('tb-tip-cost', tip.cost);
      line('tb-tip-pc', tip.pc);
      line('tb-tip-hint', tip.pcNote);
      line('tb-tip-upkeep', tip.upkeep);
      line('tb-tip-hint', tip.hint);
      line('tb-tip-key', tip.hotkey);
      const r = el.getBoundingClientRect();
      this.tip.style.right = (window.innerWidth - beside.getBoundingClientRect().left + 8) + 'px';
      this.tip.style.top = Math.max(8, Math.min(r.top, window.innerHeight - this.tip.offsetHeight - 8)) + 'px';
      this.tip.classList.add('visible');
    });
    el.addEventListener('pointerleave', () => this.hideTip());
  }

  private hideTip(): void { this.tip.classList.remove('visible'); }
}

interface TipText { name: string; desc?: string; cost?: string; upkeep?: string; hint?: string; hotkey?: string; pc?: string; pcNote?: string }
