// The one list of what is drawn after the buildings it lies among: race barriers and arches, then track, trains and
// freeways. The renderer draws the map's rows back to front, so most things cover each other by themselves; what is drawn
// late would cover the buildings in front of it too, so those are put back over it, clipped to where it is.
//
// To draw something late: `add(row, draw)`, with the last map row whose buildings go under it. For each building that is
// drawn by then but stands in front of it, `putBack(row, …)`. `flush(row)` draws what is due: first the late things in
// the order they came, then the buildings in the order the map draws them.

export type Rect = readonly [x: number, y: number, w: number, h: number];

/** The row of what lies over every building, its smoke and its fire: track, trains and freeways (render/inFront.ts says where). */
export const OVER_LOTS = 1e6;

interface Back { after: number; tile: number; what: number; rects: readonly Rect[]; draw: () => void }

export class LateDraws {
  private _things: { after: number; draw: () => void }[] = [];
  private _backs: Back[] = [];
  /** The first row at which anything is due. */
  private _next = Infinity;

  /** Forgets everything: a new frame. */
  begin(): void { this._things.length = 0; this._backs.length = 0; this._next = Infinity; }

  /** Draws `draw` once map row `after` is drawn. */
  add(after: number, draw: () => void): void {
    this._things.push({ after, draw });
    if (after < this._next) this._next = after;
  }

  /**
   * Redraws the building the map draws at `tile` over what is late by row `after`, only inside `rects` (screen px).
   * `what` tells buildings apart: two can be drawn at one tile (a pair of shops and, until its art loads, a shop of it).
   */
  putBack(after: number, tile: number, what: number, rects: readonly Rect[], draw: () => void): void {
    if (rects.length === 0) return;
    this._backs.push({ after, tile, what, rects, draw });
    if (after < this._next) this._next = after;
  }

  /** Draws what is due now that map row `row` is drawn. A building is put back once, whatever it stands in front of. */
  flush(ctx: CanvasRenderingContext2D, row: number): void {
    if (row < this._next) return;
    const things = this._things, backs = this._backs;
    this._things = things.filter((t) => t.after > row);
    this._backs = backs.filter((b) => b.after > row);
    this._next = Math.min(...this._things.map((t) => t.after), ...this._backs.map((b) => b.after));
    for (const t of things) if (t.after <= row) t.draw();
    const at = new Map<number, Back[]>();
    for (const b of backs) if (b.after <= row) { const l = at.get(b.what); if (l) l.push(b); else at.set(b.what, [b]); }
    for (const [, list] of [...at].sort((a, b) => a[1][0].tile - b[1][0].tile)) {
      ctx.save(); ctx.beginPath();
      for (const b of list) for (const [x, y, w, h] of b.rects) ctx.rect(x, y, w, h);
      ctx.clip();
      list[0].draw();
      ctx.restore();
    }
  }
}

/** Draws a building everywhere but inside `rects`: what will be put back there. For a see-through one, which must not be drawn twice in one place. */
export function drawAround(ctx: CanvasRenderingContext2D, rects: readonly Rect[], draw: () => void): void {
  ctx.save();
  for (const [x, y, w, h] of rects) { ctx.beginPath(); ctx.rect(-1e5, -1e5, 2e5, 2e5); ctx.rect(x, y, w, h); ctx.clip('evenodd'); }
  draw();
  ctx.restore();
}
