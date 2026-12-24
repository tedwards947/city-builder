// The practice town's fire drill (TUTORIAL_DESIGN.md card 8): an arrow over the building that burns, and when that is
// off the screen or near its edge (where the stats, toolbar and card are), one in the middle of the map pointing to it.

import type { World } from '../sim/World';

export interface FireArrow {
  /** The arrow's tip, in screen pixels, and the way it points (radians; π/2 is down). */
  x: number; y: number; angle: number;
  /** Over the building itself, rather than showing the way to it. */
  over: boolean;
}

/** The part of the screen that counts as in plain view, as shares of its width and height: the rest may be covered. */
const CLEAR = { left: 0.04, right: 0.8, top: 0.14, bottom: 0.7 };
/** How far out from the middle the pointing arrow sits, as shares of the width and height. */
const RING = { x: 0.24, y: 0.17 };

/**
 * Where the arrow goes for a building whose tile's top left is (x, y) on a screen `w` by `h`, tiles `ts` across.
 */
export function fireArrowAt(x: number, y: number, ts: number, w: number, h: number): FireArrow {
  const cx = x + ts / 2, cy = y + ts / 2;
  if (cx >= w * CLEAR.left && cx <= w * CLEAR.right && cy >= h * CLEAR.top && cy <= h * CLEAR.bottom) {
    return { x: cx, y: y - ts * 0.12, angle: Math.PI / 2, over: true };
  }
  const mx = w * 0.45, my = h * 0.42, angle = Math.atan2(cy - my, cx - mx);
  return { x: mx + Math.cos(angle) * w * RING.x, y: my + Math.sin(angle) * h * RING.y, angle, over: false };
}

/** The tile the drill keeps alight, or -1. */
export function drillFireTile(world: World): number {
  const at = world.tutorial?.fire;
  return at !== undefined && world.layers.fire[at] > 0 ? at : -1;
}

/** Draws it, bobbing along its own direction (still for a player who asked for less motion). `s` is its length. */
export function drawFireArrow(ctx: CanvasRenderingContext2D, a: FireArrow, s: number, now: number, still = false): void {
  const bob = still ? 0 : (0.5 - 0.5 * Math.cos(now / 260)) * s * 0.32;
  ctx.save();
  ctx.translate(a.x, a.y);
  ctx.rotate(a.angle);
  ctx.translate(-bob, 0);
  // Tip at the origin, pointing along +x.
  ctx.beginPath();
  ctx.moveTo(0, 0);
  ctx.lineTo(-s * 0.52, -s * 0.46);
  ctx.lineTo(-s * 0.52, -s * 0.19);
  ctx.lineTo(-s, -s * 0.19);
  ctx.lineTo(-s, s * 0.19);
  ctx.lineTo(-s * 0.52, s * 0.19);
  ctx.lineTo(-s * 0.52, s * 0.46);
  ctx.closePath();
  ctx.lineJoin = 'round';
  ctx.strokeStyle = 'rgba(20,10,6,0.75)'; ctx.lineWidth = s * 0.2; ctx.stroke();
  ctx.strokeStyle = '#fff'; ctx.lineWidth = s * 0.11; ctx.stroke();
  ctx.fillStyle = '#f2541b'; ctx.fill();
  ctx.restore();
}
