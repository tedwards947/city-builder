// The buildings an info view is about, picked out on the map (TODO z; owner's pick 2026-12-08, the pins): in the
// school view the schools (and the university), in the police and crime views the police stations (and the police
// HQ), in the fire views the fire stations (and the fire HQ), in the health view the hospitals (and the general
// hospital), in the land value view the parks and other leisure buildings. Each gets a thin outline in the view's
// colour round its plot and a pin with the view's toolbar icon above it, a fixed size on screen so it shows at every
// zoom. Nothing else is changed, so the view's own colours stay true. Drawn over the buildings and under the view's
// own markers and the problem badges, so it never covers what the view is saying.

import { artImage } from './frameReport';
import type { World } from '../sim/World';
import type { MapOverlay } from './CanvasRenderer';
import { serviceBaseKind } from '../sim/capstones';
import { isLeisureKind } from '../sim/leisure';
import { shapeBox } from './clay/bigBuildings';
import { iconSvg, type IconName } from '../ui/toolbarIcons';
import { BUILDING_POLICE, BUILDING_FIRE, BUILDING_SCHOOL, BUILDING_HOSPITAL } from '../sim/constants';

/** What a view highlights: which building kinds, with which icon and colour. */
export interface ViewTarget { match: (kind: number) => boolean; icon: IconName; colour: string }

const service = (base: number, icon: IconName, colour: string): ViewTarget => ({ match: (k) => serviceBaseKind(k) === base, icon, colour });

const TARGETS: Partial<Record<MapOverlay, ViewTarget>> = {
  school: service(BUILDING_SCHOOL, 'school', '#5b8def'),
  health: service(BUILDING_HOSPITAL, 'hospital', '#e0566b'),
  police: service(BUILDING_POLICE, 'police', '#4f6fd6'),
  fireCover: service(BUILDING_FIRE, 'fire', '#e0702e'),
  crime: service(BUILDING_POLICE, 'police', '#4f6fd6'),
  fire: service(BUILDING_FIRE, 'fire', '#e0702e'),
  landValue: { match: isLeisureKind, icon: 'park', colour: '#3f9a52' },
};

/** The view's target, if it highlights buildings (traffic, vibe and the neighbourhoods do not). */
export function viewTarget(overlay: MapOverlay): ViewTarget | null {
  return TARGETS[overlay] ?? null;
}

/** The pin's radius, in CSS pixels: the same at every zoom. */
export const VIEW_PIN_R = 13;

const icons = new Map<string, HTMLImageElement>();
/** The toolbar icon, drawn white, as an image (made once; drawn once it has loaded). */
function iconImage(name: IconName): HTMLImageElement | null {
  if (typeof Image === 'undefined') return null;
  let img = icons.get(name);
  if (!img) {
    const svg = iconSvg(name).replace('<svg ', '<svg xmlns="http://www.w3.org/2000/svg" width="48" height="48" fill="none" stroke="#fff" stroke-width="2" stroke-linecap="round" stroke-linejoin="round" ');
    img = artImage();
    img.src = 'data:image/svg+xml,' + encodeURIComponent(svg);
    icons.set(name, img);
  }
  return img.complete && img.naturalWidth > 0 ? img : null;
}

/**
 * Draw the highlight for `overlay`: `X`/`Y` turn a tile coordinate into screen pixels, `ts` is a tile's size on
 * screen, (x0..x1, y0..y1) the visible tiles. Returns how many buildings it marked.
 */
export function drawViewHighlight(
  ctx: CanvasRenderingContext2D, world: World, overlay: MapOverlay, X: (tx: number) => number, Y: (ty: number) => number, ts: number,
  x0: number, y0: number, x1: number, y1: number,
): number {
  const target = viewTarget(overlay);
  if (!target) return 0;
  const img = iconImage(target.icon), r = VIEW_PIN_R, lw = Math.max(1.5, Math.min(3, ts * 0.05));
  let n = 0;
  for (const b of world.buildings) {
    if (!target.match(b.kind)) continue;
    const box = shapeBox(b.kind, b.rot ?? 0);
    const ax = b.tx + box.minX, ay = b.ty + box.minY, bx = b.tx + box.maxX + 1, by = b.ty + box.maxY + 1;
    // A pin stands above its building, so one a few rows below the view can still show.
    if (bx < x0 - 1 || ax > x1 + 1 || by < y0 - 1 || ay > y1 + 3) continue;
    n++;
    const x = X(ax), y = Y(ay), w = X(bx) - x, h = Y(by) - y;
    ctx.save();
    // The plot: a dark halo, then the view's colour.
    ctx.strokeStyle = 'rgba(0,0,0,0.55)'; ctx.lineWidth = lw + 2; ctx.strokeRect(x, y, w, h);
    ctx.strokeStyle = target.colour; ctx.lineWidth = lw; ctx.strokeRect(x, y, w, h);
    // The pin: on a short stem above the building's sprite (it rises up to about its width above the plot).
    const cx = x + w / 2, top = y - Math.min(Math.min(w, h) * 0.9, Math.max(ts * 0.5, 6)), cy = top - r - 6;
    ctx.strokeStyle = 'rgba(0,0,0,0.6)'; ctx.lineWidth = 3;
    ctx.beginPath(); ctx.moveTo(cx, cy + r); ctx.lineTo(cx, top); ctx.stroke();
    ctx.strokeStyle = '#fff'; ctx.lineWidth = 1.5;
    ctx.beginPath(); ctx.moveTo(cx, cy + r); ctx.lineTo(cx, top); ctx.stroke();
    ctx.shadowColor = 'rgba(0,0,0,0.45)'; ctx.shadowBlur = 4; ctx.shadowOffsetY = 1;
    ctx.fillStyle = target.colour; ctx.beginPath(); ctx.arc(cx, cy, r, 0, Math.PI * 2); ctx.fill();
    ctx.shadowColor = 'transparent';
    ctx.strokeStyle = '#fff'; ctx.lineWidth = 2; ctx.stroke();
    if (img) ctx.drawImage(img, cx - r * 0.62, cy - r * 0.62, r * 1.24, r * 1.24);
    ctx.restore();
  }
  return n;
}
