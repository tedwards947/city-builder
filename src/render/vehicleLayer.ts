// The road traffic on a canvas of its own, over the map (owner, 2026-12-14, for battery: "cars on their own layer").
//
// The cars on the roads (clay/roads.ts: cars, vans and lorries per tile, by its load) are the one thing in most
// views that moves, and they move 20 times a second (MOTION_FPS). Drawn on the map itself, every one of those frames
// redrew the whole map. Here a full map draw (CanvasRenderer.render) leaves the cars out and notes, for each road
// tile that shows traffic, what its cars need; a car frame (CanvasRenderer.renderVehicles) then clears this layer
// and draws only the cars, and the map canvas under it is left as it is until the map really changes.
//
// What stands in front of the cars still covers them: three canvases, one over the other. While the map is drawn,
// every pass after the lots (trains, elevated track and freeway decks, smoke, badges, pins, the guides) goes to `over`,
// a canvas over the cars' own, instead of the map. Then what the lots' pass drew over its cars, and is on the map
// already, is added to `over` too, behind what it holds (`destination-over`): the standing layer over each run of road
// tiles that has something in front, and the big buildings over the road tiles behind them. The page shows map, cars,
// `over`: what covers a car in the map's order covers it here. A car frame clears and redraws the cars' canvas alone.
// (`over` was first an off-screen canvas copied onto the map each draw and over the cars each car frame: on a
// software canvas that copy alone cost ~12 ms a draw on M-40k, four times the map draw itself.)
//
// The layer is used only while the standing layer is cached (zoomed out to STRUCTURE_MAX_TILE) and the view is
// drawn directly; zoomed in further, in the smooth zoom (the title's tour), the underground view and under the
// traffic overlay, the cars are drawn on the map as before and this layer is left clear.

import type { Camera } from './Camera';
import { roadTrafficCars, beginTrafficFrame, drawTrafficCars, type TrafficCar } from './clay/roads';
import { noteVehicles, MOTION_FPS } from './frameReport';

/** Road tiles with traffic, as packed numbers: tx, ty, sx, sy, cls, around × 4, load, goods, density. */
const REC = 12;

/** The player asked for less motion: the cars stand still where they are (and ask for no frames), on the layer or the map. */
const reducedMotion = (): boolean => typeof matchMedia === 'function' && matchMedia('(prefers-reduced-motion: reduce)').matches;
let carsStill = reducedMotion();
if (typeof matchMedia === 'function') matchMedia('(prefers-reduced-motion: reduce)').addEventListener?.('change', () => { carsStill = reducedMotion(); });
/** Whether the road traffic stands still (reduced motion). */
export function roadCarsStill(): boolean { return carsStill; }

export class VehicleLayer {
  private canvas: HTMLCanvasElement | null = null;
  private ctx: CanvasRenderingContext2D | null = null;
  private overCanvas: HTMLCanvasElement | null = null;
  private overCtx: CanvasRenderingContext2D | null = null;
  private recs: number[] = [];
  private n = 0;
  private readonly cars: TrafficCar[] = [];
  /** Where the cars can be this frame, in CSS pixels (a tile round the road tiles). */
  private bx0 = 0; private by0 = 0; private bx1 = 0; private by1 = 0;
  /** What the map was drawn with: a car frame is drawn only for the same view. */
  private camX = NaN; private camY = NaN; private camZoom = NaN; private w = 0; private h = 0; private dpr = 0;
  private tile = 0;
  /** The map's image smoothing where its cars were drawn (scaled pictures at dpr 1.5 or 2 must match it). */
  smoothing = true;
  /** The layer holds this view's cars (a car frame may be drawn); false while the cars are on the map. */
  private ready = false;
  /** Something is on the layer (to clear it once when the cars go back to the map). */
  private shown = false;
  private overShown = false;

  /** The canvas over `main` (made on first use, beside it in the page); false where there is no page (tests). */
  attach(main: HTMLCanvasElement): boolean {
    if (this.canvas) return this.overCtx !== null;
    if (typeof document === 'undefined' || !main.parentElement) return false;
    const make = (id: string): HTMLCanvasElement => {
      const c = document.createElement('canvas');
      c.id = id;
      c.setAttribute('aria-hidden', 'true');
      // Over the map, exactly on it, under everything else; never in the way of the pointer.
      c.style.cssText = 'position:absolute;left:0;top:0;pointer-events:none;background:transparent';
      return c;
    };
    const c = make('vehicle-layer'), o = make('vehicle-cover');
    main.insertAdjacentElement('afterend', c);
    c.insertAdjacentElement('afterend', o);
    this.canvas = c;
    this.ctx = c.getContext('2d');
    this.overCanvas = o;
    this.overCtx = o.getContext('2d');
    return this.ctx !== null && this.overCtx !== null;
  }

  /**
   * A map draw with the cars on this layer begins: `over` is cleared and set to the map's size and scale, and the
   * list of road tiles emptied. Returns the context to draw `over` on.
   */
  begin(main: CanvasRenderingContext2D, tile: number): CanvasRenderingContext2D {
    const mc = main.canvas, oc = this.overCanvas!, o = this.overCtx!, v = this.canvas!;
    for (const c of [oc, v]) if (c.width !== mc.width || c.height !== mc.height) { c.width = mc.width; c.height = mc.height; }
    // Exactly over the map canvas, at its size on the page (main.ts sets that in CSS pixels).
    const ms = (mc as HTMLCanvasElement).style, left = (mc as HTMLCanvasElement).offsetLeft + 'px', top = (mc as HTMLCanvasElement).offsetTop + 'px';
    for (const st of [v.style, oc.style]) {
      if (st.display === 'none') st.display = '';
      if (st.width !== ms.width) st.width = ms.width;
      if (st.height !== ms.height) st.height = ms.height;
      if (st.left !== left) st.left = left;
      if (st.top !== top) st.top = top;
    }
    o.setTransform(1, 0, 0, 1, 0, 0);
    o.clearRect(0, 0, oc.width, oc.height);
    o.setTransform(main.getTransform());
    this.overShown = true;
    this.n = 0;
    this.tile = tile;
    this.ready = false;
    this.bx0 = Infinity; this.by0 = Infinity; this.bx1 = -Infinity; this.by1 = -Infinity;
    return o;
  }

  /** A road tile with traffic, at screen (sx, sy): what roadTrafficCars needs for it, but the time. */
  add(tx: number, ty: number, sx: number, sy: number, cls: number, around: readonly number[], load: number, goods: number, density: number): void {
    const r = this.recs, k = this.n * REC;
    r[k] = tx; r[k + 1] = ty; r[k + 2] = sx; r[k + 3] = sy; r[k + 4] = cls;
    r[k + 5] = around[0]; r[k + 6] = around[1]; r[k + 7] = around[2]; r[k + 8] = around[3];
    r[k + 9] = load; r[k + 10] = goods; r[k + 11] = density;
    this.n++;
    if (sx < this.bx0) this.bx0 = sx;
    if (sy < this.by0) this.by0 = sy;
    if (sx > this.bx1) this.bx1 = sx;
    if (sy > this.by1) this.by1 = sy;
  }

  /**
   * The map draw is done: `behind(over)` draws, with `destination-over`, what covers the cars but is on the map
   * already (the standing layer in front of the roads, the big buildings), under what `over` holds. Remember the
   * view, and draw the cars for `now`.
   */
  finish(main: CanvasRenderingContext2D, camera: Camera, now: number, behind: (over: CanvasRenderingContext2D) => void): void {
    const o = this.overCtx!;
    o.save();
    o.globalCompositeOperation = 'destination-over';
    behind(o);
    o.restore();
    const t = main.getTransform();
    this.camX = camera.x; this.camY = camera.y; this.camZoom = camera.zoom; this.dpr = t.a;
    this.w = main.canvas.width; this.h = main.canvas.height;
    this.ready = true;
    this.draw(now, true);
  }

  /** The cars are on the map this frame: leave both layers clear. */
  off(): void {
    this.ready = false;
    this.n = 0;
    noteVehicles(0);
    // Hidden while unused: an empty full-screen canvas still costs the compositor a layer every frame.
    for (const c of [this.canvas, this.overCanvas]) if (c && c.style.display !== 'none') c.style.display = 'none';
    if (this.shown && this.ctx && this.canvas) {
      this.ctx.setTransform(1, 0, 0, 1, 0, 0);
      this.ctx.clearRect(0, 0, this.canvas.width, this.canvas.height);
      this.shown = false;
    }
    if (this.overShown && this.overCtx && this.overCanvas) {
      this.overCtx.setTransform(1, 0, 0, 1, 0, 0);
      this.overCtx.clearRect(0, 0, this.overCanvas.width, this.overCanvas.height);
      this.overShown = false;
    }
  }

  /** Each road tile on the layer within tiles x0..x1, y0..y1: its screen corner. */
  tilesIn(x0: number, x1: number, y0: number, y1: number, each: (sx: number, sy: number) => void): void {
    const r = this.recs;
    for (let q = 0; q < this.n; q++) {
      const k = q * REC, tx = r[k], ty = r[k + 1];
      if (tx >= x0 && tx <= x1 && ty >= y0 && ty <= y1) each(r[k + 2], r[k + 3]);
    }
  }

  /** Whether a car frame can be drawn for this view (the map under it was drawn for the same camera and canvas). */
  matches(main: CanvasRenderingContext2D, camera: Camera): boolean {
    return this.ready && camera.x === this.camX && camera.y === this.camY && camera.zoom === this.camZoom
      && main.canvas.width === this.w && main.canvas.height === this.h && main.getTransform().a === this.dpr;
  }

  /** The cars at time `now` (ms) (`over`, above, covers them). Reports the rate the layer needs (frameReport.vehicles). */
  draw(now: number, all = false): void {
    const c = this.ctx!, cv = this.canvas!;
    c.setTransform(1, 0, 0, 1, 0, 0);
    // The cars stay within a tile or two of their road tiles: a car frame clears that box, not the whole canvas
    // (a map draw clears it all, the road tiles may have changed).
    const d = this.dpr, T = this.tile;
    if (all || this.n === 0) c.clearRect(0, 0, cv.width, cv.height);
    else {
      const x0 = Math.max(0, Math.floor((this.bx0 - 2 * T) * d)), y0 = Math.max(0, Math.floor((this.by0 - 2 * T) * d));
      const x1 = Math.min(cv.width, Math.ceil((this.bx1 + 3 * T) * d)), y1 = Math.min(cv.height, Math.ceil((this.by1 + 3 * T) * d));
      if (x1 > x0 && y1 > y0) c.clearRect(x0, y0, x1 - x0, y1 - y0);
    }
    this.shown = false;
    if (this.n === 0) { noteVehicles(0); return; }
    c.setTransform(d, 0, 0, d, 0, 0);
    c.imageSmoothingEnabled = this.smoothing;
    const r = this.recs, cars = this.cars, time = carsStill ? 0 : now / 1000;
    const around = [0, 0, 0, 0];
    beginTrafficFrame(T, now);
    let any = false;
    for (let q = 0; q < this.n; q++) {
      const k = q * REC;
      around[0] = r[k + 5]; around[1] = r[k + 6]; around[2] = r[k + 7]; around[3] = r[k + 8];
      const count = roadTrafficCars(r[k], r[k + 1], r[k + 4], around, r[k + 9], r[k + 10], time, cars, r[k + 11]);
      if (count === 0) continue;
      drawTrafficCars(c, cars, count, r[k + 2], r[k + 3], T);
      any = true;
    }
    this.shown = any;
    // Cars come and go on these roads (none may show at this instant): the layer keeps its rate while any road in view has traffic.
    noteVehicles(carsStill ? 0 : MOTION_FPS);
  }
}
