// What a tool would cost or earn in political capital on the tile under the
// pointer, shaped for drawing: the fall-off rings round an unpopular building,
// the homes that object (tinted by how much), and the text for the price tag.
// Everything comes from the engine's quote, so the preview and the charge agree.

import type { World } from '../sim/World';
import type { Tool } from '../input/InputController';
import { roadClassForTool, zoneForTool, placementAnchor, trackLevelForTool } from '../input/InputController';
import { placementFor } from '../input/placement';
import { pcQuote, nuisanceRings } from '../sim/politics';
import type { PcQuote, PcQuoteAction, NuisanceConfig, NuisanceSource } from '../sim/politics';
import { isUtilityKind, type ServiceValueConfig } from '../sim/serviceValue';
import { t } from '../i18n';
import { BALANCE } from '../data/balance';
import { buildingKindForTool } from './Toolbar';
import { PC_SYMBOL, pcAmount } from './pcFormat';
import { isLandmarkKind } from '../sim/landmarks';
import { planFarmstead } from '../sim/farmland';
import { BUILDING_FARMSTEAD, ZONE_C, ZONE_NONE, ZONE_R } from '../sim/constants';
import { siteClearing, pricesSiteClearing, sitePcOk, type SiteClearing } from '../sim/siteClearing';

export interface PcPreview {
  at: { tx: number; ty: number };
  /** For a building: its kind and anchor tile, so rings can be measured from its whole footprint. */
  building?: { kind: number; tx: number; ty: number; rot?: number };
  /** Fall-off bands by manhattan distance, nearest first. Empty unless the tool upsets neighbours. */
  rings: { within: number; weight: number }[];
  /** Homes that object, with how strongly (0–1). */
  tints: { tx: number; ty: number; strength: number }[];
  /** The PC part of the price tag: "◆ 18", "+◆ 9", "◆ 0". Empty for none. */
  label: string;
  /** False if the action would be refused for lack of PC. */
  ok: boolean;
  /** The money part of the price tag, if the tool has a fixed price. */
  money?: string;
  /** A second line under the price, e.g. why it is refused. */
  note?: string;
  /** A third line, under the note. */
  note2?: string;
  /** True when the note is a warning about something still allowed (a service building off the road network). */
  warning?: boolean;
  /** True when the note is good news (residents a new school would seat): shown green. */
  good?: boolean;
  /** Upkeep after the price and PC, "$410/day upkeep": the freeway pieces. */
  upkeep?: string;
}

/** The engine action a tool performs on a tile, or null for tools that change nothing. */
export function pcActionForTool(tool: Tool, tx: number, ty: number, world?: World): PcQuoteAction | null {
  if (tool === 'bulldoze') return { type: 'bulldoze', tx, ty };
  const zone = zoneForTool(tool);
  if (zone !== undefined) return { type: 'zone', tx, ty, zone };
  const roadClass = roadClassForTool(tool);
  if (roadClass !== undefined) return { type: 'road', tx, ty, roadClass };
  const level = trackLevelForTool(tool);
  if (level !== undefined) return { type: 'track', tx, ty, level };
  const kind = buildingKindForTool(tool);
  // A building on several tiles is held by its middle; the engine wants its anchor.
  if (kind !== undefined) {
    if (world) { const p = placementFor(world, kind, tx, ty); return { type: 'building', tx: p.tx, ty: p.ty, kind, rot: p.rot }; }
    const a = placementAnchor(kind, tx, ty); return { type: 'building', tx: a.tx, ty: a.ty, kind };
  }
  return null;
}

/**
 * A quote as price-tag text: the cost, then any reward. With `showZero`, a
 * quote that costs nothing reads "◆ 0" (so the player learns that building
 * away from homes is free); without it, nothing.
 */
export function pcLabel(q: PcQuote, showZero = false): string {
  const parts: string[] = [];
  if (q.cost > 0) parts.push(PC_SYMBOL + ' ' + pcAmount(q.cost));
  if (q.reward > 0) parts.push('+' + PC_SYMBOL + ' ' + pcAmount(q.reward));
  if (parts.length === 0 && showZero) parts.push(PC_SYMBOL + ' 0');
  return parts.join(' ');
}

/**
 * The line under a quote's price that says what is going on, or undefined:
 * why it is refused (the city is in political debt, or simply short), that a
 * closure would leave the city in debt (closures are never refused), that the
 * reward is a ribbon cutting, or that the cost is for closing a service.
 */
export function pcNote(q: PcQuote, world: World): string | undefined {
  // Homes would lose their last road: the reason behind the price, and behind a refusal (the homes are marked too).
  if (q.roadLost) return roadLostNote(q);
  if (!q.affordable) return t(world.budget.politicalCapital < 0 ? 'ui.hud.pcInDebt' : 'ui.hud.pcShort');
  // What the city will owe afterwards, counting any debt it is already in.
  if (q.shortfall > 0) return t('ui.hud.pcIntoDebt', { pc: PC_SYMBOL + ' ' + pcAmount(Math.max(q.shortfall, q.cost - world.budget.politicalCapital)) });
  if (q.parts.some(p => p.reason === 'serviceOpened')) return t('ui.hud.pcRibbon');
  if (q.parts.some(p => p.reason === 'serviceClosed')) return t('ui.hud.pcClosing');
  return undefined;
}

/**
 * "1,240 residents would lose their last road", or undefined when the quote cuts no home off. With `refused`, the
 * whole reason for a refusal toast: "Not enough political capital: 1,240 residents would lose their last road."
 */
export function roadLostNote(q: PcQuote, refused = false): string | undefined {
  return q.roadLost ? roadLostText(q.displacedPopulation, refused) : undefined;
}

/** The same line for a count of residents (a bulldozer stroke's tally). */
export function roadLostText(residents: number, refused = false): string {
  const n = Math.round(residents), key = refused ? 'ui.toast.roadLostRefused' : 'ui.hud.roadLost';
  return t(n === 1 ? key + 'One' : key, { n: n.toLocaleString('en-US') });
}

/** The tag for a bulldozer stroke that has taken homes' last road: what it has cost and earned (as the hover label reads), how many residents, and the homes to mark. */
export function strokeRoadLostPreview(lost: { tiles: readonly { tx: number; ty: number }[]; residents: number; pc: number; reward?: number; at: { tx: number; ty: number } }): PcPreview {
  const label = [PC_SYMBOL + ' ' + pcAmount(lost.pc), ...((lost.reward ?? 0) > 0 ? ['+' + PC_SYMBOL + ' ' + pcAmount(lost.reward!)] : [])].join(' ');
  return { at: lost.at, rings: [], tints: lost.tiles.map(p => ({ tx: p.tx, ty: p.ty, strength: 1 })), label, ok: true, note: roadLostText(lost.residents), warning: true };
}

/**
 * True when a quote is only neighbours objecting and the city can cover it.
 * Zoning shows that quietly: the homes tint, with no rings and no number (the
 * total floats up when the drag ends). The price appears, in red, only when
 * the city would run short.
 */
export function isQuietNuisance(q: PcQuote): boolean {
  return q.affordable && q.parts.length > 0 && q.parts.every(p => p.reason === 'nuisance');
}

/** The homes behind a quote's nuisance cost, and those a bulldozed road would cut off, for tinting. */
export function nuisanceTints(q: PcQuote): PcPreview['tints'] {
  return [...q.parts.filter(p => p.reason === 'nuisance').map(p => ({ tx: p.tx, ty: p.ty, strength: p.strength })),
    // Homes that would lose their last road, marked at full strength.
    ...(q.roadLost ?? []).map(p => ({ tx: p.tx, ty: p.ty, strength: 1 }))];
}

/**
 * The preview for `tool` on `tile`, or null when PC does not come into it:
 * the tool neither costs nor earns PC here and is not one that can upset
 * neighbours. Cheap enough to call every frame (the quote scans one radius).
 */
export function hoverPcPreview(
  world: World,
  tool: Tool,
  tile: { tx: number; ty: number },
  nuisance: NuisanceConfig = BALANCE.politicalCapital.nuisance,
  service: ServiceValueConfig = BALANCE.politicalCapital.service,
): PcPreview | null {
  const action = pcActionForTool(tool, tile.tx, tile.ty, world);
  if (!action) return null;
  const source: NuisanceSource | null =
    action.type === 'zone' ? { zone: action.zone } : action.type === 'building' ? { kind: action.kind } : null;
  // Rings are for buildings. Zoning is dragged, and rings chasing the pointer would be noise.
  const rings = source && action.type === 'building' ? nuisanceRings(source, nuisance) : [];
  const q = pcQuote(world, action, nuisance, service);
  // A service building that touches no street or avenue serves only its own tile: say so. It can still be built.
  const offRoad = q.notConnected === true;
  // A farmstead says what it would farm and whether it would have a road (its own street or a driveway to one): placement stays allowed.
  const farm = action.type === 'building' && action.kind === BUILDING_FARMSTEAD && q.affordable && world.canPlaceBuilding(action.tx, action.ty, action.kind, action.rot ?? 0)
    ? planFarmstead(world, action.tx, action.ty) : null;
  // Zoning over a building knocks it down: say so, not only the price (a shop or a factory has none).
  const i = world.grid.idx(tile.tx, tile.ty), L = world.layers;
  const razes = action.type === 'zone' && L.devLevel[i] > 0 && L.abandoned[i] === 0 && L.zone[i] !== action.zone ? L.zone[i] : ZONE_NONE;
  if (q.cost === 0 && q.reward === 0 && rings.length === 0 && !offRoad && !farm && razes === ZONE_NONE) return null;
  const quiet = action.type === 'zone' && isQuietNuisance(q);
  const razesNote = razes === ZONE_NONE ? undefined : razes === ZONE_R ? t('ui.hud.rezoneHome', { n: Math.round(q.displacedPopulation).toLocaleString('en-US') })
    : t(razes === ZONE_C ? 'ui.hud.rezoneShop' : 'ui.hud.rezoneFactory');
  // A landmark's price in words ("100 political capital"): a big, rare spend, and the ◆ is explained nowhere.
  const words = action.type === 'building' && isLandmarkKind(action.kind) && q.cost > 0 && q.reward === 0;
  const label = quiet || (razesNote && q.cost === 0 && q.reward === 0) ? '' : words ? t('ui.landmarks.pcCost', { n: pcAmount(q.cost) }) : pcLabel(q, rings.length > 0);
  return { at: tile, building: action.type === 'building' ? { kind: action.kind, tx: action.tx, ty: action.ty, rot: action.rot } : undefined, rings, tints: nuisanceTints(q), label, ok: q.affordable,
    note: farm ? [farm.newFields > 0 ? t('ui.hud.farmNewFields', { n: farm.newFields.toLocaleString('en-US') }) : t('ui.hud.farmNoNewFields'), ...(farm.connected ? [] : [t('ui.hud.farmNoStreet')])].join(' · ')
      : quiet ? razesNote : (offRoad && q.affordable ? t(action.type === 'building' && isUtilityKind(action.kind) ? 'ui.hud.noRoadUtility' : 'ui.hud.noRoad')
        : pcNote(q, world) ?? razesNote),
    warning: farm ? farm.newFields === 0 || !farm.connected : (offRoad || razesNote !== undefined) && q.affordable,
  };
}

// The last site quoted: the pointer rests on one tile for many frames. A site with several services on it takes a
// few ms to quote (each closure is valued in turn), so the quote is kept while the map is as it was and made again
// at most once a second for what changes without an edit (homes growing); the PC balance is read fresh each frame.
const SITE_QUOTE_MS = 1000;
let siteCache: { key: string; world: World; at: number; q: SiteClearing | null } | null = null;

/**
 * The tag for a large building held where it does not fit because of what stands there: what clearing the site
 * would cost, as an instruction ("Clear this site first: about $85, ◆ 204, 160 residents moved"; ✓ beside it on touch does not clear), the homes that would go marked, and
 * under it how many residents outside the site would lose their last road. Red when the city has not the
 * political capital, or when something on the site cannot be removed at all. Null when there is nothing to clear.
 * It only tells: the player still clears the site by hand.
 */
export function siteClearingPreview(world: World, kind: number, a: { tx: number; ty: number; rot?: number }, at: { tx: number; ty: number }, money?: string): PcPreview | null {
  if (!pricesSiteClearing(kind)) return null;
  const key = [kind, a.tx, a.ty, a.rot ?? 0, world.layoutKey, world.grid.width].join(','), now = typeof performance !== 'undefined' ? performance.now() : 0;
  if (siteCache?.key !== key || siteCache.world !== world || now - siteCache.at > SITE_QUOTE_MS) siteCache = { key, world, at: now, q: siteClearing(world, kind, a.tx, a.ty, a.rot ?? 0) };
  const q = siteCache.q;
  if (!q) return null;
  const pcOk = sitePcOk(world, q);
  const base = { at, building: { kind, tx: a.tx, ty: a.ty, rot: a.rot }, rings: [], label: '', money };
  if (q.cannot) return { ...base, tints: [], ok: false, note: t(q.cannot === 'connection' ? 'ui.hud.siteCannotConnection' : 'ui.hud.siteCannotEvent') };
  const cost = '$' + Math.round(q.money).toLocaleString('en-US'), n = Math.round(q.residents);
  const note = q.removals === 0 && q.pc <= 0 && n === 0 ? t('ui.hud.siteFill', { money: cost })
    : t(n === 0 ? 'ui.hud.siteClear' : n === 1 ? 'ui.hud.siteClearMovedOne' : 'ui.hud.siteClearMoved', { money: cost, pc: PC_SYMBOL + ' ' + pcAmount(Math.max(0, q.pc)), n: n.toLocaleString('en-US') });
  const note2 = q.roadLost > 0 ? roadLostText(q.roadLost) : !pcOk ? t(world.budget.politicalCapital < 0 ? 'ui.hud.pcInDebt' : 'ui.hud.pcShort') : undefined;
  return { ...base, tints: q.homes.map((p) => ({ tx: p.tx, ty: p.ty, strength: 1 })), ok: pcOk, note, note2, warning: pcOk };
}

/** The toast when such a building is refused on a blocked site: what to do first, or why the site cannot be cleared. */
export function siteBlockedText(world: World, kind: number, tx: number, ty: number, rot = 0): string {
  const q = siteClearing(world, kind, tx, ty, rot);
  return t(q?.cannot === 'connection' ? 'ui.hud.siteCannotConnection' : q?.cannot === 'eventOn' ? 'ui.hud.siteCannotEvent' : q && q.removals === 0 && q.water > 0 ? 'ui.toast.siteFillFirst' : 'ui.toast.siteClearFirst');
}
