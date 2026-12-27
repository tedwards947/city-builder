// Moving water, drawn over the ground chunks and under everything that stands: swells on the sea, surf that runs up the
// beaches and back, and the current of rivers. A picture of the clock alone: nothing is stored from frame to frame.

import type { World } from '../sim/World';
import { BUILDING_NONE, ROAD_NONE, ZONE_NONE } from '../sim/constants';
import { noteMotion, MOTION_FPS, STEPPED_FPS } from './frameReport';
import { DEEP, LAND, RIVER, SEA, POND, hash01, waterMap } from './waterMap';

type Ctx = CanvasRenderingContext2D;
/** Tile size (px) from which water moves, and where it is all there. */
const FROM = 7, FULL = 12;
/** Alpha is drawn in this many steps, so a whole view's water is a few strokes. */
const STEPS = 6;
/** How much the surf slants and wobbles along a straight shore (owner, 2026-12-27: 30% less than at first, so the tiles stay square). */
const SWAY = 0.7;
const SWELL_S = 7, SURF_S = 7.5, STREAK_S = 3.6, RING_S = 30;
const smooth = (v: number): number => { const c = v < 0 ? 0 : v > 1 ? 1 : v; return c * c * (3 - 2 * c); };

/** Adds a leaf-shaped mark to the path: nothing at its ends, `w` thick in the middle, bowed up by `bow`. */
function crest(q: Path2D, x: number, y: number, len: number, w: number, bow: number, tilt: number): void {
  q.moveTo(x - len, y + tilt); q.quadraticCurveTo(x, y - bow - w, x + len, y - tilt); q.quadraticCurveTo(x, y - bow + w, x - len, y + tilt);
}

export function drawWater(ctx: Ctx, world: World, ox: number, oy: number, ts: number, sec: number, moving: boolean, b: { x0: number; y0: number; x1: number; y1: number }): void {
  if (ts < FROM || typeof Path2D === 'undefined') return;   // no Path2D in tests
  const m = waterMap(world), W = world.grid.width, H = world.grid.height, L = world.layers, fade = Math.min(1, (ts - FROM + 1) / (FULL - FROM));
  const clear = (i: number): boolean => L.roadClass[i] === ROAD_NONE && L.building[i] === BUILDING_NONE;
  const paths = (): Path2D[] => Array.from({ length: STEPS }, () => new Path2D());
  const swell = paths(), dark = paths(), streak = paths(), ring = paths(), shade = new Path2D();
  let any = 0, streaks = 0;
  // Zoomed out, fewer and longer crests: the same share of the screen.
  const few = ts < 14 ? 0.24 : ts < 28 ? 0.36 : 0.5, long = ts < 14 ? 1.7 : ts < 28 ? 1.25 : 1;
  for (let ty = b.y0; ty <= b.y1; ty++) for (let tx = b.x0; tx <= b.x1; tx++) {
    const i = ty * W + tx, k = m.kind[i];
    if (k === SEA || k === POND) {
      const g = m.rough[i];
      // Now and then a fish comes up in still water: a ring that spreads and fades.
      if (g < 0.3 && ts >= 14 && hash01(i + 77) < 0.07 && clear(i)) {
        const turn = sec / RING_S + hash01(i + 78), lap = Math.floor(turn), p = (turn - lap) * 5;
        if (p < 1) {
          const x = ox + (tx + 0.3 + hash01(i + lap) * 0.4) * ts, y = oy + (ty + 0.3 + hash01(i + lap + 9) * 0.4) * ts, s = Math.round((1 - p) * STEPS) - 1;
          if (s >= 0) for (const r of [p * 0.34, p * 0.34 - 0.13]) if (r > 0) { ring[s].moveTo(x + r * ts, y); ring[s].ellipse(x, y, r * ts, r * ts * 0.68, 0, 0, Math.PI * 2); }
          any++;
        }
      }
      if (hash01(i) >= few * (0.6 + 0.4 * g) || !clear(i)) continue;
      const turn = sec / SWELL_S + hash01(i + 5), lap = Math.floor(turn), p = turn - lap, n = i * 31 + lap * 7919;
      // Bands of swell roll in across the sea: a crest shows most as one passes under it.
      const at = tx * 0.24 + ty * 0.55 + Math.sin(tx * 0.21 - ty * 0.09) * 1.2 - sec * 0.42, band = 0.5 + 0.5 * Math.sin(at);
      const rise = Math.sin(p * Math.PI), a = rise * (k === POND ? 0.3 : (0.22 + 0.78 * band * band) * (0.4 + 0.6 * g)) * (0.6 + 0.4 * m.depth[i] / DEEP);
      const step = Math.round(a * STEPS) - 1;
      if (step < 0) continue;
      const len = (k === POND ? 0.16 + 0.12 * hash01(n) : (0.3 + 0.55 * hash01(n)) * (0.45 + 0.55 * g)) * long * ts * (0.7 + 0.3 * rise), w = Math.max(0.7, ts * (k === POND ? 0.014 : 0.016 + 0.018 * g) * (0.6 + 0.6 * band)), tilt = len * 0.07;
      const x = ox + (tx + 0.1 + hash01(n + 1) * 0.8 + p * 0.2 * g) * ts, y = oy + (ty + hash01(n + 2) * 0.7 + p * (0.06 + 0.39 * g)) * ts;
      // Not over the shore: both its ends must be on open water too.
      const row = Math.floor((y - oy) / ts), dry = (px: number): boolean => { const X = Math.floor((px - ox) / ts); return X >= 0 && row >= 0 && X < W && row < H && (m.kind[row * W + X] === LAND || !clear(row * W + X)); };
      if (dry(x - len) || dry(x + len)) continue;
      crest(dark[step], x + len * 0.05, y + w * 2.2, len * 0.95, w * 1.9, len * 0.05, tilt);
      crest(swell[step], x, y, len, w, len * 0.07, tilt);
      any++;
    } else if (k === RIVER) {
      const list = m.streaks.get(i);
      if (!list) continue;
      for (let c = 0; c < list.length; c++) {
        if (ts < 18 && c > 0) break;
        const r = list[c], own = hash01(r.seed + 21), turn = sec / STREAK_S + hash01(r.seed + 3), p = turn - Math.floor(turn), lap = Math.floor(turn);
        const size = 1.1 + own * 2.2, mid = p * (r.n - 1), tail = Math.max(0, mid - size / 2), head = Math.min(r.n - 1, mid + size / 2);
        const step = Math.round(Math.sin(p * Math.PI) * (0.35 + 0.65 * hash01(r.seed + 9 + lap)) * STEPS) - 1;
        if (step < 0 || head - tail < 0.3) continue;
        // A thin tapering ripple that weaves a little as it goes, as far as the first bridge.
        const pts: number[] = [];
        for (let e = 0; e <= 6; e++) {
          const u = tail + (head - tail) * e / 6, j = Math.min(r.n - 2, Math.floor(u)), f = u - j;
          const dx = r.pts[j * 2 + 2] - r.pts[j * 2], dy = r.pts[j * 2 + 3] - r.pts[j * 2 + 1], weave = Math.sin(u * 1.5 + own * 9 + sec * 0.8) * 0.11;
          const x = r.pts[j * 2] + dx * f - dy * weave, y = r.pts[j * 2 + 1] + dy * f + dx * weave, X = Math.floor(x), Y = Math.floor(y);
          if (X < 0 || Y < 0 || X >= W || Y >= H || m.kind[Y * W + X] === 0 || !clear(Y * W + X)) break;
          pts.push(x, y, -dy * 3, dx * 3);
        }
        const n = pts.length / 4;
        if (n < 3) continue;
        const w = 0.013 + 0.014 * own, put = (q: Path2D, side: number, e: number, first: boolean, off: number): void => {
          const z = Math.sin(Math.PI * e / (n - 1)) * w * side + off, x = ox + (pts[e * 4] + pts[e * 4 + 2] * z) * ts, y = oy + (pts[e * 4 + 1] + pts[e * 4 + 3] * z) * ts;
          if (first) q.moveTo(x, y); else q.lineTo(x, y);
        };
        for (const [q, off] of [[streak[step], 0], [shade, 0.045]] as const) {
          for (let e = 0; e < n; e++) put(q, 1, e, e === 0, off);
          for (let e = n - 1; e >= 0; e--) put(q, -1, e, false, off);
          q.closePath();
        }
        streaks++;
      }
    }
  }
  ctx.save();
  // Nothing pokes out past the map's edge.
  if (b.x0 <= 0 || b.y0 <= 0 || b.x1 >= W - 1 || b.y1 >= H - 1) { ctx.beginPath(); ctx.rect(ox, oy, W * ts, H * ts); ctx.clip(); }
  ctx.globalAlpha = fade * 0.16; ctx.fillStyle = '#0c2c48'; ctx.fill(shade);
  for (let s = 0; s < STEPS; s++) {
    const a = ((s + 1) / STEPS) * fade;
    ctx.globalAlpha = a * 0.26; ctx.fillStyle = '#0a2742'; ctx.fill(dark[s]);
    ctx.globalAlpha = a * 0.6; ctx.fillStyle = '#9accdf'; ctx.fill(swell[s]);
    ctx.globalAlpha = a * 0.6; ctx.strokeStyle = '#b5dbe6'; ctx.lineWidth = Math.max(0.8, ts * 0.018); ctx.stroke(ring[s]);
    ctx.globalAlpha = a * 0.62; ctx.fillStyle = '#a8d8e6'; ctx.fill(streak[s]);
  }
  const surf = drawSurf(ctx, m.coasts, clear, (i) => clear(i) && L.zone[i] === ZONE_NONE, ox, oy, ts, sec, fade, b);
  ctx.restore();
  if (moving && any + streaks + surf > 0) noteMotion(ts < 14 && !streaks ? STEPPED_FPS : MOTION_FPS);
}

/** How far a wave has run at `c` of its turn (0–1): from out at sea (−), over the tideline (0), up the sand and back. In tiles. */
function run(c: number, reach: number, from: number): number {
  if (c < 0.55) { const f = c / 0.55; return -from + (from + reach) * (1 - (1 - f) * (1 - f)); }
  return reach - (reach + 0.08) * smooth((c - 0.55) / 0.45);
}
/** How much foam it carries. */
const foamy = (c: number): number => (c < 0.3 ? smooth(c / 0.3) * 0.8 : c < 0.5 ? 0.8 + (c - 0.3) : Math.max(0, 1 - (c - 0.5) / 0.42));

function drawSurf(ctx: Ctx, coasts: ReturnType<typeof waterMap>['coasts'], clear: (i: number) => boolean, bare: (i: number) => boolean, ox: number, oy: number, ts: number, sec: number, fade: number, b: { x0: number; y0: number; x1: number; y1: number }): number {
  const foam = new Path2D(), lace = new Path2D(), wash = new Path2D(), wet = new Path2D(), bank = new Path2D();
  let drawn = 0;
  /** A run of points as one shape: along one edge and back along the other. */
  const shape = (q: Path2D, a: number[], z: number[]): void => {
    if (a.length < 4) return;
    q.moveTo(a[0], a[1]);
    for (let k = 2; k < a.length; k += 2) q.lineTo(a[k], a[k + 1]);
    for (let k = z.length - 2; k >= 0; k -= 2) q.lineTo(z[k], z[k + 1]);
    q.closePath();
  };
  const step = ts < 9 ? 2 : 1;
  for (const c of coasts) {
    if (c.x1 < b.x0 - 1 || c.x0 > b.x1 + 2 || c.y1 < b.y0 - 1 || c.y0 > b.y1 + 2) continue;
    for (let line = 0; line < 2; line++) {
      let fa: number[] = [], fz: number[] = [], la: number[] = [], lz: number[] = [], wa: number[] = [], wz: number[] = [], po = 0;
      const cut = (): void => { shape(foam, fa, fz); shape(lace, la, lz); shape(wash, wa, wz); fa = []; fz = []; la = []; lz = []; wa = []; wz = []; };
      let on = false, damp = false;
      const last = c.closed ? c.n : c.n - 1;
      for (let j = 0; j <= last; j += step) {
        const k = j % c.n, x = c.x[k], y = c.y[k], nx = c.nx[k], ny = c.ny[k];
        if (x < b.x0 - 1 || x > b.x1 + 2 || y < b.y0 - 1 || y > b.y1 + 2 || !clear(c.tile[k])) { cut(); on = damp = false; continue; }
        const sx = ox + x * ts, sy = oy + y * ts, g = c.surf[k], sand = c.sand[k] === 1 && bare(c.land[k]);   // up bare sand only: it breaks against anything built
        if (line === 0) {
          if (sand && g > 0.4) { const X = sx + nx * 0.1 * ts, Y = sy + ny * 0.1 * ts; if (damp) wet.lineTo(X, Y); else wet.moveTo(X, Y); damp = true; } else damp = false;
        }
        if (g === 0) {
          cut();
          // A river's or pond's bank: a thin bright edge that laps.
          if (line === 0) {
            const o = -0.03 + 0.012 * Math.sin(sec * 1.3 + (x + y) * 2.1), w = Math.max(0, 0.018 + 0.016 * Math.sin(sec * 0.9 + x * 1.7 - y * 2.3));
            fa.push(sx + nx * (o - w) * ts, sy + ny * (o - w) * ts); fz.push(sx + nx * (o + w) * ts, sy + ny * (o + w) * ts);
            // Not round a corner, where the line would cut across the land.
            const e = Math.min(j + step, last) % c.n;
            if (Math.abs(c.x[e] - x) > 0.01 && Math.abs(c.y[e] - y) > 0.01) { fa = []; fz = []; continue; }
            const X = ox + c.x[e] * ts, Y = oy + c.y[e] * ts;
            fa.push(X + c.nx[e] * (o - w) * ts, Y + c.ny[e] * (o - w) * ts); fz.push(X + c.nx[e] * (o + w) * ts, Y + c.ny[e] * (o + w) * ts);
            shape(bank, fa, fz); fa = []; fz = [];
          }
          on = false; continue;
        }
        // A stretch of a few tiles comes in together, the next a little later.
        const turn = sec / SURF_S + line * 0.5 + SWAY * (Math.sin(x * 0.17 + y * 0.09) * 0.16 + Math.sin(x * 0.07 - y * 0.19 + 2) * 0.2), lap = Math.floor(turn), p = turn - lap;
        const reach = sand ? (0.16 + SWAY * (0.09 * Math.sin(x * 0.9 + y * 1.1 + lap * 2.3) + 0.03 * Math.sin((x + y) * 3.1 + lap))) * g : -0.04;
        const o = run(p, reach, 0.42 * g) + SWAY * 0.025 * g * Math.sin((x - y) * 2.6 + lap * 1.7), a = Math.max(0, foamy(p) - 0.12) * 1.14 * (sand ? 1 : 0.55) * (0.25 + 0.75 * g);
        // Out at sea a wave takes the coast's general line; as it comes in it fits itself to the shore.
        const out = SWAY * smooth(Math.min(1, Math.max(0, -o / 0.4))), wx = sx + (c.fx[k] - x) * out * ts, wy = sy + (c.fy[k] - y) * out * ts;
        // Foam is as thick as the wave is strong: it thins away to nothing at the ends of a stretch and as it runs back.
        const w = Math.max(0.35 / ts * Math.min(1, a * 2.5), a * (0.03 + SWAY * (0.014 * Math.sin((x + y) * 3.1 + sec * 0.7) + 0.008 * Math.sin((x - y) * 5.7)))), back = a * (0.13 + SWAY * 0.05 * Math.sin((x * 2.2 - y * 1.9) + sec * 0.4));
        // No hairlines, nor dashes: a wave shows once it has some strength, and is never thinner than can be seen.
        if (a < 0.12 || (on && Math.abs(o - po) > 0.3)) { cut(); on = false; if (a < 0.12) continue; }
        fa.push(wx + nx * (o + w) * ts, wy + ny * (o + w) * ts); fz.push(wx + nx * (o - w) * ts, wy + ny * (o - w) * ts);
        la.push(wx + nx * o * ts, wy + ny * o * ts); lz.push(wx + nx * (o - back) * ts, wy + ny * (o - back) * ts);
        if (sand && o > 0) { wa.push(sx + nx * o * ts, sy + ny * o * ts); wz.push(sx - nx * 0.03 * ts, sy - ny * 0.03 * ts); } else if (wa.length) { shape(wash, wa, wz); wa = []; wz = []; }
        po = o; on = true; drawn++;
      }
      cut();
    }
  }
  ctx.lineCap = 'butt'; ctx.lineJoin = 'round';
  ctx.globalAlpha = fade * 0.2; ctx.strokeStyle = '#6b5a35'; ctx.lineWidth = ts * 0.24; ctx.stroke(wet);
  ctx.globalAlpha = fade * 0.6; ctx.fillStyle = '#5a9bb2'; ctx.fill(wash);
  ctx.globalAlpha = fade * 0.26; ctx.fillStyle = '#dff1f3'; ctx.fill(lace);
  ctx.globalAlpha = fade * 0.4; ctx.fillStyle = '#bfe0e8'; ctx.fill(bank);
  ctx.globalAlpha = fade * 0.92; ctx.fillStyle = '#f6faf7'; ctx.fill(foam);
  return drawn;
}
