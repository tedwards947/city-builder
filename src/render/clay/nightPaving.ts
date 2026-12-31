// The paving of a nightlife place's shops, a little purple (owner 2026-12-30: "maybe the nightlife can be a _little_
// purple"; the lawns stay as they are, and no other place has ground of its own). Every shop there alike, whichever look
// it took, merged ones too, so it reads as one place. Painted once a design into a copy of its picture: nothing more to draw a frame.

import type { World } from '../../sim/World';
import { ZONE_C } from '../../sim/constants';
import type { ClaySprite } from './ClaySprites';
import { inNightlife } from './feelLook';

/** What the grey paving is multiplied by. */
export const DUSK: readonly [number, number, number] = [0.915, 0.865, 1];

/** Tints, in rgba pixels, the paving of a lot whose plot is the box (x0, y0) to (x1, y1): grey, and reached from the plot's edge without a step in its shade, so never the building. Returns how many pixels it was. */
export function tintPaving(d: Uint8ClampedArray, w: number, x0: number, y0: number, x1: number, y1: number, by = DUSK): number {
  const seen = new Uint8Array(d.length / 4), todo: number[] = [];
  const light = (i: number): number => d[i * 4] * 0.3 + d[i * 4 + 1] * 0.59 + d[i * 4 + 2] * 0.11;
  const paving = (i: number): boolean => { const r = d[i * 4], g = d[i * 4 + 1], b = d[i * 4 + 2], l = light(i); return d[i * 4 + 3] > 200 && l > 90 && l < 232 && Math.max(r, g, b) - Math.min(r, g, b) < 34; };
  const reach = (i: number, from: number): void => { if (!seen[i] && paving(i) && Math.abs(light(i) - from) < 13) { seen[i] = 1; todo.push(i); } };
  for (let x = x0; x <= x1; x++) reach(y1 * w + x, light(y1 * w + x));
  for (let y = y0; y <= y1; y++) for (const x of [x0, x1]) reach(y * w + x, light(y * w + x));
  let n = 0;
  while (todo.length) {
    const i = todo.pop()!, x = i % w, y = (i - x) / w, l = light(i);
    n++;
    if (x > x0) reach(i - 1, l); if (x < x1) reach(i + 1, l); if (y > y0) reach(i - w, l); if (y < y1) reach(i + w, l);
  }
  for (let i = 0; i < seen.length; i++) if (seen[i]) for (let k = 0; k < 3; k++) d[i * 4 + k] = Math.round(d[i * 4 + k] * by[k]);
  return n;
}

const paved = new WeakMap<ClaySprite, ClaySprite>(), plain = new WeakMap<ClaySprite, ClaySprite>();
/** The sprite as painted, for one on purple paving; any other is itself. */
export const offDusk = (s: ClaySprite): ClaySprite => plain.get(s) ?? s;
/** The same shop on purple paving (itself where its picture can't be read). */
function onDusk(s: ClaySprite): ClaySprite {
  let out = paved.get(s);
  if (out) return out;
  out = s;
  try {
    const m = s.meta, canvas = document.createElement('canvas');
    canvas.width = m.w; canvas.height = m.h;
    const c = canvas.getContext('2d', { willReadFrequently: true })!;
    c.drawImage(s.image, 0, 0, m.w, m.h);
    const im = c.getImageData(0, 0, m.w, m.h), wide = m.right - m.left + 1;
    // The plot's top edge lies behind the building; its last rows are the kerb.
    tintPaving(im.data, m.w, m.left + 1, Math.max(0, Math.round(m.bottom - wide * 0.88)), m.right - 1, m.bottom - Math.round(wide * 0.045));
    c.putImageData(im, 0, 0);
    out = { ...s, image: canvas, pixels: null, lot: null, prepared: false, slots: [{ source: canvas, scaled: null, scaledFor: -1, dressed: false, waitingForTrees: 0 }] };
  } catch { /* opened from disk: as painted */ }
  paved.set(s, out);
  if (out !== s) plain.set(out, s);
  return out;
}

/** The sprite for the lot on (or anchored at) tile `i`: on purple paving if it is a shop in a nightlife place. */
export const withNightPaving = <T extends ClaySprite | undefined>(world: World, i: number, clay: T): T =>
  clay && world.layers.zone[i] === ZONE_C && world.layers.abandoned[i] === 0 && inNightlife(world, i) ? onDusk(clay) as T : clay;
