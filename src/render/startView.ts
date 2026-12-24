// Where a new city's camera opens (PM 2026-12-24): the end of the highway from the edge, which the player has to
// build on from, is in a part of the screen nothing covers, with the middle of the screen as far toward the owned
// land as that allows.

/** A rectangle of the screen, in CSS pixels. */
export interface ScreenRect { left: number; top: number; right: number; bottom: number }

/**
 * The world point to put at the middle of the screen. `end` is the road's end and `land` the middle of the owned
 * land (world pixels); `clear` is the part of the screen the road end must fall in.
 */
export function startCentre(end: { x: number; y: number }, land: { x: number; y: number }, viewport: { w: number; h: number }, clear: ScreenRect, zoom: number): { x: number; y: number } {
  const clamp = (v: number, lo: number, hi: number): number => Math.max(lo, Math.min(hi, v));
  // The road end lands at (screen middle - (centre - end) × zoom), which must lie inside `clear`.
  const axis = (e: number, l: number, size: number, lo: number, hi: number): number => clamp(l, e + (size / 2 - hi) / zoom, e + (size / 2 - lo) / zoom);
  return { x: axis(end.x, land.x, viewport.w, clear.left, clear.right), y: axis(end.y, land.y, viewport.h, clear.top, clear.bottom) };
}
