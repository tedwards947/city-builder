// What the last frame needs next, for the frame-rate governor (owner, 2026-12-09: "it should be as efficient as
// possible"; the loop is engine's, main.ts). Filled in while the renderer draws: each time-driven thing it draws says
// the rate it needs, and anything left half done (a cache over its budget, a sprite not yet re-made at the new zoom)
// says another frame will look different.
//
//   renderer.render(world, camera, options);
//   const { fps, settling } = renderer.frameReport;
//   - fps 0: nothing on screen moves by itself; until the world, the camera, the pointer or the UI changes, the next
//     frame would be the same. 10: only stepped smoke and fire (they change 10 times a second). 1: only the
//     stadium's countdown text. MOTION_FPS (20): cars, animated buildings.
//     RAIL_FPS (30): trains, ships, planes.
//   - settling: draw again next frame (soon), whatever fps says: something on screen is still being brought up to
//     date a little per frame.
//   - vehicles: the rate the vehicle layer needs (the road traffic, drawn on a canvas of its own over the map:
//     CanvasRenderer.renderVehicles). A frame that only needs this repaints that layer alone, not the map; fps
//     above counts only what moves on the map itself. 0 when no car shows (or the player asked for reduced motion).
//   - others: fps without the road traffic drawn on the map (noteRoadCars). When something else already redraws the
//     map at the cars' rate (a pulsing request outline, a seaport's cranes), the vehicle layer only adds copies to
//     every draw, so the renderer leaves the cars on the map for the next frame (CanvasRenderer.render).

export interface FrameReport { fps: number; settling: boolean; vehicles: number; others: number }

/** The report being filled in for the frame in progress (and, once it is drawn, the last frame's). */
export const frameReport: FrameReport = { fps: 0, settling: false, vehicles: 0, others: 0 };

/** Images still loading (artImage): until they are all in, every frame may show something new. */
let artPending = 0;

/** Start a new frame's report (CanvasRenderer.render). */
export function beginFrameReport(): void { frameReport.fps = 0; frameReport.others = 0; frameReport.settling = artPending > 0; }

/**
 * A new Image for the renderer's art, counted while it loads: the report says `settling` until every one is in, so a
 * governor that skips still frames still draws the art as it arrives. Use it for every picture the renderer loads.
 */
export function artImage(): HTMLImageElement {
  const img = new Image();
  artPending++;
  let done = false;
  const finish = (): void => { if (!done) { done = true; artPending--; } };
  img.addEventListener('load', finish);
  img.addEventListener('error', finish);
  return img;
}

/** The vehicle layer was drawn (CanvasRenderer): what it needs from now on, 0 for nothing moving on it. */
export function noteVehicles(fps: number): void { frameReport.vehicles = fps; }

/** Something time-driven was drawn that needs `fps` frames a second to look right. */
export function noteMotion(fps: number): void {
  if (fps > frameReport.others) frameReport.others = fps;
  noteRoadCars(fps);
}

/** Road traffic drawn on the map itself (not on the vehicle layer): like noteMotion, but not counted in `others`. */
export function noteRoadCars(fps: number): void {
  if (fps > frameReport.fps) frameReport.fps = fps;
  // Debug (`window.__frameWhy = []`): where the motion came from, to find what keeps a still view from resting.
  const why = (globalThis as { __frameWhy?: string[] }).__frameWhy;
  if (why && fps > 0 && why.length < 5000) why.push(fps + ' ' + ((new Error().stack ?? '').split('\n')[2]?.trim() ?? '?'));
}

/** Something on screen was left for a later frame (a cache's budget, a re-make waiting for the zoom to settle). */
export function noteSettling(): void { frameReport.settling = true; }

/** The rates things need: ambient motion, stepped smoke and fire, a once-a-second label. */
/**
 * The rate ambient motion is drawn at (cars, animated buildings; trains, ships and planes: RAIL_FPS) while the player is not
 * doing anything; interacting stays at 60 (src/frameGovernor.ts). Owner, 2026-12-09: try 20 (was 30) for battery,
 * judge the feel, and set it back to 30 here if traffic looks choppy. The one place to change it.
 */
export const MOTION_FPS = 20;
/**
 * Trains, ships and planes: one long body gliding a steady line shows a judder at 20 that a street of small cars
 * hides (owner, 2026-12-10: "20 fps trains janky"). Keep both on clean divisors of 60 (25 would judder).
 */
export const RAIL_FPS = 30;
export const STEPPED_FPS = 10, LABEL_FPS = 1;
/**
 * Grazing livestock (render/livestock.ts): beasts amble a few centimetres of screen a second, so a few steps a second
 * look smooth. A clean divisor of 60. Owner, 2026-12-15: "Gentle grazing".
 */
export const GRAZE_FPS = 5;
