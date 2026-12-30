// What shines at night on two more kinds of lot: a hotel's sign on the tourist strip, and the string of lights outside a
// student house. Read from the dressed sprite's id, and drawn from the props' own shapes, so each light sits on its prop.
// Glow pictures like the nightlife shops' (shopGlow.ts); the strip's stalls are shut by then and stay dark.

import { CLAY_SPRITE_DATA } from './claySpriteData';
import { Painter } from './propKit';
import type { ShopGlow } from './shopGlow';
import { FULL, lotPoint } from './shopProps';
import { PLOT_ASPECT } from './ClaySprites';
import { studentBulbs } from './studentHouses';
import { HOTELS, hotelSign, stallsOf } from './tourProps';

const known = new Map<string, ShopGlow | null>();
const WARM = '255,176,92';

/** The lights of the lot drawn as sprite `id`, or null. */
export function townGlow(id: string): ShopGlow | null {
  if (!id.includes('/')) return null;
  const had = known.get(id);
  if (had !== undefined) return had;
  const g = hotelGlow(id) ?? studentGlow(id);
  known.set(id, g);
  return g;
}

/** The stalls before the shop drawn as sprite `id`, as boxes in its design's sprite pixels (x0, y0, x1, y1): the glass behind them does not show. */
export function stallBoxes(id: string): [number, number, number, number][] {
  const m = /^([^/]+)\/tourist-(\d+)s/.exec(id), meta = m && CLAY_SPRITE_DATA[m[1]];   // `s`: this lot has a stall
  if (!m || !meta || FULL.has(m[1])) return [];
  const plot = meta.right - meta.left + 1, Y = (y: number): number => meta.bottom + 1 - (1 - y) * plot * PLOT_ASPECT;
  return stallsOf(Number(m[2])).map(([x, w]) => [meta.left + x * plot, Y(0.535), meta.left + (x + w) * plot, Y(0.97)]);
}

const BASE = { feel: 'hipster', w: 1, side: 0.25, down: 1.05, lit: null, v: 0, tubes: [], truck: null } as const;

function hotelGlow(id: string): ShopGlow | null {
  const m = /^([^/]+)\/tourist-(\d+)/.exec(id), h = m && HOTELS[m[1]], meta = m && CLAY_SPRITE_DATA[m[1]];
  if (!m || !h || !meta) return null;
  const s = { id: m[1], meta }, v = Number(m[2]), [x, y] = lotPoint(s, h.sign[0], h.sign[1]), [dx, dy] = lotPoint(s, h.door[0], h.door[1]);
  return {
    ...BASE, tubes: [], key: `hotel/${m[1]}/${v}`, from: 8, up: Math.max(0.5, 0.5 - y), bulbs: [],
    paint: (c, S) => {
      const p = new Painter(c, S);
      // Light round the board, then the board itself as by day.
      for (const [by, a] of [[0.09, 0.07], [0.06, 0.1], [0.035, 0.16], [0.015, 0.26]] as const) { c.globalAlpha = a; c.fillStyle = `rgb(${WARM})`; c.beginPath(); c.roundRect(x - 0.2 - by, y - 0.215 - by, 0.4 + 2 * by, 0.17 + 2 * by, by); c.fill(); }
      c.globalAlpha = 1;
      hotelSign(p, s, v); p.paint();
    },
    pools: [
      { x, y: y - 0.1, rx: 0.5, ry: 0.32, strength: 0.4, cool: false, layer: 'front', tint: WARM },
      { x: dx, y: dy + 0.14, rx: 0.34, ry: 0.24, strength: 0.5, cool: false, layer: 'front', tint: WARM },
      { x: 0.5, y: 0.4, rx: 0.8, ry: 0.7, strength: 0.5, cool: false, layer: 'far', tint: WARM },
    ],
  };
}

function studentGlow(id: string): ShopGlow | null {
  const m = /^([^/]+)\/student-(\d+)-(-?\d+)$/.exec(id);
  if (!m) return null;
  const bulbs = studentBulbs(m[1], Number(m[2]), Number(m[3])).map((b) => ({ ...b, col: '#ffd070' })), mid = bulbs[bulbs.length >> 1];
  return {
    ...BASE, tubes: [], key: `student/${id}`, from: 14, up: 0.3, bulbs,
    pools: [{ x: mid.x, y: mid.y + 0.12, rx: 0.34, ry: 0.24, strength: 0.4, cool: false, layer: 'front', tint: WARM }],
  };
}
