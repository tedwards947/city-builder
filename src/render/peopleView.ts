// The Vibe view with ?debug=true: what each place feels like (sim/people.ts, NEIGHBORHOODS_DESIGN.md), or with ?people=1
// who lives there. Plain on purpose: a colour a patch over a dimmed map, stronger where the feel is stronger or one group stands out more,
// and the feel's name on each cluster big enough. Its key, with the switch between the two, is ui/PeopleKey.ts.
//
// Static: the patches are painted into a small canvas, one pixel each, only when the picture changes (PeopleMap.version).

import type { World } from '../sim/World';
import type { Camera } from './Camera';
import { FEELS, RESIDENTS, feelClusters, peopleMap, type Feel, type PeopleMap, type Resident } from '../sim/people';
import { placeLabels } from './districtMap';
import { DEBUG } from '../debug';
import { TILE_SIZE } from './Projection';
import { CJK_SANS } from './canvasFont';
import { getLocale, t } from '../i18n';

/** The people map and the mix in Inspect are for tuning: only with `?people=1` as well as ?debug=true. */
export const PEOPLE_MIX_ON = DEBUG && typeof location !== 'undefined' && new URLSearchParams(location.search).get('people') === '1';
export type PeopleMode = 'feel' | 'people';
export const PEOPLE_VIEW: { mode: PeopleMode } = { mode: 'feel' };
export const peopleViewOn = (world: World): boolean => peopleMap(world) !== null;

/** The PM's mock's colours, checked there for colour blindness. */
export const FEEL_COLOR: Record<Feel, string> = {
  everyday: '#4d4f6e', industrial: '#6b5a48', college: '#5cc8ff', nightlife: '#e0408f', hipster: '#f08030', gentrified: '#c9b2ff',
  bougie: '#fff09a', tourist: '#ffffff', suburb: '#0f7f4f',
};
export const RESIDENT_COLOR: Record<Resident, string> = {
  students: '#5cc8ff', singles: '#e0408f', artists: '#f08030', techies: '#c9b2ff', working: '#5f5be0', comfortable: '#0f7f4f', wealthy: '#fff09a', shopkeepers: '#e03c31',
};
const rgb = (hex: string): [number, number, number] => [1, 3, 5].map((k) => parseInt(hex.slice(k, k + 2), 16)) as [number, number, number];
const FEEL_RGB = FEELS.map((f) => rgb(FEEL_COLOR[f])), RESIDENT_RGB = RESIDENTS.map((g) => rgb(RESIDENT_COLOR[g]));

/** A cluster smaller than this many patches has no name on the map. */
const NAMED_PATCHES = 4;

interface Label { canvas: HTMLCanvasElement; w: number; h: number }

export class PeopleView {
  private picture: { world: World; version: number; mode: PeopleMode; canvas: HTMLCanvasElement } | null = null;
  private readonly labels = new Map<string, Label>();
  private placed: { key: string; world: World; list: { x: number; y: number; label: Label }[] } | null = null;

  drawView(ctx: CanvasRenderingContext2D, world: World, camera: Camera, cw: number, ch: number): void {
    const m = peopleMap(world);
    if (!m) return;
    ctx.fillStyle = 'rgba(10,14,20,0.4)';
    ctx.fillRect(0, 0, cw, ch);
    const mode = PEOPLE_VIEW.mode, p = this.picture;
    if (!p || p.world !== world || p.version !== m.version || p.mode !== mode) this.picture = { world, version: m.version, mode, canvas: paint(m, mode, p?.canvas) };
    const size = m.size * TILE_SIZE * camera.zoom, smooth = ctx.imageSmoothingEnabled;
    ctx.imageSmoothingEnabled = false;
    ctx.drawImage(this.picture!.canvas, camera.worldToScreenX(0), camera.worldToScreenY(0), m.cols * size, m.rows * size);
    ctx.imageSmoothingEnabled = smooth;
  }

  /** The names go by the whole map, not by what is on screen, so a pan never moves one. */
  drawNames(ctx: CanvasRenderingContext2D, world: World, camera: Camera, cw: number, ch: number): void {
    const m = peopleMap(world);
    if (!m || PEOPLE_VIEW.mode !== 'feel') return;
    const scale = ctx.getTransform().a || 1, ts = TILE_SIZE * camera.zoom, key = `${m.version}|${ts}|${scale}|${getLocale()}`;
    if (!this.placed || this.placed.world !== world || this.placed.key !== key) {
      const wanted = feelClusters(world).filter((c) => c.patches >= NAMED_PATCHES).map((c) => {
        const label = this.label(c.feel, scale), x = c.x * ts - label.w / 2, y = c.y * ts - label.h / 2;
        return { x, y, label, options: [{ box: [x, y, label.w, label.h] as const }] };
      });
      this.placed = { key, world, list: placeLabels(wanted).map((o) => o.label) };
    }
    const ox = camera.worldToScreenX(0), oy = camera.worldToScreenY(0);
    for (const { x, y, label } of this.placed.list) {
      const sx = Math.round(ox + x), sy = Math.round(oy + y);
      if (sx <= cw && sy <= ch && sx + label.w >= 0 && sy + label.h >= 0) ctx.drawImage(label.canvas, sx, sy, label.w, label.h);
    }
  }

  private label(feel: Feel, scale: number): Label {
    const key = `${feel}|${scale}|${getLocale()}`, had = this.labels.get(key);
    if (had) return had;
    const text = t(`ui.people.feel.${feel}`), font = '700 12px system-ui, -apple-system, "Segoe UI", sans-serif, ' + CJK_SANS;
    const canvas = document.createElement('canvas'), probe = canvas.getContext('2d')!;
    probe.font = font;
    const w = Math.ceil(probe.measureText(text).width) + 24, h = 21;
    canvas.width = Math.ceil(w * scale); canvas.height = Math.ceil(h * scale);
    const c = canvas.getContext('2d')!;
    c.scale(scale, scale);
    c.fillStyle = 'rgba(13,27,42,0.86)'; c.fillRect(0, 0, w, h);
    c.fillStyle = FEEL_COLOR[feel]; c.fillRect(0, 0, 5, h);
    c.font = font; c.textBaseline = 'middle'; c.fillStyle = '#fff';
    c.fillText(text, 14, h / 2 + 0.5);
    const label = { canvas, w, h };
    this.labels.set(key, label);
    return label;
  }
}

function paint(m: Readonly<PeopleMap>, mode: PeopleMode, reuse?: HTMLCanvasElement): HTMLCanvasElement {
  const canvas = reuse ?? document.createElement('canvas');
  canvas.width = m.cols; canvas.height = m.rows;
  const c = canvas.getContext('2d')!, img = c.createImageData(m.cols, m.rows), NG = RESIDENTS.length;
  for (let q = 0; q < m.feel.length; q++) {
    let colour: readonly number[], alpha: number;
    if (mode === 'feel') {
      const f = m.feel[q];
      if (f === 255 || f === 0) continue;   // an everyday place takes no colour
      colour = FEEL_RGB[f]; alpha = 0.45 + 0.35 * m.strength[q] / 255;
    } else {
      const g = m.top[q];
      if (g === 255) continue;
      colour = RESIDENT_RGB[g]; alpha = 0.35 + 0.45 * Math.min(1, Math.max(0, m.mix[q * NG + g] - 0.2) / 0.5);
    }
    img.data.set([colour[0], colour[1], colour[2], Math.round(255 * alpha)], q * 4);
  }
  c.putImageData(img, 0, 0);
  return canvas;
}
