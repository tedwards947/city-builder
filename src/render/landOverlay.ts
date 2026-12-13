// Annexing on the map (sim/annex.ts). A PLACEHOLDER for graphics to replace (owner 2026-12-12: a soft border line
// always; a Land view that shows each plot and its price): plain canvas, the plots' edges as their 4-tile patches.
//
//   Always       Land the city does not own is lightly dimmed, with a soft line along the edge of what it owns.
//                Its countryside (sim/countryside.ts) shows as flat tints: farmland straw, desert sand, forest green.
//                The city's own farm tiles (sim/farmland.ts): gold where their blob is beside a road, dull where not.
//   Land view    Every plot's edge, the price on each plot that can be bought now, the chosen plot outlined.
//
// Drawn by main.ts over the finished map. Nothing is drawn while the whole map is owned (world.annex null).

import type { World } from '../sim/World';
import type { Camera } from './Camera';
import type { AnnexState } from '../sim/annex';
import { GROUND_FARMLAND, GROUND_FOREST, GROUND_DESERT } from '../sim/countryside';
import { farmStatus } from '../sim/farmland';
import { TILE_SIZE } from './Projection';
import { CJK_SANS } from './canvasFont';

const SANS = 'system-ui, -apple-system, "Segoe UI", sans-serif, ' + CJK_SANS;

interface Shapes { state: AnnexState; version: number; farmland: Path2D; forest: Path2D; desert: Path2D; unowned: Path2D; edge: Path2D; all: Path2D; chosen: Path2D; chosenId: number }

/** A price to write on a plot: at tile (tx, ty). */
export interface LandLabel { tx: number; ty: number; text: string; can: boolean }

export class LandOverlay {
  private shapes: Shapes | null = null;

  render(ctx: CanvasRenderingContext2D, world: World, camera: Camera, view: boolean, chosen: number, labels: readonly LandLabel[]): void {
    const a = world.annex;
    if (!a) return;
    if (!this.shapes || this.shapes.state !== a || this.shapes.version !== a.version || this.shapes.chosenId !== chosen) this.shapes = this.build(world, a, chosen);
    const s = this.shapes, ts = TILE_SIZE * camera.zoom;
    if (world.farm) this.farms(ctx, world, camera);
    ctx.save();
    ctx.translate(camera.worldToScreenX(0), camera.worldToScreenY(0));
    ctx.scale(ts, ts);   // the shapes are in tiles
    ctx.fillStyle = 'rgba(224,178,40,0.7)'; ctx.fill(s.farmland);
    ctx.fillStyle = 'rgba(222,190,140,0.6)'; ctx.fill(s.desert);
    ctx.fillStyle = 'rgba(40,96,52,0.3)'; ctx.fill(s.forest);
    ctx.fillStyle = view ? 'rgba(10,16,24,0.5)' : 'rgba(10,16,24,0.3)';
    ctx.fill(s.unowned);
    ctx.lineCap = 'round'; ctx.lineJoin = 'round';
    if (view) { ctx.strokeStyle = 'rgba(255,255,255,0.35)'; ctx.lineWidth = 1.5 / ts; ctx.stroke(s.all); }
    ctx.strokeStyle = 'rgba(8,12,18,0.45)'; ctx.lineWidth = 5 / ts; ctx.stroke(s.edge);
    ctx.strokeStyle = 'rgba(255,248,225,0.75)'; ctx.lineWidth = 2 / ts; ctx.stroke(s.edge);
    if (view && chosen >= 0) { ctx.strokeStyle = 'rgb(255,205,90)'; ctx.lineWidth = 3.5 / ts; ctx.stroke(s.chosen); }
    ctx.restore();
    if (!view) return;
    ctx.save();
    ctx.font = `600 13px ${SANS}`;
    ctx.textAlign = 'center'; ctx.textBaseline = 'middle';
    for (const l of labels) {
      const x = camera.worldToScreenX((l.tx + 0.5) * TILE_SIZE), y = camera.worldToScreenY((l.ty + 0.5) * TILE_SIZE);
      const w = ctx.measureText(l.text).width + 14;
      ctx.fillStyle = 'rgba(12,18,26,0.8)';
      ctx.fillRect(Math.round(x - w / 2), Math.round(y - 11), Math.round(w), 22);
      ctx.fillStyle = l.can ? 'rgb(255,225,150)' : 'rgb(200,205,210)';
      ctx.fillText(l.text, Math.round(x), Math.round(y));
    }
    ctx.restore();
  }

  /** The city's farm tiles in view, a row's runs at a time. */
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

  private build(world: World, a: AnnexState, chosenId: number): Shapes {
    const { width, height } = world.grid, S = a.size;
    const farmland = new Path2D(), forest = new Path2D(), desert = new Path2D();
    const unowned = new Path2D(), edge = new Path2D(), all = new Path2D(), chosen = new Path2D();
    const at = (x: number, y: number) => (x < 0 || y < 0 || x >= a.cols || y >= a.rows ? -1 : a.plotOf[y * a.cols + x]);
    const mine = (k: number) => k >= 0 && a.owned[k] === 1;
    for (let y = 0; y < a.rows; y++) for (let x = 0; x < a.cols; x++) {
      const k = at(x, y), x0 = x * S, y0 = y * S, x1 = Math.min(width, x0 + S), y1 = Math.min(height, y0 + S);
      if (!mine(k)) {
        unowned.rect(x0, y0, x1 - x0, y1 - y0);
        const g = a.ground[y * a.cols + x];
        (g === GROUND_FARMLAND ? farmland : g === GROUND_FOREST ? forest : g === GROUND_DESERT ? desert : null)?.rect(x0, y0, x1 - x0, y1 - y0);
      }
      // Each edge once: this patch's east and south sides (and the chosen plot's own outline, all four).
      const e = at(x + 1, y), so = at(x, y + 1);
      if (e >= 0 && e !== k) { all.moveTo(x1, y0); all.lineTo(x1, y1); if (mine(e) !== mine(k)) { edge.moveTo(x1, y0); edge.lineTo(x1, y1); } }
      if (so >= 0 && so !== k) { all.moveTo(x0, y1); all.lineTo(x1, y1); if (mine(so) !== mine(k)) { edge.moveTo(x0, y1); edge.lineTo(x1, y1); } }
      if (k === chosenId) {
        if (at(x, y - 1) !== k) { chosen.moveTo(x0, y0); chosen.lineTo(x1, y0); }
        if (e !== k) { chosen.moveTo(x1, y0); chosen.lineTo(x1, y1); }
        if (so !== k) { chosen.moveTo(x0, y1); chosen.lineTo(x1, y1); }
        if (at(x - 1, y) !== k) { chosen.moveTo(x0, y0); chosen.lineTo(x0, y1); }
      }
    }
    return { state: a, version: a.version, farmland, forest, desert, unowned, edge, all, chosen, chosenId };
  }
}
