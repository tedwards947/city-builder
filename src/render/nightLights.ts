// What glows at night: windows, street lamps and the light they throw. Drawn after the night's shade over the map
// (render/nightShade.ts) and before pins, badges, previews and guides; called only when `dark` > 0.
//
// What shines in each 16×16 chunk is a list (render/nightChunk.ts). It is painted on sheets of its own, apart from the
// map's cached chunks, so a sunset redraws none of those:
//   windows  at the map's size. Each light has a second it goes on and one it goes off (nightClock.ts), so as time passes
//            only the ones that change are painted or rubbed out.
//   soft     pools of light, blurred, so a few pixels a tile will do; laid with colour-dodge, which gives the ground
//            its own colours back (light added on top greyed whole streets like fog), brighter as it gets dark.
//            Near: street lamps and shop fronts. Far out the lamps fade back and each building's own glow takes over.
//            Each look is one picture, so most zooms lay a single one over the map.
// While the map is panned, places come into view faster than their lights can be made. A frame does one kind of work, for
// a moment only, and what is still missing shows a few frames later; a strip around the view is made ready beforehand.
// Far out, where a frame of panning shows whole streets, nothing of this is made until the map stops: a new place has
// the coarse picture (coarseLights.ts) till then, and its own lights fade in over it.
// By day (sleep) it holds nothing and does nothing.

import type { World } from '../sim/World';
import type { Camera, TileBounds } from './Camera';
import { CHUNK_SIZE } from '../sim/Grid';
import { isLargeBuilding } from '../sim/buildingShapes';
import { TILE_SIZE } from './Projection';
import { CLAY_SPRITE_DATA } from './clay/claySpriteData';
import { clayArtEpoch, noteSprites } from './clay/ClaySprites';
import { shapeBox } from './clay/bigBuildings';
import { shopFront } from './clay/shopFront';
import { nightDesign, TONES } from './clay/nightDesigns';
import { drawStreetLights, freeStreetLights, type EventStreets } from './clay/streetLights';
import { freeVenueGlows, venueGlow } from './clay/venueGlow';
import { chunkLights, lightsSignature, type ChunkLights, type Placed } from './nightChunk';
import { eveningTime, EVENING_SECONDS } from './nightClock';
import { CUT, freeGlows, glowPicture } from './clay/shopGlow';
import { awakeAt, nightStep } from './clay/shopProps';
import { CarLights, CAR_LIGHTS_FROM } from './carLights';
import { CoarseLights } from './coarseLights';
import { noteSettling } from './frameReport';

const PLOT_ASPECT = 0.905;
/** Window pictures are made no larger than this (px a tile), and stretched beyond it. */
const MAX_TILE = 48;
/** The soft light seen from near and from far out, and its px a tile. */
type SoftLook = 'near' | 'far';
const SOFT_TILE: Record<SoftLook, number> = { near: 6, far: 4 };
/** How much of the street lamps' light is left from far out. */
const FAR_LAMPS = 0.28;
/** Time for making pictures, ms a frame. */
const BUDGET_MS = 1.2;
/** New lights fade in over this long, ms. */
const FADE_MS = 260;
/** The map counts as still when it has not moved for this long, ms. */
const STILL_MS = 140;
/** Seconds between a chunk's changes; chunks take turns. */
const STEP = 1.5;
/** Chunks' lists kept that are off screen, and soft sheets. */
const KEEP = 160, KEEP_SOFT = 12;
/** A soft sheet covers this many chunks a side; so does a window sheet up to FAR_TILE px a tile (else one). Few pictures to copy when zoomed out. */
const WIDE = 4, FAR_TILE = 12;
/** Windows are painted at a new size once the zoom has held still this long. */
const SETTLE_MS = 120;
/** The fade from the near look to the far one, px a tile. */
const NEAR = 15, FAR = 7;
/** Glow pictures are looked at from this size on (px a tile); each has its own `from`. */
const FRONTS_FROM = 4;

interface Chunk { lights: ChunkLights | null; stale: boolean; sig: number; made: number; seen: number; /** The signature of the map's piece the list goes with (ChunkCache). */ paint: number | null; /** When its lights were first there to be seen, ms: they fade in from then. 0: not yet. */ born: number }
/** One picture of windows: `at` is the second each of its chunks shows, `made` the list it was painted from. */
interface Sheet { canvas: HTMLCanvasElement; ctx: CanvasRenderingContext2D; col: number; row: number; parts: Map<number, { at: number; made: number; lit: number }>; seen: number }
/** All the window sheets at one size. */
interface SheetSet { ts: number; n: number; sheets: Map<number, Sheet> }
interface Soft { canvas: HTMLCanvasElement; layer: SoftLook; col: number; row: number; parts: Map<number, number>; seen: number }

const glows = new Map<string, HTMLCanvasElement>();
function glowOf(rgb: string): HTMLCanvasElement {
  const had = glows.get(rgb);
  if (had) return had;
  const c = document.createElement('canvas'); c.width = c.height = 64;
  const x = c.getContext('2d')!, g = x.createRadialGradient(32, 32, 0, 32, 32, 32);
  for (const [at, a] of [[0, 0.74], [0.2, 0.63], [0.45, 0.34], [0.7, 0.1], [1, 0]]) g.addColorStop(at, `rgba(${rgb},${a})`);
  x.fillStyle = g; x.fillRect(0, 0, 64, 64);
  glows.set(rgb, c);
  return c;
}
const WARM = '255,156,24', COOL = '226,206,178';

export class NightLights {
  private world: World | null = null;
  private readonly chunks = new Map<number, Chunk>();
  /** What is on screen, and the same at another size while it is being painted. */
  private shown: SheetSet | null = null;
  private next: SheetSet | null = null;
  private readonly soft = new Map<number, Soft>();
  /** Big buildings by anchor: where each put its sprite when last drawn, and the kind and art it was then. */
  private readonly big = new Map<number, { key: number; placed: Placed | null }>();
  private hidden: ReadonlySet<number> = new Set();
  private epoch = -1;
  private low = false;
  private frame = 0;
  private looked = 0;
  private made = 0;
  /** Something else was made this frame: no more. */
  private busy = false;
  /** Pictures wait for their turn: the frame before made lists. */
  private owed = false;
  /** The cars drawn this frame, for their lights. */
  readonly cars = new CarLights();
  /** Where the map lay when looking ahead last: which way it is being panned. */
  private at = { x: 0, y: 0, ts: 0 };
  private readonly coarse = new CoarseLights();
  /** Where the map lay a frame ago, and when it last moved. */
  private last = { x: 0, y: 0, ts: 0, moved: 0 };
  private zoom = { ts: 0, since: 0 };

  /** Daylight: let everything go. */
  sleep(): void {
    if (this.world === null) return;
    this.world = null;
    freeSet(this.shown); freeSet(this.next); this.shown = this.next = null;
    for (const s of this.soft.values()) freeSoft(s);
    freeGlows(); freeVenueGlows(); freeStreetLights(); this.cars.free(); this.coarse.free(); this.last = { x: 0, y: 0, ts: 0, moved: 0 };
    for (const l of spare.values()) for (const c of l) c.width = c.height = 0;
    spare.clear();
    this.soft.clear(); this.chunks.clear(); this.big.clear(); this.hidden = new Set();
  }

  /** `signature`: what the map's piece (cx, cy) shows, as its cache reckons it. */
  private readonly signature: (world: World, cx: number, cy: number) => number;
  constructor(signature: (world: World, cx: number, cy: number) => number = () => 0) { this.signature = signature; }

  /** The map's piece `id` was drawn: anew, at another size, or because it shows something else. Only then do its lights change. */
  painted(id: number, signature: number): void {
    const c = this.chunks.get(id);
    if (!c || c.paint === signature) return;
    c.paint = signature; c.stale = true;
  }

  /** What stands in chunk `id` may have changed: its lights are read again. */
  markStale(id: number): void { const c = this.chunks.get(id); if (c) c.stale = true; }

  /** The chunks a building anchored at `anchor` can show in. */
  private touch(world: World, anchor: number, x0: number, y0: number, x1: number, y1: number): void {
    const W = world.grid.width, ax = anchor % W, ay = (anchor - ax) / W;
    for (let cy = ((ay + y0 - 5) / CHUNK_SIZE) | 0; cy <= (ay + y1 + 2) / CHUNK_SIZE; cy++) for (let cx = ((ax + x0 - 3) / CHUNK_SIZE) | 0; cx <= (ax + x1 + 3) / CHUNK_SIZE; cx++) this.markStale(cy * world.grid.chunkCols + cx);
  }

  /** Around the drawing of a big building, at night only: learns where its picture goes. Null when that is known. */
  learn(world: World, anchor: number, kind: number, sx: number, sy: number, ts: number): (() => void) | null {
    const key = kind * 65536 + (clayArtEpoch() & 65535);
    if (this.world !== world || this.big.get(anchor)?.key === key) return null;
    const W = world.grid.width, ax = anchor % W, ay = (anchor - ax) / W, box = shapeBox(kind, world.buildingRotAt(anchor));
    let placed: Placed | null = null;
    noteSprites((id, x, y, tile) => {
      if (!placed && nightDesign(id)) placed = { id, x: ax + (x - sx) / ts, y: ay + (y - sy) / ts, side: tile / ts, at: anchor + box.drawDx + box.drawDy * W, seed: anchor, whole: false, dark: world.layers.abandoned[anchor] !== 0 };
    });
    return () => {
      noteSprites(null);
      this.big.set(anchor, { key, placed });
      this.touch(world, anchor, box.minX, box.minY, box.maxX, box.maxY);
    };
  }

  private read(world: World, c: Chunk, cx: number, cy: number): void {
    c.lights = chunkLights(world, cx, cy, this.bigNear(cx, cy), this.low, this.hidden);
    c.sig = lightsSignature(world, cx, cy); c.stale = false; c.made = ++this.made;
  }

  /**
   * With nothing else to do, one thing for the chunks just out of view: a list; and on the side the map is being panned
   * to, its windows and soft light too, so that they are there when it comes into view.
   */
  private ahead(world: World, camera: Camera, [x0, y0, x1, y1]: readonly number[], ts: number, set: SheetSet, e: number, layers: readonly SoftLook[]): void {
    const { chunkCols, chunkRows } = world.grid, x = camera.worldToScreenX(0), y = camera.worldToScreenY(0), still = this.at.ts !== ts;
    const dx = still ? 0 : Math.sign(this.at.x - x), dy = still ? 0 : Math.sign(this.at.y - y);
    this.at = { x, y, ts };
    for (let cy = Math.max(0, y0 - 1); cy <= Math.min(chunkRows - 1, y1 + 1); cy++) for (let cx = Math.max(0, x0 - 1); cx <= Math.min(chunkCols - 1, x1 + 1); cx++) {
      if (cx >= x0 && cx <= x1 && cy >= y0 && cy <= y1) continue;
      const id = cy * chunkCols + cx;
      let c = this.chunks.get(id);
      if (!c) this.chunks.set(id, c = { lights: null, stale: true, sig: 0, made: 0, seen: 0, paint: null, born: 0 });
      c.seen = Math.max(c.seen, this.frame - 1);
      if (c.stale) { c.paint = this.signature(world, cx, cy); this.read(world, c, cx, cy); return; }
      if (!c.lights || !((dx > 0 && cx > x1) || (dx < 0 && cx < x0) || (dy > 0 && cy > y1) || (dy < 0 && cy < y0))) continue;
      const sheet = sheetFor(set, cx, cy);
      if (sheet.parts.get(id)?.made !== c.made) { paintWindows(sheet, set, c.lights, id, c.made, dueAt(e, id), true); return; }
      for (const layer of layers) {
        const col = (cx / WIDE) | 0, row = (cy / WIDE) | 0, key = softKey(layer, col, row);
        let s = this.soft.get(key);
        if (!s) this.soft.set(key, s = newSoft(layer, col, row));
        if (s.parts.get(id) === c.made) continue;
        paintSoft(s, c.lights, cx - col * WIDE, cy - row * WIDE); s.parts.set(id, c.made);
        return;
      }
    }
  }

  /** `low`: the Low buildings view. `faded`: the buildings (by anchor) shown faint because the pointer is behind them. */
  draw(ctx: CanvasRenderingContext2D, world: World, camera: Camera, bounds: TileBounds, dark: number, low: boolean, faded: readonly number[], now = 0, speed = 1, streets: EventStreets | null = null): void {
    const e = eveningTime();
    if (e < 0) return;
    if (this.world !== world) { this.sleep(); this.world = world; }
    const epoch = clayArtEpoch();
    if (epoch !== this.epoch || low !== this.low) { this.epoch = epoch; this.low = low; for (const c of this.chunks.values()) c.stale = true; }
    if (faded.length !== this.hidden.size || faded.some((a) => !this.hidden.has(a))) {
      for (const a of [...faded, ...this.hidden]) if (!this.hidden.has(a) || !faded.includes(a)) this.touch(world, a, 0, 0, 8, 8);
      this.hidden = new Set(faded);
    }

    const ts = TILE_SIZE * camera.zoom, start = performance.now(), frame = ++this.frame, cols = world.grid.chunkCols;
    const over = (): boolean => performance.now() - start > BUDGET_MS;
    let lists = 0;
    let painted = 0;
    const mayPaint = (): boolean => { if (lists > 0 || over()) return false; painted++; return true; };
    const cx0 = (bounds.x0 / CHUNK_SIZE) | 0, cy0 = (bounds.y0 / CHUNK_SIZE) | 0, cx1 = Math.min(cols - 1, (bounds.x1 / CHUNK_SIZE) | 0), cy1 = Math.min(world.grid.chunkRows - 1, (bounds.y1 / CHUNK_SIZE) | 0);

    // Far out and on the move: only the coarse picture is made.
    const X = camera.worldToScreenX(0), Y = camera.worldToScreenY(0), was = this.last, first = was.ts === 0;
    const moved = !first && (was.ts !== ts || Math.abs(was.x - X) + Math.abs(was.y - Y) > 1.5);
    this.last = { x: X, y: Y, ts, moved: moved ? start : was.moved };
    const isFar = ts <= FAR_TILE, rush = isFar && !first && start - this.last.moved < STILL_MS && this.last.moved > 0;

    // 1. The lists. A road, a fire or a power cut marks nothing here: one chunk a frame is looked at, in turn.
    let late = false;
    const count = (cx1 - cx0 + 1) * (cy1 - cy0 + 1), look = this.looked++ % count;
    for (let cy = cy0, k = 0; cy <= cy1; cy++) for (let cx = cx0; cx <= cx1; cx++, k++) {
      const id = cy * cols + cx;
      let c = this.chunks.get(id);
      if (!c) this.chunks.set(id, c = { lights: null, stale: true, sig: 0, made: 0, seen: 0, paint: null, born: 0 });
      c.seen = frame;
      if (rush) { if (c.stale) late = true; continue; }
      if (k === look && !c.stale && lightsSignature(world, cx, cy) !== c.sig) c.stale = true;
      if (!c.stale) continue;
      if (this.owed || over()) { late = true; continue; }
      this.read(world, c, cx, cy); lists++;
    }

    // (Lists on one frame, pictures on the next: neither waits for all of the other.)
    this.busy = lists > 0;
    this.owed = lists > 0;

    // 2. The windows, at the size on screen once the zoom has settled; until all of them are ready the old ones are stretched.
    if (ts !== this.zoom.ts) this.zoom = { ts, since: start };
    const size = Math.min(ts, MAX_TILE), settled = start - this.zoom.since >= SETTLE_MS;
    if (!this.shown) this.shown = newSet(size);
    if (this.next && this.next.ts !== size) { freeSet(this.next); this.next = null; }
    if (this.shown.ts !== size) { if (settled) this.next ??= newSet(size); else late = true; }
    const target = this.next ?? this.shown;
    let ready = true;
    for (let cy = cy0; cy <= cy1; cy++) for (let cx = cx0; cx <= cx1; cx++) {
      const id = cy * cols + cx, c = this.chunks.get(id)!;
      if (!c.lights) { ready = false; continue; }
      if (rush) { const had = target.sheets.get(sheetKey(target, cx, cy)); if (had) had.seen = frame; ready = false; continue; }
      const sheet = sheetFor(target, cx, cy), part = sheet.parts.get(id), due = dueAt(e, id);
      sheet.seen = frame;
      if (part && part.made === c.made && part.at === due) continue;
      const whole = !part || part.made !== c.made || due < part.at || due - part.at > 12;
      if (whole && !mayPaint()) { late = true; if (!part) ready = false; continue; }
      paintWindows(sheet, target, c.lights, id, c.made, due, whole);
    }
    if (this.next && ready) { freeSet(this.shown); this.shown = this.next; this.next = null; }

    // 3. The soft light: only the layers this zoom shows.
    const far = Math.max(0, Math.min(1, (NEAR - ts) / (NEAR - FAR)));
    const layers = ([['near', 1 - far], ['far', far]] as const).filter(([, a]) => a > 0);
    for (const [layer] of layers) for (let cy = cy0; cy <= cy1; cy++) for (let cx = cx0; cx <= cx1; cx++) {
      const id = cy * cols + cx, c = this.chunks.get(id)!, col = (cx / WIDE) | 0, row = (cy / WIDE) | 0, key = softKey(layer, col, row);
      if (!c.lights) continue;
      let s = this.soft.get(key);
      if (!s) { if (rush) continue; this.soft.set(key, s = newSoft(layer, col, row)); }
      s.seen = frame;
      if (rush) continue;
      if (s.parts.get(id) === c.made) continue;
      if (!mayPaint()) { late = true; continue; }
      paintSoft(s, c.lights, cx - col * WIDE, cy - row * WIDE);
      s.parts.set(id, c.made);
    }
    this.busy ||= painted > 0 || rush;
    for (let cy = cy0; cy <= cy1; cy++) for (let cx = cx0; cx <= cx1; cx++) {
      const id = cy * cols + cx, c = this.chunks.get(id)!;
      if (c.born === 0 && c.lights && layers.every(([l]) => this.soft.get(softKey(l, (cx / WIDE) | 0, (cy / WIDE) | 0))?.parts.has(id))) c.born = start;
    }
    if (isFar && this.coarse.prepare(world, bounds.x0, bounds.y0, bounds.x1, bounds.y1, ts, start, !this.busy && !late)) late = true;
    if (late) noteSettling(); else if (!this.busy) this.ahead(world, camera, [cx0, cy0, cx1, cy1], ts, target, e, layers.map(([l]) => l));

    // 4. Onto the map. A piece whose lights are new fades in; a sheet with none of those is laid in one go.
    let fading = false;
    const shownOf = (id: number): number => {
      const born = this.chunks.get(id)?.born ?? 0;
      if (born === 0) return 0;
      const f = Math.min(1, (start - born) / FADE_MS);
      if (f < 1) fading = true;
      return Math.max(0, f);
    };
    /** Lays picture `im` of `n` × `n` pieces from piece (px, py) on, `unit` of its px each (inside a rim), `side` on screen from (x, y); `whole` lays it all. */
    const pieces = (px: number, py: number, n: number, unit: number, a: number, x: number, y: number, side: number, whole: () => void, im: HTMLCanvasElement, rim: number): void => {
      const i0 = Math.max(px, cx0), i1 = Math.min(px + n - 1, cx1), j0 = Math.max(py, cy0), j1 = Math.min(py + n - 1, cy1);
      let all = true;
      for (let j = j0; j <= j1; j++) for (let i = i0; i <= i1; i++) if (shownOf(j * cols + i) < 1) all = false;
      if (all) { ctx.globalAlpha = a; whole(); return; }
      for (let j = j0; j <= j1; j++) for (let i = i0; i <= i1; i++) {
        const f = shownOf(j * cols + i);
        if (f === 0) continue;
        ctx.globalAlpha = a * f;
        ctx.drawImage(im, rim + (i - px) * unit, rim + (j - py) * unit, unit, unit, x + (i - px) * side, y + (j - py) * side, side, side);
      }
    };
    const smooth = ctx.imageSmoothingEnabled, op = ctx.globalCompositeOperation, alpha = ctx.globalAlpha, side = WIDE * CHUNK_SIZE, wide = CHUNK_SIZE * ts;
    const strength = Math.max(0, Math.min(1, (dark - 0.35) / 0.55));
    // (The pools undo the night's shade, and at sunset there is little of it yet, least in red: they come up later.)
    const pooled = strength * strength;
    if (strength > 0) {
      ctx.imageSmoothingEnabled = true;
      ctx.globalCompositeOperation = 'color-dodge';
      for (const [layer, a] of layers) {
        const px = side * SOFT_TILE[layer];
        for (const s of this.soft.values()) if (s.seen === frame && s.layer === layer) {
          const x = camera.worldToScreenX(s.col * side * TILE_SIZE), y = camera.worldToScreenY(s.row * side * TILE_SIZE);
          pieces(s.col * WIDE, s.row * WIDE, WIDE, CHUNK_SIZE * SOFT_TILE[layer], pooled * a, x, y, wide, () => ctx.drawImage(s.canvas, 1, 1, px, px, x, y, side * ts, side * ts), s.canvas, 1);
        }
      }
      if (isFar) for (let cy = cy0; cy <= cy1; cy++) for (let cx = cx0; cx <= cx1; cx++) {
        const f = shownOf(cy * cols + cx);
        if (f === 1) continue;
        ctx.globalAlpha = pooled * (1 - f);
        this.coarse.draw(ctx, cx * CHUNK_SIZE, cy * CHUNK_SIZE, CHUNK_SIZE, X + cx * wide, Y + cy * wide, ts);
      }
      ctx.globalCompositeOperation = op;
      ctx.globalAlpha = alpha;
    }
    if (ts > CAR_LIGHTS_FROM && strength > 0) this.cars.draw(ctx, X, Y, ts, strength, camera.viewportW, camera.viewportH, (x, y) => this.chunks.get(((y / CHUNK_SIZE) | 0) * cols + ((x / CHUNK_SIZE) | 0))?.lights);
    const k = ts / this.shown.ts, n = this.shown.n * CHUNK_SIZE * TILE_SIZE;
    ctx.imageSmoothingEnabled = k !== 1;
    for (const s of this.shown.sheets.values()) {
      const x = Math.floor(camera.worldToScreenX(s.col * n)), y = Math.floor(camera.worldToScreenY(s.row * n)), w = s.canvas.width * k;
      if (x >= camera.viewportW || y >= camera.viewportH || x + w <= 0 || y + w <= 0) continue;
      let lit = false;
      for (const q of s.parts.values()) if (q.lit > 0) { lit = true; break; }
      if (lit) pieces(s.col * this.shown.n, s.row * this.shown.n, this.shown.n, CHUNK_SIZE * this.shown.ts, alpha, x, y, wide, () => ctx.drawImage(s.canvas, x, y, w, w), s.canvas, 0);
    }
    ctx.globalAlpha = alpha;
    if (fading) noteSettling();
    if (streets && strength > 0) drawStreetLights(ctx, streets, X, Y, ts, strength, camera.viewportW, camera.viewportH, (x, y) => this.chunks.get(((y / CHUNK_SIZE) | 0) * cols + ((x / CHUNK_SIZE) | 0))?.lights);
    if (ts > FRONTS_FROM) this.fronts(ctx, camera, ts, e, [cx0, cy0, cx1, cy1], cols, { world, now, speed, strength });
    ctx.imageSmoothingEnabled = smooth;
    this.forget(count, frame);
  }

  /** Signs, bulbs and trucks, each lot's from the moment it wakes: sharp, so drawn straight to the screen. */
  private fronts(ctx: CanvasRenderingContext2D, camera: Camera, ts: number, e: number, [cx0, cy0, cx1, cy1]: readonly number[], cols: number, venue: { world: World; now: number; speed: number; strength: number }): void {
    const was = ctx.globalAlpha, px = ts * (ctx.getTransform().a || 1);
    ctx.imageSmoothingEnabled = true;
    const step = nightStep();
    let fresh = this.busy ? 0 : 1;   // pictures made this frame
    // (From a piece further up and left: a big building's lights are kept with its corner.)
    for (let cy = Math.max(0, cy0 - 1); cy <= cy1; cy++) for (let cx = Math.max(0, cx0 - 1); cx <= cx1; cx++) for (const f of this.chunks.get(cy * cols + cx)?.lights?.fronts ?? []) {
      const g = f.glow, up = g.up, high = g.up + g.down, on = 18 + (f.seed * 0.618 % 1) * 14, T = f.whole ? Math.ceil(ts) : ts;
      if (ts <= g.from || (g.live ? venue.strength <= 0 : g.feel === 'nightlife' ? !awakeAt(f.seed, step) : e < on || e > EVENING_SECONDS - 32 + on / 2)) continue;
      const sx = Math.floor(camera.worldToScreenX(f.x * TILE_SIZE)), sy = Math.floor(camera.worldToScreenY(f.y * TILE_SIZE)), left = sx - g.side * T, wide = (g.w + 2 * g.side) * T;
      if (left > camera.viewportW || left + wide < 0 || sy - up * T > camera.viewportH || sy + g.down * T < 0) continue;
      if (g.live) {
        ctx.save();
        if (f.cut) {
          ctx.beginPath();
          for (let a = 0; a < f.cut.length; a++) { const h = Math.min(high, f.cut[a] + up); if (h > 0.01) ctx.rect(left + a / CUT * T, sy - up * T, T / CUT + 0.5, h * T); }
          ctx.clip();
        }
        const frame = { ctx, world: venue.world, anchor: f.seed, L: camera.worldToScreenX(f.x * TILE_SIZE), T: camera.worldToScreenY(f.y * TILE_SIZE), tile: ts, px, dark: venue.strength * Math.min(1, (ts - g.from) / 4), now: venue.now, speed: venue.speed, may: fresh > 0 };
        g.live(frame);
        if (fresh > 0 && !frame.may) { fresh--; noteSettling(); }
        ctx.restore();
        continue;
      }
      const im = glowPicture(g, px, fresh > 0);
      if (im === 'later') { noteSettling(); continue; }
      if (im.fresh) fresh--;
      ctx.globalAlpha = was * Math.min(1, (ts - g.from) / 4);
      if (!f.cut) { ctx.drawImage(im.canvas, left, sy - up * T, wide, high * T); continue; }
      for (let a = 0, n = f.cut.length; a < n;) {
        let b = a + 1; while (b < n && f.cut[b] === f.cut[a]) b++;
        const h = Math.min(high, f.cut[a] + up), k = im.canvas.width / (g.w + 2 * g.side), x0 = a / CUT, x1 = Math.min(b / CUT, g.w + 2 * g.side);
        if (h > 0.01) ctx.drawImage(im.canvas, x0 * k, 0, (x1 - x0) * k, h * k, left + x0 * T, sy - up * T, (x1 - x0) * T, h * T);
        a = b;
      }
    }
    ctx.globalAlpha = was;
  }

  /** Lets go of what has been off screen longest. */
  private forget(inView: number, frame: number): void {
    const trim = <T extends { seen: number }>(map: Map<number, T>, keep: number, drop: (v: T) => void): void => {
      if (map.size <= keep) return;
      for (const [id, v] of map) { if (v.seen === frame) continue; drop(v); map.delete(id); if (map.size <= keep) break; }
    };
    trim(this.chunks, inView + KEEP, () => undefined);
    trim(this.soft, Math.ceil(inView / (WIDE * WIDE)) * 3 + KEEP_SOFT, freeSoft);
    if (this.shown) { const per = this.shown.n * this.shown.n; trim(this.shown.sheets, Math.ceil(inView / per) * 2 + 8, (s) => letGo(s.canvas)); }
  }

  private bigNear(cx: number, cy: number): Placed[] {
    const out: Placed[] = [], world = this.world!, x = cx * CHUNK_SIZE, y = cy * CHUNK_SIZE;
    for (const b of world.buildings) {
      if (!isLargeBuilding(b.kind) || b.tx > x + 32 || b.tx < x - 16 || b.ty > y + 32 || b.ty < y - 16) continue;
      const W = world.grid.width, i = b.ty * W + b.tx, glow = venueGlow(b.kind);
      let p = this.big.get(i)?.placed;
      if (glow) { const box = shapeBox(b.kind, world.buildingRotAt(i)); p = { ...(p ?? { id: 'venue', x: b.tx + box.minX, y: b.ty + box.minY, side: glow.w, at: i + box.drawDx + box.drawDy * W, seed: i, whole: false, dark: world.layers.abandoned[i] !== 0 }), glow }; }
      if (p && p.x < x + CHUNK_SIZE + 2 && p.x + p.side > x - 2 && p.y + p.side > y - 1 && p.y - 5 < y + CHUNK_SIZE + 6) out.push(p);
    }
    return out;
  }
}

/** Canvases let go of, by size, to use again: a new one costs more than wiping an old one. */
const spare = new Map<number, HTMLCanvasElement[]>();
const SPARE = 12;
function newCanvas(w: number): HTMLCanvasElement {
  const had = spare.get(w)?.pop();
  if (had) { had.getContext('2d')!.clearRect(0, 0, w, w); return had; }
  const c = document.createElement('canvas'); c.width = c.height = w; return c;
}
function letGo(c: HTMLCanvasElement): void {
  let list = spare.get(c.width);
  if (!list) { freeSpare(); spare.set(c.width, list = []); if (c.width !== SOFT_NEAR && c.width !== SOFT_FAR) sheetSize = c.width; }
  if (list.length < SPARE) list.push(c); else c.width = c.height = 0;
}
/** Window pictures of another zoom are no use any more. */
function freeSpare(): void { const l = spare.get(sheetSize); if (l) { for (const c of l) c.width = c.height = 0; spare.delete(sheetSize); } }
const SOFT_NEAR = WIDE * CHUNK_SIZE * SOFT_TILE.near + 2, SOFT_FAR = WIDE * CHUNK_SIZE * SOFT_TILE.far + 2;
let sheetSize = 0;
const softKey = (layer: SoftLook, col: number, row: number): number => (row * 4096 + col) * 2 + (layer === 'far' ? 1 : 0);
/** The second of the evening chunk `id` shows now: chunks change in turns. */
const dueAt = (e: number, id: number): number => Math.floor((e + (id * 0.618 % 1) * STEP) / STEP) * STEP;
function newSoft(layer: SoftLook, col: number, row: number): Soft { return { canvas: newCanvas(WIDE * CHUNK_SIZE * SOFT_TILE[layer] + 2), layer, col, row, parts: new Map(), seen: 0 }; }
function freeSoft(s: Soft): void { letGo(s.canvas); }
function newSet(ts: number): SheetSet { return { ts, n: ts <= FAR_TILE ? WIDE : 1, sheets: new Map() }; }
function freeSet(s: SheetSet | null): void { if (s) for (const k of s.sheets.values()) k.canvas.width = k.canvas.height = 0; }

const sheetKey = (set: SheetSet, cx: number, cy: number): number => ((cy / set.n) | 0) * 4096 + ((cx / set.n) | 0);
function sheetFor(set: SheetSet, cx: number, cy: number): Sheet {
  const col = (cx / set.n) | 0, row = (cy / set.n) | 0, key = row * 4096 + col;
  let s = set.sheets.get(key);
  if (!s) { const canvas = newCanvas(Math.ceil(set.n * CHUNK_SIZE * set.ts) + 1); set.sheets.set(key, s = { canvas, ctx: canvas.getContext('2d')!, col, row, parts: new Map(), seen: 0 }); }
  return s;
}

/** The most the pools add, as colour-dodge reads it: 0 leaves the night, 153 of 255 is two and a half times as bright. Green the least: a lit verge is not neon. */
const MOST = 'rgb(178,118,140)';

/** One chunk's part of a soft sheet, painted whole: `i`, `j` its place in the sheet. */
function paintSoft(s: Soft, l: ChunkLights, i: number, j: number): void {
  const { layer } = s, T = SOFT_TILE[layer], n = CHUNK_SIZE * T;
  const x = s.canvas.getContext('2d')!;
  x.save();
  // The rim outside the sheet is painted too: stretched, its edge pixels blend with it.
  const a = i === 0 ? -1 : 0, b = j === 0 ? -1 : 0, c = i === WIDE - 1 ? 1 : 0, d = j === WIDE - 1 ? 1 : 0;
  x.translate(1 + i * n, 1 + j * n);
  x.beginPath(); x.rect(a, b, n + c - a, n + d - b); x.clip();
  x.fillStyle = '#000'; x.fillRect(a, b, n + c - a, n + d - b);
  const pools = (street: boolean, front: boolean, far: boolean, k: number): void => {
    for (const p of l.ground) {
      if ('rx' in p) {
        if (!(p.layer === 'street' ? street : p.layer === 'front' ? front : far)) continue;
        x.globalCompositeOperation = 'lighter';
        x.globalAlpha = p.strength * k;
        x.drawImage(glowOf(p.tint ?? (p.cool ? COOL : WARM)), (p.x - p.rx) * T, (p.y - p.ry) * T, p.rx * 2 * T, p.ry * 2 * T);
      } else if (!far) {
        x.globalCompositeOperation = 'source-over'; x.fillStyle = '#000';
        x.globalAlpha = 0.9;
        x.fillRect(p.x0 * T, p.top * T, (p.x1 - p.x0) * T, (p.bottom - p.top) * T);
      }
    }
  };
  if (layer === 'near') pools(true, true, false, 1);
  else { pools(true, false, false, FAR_LAMPS); pools(false, false, true, 1); }
  // However many lights meet, the ground under them is not burnt out.
  x.globalCompositeOperation = 'darken'; x.globalAlpha = 1; x.fillStyle = MOST;
  x.fillRect(a, b, n + c - a, n + d - b);
  x.restore();
}

/** Brings a chunk's windows to second `to`: only what changed since, or all of them (`whole`). */
function paintWindows(sheet: Sheet, set: SheetSet, l: ChunkLights, id: number, made: number, to: number, whole: boolean): void {
  const ts = set.ts, x = sheet.ctx, n = l.item.length, px = Math.round((l.ox - sheet.col * set.n * CHUNK_SIZE) * ts), py = Math.round((l.oy - sheet.row * set.n * CHUNK_SIZE) * ts), w = Math.ceil(CHUNK_SIZE * ts) + (set.n === 1 ? 1 : 0);
  const part = sheet.parts.get(id) ?? { at: -1, made: 0, lit: 0 };
  sheet.parts.set(id, part);
  const from = whole ? -1 : part.at;
  if (whole) part.lit = 0;
  part.at = to; part.made = made;
  if (!whole && !changes(l, from, to)) return;
  x.save();
  x.translate(px, py);
  x.beginPath(); x.rect(0, 0, w, w); x.clip();
  if (whole) x.clearRect(0, 0, w, w);
  const org = originOf(l, ts);
  let tone = -1;
  for (let q = 0; q < n; q++) {
    const was = from >= l.on[q] && from < l.off[q], is = to >= l.on[q] && to < l.off[q];
    if (was === is) continue;
    part.lit += is ? 1 : -1;
    if (is && l.tone[q] !== tone) { tone = l.tone[q]; x.fillStyle = TONES[tone]; }
    if (l.item[q] < 0) {
      if (ts < 14) continue;   // from further out the pools say it
      const r = Math.max(1, Math.round(ts * 0.07)), a = Math.round(l.lamps[l.pane[q] * 2] * ts - r / 2), b = Math.round(l.lamps[l.pane[q] * 2 + 1] * ts - r / 2);
      if (is) x.fillRect(a, b, r, r); else x.clearRect(a, b, r, r);
      continue;
    }
    const o = l.item[q] * 4, L = org[o], T = org[o + 1], kx = org[o + 2], ky = org[o + 3], item = l.items[l.item[q]], panes = (item.panes ?? nightDesign(item.id)!.panes)[l.pane[q]];
    const [, , w0, h0] = panes[0], area = w0 * kx * h0 * ky;
    // Far out a window is a fraction of a pixel: that share of them shows, a pixel each.
    if (area < 0.8 && l.draw[q] > area * 380) continue;
    const design = item.panes ? null : nightDesign(item.id)!, front = is && area >= 0.8 && design?.front && l.pane[q] >= design.frontFrom ? shopFront(item.id, design.front) : null;
    for (const [a, b, wide, high] of panes) {
      const xa = Math.round(L + a * kx), ya = Math.round(T + b * ky), xb = Math.max(xa + 1, Math.round(L + (a + wide) * kx)), yb = Math.max(ya + 1, Math.round(T + (b + high) * ky));
      if (front) x.drawImage(front, a - design!.front![0], 0, wide, high, xa, ya, xb - xa, yb - ya); else if (is) x.fillRect(xa, ya, xb - xa, yb - ya); else x.clearRect(xa, ya, xb - xa, yb - ya);
      if (area < 0.8) break;
    }
  }
  x.restore();
}

/** Whether any light goes on or off between two seconds. */
function changes(l: ChunkLights, from: number, to: number): boolean {
  for (let q = 0; q < l.item.length; q++) if ((from >= l.on[q] && from < l.off[q]) !== (to >= l.on[q] && to < l.off[q])) return true;
  return false;
}

/** Per item: its sprite's left and top on the chunk's picture and its pixels per sprite pixel, exactly as drawClaySprite places it. */
function originOf(l: ChunkLights, ts: number): Float64Array {
  const out = new Float64Array(l.items.length * 4);
  l.items.forEach((p, i) => {
    const m = CLAY_SPRITE_DATA[p.id], plot = m.right - m.left + 1, tile = p.whole ? Math.ceil(ts) : p.side * ts, kx = tile / plot, ky = kx / PLOT_ASPECT;
    out[i * 4] = Math.floor((p.x - l.ox) * ts) - Math.round(m.left * kx);
    out[i * 4 + 1] = Math.floor((p.y - l.oy) * ts) - Math.round((m.bottom + 1 - plot * PLOT_ASPECT) * ky);
    out[i * 4 + 2] = kx; out[i * 4 + 3] = ky;
  });
  return out;
}
