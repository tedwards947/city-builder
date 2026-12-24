// The Vibe view as the map of the city's named districts (sim/districts.ts; owner, 2026-12-24: option A of
// review/vibe-districts). It replaces the tile-by-tile tint and the separate Districts view; the plain map shows no names.
//
//   The view    The map dims a little; each district is filled with the colour of its character (CHARACTER_RGB, the
//               tint's palette) with a firm edge just inside its border, so two neighbours each keep their colour. A
//               district where nothing stands out has a faint outline and a small name; land in no district is plain.
//   Character   What a player would call the place: Leafy, Industrial, Upscale, Affordable. Planned / Organic is left
//               out here (display only): straight streets are the rule, so it was the strongest lean nearly everywhere.
//   Names       On a dark plate with the character under it, over the problem pins. The ones with a character are
//               placed first, then the bigger. One that would overlap a name already placed moves within its
//               district, then shrinks to the name alone, and only then is left out.
//
// BACKING OUT: VIBE_VIEW.districts = false brings the old tint and its key back (CanvasRenderer.ts vibeTint,
// _drawVibeLegend), with the old Inspect row. That code goes once the owner has played with this view. While
// sim/districts.ts is off (BALANCE.districts.enabled), players have the tint too.
//
// Static: nothing here moves by itself, so it asks for no frames (render/frameReport.ts). Each label is drawn once
// into a small bitmap (at the canvas's pixel ratio) and the districts' shapes into Path2Ds, both rebuilt only when
// the districts change, so a frame is a few drawImage, fill and stroke calls.

import type { World } from '../sim/World';
import type { Camera } from './Camera';
import { BALANCE } from '../data/balance';
import { districts, districtName, districtPatches, districtsEnabled, type District, type DistrictAxes } from '../sim/districts';
import { TILE_SIZE } from './Projection';
import { CJK_SANS } from './canvasFont';
import { VIBE_COLORS } from './vibeColors';
import { getLocale, t } from '../i18n';

/** The one switch: false brings the old Vibe view back (see BACKING OUT). */
export const VIBE_VIEW = { districts: true };
/** The Vibe view shows districts now. */
export const districtViewOn = (): boolean => VIBE_VIEW.districts && districtsEnabled();

export type Character = 'leafy' | 'industrial' | 'upscale' | 'affordable';
export const CHARACTERS: readonly Character[] = ['leafy', 'industrial', 'upscale', 'affordable'];
const rgb = (c: readonly number[]): string => c.join(',');
export const CHARACTER_RGB: Record<Character, string> = {
  leafy: rgb(VIBE_COLORS[0][0]), industrial: rgb(VIBE_COLORS[0][1]),
  affordable: rgb(VIBE_COLORS[1][0]), upscale: rgb(VIBE_COLORS[1][1]),
};
const PLAIN_RGB = '236,234,222';

/** What stands out in a district, strongest first; empty if nothing does. */
export function districtCharacters(axes: DistrictAxes): Character[] {
  const at = BALANCE.districts.traitAt, out: [number, Character][] = [];
  if (Math.abs(axes.green) >= at) out.push([Math.abs(axes.green), axes.green > 0 ? 'leafy' : 'industrial']);
  if (Math.abs(axes.affordable) >= at) out.push([Math.abs(axes.affordable), axes.affordable > 0 ? 'affordable' : 'upscale']);
  return out.sort((a, b) => b[0] - a[0]).map((o) => o[1]);
}

type Box = readonly [number, number, number, number];
/**
 * A place for each label, in the order given: the first of its `options` (boxes, [x, y, w, h], best first) that
 * overlaps none already placed. A label with no such option is left out.
 */
export function placeLabels<T extends { options: readonly { box: Box }[] }>(labels: readonly T[]): { label: T; option: T['options'][number] }[] {
  const placed: { label: T; option: T['options'][number] }[] = [];
  const hit = (a: Box, b: Box) => a[0] < b[0] + b[2] && b[0] < a[0] + a[2] && a[1] < b[1] + b[3] && b[1] < a[1] + a[3];
  for (const label of labels) {
    const option = label.options.find((o) => !placed.some((p) => hit(p.option.box, o.box)));
    if (option) placed.push({ label, option });
  }
  return placed;
}

const SANS = 'system-ui, -apple-system, "Segoe UI", sans-serif, ' + CJK_SANS;
const HAS_CJK = /[\u3000-\u9fff\uff00-\uffef]/;

interface Bitmap { canvas: HTMLCanvasElement; w: number; h: number }
/** Below this tile size (px) a whole big city is on screen: every label is the small one, so they fit. */
const FULL_LABEL_TILE = 4;
interface Placed { box: Box; bmp: Bitmap }

/** One label on its plate, `scale` device pixels a CSS pixel. `small`: the name alone, with a stripe in its character's colour. */
function paintLabel(name: string, chars: readonly Character[], scale: number, small: boolean): Bitmap {
  const cjk = HAS_CJK.test(name), plain = chars.length === 0, size = small ? 11 : 16, spacing = small ? 1.5 : 2;
  const text = cjk ? name : name.toLocaleUpperCase();
  const nameFont = `700 ${size}px ${SANS}`, wordFont = `600 12px ${SANS}`;
  const probe = document.createElement('canvas').getContext('2d')!;
  probe.font = nameFont; probe.letterSpacing = spacing + 'px';
  const wn = probe.measureText(text).width - spacing;
  probe.font = wordFont; probe.letterSpacing = '0px';
  const words = (small ? [] : chars).map((c) => t(`ui.district.character.${c}`)), widths = words.map((s) => 15 + probe.measureText(s).width);
  const ww = widths.reduce((a, b) => a + b, 0) + 10 * Math.max(0, words.length - 1);
  const w = Math.ceil(Math.max(wn, ww) + 18), h = small ? size + 12 + (plain ? 0 : 3) : size + 31;
  const canvas = document.createElement('canvas');
  canvas.width = Math.ceil(w * scale); canvas.height = Math.ceil(h * scale);
  const c = canvas.getContext('2d')!;
  c.scale(scale, scale);
  c.fillStyle = plain ? 'rgba(13,27,42,0.5)' : 'rgba(13,27,42,0.84)'; c.fillRect(0, 0, w, h);
  c.textBaseline = 'middle'; c.textAlign = 'left';
  c.font = nameFont; c.letterSpacing = spacing + 'px'; c.fillStyle = plain ? '#dcd8c8' : '#fff';
  c.fillText(text, (w - wn) / 2, 6.5 + size / 2);
  if (!plain) { c.fillStyle = `rgb(${CHARACTER_RGB[chars[0]]})`; c.fillRect(0, h - 3, w, 3); }
  if (words.length) {
    c.font = wordFont; c.letterSpacing = '0px';
    let x = Math.round((w - ww) / 2);
    const y = size + 17;
    words.forEach((s, k) => {
      c.fillStyle = `rgb(${CHARACTER_RGB[chars[k]]})`; c.fillRect(x, y - 5, 10, 10);
      c.fillStyle = '#e8e4d8'; c.fillText(s, x + 15, y);
      x += widths[k] + 10;
    });
  }
  return { canvas, w, h };
}

interface Shape { rgb: string; plain: boolean; fill: Path2D; edge: Path2D }

/** Draws the Vibe view: the districts under the pins (drawView), their names over them (drawNames). One per renderer. */
export class DistrictMap {
  private bitmaps = new Map<string, Bitmap>();
  private shapesFor: { world: World; list: readonly District[] } | null = null;
  private shapes: Shape[] = [];
  private placedFor: { world: World; list: readonly District[]; ts: number; locale: string; scale: number } | null = null;
  private placed: Placed[] = [];

  drawView(ctx: CanvasRenderingContext2D, world: World, camera: Camera, cw: number, ch: number): void {
    ctx.fillStyle = 'rgba(10,14,20,0.34)';
    ctx.fillRect(0, 0, cw, ch);
    const list = districts(world);
    if (this.shapesFor?.world !== world || this.shapesFor.list !== list) { this.shapes = this.buildShapes(world, list); this.shapesFor = { world, list }; }
    const ts = TILE_SIZE * camera.zoom;
    ctx.save();
    ctx.translate(camera.worldToScreenX(0), camera.worldToScreenY(0));
    ctx.scale(ts, ts);   // the shapes are in tiles
    ctx.lineCap = 'square';
    for (const s of this.shapes) {
      ctx.save();
      ctx.clip(s.fill);   // half the stroke is cut away: the edge stands inside the border
      ctx.fillStyle = `rgba(${s.rgb},${s.plain ? 0.05 : 0.42})`; ctx.fill(s.fill);
      ctx.strokeStyle = `rgba(${s.rgb},${s.plain ? 0.4 : 1})`; ctx.lineWidth = (s.plain ? 2 : 6) / ts; ctx.stroke(s.edge);
      ctx.restore();
    }
    ctx.restore();
  }

  /** Each listed district's patches as one fill, and the edges where its patches meet another's or none, in tiles. */
  private buildShapes(world: World, list: readonly District[]): Shape[] {
    const P = districtPatches(world), S = P.size;
    const own = (x: number, y: number) => (x < 0 || y < 0 || x >= P.cols || y >= P.rows ? -1 : P.own[y * P.cols + x]);
    const byIndex = new Map(list.map((d): [number, Shape] => {
      const c = districtCharacters(d.axes)[0];
      return [d.index, { rgb: c ? CHARACTER_RGB[c] : PLAIN_RGB, plain: !c, fill: new Path2D(), edge: new Path2D() }];
    }));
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

  /**
   * The names. Where each goes is worked out for the whole map, not for what is on screen, so a pan never moves one:
   * again only when the zoom, the districts, the language or the pixel ratio changes.
   */
  drawNames(ctx: CanvasRenderingContext2D, world: World, camera: Camera, cw: number, ch: number): void {
    const scale = ctx.getTransform().a || 1, locale = getLocale(), ts = TILE_SIZE * camera.zoom, list = districts(world), c = this.placedFor;
    if (!c || c.world !== world || c.list !== list || c.ts !== ts || c.locale !== locale || c.scale !== scale) {
      this.placed = this.placeNames(world, list, ts, locale, scale);
      this.placedFor = { world, list, ts, locale, scale };
    }
    const ox = camera.worldToScreenX(0), oy = camera.worldToScreenY(0);
    for (const { box, bmp } of this.placed) {
      const x = Math.round(ox + box[0]), y = Math.round(oy + box[1]);
      if (x <= cw && y <= ch && x + bmp.w >= 0 && y + bmp.h >= 0) ctx.drawImage(bmp.canvas, x, y, bmp.w, bmp.h);
    }
  }

  private placeNames(world: World, list: readonly District[], ts: number, locale: string, scale: number): Placed[] {
    if (this.bitmaps.size > 300) this.bitmaps.clear();
    const label = (name: string, chars: readonly Character[], small: boolean): Bitmap => {
      const key = `${locale}|${name}|${chars.join()}|${scale}|${small}`;
      let bmp = this.bitmaps.get(key);
      if (!bmp) { bmp = paintLabel(name, chars, scale, small); this.bitmaps.set(key, bmp); }
      return bmp;
    };
    const spots = labelSpots(world, list);
    const labels = list.map((d) => {
      const name = districtName(d, locale) ?? t('ui.district.unnamed'), chars = districtCharacters(d.axes);
      // The full label in the middle of the district, or elsewhere in it; then the small one the same way.
      const options = (chars.length && ts >= FULL_LABEL_TILE ? [false, true] : [true]).flatMap((small) => {
        const bmp = label(name, chars, small);
        return spots.get(d.index)!.map(([x, y]): Placed => ({ box: [x * ts - bmp.w / 2, y * ts - bmp.h / 2, bmp.w, bmp.h], bmp }));
      });
      return { chars: chars.length, lots: d.lots, options };
    });
    labels.sort((a, b) => Number(b.chars > 0) - Number(a.chars > 0) || b.lots - a.lots);
    return placeLabels(labels).map((p) => p.option);
  }
}

/** Where a district's label may stand, in tiles: the middle of its lots, then the middles of its patches, nearest that first. */
export function labelSpots(world: World, list: readonly District[]): Map<number, [number, number][]> {
  const P = districtPatches(world), S = P.size, out = new Map(list.map((d) => [d.index, [] as [number, number][]]));
  for (let q = 0; q < P.own.length; q++) out.get(P.own[q])?.push([(q % P.cols + 0.5) * S, (Math.floor(q / P.cols) + 0.5) * S]);
  for (const d of list) {
    const x = d.labelX + 0.5, y = d.labelY + 0.5, s = out.get(d.index)!;
    s.sort((a, b) => (a[0] - x) ** 2 + (a[1] - y) ** 2 - (b[0] - x) ** 2 - (b[1] - y) ** 2);
    s.unshift([x, y]);
  }
  return out;
}
