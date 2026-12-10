// Named districts on the map (sim/districts.ts; owner's picks 2026-12-10, review/districts): the names, and the
// Districts view.
//
//   Names       "Atlas" lettering: the name in spaced capitals, warm white with a dark halo like a printed city map,
//               and its traits in small type under it ("Green · Planned · Historic"). A stronger character (the
//               district's `strength`) reads a little bigger and brighter. On the plain map they fade out as you
//               zoom in to street level (NAME_FADE); in the Districts view they show at every zoom. Stronger ones
//               are placed first, and a name that would overlap one already placed is left out.
//   The view    The map dims; each district gets a light wash and a border in its lean's colour (LEAN_RGB, the Vibe
//               view's palette); land in no district stays plain under the dim.
//
// Static: nothing here moves by itself, so it asks for no frames (render/frameReport.ts). Each label is drawn once
// into a small bitmap (at the canvas's pixel ratio) and the view's shapes into Path2Ds, both rebuilt only when the
// districts change, so a frame is a few drawImage and fill calls.

import type { World } from '../sim/World';
import type { Camera } from './Camera';
import { districts, districtName, districtPatches, type District, type DistrictTrait } from '../sim/districts';
import { TILE_SIZE } from './Projection';
import { CJK_SANS } from './canvasFont';
import { VIBE_COLORS } from './vibeColors';
import { getLocale, t } from '../i18n';

/** Each lean's colour: the wash, the border and the key; the Vibe view's (vibeColors.ts), so a meaning has one colour. Null lean (no strong character): MIXED_RGB. */
const rgb = (c: readonly number[]): string => c.join(',');
export const LEAN_RGB: Record<DistrictTrait, string> = {
  green: rgb(VIBE_COLORS[0][0]), industrial: rgb(VIBE_COLORS[0][1]),
  affordable: rgb(VIBE_COLORS[1][0]), upscale: rgb(VIBE_COLORS[1][1]),
  planned: rgb(VIBE_COLORS[2][0]), organic: rgb(VIBE_COLORS[2][1]),
};
const MIXED_RGB = '205,205,200';
export const leanRgb = (lean: DistrictTrait | null): string => (lean ? LEAN_RGB[lean] : MIXED_RGB);

/** On the plain map, names are fully shown up to the first tile size (px) and gone by the second (street level). */
export const NAME_FADE = [18, 26] as const;

/** How opaque the names are at tile size `ts`: 1 in the Districts view, else fading out by NAME_FADE. */
export function nameAlpha(ts: number, view: boolean): number {
  if (view) return 1;
  const [a, b] = NAME_FADE;
  return ts <= a ? 1 : ts >= b ? 0 : 1 - (ts - a) / (b - a);
}

/**
 * A district's trait line: its traits in axis order, then (with `historic`) Historic; "Mixed" if that leaves none.
 * The plain map leaves Historic out (owner 2026-12-10: nearly every district of an older city is Historic, so on
 * the map the word said nothing); the Districts view and Inspect show it.
 */
export function districtTraitLine(d: Pick<District, 'traits' | 'historic'>, historic = true): string {
  const parts = d.traits.map((k) => t(`ui.district.trait.${k}`));
  if (historic && d.historic) parts.push(t('ui.district.historic'));
  return parts.length ? parts.join(' · ') : t('ui.district.mixed');
}

/** The boxes a set of labels may take, strongest first, leaving out any that would overlap one already placed. */
export function placeLabels<T extends { strength: number; box: [number, number, number, number] }>(labels: readonly T[]): T[] {
  const placed: T[] = [];
  const hit = (a: number[], b: number[]) => a[0] < b[0] + b[2] && b[0] < a[0] + a[2] && a[1] < b[1] + b[3] && b[1] < a[1] + a[3];
  for (const l of [...labels].sort((a, b) => b.strength - a.strength)) if (!placed.some((p) => hit(p.box, l.box))) placed.push(l);
  return placed;
}

const SANS = 'system-ui, -apple-system, "Segoe UI", sans-serif, ' + CJK_SANS;
const HAS_CJK = /[　-鿿＀-￯]/;

interface Bitmap { canvas: HTMLCanvasElement; w: number; h: number; dy: number }

/** One label drawn into its own canvas, `scale` device pixels a CSS pixel; `dy` puts the name's middle at the anchor. */
function paintLabel(name: string, traits: string, strength: number, scale: number): Bitmap {
  const cjk = HAS_CJK.test(name);
  const size = Math.round(13 + 5 * Math.max(0, Math.min(1, strength)));
  const text = cjk ? name : name.toLocaleUpperCase();
  const spacing = cjk ? 2 : Math.round(size * 0.16 * 10) / 10;
  const nameFont = `700 ${size}px ${SANS}`, traitFont = `500 11px ${SANS}`;
  const probe = document.createElement('canvas').getContext('2d')!;
  probe.font = nameFont; probe.letterSpacing = spacing + 'px';
  const wn = probe.measureText(text).width;
  probe.font = traitFont; probe.letterSpacing = '0.3px';
  const wt = traits ? probe.measureText(traits).width : 0;
  const pad = 4, w = Math.ceil(Math.max(wn, wt) + pad * 2), h = Math.ceil(size + (traits ? 17 : 0) + pad * 2);
  const canvas = document.createElement('canvas');
  canvas.width = Math.ceil(w * scale); canvas.height = Math.ceil(h * scale);
  const c = canvas.getContext('2d')!;
  c.scale(scale, scale);
  c.textAlign = 'center'; c.textBaseline = 'middle'; c.lineJoin = 'round';
  const cx = w / 2, ny = pad + size / 2;
  c.font = nameFont; c.letterSpacing = spacing + 'px';
  c.strokeStyle = 'rgba(12,18,26,0.78)'; c.lineWidth = 4;
  // letterSpacing adds a space after the last letter too: nudge right by half of it so the name stays centred.
  c.strokeText(text, cx + spacing / 2, ny); c.fillStyle = '#fbf7ec'; c.fillText(text, cx + spacing / 2, ny);
  if (traits) {
    c.font = traitFont; c.letterSpacing = '0.3px'; c.lineWidth = 3;
    c.strokeText(traits, cx, ny + size / 2 + 9); c.fillStyle = 'rgba(240,236,224,0.88)'; c.fillText(traits, cx, ny + size / 2 + 9);
  }
  return { canvas, w, h, dy: ny };
}

/** Draws the districts' names, and in the Districts view their washes and borders. One per renderer. */
export class DistrictMap {
  private bitmaps = new Map<string, Bitmap>();
  private shapesFor: { world: World; list: readonly District[] } | null = null;
  private shapes: { rgb: string; fill: Path2D; edge: Path2D }[] = [];

  /** The Districts view's dim, washes and borders, under the names. */
  drawView(ctx: CanvasRenderingContext2D, world: World, camera: Camera, cw: number, ch: number): void {
    ctx.fillStyle = 'rgba(10,16,24,0.42)';
    ctx.fillRect(0, 0, cw, ch);
    const list = districts(world);
    if (!list.length) return;
    if (this.shapesFor?.world !== world || this.shapesFor.list !== list) { this.shapes = this.buildShapes(world, list); this.shapesFor = { world, list }; }
    const ts = TILE_SIZE * camera.zoom;
    ctx.save();
    ctx.translate(camera.worldToScreenX(0), camera.worldToScreenY(0));
    ctx.scale(ts, ts);   // the shapes are in tiles
    for (const s of this.shapes) { ctx.fillStyle = `rgba(${s.rgb},0.2)`; ctx.fill(s.fill); }
    ctx.lineCap = 'round';
    for (const s of this.shapes) { ctx.strokeStyle = 'rgba(8,12,18,0.55)'; ctx.lineWidth = 4.5 / ts; ctx.stroke(s.edge); }
    for (const s of this.shapes) { ctx.strokeStyle = `rgb(${s.rgb})`; ctx.lineWidth = 2.5 / ts; ctx.stroke(s.edge); }
    ctx.restore();
  }

  /** Each listed district's patches as one fill, and the edges where its patches meet another's or none, in tiles. */
  private buildShapes(world: World, list: readonly District[]): { rgb: string; fill: Path2D; edge: Path2D }[] {
    const P = districtPatches(world), S = P.size;
    const own = (x: number, y: number) => (x < 0 || y < 0 || x >= P.cols || y >= P.rows ? -1 : P.own[y * P.cols + x]);
    const byIndex = new Map(list.map((d) => [d.index, { rgb: leanRgb(d.lean), fill: new Path2D(), edge: new Path2D() }]));
    for (let y = 0; y < P.rows; y++) for (let x = 0; x < P.cols; x++) {
      const k = own(x, y), s = byIndex.get(k);
      if (!s) continue;   // no district, or one too small to be listed
      const x0 = x * S, y0 = y * S, x1 = x0 + S, y1 = y0 + S;
      s.fill.rect(x0, y0, S, S);
      if (own(x, y - 1) !== k) { s.edge.moveTo(x0, y0); s.edge.lineTo(x1, y0); }
      if (own(x + 1, y) !== k) { s.edge.moveTo(x1, y0); s.edge.lineTo(x1, y1); }
      if (own(x, y + 1) !== k) { s.edge.moveTo(x0, y1); s.edge.lineTo(x1, y1); }
      if (own(x - 1, y) !== k) { s.edge.moveTo(x0, y0); s.edge.lineTo(x0, y1); }
    }
    return [...byIndex.values()];
  }

  /** The names: on the plain map (fading out toward street level) or in the Districts view (always). */
  drawNames(ctx: CanvasRenderingContext2D, world: World, camera: Camera, cw: number, ch: number, view: boolean): void {
    const ts = TILE_SIZE * camera.zoom, alpha = nameAlpha(ts, view);
    if (alpha <= 0) return;
    const list = districts(world);
    if (!list.length) return;
    const scale = ctx.getTransform().a || 1, locale = getLocale();
    if (this.bitmaps.size > 300) this.bitmaps.clear();
    const labels: { strength: number; box: [number, number, number, number]; bmp: Bitmap }[] = [];
    for (const d of list) {
      const name = districtName(d, locale) ?? t('ui.district.unnamed'), traits = districtTraitLine(d, view);
      const key = `${name}|${traits}|${Math.round(d.strength * 20)}|${scale}`;
      let bmp = this.bitmaps.get(key);
      if (!bmp) { bmp = paintLabel(name, traits, d.strength, scale); this.bitmaps.set(key, bmp); }
      const x = Math.round(camera.worldToScreenX((d.labelX + 0.5) * TILE_SIZE) - bmp.w / 2);
      const y = Math.round(camera.worldToScreenY((d.labelY + 0.5) * TILE_SIZE) - bmp.dy);
      if (x > cw || y > ch || x + bmp.w < 0 || y + bmp.h < 0) continue;
      labels.push({ strength: d.strength, box: [x, y, bmp.w, bmp.h], bmp });
    }
    const placed = placeLabels(labels);
    for (const l of placed) {
      ctx.globalAlpha = alpha * (0.72 + 0.28 * Math.max(0, Math.min(1, l.strength)));
      ctx.drawImage(l.bmp.canvas, l.box[0], l.box[1], l.bmp.w, l.bmp.h);
    }
    ctx.globalAlpha = 1;
  }
}
