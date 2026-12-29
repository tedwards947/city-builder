// Where the label by the pointer goes: beside whatever is being placed, never on it (owner, 2026-12-29: "you can't
// always see what you're placing"). All in screen pixels.

export interface Box { x0: number; y0: number; x1: number; y1: number }

const GAP = 12, EDGE = 6;
/** On a touch screen the finger covers the tile, so a label above it clears the finger too. */
const FINGER = 36;

/**
 * The top left corner of a `w` × `h` label for a shape covering `box`, with the pointer's tile at `tile`. To the
 * right if it fits, else whichever side is nearest the pointer; on touch, above. A shape too big to leave room on
 * any side has the label beside the pointer's tile, kept on screen.
 */
export function placeTag(box: Box, tile: Box, w: number, h: number, vw: number, vh: number, touch = false): { x: number; y: number } {
  const px = (tile.x0 + tile.x1) / 2, py = (tile.y0 + tile.y1) / 2;
  const inX = (x: number): number => Math.max(EDGE, Math.min(vw - EDGE - w, x)), inY = (y: number): number => Math.max(EDGE, Math.min(vh - EDGE - h, y));
  const clear = (b: Box): { x: number; y: number }[] => [
    { x: b.x1 + GAP, y: inY(py - h / 2) },
    { x: b.x0 - GAP - w, y: inY(py - h / 2) },
    { x: inX(px - w / 2), y: b.y0 - GAP - h - (touch ? Math.max(0, FINGER - GAP - (tile.y0 - b.y0)) : 0) },
    { x: inX(px - w / 2), y: b.y1 + GAP },
  ];
  // What each side costs besides its distance: a label that keeps to one side does not jump about in a drag.
  const cost = touch ? [400, 400, 0, 800] : [0, 60, 100, 100];
  for (const b of [box, tile]) {
    let best: { x: number; y: number } | null = null, least = Infinity;
    clear(b).forEach((p, k) => {
      if (p.x < EDGE || p.y < EDGE || p.x + w > vw - EDGE || p.y + h > vh - EDGE) return;
      const far = Math.hypot(Math.max(p.x - px, 0, px - p.x - w), Math.max(p.y - py, 0, py - p.y - h)) + cost[k];
      if (far < least) { least = far; best = p; }
    });
    if (best) return best;
  }
  return { x: inX(tile.x1 + GAP), y: inY(py - h / 2) };
}
