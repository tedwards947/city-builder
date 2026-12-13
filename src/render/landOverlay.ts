// Annexing on the map (sim/annex.ts; EXPANSION_DESIGN.md). Drawn by main.ts over the finished map; nothing while
// the whole map is owned (world.annex null).
//
//   Always       Land the city does not own is gently dimmed, and a soft cream line runs along the edge of what it
//                owns. Plots are cut from square patches, so their true edges step; the line is the steps rounded
//                off (Chaikin corner-cutting), so it reads as a border on a map, not a grid. Where the owned land
//                meets the map's edge there is no line.
//   Countryside  Land not owned shows its ground (sim/countryside.ts) as flat tints for now: farmland straw, desert
//                sand, forest green; the city's own fields (sim/farmland.ts) gold where their farmstead has a road,
//                dull where not. PLACEHOLDERS (engine's) until the countryside art is picked.
//   Land view    Each plot for sale gets a faint outline; those next to the city's land (the ones that can be bought
//                now) a warm wash, a dashed gold edge and their price in a pill; the chosen plot is outlined in gold.
//
// Static (nothing here moves): it asks for no frames. The shapes are built in tiles once per change of ownership (the
// state's version) and drawn scaled, so a frame is a few fills and strokes.

import type { World } from '../sim/World';
import type { Camera } from './Camera';
import type { AnnexState } from '../sim/annex';
import { GROUND_FARMLAND, GROUND_FOREST, GROUND_DESERT } from '../sim/countryside';
import { farmStatus } from '../sim/farmland';
import { TILE_SIZE } from './Projection';
import { CJK_SANS } from './canvasFont';

const SANS = 'system-ui, -apple-system, "Segoe UI", sans-serif, ' + CJK_SANS;

/** A price to write on a plot: at tile (tx, ty). `can`: it can be bought now (else the city is short of something). */
export interface LandLabel { plot: number; tx: number; ty: number; text: string; can: boolean }

type Pt = [number, number];

/**
 * The closed outlines of a set of patches, in patch corners: each a loop going clockwise on screen round what is
 * inside (holes the other way), so an even-odd fill of the loops is the set. `inside(x, y)` is false off the grid.
 */
export function patchLoops(cols: number, rows: number, inside: (x: number, y: number) => boolean): Pt[][] {
  // Directed edges with the inside on their right (screen y down): the sides of each inside patch whose neighbour
  // is outside.
  const out = new Map<number, number[]>();   // vertex → ends of the edges leaving it
  const V = (x: number, y: number) => y * (cols + 1) + x;
  const add = (a: number, b: number) => { const l = out.get(a); if (l) l.push(b); else out.set(a, [b]); };
  for (let y = 0; y < rows; y++) for (let x = 0; x < cols; x++) {
    if (!inside(x, y)) continue;
    if (!inside(x, y - 1)) add(V(x, y), V(x + 1, y));
    if (!inside(x + 1, y)) add(V(x + 1, y), V(x + 1, y + 1));
    if (!inside(x, y + 1)) add(V(x + 1, y + 1), V(x, y + 1));
    if (!inside(x - 1, y)) add(V(x, y + 1), V(x, y));
  }
  const loops: Pt[][] = [];
  const xy = (v: number): Pt => [v % (cols + 1), Math.floor(v / (cols + 1))];
  for (const [start, ends] of out) {
    while (ends.length) {
      const loop: Pt[] = [xy(start)];
      let prev = start, at = ends.pop()!;
      while (at !== start) {
        loop.push(xy(at));
        const next = out.get(at)!;
        // Where two corners touch (a checkerboard vertex) take the right-hand turn, so the two stay apart.
        let k = 0;
        if (next.length > 1) {
          const [px, py] = xy(prev), [ax, ay] = xy(at), dx = ax - px, dy = ay - py;
          k = next.findIndex((n) => { const [nx, ny] = xy(n); return nx - ax === -dy && ny - ay === dx; });
          if (k < 0) k = 0;
        }
        prev = at; at = next.splice(k, 1)[0];
      }
      loops.push(loop);
    }
  }
  return loops;
}

/** A closed loop with its straight runs merged (only the corners kept). */
function corners(loop: readonly Pt[]): Pt[] {
  const n = loop.length, out: Pt[] = [];
  for (let i = 0; i < n; i++) {
    const a = loop[(i + n - 1) % n], b = loop[i], c = loop[(i + 1) % n];
    if ((b[0] - a[0]) * (c[1] - b[1]) - (b[1] - a[1]) * (c[0] - b[0]) !== 0) out.push(b);
  }
  return out.length >= 3 ? out : [...loop];
}

/** Chaikin corner-cutting of a closed loop, `n` times: each corner rounded off, straight runs kept straight. */
export function smoothLoop(loop: readonly Pt[], n = 3): Pt[] {
  let pts = corners(loop);
  for (let k = 0; k < n; k++) {
    const next: Pt[] = [];
    for (let i = 0; i < pts.length; i++) {
      const [ax, ay] = pts[i], [bx, by] = pts[(i + 1) % pts.length];
      next.push([ax * 0.75 + bx * 0.25, ay * 0.75 + by * 0.25], [ax * 0.25 + bx * 0.75, ay * 0.25 + by * 0.75]);
    }
    pts = next;
  }
  return pts;
}

interface Shapes {
  state: AnnexState; version: number;
  /** The owned land's outline (an even-odd fill of the map with it is the land not owned). */
  owned: Path2D;
  /** The border line: the owned outline less the stretches along the map's edge. */
  edge: Path2D;
  /** Each plot's own smoothed outline, by plot id. */
  plots: Path2D[];
  /** The countryside's ground on land not owned, by patch (placeholders). */
  farmland: Path2D; forest: Path2D; desert: Path2D;
  width: number; height: number;
}

export class LandOverlay {
  private shapes: Shapes | null = null;

  render(ctx: CanvasRenderingContext2D, world: World, camera: Camera, view: boolean, chosen: number, labels: readonly LandLabel[]): void {
    const a = world.annex;
    if (!a) return;
    if (!this.shapes || this.shapes.state !== a || this.shapes.version !== a.version) this.shapes = this.build(world, a);
    const s = this.shapes, ts = TILE_SIZE * camera.zoom, px = (n: number) => n / ts;
    if (farmStatus(world).any) this.farms(ctx, world, camera);
    ctx.save();
    ctx.translate(camera.worldToScreenX(0), camera.worldToScreenY(0));
    ctx.scale(ts, ts);   // the shapes are in tiles
    ctx.lineCap = 'round'; ctx.lineJoin = 'round';
    ctx.fillStyle = 'rgba(224,178,40,0.7)'; ctx.fill(s.farmland);
    ctx.fillStyle = 'rgba(222,190,140,0.6)'; ctx.fill(s.desert);
    ctx.fillStyle = 'rgba(40,96,52,0.3)'; ctx.fill(s.forest);
    if (a.roads) this.countryRoads(ctx, world, a.roads, camera);   // over the ground tints, under the dimming
    // Not owned: dimmed (a little more in the Land view, so the plots' marks read).
    const dim = new Path2D();
    dim.rect(0, 0, s.width, s.height);
    dim.addPath(s.owned);
    ctx.fillStyle = view ? 'rgba(16,22,30,0.4)' : 'rgba(16,22,30,0.26)';
    ctx.fill(dim, 'evenodd');
    if (view) {
      const buyable = new Set(labels.map((l) => l.plot));
      ctx.strokeStyle = 'rgba(255,255,255,0.2)'; ctx.lineWidth = px(1);
      s.plots.forEach((p, id) => { if (!a.owned[id] && !buyable.has(id) && id !== chosen) ctx.stroke(p); });
      ctx.setLineDash([px(6), px(5)]);
      for (const id of buyable) {
        if (id === chosen || !s.plots[id]) continue;
        const p = s.plots[id];
        ctx.fillStyle = 'rgba(255,208,110,0.09)'; ctx.fill(p);
        ctx.strokeStyle = 'rgba(255,214,120,0.75)'; ctx.lineWidth = px(1.5); ctx.stroke(p);
      }
      ctx.setLineDash([]);
    }
    // The border: a dark shadow under a soft cream line with a faint glow.
    ctx.strokeStyle = 'rgba(255,238,200,0.16)'; ctx.lineWidth = px(9); ctx.stroke(s.edge);
    ctx.strokeStyle = 'rgba(10,14,20,0.38)'; ctx.lineWidth = px(4.5); ctx.stroke(s.edge);
    ctx.strokeStyle = 'rgba(255,246,222,0.92)'; ctx.lineWidth = px(2); ctx.stroke(s.edge);
    if (view && chosen >= 0 && s.plots[chosen]) {
      const p = s.plots[chosen];
      ctx.fillStyle = 'rgba(255,205,90,0.2)'; ctx.fill(p);
      ctx.strokeStyle = 'rgba(10,14,20,0.5)'; ctx.lineWidth = px(5.5); ctx.stroke(p);
      ctx.strokeStyle = 'rgb(255,205,90)'; ctx.lineWidth = px(3); ctx.stroke(p);
    }
    ctx.restore();
    if (view) this.drawLabels(ctx, camera, chosen, labels);
  }

  /** Country roads on land not owned (sim/countryRoads.ts: scenery, not road tiles), a row's runs at a time, drawn in TILE units (the caller has scaled the canvas). PLACEHOLDER until graphics draws them. */
  private countryRoads(ctx: CanvasRenderingContext2D, world: World, roads: Uint8Array, camera: Camera): void {
    const W = world.grid.width, b = camera.visibleTileBounds(world.grid), inset = 0.15;
    ctx.save();
    ctx.fillStyle = 'rgb(140,134,122)';
    for (let y = b.y0; y <= b.y1; y++) for (let x = b.x0; x <= b.x1;) {
      const v = roads[y * W + x];
      let e = x + 1;
      while (e <= b.x1 && roads[y * W + e] === v) e++;
      if (v) {
        // A lone tile in its row is part of a north–south road: narrow across. A run is an east–west road: narrow down.
        if (e - x === 1) ctx.fillRect(x + inset, y, 1 - 2 * inset, 1.02);
        else ctx.fillRect(x, y + inset, e - x + 0.02, 1 - 2 * inset);
      }
      x = e;
    }
    ctx.restore();
  }

  /** The city's farm tiles in view, a row's runs at a time (placeholder tints). */
  private farms(ctx: CanvasRenderingContext2D, world: World, camera: Camera): void {
    const state = farmStatus(world).state, W = world.grid.width, b = camera.visibleTileBounds(world.grid), ts = TILE_SIZE * camera.zoom;
    const ox = camera.worldToScreenX(0), oy = camera.worldToScreenY(0);
    ctx.save();
    for (let y = b.y0; y <= b.y1; y++) for (let x = b.x0; x <= b.x1;) {
      const v = state[y * W + x];
      let e = x + 1;
      while (e <= b.x1 && state[y * W + e] === v) e++;
      if (v) {
        ctx.fillStyle = v === 2 ? 'rgba(224,178,40,0.6)' : 'rgba(150,140,110,0.55)';
        ctx.fillRect(ox + x * ts, oy + y * ts, (e - x) * ts + 0.5, ts + 0.5);
      }
      x = e;
    }
    ctx.restore();
  }

  /** The prices, as pills on their plots: gold where the plot can be bought now; the chosen one larger. */
  private drawLabels(ctx: CanvasRenderingContext2D, camera: Camera, chosen: number, labels: readonly LandLabel[]): void {
    ctx.save();
    ctx.textAlign = 'center'; ctx.textBaseline = 'middle';
    const taken: [number, number, number, number][] = [];
    // The chosen plot's first, so it is never the one left out where two would overlap.
    for (const l of [...labels].sort((p, q) => Number(q.plot === chosen) - Number(p.plot === chosen))) {
      const big = l.plot === chosen;
      ctx.font = `${big ? 700 : 600} ${big ? 14 : 12}px ${SANS}`;
      const x = Math.round(camera.worldToScreenX((l.tx + 0.5) * TILE_SIZE)), y = Math.round(camera.worldToScreenY((l.ty + 0.5) * TILE_SIZE));
      const w = Math.round(ctx.measureText(l.text).width + (big ? 22 : 18)), h = big ? 26 : 22;
      const box: [number, number, number, number] = [x - w / 2, y - h / 2, w, h];
      if (taken.some((b) => box[0] < b[0] + b[2] && b[0] < box[0] + box[2] && box[1] < b[1] + b[3] && b[1] < box[1] + box[3])) continue;
      taken.push(box);
      ctx.beginPath(); ctx.roundRect(box[0] + 0.5, box[1] + 0.5, w, h, h / 2);
      ctx.fillStyle = 'rgba(14,20,28,0.9)'; ctx.fill();
      ctx.lineWidth = big ? 2 : 1; ctx.strokeStyle = l.can ? 'rgba(255,205,90,0.9)' : 'rgba(255,255,255,0.28)'; ctx.stroke();
      ctx.fillStyle = l.can ? '#ffe196' : '#b9c0c8';
      ctx.fillText(l.text, x + 0.5, y + 1);
    }
    ctx.restore();
  }

  private build(world: World, a: AnnexState): Shapes {
    const { width, height } = world.grid, S = a.size;
    const at = (x: number, y: number) => (x < 0 || y < 0 || x >= a.cols || y >= a.rows ? -1 : a.plotOf[y * a.cols + x]);
    // Patch corners to tiles (the last row and column of patches may be cut short by the map's edge).
    const tile = ([x, y]: Pt): Pt => [Math.min(width, x * S), Math.min(height, y * S)];
    const path = (loops: Pt[][], into = new Path2D()) => {
      for (const loop of loops) {
        const pts = smoothLoop(loop.map(tile));
        into.moveTo(pts[0][0], pts[0][1]);
        for (let i = 1; i < pts.length; i++) into.lineTo(pts[i][0], pts[i][1]);
        into.closePath();
      }
      return into;
    };
    const ownedLoops = patchLoops(a.cols, a.rows, (x, y) => { const k = at(x, y); return k >= 0 && a.owned[k] === 1; });
    const owned = path(ownedLoops);
    // The line: the same smoothed outline, left out where it runs along the map's edge.
    const edge = new Path2D(), e = 0.01;
    const onEdge = (p: Pt, q: Pt) => (p[0] < e && q[0] < e) || (p[1] < e && q[1] < e) || (p[0] > width - e && q[0] > width - e) || (p[1] > height - e && q[1] > height - e);
    for (const loop of ownedLoops) {
      const pts = smoothLoop(loop.map(tile));
      let pen = false;
      for (let i = 0; i < pts.length; i++) {
        const p = pts[i], q = pts[(i + 1) % pts.length];
        if (onEdge(p, q)) { pen = false; continue; }
        if (!pen) { edge.moveTo(p[0], p[1]); pen = true; }
        edge.lineTo(q[0], q[1]);
      }
    }
    // Each plot's outline, from one pass over the patches: its patches, then its loops.
    const cells: number[][] = Array.from({ length: a.count }, () => []);
    for (let y = 0; y < a.rows; y++) for (let x = 0; x < a.cols; x++) { const k = at(x, y); if (k >= 0) cells[k].push(y * a.cols + x); }
    // The countryside on land not owned, patch by patch.
    const farmland = new Path2D(), forest = new Path2D(), desert = new Path2D();
    for (let y = 0; y < a.rows; y++) for (let x = 0; x < a.cols; x++) {
      const k = at(x, y);
      if (k < 0 || a.owned[k] === 1) continue;
      const g = a.ground[y * a.cols + x], x0 = x * S, y0 = y * S;
      (g === GROUND_FARMLAND ? farmland : g === GROUND_FOREST ? forest : g === GROUND_DESERT ? desert : null)?.rect(x0, y0, Math.min(width, x0 + S) - x0, Math.min(height, y0 + S) - y0);
    }
    const plots = cells.map((list, id) => {
      if (!list.length) return new Path2D();
      // Only the patches' bounding box needs walking.
      let x0 = a.cols, y0 = a.rows, x1 = 0, y1 = 0;
      for (const c of list) { const x = c % a.cols, y = (c - x) / a.cols; x0 = Math.min(x0, x); y0 = Math.min(y0, y); x1 = Math.max(x1, x); y1 = Math.max(y1, y); }
      const loops = patchLoops(x1 - x0 + 1, y1 - y0 + 1, (x, y) => at(x + x0, y + y0) === id).map((l) => l.map(([x, y]): Pt => [x + x0, y + y0]));
      return path(loops);
    });
    return { state: a, version: a.version, owned, edge, plots, farmland, forest, desert, width, height };
  }
}
