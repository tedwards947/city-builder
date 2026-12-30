// The static layer of the map, cached as one canvas per 16×16-tile chunk.
//
// This file decides WHEN a chunk is redrawn; a ChunkPainter (chunkPainter.ts)
// decides what is drawn. A chunk is redrawn only when
//   - what it shows has changed (its signature differs), at once; or
//   - the zoom has changed and then held still, a few chunks per frame; or
//   - it is on screen for the first time, a couple of dozen per frame.
// In between, the cached canvas is copied to the screen, stretched if it was
// drawn at another zoom. Redrawing every visible chunk on every wheel step or
// every sim tick is what used to make zooming and playing stutter.

import type { World } from '../sim/World';
import type { Camera, TileBounds } from './Camera';
import { TILE_SIZE } from './Projection';
import { CHUNK_SIZE } from '../sim/Grid';
import { noteSettling } from './frameReport';

export interface ChunkPainter {
  /**
   * A number that changes whenever the picture `paint` would draw for chunk
   * (cx, cy) changes. Sim noise that does not change the picture must not
   * change it, or chunks are redrawn for nothing.
   */
  signature(world: World, cx: number, cy: number): number;
  /** Draws chunk (cx, cy) into `ctx` at `ts` pixels per tile. */
  paint(ctx: CanvasRenderingContext2D, world: World, cx: number, cy: number, ts: number): void;
}

const CHUNK_PX = CHUNK_SIZE * TILE_SIZE;

export interface ChunkCacheOptions {
  /**
   * Dirty marks are fed in with `markStale` instead of taken from the grid (the grid's set is drained by one cache:
   * a second cache over the same world takes its marks from the renderer).
   */
  externalDirty?: boolean;
  /** Chunks redrawn per frame because their content changed; the rest keep their old picture a frame or two. Default: no limit. */
  contentBudget?: number;
  /** Memory cap for the canvases, in bytes (4 a pixel): the least recently seen off-screen chunks are dropped past it. Default: none. */
  capBytes?: number;
  /** Drop every off-screen canvas when the zoom settles at a new size (they would only be redrawn at it). */
  evictOnZoom?: boolean;
  /** Called after chunk `id` is drawn again, for any reason; its signature tells whether it shows something else (another layer that depends on it can check itself). */
  onPaint?: (id: number, signature: number) => void;
}
const ZOOM_SETTLE_MS = 120;               // zoom must hold still this long before chunks are redrawn at the new size
const CHUNK_RESIZES_PER_FRAME = 6;        // chunks redrawn per frame only to change size
const CHUNK_FIRST_DRAWS_PER_FRAME = 24;   // chunks drawn for the first time per frame

export class ChunkCache {
  /** What draws a chunk. Replaceable (tests count redraws with a stand-in). */
  painter: ChunkPainter;

  private _canvases: (HTMLCanvasElement | null)[] = [];
  private _ctxs: (CanvasRenderingContext2D | null)[] = [];
  private _count = 0;
  // One entry per chunk. A chunk canvas is current when it was drawn at
  // `_targetTs` and its signature still matches the world.
  private _sig = new Int32Array(0);
  private _drawnTs = new Float64Array(0);   // tile size the canvas was drawn at; 0 = never
  private _stale = new Uint8Array(0);       // 1 = marked dirty since last checked
  private _targetTs = 0;                    // tile size chunks are being brought to
  private _targetZoom = -1;                 // the zoom `_targetTs` was taken at
  private _zoomSeen = -1;                   // camera zoom on the previous frame
  private _zoomChangedAt = 0;               // when it last changed (ms)
  private _grid: World['grid'] | null = null;

  private readonly _opts: ChunkCacheOptions;
  private _lastSeen = new Uint32Array(0);   // frame a chunk was last on screen
  private _frame = 0;
  private _bytes = 0;
  private _peakBytes = 0;

  constructor(painter: ChunkPainter, opts: ChunkCacheOptions = {}) {
    this.painter = painter;
    this._opts = opts;
  }

  /** Marks chunk `id` to be checked the next time it is on screen (with `externalDirty`). */
  markStale(id: number): void {
    if (id >= 0 && id < this._stale.length) this._stale[id] = 1;
  }

  /** Whether the chunk has a picture to show (at any size). */
  hasPicture(id: number): boolean {
    return this._drawnTs[id] > 0 && this._canvases[id] !== null;
  }

  /** The memory the canvases hold now, and the most they have held, in bytes. */
  get bytes(): number { return this._bytes; }
  get peakBytes(): number { return this._peakBytes; }

  /** The tile size the chunk holding tile (tx, ty) was last drawn at; 0 if it never was. */
  tileSizeAt(world: World, tx: number, ty: number): number {
    return this._drawnTs[((ty / CHUNK_SIZE) | 0) * world.grid.chunkCols + ((tx / CHUNK_SIZE) | 0)];
  }

  /**
   * Bring the chunks inside `bounds` up to date, within this frame's budgets.
   * `now` is the frame's time in ms.
   */
  update(world: World, bounds: TileBounds, zoom: number, now: number): void {
    const ts = TILE_SIZE * zoom;

    // Chunks are redrawn at a new tile size only when zoom has changed
    // significantly (> 1%) AND has then held still for a moment; until then
    // the cached canvases are drawn scaled.
    if (zoom !== this._zoomSeen) {
      this._zoomSeen = zoom;
      this._zoomChangedAt = now;
    }
    const zoomSettled = now - this._zoomChangedAt >= ZOOM_SETTLE_MS || this._targetTs === 0;
    // Waiting for the zoom to hold still: a frame after the wait redraws chunks at the new size, so ask for one.
    if (!zoomSettled) noteSettling();
    if (zoomSettled && Math.abs(zoom - this._targetZoom) > 0.01) {
      this._targetZoom = zoom;
      this._targetTs = ts;
    }

    const grid = world.grid;
    const totalChunks = grid.chunkCols * grid.chunkRows;
    if (grid !== this._grid) {
      // A different world (new game / load): nothing cached is valid.
      this._grid = grid;
      this._drawnTs.fill(0);
      this._stale.fill(1);
    }
    if (totalChunks !== this._count) {
      this._sig = new Int32Array(totalChunks);
      this._drawnTs = new Float64Array(totalChunks);
      this._stale = new Uint8Array(totalChunks).fill(1);
      this._lastSeen = new Uint32Array(totalChunks);
      // Keep the canvases that still have a place.
      const canvases = new Array(totalChunks).fill(null);
      const ctxs = new Array(totalChunks).fill(null);
      const keep = Math.min(this._canvases.length, totalChunks);
      for (let i = 0; i < keep; i++) {
        canvases[i] = this._canvases[i];
        ctxs[i] = this._ctxs[i];
      }
      for (let i = keep; i < this._canvases.length; i++) this._release(i, true);
      this._canvases = canvases;
      this._ctxs = ctxs;
      this._count = totalChunks;
      this._bytes = 0;
      for (const c of canvases) if (c) this._bytes += c.width * c.height * 4;
    }

    // Take ownership of the grid's dirty marks. They persist per chunk until
    // that chunk is next on screen, so off-screen changes are not lost.
    const stale = this._stale;
    if (!this._opts.externalDirty && grid.dirtyChunks.size > 0) {
      for (const id of grid.dirtyChunks) stale[id] = 1;
      grid.dirtyChunks.clear();
    }
    const targetTs = this._targetTs;
    const frame = ++this._frame;

    const cxMin = (bounds.x0 / CHUNK_SIZE) | 0;
    const cyMin = (bounds.y0 / CHUNK_SIZE) | 0;
    const cxMax = Math.min(grid.chunkCols - 1, (bounds.x1 / CHUNK_SIZE) | 0);
    const cyMax = Math.min(grid.chunkRows - 1, (bounds.y1 / CHUNK_SIZE) | 0);

    // Per frame: a few chunks may be redrawn just to change size, and a few
    // more drawn for the first time; the rest wait for the next frame (an
    // undrawn chunk shows the background until its turn). A chunk whose
    // CONTENT changed is always redrawn at once.
    let resizeBudget = zoomSettled ? CHUNK_RESIZES_PER_FRAME : 0;
    let firstDrawBudget = CHUNK_FIRST_DRAWS_PER_FRAME;
    let contentBudget = this._opts.contentBudget ?? Infinity;
    // Mid-zoom, draw new chunks at the size on screen now rather than the
    // stale target: zooming out reveals many, and the old size is far too big.
    const drawTs = zoomSettled ? targetTs : ts;

    for (let cy = cyMin; cy <= cyMax; cy++) {
      for (let cx = cxMin; cx <= cxMax; cx++) {
        const chunkId = cy * grid.chunkCols + cx;
        this._lastSeen[chunkId] = frame;
        const drawnAt = this._drawnTs[chunkId];
        const have = drawnAt > 0;
        const sized = have && Math.abs(drawnAt / targetTs - 1) <= 0.01;
        if (sized && stale[chunkId] === 0) continue;
        if (!have && firstDrawBudget <= 0) { noteSettling(); continue; }
        // Systems mark every chunk dirty on most ticks, so "dirty" only means
        // "check": redraw only if what the chunk draws actually changed.
        const sig = this.painter.signature(world, cx, cy);
        const sameContent = have && sig === this._sig[chunkId];
        if (sameContent) {
          stale[chunkId] = 0;
          if (sized) continue;
          // Only the size is off: redraw it when there is budget, else keep scaling it.
          if (resizeBudget <= 0) { noteSettling(); continue; }
          resizeBudget--;
        } else if (!have) {
          firstDrawBudget--;
        } else {
          // Its content changed: over the budget it keeps its old picture (still stale) until a later frame.
          if (contentBudget <= 0) { noteSettling(); continue; }
          contentBudget--;
        }
        const chunkCtx = this._contextFor(chunkId, drawTs);
        if (chunkCtx !== null) {
          this.painter.paint(chunkCtx, world, cx, cy, drawTs);
          this._sig[chunkId] = sig;
          this._drawnTs[chunkId] = drawTs;
          stale[chunkId] = 0;
          this._opts.onPaint?.(chunkId, sig);
        }
      }
    }
    this._evict(cxMin, cyMin, cxMax, cyMax, grid.chunkCols);
  }

  /** The zoom the chunks are being brought to changed: with `evictOnZoom`, drop the off-screen canvases. Then keep under the cap. */
  private _evict(cxMin: number, cyMin: number, cxMax: number, cyMax: number, cols: number): void {
    const onScreen = (id: number): boolean => { const cx = id % cols, cy = (id - cx) / cols; return cx >= cxMin && cx <= cxMax && cy >= cyMin && cy <= cyMax; };
    if (this._opts.evictOnZoom && this._evictedFor !== this._targetTs) {
      this._evictedFor = this._targetTs;
      for (let id = 0; id < this._count; id++) if (this._canvases[id] && !onScreen(id)) this._release(id, false);
    }
    const cap = this._opts.capBytes;
    if (cap === undefined || this._bytes <= cap) return;
    // Least recently seen first; never one on screen.
    const order: number[] = [];
    for (let id = 0; id < this._count; id++) if (this._canvases[id] && this._lastSeen[id] !== this._frame) order.push(id);
    order.sort((a, b) => this._lastSeen[a] - this._lastSeen[b]);
    for (const id of order) {
      if (this._bytes <= cap) break;
      this._release(id, false);
    }
  }
  private _evictedFor = -1;

  /** Frees a chunk's canvas (it is drawn again from scratch when next seen). */
  private _release(id: number, gone: boolean): void {
    const c = this._canvases[id];
    if (!c) return;
    this._bytes -= c.width * c.height * 4;
    c.width = 0; c.height = 0;   // hands the pixels back at once (Safari counts canvas memory until then)
    if (!gone) {
      this._canvases[id] = null;
      this._ctxs[id] = null;
      this._drawnTs[id] = 0;
      this._stale[id] = 1;
    }
  }

  /**
   * Copies part of the cached picture back over the screen: the tiles (tx0, ty0)–(tx1, ty1) (fractional rows allowed),
   * from whichever chunks hold them. Used to put things that stand in front back over what was drawn after the layer.
   */
  blit(ctx: CanvasRenderingContext2D, world: World, camera: Camera, tx0: number, ty0: number, tx1: number, ty1: number): void {
    const grid = world.grid, ts = TILE_SIZE * camera.zoom;
    const cx0 = Math.max(0, Math.floor(tx0 / CHUNK_SIZE)), cx1 = Math.min(grid.chunkCols - 1, Math.floor((tx1 - 1e-6) / CHUNK_SIZE));
    const cy0 = Math.max(0, Math.floor(ty0 / CHUNK_SIZE)), cy1 = Math.min(grid.chunkRows - 1, Math.floor((ty1 - 1e-6) / CHUNK_SIZE));
    for (let cy = cy0; cy <= cy1; cy++) for (let cx = cx0; cx <= cx1; cx++) {
      const id = cy * grid.chunkCols + cx, canvas = this._canvases[id], dts = this._drawnTs[id];
      if (!canvas || dts <= 0) continue;
      const ax = Math.max(tx0, cx * CHUNK_SIZE), bx = Math.min(tx1, (cx + 1) * CHUNK_SIZE);
      const ay = Math.max(ty0, cy * CHUNK_SIZE), by = Math.min(ty1, (cy + 1) * CHUNK_SIZE);
      if (bx <= ax || by <= ay) continue;
      // Source in the chunk canvas; destination where draw() put that chunk, plus the same offset scaled.
      const sx = (ax - cx * CHUNK_SIZE) * dts, sy = (ay - cy * CHUNK_SIZE) * dts, sw = (bx - ax) * dts, sh = (by - ay) * dts;
      const k = ts / dts;
      const dx = Math.floor(camera.worldToScreenX(cx * CHUNK_PX)) + sx * k, dy = Math.floor(camera.worldToScreenY(cy * CHUNK_PX)) + sy * k;
      ctx.drawImage(canvas, sx, sy, sw, sh, dx, dy, sw * k, sh * k);
    }
  }

  /** Copy the cached chunks inside `bounds` to the screen. */
  draw(ctx: CanvasRenderingContext2D, world: World, camera: Camera, bounds: TileBounds): void {
    const grid = world.grid;
    const ts = TILE_SIZE * camera.zoom;
    const cxMin = (bounds.x0 / CHUNK_SIZE) | 0;
    const cyMin = (bounds.y0 / CHUNK_SIZE) | 0;
    const cxMax = Math.min(grid.chunkCols - 1, (bounds.x1 / CHUNK_SIZE) | 0);
    const cyMax = Math.min(grid.chunkRows - 1, (bounds.y1 / CHUNK_SIZE) | 0);

    for (let cy = cyMin; cy <= cyMax; cy++) {
      for (let cx = cxMin; cx <= cxMax; cx++) {
        const chunkId = cy * grid.chunkCols + cx;
        const chunkCanvas = this._canvases[chunkId];
        if (!chunkCanvas) continue;

        const dstX = Math.floor(camera.worldToScreenX(cx * CHUNK_PX));
        const dstY = Math.floor(camera.worldToScreenY(cy * CHUNK_PX));

        ctx.globalAlpha = 1.0;
        ctx.imageSmoothingEnabled = false;
        if (this._drawnTs[chunkId] === ts) {
          // Drawn at this exact tile size: copy it pixel for pixel. (Stretching
          // it to dstW x dstH squeezes or doubles one row and column, and which
          // one changes as the camera pans, so fine lines shimmer.) The spare
          // pixel on its right and bottom is covered by the next chunk.
          ctx.drawImage(chunkCanvas, dstX, dstY);
        } else {
          // Mid-zoom: scale the whole canvas, spare pixel and all, by the ratio of tile sizes. (Squeezing it
          // into the chunk's own span on screen put the spare edge inside that span, and left a seam.)
          const k = ts / this._drawnTs[chunkId];
          ctx.drawImage(chunkCanvas, dstX, dstY, chunkCanvas.width * k, chunkCanvas.height * k);
        }
      }
    }
  }

  /** The chunk's own canvas context, sized for `ts` pixels per tile; null where there is no DOM. */
  private _contextFor(chunkId: number, ts: number): CanvasRenderingContext2D | null {
    let canvas = this._canvases[chunkId];
    let ctx = this._ctxs[chunkId];

    if (!canvas) {
      if (typeof document === 'undefined') return null;
      canvas = document.createElement('canvas');
      canvas.width = 0; canvas.height = 0;   // counted from nothing (a new canvas starts at 300×150)
      this._canvases[chunkId] = canvas;
      ctx = canvas.getContext('2d');
      this._ctxs[chunkId] = ctx;
    }

    const chunkSizePx = Math.ceil(CHUNK_SIZE * ts) + 1;
    if (canvas.width !== chunkSizePx || canvas.height !== chunkSizePx) {
      this._bytes += (chunkSizePx * chunkSizePx - canvas.width * canvas.height) * 4;
      if (this._bytes > this._peakBytes) this._peakBytes = this._bytes;
      canvas.width = chunkSizePx;
      canvas.height = chunkSizePx;
    }

    return ctx || null;
  }
}
