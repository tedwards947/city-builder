// A shop's front at night, lit from inside: its own painting with the glass turned warm, so frames, doors and goods still
// show. Painted once per design, and from there into the windows' sheets (render/nightLights.ts).

import { claySpriteById } from './ClaySprites';
import { isHall } from './nightDesigns';
import type { PaneRect } from './windows';

const made = new Map<string, HTMLCanvasElement>();

/** The lit front of design `id`: the part `box` of its sprite, a pixel each; null until its art has loaded. */
export function shopFront(id: string, [bx, by, bw, bh]: PaneRect): HTMLCanvasElement | null {
  const had = made.get(id);
  if (had) return had;
  const s = claySpriteById(id);
  if (!s) return null;
  const canvas = document.createElement('canvas');
  canvas.width = bw; canvas.height = bh;
  const c = canvas.getContext('2d', { willReadFrequently: true });
  if (!c) return null;
  const k = s.image.width / s.meta.w;
  c.drawImage(s.image, bx * k, by * k, bw * k, bh * k, 0, 0, bw, bh);
  const im = c.getImageData(0, 0, bw, bh), d = im.data, soft = isHall(id);
  for (let i = 0; i < d.length; i += 4) {
    const r = d[i], g = d[i + 1], b = d[i + 2], l = r * 0.3 + g * 0.59 + b * 0.11;
    if (soft) {   // all of it a little warmer, brightest at the foot, under a round top
      const x = ((i / 4) % bw + 0.5) / bw * 2 - 1, y = Math.floor(i / 4 / bw), top = bw * 0.48 * (1 - Math.sqrt(1 - x * x));
      d[i] = r * 0.5 + 128; d[i + 1] = g * 0.5 + 100; d[i + 2] = b * 0.5 + 58;
      d[i + 3] *= Math.max(0, Math.min(1, (y - top) / 3)) * (0.3 + 0.55 * y / bh);
    } else if (b > r + 6 && l < 125 && b > g - 10) {   // glass: lit, a little darker where it was
      const f = 0.84 + 0.16 * Math.min(1, l / 100);
      d[i] = 255 * f; d[i + 1] = 212 * f; d[i + 2] = 136 * f;
    } else {
      d[i] = Math.min(255, r * 1.05 + 14); d[i + 1] = g * 0.84 + 6; d[i + 2] = b * 0.56;
      d[i + 3] *= 0.86;
    }
  }
  c.putImageData(im, 0, 0);
  made.set(id, canvas);
  return canvas;
}
