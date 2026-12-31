// Suburb houses at docs/SCALE.md's size (owner 2026-12-30: at two thirds the painted houses are "all centered and small").
// A real detached house is WIDE, not big. Five kinds, one for each painted design it stands in for, at three steps:
//   level 1  the main house        level 2  + its wing        nicer  + a joined garage
// Cut from one painted sheet by art/clay-set/houses.mjs. Here a lot gets its colours, its side of the drive and its place.
// Units: hundredths of a lot across, 90.5 of them down.

import { artArrived } from './ClaySprites';
import { HOUSES, HOUSE_FRAME as F } from './houseData';
import type { Painter } from './propKit';

export type HouseKind = keyof typeof HOUSES;
export const HOUSE_KIND: Record<string, HouseKind> = { 'res-1': 'ell', 'res-1-b': 'twofloor', 'res-1-c': 'gables', 'res-1-d': 'modern', 'res-1-e': 'ranch' };
type Step = 1 | 2 | 3;

export interface HouseColours { wall: string; roof: string }
/** Walls and roof; the painting's own are cream and blue. A modern house keeps its own. */
const COLOURS: readonly HouseColours[] = [
  { wall: '#e6d3b4', roof: '#b8564a' }, { wall: '#c3d0d8', roof: '#566074' }, { wall: '#ecd796', roof: '#4c877c' },
  { wall: '#b86a54', roof: '#6b5348' }, { wall: '#ebe5da', roof: '#4a6ca6' }, { wall: '#b4c39e', roof: '#775a49' },
];

/** Where a house stands: `foot`: how far down its front wall meets the ground; `door`, `drive`: their middles, before mirroring; `low`: one floor, so its back yard shows. */
export interface Stand { foot: number; mirror: boolean; left: number; door: number; drive: number; low: boolean }
export function standOf(kind: HouseKind, step: Step, v: number): Stand {
  const low = kind === 'ranch' || (kind === 'ell' && step === 1), left = [0, 2, -3, 1, 3, -2][v % 6], h = HOUSES[kind];
  return { foot: (low ? [72, 66, 74, 70, 64, 72] : [68, 73, 63, 71, 66, 61])[v % 6], mirror: [0, 1, 0, 1, 1, 0][v % 6] === 1, left, door: h.door + left, drive: h.drive + left, low };
}
/** The middle of the door across the lot, in tiles, mirrored: for the path. */
export const doorAt = (kind: HouseKind, step: Step, v: number): number => { const s = standOf(kind, step, v); return (s.mirror ? 100 - s.door : s.door) / 100; };

let sheet: HTMLImageElement | null = null, asked = false;
/** Whether the painted sheet is here; asks for it the first time. */
export function housesReady(): boolean {
  if (!asked && typeof Image !== 'undefined') {
    asked = true;
    const im = new Image();
    im.onload = () => { sheet = im; artArrived(); };
    im.src = `${import.meta.env.BASE_URL}sprites/houses.png`;
  }
  return sheet !== null;
}

const rgb = (hex: string): number[] => [1, 3, 5].map((i) => parseInt(hex.slice(i, i + 2), 16)), ramp = (x: number): number => Math.max(0, Math.min(1, x));
/** A house in a lot's colours: walls and roofs are told by their hue (window glass is greener than the roof), and keep their painted light and shade. */
function coloured(kind: HouseKind, step: Step, v: number, own?: HouseColours): HTMLCanvasElement | null {
  const canvas = document.createElement('canvas'), c = (canvas.width = F.w, canvas.height = F.h, canvas.getContext('2d', { willReadFrequently: true }));
  if (!c || !sheet) return null;
  c.drawImage(sheet, HOUSES[kind].col * F.w, (step - 1) * F.h, F.w, F.h, 0, 0, F.w, F.h);
  if (kind === 'modern') return canvas;
  const all = own ?? COLOURS[(v * 5 + kind.length) % COLOURS.length], wall = rgb(all.wall), roof = rgb(all.roof), im = c.getImageData(0, 0, F.w, F.h), d = im.data;
  for (let i = 0; i < d.length; i += 4) {
    if (!d[i + 3]) continue;
    const r = d[i], g = d[i + 1], b = d[i + 2], lum = r * 0.3 + g * 0.59 + b * 0.11;
    let k: number, to: number[], ref: number;
    if (b > r) { k = ramp(((b - g) / (b - r) - 0.48) / 0.08) * ramp((b - r - 8) / 12); to = roof; ref = 98; }
    else { k = ramp((r - b - 20) / 12) * ramp((52 - (r - g)) / 10) * ramp((lum - 82) / 14); to = wall; ref = 182; }
    if (k > 0) for (let q = 0; q < 3; q++) d[i + q] = d[i + q] * (1 - k) + Math.min(255, to[q] * lum / ref) * k;
  }
  c.putImageData(im, 0, 0);
  return canvas;
}

export function drawWideHouse(p: Painter, kind: HouseKind, step: Step, v: number, own?: HouseColours): void {
  const s = standOf(kind, step, v), house = coloured(kind, step, v, own);
  if (!house) return;
  p.at(s.foot / 90.5, () => {
    // The house as it stands, turned round if need be, and its shadow: always to the right, up and away.
    const turned = document.createElement('canvas'), t = (turned.width = F.w + 20, turned.height = F.h, turned.getContext('2d')), dark = document.createElement('canvas'), k = (dark.width = F.w + 20, dark.height = F.h, dark.getContext('2d'));
    if (!t || !k) return;
    if (s.mirror) { t.translate(F.w, 0); t.scale(-1, 1); }
    t.drawImage(house, 0, 0);
    const c = p.c, x = (s.mirror ? 1 - (F.w - F.x) / F.tile - s.left / 100 : s.left / 100 - F.x / F.tile), y = (s.foot - HOUSES[kind].base) / 90.5 - F.y / (F.tile * 0.905), w = (F.w + 20) / F.tile, h = F.h / (F.tile * 0.905);
    c.save(); c.globalAlpha = 0.1;
    for (const long of [9, 13, 17]) {
      k.globalCompositeOperation = 'source-over'; k.clearRect(0, 0, F.w + 20, F.h);
      for (let q = 0; q <= long; q++) k.drawImage(turned, 0, F.h * 0.4, F.w + 20, F.h * 0.6, q, F.h * 0.4 - q * 0.35, F.w + 20, F.h * 0.6);
      k.globalCompositeOperation = 'source-in'; k.fillStyle = '#12301e'; k.fillRect(0, 0, F.w + 20, F.h);
      c.drawImage(dark, x, y, w, h);
    }
    c.restore();
    c.drawImage(turned, x, y, w, h);
  });
}

/** A house's window panes, for the night lights: x, y, w, h in tiles from the lot's top-left corner. */
export function wideHousePanes(kind: HouseKind, step: Step, v: number): [number, number, number, number][] {
  const s = standOf(kind, step, v), T = F.tile, D = T * 0.905, up = (s.foot - HOUSES[kind].base) / 90.5;
  return HOUSES[kind].panes[step - 1].map(([x, y, w, h]) => { const X = (x - F.x) / T + s.left / 100; return [s.mirror ? 1 - X - w / T : X, (y - F.y) / D + up, w / T, h / D]; });
}
