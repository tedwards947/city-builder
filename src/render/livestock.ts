// Grazing livestock (owner's pick, 2026-12-15: "Gentle grazing"). Zoomed in (tile size ANIM_MIN_TILE and up) the
// farms' beasts are left out of the map's chunks and drawn here each frame instead: each one ambles a short way,
// stops to graze, turns now and then, and a group sometimes drifts closer together. Further out they stand still in
// the chunk (render/countryside.ts paintHerd), at no cost a frame.
//
// Everything follows from a clock and a hash, so a beast is where it would be whichever frames were drawn. The
// clock runs only while the game does (the sim's tick moves on) and the player has not asked for reduced motion:
// a paused view, or one with no beasts in it, asks for no frames (frameReport). It is drawn from the land overlay
// (render/landOverlay.ts), under the dim on land not owned, beside the countryside's farmsteads.

import type { World } from '../sim/World';
import { countryside, cellHerd, beast, fieldFade, muddyFade, hash, FIELD, C_FIELD, C_DULL, ROLE_CROP, ROLE_NONE, FARM_KINDS, SEASONS, ANIM_MIN_TILE, type Countryside, type Herd, type Beast } from './countryside';
import { noteMotion, GRAZE_FPS } from './frameReport';

/** How long after the sim's last tick the clock keeps running, ms (a tick comes every 500 ms at 1×, later on a big city). */
const RUN_HOLD_MS = 1500;
/** How fast a beast walks, tiles a second (about 1 m/s at the 2.7-times-life-size the beasts are drawn). */
const WALK = 0.22;
/** How long a group keeps one gathering (drift and spread) before the next, seconds. */
const GATHER_S = 40;

const reducedMotion = (): boolean => typeof matchMedia === 'function' && matchMedia('(prefers-reduced-motion: reduce)').matches;
let still = reducedMotion();
if (typeof matchMedia === 'function') matchMedia('(prefers-reduced-motion: reduce)').addEventListener?.('change', () => { still = reducedMotion(); });

/** The grazing clock: seconds of play seen, advanced only while the sim runs. */
export class GrazeClock {
  t = 0;
  private world: World | null = null;
  private tick = -1;
  private last = -1;
  private runUntil = -Infinity;

  /** Bring the clock up to `now` (ms) for `world`; true while it is running (the beasts move). */
  advance(world: World, now: number, reduced = still): boolean {
    if (world !== this.world) { this.world = world; this.tick = world.tick; this.runUntil = -Infinity; }
    else if (world.tick !== this.tick) { this.tick = world.tick; this.runUntil = now + RUN_HOLD_MS; }
    const running = now < this.runUntil && !reduced;
    // At most a quarter second a step: the loop may have slept, and the beasts should not leap.
    if (running && this.last >= 0) this.t += Math.min(250, Math.max(0, now - this.last)) / 1000;
    this.last = now;
    return running;
  }
}

/** Where beast `b` is at clock time `t` (seconds), and which way it faces; within its field and off what `blocked` says. */
export function beastAt(b: Beast, t: number, blocked: (x: number, y: number) => boolean, out: { x: number; y: number; dir: number }): void {
  const dir0 = hash(b.k, 7, 1) < 0.5 ? 1 : -1;
  if (b.roam <= 0) { out.x = b.x; out.y = b.y; out.dir = dir0; return; }
  const seg = 8 + 6 * hash(b.k, b.group & 1023, 201), u = t / seg + hash(b.k, 2, 202), j = Math.floor(u), f = u - j;
  const a = target(b, j, seg, blocked), z = target(b, j + 1, seg, blocked);
  const dx = z[0] - a[0], dy = z[1] - a[1], walk = Math.min(0.8, Math.hypot(dx, dy) / WALK / seg);
  // Walk from one spot to the next (eased in and out), then graze there; half the time it turns round midway.
  if (f < walk) {
    const s = f / walk, e = s * s * (3 - 2 * s);
    out.x = a[0] + dx * e; out.y = a[1] + dy * e;
    out.dir = Math.abs(dx) > 0.05 ? Math.sign(dx) : dir0;
  } else {
    out.x = z[0]; out.y = z[1];
    const facing = Math.abs(dx) > 0.05 ? Math.sign(dx) : dir0;
    out.dir = f > walk + (1 - walk) * 0.5 && hash(b.k, j, 203) < 0.5 ? -facing : facing;
  }
}

/** The spot beast `b` heads for in its step `j`: near where it rests, shifted with its group's gathering. */
function target(b: Beast, j: number, seg: number, blocked: (x: number, y: number) => boolean): [number, number] {
  let cx = b.x, cy = b.y;
  if (b.group >= 0) {
    // Its group's gathering for this time: shifted a little, and every so often drawn in close.
    const g = Math.floor((j * seg) / GATHER_S), r = b.roam;
    const sx = (hash(b.group, g, 204) - 0.5) * r, sy = (hash(g, b.group, 205) - 0.5) * r;
    const spread = hash(b.group, g, 206) < 0.35 ? 0.45 : 1;
    cx = b.gx + sx + (b.x - b.gx) * spread; cy = b.gy + sy + (b.y - b.gy) * spread;
  }
  const x = cx + (hash(b.k, j, 207) - 0.5) * b.roam, y = cy + (hash(j, b.k, 208) - 0.5) * b.roam * 0.8;
  // The spot and the way there must be in the field (the fence keeps them in), else it stays where it rests.
  if (blocked(x, y) || blocked((x + b.x) / 2, (y + b.y) / 2)) return [b.x, b.y];
  return [x, y];
}

interface CellHerd { herd: Herd; dull: boolean }

/** Draws the herds in view, zoomed in; see the top of the file. One per renderer (main.ts's land overlay). */
export class Livestock {
  readonly clock = new GrazeClock();
  private cells = new Map<number, CellHerd>();
  private seen: Countryside | null = null;
  private season = -1;
  private readonly at = { x: 0, y: 0, dir: 1 };

  /** Tiles x0..x1, y0..y1 are in view, `ts` px a tile, X/Y a tile's screen corner (fractional tiles too). */
  draw(ctx: CanvasRenderingContext2D, world: World, ts: number, X: (tx: number) => number, Y: (ty: number) => number, x0: number, y0: number, x1: number, y1: number, now: number): void {
    if (ts < ANIM_MIN_TILE) return;
    const c = countryside(world);
    if (!c) return;
    if (c !== this.seen || c.season !== this.season) { this.seen = c; this.season = c.season; this.cells.clear(); }
    const running = this.clock.advance(world, now), t = this.clock.t, W = world.grid.width, H = world.grid.height, cols = Math.ceil(W / FIELD);
    let moving = false;
    for (let cy = Math.max(0, Math.floor(y0 / FIELD)); cy <= Math.floor(y1 / FIELD) && cy * FIELD < H; cy++) {
      for (let cx = Math.max(0, Math.floor(x0 / FIELD)); cx <= Math.floor(x1 / FIELD) && cx * FIELD < W; cx++) {
        const k = cy * cols + cx, role = c.roles[k];
        if (role === ROLE_NONE || role === ROLE_CROP) continue;
        let cell = this.cells.get(k);
        if (!cell) { cell = this.herdOf(c, cx, cy, role, W, H); this.cells.set(k, cell); }
        if (cell.herd.beasts.length === 0) continue;
        const fade = fieldFade(cell.dull), muddy = muddyFade(fade);
        for (const b of cell.herd.beasts) {
          beastAt(b, t, cell.herd.blocked, this.at);
          if (b.roam > 0) moving = true;
          beast(ctx, X(this.at.x), Y(this.at.y), ts, b.kind, b.k, b.muddy ? muddy : fade, this.at.dir);
        }
      }
    }
    if (moving && running) noteMotion(GRAZE_FPS);
  }

  private herdOf(c: Countryside, cx: number, cy: number, role: number, W: number, H: number): CellHerd {
    // The field's tiles: the cell's tiles of its first field kind (as the chunk paints it: countryside.ts).
    let kind = 0;
    for (let ty = cy * FIELD; ty < Math.min(H, cy * FIELD + FIELD) && !kind; ty++) for (let tx = cx * FIELD; tx < Math.min(W, cx * FIELD + FIELD); tx++) { const v = c.tiles[ty * W + tx]; if (v === C_FIELD || v === C_DULL) { kind = v; break; } }
    if (!kind) return { herd: { beasts: [], blocked: () => true }, dull: false };
    const inField = (tx: number, ty: number) => tx >= 0 && ty >= 0 && tx < W && ty < H && c.tiles[ty * W + tx] === kind;
    const k = cy * Math.ceil(W / FIELD) + cx, farm = c.kinds[k] === 255 ? 'crops' : FARM_KINDS[c.kinds[k]];
    const herd = cellHerd(cx, cy, role, farm, SEASONS[c.season], inField);
    // Kept a tile in from the cell's edge (the hedge and fence), on the field, off whatever the herd says.
    const ox = cx * FIELD, oy = cy * FIELD;
    const blocked = (x: number, y: number) => x < ox + 1.2 || y < oy + 1.2 || x > ox + FIELD - 1.2 || y > oy + FIELD - 1.2 || !inField(Math.floor(x), Math.floor(y)) || herd.blocked(x, y);
    return { herd: { beasts: herd.beasts, blocked }, dull: kind === C_DULL };
  }
}
