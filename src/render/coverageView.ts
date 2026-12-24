// The coverage views: fire, police, school, health (owner's pick, 2026-12-17, review/coverage: option A, "love A for
// all"). Everything any building of the kind reaches gets one blue wash with a firm line round its
// edge; a home no building reaches is a red tile, and a home in reach whose school or hospital is full is amber. The
// map behind is dimmed a little so the wash reads.
//
// The views are static: the coverage changes only with the map or the game day (sim/serviceCapacity.ts
// coverageTiles hands back the same array until then). So it is baked once per change: the wash and the homes into
// a canvas one pixel a tile, drawn scaled up with smoothing off (crisp, blocky tiles); the edge and the homes'
// outlines into paths in tile units (the dim baked into the same image). A frame then costs one drawImage of the
// tiles on screen and three strokes.

import { tileSetEdges } from './clay/tileOutline';
import type { World } from '../sim/World';
import { coverageTiles, COVER_NONE, COVER_IN, COVER_HOME_OUT, COVER_HOME_FULL } from '../sim/serviceCapacity';
import { BUILDING_FIRE, BUILDING_POLICE, BUILDING_SCHOOL, BUILDING_HOSPITAL } from '../sim/constants';

/** The four views and their service kind. One blue for all (owner, 2026-12-24: the school view's); their pins keep their own colours (render/viewHighlight.ts). */
export const COVERAGE_VIEWS = {
  fireCover: { kind: BUILDING_FIRE },
  police: { kind: BUILDING_POLICE },
  school: { kind: BUILDING_SCHOOL },
  health: { kind: BUILDING_HOSPITAL },
} as const;
export type CoverageOverlay = keyof typeof COVERAGE_VIEWS;
export const isCoverageOverlay = (o: string): o is CoverageOverlay => o in COVERAGE_VIEWS;

const COVER_RGB = [91, 141, 239] as const;
export const COVER_IN_COLOUR = `rgb(${COVER_RGB.join(',')})`, COVER_OUT_COLOUR = '#e8402f', COVER_FULL_COLOUR = '#e0b050';
const REACH_WASH = 'rgba(255,255,255,0.16)', GAIN_FILL = 'rgba(66,184,92,0.82)', GAIN_LINE = '#b6f2bd';
const WASH_ALPHA = 0.32, COVER_WASH = `rgba(${COVER_RGB.join(',')},${WASH_ALPHA})`;
/** The dim behind everything (baked into each tile's colour, so a frame fills the screen once). */
const DIM: readonly [number, number, number, number] = [10, 14, 20, 0.28];
/** `rgb` at `a` laid over the dim, as one colour and alpha (0–255). */
function overDim(rgb: readonly number[], a: number): [number, number, number, number] {
  const da = DIM[3] * (1 - a), out = a + da;
  return [0, 1, 2].map((k) => Math.round((rgb[k] * a + DIM[k] * da) / out)).concat(Math.round(out * 255)) as [number, number, number, number];
}

export class CoverageView {
  private src: Uint8Array | null = null;
  private overlay: CoverageOverlay | null = null;
  private canvas: HTMLCanvasElement | null = null;
  /** The covered area's edge and the homes' outlines, in tile units (made when baked: there is no Path2D outside a browser). */
  private edge: Path2D | null = null;
  private out: Path2D | null = null;
  private full: Path2D | null = null;
  private homes = 0;

  /**
   * Draw `overlay`'s coverage over the map: (ox, oy) is tile (0, 0)'s top-left on screen, `ts` px a tile, (cw, ch)
   * the view's size. Under the view's building pins and the problem badges.
   */
  draw(ctx: CanvasRenderingContext2D, world: World, overlay: CoverageOverlay, ox: number, oy: number, ts: number, cw: number, ch: number): void {
    const tiles = coverageTiles(world, COVERAGE_VIEWS[overlay].kind);
    if (tiles !== this.src || overlay !== this.overlay || !this.canvas) this.bake(world, overlay, tiles);
    if (!this.canvas || !this.edge || !this.out || !this.full) return;
    const W = world.grid.width, H = world.grid.height;
    ctx.save();
    ctx.imageSmoothingEnabled = false;
    // Only the tiles on screen are scaled up.
    const x0 = Math.max(0, Math.floor(-ox / ts)), y0 = Math.max(0, Math.floor(-oy / ts));
    const x1 = Math.min(W, Math.ceil((cw - ox) / ts)), y1 = Math.min(H, Math.ceil((ch - oy) / ts));
    if (x1 > x0 && y1 > y0) ctx.drawImage(this.canvas, x0, y0, x1 - x0, y1 - y0, ox + x0 * ts, oy + y0 * ts, (x1 - x0) * ts, (y1 - y0) * ts);
    // Lines a fixed width on screen, drawn in tile units.
    ctx.translate(ox, oy); ctx.scale(ts, ts);
    ctx.lineJoin = 'miter'; ctx.lineCap = 'square';
    ctx.strokeStyle = COVER_IN_COLOUR; ctx.lineWidth = Math.max(2, Math.min(3, ts * 0.12)) / ts; ctx.stroke(this.edge);
    if (this.homes > 0 && ts >= 4) {
      ctx.strokeStyle = '#fff'; ctx.lineWidth = 3 / ts; ctx.stroke(this.out); ctx.stroke(this.full);
      ctx.lineWidth = 2 / ts;
      ctx.strokeStyle = COVER_OUT_COLOUR; ctx.stroke(this.out);
      ctx.strokeStyle = COVER_FULL_COLOUR; ctx.stroke(this.full);
    }
    ctx.restore();
  }

  private reach: { tiles: ReadonlySet<number>; edge: Path2D } | null = null;
  /**
   * What the building about to be placed would reach, over the view and under its pins: a pale wash with a white
   * edge, so it stands apart from what is covered already, and the homes that would gain a place (`gained`) in green.
   * `blue`: with no coverage view under it (a building clicked with Inspect), the wash is the views' blue.
   */
  drawReach(ctx: CanvasRenderingContext2D, width: number, tiles: ReadonlySet<number>, gained: readonly number[], ox: number, oy: number, ts: number, blue = false): void {
    if (typeof Path2D === 'undefined') return;
    if (this.reach?.tiles !== tiles) {
      const edge = new Path2D();
      for (const e of tileSetEdges([...tiles].map((i) => ({ x: i % width, y: Math.floor(i / width) })))) { edge.moveTo(e.x0, e.y0); edge.lineTo(e.x1, e.y1); }
      this.reach = { tiles, edge };
    }
    const X = (tx: number) => Math.round(ox + tx * ts), Y = (ty: number) => Math.round(oy + ty * ts);
    const fill = (i: number) => { const x = i % width, y = Math.floor(i / width); ctx.fillRect(X(x), Y(y), X(x + 1) - X(x), Y(y + 1) - Y(y)); };
    ctx.save();
    ctx.fillStyle = blue ? COVER_WASH : REACH_WASH; for (const i of tiles) fill(i);
    ctx.fillStyle = GAIN_FILL; for (const i of gained) fill(i);
    if (ts >= 8) { ctx.strokeStyle = GAIN_LINE; ctx.lineWidth = 1; for (const i of gained) ctx.strokeRect(X(i % width) + 1.5, Y(Math.floor(i / width)) + 1.5, Math.round(ts) - 3, Math.round(ts) - 3); }
    ctx.translate(ox, oy); ctx.scale(ts, ts);
    ctx.lineCap = 'square'; ctx.lineWidth = Math.max(2, Math.min(3, ts * 0.12)) / ts; ctx.strokeStyle = '#fff'; ctx.stroke(this.reach.edge);
    ctx.restore();
  }

  private bake(world: World, overlay: CoverageOverlay, t: Uint8Array): void {
    this.src = t; this.overlay = overlay;
    const W = world.grid.width, H = world.grid.height;
    if (typeof document === 'undefined' || typeof Path2D === 'undefined') return;
    const c = this.canvas ??= document.createElement('canvas');
    if (c.width !== W || c.height !== H) { c.width = W; c.height = H; }
    const g = c.getContext('2d');
    if (!g) return;
    const img = g.createImageData(W, H), p = img.data;
    const none = overDim([0, 0, 0], 0), wash = overDim(COVER_RGB, WASH_ALPHA), red = overDim([232, 64, 47], 0.55), amber = overDim([224, 176, 80], 0.6);
    const edge = new Path2D(), out = new Path2D(), full = new Path2D();
    const inside = (x: number, y: number) => x >= 0 && y >= 0 && x < W && y < H && (t[y * W + x] === COVER_IN || t[y * W + x] === COVER_HOME_FULL);
    let homes = 0;
    for (let y = 0; y < H; y++) for (let x = 0; x < W; x++) {
      const i = y * W + x, v = t[i], q = i * 4;
      const c = v === COVER_NONE ? none : v === COVER_HOME_OUT ? red : v === COVER_HOME_FULL ? amber : wash;
      p[q] = c[0]; p[q + 1] = c[1]; p[q + 2] = c[2]; p[q + 3] = c[3];
      if (v === COVER_HOME_OUT || v === COVER_HOME_FULL) { homes++; (v === COVER_HOME_OUT ? out : full).rect(x + 0.1, y + 0.1, 0.8, 0.8); }
    }
    // The covered area's edge (a full home counts as covered): along each line between rows, then between columns,
    // one segment per run where the tiles either side differ, so the path stays short to stroke every frame.
    for (let y = 0; y <= H; y++) {
      let start = -1;
      for (let x = 0; x <= W; x++) {
        const on = x < W && inside(x, y - 1) !== inside(x, y);
        if (on && start < 0) start = x;
        else if (!on && start >= 0) { edge.moveTo(start, y); edge.lineTo(x, y); start = -1; }
      }
    }
    for (let x = 0; x <= W; x++) {
      let start = -1;
      for (let y = 0; y <= H; y++) {
        const on = y < H && inside(x - 1, y) !== inside(x, y);
        if (on && start < 0) start = y;
        else if (!on && start >= 0) { edge.moveTo(x, start); edge.lineTo(x, y); start = -1; }
      }
    }
    g.putImageData(img, 0, 0);
    this.edge = edge; this.out = out; this.full = full; this.homes = homes;
  }
}
