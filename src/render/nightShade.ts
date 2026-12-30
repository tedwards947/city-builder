// Night over the map (render/daylight.ts): one multiply over the finished picture of the ground, roads, water,
// buildings and traffic. What must stay readable (pins, badges, previews, guides, the HUD) is drawn after it.

import type { Daylight } from './daylight';

/** What white becomes at deepest night (a cool dusk blue-violet) and half way through a sunset or sunrise. */
const NIGHT = [104, 102, 164], SUNSET = [255, 178, 132];
/** How far the warm light pulls the color at its height. */
const WARMTH = 0.55;

/** The color to multiply the map by. */
export function shadeColor({ dark, warm }: Daylight): [number, number, number] {
  return [0, 1, 2].map((k) => {
    const night = 255 + (NIGHT[k] - 255) * dark;
    return Math.round(night + (SUNSET[k] * (1 - 0.25 * dark) - night) * warm * WARMTH);
  }) as [number, number, number];
}

export function drawNightShade(ctx: CanvasRenderingContext2D, light: Daylight, width: number, height: number): void {
  if (light.dark <= 0 && light.warm <= 0) return;
  const [r, g, b] = shadeColor(light);
  const was = ctx.globalCompositeOperation;
  ctx.globalCompositeOperation = 'multiply';
  ctx.fillStyle = `rgb(${r},${g},${b})`;
  ctx.fillRect(0, 0, width, height);
  ctx.globalCompositeOperation = was;
}
