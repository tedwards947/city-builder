// What glows at night: windows, street lights, headlights, neon (GRAPHICS). Drawn after the night's shade over the
// map (render/nightShade.ts) and before pins, badges, previews and guides; called only when `dark` > 0.

import type { World } from '../sim/World';
import type { Camera } from './Camera';

export interface TileBounds { x0: number; y0: number; x1: number; y1: number }

/** `dark`: 0 to 1, smooth through a sunset (render/daylight.ts). `now`: the frame's time, ms. */
export function drawNightLights(_ctx: CanvasRenderingContext2D, _world: World, _camera: Camera, _bounds: TileBounds, _dark: number, _now: number): void {
  // Graphics fills this in.
}
